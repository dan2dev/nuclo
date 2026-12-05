/**
 * Typed event listener helper.
 *
 * Usage:
 *   button(
 *     "Click",
 *     on("click", (e) => {
 *       // e and currentTarget are inferred from the native event map
 *     })
 *   )
 *
 * Design notes:
 * - Returns a NodeModFn so it can be used like any other modifier.
 * - Produces no child node (returns void in the modifier body).
 * - Provides strong typing of the event object based on the DOM event name.
 * - Listener records live on the element itself (see event-attributes.ts),
 *   so they are released with it.
 */

import { EVENT_LISTENER, EVENT_LISTENER_CAPTURE, trackListener, type ListenerRecord } from "./event-attributes";
import { logError } from "../shared/errors";
import { isBrowser } from "../shared/environment";
import { registerMount, registerDestroy } from "./lifecycle";
import { markEventModifier } from "./factory-meta";

export { removeAllListeners } from "./event-attributes";

type EventListenerOptions = boolean | AddEventListenerOptions;

function noopEventModifier(_parent: ExpandedElement<ElementTagName>) {}

/**
 * "mount"/"destroy" are pseudo-events: there is no native DOM event to
 * addEventListener for, so on()'s runtime dispatches them here instead of
 * through a TrackedListener. See element/lifecycle.ts for what
 * registerMount()/registerDestroy() actually do and when the callback fires.
 */
function createLifecycleModifier<TTagName extends ElementTagName>(
  kind: "mount" | "destroy",
  callback: (element: HTMLElementTagNameMap[TTagName]) => unknown,
): NodeModFn<TTagName> {
  if (!isBrowser) return noopEventModifier as NodeModFn<TTagName>;

  return function(parent: ExpandedElement<TTagName>) {
    if (!parent) return;
    const el = parent as unknown as HTMLElementTagNameMap[TTagName];
    if (kind === "mount") {
      registerMount(el, callback as MountCallback<HTMLElementTagNameMap[TTagName]>);
    } else {
      registerDestroy(el, callback as DestroyCallback<HTMLElementTagNameMap[TTagName]>);
    }
  };
}

/**
 * One record per on() call, shared by every element the modifier is applied
 * to, and registered directly as the DOM listener (handleEvent lives on the
 * prototype, so there is no wrapper closure per call). Only the capture flag
 * survives from the options: it is the sole one removeEventListener compares.
 */
class TrackedListener implements ListenerRecord {
  name: string;
  listener: TypedEventListener<HTMLElement, Event>;
  kind: ListenerRecord["kind"];

  constructor(name: string, listener: TypedEventListener<HTMLElement, Event>, kind: ListenerRecord["kind"]) {
    this.name = name;
    this.listener = listener;
    this.kind = kind;
  }

  handleEvent(event: Event) {
    try {
      // currentTarget is what `this` would be for a function listener.
      this.listener.call(
        event.currentTarget as HTMLElement,
        event as Event & { currentTarget: HTMLElement },
      );
    } catch (error) {
      logError(`Error in '${this.name}' listener`, error);
    }
  }
}

/**
 * Overload for standard HTMLElement events (strongly typed via lib.dom.d.ts)
 */
export function on<
  K extends NucloHTMLElementEventName,
  TTagName extends NucloHTMLElementTagNameForEvent<K> = NucloHTMLElementTagNameForEvent<K>,
>(
  type: K,
  listener: TypedEventListener<
    HTMLElementTagNameMap[TTagName],
    NucloHTMLElementEventForName<K>
  >,
  options?: EventListenerOptions
): NodeModFn<TTagName>;

/**
 * Fires once, after the element has been created and connected to the live
 * document. Equivalent to `{ onMount: ... }`. May return a cleanup function —
 * equivalent to also registering it with on("destroy", ...).
 *
 * Listed before the generic string overload below on purpose: "mount" is a
 * string too, so a less specific overload earlier would shadow this one.
 */
export function on<TTagName extends ElementTagName = ElementTagName>(
  type: "mount",
  listener: MountCallback<HTMLElementTagNameMap[TTagName]>,
): NodeModFn<TTagName>;

/** Fires once the element has been removed. Equivalent to `{ onDestroy: ... }`. */
export function on<TTagName extends ElementTagName = ElementTagName>(
  type: "destroy",
  listener: DestroyCallback<HTMLElementTagNameMap[TTagName]>,
): NodeModFn<TTagName>;

/**
 * Fallback / custom event overload (arbitrary event names or custom event types).
 * Specify a custom event type with the E generic if needed:
 *   on<"my-event", CustomEvent<MyDetail>>("my-event", e => { ... })
 */
export function on<
  K extends string,
  E extends Event = Event,
  TTagName extends ElementTagName = ElementTagName
>(
  type: K extends "mount" | "destroy" ? never : K,
  listener: TypedEventListener<HTMLElementTagNameMap[TTagName], E>,
  options?: EventListenerOptions
): NodeModFn<TTagName>;

export function on<TTagName extends ElementTagName = ElementTagName>(
  type: string,
  listener:
    | TypedEventListener<HTMLElementTagNameMap[TTagName], Event>
    | MountCallback<HTMLElementTagNameMap[TTagName]>
    | DestroyCallback<HTMLElementTagNameMap[TTagName]>,
  options?: EventListenerOptions
): NodeModFn<TTagName> {
  if (type === "mount" || type === "destroy") {
    return createLifecycleModifier<TTagName>(
      type,
      listener as (element: HTMLElementTagNameMap[TTagName]) => unknown,
    );
  }

  if (!isBrowser) return noopEventModifier as NodeModFn<TTagName>;

  const capture = options === true
    || (options !== null && typeof options === "object" && options.capture === true);
  // type is neither "mount" nor "destroy" past the check above, so listener
  // is really the TypedEventListener member of the union — TS can't narrow a
  // union on a check of a different parameter, hence the cast.
  const record = new TrackedListener(
    type,
    listener as TypedEventListener<HTMLElement, Event>,
    capture ? EVENT_LISTENER_CAPTURE : EVENT_LISTENER,
  );

  // Marked so list() row templates can replay it on cloned rows instead of
  // falling back to a full per-row build (see list/template.ts SLOT_EVENT).
  return markEventModifier(function(parent: ExpandedElement<TTagName>) {
    // Type guard: verify parent is an HTMLElement with addEventListener
    if (!parent || typeof (parent as HTMLElement).addEventListener !== "function") {
      return;
    }

    const el = parent as HTMLElementTagNameMap[TTagName];

    el.addEventListener(type, record, options);

    // Track the listener so removeAllListeners() can detach it later.
    trackListener(el, record);
  });
}
