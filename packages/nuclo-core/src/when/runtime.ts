import { clearBetweenMarkers, withScopedInsertion } from "../shared/dom";
import { all, membersOf, track, WHEN_KIND, type UpdateScope } from "../update/scope";
import { applyNodeModifier } from "../element/modifiers";
import { getFactoryTag } from "../element/factory-meta";
import { mountQueueMark, cancelMountsSince } from "../element/lifecycle";
import { isFunction, isZeroArityFunction } from "../shared/type-guards";
import { logError } from "../shared/errors";
import { isHydrating, runWithoutHydration } from "../hydration";
import { isWhen, renderWhen } from "./builder";

export interface WhenGroup<TTagName extends ElementTagName = ElementTagName> {
  condition: WhenCondition;
  content: ReadonlyArray<WhenContent<TTagName>>;
}

export interface WhenRuntime<TTagName extends ElementTagName = ElementTagName> {
  startMarker: Comment;
  endMarker: Comment;
  host: ExpandedElement<TTagName>;
  index: number;
  groups: ReadonlyArray<WhenGroup<TTagName>>;
  elseContent: ReadonlyArray<WhenContent<TTagName>>;
  /**
   * Tracks which branch is currently rendered:
   *  - null:  nothing rendered yet (initial state)
   *  - -1:    else branch is active
   *  - >= 0:  groups[activeIndex] is active
   */
  activeIndex: number | null;
}

/**
 * Registry of active when runtimes.
 *
 * The iteration set only holds WeakRefs; the runtime itself lives on its
 * start marker, under a symbol. This keeps the global registry free of
 * strong references to the runtime (which holds the host element, branch
 * content, and markers), so removing the surrounding DOM subtree makes the
 * runtime collectible — even if update() is never called again. Dead WeakRefs
 * are pruned by updateWhenRuntimes() as it iterates and, between passes, by
 * track()'s amortized sweep — no FinalizationRegistry, for the reason
 * update/registry.ts gives: a register() per block costs more than the husk.
 */
const activeWhenRuntimes = all[WHEN_KIND] as Set<WeakRef<Comment>>;
// Stored on the marker itself (see update/registry.ts entryStore()). Cleared
// by assigning undefined, never by delete, which would make the comment's
// wrapper a dictionary.
const RUNTIME = Symbol("nuclo.when.runtime");
type Marked = Comment & { [RUNTIME]?: WhenRuntime<ElementTagName> };

/**
 * Evaluates which condition branch should be active.
 * Returns the index of the first truthy condition, -1 for else branch, or null for no match.
 */
export function evaluateActiveCondition<TTagName extends ElementTagName>(
  groups: ReadonlyArray<WhenGroup<TTagName>>,
  elseContent: ReadonlyArray<WhenContent<TTagName>>
): number | null {
  for (let i = 0; i < groups.length; i++) {
    const condition = groups[i].condition;
    if (typeof condition === "function" ? condition() : condition) {
      return i;
    }
  }
  return elseContent.length > 0 ? -1 : null;
}

/** Replaces the rendered branch with `next`, which must differ from the active one. */
function showBranch<TTagName extends ElementTagName>(runtime: WhenRuntime<TTagName>, next: number | null) {
  // Nothing rendered (null) leaves nothing between the markers to clear.
  if (runtime.activeIndex !== null) clearBetweenMarkers(runtime.startMarker, runtime.endMarker);
  runtime.activeIndex = next;
  if (next === null) return;
  renderContentItems(next >= 0 ? runtime.groups[next].content : runtime.elseContent, runtime.host, runtime.index, runtime.endMarker);
}

/**
 * Main render function for when/else conditionals.
 * Evaluates conditions, clears old content, and renders the active branch.
 */
export function renderWhenContent<TTagName extends ElementTagName>(
  runtime: WhenRuntime<TTagName>
) {
  const next = evaluateActiveCondition(runtime.groups, runtime.elseContent);
  // No change needed
  if (next !== runtime.activeIndex) showBranch(runtime, next);
}

/**
 * Registers a when runtime for tracking and updates.
 * Uses WeakRef to prevent memory leaks when elements are removed.
 * The runtime object itself is mutable and will be updated in place.
 */
export function registerWhenRuntime<TTagName extends ElementTagName>(
  runtime: WhenRuntime<TTagName>
) {
  const marker: Marked = runtime.startMarker;
  const existing = marker[RUNTIME];
  marker[RUNTIME] = runtime as WhenRuntime<ElementTagName>;
  // Re-registration for the same markers (forceUpdate() reclaim): the new
  // runtime replaced the old on the marker; the iteration set already tracks
  // this marker, so adding again would only grow the set.
  if (!existing) track(WHEN_KIND, new WeakRef(marker));
}

/** The live runtime registered for a claimed start marker, if any. */
export function getWhenRuntime(startMarker: Comment): WhenRuntime<ElementTagName> | undefined {
  return (startMarker as Marked)[RUNTIME];
}

/**
 * Updates all active when/else conditional runtimes.
 *
 * Re-evaluates all conditional branches and re-renders if the active branch has changed.
 * Automatically cleans up runtimes that are garbage collected or disconnected from DOM.
 *
 * This function should be called after state changes that affect conditional expressions.
 *
 * @example
 * ```ts
 * isLoggedIn.value = true;
 * updateWhenRuntimes(); // All when() conditionals re-evaluate
 * ```
 */
export function updateWhenRuntimes(scope?: UpdateScope) {
  if (!scope) return updateWhenSet(activeWhenRuntimes);
  for (const root of scope.roots) updateWhenSet(membersOf(root, WHEN_KIND) as Set<WeakRef<Comment>>);
}

/** Drops a block from the pass for good: its runtime and both registry entries. */
function forget(set: Set<WeakRef<Comment>>, ref: WeakRef<Comment>, marker: Marked | undefined) {
  if (marker) marker[RUNTIME] = undefined;
  set.delete(ref);
  activeWhenRuntimes.delete(ref);
}

/** `set` is the global registry or one scope root's members; pruning hits both. */
function updateWhenSet(set: Set<WeakRef<Comment>>) {
  for (const ref of set) {
    const startMarker: Marked | undefined = ref.deref();
    const runtime = startMarker?.[RUNTIME];

    // Garbage collected, never registered, or no longer in the document.
    if (!startMarker || !runtime || !startMarker.isConnected) {
      forget(set, ref, startMarker);
      continue;
    }

    const previous = runtime.activeIndex;
    let mark = -1;
    try {
      const next = evaluateActiveCondition(runtime.groups, runtime.elseContent);
      if (next === previous) continue;
      // Only a switch touches the end marker, so only a switch checks it: a
      // clear past an end marker removed behind nuclo's back would run on to
      // the end of the parent.
      if (!runtime.endMarker.isConnected) {
        forget(set, ref, startMarker);
        continue;
      }
      mark = mountQueueMark();
      showBranch(runtime, next);
    } catch (error) {
      // Same policy as a throwing text/attribute resolver: log, keep the pass
      // going and try again on the next update().
      logError("when() threw during update; it is retried on the next update()", error);
      // A condition that threw changed nothing: the rendered branch stays. A
      // branch that threw mid-render left partial content behind: drop it and
      // forget the branch, so the next update() renders it from scratch.
      // Nothing the failed render built may mount on the next flush.
      if (mark !== -1) cancelMountsSince(mark);
      if (runtime.activeIndex !== previous) {
        clearBetweenMarkers(startMarker, runtime.endMarker);
        runtime.activeIndex = null;
      }
    }
  }
}

// ─── Content rendering ───────────────────────────────────────────────────────
/**
 * Renders a single content item and returns the resulting node if any.
 */
function renderContentItem<TTagName extends ElementTagName>(
  item: WhenContent<TTagName>,
  host: ExpandedElement<TTagName>,
  index: number,
  endMarker: Node
): Node | null {
  // Primitives, attribute objects, reactive text and tag-builder factories
  // (which build their element detached) never append to the host themselves:
  // the caller inserts whatever node comes back. Keeping them off the scoped
  // path matters — it adds and deletes an own `appendChild` on the host, which
  // drops the element out of the engine's fast property mode for good.
  // Factory check first: `length` on a function is slow in JavaScriptCore.
  if (!isFunction(item) || getFactoryTag(item) !== undefined || isZeroArityFunction(item)) {
    return applyNodeModifier(host, item, index);
  }

  // A nested when() inserts its own markers ahead of endMarker: no scoping.
  if (isWhen(item)) {
    renderWhen(item, host, index, endMarker);
    return null;
  }

  // Other functions (nested list() blocks, custom modifiers) may append
  // to the host: scope those appends so they land before endMarker.
  return withScopedInsertion(host, endMarker, () => {
    const maybeNode = applyNodeModifier(host, item, index);
    // Only include nodes that weren't already inserted
    return maybeNode && !maybeNode.parentNode ? maybeNode : null;
  });
}

/**
 * Renders a list of content items before `endMarker` (any reference node in
 * the host — a region inserts ahead of its unclaimed server markup), in
 * source order. Always a fresh build: mid-hydration it must not claim the
 * host's server nodes, which belong to whatever follows.
 *
 * Each node is inserted as soon as its item produces it: nested when()/list()
 * blocks insert their own markers while they run, so collecting the element
 * nodes and inserting them afterwards would put every nested block ahead of
 * the siblings written before it.
 */
export function renderContentItems<TTagName extends ElementTagName>(
  items: ReadonlyArray<WhenContent<TTagName>>,
  host: ExpandedElement<TTagName>,
  index: number,
  endMarker: Node
): void {
  if (isHydrating()) return runWithoutHydration(() => renderContentItems(items, host, index, endMarker));
  for (let i = 0; i < items.length; i++) {
    const node = renderContentItem(items[i], host, index, endMarker);
    if (!node) continue;
    // A failed insert is logged and skipped, like a failed removal.
    try {
      endMarker.parentNode?.insertBefore(node, endMarker);
    } catch (error) {
      logError("Failed to insert node before reference", error);
    }
  }
}
