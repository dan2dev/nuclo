import { NO_CHILDREN, siblingOf } from './Node';

export class NucloText {
  nodeType = 3; // Node.TEXT_NODE
  nodeName = '#text';
  data: string;
  textContent: string;
  parentNode: unknown = null;
  
  // String(): nuclo passes numbers as they are (a DOM converts them itself),
  // and the serializer expects strings.
  constructor(data: string) {
    this.data = this.textContent = String(data);
  }
  
  get nodeValue() {
    return this.data;
  }
  
  set nodeValue(value: string) {
    this.data = this.textContent = String(value);
  }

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
