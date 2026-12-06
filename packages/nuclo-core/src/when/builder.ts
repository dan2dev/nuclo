import { createMarkerPair, clearBetweenMarkers, removeRange } from "../shared/dom";
import type { WhenGroup, WhenRuntime } from "./runtime";
import { renderWhenContent, registerWhenRuntime, getWhenRuntime, evaluateActiveCondition, renderContentItems } from "./runtime";
import { isBrowser } from "../shared/environment";
import { isHydrating, isSerializing, claimMarkerPair, peekChild, setCursor, runFreshAtCursor } from "../hydration";
import { applyModifiers } from "../element/factory";
import { getFactoryTag } from "../element/factory-meta";
import { isNode } from "../shared/type-guards";
import type { NodeModifier } from "../element/modifiers";

// A when() block is its modifier function, carrying its branches. Never
// mutated after creation, so chained blocks and every runtime rendered from
// a block share them instead of copying.
const GROUPS = Symbol("nuclo.when.groups");
const ELSE = Symbol("nuclo.when.else");

interface WhenFn<TTagName extends ElementTagName = ElementTagName> {
  (host: ExpandedElement<TTagName>, index: number): Node;
  [GROUPS]: ReadonlyArray<WhenGroup<TTagName>>;
  [ELSE]: ReadonlyArray<WhenContent<TTagName>>;
  when: typeof chainWhen<TTagName>;
  else: typeof chainElse<TTagName>;
}

/** True for a when() modifier. */
export function isWhen(fn: unknown): fn is WhenFn {
  return typeof fn === "function" && GROUPS in fn;
}

/**
 * True when every item only produces nodes: text, a node, an element factory
 * or another such when() block. Anything else acts on the host (attribute
 * objects, on(), resolvers that may return a class) or cannot be told
 * (a nested list(), a custom modifier).
 */
function producesNodes(items: ReadonlyArray<unknown>): boolean {
  for (const item of items) {
    if (typeof item === "function") {
      if (getFactoryTag(item) !== undefined) continue;
      if (!isWhen(item) || !whenProducesNodes(item)) return false;
    } else if (item !== null && typeof item === "object" && !isNode(item)) {
      return false;
    }
  }
  return true;
}

/**
 * True when a list() template element can host this block: the template
 * owns that element's attributes and listeners, so the block's content may
 * only produce nodes.
 */
export function whenProducesNodes(fn: WhenFn): boolean {
  const groups = fn[GROUPS];
  for (let i = 0; i < groups.length; i++) if (!producesNodes(groups[i].content)) return false;
  return producesNodes(fn[ELSE]);
}

/**
 * Encodes the active branch into the start marker so hydration can detect
 * server/client branch mismatches: `when-start-{index}-b{branch}` where
 * branch is the group index, -1 for the else branch, or `n` for none.
 */
function encodeBranch(index: number, activeIndex: number | null) {
  return `when-start-${index}-b${activeIndex === null ? 'n' : activeIndex}`;
}

/**
 * Reads the branch encoded in an SSR start marker.
 * Returns `undefined` for legacy markers without branch info.
 */
function decodeBranch(markerText: string | null): number | null | undefined {
  const match = /-b(n|-?\d+)$/.exec(markerText || '');
  if (!match) return undefined;
  return match[1] === 'n' ? null : parseInt(match[1], 10);
}

/**
 * `before`: a child of `host` to render ahead of (a list() template clone, or
 * the end marker of the block this one is nested in); otherwise appended.
 */
export function renderWhen<TTagName extends ElementTagName>(
  fn: WhenFn<TTagName>,
  host: ExpandedElement<TTagName>,
  index: number,
  before: Node | null = null,
): Node {
  return isHydrating() ? hydrateWhen(fn, host, index) : freshWhen(fn, host, index, before);
}

function freshWhen<TTagName extends ElementTagName>(
  fn: WhenFn<TTagName>,
  host: ExpandedElement<TTagName>,
  index: number,
  before: Node | null,
): Node {
  const { start: startMarker, end: endMarker } = createMarkerPair("when", index, "when-end");
  const runtime = newRuntime(fn, host, index, startMarker, endMarker, null);

  const parent = host as unknown as Node & ParentNode;
  if (before) {
    parent.insertBefore(startMarker, before);
    parent.insertBefore(endMarker, before);
  } else {
    // appendChild, not insertBefore(…, null): a block built by a custom
    // modifier, or fresh at a hydration cursor, relies on the scoped append
    // (see withScopedInsertion()).
    parent.appendChild(startMarker);
    parent.appendChild(endMarker);
  }

  renderWhenContent(runtime);

  // Record which branch was rendered so hydration can detect mismatches.
  // Nothing hydrates a pure client render: its marker text is never read
  // (a forceUpdate() reclaim asks the live runtime), so it is not rewritten.
  if (!isBrowser || isSerializing()) startMarker.textContent = encodeBranch(index, runtime.activeIndex);

  return startMarker;
}

function hydrateWhen<TTagName extends ElementTagName>(
  fn: WhenFn<TTagName>,
  host: ExpandedElement<TTagName>,
  index: number,
): Node {
  const parentNode = host as unknown as Node & ParentNode;

  // No when markers at the cursor (SSR output without Nuclo markers):
  // create new markers and render from scratch.
  const pair = claimMarkerPair(parentNode, "when");
  if (!pair) return runFreshAtCursor(parentNode, () => freshWhen(fn, host, index, null));
  const { start: startMarker, end: endMarker } = pair;
  const groups = fn[GROUPS];
  const elseContent = fn[ELSE];

  // Determine which branch the client wants and which is rendered. A live
  // runtime (forceUpdate() reclaim) knows its actual branch — the marker
  // text only encodes the branch at SSR time and goes stale after
  // client-side toggles.
  const activeIndex = evaluateActiveCondition(groups, elseContent);
  const existing = getWhenRuntime(startMarker);
  const serverBranch = existing ? existing.activeIndex : decodeBranch(startMarker.textContent);
  const branchMatches = !pair.recreated &&
    (serverBranch === undefined || serverBranch === activeIndex);

  if (branchMatches) {
    // Re-run active branch content to register reactivity on existing nodes
    if (activeIndex !== null) {
      const contentToRender = activeIndex >= 0 ? groups[activeIndex].content : elseContent;
      // applyModifiers (not a bare applyNodeModifier): a node that could
      // not be claimed is inserted at the claim cursor instead of dropped.
      // One call per item — every branch item shares the block's `index`,
      // as in renderContentItems.
      for (const item of contentToRender) {
        applyModifiers(host, [item as NodeModifier<TTagName>], index);
      }
    }
    // Remove the SSR nodes the branch did not claim (same as list()).
    removeRange(peekChild(parentNode), endMarker);
  } else {
    // Server rendered a different branch (or the markup is unusable):
    // drop the server content and render the client branch fresh.
    clearBetweenMarkers(startMarker, endMarker);
    if (activeIndex !== null) {
      renderContentItems(activeIndex >= 0 ? groups[activeIndex].content : elseContent, host, index, endMarker);
    }
  }

  // Advance cursor past end marker
  setCursor(parentNode, endMarker.nextSibling);

  newRuntime(fn, host, index, startMarker, endMarker, activeIndex);

  return startMarker;
}

function newRuntime<TTagName extends ElementTagName>(
  fn: WhenFn<TTagName>,
  host: ExpandedElement<TTagName>,
  index: number,
  startMarker: Comment,
  endMarker: Comment,
  activeIndex: number | null,
): WhenRuntime<TTagName> {
  const runtime: WhenRuntime<TTagName> = {
    startMarker,
    endMarker,
    host,
    index,
    groups: fn[GROUPS],
    elseContent: fn[ELSE],
    activeIndex,
  };

  if (isBrowser && !isSerializing()) {
    registerWhenRuntime(runtime);
  }

  return runtime;
}

// Shared by every when() function and reading its branches from `this`:
// a when() block costs one closure, not three plus a property bag.
function chainWhen<TTagName extends ElementTagName>(
  this: WhenFn<TTagName>,
  condition: WhenCondition,
  ...content: WhenContent<TTagName>[]
): WhenBuilder<TTagName> {
  return makeWhen([...this[GROUPS], { condition, content }], this[ELSE]);
}

function chainElse<TTagName extends ElementTagName>(
  this: WhenFn<TTagName>,
  ...content: WhenContent<TTagName>[]
): WhenBuilder<TTagName> {
  return makeWhen(this[GROUPS], content);
}

export function makeWhen<TTagName extends ElementTagName>(
  groups: ReadonlyArray<WhenGroup<TTagName>>,
  elseContent: ReadonlyArray<WhenContent<TTagName>>,
): WhenBuilder<TTagName> {
  const fn = ((host: ExpandedElement<TTagName>, index: number) => renderWhen(fn, host, index)) as WhenFn<TTagName>;
  fn[GROUPS] = groups;
  fn[ELSE] = elseContent;
  fn.when = chainWhen;
  fn.else = chainElse;
  return fn as unknown as WhenBuilder<TTagName>;
}
