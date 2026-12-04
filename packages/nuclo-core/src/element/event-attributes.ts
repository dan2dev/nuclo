const ON_DOUBLE_CLICK = "onDoubleClick";

/**
 * `onMount`/`onDestroy` look like `on*` event attributes but aren't real DOM
 * events — there is no native `onmount`/`ondestroy` IDL property for
 * `"onmount" in element` to find, so without this exclusion they'd fall into
 * the generic addEventListener fallback below and silently never fire (the
 * browser never dispatches a "mount"/"destroy" event). attributes.ts special-
 * cases these two keys before ever calling this function; the exclusion here
 * is what makes list/template.ts's row-template analysis correctly bail its
 * skeleton-clone fast path for rows using them too (see element/lifecycle.ts).
 */
const RESERVED_LIFECYCLE_ATTRIBUTES = new Set(["onMount", "onDestroy"]);

/**
 * One record per handler nuclo attached. `kind` says how to release it:
 * an addEventListener registration (bubble or capture phase) from on(), a
 * native IDL handler property (`onclick`, ...), or the addEventListener
 * fallback for an `on*` attribute the element has no IDL property for.
 */
export const EVENT_LISTENER = 0;
export const EVENT_LISTENER_CAPTURE = 1;
const EVENT_PROPERTY = 2;
const EVENT_ATTRIBUTE_LISTENER = 3;

/** An event-attribute handler; `name` is the IDL property or the event type. */
interface AttributeRecord {
  name: string;
  listener: EventListener;
  kind: typeof EVENT_PROPERTY | typeof EVENT_ATTRIBUTE_LISTENER;
}

/**
 * An on() registration. The record is itself the registered listener (an
 * EventListenerObject), so on() needs no wrapper closure per call.
 */
export interface ListenerRecord extends EventListenerObject {
  name: string;
  kind: typeof EVENT_LISTENER | typeof EVENT_LISTENER_CAPTURE;
}

type TrackedEvent = AttributeRecord | ListenerRecord;

type TrackedEvents = TrackedEvent | TrackedEvent[];

/**
 * Every handler nuclo attached to an element, stored on the element itself
 * under a symbol: cleanup reads one property per removed element whether or
 * not it has handlers. A property rather than a WeakMap because the WeakMap
 * write was most of the cost of attaching a listener and retained about twice
 * the memory (bench/events-store.browser.html). The common single-handler
 * case stores its record directly; an array is allocated only for a second
 * handler. on() shares one record across every element its modifier is
 * applied to. Released by assigning undefined — `delete` would push the
 * element into slow dictionary-mode properties.
 */
const EVENTS = Symbol("nuclo.events");

interface EventHost {
  [EVENTS]?: TrackedEvents;
}

function addRecord(element: EventHost, tracked: TrackedEvents | undefined, record: TrackedEvent) {
  if (tracked === undefined) element[EVENTS] = record;
  else if (Array.isArray(tracked)) tracked.push(record);
  else element[EVENTS] = [tracked, record];
}

/** Records an on() listener so removeAllListeners() can detach it later. */
export function trackListener(element: EventTarget & EventHost, record: ListenerRecord) {
  const tracked = element[EVENTS];
  if (tracked === record || (Array.isArray(tracked) && tracked.includes(record))) return;
  addRecord(element, tracked, record);
}

function matches(record: TrackedEvent, kind: AttributeRecord["kind"], name: string): record is AttributeRecord {
  return record.kind === kind && record.name === name;
}

function findRecord(tracked: TrackedEvents, kind: AttributeRecord["kind"], name: string) {
  if (!Array.isArray(tracked)) return matches(tracked, kind, name) ? tracked : undefined;
  for (let i = 0; i < tracked.length; i++) {
    const record = tracked[i];
    if (matches(record, kind, name)) return record;
  }
  return undefined;
}

function isListenerRecord(record: TrackedEvent): record is ListenerRecord {
  return record.kind <= EVENT_LISTENER_CAPTURE;
}

function release(element: HTMLElement, record: TrackedEvent) {
  if (isListenerRecord(record)) {
    element.removeEventListener(record.name, record, record.kind === EVENT_LISTENER_CAPTURE);
  } else if (record.kind === EVENT_PROPERTY) {
    const target = element as unknown as Record<string, unknown>;
    // Leave a handler that external code replaced after our assignment alone.
    if (target[record.name] === record.listener) target[record.name] = null;
  } else {
    element.removeEventListener(record.name, record.listener);
  }
}

/** Converts a public camel-cased event attribute to its native IDL property. */
export function eventAttributeToProperty(attribute: string): string | null {
  if (
    attribute.length <= 2
    || attribute.charCodeAt(0) !== 111 /* o */
    || attribute.charCodeAt(1) !== 110 /* n */
  ) {
    return null;
  }

  const firstEventCharacter = attribute.charCodeAt(2);
  if (firstEventCharacter < 65 /* A */ || firstEventCharacter > 90 /* Z */) {
    return null;
  }

  if (RESERVED_LIFECYCLE_ATTRIBUTES.has(attribute)) return null;
  if (attribute === ON_DOUBLE_CLICK) return "ondblclick";
  return attribute.toLowerCase();
}

/** Assigns an event attribute, falling back when the IDL property is absent. */
export function setEventAttribute(
  element: HTMLElement & EventHost,
  property: string,
  listener: EventListener,
) {
  const native = property in element;
  const kind = native ? EVENT_PROPERTY : EVENT_ATTRIBUTE_LISTENER;
  const name = native ? property : property.slice(2);
  const tracked = element[EVENTS];
  const record = tracked === undefined ? undefined : findRecord(tracked, kind, name);

  if (native) {
    (element as unknown as Record<string, unknown>)[property] = listener;
  } else if (record?.listener !== listener) {
    if (record) element.removeEventListener(name, record.listener);
    element.addEventListener(name, listener);
  }

  if (record) record.listener = listener;
  else addRecord(element, tracked, { name, listener, kind });
}

/**
 * Detaches every handler nuclo attached to `element` — on() listeners and
 * event attributes (called when nuclo removes or re-claims the element).
 */
export function removeAllListeners(element: HTMLElement & EventHost) {
  const tracked = element[EVENTS];
  if (tracked === undefined) return;
  if (Array.isArray(tracked)) {
    for (let i = 0; i < tracked.length; i++) release(element, tracked[i]);
  } else {
    release(element, tracked);
  }
  element[EVENTS] = undefined;
}
