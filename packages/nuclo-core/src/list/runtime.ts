/**
 * Keyed list runtime: renders `list(provider, render)` blocks and keeps their
 * DOM rows in sync with the provider's items on every update().
 *
 * sync() is a keyed diff over item identity (===):
 *  1. skip when the items are unchanged (compared against the records),
 *  2. trim rows that already back the same item at the same position from both
 *     ends — pure appends, prepends, insertions and deletions then need no
 *     keying structures at all,
 *  3. key the remaining window by item identity (same-position rows pinned
 *     first, duplicate items matched FIFO), remove the rows whose item is gone,
 *  4. place the window anchored backwards from the row after it: survivors on
 *     the longest increasing subsequence of old positions never move, and
 *     freshly built rows are inserted straight into the parent.
 * Template rows that survive a sync then re-run their dynamic leaves; fresh
 * rows were just built with current values.
 */
import { createMarkerPair, clearBetweenMarkers, removeRange, safeRemoveChild, cleanupNodeTree, setMarkerRelease } from "../shared/dom";
import { trySelectValue } from "../element/attributes";
import { isHydrating, isSerializing, claimMarkerPair, peekChild, setCursor, runFreshAtCursor } from "../hydration";
import type { ListRuntime, ListItemRecord, Waiting } from "./types";
import { all, membersOf, track, LIST_KIND, type UpdateScope } from "../update/scope";
import { isBrowser } from "../shared/environment";
import { getFactoryMods, getFactoryTag } from "../element/factory-meta";
import { analyzeFactory, buildStaticRow, prepareSkeleton, holdHandlers, instantiateTemplate, flushRowLeaves, cleanupTemplateRow, openLeaves, type ListTemplate } from "./template";
import { mountQueueMark, cancelMountsSince } from "../element/lifecycle";
import { isViewAnchor } from "../region/runtime";
import { logError } from "../shared/errors";

/**
 * Registry of active list runtimes.
 *
 * The iteration set only holds WeakRefs; the runtime itself lives in a
 * WeakMap keyed by its start marker. This keeps the global registry free of
 * strong references to the runtime (which holds the host element, records,
 * and markers), so removing a list's DOM subtree makes the whole runtime
 * collectible — even if update() is never called again. Dead refs are pruned
 * by updateListSet() and swept by track() as registrations grow.
 */
const activeListRuntimes = all[LIST_KIND] as Set<WeakRef<Comment>>;
const listRuntimeByMarker = new WeakMap<Comment, ListRuntime<unknown, ElementTagName>>();

function registerListRuntime(startMarker: Comment, runtime: ListRuntime<unknown, ElementTagName>) {
  const existing = listRuntimeByMarker.get(startMarker);
  listRuntimeByMarker.set(startMarker, runtime);
  // Re-registration for the same markers (forceUpdate() reclaim): see
  // registerWhenRuntime() — adding another WeakRef would only grow the set.
  // The rows now carry the new build's handlers: the old ones stop here.
  if (existing) undelegate(existing);
  else track(LIST_KIND, new WeakRef(startMarker));
}

function normalizeItems<TItem>(items: ListItemsInput<TItem>): readonly TItem[] {
  return Array.isArray(items) ? items : Array.from(items);
}

/**
 * Resolves a render() result — a tag-builder factory / NodeModFn (called with
 * the host) or an already-built element — to the row node. A into() is a row
 * too: its anchor stands in the list and its content lives in the region, so
 * the row leaving the list takes the content with it. Anything else (null,
 * primitives, attribute objects, other non-element nodes) renders no row.
 */
function toRowElement<TTagName extends ElementTagName>(
  result: unknown,
  host: ExpandedElement<TTagName>,
  index: number,
): ExpandedElement<TTagName> | null {
  const value = typeof result === "function" ? (result as NodeModFn<TTagName>)(host, index) : result;
  if (value === null || typeof value !== "object") return null;
  return "tagName" in value || isViewAnchor(value as Node) ? (value as ExpandedElement<TTagName>) : null;
}

/**
 * Renders one item into its record (null when it renders no row). The render
 * function runs once per row, whichever way the row is built: a row that
 * does not fit the template is built from the same factories.
 *
 * Row-template fast path: rows from the same render function share their
 * structure, so every row — the first included — is a skeleton clone + leaf
 * patch instead of a full per-element build. A list showing a single item
 * (`many` false: a router page, a view keyed by identity) builds it like any
 * other element until it shows more: the template, and the handler
 * delegation that comes with it (see TemplateNode.held), pay off over rows.
 */
function renderRow<TItem, TTagName extends ElementTagName>(
  runtime: ListRuntime<TItem, TTagName>,
  item: TItem,
  index: number,
  many: boolean,
): ListItemRecord<TItem, TTagName> | null {
  const template = runtime.template;
  const result = runtime.renderItem(item, index);

  if (template !== null && (many || template !== undefined) && isBrowser && !isHydrating() && !isSerializing()) {
    const mods = getFactoryMods(result);
    if (mods !== undefined) {
      const active = template === undefined ? activateTemplate(runtime, result, mods) : template;
      if (active) {
        const clone = active.skeleton.cloneNode(true) as Element;
        const leaves = openLeaves(active.tmpl);
        const mark = mountQueueMark();
        if (getFactoryTag(result) === active.tmpl.tag && instantiateTemplate(active.tmpl, mods, clone, leaves, index, 0)) {
          // The first row fits: the rows' handlers are delegated from now on.
          if (template === undefined && active.tmpl.held !== null) delegate(runtime);
          return { item, element: clone as unknown as ExpandedElement<TTagName>, dyn: leaves };
        }
        // Heterogeneous rows: deactivate and build this row normally. The
        // abandoned clone is disconnected and registered nothing — plain
        // garbage, once whatever a when() block built in it is kept from mounting.
        cancelMountsSince(mark);
      }
    }
    runtime.template = null;
  }
  const element = toRowElement(result, runtime.host, index);
  return element && { item, element, dyn: null };
}

/**
 * Analyzes the first row into the list's template: its slot program and a
 * skeleton built from the row's static slots. Null when the row's shape is
 * not supported.
 */
function activateTemplate<TItem, TTagName extends ElementTagName>(
  runtime: ListRuntime<TItem, TTagName>,
  result: unknown,
  mods: readonly unknown[],
): ListTemplate | null {
  const tmpl = analyzeFactory(getFactoryTag(result)!, mods);
  const skeleton = tmpl && (buildStaticRow(tmpl, mods).cloneNode(true) as Element);
  if (!tmpl || !prepareSkeleton(tmpl, skeleton!)) return null;
  // A host no event reaches — a DocumentFragment the list was built into —
  // leaves the handlers on the rows.
  const host = runtime.host as unknown as Node;
  if (host.nodeType === 1 || "host" in host) holdHandlers(tmpl);
  runtime.rowShape = tmpl;
  if (tmpl.subtreeEvents) setMarkerRelease(runtime.startMarker, releaseTemplateRows);
  return (runtime.template = { tmpl, skeleton: skeleton! });
}

/**
 * Releases a row's bookkeeping before its DOM goes. A template-built row
 * (`dyn !== null`) holds nothing cleanupNodeTree() would find except event
 * handlers, and its slot program says exactly where those are.
 */
function cleanupRow<TItem, TTagName extends ElementTagName>(
  runtime: ListRuntime<TItem, TTagName>,
  record: ListItemRecord<TItem, TTagName>,
) {
  const node = record.element as unknown as Node;
  const shape = runtime.rowShape;
  // `dyn` is never written after the record is made: a null stored into a
  // field that only held leaf arrays changes its type, and V8 throws away
  // every optimized function that built records (renderRow) to recompile it.
  if (record.dyn !== null && shape) cleanupTemplateRow(shape, node as Element);
  else cleanupNodeTree(node);
}

/**
 * Per event type, the lists delegating it on a host, behind the one capture
 * listener the host gets for that type. Weakly: a list wiped from the host
 * by hand goes with its markers, as it did with handlers on its rows.
 */
const DELEGATING = Symbol("nuclo.delegating");
type Delegating = WeakRef<ListRuntime<unknown, ElementTagName>>[];
type DelegateHost = Node & { [DELEGATING]?: Map<string, Delegating> };
/** Keeps a delegating list as long as its start marker: update() stops tracking one taken out of the document. */
const delegating = new WeakMap<Comment, ListRuntime<unknown, ElementTagName>>();

/**
 * Delegates the rows' `on*` handlers (TemplateNode.held) to the host's
 * capture listener for each of their event types, which finds the handlers
 * an event reaches (see dispatchRow()).
 */
function delegate<TItem, TTagName extends ElementTagName>(runtime: ListRuntime<TItem, TTagName>) {
  const host = runtime.host as unknown as DelegateHost;
  const types = (host[DELEGATING] ??= new Map<string, Delegating>());
  const list = runtime as ListRuntime<unknown, ElementTagName>;
  delegating.set(runtime.startMarker, list);
  runtime.delegate = true;
  for (const type of new Set(runtime.rowShape!.held!.map((handler) => handler.type))) {
    let lists = types.get(type);
    if (lists === undefined) {
      const added: Delegating = [];
      types.set(type, added);
      host.addEventListener(type, (event) => dispatchHost(added, event), true);
      lists = added;
    } else dispatchHost(lists, null);
    lists.push(new WeakRef(list));
  }
}

/**
 * The host's listener for one event type: runs dispatchRow() for each list
 * delegating it there (none for a null `event`), and drops the lists gone
 * with their markers or undelegated.
 */
function dispatchHost(lists: Delegating, event: Event | null) {
  let kept = 0;
  for (let i = 0; i < lists.length; i++) {
    const runtime = lists[i].deref();
    if (runtime === undefined || !runtime.delegate) continue;
    lists[kept++] = lists[i];
    if (event !== null) dispatchRow(runtime, event);
  }
  lists.length = kept;
}

function undelegate<TItem, TTagName extends ElementTagName>(runtime: ListRuntime<TItem, TTagName>) {
  if (!runtime.delegate) return;
  runtime.delegate = false;
  forgetWaiting(runtime, true);
  delegating.delete(runtime.startMarker);
}

/** An event done with the row (all its handlers ran, or it stopped): the row is not kept for it. */
function settled<TItem, TTagName extends ElementTagName>(runtime: ListRuntime<TItem, TTagName>, wait: Waiting) {
  const waiting = runtime.waiting;
  const i = waiting ? waiting.indexOf(wait) : -1;
  if (waiting && i !== -1) waiting.splice(i, 1);
}

/**
 * Takes off the listeners delegated events left on row elements. An event
 * stopped before it got to one leaves it waiting for the next event of its
 * type, which an element whose events are always stopped first (an app
 * listener calling stopImmediatePropagation()) never gets: they would pile
 * up. `all`: those of events still being dispatched as well. `current`: an
 * event being dispatched again, whose earlier dispatch was stopped.
 */
function forgetWaiting<TItem, TTagName extends ElementTagName>(runtime: ListRuntime<TItem, TTagName>, all: boolean, current: Event | null = null) {
  const waiting = runtime.waiting;
  if (waiting === null) return;
  let kept = 0;
  for (let i = 0; i < waiting.length; i++) {
    const wait = waiting[i];
    // eventPhase is 0 once an event's dispatch is over.
    if (!all && wait.event.eventPhase !== 0 && wait.event !== current) waiting[kept++] = wait;
    else wait.at.removeEventListener(wait.event.type, wait.run);
  }
  waiting.length = kept;
}

/**
 * Finds the handlers of the row the event is in — from the target up to the
 * row, only the target's for a non-bubbling event — and has each run by a
 * one-time listener on its own element. The event gets there after this
 * capture listener, where the element's own handler would have run: `this`,
 * `currentTarget`, `eventPhase`, the order against listeners on other
 * elements, stopPropagation() and a throw work as they did for it, and
 * `return false` cancels the event. On its own element it runs after the
 * listeners already there.
 *
 * A handler's element is found by its place in the row (see HeldHandler):
 * the row keeps no reference to it.
 */
function dispatchRow<TItem, TTagName extends ElementTagName>(runtime: ListRuntime<TItem, TTagName>, event: Event) {
  forgetWaiting(runtime, false, event);
  // The rows' parent: the host, unless app code moved the list's nodes
  // (wrapped them, or took them out to put back).
  const parent = runtime.startMarker.parentNode;
  if (parent === null || event.cancelBubble) return;
  const shape = runtime.rowShape!;
  // The target and its ancestors up to its row, deepest first.
  let chain: Node[] = [];
  let node: Node | null = event.target as Node;
  while (node !== null && node.parentNode !== parent) {
    chain.push(node);
    node = node.parentNode;
  }
  // Light-DOM content a row's <slot> shows: the event goes through the slot,
  // the content's parents do not.
  if (node === null && event.bubbles) {
    const path = event.composedPath() as Node[];
    const i = path.indexOf(parent) - 1;
    if (i >= 0 && path[i].parentNode === parent) {
      node = path[i];
      let k = i;
      while (k > 0 && path[k - 1].parentNode === path[k]) k--;
      chain = path.slice(k, i);
    }
  }
  // Not in a row of this list's shape (a marker, a static sibling, a row of
  // another list on the host): no record to look for.
  if (node === null || (node as Element).localName !== shape.tag) return;
  chain.push(node);
  const row = node;
  // The row of the previous event first: a stream of events (pointer moves,
  // typing) stays on one row. Then a scan.
  const records = runtime.records;
  let index = runtime.hit;
  if (index >= records.length || (records[index].element as unknown as Node) !== row) {
    index = 0;
    while (index < records.length && (records[index].element as unknown as Node) !== row) index++;
    if (index === records.length) return;
    runtime.hit = index;
  }
  const leaves = records[index].dyn;
  if (!leaves) return;
  const held = shape.held!;
  const type = event.type;
  const property = "on" + type;
  const depth = chain.length - 1;
  // The place (see HeldHandler) of the chain's element at each depth below the row.
  const tags = new Array<string>(depth);
  const nth = new Array<number>(depth);
  for (let d = 1; d <= depth; d++) {
    const tag = (chain[depth - d] as Element).localName;
    let n = 0;
    for (let sibling = (chain[depth - d] as Element).previousElementSibling; sibling !== null; sibling = sibling.previousElementSibling) {
      if (sibling.localName === tag) n++;
    }
    tags[d - 1] = tag;
    nth[d - 1] = n;
  }
  // The elements to run, each followed by its handler, deepest first.
  const due: unknown[] = [];
  for (let d = depth; d >= (event.bubbles ? 0 : depth); d--) {
    for (let h = 0; h < held.length; h++) {
      const handler = held[h];
      if (handler.tags.length !== d || handler.type !== type) continue;
      let k = 0;
      while (k < d && handler.tags[k] === tags[k] && handler.nth[k] === nth[k]) k++;
      if (k < d) continue;
      const element = chain[depth - d];
      // An element with a handler of its own runs that one, as it took the
      // handler's property: a forceUpdate() that failed partway reclaimed it,
      // or app code set it.
      if (typeof (element as unknown as Record<string, unknown>)[property] !== "function") due.push(element, leaves[shape.leafCount + h]);
    }
  }
  if (due.length === 0) return;
  // The next element gets the listener once the one below it has run, so an
  // event stopped there leaves nothing behind. Another event passing an
  // element first (dispatched meanwhile, or a later one when this one was
  // stopped before it got there) leaves the listener for its own. That runs
  // nothing for a row the list took out (its handlers were released; one
  // taken out by hand runs on), or once the list was rebuilt: a
  // forceUpdate() gave the rows their own handlers, which run instead.
  let next = 0;
  const run = function (this: Node, current: Event) {
    if (current !== event) return;
    this.removeEventListener(type, run);
    if (!runtime.delegate || (row.parentNode !== runtime.startMarker.parentNode && !runtime.records.some((record) => (record.element as unknown as Node) === row))) {
      return settled(runtime, wait);
    }
    const handler = due[next + 1] as (this: Node, event: Event) => unknown;
    next += 2;
    try {
      if (handler.call(this, event) === false) event.preventDefault();
    } finally {
      // A handler that undelegated the list (a forceUpdate()): the next
      // element would run nothing, and nothing would take a listener off it.
      if (next < due.length && !event.cancelBubble && runtime.delegate) {
        wait.at = due[next] as Node;
        wait.at.addEventListener(type, run);
      } else settled(runtime, wait);
    }
  };
  const wait: Waiting = { event, at: due[0] as Node, run };
  (runtime.waiting ??= []).push(wait);
  wait.at.addEventListener(type, run);
}

/**
 * An ancestor is removing the whole list (a when() around it closed, the row
 * it stands in left): the cleanup walk finds everything in the rows except
 * the handlers template rows hold as plain properties.
 */
function releaseTemplateRows(startMarker: Node) {
  const runtime = listRuntimeByMarker.get(startMarker as Comment);
  const shape = runtime?.rowShape;
  if (!runtime || !shape) return;
  undelegate(runtime);
  for (const record of runtime.records) {
    if (record.dyn !== null) cleanupTemplateRow(shape, record.element as unknown as Element);
  }
}

/** Detaches one row (partial removals); the bulk paths use clearRecords. */
function removeRow<TItem, TTagName extends ElementTagName>(
  runtime: ListRuntime<TItem, TTagName>,
  record: ListItemRecord<TItem, TTagName>,
) {
  const node = record.element as unknown as Node;
  if (record.dyn === null || !runtime.rowShape) safeRemoveChild(node);
  else if (node.parentNode) {
    cleanupRow(runtime, record);
    // A destroy callback in the row's when() content may have detached it.
    node.parentNode?.removeChild(node);
  }
}

/**
 * Cleans every row before detaching it. Weak bookkeeping permits collection,
 * but retained DOM nodes must stop invoking removed views' event handlers.
 * Keep the native bulk removal below to avoid Range's quadratic DOM walk.
 * Falls back to removing row by row when the markers no longer share a parent.
 */
function clearRecords<TItem, TTagName extends ElementTagName>(
  runtime: ListRuntime<TItem, TTagName>,
  records: ReadonlyArray<ListItemRecord<TItem, TTagName>>,
  parent: Node & ParentNode,
) {
  const { startMarker, endMarker } = runtime;
  if (startMarker.parentNode !== parent || endMarker.parentNode !== parent) {
    for (let i = 0; i < records.length; i++) removeRow(runtime, records[i]);
    return;
  }

  for (let i = 0; i < records.length; i++) cleanupRow(runtime, records[i]);

  // Fastest clear: when the list spans the whole parent (the common case — a
  // tbody or ul dedicated to the list), one textContent write drops every row
  // in a single native call, then the marker pair is re-attached (same nodes,
  // so registry identity is preserved).
  if (isBrowser && parent.firstChild === startMarker && parent.lastChild === endMarker) {
    (parent as Node).textContent = "";
    parent.appendChild(startMarker);
    parent.appendChild(endMarker);
    return;
  }

  for (let i = 0; i < records.length; i++) {
    const node = records[i].element as unknown as Node;
    // Detach the row (guard against an already-moved/detached element so a
    // stale record can't throw). Children of the row go with it in one call.
    if (node.parentNode === parent) parent.removeChild(node);
  }
}

/**
 * Re-runs the dynamic leaves of the template rows that survived a sync, in
 * the order they now stand: records[0, to) — but for the general diff's
 * window [start, end), whose survivors `sources` lists in their new order.
 * Rows built by the sync already hold current values.
 */
function flushRows<TItem, TTagName extends ElementTagName>(
  runtime: ListRuntime<TItem, TTagName>,
  records: ReadonlyArray<ListItemRecord<TItem, TTagName>>,
  to: number,
  sources: readonly number[] | null = null,
  start = to,
  end = to,
) {
  const count = runtime.rowShape ? runtime.rowShape.leafCount : 0;
  if (count === 0) return;
  for (let i = 0; i < start; i++) flushRecord(records[i], count);
  if (sources !== null) for (let j = 0; j < sources.length; j++) if (sources[j] !== -1) flushRecord(records[sources[j]], count);
  for (let i = end; i < to; i++) flushRecord(records[i], count);
}

function flushRecord<TItem, TTagName extends ElementTagName>(record: ListItemRecord<TItem, TTagName>, count: number) {
  if (record.dyn !== null) flushRowLeaves(record.dyn, count);
}

/** sync(): anchor on pinned rows alone when at most this many survivors move. */
const PINNED_ONLY_MAX_MOVES = 8;
/** ...and only in windows this large, where skipping the LIS actually pays. */
const PINNED_ONLY_MIN_PINNED = 32;

/**
 * Computes a longest strictly-increasing subsequence of `arr` and returns the
 * indices (into `arr`) that belong to it, in ascending order. O(n log n).
 *
 * Used so reordering only moves the minimum number of DOM nodes: records whose
 * old position sits on the increasing subsequence are already in the correct
 * relative order and never touched; everything else is repositioned.
 */
function longestIncreasingSubsequence(arr: number[]): number[] {
  const n = arr.length;
  if (n === 0) return [];
  const predecessor = new Array<number>(n);
  // tails[k] = index into arr of the smallest tail of an increasing
  // subsequence of length k+1.
  const tails: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = arr[i];
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (arr[tails[mid]] < x) lo = mid + 1;
      else hi = mid;
    }
    predecessor[i] = lo > 0 ? tails[lo - 1] : -1;
    if (lo === tails.length) tails.push(i);
    else tails[lo] = i;
  }
  let k = tails.length;
  let idx = tails[k - 1];
  const result = new Array<number>(k);
  while (k > 0) {
    result[--k] = idx;
    idx = predecessor[idx];
  }
  return result;
}

/**
 * Renders items in [startIndex, endIndexExclusive) and inserts each element
 * before `anchor`. Appends the created records to `targetRecords` in order.
 *
 * Rows go straight into the parent: staging them in a DocumentFragment costs
 * an extra appendChild per row plus the fragment move, which measured ~10%
 * of a 10k-row build in Chrome with no layout benefit (style and layout run
 * once after the handler either way).
 */
function buildAndInsert<TItem, TTagName extends ElementTagName>(
  runtime: ListRuntime<TItem, TTagName>,
  parent: Node & ParentNode,
  items: readonly TItem[],
  startIndex: number,
  endIndexExclusive: number,
  anchor: Node,
  targetRecords: ListItemRecord<TItem, TTagName>[],
) {
  for (let i = startIndex; i < endIndexExclusive; i++) {
    const record = renderRow(runtime, items[i], i, items.length > 1);
    if (!record) continue;
    targetRecords.push(record);
    parent.insertBefore(record.element as unknown as Node, anchor);
  }
}

/**
 * The single-choice <select> whose options a list renders: its direct parent,
 * or an <optgroup>'s parent. (A `multiple` select has no one value to keep.)
 */
function selectOwning(parent: Node | null): HTMLSelectElement | null {
  if (!parent) return null;
  const node = parent.nodeName === "OPTGROUP" ? parent.parentNode : parent;
  return node && node.nodeName === "SELECT" && !(node as HTMLSelectElement).multiple ? node as HTMLSelectElement : null;
}

/**
 * True when `items` are exactly the items of the last sync: the records' own,
 * or — while a render returned no row — the copy kept of them.
 */
function unchanged<TItem, TTagName extends ElementTagName>(runtime: ListRuntime<TItem, TTagName>, items: readonly TItem[]) {
  const { records, lastSyncedItems: last } = runtime;
  const n = last ? last.length : records.length;
  if (n !== items.length) return false;
  for (let i = 0; i < n; i++) {
    if ((last ? last[i] : records[i].item) !== items[i]) return false;
  }
  return true;
}

export function sync<TItem, TTagName extends ElementTagName>(
  runtime: ListRuntime<TItem, TTagName>
) {
  const items = normalizeItems(runtime.itemsProvider());

  if (unchanged(runtime, items)) return flushRows(runtime, runtime.records, runtime.records.length);

  // Removing, moving or rebuilding <option>s makes the browser re-pick the
  // selection — rows rebuilt from refetched data, or a plain reorder, would
  // silently change what a <select> shows. Keep it on the value it had.
  const select = isBrowser ? selectOwning(runtime.startMarker.parentNode) : null;
  const selectedValue = select && select.selectedIndex >= 0 ? select.value : null;

  const old = runtime.records;
  const mark = mountQueueMark();
  let survivors: number | Survivors;
  try {
    survivors = diffRows(runtime, items);
  } catch (error) {
    // A render function threw mid-diff: rows may already be removed, moved or
    // recorded without being inserted, so the records no longer mirror the
    // DOM. Reset to an empty list — the next sync rebuilds it from scratch
    // instead of diffing against a state that does not exist.
    const { startMarker, endMarker } = runtime;
    if (startMarker.parentNode && startMarker.parentNode === endMarker.parentNode) {
      // The cleanup walk does not see what template rows hold. Walk the DOM,
      // not the records: rows this sync built are not all recorded yet.
      const shape = runtime.rowShape;
      for (let n = shape && startMarker.nextSibling; n && n !== endMarker; n = n.nextSibling) {
        if (n.nodeType === 1) cleanupTemplateRow(shape!, n as Element);
      }
      clearBetweenMarkers(startMarker, endMarker);
    }
    runtime.records = [];
    runtime.lastSyncedItems = null;
    // Rows built but never inserted must not mount on a later flush.
    cancelMountsSince(mark);
    throw error;
  }
  // The records mirror the DOM now, and are the snapshot the next sync
  // compares against — unless a render returned no row for some item.
  runtime.lastSyncedItems = runtime.records.length === items.length ? null : items.slice();
  // No option carries that value any more: trySelectValue() keeps the browser's pick.
  if (select && selectedValue !== null) trySelectValue(select, selectedValue);
  // Then the rows that stayed re-run their leaves: a reactive `selected`
  // among them wins over that restore.
  if (typeof survivors === "number") flushRows(runtime, old, survivors);
  else flushRows(runtime, old, survivors.count, survivors.sources, survivors.start, survivors.end);
}

/**
 * What a diff leaves to flush (see sync()): the old records that survived it,
 * which are the first `count` of the records it started from — but for the
 * general diff's window [start, end), whose survivors `sources` lists in
 * their new order (-1: a row the diff built).
 */
interface Survivors {
  count: number;
  sources: number[];
  start: number;
  end: number;
}

/** Returns its Survivors, or how many of the old records survived as they were. */
function diffRows<TItem, TTagName extends ElementTagName>(
  runtime: ListRuntime<TItem, TTagName>,
  items: readonly TItem[],
): number | Survivors {
  const { endMarker } = runtime;
  const parent = (runtime.startMarker.parentNode ?? (runtime.host as unknown as Node & ParentNode)) as
    Node & ParentNode;

  const oldRecords = runtime.records;
  const oldLen = oldRecords.length;
  const newLen = items.length;

  // Fast path — clear: clean the rows before the native bulk removal.
  if (newLen === 0) {
    if (oldLen > 0) clearRecords(runtime, oldRecords, parent);
    runtime.records = [];
    return 0;
  }

  // Trim rows that already back the same item at the same position from both
  // ends. They never move, and most updates (append, prepend, single insert or
  // delete) reduce to an empty window on one side.
  let prefix = 0;
  const maxTrim = Math.min(oldLen, newLen);
  while (prefix < maxTrim && oldRecords[prefix].item === items[prefix]) prefix++;
  let suffix = 0;
  const maxSuffix = maxTrim - prefix;
  while (suffix < maxSuffix && oldRecords[oldLen - 1 - suffix].item === items[newLen - 1 - suffix]) {
    suffix++;
  }

  const oldStart = prefix;
  const oldEnd = oldLen - suffix;
  const newStart = prefix;
  const newEnd = newLen - suffix;

  // Every old row was trimmed → pure insertion (first render, append, prepend,
  // middle insert). Build the new rows before the row that follows the gap.
  if (oldStart === oldEnd) {
    const anchor: Node = oldEnd < oldLen ? (oldRecords[oldEnd].element as unknown as Node) : endMarker;
    if (oldEnd === oldLen) {
      buildAndInsert(runtime, parent, items, newStart, newEnd, anchor, oldRecords);
    } else {
      const next = oldRecords.slice(0, oldStart);
      buildAndInsert(runtime, parent, items, newStart, newEnd, anchor, next);
      for (let i = oldStart; i < oldLen; i++) next.push(oldRecords[i]);
      runtime.records = next;
    }
    return oldLen;
  }

  // Every new row was trimmed → pure removal. This is always partial (a full
  // clear was handled above), so remove each row eagerly.
  if (newStart === newEnd) {
    for (let i = oldStart; i < oldEnd; i++) removeRow(runtime, oldRecords[i]);
    oldRecords.splice(oldStart, oldEnd - oldStart);
    return oldRecords.length;
  }

  // The window's two end rows traded places and nothing between them moved
  // (swapping two rows): two moves, no keying structures.
  const last = oldEnd - 1;
  if (newEnd === oldEnd && last > oldStart && oldRecords[oldStart].item === items[last] && oldRecords[last].item === items[oldStart]) {
    let k = oldStart + 1;
    while (k < last && oldRecords[k].item === items[k]) k++;
    if (k === last) {
      const a = oldRecords[oldStart];
      const b = oldRecords[last];
      const aNode = a.element as unknown as Node;
      const after = oldEnd < oldLen ? (oldRecords[oldEnd].element as unknown as Node) : endMarker;
      parent.insertBefore(b.element as unknown as Node, aNode);
      // Neighbours: moving b already put a in place. Moving it again would
      // detach it for nothing (its focus, a running transition).
      if (aNode.nextSibling !== after) parent.insertBefore(aNode, after);
      oldRecords[oldStart] = b;
      oldRecords[last] = a;
      return oldLen;
    }
  }

  return diffWindow(runtime, parent, items, oldStart, oldEnd, newStart, newEnd);
}

/**
 * diffRows()' general case: a keyed diff of the records' window
 * [oldStart, oldEnd) against the items' window [newStart, newEnd). A function
 * of its own so that lists that only ever append, remove or clear never
 * compile it.
 */
function diffWindow<TItem, TTagName extends ElementTagName>(
  runtime: ListRuntime<TItem, TTagName>,
  parent: Node & ParentNode,
  items: readonly TItem[],
  oldStart: number,
  oldEnd: number,
  newStart: number,
  newEnd: number,
): number | Survivors {
  const { endMarker } = runtime;
  const oldRecords = runtime.records;
  const oldLen = oldRecords.length;
  const newLen = items.length;
  const oldWinLen = oldEnd - oldStart;
  const newWinLen = newEnd - newStart;

  // sources[j] = index into oldRecords of the record backing new position
  // newStart + j, or -1 when the row must be freshly rendered.
  const sources = new Array<number>(newWinLen).fill(-1);
  // claimed[i - oldStart] = the old record was matched to a new position.
  const claimed = new Uint8Array(oldWinLen);
  let reusedCount = 0;

  // One pass in reverse DOM order: pin records whose item is unchanged at the
  // same position (keeps duplicate item references on their original rows),
  // bucket the rest so pop() matches duplicates FIFO in O(1). The value is a
  // single old index, promoted to an index array only for duplicates.
  const buckets = new Map<TItem, number | number[]>();
  for (let i = oldEnd - 1; i >= oldStart; i--) {
    const item = oldRecords[i].item;
    if (i < newEnd && item === items[i]) {
      sources[i - newStart] = i;
      claimed[i - oldStart] = 1;
      reusedCount++;
      continue;
    }
    const entry = buckets.get(item);
    if (entry === undefined) buckets.set(item, i);
    else if (typeof entry === "number") buckets.set(item, [entry, i]);
    else entry.push(i);
  }
  const pinnedCount = reusedCount;

  // claimed[] marks a consumed single entry; an exhausted array pops undefined.
  for (let j = 0; j < newWinLen; j++) {
    if (sources[j] !== -1) continue;
    const entry = buckets.get(items[newStart + j]);
    const oldIndex = typeof entry === "number" ? (claimed[entry - oldStart] ? undefined : entry) : entry?.pop();
    if (oldIndex === undefined) continue;
    sources[j] = oldIndex;
    claimed[oldIndex - oldStart] = 1;
    reusedCount++;
  }

  // Nothing survives anywhere → full replace: bulk-detach all old rows and
  // build every new row.
  if (reusedCount === 0 && oldStart === 0 && oldEnd === oldLen) {
    clearRecords(runtime, oldRecords, parent);
    const fresh: ListItemRecord<TItem, TTagName>[] = [];
    buildAndInsert(runtime, parent, items, 0, newLen, endMarker, fresh);
    runtime.records = fresh;
    return 0;
  }

  // Remove stale rows BEFORE placement. A removed element left in the DOM
  // would end up interleaved with the survivors the placement phase leaves
  // untouched.
  for (let i = oldStart; i < oldEnd; i++) {
    if (!claimed[i - oldStart]) removeRow(runtime, oldRecords[i]);
  }

  // Determine the minimal set of survivors that must move. Survivors whose old
  // positions form an increasing subsequence are already correctly ordered.
  //
  // Pinned rows (same index before and after) are such a subsequence on their
  // own. When nearly every survivor is pinned, anchoring on them alone moves
  // only the few unpinned survivors and skips the O(n log n) LIS pass and its
  // arrays. The true LIS can save at most `unpinned` moves over that, so the
  // shortcut is bounded to a handful.
  let stable: Uint8Array | null = null;
  const unpinned = reusedCount - pinnedCount;
  const pinnedOnly = unpinned <= PINNED_ONLY_MAX_MOVES && pinnedCount >= PINNED_ONLY_MIN_PINNED;
  if (reusedCount > 0 && !pinnedOnly) {
    const survivorOldIndices: number[] = [];
    const survivorPositions: number[] = [];
    for (let j = 0; j < newWinLen; j++) {
      if (sources[j] !== -1) {
        survivorOldIndices.push(sources[j]);
        survivorPositions.push(j);
      }
    }
    stable = new Uint8Array(newWinLen);
    const lis = longestIncreasingSubsequence(survivorOldIndices);
    for (let k = 0; k < lis.length; k++) stable[survivorPositions[lis[k]]] = 1;
  }

  // The new records: the untouched prefix and suffix around the window, which
  // is placed anchored backwards from the first row after it. Fresh rows are
  // inserted directly; survivors on the LIS are left untouched.
  const merged = new Array<ListItemRecord<TItem, TTagName> | null>(oldStart + newWinLen + (oldLen - oldEnd));
  for (let i = 0; i < oldStart; i++) merged[i] = oldRecords[i];
  for (let i = oldEnd, w = oldStart + newWinLen; i < oldLen; i++) merged[w++] = oldRecords[i];
  let nulls = false;
  let anchor: Node = oldEnd < oldLen ? (oldRecords[oldEnd].element as unknown as Node) : endMarker;

  for (let j = newWinLen - 1; j >= 0; j--) {
    const src = sources[j];

    if (src === -1) {
      // Fresh row: lands before the anchor and becomes the new anchor.
      const record = renderRow(runtime, items[newStart + j], newStart + j, newLen > 1);
      merged[newStart + j] = record;
      if (!record) {
        nulls = true;
        continue;
      }
      parent.insertBefore(record.element as unknown as Node, anchor);
      anchor = record.element as unknown as Node;
      continue;
    }

    const record = oldRecords[src];
    merged[newStart + j] = record;
    const node = record.element as unknown as Node;
    // Pinned-only mode: a survivor is pinned iff it kept its index (a bucket
    // match can never land on its own old index — the pin pass took those).
    if (stable ? !stable[j] : !(pinnedOnly && src === newStart + j)) {
      parent.insertBefore(node, anchor);
    }
    anchor = node;
  }

  // Rows whose render gave no row leave no record.
  runtime.records = (nulls ? merged.filter((record) => record !== null) : merged) as ListItemRecord<TItem, TTagName>[];

  // Survivors re-run their leaves: every old row but the removed ones.
  return { count: oldLen, sources, start: oldStart, end: oldEnd };
}

/** Every field initialized up front so all runtimes share one object shape. */
function newRuntime<TItem, TTagName extends ElementTagName>(
  itemsProvider: ListItemsProvider<TItem>,
  renderItem: ListRenderFunction<TItem, TTagName>,
  startMarker: Comment,
  endMarker: Comment,
  records: ListItemRecord<TItem, TTagName>[],
  host: ExpandedElement<TTagName>,
  lastSyncedItems: readonly TItem[] | null,
): ListRuntime<TItem, TTagName> {
  return {
    itemsProvider,
    renderItem,
    startMarker,
    endMarker,
    records,
    host,
    lastSyncedItems,
    template: undefined,
    rowShape: null,
    delegate: false,
    waiting: null,
    hit: 0,
  };
}

export function createListRuntime<TItem, TTagName extends ElementTagName = ElementTagName>(
  itemsProvider: ListItemsProvider<TItem>,
  renderItem: ListRenderFunction<TItem, TTagName>,
  host: ExpandedElement<TTagName>,
  index: number,
): ListRuntime<TItem, TTagName> {
  if (isHydrating()) {
    return hydrateListRuntime(itemsProvider, renderItem, host, index);
  }

  return createListRuntimeNormal(itemsProvider, renderItem, host, index);
}

function createListRuntimeNormal<TItem, TTagName extends ElementTagName>(
  itemsProvider: ListItemsProvider<TItem>,
  renderItem: ListRenderFunction<TItem, TTagName>,
  host: ExpandedElement<TTagName>,
  index: number,
): ListRuntime<TItem, TTagName> {
  const { start: startMarker, end: endMarker } = createMarkerPair("list", index, "list-end");

  const runtime = newRuntime(itemsProvider, renderItem, startMarker, endMarker, [], host, null);

  const parentNode = host as unknown as Node & ParentNode;
  parentNode.appendChild(startMarker);
  parentNode.appendChild(endMarker);

  try {
    sync(runtime);
  } catch (error) {
    // A first sync that threw never registers the list: nothing else would
    // remove the host listener its first row added.
    undelegate(runtime);
    throw error;
  }

  if (isBrowser && !isSerializing()) {
    // Register for future update() calls — never for a renderToString() tree
    registerListRuntime(startMarker, runtime as ListRuntime<unknown, ElementTagName>);
  }

  return runtime;
}

function hydrateListRuntime<TItem, TTagName extends ElementTagName>(
  itemsProvider: ListItemsProvider<TItem>,
  renderFn: ListRenderFunction<TItem, TTagName>,
  host: ExpandedElement<TTagName>,
  index: number,
): ListRuntime<TItem, TTagName> {
  const parentNode = host as unknown as Node & ParentNode;

  // No list markers at the cursor: build the list fresh. A recreated end
  // marker (corrupt/truncated SSR output) makes every item claim below miss,
  // so those rows render fresh too.
  const pair = claimMarkerPair(parentNode, "list");
  if (!pair) return runFreshAtCursor(parentNode, () => createListRuntimeNormal(itemsProvider, renderFn, host, index));
  const { start: startMarker, end: endMarker } = pair;

  // Get current items and claim existing elements by running render functions
  const currentItems = normalizeItems(itemsProvider());
  const records: ListItemRecord<TItem, TTagName>[] = [];

  for (let i = 0; i < currentItems.length; i++) {
    const element = toRowElement(renderFn(currentItems[i], i), host, i);
    // Same record shape as sync() creates, so record access stays monomorphic.
    if (element) records.push({ item: currentItems[i], element, dyn: null });
  }

  // Reconcile server/client mismatches.
  // 1) Server rendered more items than the client has: remove the leftover
  //    nodes between the claim cursor and the end marker.
  removeRange(peekChild(parentNode), endMarker);

  // 2) Client has items the claim pass could not match: place them in item
  //    order, anchored backwards from the end marker (same strategy as sync()).
  let anchor: Node = endMarker;
  for (let i = records.length - 1; i >= 0; i--) {
    const recordNode = records[i].element as unknown as Node;
    if (recordNode.parentNode !== parentNode || recordNode.nextSibling !== anchor) {
      parentNode.insertBefore(recordNode, anchor);
    }
    anchor = recordNode;
  }

  // Advance cursor past end marker
  setCursor(parentNode, endMarker.nextSibling);

  const runtime = newRuntime(itemsProvider, renderFn, startMarker, endMarker, records, host,
    records.length === currentItems.length ? null : currentItems.slice());

  if (isBrowser && !isSerializing()) {
    registerListRuntime(startMarker, runtime as ListRuntime<unknown, ElementTagName>);
  }

  return runtime;
}

export function updateListRuntimes(scope?: UpdateScope) {
  if (!scope) return updateListSet(activeListRuntimes);
  for (const root of scope.roots) updateListSet(membersOf(root, LIST_KIND) as Set<WeakRef<Comment>>);
}

/** `set` is the global registry or one scope root's members; pruning hits both. */
function updateListSet(set: Set<WeakRef<Comment>>) {
  // Only the lists registered before this pass: one a resolver created during
  // it built its rows with current values. (A Set visits in insertion order.)
  let left = set.size;
  for (const ref of set) {
    if (left-- === 0) break;
    const startMarker = ref.deref();
    const runtime = startMarker && listRuntimeByMarker.get(startMarker);

    // Collected, unregistered, or disconnected from the DOM: drop it.
    if (!runtime || !startMarker!.isConnected || !runtime.endMarker.isConnected) {
      if (startMarker) listRuntimeByMarker.delete(startMarker);
      set.delete(ref);
      activeListRuntimes.delete(ref);
      continue;
    }

    try {
      // Also re-runs the dynamic leaves of the template rows that survive:
      // rows built through the normal path registered globally and are
      // flushed by the notify passes instead.
      sync(runtime);
    } catch (error) {
      // Same policy as a throwing text/attribute resolver: log, keep the pass
      // going (other lists, when() blocks, reactive nodes, onMount) and try
      // again on the next update(). sync() already reset the list to a state
      // the next diff can rebuild from.
      logError("list() threw during update; it is retried on the next update()", error);
    }
  }
}
