/**
 * scope() – tags an element as the root of a named update scope so
 * `update("name")` can refresh just that part of the page.
 *
 * ── Membership index ─────────────────────────────────────────────────────
 * update("id") must not visit every reactive node on the page and ask
 * `root.contains(node)`: with N scoped components each refreshing itself
 * per frame that is O(N²) per frame. Instead every registry (list markers,
 * when markers, reactive elements, reactive text nodes) is a *kind* here:
 * the global iteration set of each kind lives in `all`, and once a scope
 * root exists every new member also goes through `pending`. The next
 * update() drains `pending`, walking each new node's ancestors once and
 * adding it to the member set of every scope root above it — nested roots
 * included, so update("outer") reaches what update("inner") does. A scoped
 * update then iterates only the member sets of its roots. The first root
 * indexes everything registered before it in one go.
 *
 * Membership is computed from the DOM when the node is first seen by an
 * update(), not at registration: nuclo builds subtrees detached and attaches
 * them in one shot, so at registration time a node's ancestors are not in
 * place yet. A node still detached at that point is left out — the passes
 * prune disconnected nodes from the registries anyway.
 *
 * Member sets hold the registries' own WeakRefs, so they pin nothing: a
 * collected member is swept amortized O(1) on insert, and the passes drop
 * disconnected members as they go.
 */
import { CLASS_BLIND } from "../element/factory-meta";
import { isBrowser } from "../shared/environment";
import { isSerializing } from "../shared/serializing";

/** The roots update(...ids) resolved; the passes iterate their members. */
export interface UpdateScope {
  roots: readonly Element[];
}

/** Member kinds, in the order update() runs them. */
export const LIST_KIND = 0;
export const WHEN_KIND = 1;
export const ELEMENT_KIND = 2;
export const TEXT_KIND = 3;
const KINDS = 4;

/** Sweep a set of dead refs once it grows past this; doubles with the live size. */
const MIN_SWEEP = 64;

/** Global iteration set per kind — the registries' sets. */
export const all: Set<WeakRef<Node>>[] = [new Set(), new Set(), new Set(), new Set()];
/** Size at which track() next sweeps all[kind]. */
const sweepAllAt = [MIN_SWEEP, MIN_SWEEP, MIN_SWEEP, MIN_SWEEP];
/** Members registered since the last update(), per kind, not yet indexed. */
const pending: WeakRef<Node>[][] = [[], [], [], []];
/** Queue length at which track() compacts pending[kind]; doubles with what survives. */
const compactAt = [MIN_SWEEP, MIN_SWEEP, MIN_SWEEP, MIN_SWEEP];
/** A root's member set per kind, each created with its first member. */
type Members = (Set<WeakRef<Node>> | undefined)[];
let membersByRoot = new WeakMap<Element, Members>();
/** Some scope() root exists. Until then nothing is queued and update() indexes nothing. */
export let hasRoots = false;
/** The next indexPending() rebuilds the index from the global sets. */
let reindex = false;
/** A region() or into() was registered: update() prunes the region registry from then on. */
export let regionsInUse = false;

/** Called by the region runtime as it registers a region or a view. */
export function useRegions() {
  regionsInUse = true;
}

const EMPTY: Set<WeakRef<Node>> = new Set();

/**
 * Registers a member: in its kind's global set now, indexed by the next
 * update() once a scope root exists.
 *
 * update()'s passes prune the global sets as they go. An app driven by
 * render()/forceUpdate() alone never runs them, and would keep a dead
 * WeakRef for every node it ever registered — so registration drops the
 * collected ones itself, at amortized O(1) per track(). The same goes for
 * the pending queues of an app with scope roots that never calls update().
 */
export function track(kind: number, ref: WeakRef<Node>) {
  const set = all[kind];
  if (set.add(ref).size >= sweepAllAt[kind]) sweepAllAt[kind] = sweepCollected(set);
  if (hasRoots && pending[kind].push(ref) >= compactAt[kind]) compactPending(kind);
}

/** The members of `kind` under `root` (empty if none were indexed). */
export function membersOf(root: Element, kind: number): Set<WeakRef<Node>> {
  return membersByRoot.get(root)?.[kind] ?? EMPTY;
}

const NO_ROOTS: readonly Element[] = [];
/**
 * Scope roots at or above each node, memoized for one indexPending() call:
 * the members of a list row share every ancestor above the row, so after the
 * first one the others stop at their parent. The DOM does not change during
 * a drain, so the memo is never stale.
 */
let rootsMemo: Map<Node, readonly Element[]> | null = null;
const unmemoized: Node[] = [];

function rootsAtOrAbove(start: Node): readonly Element[] {
  let node: Node | null = start;
  let roots: readonly Element[] | undefined;
  while (node && (roots = rootsMemo!.get(node)) === undefined) {
    unmemoized.push(node);
    node = node.parentNode;
  }
  if (roots === undefined) roots = NO_ROOTS;
  for (let i = unmemoized.length - 1; i >= 0; i--) {
    const n = unmemoized[i];
    if (n.nodeType === 1 && idsByRoot.has(n as Element)) roots = [n as Element, ...roots];
    rootsMemo!.set(n, roots);
  }
  unmemoized.length = 0;
  return roots;
}

function indexMember(kind: number, ref: WeakRef<Node>) {
  const node = ref.deref();
  if (!node || !node.isConnected) return;
  // A text node or marker is never a root: start from its parent.
  const roots = rootsAtOrAbove(node.nodeType === 1 ? node : node.parentNode!);
  for (let i = 0; i < roots.length; i++) {
    const root = roots[i];
    let members = membersByRoot.get(root);
    if (!members) membersByRoot.set(root, members = [undefined, undefined, undefined, undefined]);
    const set = members[kind] ??= new Set();
    if (set.add(ref).size >= (sweepAt.get(set) ?? MIN_SWEEP)) sweepAt.set(set, sweepCollected(set));
  }
}

/** Indexes everything registered since the last update(). Called by update() before its passes once a root exists. */
export function indexPending() {
  if (reindex) {
    reindex = false;
    membersByRoot = new WeakMap();
    rootsMemo = new Map();
    for (let k = 0; k < KINDS; k++) {
      pending[k].length = 0;
      for (const ref of all[k]) indexMember(k, ref);
    }
    rootsMemo = null;
    return;
  }
  for (let k = 0; k < KINDS; k++) {
    const queue = pending[k];
    if (queue.length === 0) continue;
    rootsMemo ??= new Map();
    for (let i = 0; i < queue.length; i++) indexMember(k, queue[i]);
    queue.length = 0;
  }
  rootsMemo = null;
}

type ScopeId = string;

/**
 * Stores weak references to scope root elements.
 * Using WeakRef prevents memory leaks - elements can be garbage collected when removed from DOM.
 */
export const scopeRootsById = new Map<ScopeId, Set<WeakRef<Element>>>();

/**
 * Drops a collected root's entry — and its id, once no root is left under it.
 * Without this, per-row ids (scope(`row-${id}`)) that are never passed to
 * update() again would stay in the map forever: one id, one Set and one dead
 * WeakRef per row the app ever rendered. The sweeps below only bound a single
 * id's set, not the number of ids.
 */
const scopeRootFinalizer = typeof FinalizationRegistry !== "undefined"
  ? new FinalizationRegistry<{ id: ScopeId; ref: WeakRef<Element> }>(({ id, ref }) => {
      const set = scopeRootsById.get(id);
      if (set?.delete(ref) && set.size === 0) scopeRootsById.delete(id);
    })
  : null;

function normalizeScopeIds(ids: readonly string[]): ScopeId[] {
  const normalized: ScopeId[] = [];
  const seen = new Set<ScopeId>();

  for (const raw of ids) {
    if (typeof raw !== "string") continue;
    const id = raw.trim();
    if (!id) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    normalized.push(id);
  }

  return normalized;
}

/**
 * Ids each root is registered under: dedup without scanning the id's roots.
 * An array, not a Set: a root almost always has a single id.
 */
const idsByRoot = new WeakMap<Element, ScopeId[]>();
/** When to sweep each member or root set next (see sweepCollected()). */
const sweepAt = new WeakMap<Set<WeakRef<object>>, number>();

/**
 * Drops collected refs at amortized O(1) per add. Detached ones are kept.
 * Returns the size at which to sweep again: double what is left.
 */
function sweepCollected(set: Set<WeakRef<object>>) {
  for (const ref of set) if (ref.deref() === undefined) set.delete(ref);
  return Math.max(MIN_SWEEP, set.size * 2);
}

/** track()'s compaction of a pending queue an update() has not drained. */
function compactPending(kind: number) {
  const queue = pending[kind];
  let kept = 0;
  for (let i = 0; i < queue.length; i++) {
    if (queue[i].deref() !== undefined) queue[kept++] = queue[i];
  }
  queue.length = kept;
  compactAt[kind] = Math.max(MIN_SWEEP, kept * 2);
}

function addScopeRoot(id: ScopeId, el: Element) {
  const ids = idsByRoot.get(el);
  // Re-registration (forceUpdate() reclaim) must not add the root again.
  if (ids?.includes(id)) return;
  if (ids) ids.push(id);
  else idsByRoot.set(el, [id]);
  // The first root: nothing registered before it was queued, so the next
  // update() indexes everything. A root already in the document (hydration,
  // or scope() applied by hand) may have descendants the index already filed
  // elsewhere.
  if (!hasRoots || el.isConnected) reindex = true;
  hasRoots = true;

  let set = scopeRootsById.get(id);
  if (!set) scopeRootsById.set(id, set = new Set());
  const ref = new WeakRef(el);
  set.add(ref);
  scopeRootFinalizer?.register(el, { id, ref });

  // Ids that are never passed to update(id) are never pruned by getScopeRoots(),
  // so list rows scoped with scope("row") would grow the set forever. Detached
  // roots are kept: they are legitimately unattached while their tree is still
  // being built.
  if (set.size >= (sweepAt.get(set) ?? MIN_SWEEP)) sweepAt.set(set, sweepCollected(set));
}

export function getScopeRoots(ids: readonly string[]): Element[] {
  const scopeIds = normalizeScopeIds(ids);
  if (scopeIds.length === 0) return [];

  const roots = new Set<Element>();

  for (const id of scopeIds) {
    const set = scopeRootsById.get(id);
    if (!set) continue;

    for (const ref of set) {
      const el = ref.deref();
      // Collected or disconnected: drop it (deleting while iterating a Set is safe).
      if (el === undefined) set.delete(ref);
      else if (!el.isConnected) {
        set.delete(ref);
        // Let scope() re-register it if it comes back.
        idsByRoot.set(el, idsByRoot.get(el)?.filter((other) => other !== id) ?? []);
      } else roots.add(el);
    }

    if (set.size === 0) scopeRootsById.delete(id);
  }

  // A root inside another root in the set is covered by it: its members are
  // a subset of the outer root's, so visiting both would run them twice.
  if (roots.size > 1) {
    for (const root of roots) {
      for (let a = root.parentNode; a; a = a.parentNode) {
        if (roots.has(a as Element)) { roots.delete(root); break; }
      }
    }
  }

  return Array.from(roots);
}

export function scope<TTagName extends ElementTagName = ElementTagName>(
  ...ids: string[]
): NodeModFn<TTagName> {
  const scopeIds = normalizeScopeIds(ids);

  const modifier = function(parent: ExpandedElement<TTagName>) {
    if (!isBrowser || isSerializing()) return;
    if (!(parent instanceof Element)) return;
    for (const id of scopeIds) addScopeRoot(id, parent);
  };
  // Never reads or writes the host's class: a claimed host's stale class
  // need not be settled before it runs (see applyNodeModifier()).
  (modifier as { [CLASS_BLIND]?: 1 })[CLASS_BLIND] = 1;
  return modifier;
}
