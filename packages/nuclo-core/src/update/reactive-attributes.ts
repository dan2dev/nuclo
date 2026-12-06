import { logError } from "../shared/errors";
import { membersOf, ELEMENT_KIND, type UpdateScope } from "./scope";
import { ENTRY, reactiveElements, registerReactiveElement, type ReactiveElement } from "./registry";
import type { AttributeApplier, AttributeResolver, AttributeResolverRecord } from "./registry";
import { isBrowser } from "../shared/environment";
import { isSerializing } from "../shared/serializing";

const UNSET_LAST_VALUE = {};

/** A record that has applied nothing yet. Registered by nobody: the caller owns it. */
export function createAttributeRecord(key: string, resolver: AttributeResolver, apply: AttributeApplier): AttributeResolverRecord {
  return { key, resolver, apply, lastValue: UNSET_LAST_VALUE, written: undefined };
}

/**
 * Re-evaluates one record and applies its value when it changed. A resolver
 * or applier that throws is logged and leaves the record as it was.
 */
export function updateAttributeRecord(element: Element, record: AttributeResolverRecord) {
  try {
    const nextValue = record.resolver();
    // Objects/arrays may be mutated in place (e.g. style objects), so only
    // primitives are compared against the last applied value.
    const cacheable = nextValue === null || typeof nextValue !== "object";
    if (cacheable && Object.is(nextValue, record.lastValue)) return;
    // A method call: the applier may keep state on its record (`this`).
    const applied = record.apply(element, record.key, nextValue);
    record.lastValue = cacheable && applied !== false ? nextValue : UNSET_LAST_VALUE;
  } catch (e) {
    logError(`Failed to update reactive attribute: ${record.key}`, e);
  }
}

/**
 * Makes `resolver` the reactive source of `element`'s `key`: applied now and
 * re-evaluated on every update(). Registering a key again replaces its
 * previous resolver. During SSR the value is applied once and nothing is
 * registered (update() never runs server-side).
 */
export function registerAttributeResolver<TTagName extends ElementTagName>(
  element: ExpandedElement<TTagName>,
  key: string,
  resolver: AttributeResolver,
  apply: AttributeApplier,
) {
  const el = element as unknown as Element;
  const record = createAttributeRecord(key, resolver, apply);
  if (isBrowser && !isSerializing()) registerReactiveElement(el, record);
  updateAttributeRecord(el, record);
}

/**
 * Re-evaluates the attribute resolvers of every registered reactive element
 * (under `scope`'s roots, if given). Disconnected and collected elements are
 * pruned as the pass goes.
 */
export function notifyReactiveElements(scope?: UpdateScope) {
  if (!scope) return notifyElementSet(reactiveElements);
  for (const root of scope.roots) notifyElementSet(membersOf(root, ELEMENT_KIND) as Set<WeakRef<ReactiveElement>>);
}

function notifyElementSet(set: Set<WeakRef<ReactiveElement>>) {
  for (const ref of set) {
    const el = ref.deref();
    const entry = el && el[ENTRY];
    // A scope member whose element was unregistered and registered again
    // (forceUpdate() reclaim) is stale: its live entry carries a newer ref.
    if (!entry || entry.ref !== ref || !el.isConnected) {
      if (entry && entry.ref === ref) el[ENTRY] = undefined;
      set.delete(ref);
      reactiveElements.delete(ref);
      continue;
    }

    const resolvers = entry.attributeResolvers;
    for (let i = 0; i < resolvers.length; i++) updateAttributeRecord(el, resolvers[i]);
  }
}
