import { createMarkerPair, clearBetweenMarkers, safeRemoveChild } from "../shared/dom";
import type { WhenGroup, WhenRuntime } from "./runtime";
import { renderWhenContent, registerWhenRuntime, getWhenRuntime, evaluateActiveCondition, renderContentItems } from "./runtime";
import { isBrowser } from "../shared/environment";
import { isHydrating, isSerializing, claimMarkerPair, peekChild, setCursor, runWithoutHydration, runFreshAtCursor } from "../hydration";
import { applyModifiers, createElementFactory } from "../element/factory";
import { getFactoryMods, getFactoryTag, isEventModifier, isMetadataOnlyFactory, isSvgFactory, SVG_TAG_PREFIX } from "../element/factory-meta";
import { isNode } from "../shared/type-guards";
import type { NodeModifier } from "../element/modifiers";

const WHEN_BUILDER = Symbol("nuclo.when.builder");
/** realContent(): the item holds something that cannot be made real. */
const OPAQUE = Symbol("nuclo.when.opaque");

/** Deeper than any tree a render function writes out; a cycle gets here. */
const MAX_DEPTH = 256;

/** The builder behind a when() modifier, or undefined for anything else. */
export function getWhenBuilder(fn: unknown): WhenBuilderImpl | undefined {
  return typeof fn === "function" ? (fn as { [WHEN_BUILDER]?: WhenBuilderImpl })[WHEN_BUILDER] : undefined;
}

/**
 * A list() template row past the first is rendered with metadata-only
 * factories: stubs that build nothing and are recycled once the row has been
 * read. A when() block outlives that — it renders its content now or on any
 * later update() — so its content is rebuilt here out of real factories.
 *
 * Returns OPAQUE for content that cannot be vouched for: a function that may
 * have captured a stub (a nested list(), a custom modifier), or — with
 * `strict`, for a block whose host is a template element — anything that
 * acts on the host instead of producing a node (attribute objects, on(),
 * resolvers that may return a class): the template owns that element's
 * attributes and listeners.
 */
function realContent(item: unknown, strict: boolean, depth: number): unknown {
  if (typeof item !== "function") {
    return strict && item !== null && typeof item === "object" && !isNode(item) ? OPAQUE : item;
  }
  const mods = getFactoryMods(item);
  if (mods !== undefined) {
    // A real factory was made outside the row's render: nothing in it is a stub.
    if (!isMetadataOnlyFactory(item)) return item;
    // A stub the render function kept from an earlier row is recycled under
    // it, and can end up holding itself.
    const real = depth < MAX_DEPTH ? realItems(mods, false, depth + 1) : null;
    if (real === null) return OPAQUE;
    const tag = getFactoryTag(item)!;
    return tag.startsWith(SVG_TAG_PREFIX)
      ? createElementFactory(tag.slice(SVG_TAG_PREFIX.length), real, true)
      : createElementFactory(tag, real, false);
  }
  if (isSvgFactory(item)) return item;
  const builder = getWhenBuilder(item);
  if (builder) {
    const real = depth < MAX_DEPTH ? builder.realized(strict, depth + 1) : null;
    return real === null ? OPAQUE : real === builder ? item : createWhenBuilderFunction(real);
  }
  return !strict && (item.length === 0 || isEventModifier(item)) ? item : OPAQUE;
}

/** realContent() over a list: the same array when nothing changed, null when any item is opaque. */
function realItems<T>(items: ReadonlyArray<T>, strict: boolean, depth: number): ReadonlyArray<T> | null {
  let real: T[] | null = null;
  for (let i = 0; i < items.length; i++) {
    const item = realContent(items[i], strict, depth);
    if (item === OPAQUE) return null;
    if (item !== items[i]) (real ??= items.slice())[i] = item as T;
  }
  return real ?? items;
}

/**
 * Encodes the active branch into the start marker so hydration can detect
 * server/client branch mismatches: `when-start-{index}-b{branch}` where
 * branch is the group index, -1 for the else branch, or `n` for none.
 */
function encodeBranch(index: number, activeIndex: number | null) {
  return `when-start-${index}-b${activeIndex === null ? 'n' : activeIndex}`;
}

/**
 * Reads the branch encoded in an SSR start marker.
 * Returns `undefined` for legacy markers without branch info.
 */
function decodeBranch(markerText: string | null): number | null | undefined {
  const match = /-b(n|-?\d+)$/.exec(markerText || '');
  if (!match) return undefined;
  return match[1] === 'n' ? null : parseInt(match[1], 10);
}

class WhenBuilderImpl<TTagName extends ElementTagName = ElementTagName> {
  // Never mutated after construction, so chained builders and every runtime
  // rendered from this builder share them instead of copying.
  private readonly groups: ReadonlyArray<WhenGroup<TTagName>>;
  private readonly elseContent: ReadonlyArray<WhenContent<TTagName>>;

  constructor(groups: ReadonlyArray<WhenGroup<TTagName>>, elseContent: ReadonlyArray<WhenContent<TTagName>>) {
    this.groups = groups;
    this.elseContent = elseContent;
  }

  cloneWith(
    additionalGroup?: WhenGroup<TTagName>,
    newElseContent?: ReadonlyArray<WhenContent<TTagName>>,
  ): WhenBuilderImpl<TTagName> {
    return new WhenBuilderImpl(
      additionalGroup ? [...this.groups, additionalGroup] : this.groups,
      newElseContent ?? this.elseContent,
    );
  }

  /**
   * This builder with real factories for content (see realContent()): itself
   * when its content already is, null when it cannot be made so.
   */
  realized(strict: boolean, depth = 0): WhenBuilderImpl<TTagName> | null {
    let groups: WhenGroup<TTagName>[] | null = null;
    for (let i = 0; i < this.groups.length; i++) {
      const group = this.groups[i];
      const content = realItems(group.content, strict, depth);
      if (content === null) return null;
      if (content !== group.content) (groups ??= this.groups.slice())[i] = { condition: group.condition, content };
    }
    const elseContent = realItems(this.elseContent, strict, depth);
    if (elseContent === null) return null;
    return groups === null && elseContent === this.elseContent ? this : new WhenBuilderImpl(groups ?? this.groups, elseContent);
  }

  /** `before`: a child of `host` to render ahead of (a list() template clone); otherwise appended. */
  render(host: ExpandedElement<TTagName>, index: number, before: Node | null = null): Node {
    return isHydrating() ? this.hydrateRender(host, index) : this.freshRender(host, index, before);
  }

  private freshRender(host: ExpandedElement<TTagName>, index: number, before: Node | null = null): Node {
    const { start: startMarker, end: endMarker } = createMarkerPair("when", index);
    const runtime = this.createRuntimeFromMarkers(host, index, startMarker, endMarker);

    const parent = host as unknown as Node & ParentNode;
    if (before) {
      parent.insertBefore(startMarker, before);
      parent.insertBefore(endMarker, before);
    } else {
      // appendChild, not insertBefore(…, null): a block nested in another's
      // content relies on the scoped append (see withScopedInsertion()).
      parent.appendChild(startMarker);
      parent.appendChild(endMarker);
    }

    renderWhenContent(runtime);

    // Record which branch was rendered so hydration can detect mismatches.
    startMarker.textContent = encodeBranch(index, runtime.activeIndex);

    return startMarker;
  }

  private hydrateRender(host: ExpandedElement<TTagName>, index: number): Node {
    const parentNode = host as unknown as Node & ParentNode;

    // No when markers at the cursor (SSR output without Nuclo markers):
    // create new markers and render from scratch.
    const pair = claimMarkerPair(parentNode, "when");
    if (!pair) return runFreshAtCursor(parentNode, () => this.freshRender(host, index));
    const { start: startMarker, end: endMarker } = pair;

    // Determine which branch the client wants and which is rendered. A live
    // runtime (forceUpdate() reclaim) knows its actual branch — the marker
    // text only encodes the branch at SSR time and goes stale after
    // client-side toggles.
    const activeIndex = evaluateActiveCondition(this.groups, this.elseContent);
    const existing = getWhenRuntime(startMarker);
    const serverBranch = existing ? existing.activeIndex : decodeBranch(startMarker.textContent);
    const branchMatches = !pair.recreated &&
      (serverBranch === undefined || serverBranch === activeIndex);

    if (branchMatches) {
      // Re-run active branch content to register reactivity on existing nodes
      if (activeIndex !== null) {
        const contentToRender = activeIndex >= 0 ? this.groups[activeIndex].content : this.elseContent;
        // applyModifiers (not a bare applyNodeModifier): a node that could
        // not be claimed is inserted at the claim cursor instead of dropped.
        // One call per item — every branch item shares the block's `index`,
        // as in renderContentItems.
        for (const item of contentToRender) {
          applyModifiers(host, [item as NodeModifier<TTagName>], index);
        }
      }
      // Remove the SSR nodes the branch did not claim (same as list()).
      let leftover = peekChild(parentNode);
      while (leftover && leftover !== endMarker) {
        const next: Node | null = leftover.nextSibling;
        safeRemoveChild(leftover);
        leftover = next;
      }
    } else {
      // Server rendered a different branch (or the markup is unusable):
      // drop the server content and render the client branch fresh.
      clearBetweenMarkers(startMarker, endMarker);
      if (activeIndex !== null) {
        const contentToRender = activeIndex >= 0 ? this.groups[activeIndex].content : this.elseContent;
        runWithoutHydration(() => renderContentItems(contentToRender, host, index, endMarker));
      }
    }

    // Advance cursor past end marker
    setCursor(parentNode, endMarker.nextSibling);

    this.createRuntimeFromMarkers(host, index, startMarker, endMarker, activeIndex);

    return startMarker;
  }

  private createRuntimeFromMarkers(
    host: ExpandedElement<TTagName>,
    index: number,
    startMarker: Comment,
    endMarker: Comment,
    activeIndex: number | null = null,
  ): WhenRuntime<TTagName> {
    const runtime: WhenRuntime<TTagName> = {
      startMarker,
      endMarker,
      host,
      index,
      groups: this.groups,
      elseContent: this.elseContent,
      activeIndex,
    };

    if (isBrowser && !isSerializing()) {
      registerWhenRuntime(runtime);
    }

    return runtime;
  }
}

export function createWhenBuilderFunction<TTagName extends ElementTagName>(
  builder: WhenBuilderImpl<TTagName>
): WhenBuilder<TTagName> {
  const nodeModFn = function(host: ExpandedElement<TTagName>, index: number): Node {
    return builder.render(host, index);
  };

  return Object.assign(nodeModFn, {
    [WHEN_BUILDER]: builder,
    when: function(condition: WhenCondition, ...content: WhenContent<TTagName>[]): WhenBuilder<TTagName> {
      return createWhenBuilderFunction(builder.cloneWith({ condition, content }));
    },
    else: function(...content: WhenContent<TTagName>[]): WhenBuilder<TTagName> {
      return createWhenBuilderFunction(builder.cloneWith(undefined, content));
    },
  }) as unknown as WhenBuilder<TTagName>;
}

export { WhenBuilderImpl };
