import { isFunction } from "../shared/type-guards";
import { registerAttributeResolver } from "../update/reactive-attributes";
import { reactiveElementsByNode, type AttributeResolverRecord } from "../update/registry";
import { logError } from "../shared/errors";

type StyleAssignment = CSSStyleObject;
type StyleResolver = () => StyleAssignment | null | undefined;

/**
 * Assigns each property of `styles` to the element's inline style (camelCase
 * or kebab-case keys); null, undefined and "" remove the property. Each
 * property written is appended to `written` as a name, value pair.
 */
export function assignInlineStyles<TTagName extends ElementTagName>(
  element: ExpandedElement<TTagName>,
  styles: StyleAssignment | null | undefined,
  written?: string[],
) {
  const style = element.style as unknown as Record<string, string> | undefined;
  if (!style || !styles) return;

  for (const property in styles) {
    const value = (styles as Record<string, unknown>)[property];
    try {
      const next = value == null ? "" : String(value);
      style[property] = next;
      if (written) written.push(property, next);
    } catch {
      // Don't stringify the value in the message: that may be what threw.
      logError(`Failed to set style property '${property}'`);
    }
  }
}

/** True when `styles` holds exactly the properties in `written`, in that order. */
function sameStyles(written: readonly string[], styles: Record<string, unknown>) {
  let i = 0;
  try {
    for (const property in styles) {
      const value = styles[property];
      if (written[i] !== property || written[i + 1] !== (value == null ? "" : String(value))) return false;
      i += 2;
    }
  } catch {
    // A value that cannot be stringified: assignInlineStyles() reports it.
    return false;
  }
  return i === written.length;
}

/**
 * The applier of a reactive style. A style object is never cached by identity
 * (it may be mutated in place), so update() gets here on every pass: the
 * record keeps what it last wrote, and a pass that resolves the same
 * properties with the same values in the same order writes nothing.
 *
 * Any difference writes them all again, in order. Properties overlap
 * (`margin` and `marginTop`), so writing only the ones that changed could
 * leave a different result than the full list does.
 */
export function applyReactiveStyle(this: AttributeResolverRecord, element: Element, _key: string, styles: unknown) {
  if (!styles) return;
  if (this.written && sameStyles(this.written, styles as Record<string, unknown>)) return;
  const written: string[] = [];
  assignInlineStyles(element as unknown as ExpandedElement, styles as StyleAssignment, written);
  // An exact-size copy: push() leaves room to grow, which every record would keep.
  this.written = written.slice();
}

export function applyStyleAttribute<TTagName extends ElementTagName>(
  element: ExpandedElement<TTagName>,
  styleValue: StyleAssignment | StyleResolver | null | undefined
) {
  if (isFunction(styleValue)) {
    registerAttributeResolver(element, 'style', styleValue, applyReactiveStyle);
  } else {
    assignInlineStyles(element, styleValue);
    // Written over whatever a reactive style on this element last wrote
    // (an attribute object after it, or a when() block's): its next pass
    // must write again instead of trusting its record.
    const resolvers = styleValue ? reactiveElementsByNode.get(element as unknown as Element)?.attributeResolvers : undefined;
    if (resolvers) for (const record of resolvers) if (record.key === "style") record.written = undefined;
  }
}
