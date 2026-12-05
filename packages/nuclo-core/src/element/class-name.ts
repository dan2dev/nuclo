// WeakMap/WeakSet replace expando properties — zero `any`, automatic GC on element removal.
const staticClassNames = new WeakMap<Element, Set<string>>();
const reactiveClassNameFlags = new WeakSet<Element>();

// SVG's `className` is a read-only SVGAnimatedString, so non-HTML elements go
// through the `class` attribute. The SSR polyfill's elements are all
// HTMLElement and keep the plain `.className` string the serializer reads.
function readClass(el: Element) {
	return el instanceof HTMLElement ? el.className : el.getAttribute('class') || '';
}

// A claimed element's class attribute is its previous build's output. Removing
// it up front and writing it back costs two attribute mutations (and a style
// invalidation) per element for a class that almost never changed, so it is
// marked stale instead: it reads as empty until this build writes it, and is
// removed only if the build never does.
const STALE = Symbol("nuclo.class.stale");
type Claimed = Element & { [STALE]?: boolean };

export function markClassStale(el: Claimed) {
	el[STALE] = true;
}

/** The class is being written past setClass(): whatever lands is current. */
export function classWritten(el: Claimed) {
	if (el[STALE] === true) el[STALE] = undefined;
}

/** Drops a stale class nothing re-applied (end of a claimed element's build). */
export function settleClass(el: Claimed) {
	if (el[STALE] !== true) return;
	el[STALE] = undefined;
	el.removeAttribute('class');
}

function getClass(el: Claimed) {
	return el[STALE] === true ? '' : readClass(el);
}

function setClass(el: Claimed, value: string) {
	if (el[STALE] === true) {
		el[STALE] = undefined;
		// Same class as the previous build: no write, no style invalidation.
		if (readClass(el) === value) return;
	}
	if (el instanceof HTMLElement) el.className = value;
	else el.setAttribute('class', value);
}

/**
 * Splits a className string into non-empty tokens and adds them to a Set.
 * Single-pass via charCodeAt — avoids intermediate array from split().filter().
 */
function addClassTokens(target: Set<string>, className: string) {
	const len = className.length;
	let start = 0;
	for (let i = 0; i <= len; i++) {
		if (i === len || className.charCodeAt(i) === 32) { // 32 = ' '
			if (i > start) target.add(className.substring(start, i));
			start = i + 1;
		}
	}
}

/**
 * Joins a Set of class names into a single space-separated string.
 */
function joinClasses(classes: Set<string>) {
	let result = '';
	for (const cls of classes) {
		if (result) result += ' ';
		result += cls;
	}
	return result;
}

// Mark element as having a reactive className and capture static classes.
// Only allocate the tracking Set when the element actually has static classes —
// reactive-only elements (the common case, e.g. a list row's `class={...}`)
// skip the Set entirely. mergeReactiveClassName/addStaticClasses both handle a
// missing Set, so an empty one carries no information.
export function initReactiveClassName(el: Element) {
	const current = getClass(el);
	if (current && !staticClassNames.has(el)) {
		const classSet = new Set<string>();
		addClassTokens(classSet, current);
		staticClassNames.set(el, classSet);
	}
	reactiveClassNameFlags.add(el);
}

// Drop all className bookkeeping for an element (forceUpdate() reclaim).
export function resetClassNameTracking(el: Element) {
	staticClassNames.delete(el);
	reactiveClassNameFlags.delete(el);
}

// Check if element has a reactive className
export function hasReactiveClassName(el: Element) {
	return reactiveClassNameFlags.has(el);
}

// Add static classes to the element's tracked set
export function addStaticClasses(el: Element, className: string) {
	if (!className) return;
	let classSet = staticClassNames.get(el);
	if (!classSet) {
		classSet = new Set<string>();
		staticClassNames.set(el, classSet);
	}
	addClassTokens(classSet, className);
}

// Merge reactive className with static classes — called on every reactive update
export function mergeReactiveClassName(el: Element, reactiveClassName: string) {
	const staticClasses = staticClassNames.get(el);

	if (!staticClasses || staticClasses.size === 0) {
		// Skip the DOM write when nothing changes — the common case is the very
		// first apply of a reactive className resolving to '' on a fresh element.
		const next = reactiveClassName || '';
		if (getClass(el) !== next) setClass(el, next);
		return;
	}
	if (!reactiveClassName) {
		setClass(el, joinClasses(staticClasses));
		return;
	}
	setClass(el, appendReactiveClasses(joinClasses(staticClasses), staticClasses, reactiveClassName));
}

// Hot path: static + reactive. Avoid new Set() — build string directly
// and deduplicate by checking if reactive tokens already exist in static set
function appendReactiveClasses(joined: string, staticClasses: Set<string>, reactiveClassName: string) {
	let result = joined;
	const len = reactiveClassName.length;
	let start = 0;
	for (let i = 0; i <= len; i++) {
		if (i === len || reactiveClassName.charCodeAt(i) === 32) {
			if (i > start) {
				const token = reactiveClassName.substring(start, i);
				if (!staticClasses.has(token)) {
					result += ' ' + token;
				}
			}
			start = i + 1;
		}
	}
	return result;
}

// list() row templates merge without per-element tracking: the row keeps its
// static className string, and the tokens of the last one seen are kept here
// (rows of a list nearly always share it).
let baseClassName: string | undefined;
let baseClasses = new Set<string>();
let baseJoined = '';

function useBaseClassName(base: string) {
	if (base === baseClassName) return;
	baseClasses = new Set<string>();
	addClassTokens(baseClasses, base);
	baseJoined = joinClasses(baseClasses);
	baseClassName = base;
}

// True when `base` names at least one class.
export function hasClassTokens(base: string) {
	useBaseClassName(base);
	return baseClasses.size > 0;
}

// The class mergeReactiveClassName() gives an element whose static className
// is `base` (which must name at least one class).
export function mergedClassName(base: string, reactiveClassName: string) {
	useBaseClassName(base);
	return reactiveClassName ? appendReactiveClasses(baseJoined, baseClasses, reactiveClassName) : baseJoined;
}

// Merge static className (for non-reactive className attributes)
export function mergeStaticClassName(el: Element, newClassName: string) {
	if (!newClassName) return;
	const currentClassName = getClass(el);
	if (currentClassName && currentClassName !== newClassName) {
		const existing = new Set<string>();
		addClassTokens(existing, currentClassName);
		addClassTokens(existing, newClassName);
		setClass(el, joinClasses(existing));
	} else {
		setClass(el, newClassName);
	}
}
