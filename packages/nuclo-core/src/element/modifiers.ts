/**
 * Interprets every argument passed to a tag builder: strings/numbers become
 * text nodes, objects become attributes, functions become reactive text or
 * nested builders, Nodes are appended as-is.
 */
import { applyAttributes, setReactiveClassName } from "./attributes";
import { createReactiveTextNode, toText } from "../update/reactive-text";
import { freezeReactiveTextNode, registerReactiveTextNode } from "../update/registry";
import { logError } from "../shared/errors";
import { isFunction, isNode, isObject, isPrimitive, isZeroArityFunction } from "../shared/type-guards";
import { isHydrating, isSerializing, isTextMarker, claimBareText, setCursor, skipWhitespaceText } from "../hydration";
import { isBrowser } from "../shared/environment";
import { createMarker } from "../shared/dom";
import { CLASS_BLIND, FACTORY_TAG, isEventModifier } from "./factory-meta";
import { settleClass } from "./class-name";

export type NodeModifier<TTagName extends ElementTagName = ElementTagName> =
	| NodeMod<TTagName>
	| NodeModFn<TTagName>
	| AnyParentNodeModifier;

/**
 * Shape of a css()/cx() StyleResult: an object whose only own key is
 * `className`. Typed as readonly to signal it should not be mutated.
 */
interface ClassNameOnlyObject {
	readonly className: string;
}

export function isClassNameOnlyObject(v: unknown): v is ClassNameOnlyObject {
	// The cheap typeof test first. isNode before the key walk: an element's
	// className is a string too, and for-in would collect its hundreds of
	// inherited keys. For a StyleResult or a plain literal, for-in reads the
	// engine's enum cache and allocates nothing, unlike Object.keys().
	if (!isObject(v) || typeof (v as { className?: unknown }).className !== 'string' || isNode(v)) return false;
	let keys = 0;
	for (const key in v) if (key !== 'className' || ++keys > 1) return false;
	return keys === 1;
}

/**
 * The class string of a css()/cx() resolver, as a reactive className applies
 * it. `first`, the resolver's value already probed at build time, is used
 * once instead of calling the resolver again.
 */
export function classNameOf(resolver: () => unknown, first?: unknown) {
	return (): string => {
		const result = first ?? resolver();
		first = undefined;
		return isClassNameOnlyObject(result) ? result.className : "";
	};
}

/**
 * Claims the text node after an already-claimed `<!-- text-N -->` marker
 * (`next` is the node after it) and patches its content to the client value.
 *
 * The HTML parser drops empty text nodes, so SSR output for an empty string
 * has a marker with no text node after it — in that case a fresh text node is
 * inserted at the cursor to keep the DOM identical to a client render.
 * Content mismatches (data changed between SSR and hydration) are patched so
 * hydration always converges on the client value.
 */
function claimTextAfterMarker(parent: Node, next: Node | null, expected: string): Text {
	if (next && next.nodeType === 3) {
		setCursor(parent, next.nextSibling);
		if (next.textContent !== expected) {
			next.textContent = expected;
		}
		return next as Text;
	}
	const created = document.createTextNode(expected);
	parent.insertBefore(created, next);
	setCursor(parent, next);
	return created;
}

/**
 * hydrate()/forceUpdate(): claims the text node of a primitive child and
 * patches it to `expected`. A reactive one is bound to `resolver`. A static
 * one in a live tree (forceUpdate(), hydrate() run again) may have been
 * reactive in the previous build: it is pinned, or the next update() would
 * overwrite this static text with the stale resolver's value. False when there is nothing to
 * claim; the caller then builds the text fresh. Kept out of
 * applyNodeModifier(), which runs for every child: claims are rare.
 */
function claimText(parent: Node, expected: string, resolver?: () => unknown) {
	// Text built without hydrating carries no marker: a client render's (what
	// forceUpdate() walks), or content built fresh mid-hydration (a region
	// view the server did not render) that a later hydrate() walks again.
	let text = claimBareText(parent, expected);
	if (!text) {
		const marker = skipWhitespaceText(parent);
		// textContent, not data: the SSR polyfill's `data` goes stale.
		if (!marker || marker.nodeType !== 8 || !isTextMarker(marker.textContent ?? '')) return false;
		text = claimTextAfterMarker(parent, marker.nextSibling, expected);
	}
	if (resolver) registerReactiveTextNode(text, resolver, expected);
	else freezeReactiveTextNode(text, expected);
	return true;
}

export function applyNodeModifier<TTagName extends ElementTagName>(
	parent: ExpandedElement<TTagName>,
	modifier: NodeModifier<TTagName>,
	index: number,
): Node | null {
	if (modifier == null) return null;

	if (isFunction(modifier)) {
		// Tag factories are most function children, and one always returns its
		// element. Their tag is one symbol read; `length` on a function is slow
		// in JavaScriptCore, so it is asked second.
		if ((modifier as { [FACTORY_TAG]?: string })[FACTORY_TAG] !== undefined) {
			return (modifier as NodeModFn<TTagName>)(parent, index) as Node;
		}
		// Handle zero-argument functions (reactive text or reactive className)
		if (isZeroArityFunction(modifier)) {
			try {
				const v = modifier();

				// A css()/cx() result (only own key: a `className` string) makes this a
				// reactive className instead of reactive text.
				if (isClassNameOnlyObject(v)) {
					setReactiveClassName(parent, classNameOf(modifier, v));
					return null;
				}

				if (isPrimitive(v)) {
					// Nullish probes register as empty reactive text instead of being
					// dropped: a resolver with no value yet (data still loading) must
					// stay reactive so a later update() can fill it in. The resolver is
					// registered raw — the notify pass renders nullish/non-primitive
					// results as "" — so no wrapper closure is allocated per text node.
					if (isHydrating() && claimText(parent as unknown as Node, toText(v), modifier)) return null;
					return wrapTextNode(index, createReactiveTextNode(modifier, v));
				}
				return null;
			} catch (error) {
				logError("Error evaluating reactive text function:", error);
				return wrapTextNode(index, createReactiveTextNode(emptyText, ""));
			}
		}

		// A custom modifier may read or write the class itself: on a claimed
		// element it must find what a fresh build would, not the previous build's
		// class still marked stale. on() and class-blind modifiers never touch it.
		if (isHydrating() && !isEventModifier(modifier) && !(modifier as { [CLASS_BLIND]?: 1 })[CLASS_BLIND]) {
			settleClass(parent as unknown as Element);
		}

		// Handle NodeModFn functions
		const produced = (modifier as NodeModFn<TTagName>)(parent, index);
		if (produced == null) return null;
		if (isPrimitive(produced)) return wrapTextNode(index, document.createTextNode(String(produced)));
		if (isNode(produced)) return produced;
		if (isObject(produced)) {
			applyAttributes(parent, produced as ExpandedElementAttributes<TTagName>);
		}
		return null;
	}

	// Handle non-function modifiers
	const candidate = modifier as NodeMod<TTagName>;
	if (isPrimitive(candidate)) {
		const text = String(candidate);
		if (isHydrating() && claimText(parent as unknown as Node, text)) return null;
		return wrapTextNode(index, document.createTextNode(text));
	}
	if (isNode(candidate)) return candidate;
	applyAttributes(parent, candidate as ExpandedElementAttributes<TTagName>);
	return null;
}

/**
 * Wraps a freshly created text node for insertion.
 *
 * The `<!-- text-N -->` marker only exists so hydration can pair an SSR text
 * node with its client resolver. A pure client render never hydrates, so the
 * marker (and the DocumentFragment that carries it) is dead weight: two extra
 * DOM nodes and a fragment allocation per text child that nothing ever reads.
 * In that case we return the bare text node — halving the per-row DOM node
 * count and the DOM inserts in list-heavy renders.
 *
 * SSR (isBrowser === false, or renderToString's serialization mode) and the
 * hydration-mismatch fresh-render path keep the marker so the emitted/repaired
 * DOM stays hydratable.
 */
function wrapTextNode(index: number, textNode: Text): Node {
	if (isBrowser && !isHydrating() && !isSerializing()) {
		return textNode;
	}
	const fragment = document.createDocumentFragment();
	fragment.appendChild(createMarker(` text-${index} `));
	fragment.appendChild(textNode);
	return fragment;
}

/** Resolver for text whose first evaluation threw: stays empty. */
function emptyText() {
	return "";
}
