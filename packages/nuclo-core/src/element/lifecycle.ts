/**
 * Mount/destroy lifecycle hooks.
 *
 * Two equivalent ways to register them, both funneling into this module:
 *   - `on("mount", cb)` / `on("destroy", cb)`            (./events.ts)
 *   - `{ onMount: cb }` / `{ onDestroy: cb }` attributes  (./attributes.ts)
 *
 * ── Mount timing ─────────────────────────────────────────────────────────
 * A freshly created element is still detached while its own subtree (and,
 * for the initial page render, every ancestor up to the root) is being
 * assembled — nuclo builds a tree fully off-document before attaching it in
 * one shot (render()/hydrate()), and list()/when() do the same for the
 * rows/branches they insert into an already-connected host. So onMount can't
 * fire the instant a modifier runs; the element is queued and the queue is
 * flushed once the surrounding operation (render(), hydrate(), or update())
 * finishes inserting its nodes — at that point the element is guaranteed
 * connected. See flushMountQueue() and its call sites in render.ts/update.ts.
 *
 * ── Destroy timing ───────────────────────────────────────────────────────
 * onDestroy fires eagerly and synchronously the moment nuclo removes the
 * element through its own machinery — see the disposeElementLifecycle() call
 * in shared/dom.ts's cleanupNodeTree(), which every ordinary removal
 * (list()/when() diffing, any safeRemoveChild() call) already goes through.
 * list()'s bulk clear/replace also cleans each row before detaching it, so
 * destroy fires at removal time there too.
 *
 * An element removed through means nuclo never observes (e.g. a raw
 * `node.remove()` or `innerHTML = ''` on a container built by render()) never
 * gets its onDestroy callbacks or onMount cleanups run — not even on a later
 * update(). This file does not use a MutationObserver, and update() only
 * prunes disconnected nodes from its registries without disposing their
 * lifecycles. That never leaks memory (all bookkeeping below is
 * WeakMap-based, exactly like every other nuclo registry — see
 * test/memory/gc-collectability.test.ts), but timers or subscriptions the
 * app started in onMount keep running. Apps that need teardown should remove
 * the subtree through nuclo, e.g. by switching off a when() around it.
 *
 * ── Ordering (parent/child, any depth) ──────────────────────────────────
 * Neither mechanism below cares how many list()s, when()s, or plain
 * component functions wrap an element — every element gets its own
 * independent WeakMap record, keyed by the element itself, so correctness
 * never depends on nesting depth. What nesting *does* affect is the relative
 * order two related elements' callbacks fire in, which follows normal
 * resource-scoping discipline in both directions:
 *  - onMount fires parent-before-child. This falls out of queue order for
 *    free — a parent's own {onMount}/on("mount", ...) modifier is applied
 *    (queuing it) before the child factories in its own modifier list are
 *    even invoked, since applying modifiers is a synchronous, in-order walk.
 *    A child's onMount can safely assume any context the parent's onMount
 *    set up is already in place.
 *  - onDestroy fires child-before-parent (cleanupNodeTree() in shared/dom.ts
 *    recurses into every descendant before disposing the node itself). A
 *    parent's onDestroy can safely release something its children were
 *    still using — they have already run by the time it does.
 * Together: mount is top-down, destroy is bottom-up — the same order a
 * `try { ... } finally { ... }` stack of nested resource scopes unwinds in,
 * applied to the DOM tree instead of the call stack.
 *
 * ── Memory ───────────────────────────────────────────────────────────────
 * Per-element bookkeeping lives in a WeakMap keyed by the element, so it is
 * collectible the instant nothing else references the element — exactly the
 * same shape as list/runtime.ts's and update/registry.ts's registries. The
 * mountQueue holds only WeakRefs, so abandoned builds are collectible even
 * if no later operation flushes the queue. Completed mount callbacks are
 * released immediately; only their returned cleanup survives until destroy.
 */

import { logError } from "../shared/errors";
import { isBrowser } from "../shared/environment";
import { isHydrating, isSerializing } from "../hydration";

type CallbackSlot<T> = T | T[];

// Plain numeric constants rather than `const enum` — this project's tsconfig
// enables erasableSyntaxOnly, which `const enum` (a non-erasable construct:
// it needs its values inlined by the TS compiler itself) is incompatible
// with. Mirrors the same pattern already used by list/template.ts's
// LEAF_TEXT/LEAF_CLASSNAME/SLOT_*/ATTR_* constants.
type LifecycleStateValue = 0 | 1 | 2;
/** Registered, not yet flushed (or already disposed before it could be). */
const STATE_PENDING: LifecycleStateValue = 0;
const STATE_MOUNTED: LifecycleStateValue = 1;
const STATE_DISPOSED: LifecycleStateValue = 2;

interface LifecycleRecord {
  mount: CallbackSlot<MountCallback<Element>> | null;
  destroy: CallbackSlot<DestroyCallback<Element>> | null;
  /**
   * nuclo's own teardown for a marker node (a region's start marker, a
   * view's anchor). Unlike `destroy`, it runs whether or not the node ever
   * mounted: a tree discarded half-built (cancelMountsSince) may already have
   * put a view's content into a live region elsewhere.
   */
  dispose: ((node: Node) => void) | null;
  state: LifecycleStateValue;
}

// Keyed by Node, not Element: comment markers register a disposer too.
const records = new WeakMap<Node, LifecycleRecord>();

/**
 * Count of Pending/Mounted records not yet disposed: at 0,
 * disposeElementLifecycle() has no record to look up.
 */
let liveCount = 0;
/**
 * The element records among them. Without live element callbacks,
 * cleanupNodeTree() can walk childNodes without a mutation-safe snapshot.
 * Marker records (a region's start marker, a view's anchor) are not counted:
 * their disposers only touch region content, never the walked node or its
 * ancestors. A marker disposer that did would have to be counted.
 * Raw DOM removals can leave both counts high, causing only extra work.
 */
let activeCount = 0;

let mountQueue: WeakRef<Node>[] = [];

function shouldSkip() {
  // isSerializing() is checked in addition to isBrowser (unlike on()'s plain
  // DOM-event path) because renderToString() can run under jsdom, where
  // isBrowser is true. A DOM event registered there is inert (nothing ever
  // dispatches it), but a mount callback registered there would actually
  // *run* — including any side effects, like starting a timer or opening a
  // subscription — purely from serializing a page to a string. Skipping
  // registration entirely during serialization avoids that.
  return !isBrowser || isSerializing();
}

/**
 * A new record is Pending and queued exactly once, right here: every later
 * registration for the element finds the record already queued (or already
 * mounted/disposed), so no per-record "queued" flag is needed.
 */
function ensureRecord(node: Node): LifecycleRecord {
  let record = records.get(node);
  if (!record) {
    record = { mount: null, destroy: null, dispose: null, state: STATE_PENDING };
    records.set(node, record);
    liveCount++;
    if (node.nodeType === 1) activeCount++;
    mountQueue.push(new WeakRef(node));
  }
  return record;
}

function pushSlot<T>(slot: CallbackSlot<T> | null, cb: T): CallbackSlot<T> {
  if (slot === null) return cb;
  if (Array.isArray(slot)) {
    slot.push(cb);
    return slot;
  }
  return [slot, cb];
}

/** Registers a mount callback for `element`. See the module doc for timing. */
export function registerMount<TElement extends Element>(
  element: TElement,
  callback: MountCallback<TElement>,
) {
  if (shouldSkip()) return;
  const record = ensureRecord(element);
  // Not reachable through the tag-builder DSL (every modifier — on()/attrs —
  // runs once, synchronously, while the element is still Pending) — only via
  // a direct, manual on("mount", cb)(element, 0) call on an element nuclo has
  // already disposed. Dropped rather than stored so it can't grow the
  // record's callback list for an element that will never mount again.
  if (record.state === STATE_DISPOSED) return;
  // forceUpdate() reclaim, or hydrate() run again over a live tree: the
  // element is already Mounted — its original callbacks stay in force.
  // Re-applied hooks are dropped: mount must not re-fire for an element that
  // never left the document, and repeated passes must not grow the callback
  // slots. A first hydrate() finds every record Pending and registers.
  if (record.state !== STATE_PENDING && isHydrating()) return;
  record.mount = pushSlot(record.mount, callback as MountCallback<Element>);
}

/** Registers a destroy callback for `element`. See the module doc for timing. */
export function registerDestroy<TElement extends Element>(
  element: TElement,
  callback: DestroyCallback<TElement>,
) {
  if (shouldSkip()) return;
  const record = ensureRecord(element);
  if (record.state === STATE_DISPOSED) return; // see registerMount()
  if (record.state !== STATE_PENDING && isHydrating()) return; // see registerMount()
  record.destroy = pushSlot(record.destroy, callback as DestroyCallback<Element>);
}

/**
 * Internal: nuclo's own teardown for a marker node, run once when nuclo
 * removes it (see `dispose` on the record). Idempotent per node, so a
 * forceUpdate() reclaim that passes the same function again changes nothing.
 */
export function setNodeDisposer(node: Node, dispose: (node: Node) => void) {
  if (shouldSkip()) return;
  const record = ensureRecord(node);
  if (record.state === STATE_DISPOSED) return;
  record.dispose = dispose;
}

function runMount(element: Element, callback: MountCallback<Element>, record: LifecycleRecord) {
  if (record.state !== STATE_MOUNTED) return;
  try {
    const cleanup = callback(element);
    if (typeof cleanup === "function") {
      // A mount-returned cleanup takes no arguments (matches the
      // useEffect()/onMount() convention) while DestroyCallback is called
      // with the element — but storing it as-is, uncast wrapper, is safe and
      // avoids allocating a closure for every mount that returns one: JS
      // silently ignores call arguments a function doesn't declare, so
      // runDestroy()'s `callback(element)` just calls `cleanup()` with an
      // extra, unused argument.
      // The callback may synchronously remove itself through a nested update.
      if (record.state === STATE_DISPOSED) runDestroy(element, cleanup);
      else record.destroy = pushSlot(record.destroy, cleanup);
    }
  } catch (error) {
    logError("Error in mount callback", error);
  }
}

function runDestroy(element: Element, callback: DestroyCallback<Element>) {
  try {
    callback(element);
  } catch (error) {
    logError("Error in destroy callback", error);
  }
}

function fireMount(element: Element) {
  // Queued only by ensureRecord(), right after the record was stored. A
  // marker node's record has no mount callbacks; it just turns Mounted here.
  const record = records.get(element)!;
  // Disposed before its queued turn came up (e.g. built and discarded within
  // the same pass) — the mount never observably happened, so don't fire it.
  if (record.state !== STATE_PENDING) return;
  record.state = STATE_MOUNTED;

  const mount = record.mount;
  record.mount = null;
  if (mount === null) return;
  if (Array.isArray(mount)) {
    for (let i = 0; i < mount.length; i++) runMount(element, mount[i], record);
  } else {
    runMount(element, mount, record);
  }
}

/**
 * Flushes every element queued since the last flush, firing its mount
 * callback(s) now that the surrounding render()/hydrate()/update() pass has
 * finished inserting nodes into the (connected) document.
 *
 * Swaps the shared queue out to a local batch before iterating, so a mount
 * callback that itself triggers a nested update() (which pushes onto a fresh
 * queue and flushes it in its own, inner call) can't corrupt or be corrupted
 * by the batch this call is still draining.
 */
export function flushMountQueue() {
  if (mountQueue.length === 0) return;
  const batch = mountQueue;
  mountQueue = [];
  for (let i = 0; i < batch.length; i++) {
    const element = batch[i].deref();
    if (element) fireMount(element as Element);
  }
}

/** Current end of the mount queue — pass it to cancelMountsSince(). */
export function mountQueueMark() {
  return mountQueue.length;
}

/**
 * Cancels the mounts queued since `mark` for elements that never made it into
 * the document: the operation that was building them threw, so they were
 * discarded instead of attached. Left queued, the next flush would fire
 * onMount on a detached element — one nuclo never removes, so its cleanup and
 * onDestroy could never run. Elements that did get attached keep their turn.
 */
export function cancelMountsSince(mark: number) {
  for (let i = mountQueue.length - 1; i >= mark; i--) {
    const element = mountQueue[i].deref();
    if (element && !element.isConnected) disposeElementLifecycle(element);
  }
}

/**
 * Finalizes one element's lifecycle: silently cancels a mount that never got
 * to run (state was still Pending — built and discarded within one pass), or
 * fires its destroy callback(s) (state was Mounted). Idempotent — safe to
 * call more than once for the same element, e.g. once eagerly from
 * cleanupNodeTree() and, redundantly, once more from a fast-path caller that
 * doesn't know whether the eager walk already reached this node.
 */
export function disposeElementLifecycle(node: Node) {
  // Nothing registered is still pending or mounted: no record to probe for.
  if (liveCount === 0) return;
  const record = records.get(node);
  if (!record) return;
  if (record.state === STATE_DISPOSED) return;

  const wasMounted = record.state === STATE_MOUNTED;
  record.state = STATE_DISPOSED;
  liveCount--;
  if (node.nodeType === 1) activeCount--;

  const dispose = record.dispose;
  if (dispose !== null) {
    record.dispose = null;
    try {
      dispose(node);
    } catch (error) {
      logError("Error disposing node", error);
    }
  }

  const element = node as Element;
  if (wasMounted) {
    const destroy = record.destroy;
    if (destroy !== null) {
      if (Array.isArray(destroy)) {
        for (let i = 0; i < destroy.length; i++) runDestroy(element, destroy[i]);
      } else {
        runDestroy(element, destroy);
      }
    }
  }

  // Drop references eagerly instead of waiting for the WeakMap entry to be
  // collected along with the element — the callbacks (and anything they
  // closed over) become unreachable from here immediately.
  record.mount = null;
  record.destroy = null;
}

/** True once the node's queued mount has flushed: nuclo attached the tree it is in. */
export function isMounted(node: Node) {
  return records.get(node)?.state === STATE_MOUNTED;
}

/** Whether cleanup must snapshot children that lifecycle callbacks could mutate. */
export function hasActiveLifecycleRegistrations() {
  return activeCount > 0;
}
