/**
 * Shared types and registries for reactive nodes.
 * Single source of truth — imported by reactive-text.ts and reactive-attributes.ts.
 *
 * Registry structure: the iteration sets only hold WeakRefs; the entries live
 * on the node itself under the ENTRY symbol, one flat object per node (its
 * WeakRef plus its reactive state). Storing entries in a strongly-held map
 * would pin the node in memory forever; owned by the node, the whole entry is
 * collectible as soon as the node is unreachable — and reading it is a
 * property load instead of a WeakMap hash probe on every update() visit.
 * Each site reads `node[ENTRY]` itself rather than through a shared accessor,
 * so it keeps its own type feedback: the text sites only ever see text nodes.
 *
 * Dead WeakRefs left in the iteration sets are pruned by the notify passes as
 * they iterate (deref() === undefined, or node disconnected). Registration is
 * the hottest path in list-heavy renders (one text node + often one element
 * per row), so no per-node FinalizationRegistry is used here: its register()
 * cost per row outweighs keeping the sets tidy between updates, and a stale
 * husk is just an empty WeakRef until a pass or track() sweeps it.
 */

import { all, track, ELEMENT_KIND, TEXT_KIND } from "./scope";

export type TextResolver = () => unknown;

/**
 * A reactive text node. Resolver results render with the DSL's text
 * semantics: nullish and non-primitive values render as "".
 */
export interface ReactiveTextEntry {
  ref: WeakRef<Text>;
  resolver: TextResolver;
  lastValue: string;
}

export type AttributeResolver = () => unknown;

/**
 * Writes a resolved value to the element. A shared module-level function
 * (not a per-registration closure), so a reactive attribute costs no closure.
 * Returning `false` reports that the write did not take (a <select> value
 * whose <option> does not exist yet): the value is then not cached, so the
 * next update() applies it again.
 */
export type AttributeApplier = (this: AttributeResolverRecord, element: Element, key: string, value: unknown) => boolean | void;

export interface AttributeResolverRecord {
  key: string;
  resolver: AttributeResolver;
  apply: AttributeApplier;
  lastValue: unknown;
  /**
   * Reactive style only: the properties last written, in order, as
   * [name, value, name, value, …]. See applyReactiveStyle().
   */
  written: string[] | undefined;
}

export interface ReactiveElementEntry {
  ref: WeakRef<Element>;
  /**
   * Flat keyed array rather than a Map: elements almost always carry one or
   * two reactive attributes, so linear key lookup on registration beats a Map
   * allocation per element, and the per-update flush iterates with a plain
   * index loop (no iterator/destructuring allocations). Always exactly as
   * long as its records: see registerReactiveElement().
   */
  attributeResolvers: AttributeResolverRecord[];
}

/**
 * Where a node keeps its entry. Cleared by assigning undefined, never with
 * `delete`: deleting would drop the node out of fast property mode.
 */
export const ENTRY = Symbol("nuclo.reactive");

/** A text node as the registry sees it: its entry, if registered, under ENTRY. */
export type ReactiveText = Text & { [ENTRY]?: ReactiveTextEntry };
/** An element as the registry sees it: its entry, if registered, under ENTRY. */
export type ReactiveElement = Element & { [ENTRY]?: ReactiveElementEntry };

/** Iteration set of weak references to reactive text nodes (owned by the scope index). */
export const reactiveTextNodes = all[TEXT_KIND] as Set<WeakRef<ReactiveText>>;

/** Iteration set of weak references to reactive elements (owned by the scope index). */
export const reactiveElements = all[ELEMENT_KIND] as Set<WeakRef<ReactiveElement>>;

/** WeakMap-shaped views of the entries, for tests and tooling. Unused by the library, so tree-shaken. */
function entryStore<TNode extends Node, TEntry>() {
  type Host = TNode & { [ENTRY]?: TEntry };
  return {
    get(node: Host) { return node[ENTRY]; },
    has(node: Host) { return node[ENTRY] !== undefined; },
    set(node: Host, entry: TEntry) { node[ENTRY] = entry; },
    delete(node: Host) {
      if (node[ENTRY] === undefined) return false;
      node[ENTRY] = undefined;
      return true;
    },
  };
}
export const reactiveTextNodesByNode = /* @__PURE__ */ entryStore<Text, ReactiveTextEntry>();
export const reactiveElementsByNode = /* @__PURE__ */ entryStore<Element, ReactiveElementEntry>();

/**
 * Registers a reactive text node. Re-registration (e.g. repeated hydration)
 * replaces the resolver and last value in place.
 */
export function registerReactiveTextNode(node: ReactiveText, resolver: TextResolver, lastValue: string) {
  const existing = node[ENTRY];
  if (existing) {
    existing.resolver = resolver;
    existing.lastValue = lastValue;
    return;
  }
  const ref = new WeakRef(node);
  track(TEXT_KIND, ref);
  node[ENTRY] = { ref, resolver, lastValue };
}

/**
 * Returns the element's reactive entry, creating and registering it on first
 * use. `record` becomes the source of its key, replacing the record already
 * registered for that key. The array is created holding the first record and
 * grown with concat(): both allocate exactly what is used, where `[]` grown
 * by a store keeps a 17-slot backing store for life.
 */
export function registerReactiveElement(element: ReactiveElement, record?: AttributeResolverRecord): ReactiveElementEntry {
  let entry = element[ENTRY];
  if (!entry) {
    const ref = new WeakRef(element);
    entry = { ref, attributeResolvers: record ? [record] : [] };
    track(ELEMENT_KIND, ref);
    element[ENTRY] = entry;
  } else if (record) {
    const resolvers = entry.attributeResolvers;
    let i = 0;
    while (i < resolvers.length && resolvers[i].key !== record.key) i++;
    if (i < resolvers.length) resolvers[i] = record;
    else entry.attributeResolvers = resolvers.concat(record);
  }
  return entry;
}

/**
 * forceUpdate() reclaim: drops the element's resolvers (the new build
 * registers its own) but keeps the registration. Unregistering would mint a
 * new WeakRef on re-registration and strand the old one — still live, so
 * never swept — in every scope member set that holds it.
 */
export function resetReactiveElement(element: ReactiveElement) {
  const entry = element[ENTRY];
  if (entry) entry.attributeResolvers.length = 0;
}

/**
 * forceUpdate() reclaim of a text node the new build makes static: an
 * existing registration is kept (same reason as resetReactiveElement) and
 * pinned to the static text.
 */
export function freezeReactiveTextNode(node: ReactiveText, text: string) {
  const entry = node[ENTRY];
  if (entry) {
    entry.resolver = () => text;
    entry.lastValue = text;
  }
}

/** Unregisters a reactive text node (called when nuclo removes it). */
export function cleanupReactiveTextNode(node: ReactiveText) {
  const entry = node[ENTRY];
  if (entry) {
    reactiveTextNodes.delete(entry.ref);
    node[ENTRY] = undefined;
  }
}

/** Unregisters a reactive element (called when nuclo removes it). */
export function cleanupReactiveElement(element: ReactiveElement) {
  const entry = element[ENTRY];
  if (entry) {
    reactiveElements.delete(entry.ref);
    element[ENTRY] = undefined;
  }
}
