import { clearBetweenMarkers, removeRange, afterCleanup } from "../shared/dom";
import { renderContentItems } from "../when/runtime";
import { isHydrating, peekChild, setCursor } from "../hydration";
import { isSerializing, serializingScratch } from "../shared/serializing";
import { applyModifiers } from "../element/factory";
import { isMounted, setNodeDisposer } from "../element/lifecycle";
import { useRegions } from "../update/scope";
import type { NodeModifier } from "../element/modifiers";

/**
 * One into() placement. A view is a portal: its content lives between its
 * region's markers, and the view itself is a single `<!--view-N-->` anchor
 * comment standing where it was written. The anchor is what ties the content
 * to the view's own lifetime — when nuclo removes the anchor (its when()
 * closes, its list() row goes, its tree is replaced), the content leaves the
 * region with it, and a view whose region has not been built yet waits for
 * as long as its anchor is in the tree.
 */
export interface ViewRuntime {
  id: string;
  content: readonly WhenContent<ElementTagName>[];
  anchor: Comment;
  /**
   * The region showing this view; null while it waits for one. Held weakly,
   * like everything else that points into the DOM: a view outlives a region
   * wiped behind nuclo's back, and must not keep that layout in memory. A
   * region collected under a view leaves it orphaned until the next region
   * with its id takes it — see registerRegion().
   */
  region: WeakRef<RegionRuntime<ElementTagName>> | null;
  /**
   * Its entry in the registry's list for its id (see Registry), from the
   * moment it is attached until it is removed. A view re-run on its anchor
   * takes the entry over, and with it its place in arrival order.
   */
  ref: WeakRef<Comment> | null;
  /**
   * First and last top-level node of its content between the region's
   * markers, both null when the content produced nothing. Top-level nodes are
   * stable: a nested list()/when() only ever changes what sits between its own
   * markers, so the range stays correct until the region or the view drops it.
   * Weak for the same reason as `region`.
   */
  first: WeakRef<Node> | null;
  last: WeakRef<Node> | null;
}

/**
 * A region is a named place in the tree; `into()` calls fill it from anywhere
 * else, in any order. The region owns a marker pair and every view's content
 * is inserted between them.
 */
export interface RegionRuntime<TTagName extends ElementTagName = ElementTagName> {
  id: string;
  type: RegionType;
  empty: readonly WhenContent<TTagName>[];
  startMarker: Comment;
  endMarker: Comment;
  host: ExpandedElement<TTagName>;
  index: number;
  /** The views it shows, in arrival order — one at most for "latest". */
  views: ViewRuntime[];
  /**
   * "latest" only: the views a newer one replaced, oldest first. They keep
   * their place so the one underneath shows again — rebuilt — when the view
   * on top leaves, which is what lets a layer open over a page in a latest
   * region and close without taking the page with it.
   */
  hidden: ViewRuntime[];
  /** True while the `empty` content occupies the markers. */
  showingEmpty: boolean;
  /**
   * Server markup between the markers that no into() has claimed yet, and the
   * cursor to claim it from. Non-null exactly while the region is claiming,
   * which only happens in a hydration pass (at the end marker once all of it
   * is claimed). The region's own host cursor is parked past the end marker
   * as usual — the host keeps hydrating its later children — so claiming
   * swaps this one in and out.
   */
  claimCursor: Node | null;
  /**
   * Views that arrived while one was being placed — a view's content placing
   * another view into the same region. Placed once the first is done, in
   * order, so neither's node range swallows the other's.
   */
  deferred: Array<[ViewRuntime, ViewRuntime | null]> | null;
}

/**
 * Regions are addressed by id, which has to survive until an into() looks it
 * up, but must not keep a detached layout alive. Same shape as the when()
 * registry: the id map holds only a WeakRef to the start marker (which the DOM
 * holds strongly while it is in the tree) and the runtime hangs off it in a
 * WeakMap, so dropping the subtree drops the runtime, its host and its
 * content. Views are kept the same way, by a WeakRef to their anchor, in one
 * list per id and in arrival order, whether they wait or are shown: a view
 * holds its region only weakly, so that list is also how a region that takes
 * the id over finds the views of one that was collected — every view on it
 * with no live region is the new region's to take.
 *
 * No FinalizationRegistry prunes it: update() lets go of what left the
 * document (pruneRegions()), and registering a region drops the collected
 * entries for its id.
 *
 * This registry belongs to one page. On a server the same module scope serves
 * every request and every user at once, so a server tree never touches it —
 * it gets one that lives and dies with the one renderToString() call, which
 * is also the only window in which its regions can be looked up.
 */
interface Registry {
  /** region id → start marker of the live region. */
  regions: Map<string, WeakRef<Comment>>;
  /** region id → anchors of every view for it, waiting or shown, in arrival order. */
  views: Map<string, Set<WeakRef<Comment>>>;
}

function emptyRegistry(): Registry {
  return { regions: new Map(), views: new Map() };
}

const page: Registry = emptyRegistry();
const runtimeByMarker = new WeakMap<Comment, RegionRuntime<ElementTagName>>();
const viewsByAnchor = new WeakMap<Comment, ViewRuntime[]>();

const SSR_KEY = "region.registry";

/** The registry for whoever is asking: this page, or this request. */
function registry(): Registry {
  if (!isSerializing()) return page;
  const scratch = serializingScratch();
  let reg = scratch.get(SSR_KEY) as Registry | undefined;
  if (!reg) scratch.set(SSR_KEY, (reg = emptyRegistry()));
  return reg;
}

/** Page entries added since the last sweep, and how many to add before the next. */
let added = 0;
let sweepAt = 64;

/**
 * Drops page entries whose marker was collected (a tree wiped behind nuclo's
 * back, no update() since) once as many were added as the last sweep kept:
 * amortized O(1) per registration, like track(). Entries of wiped trees not
 * collected yet do not count as kept (a burst of them would put the next
 * sweep off by as many), and a wiped view stops waiting. A request-scoped
 * registry dies with its render.
 */
function noteEntry(reg: Registry) {
  if (reg !== page || ++added < sweepAt) return;
  let live = 0;
  for (const [id, ref] of reg.regions) {
    const marker = ref.deref();
    if (!marker) reg.regions.delete(id);
    else if (!dropped(marker)) live++;
  }
  for (const [id, listed] of reg.views) {
    for (const ref of listed) {
      const anchor = ref.deref();
      if (!anchor) listed.delete(ref);
      else if (!dropped(anchor)) live++;
      else {
        const view = viewAt(ref);
        if (!view) listed.delete(ref);
        else if (!regionOf(view)) delist(view);
      }
    }
    if (listed.size === 0) reg.views.delete(id);
  }
  added = 0;
  sweepAt = Math.max(64, live);
}

/** Regions holding unclaimed server markup, swept when the pass ends. */
const claimingRegions: Array<RegionRuntime<ElementTagName>> = [];

/**
 * A marker nuclo once attached that is no longer in the document: its tree
 * was dropped behind nuclo's back (a container's innerHTML wiped), so nothing
 * disposed it. Until it is collected it would still answer lookups — a region
 * would take views meant for its replacement, and a view would render stale
 * content into a region built later. A marker that was never attached is a
 * tree still being built, which is detached by design. The same test every
 * other registry applies on update().
 */
function dropped(marker: Comment) {
  // isConnected first: it is a flag read, and nearly every marker is in.
  return !marker.isConnected && isMounted(marker);
}

/** Unregisters a region; its views go back to waiting for the next one with this id. */
export function dropRegion(rt: RegionRuntime<ElementTagName>) {
  runtimeByMarker.delete(rt.startMarker);
  const reg = registry();
  if (reg.regions.get(rt.id)?.deref() === rt.startMarker) reg.regions.delete(rt.id);
  const shown = [...rt.hidden, ...rt.views];
  rt.hidden.length = 0;
  rt.views.length = 0;
  for (const view of shown) {
    detach(view);
    // A view whose own tree was wiped along with the region has no one left
    // to wait for. The others wait in the list, for the next one with this id.
    if (dropped(view.anchor)) delist(view);
  }
}

/**
 * update()'s pass over the registry: a region or a into (waiting or shown) in
 * a tree that left the document behind nuclo's back is let go of now rather
 * than on its next lookup, so a live view does not keep a wiped layout alive,
 * and a wiped view neither stays in a live region nor waits for one.
 */
export function pruneRegions() {
  const reg = registry();
  // Regions first: a region wiped together with its views lets them go
  // before the views below are looked at, so none of them is taken out of a
  // wiped region (removeView() would only drop that region, see there).
  for (const [id, ref] of reg.regions) {
    const marker = ref.deref();
    if (!marker) {
      reg.regions.delete(id);
      continue;
    }
    const rt = runtimeByMarker.get(marker);
    if (rt && dropped(marker)) dropRegion(rt);
  }
  for (const [id, listed] of reg.views) {
    for (const ref of listed) {
      const anchor = ref.deref();
      if (anchor && !dropped(anchor)) continue;
      // A collected anchor's view is in no region: a region holds its views,
      // and with them their anchors. A wiped one's content comes out of the
      // region it is in.
      const view = viewAt(ref);
      if (view) removeView(view);
      else listed.delete(ref);
    }
    if (listed.size === 0 && reg.views.get(id) === listed) reg.views.delete(id);
  }
}

export function registerRegion<TTagName extends ElementTagName>(runtime: RegionRuntime<TTagName>) {
  useRegions();
  const rt = runtime as unknown as RegionRuntime<ElementTagName>;
  const reg = registry();
  const previous = reg.regions.get(rt.id)?.deref();
  // Two regions answering to the same id are fighting over the same views:
  // whichever registered last wins and the other stays empty forever. Only a
  // region already in the document is caught here — two written side by side
  // in one tree are both detached until render() inserts them, and nothing
  // distinguishes that from the ordinary case of a replaced tree re-using its
  // id.
  if (previous && previous !== rt.startMarker && previous.isConnected) {
    console.warn(`nuclo: two regions share the id "${rt.id}"; into() fills the last one built. Give each its own id.`);
  } else if (previous && previous !== rt.startMarker && dropped(previous)) {
    // The id is being re-used by the replacement of a wiped tree: views that
    // were showing in the old region (from trees still alive) come over.
    const old = runtimeByMarker.get(previous);
    if (old) dropRegion(old);
  }
  reg.regions.set(rt.id, new WeakRef(rt.startMarker));
  noteEntry(reg);
  runtimeByMarker.set(rt.startMarker, rt);
  setNodeDisposer(rt.startMarker, onMarkerDisposed);
  if (rt.claimCursor) claimingRegions.push(rt);
  // The region takes, in arrival order, every view for its id that has no
  // live region: the ones waiting for it, and those of an earlier region with
  // this id that was collected before nuclo saw it go. Entries whose anchor
  // was collected go, so ids re-registered without update() stay bounded.
  const listed = reg.views.get(rt.id);
  if (!listed) return;
  for (const ref of listed) {
    const view = viewAt(ref);
    if (!view) listed.delete(ref);
    else if (!regionOf(view) && !dropped(view.anchor)) addView(rt, view, null);
  }
}

/**
 * True for the anchor comment an into() left where it was written. list()
 * accepts one as a row, which is what lets a page place itself: the row is
 * the anchor, and the row leaving the list takes the content out of the region.
 */
export function isViewAnchor(node: Node) {
  return node.nodeType === 8 && viewsByAnchor.has(node as Comment);
}


/** The live region registered under an id, if one is still in the tree. */
export function getRegion(id: string): RegionRuntime<ElementTagName> | undefined {
  const reg = registry();
  const marker = reg.regions.get(id)?.deref();
  if (!marker) {
    reg.regions.delete(id);
    return undefined;
  }
  const rt = runtimeByMarker.get(marker);
  if (rt && dropped(marker)) {
    dropRegion(rt);
    return undefined;
  }
  return rt;
}

/**
 * The region already live on a claimed marker pair — a forceUpdate() pass, or
 * hydrate() over a tree that is live already. Its runtime and views are kept;
 * each into() re-running in the pass then reclaims its own content in place.
 */
export function liveRegionAt(start: Comment, end: Comment): RegionRuntime<ElementTagName> | undefined {
  const rt = runtimeByMarker.get(start);
  return rt && rt.endMarker === end ? rt : undefined;
}

/**
 * How many entries for this id no live region shows (for tests): the views
 * waiting for one, plus any entry the registry failed to let go of.
 */
export function pendingViewCount(id: string) {
  let count = 0;
  for (const ref of registry().views.get(id) ?? []) {
    const view = viewAt(ref);
    if (!view || !regionOf(view)) count++;
  }
  return count;
}

/** The view behind a registry entry, or nothing once its anchor is collected. */
function viewAt(ref: WeakRef<Comment>): ViewRuntime | undefined {
  const anchor = ref.deref();
  return anchor && viewsByAnchor.get(anchor)?.find((v) => v.ref === ref);
}

/**
 * Lists a view under its id, last in arrival order — or, taking over from
 * `earlier` on the same anchor (a pass re-running a live tree), in its place.
 */
function enlist(view: ViewRuntime, earlier: ViewRuntime | null) {
  if (earlier?.ref) {
    view.ref = earlier.ref;
    earlier.ref = null;
    return;
  }
  const reg = registry();
  let listed = reg.views.get(view.id);
  if (!listed) reg.views.set(view.id, (listed = new Set()));
  listed.add((view.ref = new WeakRef(view.anchor)));
  noteEntry(reg);
}

/** Takes a view off its id's list, for good. */
function delist(view: ViewRuntime) {
  const ref = view.ref;
  if (!ref) return;
  view.ref = null;
  const reg = registry();
  const listed = reg.views.get(view.id);
  if (listed?.delete(ref) && listed.size === 0) reg.views.delete(view.id);
}

/**
 * Ties the views written at one anchor to it and places each in its region —
 * or, for a region not built yet, leaves it waiting. During hydration the
 * anchor may be one claimed from a live tree, whose earlier views are then
 * replaced: a view still shown by its region reclaims that content in place,
 * and every one keeps its place in arrival order.
 */
export function attachViews(anchor: Comment, views: ViewRuntime[]) {
  useRegions();
  const earlier = viewsByAnchor.get(anchor);
  for (const old of earlier ?? []) {
    if (!views.some((view) => view.id === old.id)) removeView(old);
  }
  viewsByAnchor.set(anchor, views);
  setNodeDisposer(anchor, onMarkerDisposed);
  for (const view of views) {
    const before = earlier?.find((v) => v.id === view.id) ?? null;
    enlist(view, before);
    const rt = getRegion(view.id);
    if (rt) addView(rt, view, before);
  }
}

/** `region-start-{index}-v{views}`, so hydration knows what the server left. */
function stamp(rt: RegionRuntime<ElementTagName>) {
  rt.startMarker.textContent = `region-start-${rt.index}-v${rt.views.length}`;
}

/** Reads the view count out of an SSR start marker. */
export function decodeCount(markerText: string | null) {
  const match = /-v(\d+)$/.exec(markerText || "");
  return match ? parseInt(match[1], 10) : 0;
}

/** The region showing a view: null while it waits, and once its region was collected. */
function regionOf(view: ViewRuntime): RegionRuntime<ElementTagName> | null {
  return view.region?.deref() ?? null;
}

/** Takes a view out of its region's books; it stays listed under its id. */
function detach(view: ViewRuntime) {
  view.region = null;
  view.first = null;
  view.last = null;
}

/** Records which nodes a view just produced: everything between `before` and `stop`. */
function setRange(view: ViewRuntime, before: Node, stop: Node) {
  const first = before.nextSibling;
  view.first = first === stop || !first ? null : new WeakRef(first);
  view.last = view.first ? new WeakRef(stop.previousSibling!) : null;
}

/** Puts the region back to its `empty` content, replacing whatever it holds. */
export function showEmpty<TTagName extends ElementTagName>(runtime: RegionRuntime<TTagName>) {
  const rt = runtime as unknown as RegionRuntime<ElementTagName>;
  clearBetweenMarkers(rt.startMarker, rt.endMarker);
  for (const view of rt.views) detach(view);
  for (const view of rt.hidden) detach(view);
  rt.views.length = 0;
  rt.hidden.length = 0;
  rt.showingEmpty = true;
  if (rt.empty.length) renderContentItems(rt.empty, rt.host, rt.index, rt.endMarker);
  stamp(rt);
}

/**
 * Adds one into()'s content to a region.
 *
 * "stack" keeps every view, bottom first — the view that arrives second opens
 * over the first without touching it, so the content underneath keeps its DOM,
 * its focus and its form state. "latest" keeps only the newest.
 *
 * `earlier` is the view this one replaces on the same anchor (a hydration pass
 * re-running a live tree): if the region still shows it, the new view takes
 * over its place and claims its nodes.
 */
function addView(
  rt: RegionRuntime<ElementTagName>,
  view: ViewRuntime,
  earlier: ViewRuntime | null,
) {
  // Arrived from inside the content being placed right now: its turn comes
  // once that content is complete, so the two node ranges stay separate.
  if (rt.deferred) {
    rt.deferred.push([view, earlier]);
    return;
  }
  rt.deferred = [];
  try {
    placeView(rt, view, earlier);
  } finally {
    const next = rt.deferred;
    rt.deferred = null;
    for (const [v, e] of next) addView(rt, v, e);
  }
}

function placeView(rt: RegionRuntime<ElementTagName>, view: ViewRuntime, earlier: ViewRuntime | null) {
  if (earlier && regionOf(earlier) === rt) {
    // A view underneath a newer one keeps its place there, still unseen.
    const h = rt.hidden.indexOf(earlier);
    if (h !== -1) {
      rt.hidden[h] = view;
      view.region = earlier.region;
      earlier.region = null;
      return;
    }
    reclaimView(rt, view, earlier);
    return;
  }
  if (rt.showingEmpty || (rt.type === "latest" && rt.views.length > 0)) {
    // Clearing throws away the server markup along with everything else, so it
    // also ends any claim in progress: the rest of this region renders fresh.
    clearBetweenMarkers(rt.startMarker, rt.endMarker);
    // A latest region shows only the newest, but the one it replaces is not
    // gone: it comes back when the newer view leaves.
    for (const old of rt.views) {
      old.first = null;
      old.last = null;
      rt.hidden.push(old);
    }
    rt.views.length = 0;
    rt.showingEmpty = false;
    rt.claimCursor = null;
  }
  rt.views.push(view);
  view.region = new WeakRef(rt);
  if (isHydrating() && rt.claimCursor) {
    const { before, cursor } = claimAt(rt, view.content);
    setRange(view, before, cursor);
  } else {
    // A view built fresh while the region is still claiming (a when() branch
    // the server did not render) goes in ahead of the unclaimed server
    // markup, or the sweep would take it for leftovers.
    const at = rt.claimCursor ?? rt.endMarker;
    const before = at.previousSibling!;
    renderContentItems(view.content, rt.host, rt.index, at);
    setRange(view, before, at);
  }
  stamp(rt);
}

/**
 * Claims the region's unclaimed server markup for `content`, advancing the
 * claim cursor past it. Nothing is removed: what follows may belong to a view
 * that has not run yet, so leftovers are judged by the sweep.
 *
 * applyModifiers rather than a bare render: a node the content could not claim
 * is inserted at the claim cursor instead of dropped, exactly as when() does
 * for a branch it is re-running over SSR output.
 */
function claimAt(
  rt: RegionRuntime<ElementTagName>,
  content: readonly WhenContent<ElementTagName>[],
): { before: Node; cursor: Node } {
  const parent = rt.host as unknown as Node;
  const hostCursor = peekChild(parent);
  const from = rt.claimCursor ?? rt.endMarker;
  const before = from.previousSibling!;
  setCursor(parent, from);
  for (const item of content) applyModifiers(rt.host, [item as NodeModifier<ElementTagName>], rt.index);
  const cursor = peekChild(parent) ?? rt.endMarker;
  rt.claimCursor = cursor;
  setCursor(parent, hostCursor);
  return { before, cursor };
}

/**
 * Re-runs `content` over the nodes from `from` up to `stop` (exclusive),
 * claiming what matches and dropping the rest. Returns the node before the
 * range, for setRange().
 */
function claimRange(
  rt: RegionRuntime<ElementTagName>,
  content: readonly WhenContent<ElementTagName>[],
  from: Node,
  stop: Node,
): Node {
  const parent = rt.host as unknown as Node;
  const hostCursor = peekChild(parent);
  const before = from.previousSibling!;
  // A non-claimable boundary keeps growing content from consuming the next view.
  const boundary = document.createComment("region-claim-boundary");
  parent.insertBefore(boundary, stop);
  setCursor(parent, from === stop ? boundary : from);
  try {
    for (const item of content) applyModifiers(rt.host, [item as NodeModifier<ElementTagName>], rt.index);
    // Drop what the content did not claim.
    removeRange(peekChild(parent), boundary);
  } finally {
    parent.removeChild(boundary);
    setCursor(parent, hostCursor);
  }
  return before;
}

/** The node right after a view's content: the next view's first node, or the end marker. */
function boundaryAfter(rt: RegionRuntime<ElementTagName>, view: ViewRuntime): Node {
  const last = view.last?.deref();
  if (last) return last.nextSibling ?? rt.endMarker;
  for (let i = rt.views.indexOf(view) + 1; i < rt.views.length; i++) {
    const first = rt.views[i].first?.deref();
    if (first) return first;
  }
  return rt.endMarker;
}

/** A view re-running over its own earlier content takes its place and claims its nodes. */
function reclaimView(rt: RegionRuntime<ElementTagName>, view: ViewRuntime, earlier: ViewRuntime) {
  const stop = boundaryAfter(rt, earlier);
  const before = claimRange(rt, view.content, earlier.first?.deref() ?? stop, stop);
  rt.views[rt.views.indexOf(earlier)] = view;
  view.region = earlier.region;
  detach(earlier);
  setRange(view, before, stop);
  stamp(rt);
}

/**
 * Claims the server's `empty` content in place, for a region that had no views
 * on either side. Leaves the region claiming, so the sweep still drops
 * anything the empty content did not account for.
 */
export function claimEmpty<TTagName extends ElementTagName>(runtime: RegionRuntime<TTagName>) {
  const rt = runtime as unknown as RegionRuntime<ElementTagName>;
  if (rt.empty.length) claimAt(rt, rt.empty);
  rt.showingEmpty = true;
}

/** Re-claims a live region's `empty` content in place (a pass re-running a live tree). */
export function reclaimEmpty(rt: RegionRuntime<ElementTagName>) {
  claimRange(rt, rt.empty, rt.startMarker.nextSibling ?? rt.endMarker, rt.endMarker);
}

/** Takes a view's content out of its region; the region falls back to `empty` when none is left. */
function removeView(view: ViewRuntime) {
  delist(view);
  const rt = regionOf(view);
  if (!rt || dropped(rt.startMarker)) {
    // Waiting, or orphaned by a collected region: nothing left to take out.
    // A region wiped behind nuclo's back is dropped, as on a lookup, so
    // nothing is rebuilt or mounted in it: update() may not have pruned it
    // yet, and never prunes one whose id a duplicate region took over.
    if (rt) dropRegion(rt);
    detach(view);
    return;
  }
  const h = rt.hidden.indexOf(view);
  if (h !== -1) {
    rt.hidden.splice(h, 1);
    detach(view);
    return;
  }
  const i = rt.views.indexOf(view);
  if (i !== -1) {
    rt.views.splice(i, 1);
    const last = view.last?.deref();
    removeRange(view.first?.deref() ?? null, last ? last.nextSibling : null);
  }
  detach(view);
  if (i === -1) return;
  if (rt.views.length > 0 || rt.claimCursor) {
    // Mid-hydration the sweep decides, once it knows which views stayed.
    stamp(rt);
    return;
  }
  // Once the removal is over: the walk taking this view out may still have
  // the region's start marker to visit, and drop the region there (its
  // hidden views go back to waiting with it), or an onDestroy may move the
  // region out of the removed tree first.
  afterCleanup(() => refill(rt));
}

/** The view underneath shows again, rebuilt; with none left, `empty` does. */
function refill(rt: RegionRuntime<ElementTagName>) {
  // Dropped meanwhile, or no longer empty.
  if (runtimeByMarker.get(rt.startMarker) !== rt || dropped(rt.startMarker) || rt.views.length > 0 || rt.showingEmpty) return;
  const underneath = rt.hidden.pop();
  if (underneath) addView(rt, underneath, null);
  else showEmpty(rt);
}

/**
 * nuclo removed a marker node of ours. A view's anchor takes its content out
 * of the region. A region's start marker unregisters the region and puts its
 * views back to waiting, in order, so a region that returns under the same id
 * (a layout switched off and on) shows them again.
 */
function onMarkerDisposed(node: Node) {
  const anchor = node as Comment;
  const views = viewsByAnchor.get(anchor);
  if (views) {
    viewsByAnchor.delete(anchor);
    for (const view of views) removeView(view);
    return;
  }
  const rt = runtimeByMarker.get(anchor);
  if (rt) dropRegion(rt);
}

/**
 * Drops server markup no into() claimed, once the hydration pass is over.
 *
 * Nothing announces "this region has all its views now" mid-pass, so the
 * leftovers can only be judged at the end: a client that renders fewer views
 * than the server did leaves the tail of the region unclaimed.
 */
export function sweepRegions() {
  for (const rt of claimingRegions) {
    // A region torn down mid-pass (inside a when() branch the client did not
    // keep) is no longer the one under its marker; nothing of it is settled.
    if (rt.claimCursor && runtimeByMarker.get(rt.startMarker) === rt) {
      removeRange(rt.claimCursor, rt.endMarker);
      // A region the client left with no views at all falls back to `empty`.
      if (rt.views.length === 0 && !rt.showingEmpty) showEmpty(rt);
    }
    rt.claimCursor = null;
  }
  claimingRegions.length = 0;
}
