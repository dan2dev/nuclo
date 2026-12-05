/**
 * nuclo styling — theme-aware, typed CSS-in-TS.
 *
 * One typed object in, one generated class per selector context out (a class
 * groups every declaration that shares its query + pseudo-selector, so a
 * base style and a :hover override always compile to at least two classes):
 *
 *   const { css, cx } = createCss({
 *     colors: { primary: "#6366f1" },
 *     screens: { md: "(min-width: 768px)" },
 *   });
 *   const button = css({ px: 24, py: 12, bg: "primary", rounded: 8, hover: { bg: "#4f46e5" } });
 *   div(button, "Save"); // button is { className } — a regular nuclo attributes object
 */
import { atomBlock, addRawRule, conflictKeyOf, ensureSheet, expandAmpersands, getStyleEpoch, hash, mergeBlocks, registerQueries } from "./engine";
import { camelToKebab } from "../shared/strings";

// ---------------------------------------------------------------------------
// Types live in types/style.d.ts (shipped with the package) so the published
// global declarations can import them without reaching into unpublished src/.
// They are re-exported here so module-style consumers keep the same surface.
// ---------------------------------------------------------------------------
import type {
	ClassInput,
	CssInstance,
	FlatStyle,
	KeyframeFrames,
	Pseudo,
	Style,
	StyleResult,
	ThemeConfig,
	VariantDefinitions,
	VariantProps,
	VariantsConfig,
	VariantsFn,
} from "../../types/style";

export type {
	ClassInput,
	CssInstance,
	CSSProperties,
	FlatStyle,
	KeyframeFrames,
	KeyframeStop,
	Pseudo,
	Size,
	Style,
	StyleResult,
	ThemeConfig,
	VariantDefinitions,
	VariantProps,
	VariantsConfig,
	VariantsFn,
} from "../../types/style";


const PSEUDO = {
	hover: ":hover",
	focus: ":focus",
	focusVisible: ":focus-visible",
	focusWithin: ":focus-within",
	active: ":active",
	visited: ":visited",
	disabled: ":disabled",
	enabled: ":enabled",
	checked: ":checked",
	required: ":required",
	invalid: ":invalid",
	valid: ":valid",
	readOnly: ":read-only",
	first: ":first-child",
	last: ":last-child",
	only: ":only-child",
	odd: ":nth-child(odd)",
	even: ":nth-child(even)",
	empty: ":empty",
	placeholderShown: ":placeholder-shown",
	placeholder: "::placeholder",
	before: "::before",
	after: "::after",
	selection: "::selection",
	marker: "::marker",
	firstLine: "::first-line",
	firstLetter: "::first-letter",
} as const satisfies Record<Pseudo, string>;

// ---------------------------------------------------------------------------
// Runtime tables
// ---------------------------------------------------------------------------
const ALIAS: Record<string, readonly string[]> = {
	bg: ["background"],
	p: ["padding"],
	px: ["padding-left", "padding-right"],
	py: ["padding-top", "padding-bottom"],
	pt: ["padding-top"], pr: ["padding-right"], pb: ["padding-bottom"], pl: ["padding-left"],
	m: ["margin"],
	mx: ["margin-left", "margin-right"],
	my: ["margin-top", "margin-bottom"],
	mt: ["margin-top"], mr: ["margin-right"], mb: ["margin-bottom"], ml: ["margin-left"],
	w: ["width"], h: ["height"],
	minW: ["min-width"], maxW: ["max-width"], minH: ["min-height"], maxH: ["max-height"],
	size: ["width", "height"],
	text: ["font-size"],
	font: ["font-family"],
	weight: ["font-weight"],
	leading: ["line-height"],
	tracking: ["letter-spacing"],
	align: ["text-align"],
	items: ["align-items"],
	justify: ["justify-content"],
	z: ["z-index"],
	rounded: ["border-radius"],
	shadow: ["box-shadow"],
	select: ["user-select"],
};

const COMPOSITE: Record<string, Record<string, string>> = {
	row: { display: "flex", "flex-direction": "row" },
	col: { display: "flex", "flex-direction": "column" },
	center: { "align-items": "center", "justify-content": "center" },
	truncate: { overflow: "hidden", "text-overflow": "ellipsis", "white-space": "nowrap" },
};

/** CSS property → theme token table it resolves against. */
const TOKEN_PROP: Record<string, keyof ThemeConfig> = {
	background: "colors",
	"background-color": "colors",
	color: "colors",
	"border-color": "colors",
	"border-top-color": "colors",
	"border-right-color": "colors",
	"border-bottom-color": "colors",
	"border-left-color": "colors",
	"outline-color": "colors",
	"caret-color": "colors",
	"text-decoration-color": "colors",
	"font-family": "fonts",
	"box-shadow": "shadows",
	"border-radius": "radii",
};

/** Properties where bare numbers stay unitless instead of becoming px. */
const UNITLESS = new Set([
	"z-index", "opacity", "font-weight", "line-height", "flex", "flex-grow",
	"flex-shrink", "order", "aspect-ratio", "zoom", "scale", "column-count",
	"orphans", "widows", "tab-size", "animation-iteration-count", "grid-column", "grid-row",
]);

// Property names repeat across css() calls, so conversions are memoized, with
// a ceiling for arbitrary custom property names. Already-lowercase names skip
// the cache entirely.
const kebabCache = new Map<string, string>();
function kebab(prop: string) {
	if (!/[A-Z]/.test(prop)) return prop;
	let out = kebabCache.get(prop);
	if (out === undefined) {
		out = camelToKebab(prop);
		if (kebabCache.size >= 512) kebabCache.clear();
		kebabCache.set(prop, out);
	}
	return out;
}

function toQuery(screen: string) {
	return screen.charCodeAt(0) === 64 /* @ */ ? screen : "@media " + screen;
}

/**
 * True for an @media prelude that is a bare condition list ("(min-width: 40em)
 * and (hover)") rather than one led by a media type ("print", "only screen").
 * Only a bare list can sit on the right of an `and`: per the media-query
 * grammar a type (and the `only` keyword) must lead the whole query, so
 * "(min-width: 768px) and print" is not a valid query — every browser
 * normalizes it to `not all` and the block silently never matches.
 */
function isBareCondition(condition: string) {
	return condition.charCodeAt(0) === 40 /* ( */;
}

/** A leading `not` negates the whole query, so it can never be flattened with `and`. */
function leadsWithNot(condition: string) {
	if (!condition.startsWith("not")) return false;
	const after = condition.charCodeAt(3);
	return Number.isNaN(after) || after === 32 /* space */ || after === 40 /* ( */;
}

function combineQuery(outer: string | undefined, inner: string) {
	// Nested @media conditions combine with "and"; other combinations: inner wins.
	if (outer !== undefined && outer.startsWith("@media") && inner.startsWith("@media")) {
		const outerCondition = outer.slice(6).trim();
		const innerCondition = inner.slice(6).trim();
		// Put the media-type side first — the only arrangement the grammar allows.
		if (!leadsWithNot(outerCondition) && !leadsWithNot(innerCondition)) {
			if (isBareCondition(innerCondition)) return "@media " + outerCondition + " and " + innerCondition;
			if (isBareCondition(outerCondition)) return "@media " + innerCondition + " and " + outerCondition;
		}
		// Two media types, or a `not` on either side: no single flat prelude means
		// what was authored, and the engine emits one group per query rather than
		// nested groups. Drop the outer condition (as for any other nested at-rule)
		// instead of emitting a prelude that silently matches nothing.
		console.warn(
			`[nuclo] cannot combine nested media queries ${JSON.stringify(outer)} and ${JSON.stringify(inner)}; ` +
				"using the inner query alone. Author one query that states both conditions.",
		);
		return inner;
	}
	return inner;
}

/**
 * Deep-merge style objects, later sources winning per property — recurses
 * into nested pseudo/screen/&/@ blocks and `raw` so a style set two levels
 * deep still overrides precisely. Used by variants() to combine base with
 * selected variants/compounds *before* compiling: css() mints one class per
 * selector context, so merging after compilation (via cx()) would only be
 * able to replace a whole context's class, not override one property in it.
 */
function mergeStyle(target: Record<string, unknown>, source: Record<string, unknown>): Record<string, unknown> {
	for (const key in source) {
		const value = source[key];
		const existing = target[key];
		if (
			value !== null && typeof value === "object" && !Array.isArray(value) &&
			existing !== null && typeof existing === "object" && !Array.isArray(existing)
		) {
			target[key] = mergeStyle({ ...(existing as Record<string, unknown>) }, value as Record<string, unknown>);
		} else {
			target[key] = value;
		}
	}
	return target;
}

// A class rather than an object literal + Object.defineProperty: toString()
// lives on the prototype, which is non-enumerable by spec at no per-call
// cost — attribute application iterates Object.keys()/for-in and must only
// see className, same contract the old defineProperty call paid for on
// every mint. This runs on every cx() call (no cache) and every css() cache
// miss, so the allocation shape matters.
class StyleResultImpl {
	readonly className: string;
	constructor(className: string) {
		this.className = className;
	}
	toString() {
		return this.className;
	}
}

function makeResult(className: string): StyleResult {
	return new StyleResultImpl(className);
}

/** Generated classes are keyed by context id (number), external ones by their own name. */
type Picked = Map<number | string, string>;

function pickClass(picked: Picked, name: string) {
	const key = conflictKeyOf(name);
	if (key === undefined) {
		// External class the engine didn't mint — pass through, dedupe by name.
		picked.set(name, name);
		return;
	}
	const prev = picked.get(key);
	if (prev === undefined || prev === name) picked.set(key, name);
	// Same selector context seen twice: merge declaration-wise, later wins per
	// property. Minting is content-addressed, so a redundant merge (override
	// restates every property) collapses back to the override's own class.
	else picked.set(key, mergeBlocks(prev, name));
}

function collectClassString(className: string, picked: Picked) {
	let start = 0;
	for (let i = 0; i <= className.length; i++) {
		const code = i === className.length ? 32 : className.charCodeAt(i);
		const whitespace = code === 32 || code === 9 || code === 10 || code === 12 || code === 13;
		if (!whitespace) continue;
		if (i > start) pickClass(picked, className.slice(start, i));
		start = i + 1;
	}
}

function collectClasses(inputs: readonly ClassInput[], picked: Picked) {
	for (const input of inputs) {
		if (!input) continue;
		if (typeof input === "string") {
			collectClassString(input, picked);
		} else if (Array.isArray(input)) {
			collectClasses(input, picked);
		} else {
			collectClassString((input as StyleResult).className, picked);
		}
	}
}

function composeClassName(inputs: readonly ClassInput[]) {
	const picked: Picked = new Map();
	collectClasses(inputs, picked);
	let className = "";
	for (const name of picked.values()) className += (className ? " " : "") + name;
	return className;
}

// Memoizes cx() by the identity of its (at most two) truthy arguments — the
// shape of a per-render `cx(base, isActive && active)` conditional-class
// helper, called with the same object references every time; EMPTY stands in
// for a missing or falsy second argument. Mirrors css()'s own memo (below):
// nested WeakMaps so entries die with either argument, epoch-gated so a
// resetStyles() call can't hand back a className with no backing rule.
type CxMemoEntry = { epoch: number; first: string; second: string; result: StyleResult };
const cxPairMemo = new WeakMap<object, WeakMap<object, CxMemoEntry>>();
const EMPTY = makeResult("");

function isPlainCxObject(value: ClassInput): value is StyleResult {
	return !!value && typeof value === "object" && !Array.isArray(value);
}

/**
 * Compose class lists with exact conflict resolution: when two inputs style
 * the same (query, selector-suffix) context, their declaration blocks merge
 * with the later input winning per property — the merged block gets its own
 * content-addressed class, so `cx(base, active)` keeps every base property
 * the active style doesn't override. Works because the engine remembers what
 * every class it minted means. Unknown external classes pass through as-is.
 * Nested arrays are flattened, so `cx([a, cond && b], c)` composes the same
 * as `cx(a, cond && b, c)`.
 */
export function cx(...inputs: ClassInput[]): StyleResult {
	// Falsy inputs contribute nothing, so only the truthy ones pick the path.
	let a: ClassInput;
	let b: ClassInput;
	let count = 0;
	for (let i = 0; i < inputs.length; i++) {
		const input = inputs[i];
		if (!input) continue;
		if (count === 0) a = input;
		else b = input;
		count++;
	}
	if (count === 0) return makeResult("");
	if (count === 1 && !Array.isArray(a)) {
		const name = typeof a === "string" ? a : (a as StyleResult).className;
		// Multiple tokens may include conflicting generated classes even in one input.
		if (!/[\t\n\f\r ]/.test(name)) return makeResult(name);
	}

	if (count <= 2 && isPlainCxObject(a) && (count === 1 || isPlainCxObject(b))) {
		const second = count === 1 ? EMPTY : (b as StyleResult);
		const epoch = getStyleEpoch();
		const inner = cxPairMemo.get(a);
		const hit = inner?.get(second);
		if (hit !== undefined && hit.epoch === epoch && hit.first === a.className && hit.second === second.className) {
			ensureSheet();
			return hit.result;
		}

		const result = makeResult(composeClassName(inputs));
		const bucket = inner ?? new WeakMap<object, CxMemoEntry>();
		bucket.set(second, { epoch, first: a.className, second: second.className, result });
		if (!inner) cxPairMemo.set(a, bucket);
		return result;
	}

	return makeResult(composeClassName(inputs));
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------
export function createCss<const T extends ThemeConfig>(theme: T = {} as T): CssInstance<T> {
	const screens: Record<string, string> = theme.screens ?? {};
	registerQueries(Object.values(screens).map(toQuery));

	// Fast path for repeated css() calls on the same style object. Holds the
	// name it was compiled under so a re-compile under a different name can't
	// hand back the wrong classes. WeakMap: entries die with the style object.
	const memo = new WeakMap<object, { epoch: number; name: string | undefined; result: StyleResult }>();

	function toCssValue(prop: string, value: string | number) {
		if (typeof value === "number") {
			return value === 0 || UNITLESS.has(prop) ? String(value) : value + "px";
		}
		const group = TOKEN_PROP[prop];
		if (group !== undefined) {
			const hit = (theme[group] as Record<string, string> | undefined)?.[value];
			if (hit !== undefined) return hit;
		}
		return value;
	}

	/**
	 * Every (query, selector-suffix) context touched by one css() call collects
	 * its declarations here — a flat [prop, value, …] list — then compiles to a
	 * single class.
	 */
	type Bucket = { query: string | undefined; suffix: string; decls: string[] };

	// ponytail: linear scan — a style touches a handful of contexts; key the
	// buckets with a Map if one style ever spans hundreds.
	function bucketFor(buckets: Bucket[], query: string | undefined, suffix: string): Bucket {
		for (let i = 0; i < buckets.length; i++) {
			if (buckets[i].suffix === suffix && buckets[i].query === query) return buckets[i];
		}
		const bucket: Bucket = { query, suffix, decls: [] };
		buckets.push(bucket);
		return bucket;
	}

	function walk(style: Record<string, unknown>, query: string | undefined, suffix: string, buckets: Bucket[]) {
		// Every declaration of this block lands in the same bucket: resolve it on
		// the first one rather than rebuilding its context key per property.
		let decls: string[] | undefined;
		for (const key in style) {
			const value = style[key];
			if (value == null || value === false) continue;

			if (typeof value === "object") {
				if (key === "raw") {
					const raws = value as Record<string, string | number>;
					decls ??= bucketFor(buckets, query, suffix).decls;
					for (const prop in raws) decls.push(prop, toCssValue(prop, raws[prop]));
					continue;
				}
				const pseudo = (PSEUDO as Record<string, string | undefined>)[key];
				if (pseudo !== undefined) {
					walk(value as Record<string, unknown>, query, suffix + pseudo, buckets);
					continue;
				}
				const screen = screens[key];
				if (screen !== undefined) {
					walk(value as Record<string, unknown>, combineQuery(query, toQuery(screen)), suffix, buckets);
					continue;
				}
				const first = key.charCodeAt(0);
				if (first === 38 /* & */) {
					const nested = expandAmpersands(key, "&" + suffix);
					walk(value as Record<string, unknown>, query, nested.slice(1), buckets);
					continue;
				}
				if (first === 64 /* @ */) {
					walk(value as Record<string, unknown>, combineQuery(query, key), suffix, buckets);
					continue;
				}
				continue; // unknown nested key — unreachable through the typed API
			}

			if (value === true) {
				const composite = COMPOSITE[key];
				if (composite) {
					decls ??= bucketFor(buckets, query, suffix).decls;
					for (const prop in composite) decls.push(prop, composite[prop]);
				}
				continue;
			}

			decls ??= bucketFor(buckets, query, suffix).decls;
			const targets = ALIAS[key];
			if (targets !== undefined) {
				for (let i = 0; i < targets.length; i++) decls.push(targets[i], toCssValue(targets[i], value as string | number));
			} else {
				const prop = kebab(key);
				decls.push(prop, toCssValue(prop, value as string | number));
			}
		}
	}

	/**
	 * Compile a style object into classes — one per (query, selector-suffix)
	 * context it touches, not one per property. Idempotent and cached.
	 *
	 * An optional leading name gives the style a stable, readable identity:
	 *
	 *   css("app-root", { minHeight: "100vh", hover: { color: "red" } })
	 *   // → "app-root app-root-1a2b3c"
	 *
	 * The base context takes the name verbatim; the style's other contexts
	 * (pseudo-selectors, media queries) take it as a prefix on a
	 * content-addressed suffix so they stay greppable without ever colliding.
	 * Named styles are keyed by name as well as content, so they never share a
	 * class with an unrelated style — which also means they don't dedupe
	 * against identical anonymous blocks. Name the styles you want to find in
	 * devtools; leave the rest anonymous to keep the sheet small.
	 */
	function css(name: string, style: Style<T>): StyleResult;
	function css(style: Style<T>): StyleResult;
	function css(nameOrStyle: string | Style<T>, maybeStyle?: Style<T>): StyleResult {
		const named = typeof nameOrStyle === "string";
		const style = (named ? maybeStyle : nameOrStyle) as Style<T>;
		const name = named ? nameOrStyle : undefined;
		if (style == null) return makeResult("");

		// The memo is keyed by style-object identity; the same object compiled
		// under two different names must not reuse the first result.
		const epoch = getStyleEpoch();
		const hit = memo.get(style);
		if (hit !== undefined && hit.epoch === epoch && hit.name === name) {
			ensureSheet();
			return hit.result;
		}

		const buckets: Bucket[] = [];
		walk(style as Record<string, unknown>, undefined, "", buckets);
		let className = "";
		for (const bucket of buckets) {
			if (bucket.decls.length === 0) continue; // e.g. `raw: {}`
			const isBase = bucket.query === undefined && bucket.suffix === "";
			className += (className ? " " : "") + atomBlock(bucket.query, bucket.suffix, bucket.decls, name, isBase);
		}
		const result = makeResult(className);
		memo.set(style, { epoch, name, result });
		return result;
	}

	/** Top-level declarations only (nested blocks are ignored), serialized. */
	function flatDecls(style: Record<string, unknown>) {
		const buckets: Bucket[] = [];
		walk(style, undefined, "", buckets);
		const flat = bucketFor(buckets, undefined, "").decls;
		let decls = "";
		for (let i = 0; i < flat.length; i += 2) decls += (i ? ";" : "") + flat[i] + ":" + flat[i + 1];
		return decls;
	}

	/** Register a @keyframes block; returns its generated name for use in `animation`. */
	function keyframes(frames: KeyframeFrames<T>) {
		let body = "";
		for (const stop in frames) {
			body += stop + "{" + flatDecls(frames[stop] as Record<string, unknown>) + "}";
		}
		const name = "nk" + hash(body);
		addRawRule(name, "@keyframes " + name + "{" + body + "}");
		return name;
	}

	/** Global selector styles (body, resets). Flat properties only. */
	function globalStyle(selector: string, style: FlatStyle<T>) {
		const rule = selector + "{" + flatDecls(style as Record<string, unknown>) + "}";
		addRawRule("g|" + rule, rule);
	}

	/**
	 * Compile a typed variants recipe into a call-with-props function.
	 *
	 *   const button = variants({
	 *     base: { rounded: 8, weight: 600 },
	 *     variants: {
	 *       intent: { primary: { bg: "primary" }, danger: { bg: "danger" } },
	 *       size:   { sm: { px: 8, py: 4 }, lg: { px: 16, py: 10 } },
	 *       block:  { true: { display: "block", w: "100%" } },
	 *     },
	 *     defaultVariants: { intent: "primary", size: "sm" },
	 *     compoundVariants: [{ intent: "danger", size: "lg", css: { weight: 700 } }],
	 *   });
	 *   div(button({ intent: "danger", size: "lg" }), "Delete");
	 *
	 * A call resolves defaults + props into a selection, deep-merges base with
	 * every matching variant/compound's raw style object (later sources win
	 * per property — not per class, since css() now mints one class per
	 * selector context rather than one per property), compiles the merge with
	 * css(), and caches the result per selection — repeated calls are a Map
	 * lookup.
	 */
	function variants<const V extends VariantDefinitions<T>>(
		config: VariantsConfig<T, V>,
	): VariantsFn<V> {
		const normalize = (value: unknown): string =>
			value === true ? "true" : value === false ? "false" : String(value);

		const groups = (config.variants ?? {}) as Record<string, Record<string, Style<T>>>;
		const groupNames = Object.keys(groups);
		const defaults = (config.defaultVariants ?? {}) as Record<string, unknown>;
		const baseStyle = (config.base ?? null) as Record<string, unknown> | null;

		const compounds = (config.compoundVariants ?? []).map((entry) => {
			const { css: compoundStyle, ...match } = entry as VariantProps<V> & { css: Style<T> };
			const conditions: Record<string, string> = {};
			for (const group in match) conditions[group] = normalize((match as Record<string, unknown>)[group]);
			return { conditions, style: compoundStyle as Record<string, unknown> };
		});

		const cache = new Map<string, StyleResult>();
		let cacheEpoch = getStyleEpoch();

		return function recipe(props?: VariantProps<V>): StyleResult {
			const epoch = getStyleEpoch();
			if (cacheEpoch !== epoch) {
				cache.clear();
				cacheEpoch = epoch;
			}
			// Resolve the selection — defaults, overridden by explicit props — into
			// the cache key alone (stable group order, length-prefixed values); the
			// selection object is only built on a miss.
			let key = "";
			for (let i = 0; i < groupNames.length; i++) {
				const chosen = (props as Record<string, unknown> | undefined)?.[groupNames[i]] ?? defaults[groupNames[i]];
				if (chosen == null) {
					key += "-";
				} else {
					const value = normalize(chosen);
					key += value.length + ":" + value;
				}
			}
			const cached = cache.get(key);
			if (cached) {
				ensureSheet();
				return cached;
			}

			const selection: Record<string, string> = {};
			for (const group of groupNames) {
				const chosen = (props as Record<string, unknown> | undefined)?.[group] ?? defaults[group];
				if (chosen != null) selection[group] = normalize(chosen);
			}

			let merged: Record<string, unknown> = {};
			// A value its group does not declare (a typo, or free-form app data)
			// styles nothing; cached, every distinct one would stay for good.
			let declared = true;
			if (baseStyle) merged = mergeStyle(merged, baseStyle);
			for (const group of groupNames) {
				const value = selection[group];
				if (value !== undefined) {
					const style = groups[group][value];
					if (style) merged = mergeStyle(merged, style as Record<string, unknown>);
					if (!Object.hasOwn(groups[group], value)) declared = false;
				}
			}
			for (const compound of compounds) {
				let matches = true;
				for (const group in compound.conditions) {
					if (selection[group] !== compound.conditions[group]) {
						matches = false;
						break;
					}
				}
				if (matches) merged = mergeStyle(merged, compound.style);
			}

			const result = css(merged as Style<T>);
			if (declared) cache.set(key, result);
			return result;
		};
	}

	return { css, cx, variants, keyframes, globalStyle, theme };
}

// ---------------------------------------------------------------------------
// Default themeless instance — registered as globals by the runtime bootstrap.
// Apps with design tokens create their own instance via createCss(theme).
//
// Built lazily on first use rather than at module load: most apps that
// import nuclo never call css()/variants()/keyframes()/globalStyle(), and
// createCss() eagerly allocates a memo WeakMap and walks the (empty) theme's
// screens — work worth skipping entirely for those apps.
// ---------------------------------------------------------------------------
let defaultInstance: CssInstance<object> | undefined;
function getDefaultInstance(): CssInstance<object> {
	return (defaultInstance ??= createCss({}));
}

/** Themeless css() — full property/variant typing, no tokens or screens. */
export const css: {
	(name: string, style: Style<object>): StyleResult;
	(style: Style<object>): StyleResult;
} = (nameOrStyle: string | Style<object>, style?: Style<object>): StyleResult =>
	typeof nameOrStyle === "string"
		? getDefaultInstance().css(nameOrStyle, style as Style<object>)
		: getDefaultInstance().css(nameOrStyle);
/** Themeless variants() recipe helper. */
export const variants: <const V extends VariantDefinitions<object>>(
	config: VariantsConfig<object, V>,
) => VariantsFn<V> = (config) => getDefaultInstance().variants(config);
/** Themeless keyframes() helper. */
export const keyframes: (frames: KeyframeFrames<object>) => string = (frames) => getDefaultInstance().keyframes(frames);
/** Themeless globalStyle() helper. */
export const globalStyle: (selector: string, style: FlatStyle<object>) => void = (selector, style) =>
	getDefaultInstance().globalStyle(selector, style);
