import { logError } from "./errors";
import { isBrowser } from "./environment";
import { removeAllListeners } from "../element/events";
import { cleanupReactiveTextNode, cleanupReactiveElement } from "../update/registry";
import { disposeElementLifecycle, hasActiveLifecycleRegistrations } from "../element/lifecycle";

export const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/**
 * What a marker's owner releases when cleanup walks over it, for the things
 * the walk cannot find by itself: a list() holds its template rows' `on*`
 * handlers as plain properties, with no listener record on the row.
 *
 * Kept apart from the lifecycle records on purpose. A release touches no
 * tree, so it must not make every cleanup snapshot the children it walks
 * (see hasActiveLifecycleRegistrations()). A property on the marker, like an
 * element's listener records: the walk reads it on every comment it passes,
 * and a WeakMap probe there showed up in bulk clears.
 */
const RELEASE = Symbol("nuclo.marker.release");
type Releasing = Node & { [RELEASE]?: (marker: Node) => void };

export function setMarkerRelease(marker: Comment, release: (marker: Node) => void) {
  (marker as Releasing)[RELEASE] = release;
}

/**
 * The children cleanupNodeTree() snapshots while lifecycle hooks exist, for
 * every level of the walk at once: a level pushes its children above `top`
 * and drops them when it is done. It keeps its largest size, as null slots.
 */
const stack: (Node | null)[] = [];
let top = 0;

/** What waits for the walks in progress to finish (see afterCleanup()). */
let waiting: (() => void)[] | null = null;

/**
 * Runs `fn` once no cleanup walk has nodes left to visit: now, or when the
 * outermost walk returns or throws. Content built mid-walk could land in a
 * subtree the walk has yet to visit, and be mounted detached, never destroyed.
 */
export function afterCleanup(fn: () => void) {
  if (top === 0) return fn();
  (waiting ??= []).push(fn);
}

/** The outermost walk is over: what waited for it runs. */
function settle() {
  // The stack keeps its largest size: one huge walk's slots are let go.
  if (stack.length > 1024) stack.length = 0;
  const fns = waiting;
  if (!fns) return;
  waiting = null;
  for (let i = 0; i < fns.length; i++) {
    try {
      fns[i]();
    } catch (error) {
      logError("Failed to rebuild content after a removal", error);
    }
  }
}

/**
 * Recursively removes all event listeners and reactive subscriptions from a node and its descendants
 * to prevent memory leaks when elements are removed from the DOM.
 */
export function cleanupNodeTree(node: Node) {
  // Clean up the node itself based on its type. Order-independent bookkeeping
  // (listeners, reactive registrations) runs up front; onDestroy is fired
  // below, after descendants — see the comment there.
  const type = node.nodeType;
  if (type === 1 /* ELEMENT_NODE */) {
    const element = node as HTMLElement;
    removeAllListeners(element);
    cleanupReactiveElement(element);
  } else if (type === 3 /* TEXT_NODE */) {
    cleanupReactiveTextNode(node as Text);
    return;
  } else if (type === 8) {
    // A region's start marker or a view's anchor carries a disposer.
    disposeElementLifecycle(node);
    (node as Releasing)[RELEASE]?.(node);
    return;
  }

  // Recursively clean up all child nodes
  // Destroy callbacks can mutate the tree: snapshot only when hooks exist. In
  // a real DOM, ordinary cleanup walks siblings — reading `childNodes` makes
  // the engine allocate and cache a live NodeList on every visited node, which
  // dominated bulk list clears. The SSR polyfill keeps children in a plain
  // array (its sibling getters are O(n)), so it iterates that directly.
  if (isBrowser && !hasActiveLifecycleRegistrations()) {
    for (let child = node.firstChild; child !== null; child = child.nextSibling) cleanupNodeTree(child);
  } else if (isBrowser) {
    // The snapshot goes on the shared stack, filled by the same sibling walk:
    // no NodeList or array per visited node. Slots are cleared as they are
    // visited, and by the finally on a throw, so nothing stays pinned.
    const base = top;
    for (let child = node.firstChild; child !== null; child = child.nextSibling) stack[top++] = child;
    const end = top;
    let i = base;
    try {
      for (; i < end; i++) {
        const child = stack[i];
        stack[i] = null;
        if (child) cleanupNodeTree(child);
      }
    } finally {
      while (i < end) stack[i++] = null;
      top = base;
      if (base === 0) settle();
    }
  } else {
    const children = hasActiveLifecycleRegistrations() ? Array.from(node.childNodes) : node.childNodes;
    for (let i = 0; i < children.length; i++) cleanupNodeTree(children[i]);
  }

  // Fire onDestroy last — after every descendant's onDestroy has already run
  // (post-order) — so a parent's teardown can rely on its children having
  // already released whatever they were using (e.g. a subscription or timer
  // the parent owns and children only read from). This mirrors onMount's own
  // order, which is naturally parent-before-child (registration order is
  // construction order: a parent's own onMount/{onMount} modifier is applied
  // before its child factories are even invoked) — so mount is top-down,
  // destroy is bottom-up, the same LIFO discipline nested resource scopes
  // always use. No-op unless this exact element registered a callback.
  if (type === 1) {
    disposeElementLifecycle(node as HTMLElement);
  }
}

export function safeRemoveChild(child: Node) {
  if (!child?.parentNode) return false;
  try {
    // Clean up all event listeners before removing the element
    cleanupNodeTree(child);
    // A destroy callback may already have removed the node.
    child.parentNode?.removeChild(child);
    return true;
  } catch (error) {
    logError('Failed to remove child node', error);
    return false;
  }
}

/**
 * Creates one of nuclo's own marker comments (text / list / when). The extra
 * argument is ignored by a real DOM; the SSR polyfill records it so
 * renderToString() can emit markers without inspecting their text.
 */
export function createMarker(text: string): Comment {
  return (document as unknown as { createComment(data: string, marker: boolean): Comment }).createComment(text, true);
}

/**
 * `end` is `{prefix}-end`. Callers that make a block per row pass it as a
 * literal: one shared string, instead of a new one per block for the engine
 * to copy into each comment.
 */
export function createMarkerPair(prefix: string, id: number, end = `${prefix}-end`): { start: Comment; end: Comment } {
  return { start: createMarker(`${prefix}-start-${id}`), end: createMarker(end) };
}

/** Removes (with cleanup) every node from `from` up to, not including, `stop`. */
export function removeRange(from: Node | null, stop: Node | null) {
  while (from && from !== stop) {
    // Read before the removal, which detaches `from`.
    const next: Node | null = from.nextSibling;
    safeRemoveChild(from);
    from = next;
  }
}

export function clearBetweenMarkers(startMarker: Comment, endMarker: Comment) {
  removeRange(startMarker.nextSibling, endMarker);
}

/**
 * Creates a scoped DOM insertion context that temporarily redirects appendChild
 * to insertBefore at a specific reference node. This is useful for inserting
 * content at specific positions in the DOM tree.
 *
 * @param host - The host element
 * @param referenceNode - The node before which new nodes should be inserted
 * @param callback - Function to execute with the scoped context
 * @returns The result of the callback
 */
export function withScopedInsertion<T, THost extends Element | object>(
  host: THost,
  referenceNode: Node,
  callback: () => T
): T {
  const parent = host as unknown as Node & ParentNode;
  const originalAppend = Object.getOwnPropertyDescriptor(parent, "appendChild");
  const originalInsert = parent.insertBefore;

  // Temporarily override appendChild to insert before the reference node
  // TypeScript doesn't like this override but it's safe at runtime
  (parent as unknown as Record<string, unknown>).appendChild = function(node: Node): Node {
    return originalInsert.call(parent, node, referenceNode);
  };

  try {
    return callback();
  } finally {
    // Restore original method
    if (originalAppend) Object.defineProperty(parent, "appendChild", originalAppend);
    else Reflect.deleteProperty(parent, "appendChild");
  }
}
