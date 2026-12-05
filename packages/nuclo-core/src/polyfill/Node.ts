/** The child list of a node that can have none (text, comments). */
export const NO_CHILDREN: never[] = [];

/**
 * A node's neighbour in its parent's child array.
 *
 * Computed on each read rather than kept as pointers: appendChild is the
 * hottest path in renderToString() and would pay for pointer upkeep on every
 * node, while a sibling walk on a server is rare and short — a region
 * replacing its `empty` content, or a latest region taking a second view.
 */
export function siblingOf(node: object, offset: 1 | -1): Node | null {
  const parent = (node as { parentNode: { childNodes?: ArrayLike<Node> } | null }).parentNode;
  const kids = parent?.childNodes;
  if (!kids) return null;
  const i = Array.prototype.indexOf.call(kids, node);
  return i === -1 ? null : (kids[i + offset] ?? null);
}

/**
 * `nodeName` is a prototype accessor derived from the node's kind, so no node
 * pays for a per-instance field. Assigning it still works: the write lands on
 * an own data property that shadows the accessor.
 */
export function setOwnNodeName(node: object, value: string) {
  Object.defineProperty(node, 'nodeName', { value, writable: true, enumerable: true, configurable: true });
}

/**
 * Base Node class for instanceof checks in Node.js polyfill
 */
export class NucloNode {
  nodeType = 1; // ELEMENT_NODE

  get nodeName() { return ''; }
  set nodeName(value: string) { setOwnNodeName(this, value); }

  nodeValue: string | null = null;
  parentNode: unknown = null;
  textContent = '';

  get childNodes(): NodeListOf<ChildNode> {
    return NO_CHILDREN as unknown as NodeListOf<ChildNode>;
  }

  get nextSibling(): Node | null {
    return siblingOf(this, 1);
  }

  get previousSibling(): Node | null {
    return siblingOf(this, -1);
  }
}

/** A comment: nuclo's own markers (`marker` set) and the app's. */
export class NucloComment extends NucloNode {
  data: string;
  marker: boolean;

  get nodeName() { return '#comment'; }
  set nodeName(value: string) { setOwnNodeName(this, value); }

  constructor(data: string, marker: boolean) {
    super();
    this.nodeType = 8; // COMMENT_NODE
    this.data = data;
    this.textContent = data;
    this.nodeValue = data;
    this.marker = marker;
  }
}
