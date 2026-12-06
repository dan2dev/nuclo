import { isFunction } from "../shared/type-guards";
import { registerAttributeResolver } from "../update/reactive-attributes";
import { ENTRY, type ReactiveElement } from "../update/registry";
import { isBrowser } from "../shared/environment";
import { isSerializing } from "../shared/serializing";
import { applyStyleAttribute } from "./inline-style";
import { SVG_NAMESPACE } from "../shared/dom";
import { eventAttributeToProperty, setEventAttribute } from "./event-attributes";
import { registerMount, registerDestroy } from "./lifecycle";
import { isHydrating } from "../hydration";
import {
	initReactiveClassName,
	addStaticClasses,
	mergeReactiveClassName,
	mergeStaticClassName,
	classWritten
} from "./class-name";

type AttributeKey<TTagName extends ElementTagName> = keyof ExpandedElementAttributes<TTagName>;
type AttributeCandidate<TTagName extends ElementTagName> =
  ExpandedElementAttributes<TTagName>[AttributeKey<TTagName>];

/**
 * The value each <select> was last asked to show.
 *
 * A select only accepts a value one of its options carries, and attributes
 * are applied before children — so `select({ value }, option(...), ...)`
 * writes the value into a select that has no options yet and the browser
 * drops it. hydrate()/forceUpdate() have the mirror problem: the value is
 * applied against the old options, which are then re-labelled in place. The
 * element factory therefore re-applies it once the children are settled.
 */
const selectValues = new WeakMap<Element, unknown>();

/**
 * Shows `value` on a <select>. When no option carries it the assignment would
 * only deselect everything, so the previous selection is put back and false
 * is returned.
 */
export function trySelectValue(select: HTMLSelectElement, value: string) {
  if (select.value === value) return true;
  const previous = select.selectedIndex;
  select.value = value;
  if (select.value === value) return true;
  select.selectedIndex = previous;
  return false;
}

/**
 * Sets a <select>'s value, remembered for retrySelectValue(). `false` (no
 * option carries it yet) keeps a reactive value uncached so every update()
 * retries it until an option matches.
 */
function setSelectValue(select: HTMLSelectElement, v: unknown) {
  const value = String(v);
  selectValues.set(select, v);
  return trySelectValue(select, value);
}

/**
 * Re-applies a <select>'s value once its children are built (called by the
 * element factory): the options it needs exist only now.
 */
export function retrySelectValue(el: Element) {
  const value = selectValues.get(el);
  if (value !== undefined) setSelectValue(el as HTMLSelectElement, value);
}

/** Drops a reused <select>'s remembered value before its new build re-applies (or omits) it. */
export function forgetSelectValue(el: Element) {
  selectValues.delete(el);
}

/**
 * Applies a resolved (non-function) attribute value to an element.
 *
 * Module-level rather than a closure inside applySingleAttribute so neither
 * the static-attribute path (the bulk of attributes in list rows) nor a
 * reactive attribute (it is the registered applier) allocates anything per
 * attribute.
 *
 * Returns false when the write did not take (see setSelectValue), which keeps
 * a reactive value from being cached until it does.
 */
export function setAttributeValue(
  el: Element,
  key: string,
  v: unknown,
): boolean | void {
  if (v == null) return;

  // Written below without going through class-name.ts (`class`, or a
  // `className` set as is): a claimed element's stale class is replaced here.
  if (key === 'class' || key === 'className') classWritten(el);
  // Re-setting src, even to the same value, reloads an <iframe> and restarts
  // <video>/<audio>, as srcdoc reloads an <iframe> and data an <object>: a
  // claimed element that already has the value is left alone. An <img> src is
  // re-set, which re-fires its load event for an onLoad attached now.
  if (
    isHydrating()
    && (key === 'src' ? el.localName !== 'img' : key === 'srcdoc' || (key === 'data' && el.localName === 'object'))
    && el.getAttribute(key) === String(v)
  ) return;

  // SVG elements should always use setAttribute for most attributes
  // because many SVG properties are read-only (className included)
  if (el.namespaceURI === SVG_NAMESPACE) {
    setAttr(el, key === 'className' ? 'class' : key, String(v));
  } else if (key in el) {
    // For HTML elements, try to set as property first
    if (key === 'value' && el.localName === 'select') return setSelectValue(el as HTMLSelectElement, v);
    try {
      (el as unknown as Record<string, unknown>)[key] = v;
    } catch {
      // If property is read-only, fall back to setAttribute
      el.setAttribute?.(key, String(v));
    }
  } else {
    setAttr(el, key, String(v));
  }
}

/**
 * setAttribute(), except that a claim leaves an attribute that already holds
 * the value alone: an equal write still queues mutation records and re-parses
 * it (an SVG path's `d`, a viewBox). A host that is no element has nothing to
 * set.
 */
function setAttr(el: Element, name: string, value: string) {
  if (!isHydrating() || el.getAttribute(name) !== value) el.setAttribute?.(name, value);
}

function applyReactiveClassName(el: Element, _key: string, v: unknown) {
  mergeReactiveClassName(el, String(v || ''));
}

/**
 * Makes `resolver` the element's reactive className. Its classes replace each
 * other on update(); static className classes stay alongside them.
 */
export function setReactiveClassName<TTagName extends ElementTagName>(
  el: ExpandedElement<TTagName>,
  resolver: () => unknown,
) {
  const node = el as unknown as Marked;
  initReactiveClassName(node);
  if (!isBrowser || isSerializing()) node[REACTIVE_CLASS] = true;
  registerAttributeResolver(el, 'className', resolver, applyReactiveClassName);
}

// A server build registers no resolver (update() never runs there), yet a
// second reactive className later in the same build still merges with the
// static classes applied in between: such elements carry this mark instead.
// A property, not a WeakSet: a server builds many short-lived elements, and a
// WeakSet's table keeps the size its dead entries gave it.
const REACTIVE_CLASS = Symbol("nuclo.reactiveClassName");
type Marked = ReactiveElement & { [REACTIVE_CLASS]?: true };

// A reactive className is a className resolver in the element's registry
// entry or, in a server build, the mark above. A browser build reads only the
// entry: an element built while serializing keeps the mark, and a later claim
// must not take it for the new build's.
function hasReactiveClassName(el: Marked) {
  const entry = el[ENTRY];
  if (!entry) return (!isBrowser || isSerializing()) && el[REACTIVE_CLASS] === true;
  const resolvers = entry.attributeResolvers;
  for (let i = 0; i < resolvers.length; i++) if (resolvers[i].key === 'className') return true;
  return false;
}

export function applySingleAttribute<TTagName extends ElementTagName>(
  el: ExpandedElement<TTagName>,
  key: AttributeKey<TTagName>,
  raw: AttributeCandidate<TTagName> | undefined,
) {
  if (raw == null) return;
  const k = key as string;

  if (k === "style") {
    applyStyleAttribute(el, raw as unknown as ValueOrFactory<CSSStyleObject>);
    return;
  }

  if (isFunction(raw)) {
    // onMount/onDestroy aren't real DOM events (no native onmount/ondestroy
    // IDL property exists) — checked first so they never fall into the
    // generic on* handling below, which would silently register a dead
    // addEventListener("mount"/"destroy", ...) that the browser never fires.
    if (k === "onMount") {
      registerMount(el as unknown as Element, raw as MountCallback<Element>);
      return;
    }
    if (k === "onDestroy") {
      registerDestroy(el as unknown as Element, raw as DestroyCallback<Element>);
      return;
    }

    // Keep the dominant event path free of event-name normalization.
    if (k === "onClick") {
      setEventAttribute(el as HTMLElement, "onclick", raw as EventListener);
      return;
    }

    if (
      k.charCodeAt(0) === 111 /* o */
      && k.charCodeAt(1) === 110 /* n */
    ) {
      // Camel-cased `on*` props are handlers, not reactive value resolvers.
      const eventProperty = eventAttributeToProperty(k);
      if (eventProperty) {
        setEventAttribute(el as HTMLElement, eventProperty, raw as EventListener);
        return;
      }

      // Preserve runtime compatibility for native lowercase IDL properties
      // passed from untyped JavaScript. Public types reject these names.
      if (k in el) {
        setEventAttribute(el as HTMLElement, k, raw as EventListener);
        return;
      }
    }

    if (raw.length === 0) {
      // Type narrowing: zero-arity function that returns an attribute value
      const resolver = raw as () => AttributeCandidate<TTagName>;

      // For reactive className, we need to track which classes are reactive
      // so we can preserve static classes when the reactive className changes
      if (k === 'className') setReactiveClassName(el, resolver);
      else registerAttributeResolver(el, k, resolver, setAttributeValue);
      return;
    }
    // Non-event functions with parameters fall through and are assigned as-is
    // (same as any other static value), matching previous behavior.
  }

  // A static className merges into the class instead of replacing it.
  const node = el as unknown as Element;
  if (k === 'className') {
    if (hasReactiveClassName(node)) {
      // There's already a reactive className: it keeps these classes too.
      const newClassName = String(raw || '');
      addStaticClasses(node, newClassName);
      mergeStaticClassName(node, newClassName);
    } else {
      mergeStaticClassName(node, String(raw));
    }
    return;
  }
  setAttributeValue(node, k, raw);
}

export function applyAttributes<TTagName extends ElementTagName>(
  element: ExpandedElement<TTagName>,
  attributes: ExpandedElementAttributes<TTagName>,
) {
  // An <input>'s value is sanitized against its type/min/max/step as they
  // stand when it is written (a range input clamps it), so it is applied
  // after the object's other keys — `{ value: 150, max: 200 }` must not
  // clamp to the default max of 100.
  let valueLast = false;
  // for-in over Object.keys() avoids allocating a key array per element —
  // attribute objects are always plain literals, so no prototype keys leak in.
  for (const k in attributes) {
    if (k === 'value' && (element as unknown as Element).localName === 'input') {
      valueLast = true;
      continue;
    }
    const key = k as AttributeKey<TTagName>;
    const value = (attributes as Record<string, unknown>)[k] as
      AttributeCandidate<TTagName> | undefined;
    applySingleAttribute(element, key, value);
  }
  if (valueLast) {
    applySingleAttribute(
      element,
      'value' as AttributeKey<TTagName>,
      (attributes as Record<string, unknown>).value as AttributeCandidate<TTagName> | undefined,
    );
  }
}
