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

function safeInsertBefore(parent: Node, newNode: Node, referenceNode: Node | null) {
  try {
    parent.insertBefore(newNode, referenceNode);
    return true;
  } catch (error) {
    logError('Failed to insert node before reference', error);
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

export function createMarkerPair(prefix: string, id: number): { start: Comment; end: Comment } {
  return { start: createMarker(`${prefix}-start-${id}`), end: createMarker(`${prefix}-end`) };
}

export function clearBetweenMarkers(startMarker: Comment, endMarker: Comment) {
  let current = startMarker.nextSibling;
  while (current && current !== endMarker) {
    const next = current.nextSibling;
    safeRemoveChild(current);
    current = next;
  }
}

export function insertNodesBefore(nodes: Node[], referenceNode: Node) {
  const parent = referenceNode.parentNode;
  if (parent) {
    for (let i = 0; i < nodes.length; i++) {
      safeInsertBefore(parent, nodes[i], referenceNode);
    }
  }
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
