import { NucloElement } from './Element';
import { NucloText } from './Text';
import { NucloComment } from './Node';

/**
 * Lightweight DocumentFragment for SSR — prototype methods instead of per-instance closures.
 */
class SSRDocumentFragment {
  nodeType = 11;
  nodeName = '#document-fragment';
  childNodes: Node[] = [];
  children: Element[] = [];
  textContent = '';

  get firstChild(): Node | null {
    return this.childNodes.length > 0 ? this.childNodes[0] : null;
  }

  get lastChild(): Node | null {
    return this.childNodes.length > 0 ? this.childNodes[this.childNodes.length - 1] : null;
  }

  appendChild<T extends Node>(child: T): T {
    this.childNodes.push(child);
    if (child.nodeType === 1) {
      this.children.push(child as unknown as Element);
    }
    (child as any).parentNode = this;
    return child;
  }

  insertBefore<T extends Node>(newNode: T, refNode: Node | null): T {
    if (!refNode) return this.appendChild(newNode);
    const index = this.childNodes.indexOf(refNode);
    if (index !== -1) {
      this.childNodes.splice(index, 0, newNode);
      if (newNode.nodeType === 1) {
        // The reference may be a text or comment node, which `children` does
        // not hold: the element goes after the elements that precede it.
        let elementIndex = 0;
        for (let i = 0; i < index; i++) if (this.childNodes[i].nodeType === 1) elementIndex++;
        this.children.splice(elementIndex, 0, newNode as unknown as Element);
      }
      (newNode as any).parentNode = this;
    }
    return newNode;
  }

  removeChild<T extends Node>(child: T): T {
    const index = this.childNodes.indexOf(child);
    if (index !== -1) this.childNodes.splice(index, 1);
    if (child.nodeType === 1) {
      const elementIndex = this.children.indexOf(child as unknown as Element);
      if (elementIndex !== -1) this.children.splice(elementIndex, 1);
    }
    (child as any).parentNode = null;
    return child;
  }

  replaceChild<T extends Node>(newChild: T, oldChild: Node): T {
    const index = this.childNodes.indexOf(oldChild);
    if (index !== -1) {
      this.childNodes[index] = newChild;
      if (oldChild.nodeType === 1 && newChild.nodeType === 1) {
        const elementIndex = this.children.indexOf(oldChild as Element);
        if (elementIndex !== -1) {
          this.children[elementIndex] = newChild as unknown as Element;
        }
      }
    }
    (newChild as any).parentNode = this;
    (oldChild as any).parentNode = null;
    return newChild;
  }

  querySelector(): null { return null; }
  querySelectorAll(): NodeListOf<Element> { return [] as unknown as NodeListOf<Element>; }
}

export class NucloDocument {
  head: ExpandedElement;
  body: ExpandedElement;

  constructor() {
    this.head = new NucloElement('head') as unknown as ExpandedElement;
    this.body = new NucloElement('body') as unknown as ExpandedElement;
  }
  
  createElement<TTagName extends ElementTagName>(tagName: TTagName, options?: unknown): ExpandedElement<TTagName>;
  createElement(tagName: string, options?: unknown): ExpandedElement;
  createElement(tagName: string, _options?: unknown): ExpandedElement {
    return new NucloElement(tagName) as unknown as ExpandedElement;
  }
  
  createElementNS(namespace: string, tagName: string, _options?: unknown): ExpandedElement {
    const element = new NucloElement(tagName) as unknown as ExpandedElement;
    (element as any).namespaceURI = namespace;
    return element;
  }
  
  createTextNode(data: string): Text {
    return new NucloText(data) as unknown as Text;
  }
  
  /**
   * `marker` is passed by nuclo's own text/list/when markers (see
   * createMarker() in shared/dom.ts): renderToString() emits those verbatim
   * and only inspects comments the app created itself.
   */
  createComment(data: string, marker?: boolean): Comment {
    return new NucloComment(data, marker === true) as unknown as Comment;
  }
  
  createDocumentFragment(): DocumentFragment {
    return new SSRDocumentFragment() as unknown as DocumentFragment;
  }
  
  // SSR never dispatches events: listeners are accepted and dropped, and
  // queries find nothing.
  querySelector(_selector: string): Element | null {
    return null;
  }

  querySelectorAll(_selector: string): NodeListOf<Element> {
    return [] as unknown as NodeListOf<Element>;
  }

  addEventListener(_type: string, _listener: EventListener, _options?: boolean | AddEventListenerOptions) {}

  removeEventListener(_type: string, _listener: EventListener, _options?: boolean | AddEventListenerOptions) {}

  dispatchEvent(_event: Event) {
    return true;
  }

  contains(_node: Node) {
    return false;
  }
}

export const document = globalThis.document || new NucloDocument();