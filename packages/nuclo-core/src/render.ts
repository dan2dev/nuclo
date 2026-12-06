import { startHydration, endHydration, peekChild, setCursor, skipWhitespaceText } from "./hydration";
import { sweepRegions } from "./region";
import { safeRemoveChild } from "./shared/dom";
import { flushMountQueue, mountQueueMark, cancelMountsSince } from "./element/lifecycle";
import { isFunction, isZeroArityFunction } from "./shared/type-guards";
import { isBrowser } from "./shared/environment";
import { logError } from "./shared/errors";
import { getFactoryTag } from "./element/factory-meta";

/**
 * A zero-arity component function. Rendering one (render(App) instead of
 * render(App())) lets a bare forceUpdate() re-invoke it later to rebuild the
 * tree with fresh static values.
 */
type Component<TTagName extends ElementTagName> = () => NodeModFn<TTagName>;

/**
 * Iteration holds only weak roots; a root's component lives on the root itself
 * (like its listener records and reactive entry), so a closure capturing its
 * own root is collectible with it. Collected roots drop out on every
 * forceUpdate() and, amortized, on registration.
 */
const COMPONENT = Symbol("nuclo.component");
// Set on every element render() or hydrate() returns: forceUpdate(App(),
// parent) starts its walk at one (see hydrateRoot()).
const ROOT = Symbol("nuclo.root");
type ForcedRoot = Element & { [COMPONENT]?: Component<ElementTagName>; [ROOT]?: true };
let forcedRoots: WeakRef<ForcedRoot>[] = [];
let sweepAt = 16;

/**
 * Distinguishes render(App, ...) — a zero-arity component returning a
 * NodeModFn — from render(App(), ...) — the NodeModFn itself (which always
 * declares (parent, index)). Anything else passes through unchanged.
 */
function unwrapComponent<TTagName extends ElementTagName>(
  fn: NodeModFn<TTagName> | Component<TTagName>,
): { build: NodeModFn<TTagName>; component: Component<TTagName> | null } {
  if (isZeroArityFunction(fn)) {
    const built = (fn as Component<TTagName>)();
    if (isFunction(built)) {
      return { build: built as NodeModFn<TTagName>, component: fn as Component<TTagName> };
    }
  }
  return { build: fn as NodeModFn<TTagName>, component: null };
}

function registerForcedRoot(element: unknown, component: Component<ElementTagName> | null) {
  if (!component || !isBrowser) return;
  if (!element || (element as Node).nodeType !== 1) return;
  const root = element as ForcedRoot;
  const known = root[COMPONENT] !== undefined;
  root[COMPONENT] = component;
  if (known || forcedRoots.push(new WeakRef(root)) < sweepAt) return;
  // The list doubled since the last sweep: drop the collected roots.
  forcedRoots = forcedRoots.filter((ref) => ref.deref());
  sweepAt = Math.max(16, forcedRoots.length * 2);
}

/**
 * Renders a component to a parent element by calling it and appending the result.
 *
 * Pass the component function itself (not its result) to make the root
 * refreshable by a bare forceUpdate() call:
 *
 * ```ts
 * const App = () => div(h1("Hello"));
 * render(App, container);  // forceUpdate() can now rebuild this root
 * render(App(), container); // also valid — but invisible to forceUpdate()
 * ```
 *
 * @param nodeModFn A component function, or a built NodeModFn (div(), h1(), ...)
 * @param parent The parent element to render into (defaults to document.body)
 * @param index The index to pass to the NodeModFn (defaults to 0)
 * @returns The rendered element
 */
export function render(
  nodeModFn: MarkerModifier | (() => MarkerModifier),
  parent?: Element,
  index?: number,
): Comment;
export function render<TTagName extends SVGTagName>(
  nodeModFn: DetachedSVGElementFactory<TTagName> | (() => DetachedSVGElementFactory<TTagName>),
  parent?: Element,
  index?: number,
): SVGElementTagNameMap[TTagName];
export function render<TTagName extends ElementTagName = ElementTagName>(
  nodeModFn: NodeModFn<TTagName> | (() => NodeModFn<TTagName>),
  parent?: Element,
  index?: number
): ExpandedElement<TTagName>;
export function render<TTagName extends ElementTagName = ElementTagName>(
  nodeModFn: NodeModFn<TTagName> | (() => NodeModFn<TTagName>),
  parent?: Element,
  index = 0
): ExpandedElement<TTagName> | Comment {
  const { build, component } = unwrapComponent(nodeModFn);
  const targetParent = (parent || document.body) as ExpandedElement<TTagName>;
  const mark = mountQueueMark();
  let element: ExpandedElement<TTagName>;
  try {
    element = build(targetParent, index) as ExpandedElement<TTagName>;
    // Marker blocks (region, list, when) attach their own start/end pair and
    // return the start marker: re-appending it would move it past the end.
    if ((element as unknown as Node).parentNode !== targetParent) {
      (targetParent as unknown as Node).appendChild(element as Node);
    }
  } catch (error) {
    // The half-built tree is discarded: nothing in it may mount later.
    cancelMountsSince(mark);
    throw error;
  }
  // The whole tree was built off-document and just got attached in this one
  // call — every onMount queued while building it can fire now.
  flushMountQueue();
  markRoot(element);
  registerForcedRoot(element, component as Component<ElementTagName> | null);
  return element;
}

function markRoot(element: unknown) {
  // A NodeModFn may return nothing (it appended into the parent itself).
  if ((element as Node | null | undefined)?.nodeType === 1) (element as ForcedRoot)[ROOT] = true;
}

/**
 * Hydrates an existing server-rendered DOM tree by walking it in parallel with
 * the component tree, reusing existing nodes and re-attaching reactivity.
 *
 * Instead of clearing the container and creating new DOM nodes (like render()),
 * hydrate() claims existing nodes from the SSR output and registers reactive
 * text nodes, attributes, event listeners, list runtimes, and when runtimes
 * on them.
 *
 * Like render(), passing the component function itself (hydrate(App, ...))
 * makes the root refreshable by a bare forceUpdate() call.
 *
 * @param nodeModFn A component function, or the NodeModFn used for SSR
 * @param parent The parent element containing the SSR HTML (defaults to document.body)
 * @returns The hydrated root element
 *
 * @example
 * ```ts
 * // Server: const html = renderToString(App());
 * // Client:
 * const app = document.getElementById("app")!;
 * // app.innerHTML already contains the SSR HTML
 * hydrate(App, app);
 * ```
 */
export function hydrate(
  nodeModFn: MarkerModifier | (() => MarkerModifier),
  parent?: Element,
): Comment;
export function hydrate<TTagName extends SVGTagName>(
  nodeModFn: DetachedSVGElementFactory<TTagName> | (() => DetachedSVGElementFactory<TTagName>),
  parent?: Element,
): SVGElementTagNameMap[TTagName];
export function hydrate<TTagName extends ElementTagName = ElementTagName>(
  nodeModFn: NodeModFn<TTagName> | (() => NodeModFn<TTagName>),
  parent?: Element,
): ExpandedElement<TTagName>;
export function hydrate<TTagName extends ElementTagName = ElementTagName>(
  nodeModFn: NodeModFn<TTagName> | (() => NodeModFn<TTagName>),
  parent?: Element,
): ExpandedElement<TTagName> | Comment {
  const { build, component } = unwrapComponent(nodeModFn);
  const element = hydrateRoot(build, parent, false, null);
  registerForcedRoot(element, component as Component<ElementTagName> | null);
  return element;
}

/**
 * Re-evaluates every component-rendered element root that is in the document
 * against its live DOM — including static values that update() never touches
 * (plain strings, numbers, attribute literals captured when the tree was
 * built):
 *
 * ```ts
 * const App = () => div(h1(labels[language].title), ...);
 * render(App, container);   // pass the component function, not App()
 * // later, after `language` changed:
 * forceUpdate();            // every such root is rebuilt in place
 * ```
 *
 * Existing DOM nodes are reused in place (same claim walk as hydrate()), so
 * element state survives: focus, scroll, and what the user typed or chose in
 * a form field, unless the build sets it: value (on a field other than a
 * checkbox or radio), checked, checked: true on another radio of the group,
 * or selected on a <select>'s options. Such a value, static or reactive, is
 * written again and replaces the user's input; text typed into a
 * contenteditable element is lost too. Listeners, reactive resolvers and
 * class/inline-style state on reused elements are replaced by the new build;
 * lifecycle hooks on reused elements keep their original registrations
 * (onMount does not re-fire). Nodes the new tree no longer produces are
 * removed with full cleanup (onDestroy fires) — including whitespace-only
 * text inside the tree that sits where an element or block is now expected
 * (the container's own whitespace is never touched).
 *
 * Roots rendered from an already-built tree (render(App())) are not
 * registered — their static values were captured and cannot be re-evaluated.
 * A registered root that is out of the document when a bare forceUpdate()
 * runs drops out of the registry: later bare calls skip it, even once it is
 * back in the document. A bare forceUpdate() also skips a when()/list()/
 * region()/into() root from render(App) or hydrate(App): those register only
 * element roots.
 *
 * The explicit form forceUpdate(App(), parent) force-rehydrates one tree
 * manually and returns its root. It never registers a root or moves a
 * registration: a registered root it reuses keeps its component, and a
 * registered root it replaces (tag change) drops out of the bare
 * forceUpdate() registry. When App() is a tag builder's own result, the walk
 * starts at the root that render() or hydrate() left in the parent, so
 * foreign nodes around it (a <script> in document.body) stay untouched and a
 * root whose tag changed is replaced in place. With several roots in one
 * parent it can only tell them apart by tag: it starts at the first root with
 * the new root's tag, or at the first root if none has that tag. Any other
 * tree (a when()/list()/region()/into() root, or a hand-written NodeModFn,
 * even one that calls div()), and a parent with no root from render() or
 * hydrate() (SSR markup not hydrated yet), is walked from the parent's first
 * non-whitespace child, as hydrate() does, so the tree must come first: a
 * node in front of it, even a <script>, is replaced or taken over by the new
 * tree (a when()/list()/region() tree is built in front of a node of another
 * kind instead), and the old tree stays. An into() root leaves a node of
 * another kind alone, but its new content then lasts only until the next
 * update().
 *
 * Use update() for ordinary reactivity — forceUpdate() is for rare, sweeping
 * changes (e.g. switching the UI language).
 */
export function forceUpdate(): void;
export function forceUpdate(
  nodeModFn: MarkerModifier | (() => MarkerModifier),
  parent?: Element,
): Comment;
export function forceUpdate<TTagName extends SVGTagName>(
  nodeModFn: DetachedSVGElementFactory<TTagName> | (() => DetachedSVGElementFactory<TTagName>),
  parent?: Element,
): SVGElementTagNameMap[TTagName];
export function forceUpdate<TTagName extends ElementTagName = ElementTagName>(
  nodeModFn: NodeModFn<TTagName> | (() => NodeModFn<TTagName>),
  parent?: Element,
): ExpandedElement<TTagName>;
export function forceUpdate<TTagName extends ElementTagName = ElementTagName>(
  nodeModFn?: NodeModFn<TTagName> | (() => NodeModFn<TTagName>),
  parent?: Element,
): ExpandedElement<TTagName> | Comment | void {
  if (nodeModFn !== undefined) {
    const { build } = unwrapComponent(nodeModFn);
    return hydrateRoot(build, parent, true, null);
  }

  // Taken out for the pass: a root registered meanwhile (an onMount that
  // render()s) joins the fresh list, so a sweep cannot shift this walk.
  const roots = forcedRoots;
  forcedRoots = [];
  for (let ref of roots) {
    const root = ref.deref();
    const parentEl = root?.parentNode;
    const component = root?.[COMPONENT];
    // Collected, disconnected or reparented-out-of-an-element roots drop out.
    if (!root || !component || !root.isConnected || !parentEl || parentEl.nodeType !== 1) {
      if (root) root[COMPONENT] = undefined;
      continue;
    }
    try {
      const el = hydrateRoot(component(), parentEl as Element, true, root) as unknown as ForcedRoot;
      // The walk replaces the root only on a tag mismatch — track the new one.
      if (el !== root) {
        root[COMPONENT] = undefined;
        el[COMPONENT] = component;
        ref = new WeakRef(el);
      }
    } catch (error) {
      logError("forceUpdate(): component threw; keeping this root's previous DOM", error);
    }
    forcedRoots.push(ref);
  }
}

function hydrateRoot<TTagName extends ElementTagName>(
  nodeModFn: NodeModFn<TTagName>,
  parent: Element | undefined,
  force: boolean,
  at: Element | null,
): ExpandedElement<TTagName> {
  const targetParent = (parent || document.body) as ExpandedElement<TTagName>;
  const parentNode = targetParent as unknown as Node & ParentNode;
  startHydration(force);
  // A known root (bare forceUpdate()): pin the claim cursor to it so the walk
  // starts exactly there — foreign siblings in the parent are never touched.
  if (at) setCursor(parentNode, at);
  else if (force) {
    // forceUpdate(App(), parent): render() put the root after whatever the
    // container already held, so the walk starts at the root render() or
    // hydrate() left there; foreign nodes on either side stay untouched.
    const tag = getFactoryTag(nodeModFn);
    let root: ForcedRoot | null = null;
    for (let el = parentNode.firstElementChild as ForcedRoot | null; el; el = el.nextElementSibling as ForcedRoot | null) {
      if (!el[ROOT]) continue;
      if (el.localName === tag) { root = el; break; }
      // A when()/list()/region() root is not one of them: it starts at the
      // first child that is not whitespace, below.
      if (tag !== undefined) root ??= el;
    }
    if (root) setCursor(parentNode, root);
    // No root (SSR markup, empty container, a when()/list() root). The
    // container belongs to the app, not to nuclo: step over its template
    // whitespace here so a force pass (which drops stale whitespace text
    // inside the tree it rebuilds) never removes it.
    else skipWhitespaceText(parentNode, false);
  }
  const mark = mountQueueMark();
  let element: ExpandedElement<TTagName>;
  try {
    element = nodeModFn(targetParent, 0) as ExpandedElement<TTagName>;
    const elementNode = element as unknown as Node | null | undefined;
    // Claim failed (empty container or tag mismatch): the factory built a
    // fresh, detached root. Replace the mismatched SSR node at the cursor —
    // or append when there is nothing to replace — so the app is always live
    // in the document. Only the single candidate node is touched; siblings
    // (other roots, scripts) are preserved.
    if (elementNode && elementNode.nodeType === 1 && elementNode.parentNode !== parentNode) {
      const stale = peekChild(parentNode);
      if (stale) {
        const after = stale.nextSibling;
        parentNode.insertBefore(elementNode, stale);
        safeRemoveChild(stale);
        setCursor(parentNode, after);
      } else {
        parentNode.appendChild(elementNode);
        setCursor(parentNode, null);
      }
    }
  } catch (error) {
    // Fresh nodes of the half-built tree are discarded: they may not mount
    // later. Claimed nodes are live in the document and keep their turn.
    cancelMountsSince(mark);
    throw error;
  } finally {
    endHydration();
    // After the pass, not during it: only now is it settled which views a
    // region got, so server markup none of them claimed can be dropped.
    sweepRegions();
  }
  // Claimed nodes were already connected (they're existing SSR output inside
  // the live `parent`); freshly-built replacement nodes just got attached
  // above. Either way, by this point everything nodeModFn() touched is
  // settled in the document, so queued onMount callbacks can fire — but only
  // on this success path. Placed outside the try/finally on purpose: if
  // nodeModFn() throws, the tree it was building is incomplete/inconsistent,
  // so any mounts it had already queued are left Pending rather than fired.
  flushMountQueue();
  markRoot(element);
  return element;
}
