/**
 * Shared generated-CSS engine state.
 *
 * One stylesheet, one rule registry, shared by every `createCss` instance so
 * identical declarations dedupe globally and cascade order stays deterministic:
 * base rules first (insertion order), then one grouping rule per at-rule query
 * in registration order (theme `screens` order).
 *
 * Browser: rules are injected through CSSOM with O(1) appends — no rescans.
 * SSR: rules accumulate in the registry; `getCssText()` serializes them.
 *
 * The state below lives on `globalThis`, keyed by a `Symbol.for(...)` (the
 * global symbol registry, shared by every realm-local copy of this module).
 * `nuclo` publishes `.`, `./ssr`, and `./polyfill` as independently built
 * bundle files (see tsdown.config.ts) — a consumer that resolves them
 * through normal package resolution (any bundler/runtime that doesn't
 * alias every subpath to this same source file) loads two or three
 * separate copies of this module, each with its own module-scope
 * variables. Without a realm-wide singleton, `css()` (from `nuclo`) would
 * mint rules into one copy's registry while `getCssText()` (from
 * `nuclo/ssr`) reads an entirely different, always-empty one — SSR output
 * would render the right classes with no matching CSS at all. Storing the registry on `globalThis` instead makes
 * every copy of this module share the same state regardless of how many
 * times it ends up bundled.
 *
 * The registry never shrinks on its own: atomCache/atomMeta/mergeCache/rawKeys/
 * baseRules/queryRules retain every rule for the life of the process —
 * content-addressed dedup needs a durable record of what each class means,
 * and the engine has no way to know whether a minted class still backs a
 * live DOM node (it's deliberately decoupled from element/list lifecycle),
 * so it can't safely evict. Only resetStyles() (a manual test helper)
 * clears it. This is fine for the intended use — a bounded design-token
 * vocabulary — but a caller piping truly per-instance dynamic values
 * through css({ raw: {...} }) (e.g. per-row data in a list) mints one
 * permanent class per unique value; prefer the `style` prop
 * (element/inline-style.ts) for values that vary per instance rather than
 * per design token. See test/style/registry-growth.test.ts.
 */

export interface BlockMeta {
	readonly className: string;
	readonly query: string | undefined;
	readonly suffix: string;
	/** Id of the (query, suffix) selector context — cx()'s conflict key. */
	readonly context: number;
	/**
	 * The block's atomCache key (the same string instance, so it costs nothing
	 * extra) and where its length-prefixed declarations start in it. Classes
	 * are rarely merged, so declarations are decoded from the key on demand
	 * instead of being retained as an array per class.
	 */
	readonly key: string;
	readonly declsAt: number;
	/** Author-supplied identity from `css(name, …)`; inherited by cx() merges. */
	readonly name: string | undefined;
}

type RuleEntry = string | BlockMeta;

interface EngineState {
	// Registry — the source of truth for all generated CSS.
	// atomCache: declaration-block key -> class name (dedup)
	// atomMeta: class name -> what the class means (its selector context and its
	// declarations). This is what lets cx() merge two same-context classes at the
	// declaration level instead of guessing: the engine can always recover the
	// exact content of any class it minted.
	// contextIds: context key -> small integer id, so cx() groups classes by
	// context without rebuilding a key string per class.
	// mergeCache: "first second" -> merged class, so a repeated cx() merge is one lookup.
	atomCache: Map<string, string>;
	atomMeta: Map<string, BlockMeta>;
	contextIds: Map<string, number>;
	mergeCache: Map<string, string>;
	rawKeys: Set<string>;
	// baseRules/queryRules: every rule in cascade order. A generated block is
	// stored as its BlockMeta — a reference, not a second copy of its text; the
	// rule text is rebuilt by ruleText() for CSSOM insertion and getCssText().
	// Raw rules (keyframes, global styles) are stored as text.
	baseRules: RuleEntry[];
	queryRules: Map<string, RuleEntry[]>;
	styleEpoch: number;

	// Memoized getCssText() output. SSR calls getCssText() once per request, but the
	// rule set is stable after warmup — so the serialized sheet is recomputed only
	// when a new rule is actually recorded. Invalidated in record() and resetStyles().
	cssTextCache: string | null;
	// Serialized text of each rule list (baseRules and every queryRules array)
	// and how many of its entries that text covers. Rule lists only grow, so a
	// getCssText() after new rules serializes just the new entries. Filled only
	// by getCssText(): a browser that never serializes the sheet retains none.
	listTexts: Map<RuleEntry[], { text: string; count: number }>;

	// Browser CSSOM state. Base rules occupy [0, baseRuleCount); grouping rules
	// (one per query, created in registration order) live after them. CSSRule
	// references stay live when indices shift, so insertion never rescans.
	sheet: CSSStyleSheet | null;
	sheetDocument: Document | null;
	baseRuleCount: number;
	groupRules: Map<string, CSSGroupingRule>;

	// Normalized rules already sitting in a freshly-adopted stylesheet that this
	// module didn't insert itself, e.g. server-rendered CSS being hydrated. Each
	// entry is the rule's scope ("" at top level, else its group's normalized
	// prelude), "\n", then its normalized cssText. Rebuilt on every fresh bind in
	// ensureSheet(); null when there is nothing external to guard against.
	externalRules: Set<string> | null;
	hasExternalGroups: boolean;
}

function createState(): EngineState {
	return {
		atomCache: new Map(),
		atomMeta: new Map(),
		contextIds: new Map(),
		mergeCache: new Map(),
		rawKeys: new Set(),
		baseRules: [],
		queryRules: new Map(),
		styleEpoch: 0,
		cssTextCache: null,
		listTexts: new Map(),
		sheet: null,
		sheetDocument: null,
		baseRuleCount: 0,
		groupRules: new Map(),
		externalRules: null,
		hasExternalGroups: false,
	};
}

// PURE: bundlers don't know Symbol.for() is side-effect free; without the mark
// this line keeps the module in apps that never style.
const ENGINE_STATE_KEY = /* @__PURE__ */ Symbol.for("nuclo.style.engine.v2");
const globalScope = globalThis as unknown as Record<symbol, EngineState>;
// Importing the runtime does not allocate the registry until styling is used.
let cachedState: EngineState | undefined;
function getState(): EngineState {
	return cachedState ??= globalScope[ENGINE_STATE_KEY] ?? (globalScope[ENGINE_STATE_KEY] = createState());
}

/** Pre-register at-rule queries so their cascade order follows theme order. */
export function registerQueries(queries: Iterable<string>) {
	for (const query of queries) {
		const state = getState();
		if (state.queryRules.has(query)) continue;
		state.queryRules.set(query, []);
		// A sheet already bound gets the group now, in theme order: created on
		// first use, it would follow whichever group happened to be used first.
		const s = state.sheet;
		if (s && typeof document !== "undefined" && state.sheetDocument === document && s.ownerNode?.isConnected) getOrCreateGroup(s, query);
	}
}

// A group prelude is stable while its children grow. Reading cssText on each
// insertion would serialize all previous children and make loading quadratic.
// Weak keys allow detached stylesheets to be collected after reset/rebinding.
const groupQueries = new WeakMap<CSSRule, string>();
function groupQueryOf(rule: CSSRule) {
	const cached = groupQueries.get(rule);
	if (cached !== undefined) return cached;
	const text = rule.cssText;
	const brace = text.indexOf("{");
	const query = (brace === -1 ? text : text.slice(0, brace)).trim();
	groupQueries.set(rule, query);
	return query;
}

/**
 * Claims an adopted (server-rendered) rule identical to one just inserted:
 * same scope and same normalized cssText. The selector is part of that text,
 * so a changed named or global rule that reuses a selector is never hidden.
 * Callers check `externalRules` before reading the inserted rule back: in
 * Blink that read creates a CSSOM wrapper the sheet keeps for good, which a
 * sheet with nothing adopted should never pay for.
 */
function claimAdopted(rule: CSSRule, scope: string) {
	const state = getState();
	const adopted = state.externalRules;
	if (!adopted?.delete(scope + "\n" + rule.cssText)) return false;
	if (!adopted.size) state.externalRules = null;
	return true;
}

function insertBase(s: CSSStyleSheet, rule: string) {
	const state = getState();
	try {
		s.insertRule(rule, state.baseRuleCount);
		if (state.externalRules && claimAdopted(s.cssRules[state.baseRuleCount], "")) s.deleteRule(state.baseRuleCount);
		else state.baseRuleCount++;
	} catch {
		// Invalid value/selector: drop the declaration, like browsers do for bad CSS.
	}
}

function insertGrouped(group: CSSGroupingRule, rule: string) {
	const state = getState();
	try {
		const index = group.cssRules.length;
		group.insertRule(rule, index);
		if (state.externalRules && claimAdopted(group.cssRules[index], groupQueryOf(group))) group.deleteRule(index);
	} catch {
		// Invalid value/selector: drop the declaration, like browsers do for bad CSS.
	}
}

function getOrCreateGroup(s: CSSStyleSheet, query: string): CSSGroupingRule | null {
	const state = getState();
	let group = state.groupRules.get(query);
	if (group) return group;
	try {
		const index = s.cssRules.length;
		s.insertRule(query + "{}", index);
		group = s.cssRules[index] as CSSGroupingRule;
		// CSSOM may normalize whitespace in the prelude: with adopted (SSR)
		// groups around, reuse the one with this normalized form instead.
		const normalized = groupQueryOf(group);
		const existing = state.hasExternalGroups ? state.groupRules.get(normalized) : undefined;
		if (existing) {
			s.deleteRule(index);
			group = existing;
		} else {
			state.groupRules.set(normalized, group);
		}
		state.groupRules.set(query, group);
		return group;
	} catch {
		return null; // unsupported at-rule in this environment
	}
}

/**
 * Returns the live stylesheet, (re)binding when the document changes — e.g.
 * fresh jsdom documents between tests. Rebinding replays the whole registry,
 * which replaces v1's per-call classExistsInDOM() DOM scans with a single
 * replay per document.
 */
export function ensureSheet(): CSSStyleSheet | null {
	const state = getState();
	if (typeof document === "undefined") return null;
	// Checked first: this is the whole cost of a cache hit in css()/cx()/variants().
	if (state.sheet && state.sheetDocument === document && state.sheet.ownerNode?.isConnected) {
		return state.sheet;
	}
	// The nuclo SSR polyfill provides a document without getElementById — in
	// that context rules accumulate in the registry for getCssText() only.
	if (typeof document.getElementById !== "function") return null;
	const existing = document.getElementById("nuclo-styles");
	let el: HTMLStyleElement;
	if (existing?.tagName === "STYLE") {
		el = existing as HTMLStyleElement;
	} else {
		el = document.createElement("style");
		el.id = "nuclo-styles";
		if (existing) existing.replaceWith(el);
		else document.head.appendChild(el);
	}
	state.sheet = el.sheet;
	state.sheetDocument = document;
	state.groupRules.clear();
	state.baseRuleCount = 0;
	state.externalRules = null;
	state.hasExternalGroups = false;
	if (!state.sheet) return null;
	const adopted = state.sheet.cssRules;
	if (adopted.length > 0) {
		// An already-populated sheet (SSR output, most commonly). Index its rules
		// so exact server/client matches are claimed instead of re-inserted, and
		// register every top-level conditional group (@media/@container/...) so
		// record() appends into it instead of creating a sibling duplicate. The
		// leading non-group rules (style rules, @keyframes, ... before the first
		// group) are the existing "base" region: insertBase() keeps inserting new
		// base rules right after them, still ahead of every group.
		const external = new Set<string>();
		let firstGroup = -1;
		for (let i = 0; i < adopted.length; i++) {
			const rule = adopted[i];
			if (rule instanceof CSSStyleRule || !("cssRules" in rule) || groupQueryOf(rule).startsWith("@keyframes")) {
				external.add("\n" + rule.cssText);
				continue;
			}
			if (firstGroup < 0) firstGroup = i;
			const prelude = groupQueryOf(rule);
			const group = rule as CSSGroupingRule;
			state.hasExternalGroups = true;
			state.groupRules.set(prelude, group);
			for (let j = 0; j < group.cssRules.length; j++) external.add(prelude + "\n" + group.cssRules[j].cssText);
		}
		state.baseRuleCount = firstGroup < 0 ? adopted.length : firstGroup;
		state.externalRules = external;
	}
	for (const rule of state.baseRules) insertBase(state.sheet, ruleText(rule));
	for (const [query, rules] of state.queryRules) {
		const group = getOrCreateGroup(state.sheet, query);
		if (group) for (const rule of rules) insertGrouped(group, ruleText(rule));
	}
	return state.sheet;
}

function record(rule: RuleEntry, query: string | undefined) {
	const state = getState();
	// Bind/replay *before* this rule joins the registry, so a fresh bind's
	// replay only ever covers previously-known rules — never this one twice.
	const s = ensureSheet();

	if (query === undefined) {
		state.baseRules.push(rule);
	} else {
		let bucket = state.queryRules.get(query);
		if (!bucket) {
			bucket = [];
			state.queryRules.set(query, bucket);
		}
		bucket.push(rule);
	}
	state.cssTextCache = null; // a new rule changes the serialized sheet

	if (s) {
		if (query === undefined) {
			insertBase(s, ruleText(rule));
		} else {
			const group = getOrCreateGroup(s, query);
			if (group) insertGrouped(group, ruleText(rule));
		}
	}
}

/**
 * Content-addressed ~42-bit hash (two interleaved FNV-1a style passes). Class
 * names must match between server and client for SSR hydration, so a counter
 * is not an option; 42 bits keeps collision odds low (~1e-5 at 10k
 * unique declaration blocks).
 */
export function hash(input: string) {
	let a = 0x811c9dc5;
	let b = 0x7ee3623b;
	for (let i = 0; i < input.length; i++) {
		const c = input.charCodeAt(i);
		a = Math.imul(a ^ c, 0x01000193);
		b = Math.imul(b ^ c, 0x85ebca6b);
	}
	return (a >>> 0).toString(36) + ((b >>> 9) % 1296).toString(36);
}

/** Length-prefixed (query, selector-suffix) key — unambiguous for any strings. */
export function contextKeyOf(query: string | undefined, suffix: string) {
	const queryPart = query === undefined ? "-" : "+" + query.length + ":" + query;
	return queryPart + suffix.length + ":" + suffix;
}

function appendKeyPart(key: string, value: string) {
	return key + value.length + ":" + value;
}

/** Inverse of appendKeyPart: push every length-prefixed part of `key` from `at` onto `out`. */
function decodeKeyParts(key: string, at: number, out: string[]) {
	while (at < key.length) {
		const colon = key.indexOf(":", at);
		const end = colon + 1 + Number(key.slice(at, colon));
		out.push(key.slice(colon + 1, end));
		at = end;
	}
}

export function expandAmpersands(input: string, replacement: string) {
	let expanded = "";
	let quote = 0;
	for (let i = 0; i < input.length; i++) {
		const code = input.charCodeAt(i);
		if (code === 92 /* \\ */ && i + 1 < input.length) {
			expanded += input[i] + input[++i];
			continue;
		}
		if (quote !== 0) {
			expanded += input[i];
			if (code === quote) quote = 0;
			continue;
		}
		if (code === 34 /* " */ || code === 39 /* ' */) {
			quote = code;
			expanded += input[i];
		} else {
			expanded += code === 38 /* & */ ? replacement : input[i];
		}
	}
	return expanded;
}

function selectorFor(className: string, suffix: string) {
	const selector = "." + className;
	return selector + expandAmpersands(suffix, selector);
}

/** CSS text of a recorded rule; a generated block's is rebuilt from its key. */
function ruleText(rule: RuleEntry) {
	if (typeof rule === "string") return rule;
	const decls: string[] = [];
	decodeKeyParts(rule.key, rule.declsAt, decls);
	let body = "";
	for (let i = 0; i < decls.length; i += 2) body += (i ? ";" : "") + decls[i] + ":" + decls[i + 1];
	return selectorFor(rule.className, rule.suffix) + "{" + body + "}";
}

/**
 * Mint (or reuse) the class for a declaration block in a selector context.
 * `decls` is a flat [prop, value, prop, value, …] list.
 *
 * Declarations keep their authored order — CSS resolves shorthand/longhand
 * and repeated-property conflicts by declaration order, so reordering (e.g.
 * alphabetical sorting) would silently change what `{ pt: 20, p: 16 }` means.
 * The cost is that the same declarations authored in a different order mint a
 * second, content-identical class — harmless, and rare in practice.
 *
 * `name` is the author's identity for the style (`css("app-root", …)`). It
 * becomes part of the cache key, so two different names never share a class
 * even with identical declarations. With `exactName`, this block *is* the
 * named one and takes the name verbatim; otherwise the name is only a
 * readable prefix on a content-addressed prefix (`app-root-1a2b3c`), which is
 * how a named style's non-base contexts and its cx() merges stay identifiable
 * in devtools without ever colliding with the base class. css() validates the
 * name before it gets here, so it is always usable as a class selector.
 */
export function atomBlock(
	query: string | undefined,
	suffix: string,
	decls: readonly string[],
	name?: string,
	exactName = false,
) {
	const state = getState();
	const contextKey = contextKeyOf(query, suffix);
	let declKey = name === undefined ? "a" + contextKey : "n" + appendKeyPart("", name) + contextKey;
	const declsAt = declKey.length;
	for (let i = 0; i < decls.length; i++) declKey = appendKeyPart(declKey, decls[i]);
	let className = state.atomCache.get(declKey);
	if (className !== undefined) {
		// Touch the sheet so a swapped document (tests) gets the replayed rules.
		ensureSheet();
		return className;
	}

	if (name === undefined) {
		className = "n" + hash(declKey);
	} else {
		className = exactName ? name : name + "-" + hash(declKey);
		if (state.atomMeta.has(className)) {
			console.warn(`[nuclo] css() name ${JSON.stringify(className)} is already used by a different style; rename one.`);
			// The class now means the newer block: merges cached against the older one are stale.
			state.mergeCache.clear();
		}
	}

	let context = state.contextIds.get(contextKey);
	if (context === undefined) state.contextIds.set(contextKey, (context = state.contextIds.size));
	const meta: BlockMeta = { className, query, suffix, context, key: declKey, declsAt, name };
	state.atomCache.set(declKey, className);
	state.atomMeta.set(className, meta);
	record(meta, query);
	return className;
}

/**
 * Merge two same-context generated classes into one: `second`'s declarations
 * override `first`'s per exact property (shorthand/longhand interplay is left
 * to CSS order), and the combined block mints its own content-addressed class
 * — so cx(base, override) keeps base's untouched properties instead of
 * dropping the whole base class. Deterministic: the same pair always yields
 * the same class name, on server and client alike. A named base passes its
 * name down as a prefix, so `cx(appRoot, active)` reads as `app-root-1a2b3c`.
 */
export function mergeBlocks(first: string, second: string) {
	const state = getState();
	// Class names never contain a space, so the pair key is unambiguous.
	const pair = first + " " + second;
	const cached = state.mergeCache.get(pair);
	if (cached !== undefined) {
		ensureSheet();
		return cached;
	}
	const a = state.atomMeta.get(first);
	const b = state.atomMeta.get(second);
	if (!a || !b) return second; // unknown input — nothing to merge with
	const concat: string[] = [];
	decodeKeyParts(a.key, a.declsAt, concat);
	decodeKeyParts(b.key, b.declsAt, concat);
	// Keep only the last occurrence of each exact property, at its position —
	// so a later `padding` still fully resets an earlier `padding-top`.
	const lastIndex = new Map<string, number>();
	for (let i = 0; i < concat.length; i += 2) lastIndex.set(concat[i], i);
	const merged: string[] = [];
	for (let i = 0; i < concat.length; i += 2) {
		if (lastIndex.get(concat[i]) === i) merged.push(concat[i], concat[i + 1]);
	}
	const className = atomBlock(a.query, a.suffix, merged, a.name ?? b.name);
	state.mergeCache.set(pair, className);
	return className;
}

/** Selector-context id of a generated class — lets cx() group classes by context; undefined for classes the engine didn't mint. */
export function conflictKeyOf(className: string) {
	return getState().atomMeta.get(className)?.context;
}

/** Current registry generation, used to invalidate per-instance WeakMap hits after resetStyles(). */
export function getStyleEpoch() {
	return (cachedState ?? globalScope[ENGINE_STATE_KEY])?.styleEpoch ?? 0;
}

/** Register a non-atomic rule (keyframes, global styles) once; its own text is the dedupe key. */
export function addRawRule(rule: string) {
	const state = getState();
	if (state.rawKeys.has(rule)) {
		ensureSheet();
		return;
	}
	state.rawKeys.add(rule);
	record(rule, undefined);
}

function listText(state: EngineState, rules: RuleEntry[]) {
	let part = state.listTexts.get(rules);
	if (!part) state.listTexts.set(rules, (part = { text: "", count: 0 }));
	if (part.count < rules.length) {
		// join() rather than +=: one flat string, not a rope pinning every piece.
		const texts = [part.text];
		for (; part.count < rules.length; part.count++) texts.push(ruleText(rules[part.count]));
		part.text = texts.join("");
	}
	return part.text;
}

/**
 * All generated CSS: base rules first, then at-rule groups in registration
 * order. Ready to inline in a <style> element: "</style" (say, in a raw value
 * built from user data) is written as "<\/style", which CSS reads the same but
 * which can't close the element early.
 */
export function getCssText() {
	const state = getState();
	if (state.cssTextCache !== null) return state.cssTextCache;
	let out = listText(state, state.baseRules);
	for (const [query, rules] of state.queryRules) {
		if (rules.length > 0) out += query + "{" + listText(state, rules) + "}";
	}
	return (state.cssTextCache = out.replace(/<\/(style)/gi, "<\\/$1"));
}

/** Clear all engine state (test helper). Removes the injected style element. */
export function resetStyles() {
	const state = getState();
	state.atomCache.clear();
	state.atomMeta.clear();
	state.contextIds.clear();
	state.mergeCache.clear();
	state.rawKeys.clear();
	state.baseRules.length = 0;
	state.queryRules.clear();
	state.groupRules.clear();
	state.cssTextCache = null;
	state.listTexts.clear();
	state.baseRuleCount = 0;
	state.sheet = null;
	state.sheetDocument = null;
	state.externalRules = null;
	state.hasExternalGroups = false;
	state.styleEpoch++;
	if (typeof document !== "undefined") {
		document.getElementById("nuclo-styles")?.remove();
	}
}
