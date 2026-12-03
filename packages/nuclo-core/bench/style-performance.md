# Styling performance investigation

Measured September 19, 2026 against the **staged checkout present at the start of this investigation**, including its existing `cx` pair memo, result prototype, and lazy default instance. These numbers do not compare against HEAD, which lacks those staged improvements.

## CSSOM loading and hydration

Run `bun bench/style-dom.bench.ts`. This uses the installed jsdom implementation, fresh registries, and structurally fresh style inputs. Hydration starts with a server-rendered style element. Results below are medians of three fresh-process runs in this workspace; they are not real-browser page-load measurements. Smaller cases benefit differently from JIT warmup.

| Responsive rules | Before cold | After cold | Before hydration | After hydration |
| --- | ---: | ---: | ---: | ---: |
| 500 | 45.3 ms | 10.7 ms | 55.5 ms | 4.7 ms |
| 1,000 | 127.3 ms | 6.8 ms | 229.1 ms | 5.2 ms |
| 2,000 | 585.4 ms | 10.9 ms | 904.3 ms | 13.4 ms |

The previous insertion path evaluated `groupQueryOf(group)` for every rule, even without external rules to deduplicate. Reading the group's `cssText` serializes all its children, causing quadratic work. Query preludes are now cached under weak CSSRule keys, and external-rule matching is skipped entirely when no external index exists. The weak keys do not retain detached stylesheets. Regression tests assert that growing groups are not serialized on subsequent inserts, including hydration with an unmatched external rule.

## Retained memory and initialization

Run `bun bench/style-memory.bench.ts`. After warming 2,000 property conversions, this synthetic stress test compiles another 50,000 distinct camel-cased custom property names, periodically resets the generated-rule registry, forces collection, and measures the heap delta:

| | Before | After |
| --- | ---: | ---: |
| Retained heap delta | 6,467 KiB | 20 KiB |

This isolates property-name conversion retention, not normal application memory. GC measurements vary by runtime and run. Already-normalized properties no longer enter the conversion cache; converted names have a 512-entry ceiling. The shared engine registry is now initialized on demand, avoiding its four maps, set, array, and state object on unused-style imports. A regression test verifies that importing styling and constructing an empty-theme instance leave the registry unallocated.

Generated rules still deliberately live until `resetStyles()`: evicting them could break mounted elements and class composition. Use inline styles for unbounded per-instance values. No automatic rule eviction or SSR request isolation was introduced.

## Hot paths and correctness tradeoffs

One run of `bun bench/style.bench.ts` (nanoseconds/op; microbenchmarks are noisy):

| Operation | Before | After |
| --- | ---: | ---: |
| Same-object css | 5 | 39 |
| Equal temporary css | 309 | 293 |
| Two-object cx | 13 | 46 |
| Single-input cx | 39 | 23 |
| Cached variants | 76 | 110 |
| Unique css block | 709 | 722 |

Known declaration blocks no longer build unused CSS bodies. Single-token composition avoids allocating a Set. Multi-token strings still go through conflict resolution, including when supplied as one input.

Cache hits now restore removed stylesheets; pair-cache hits validate current input class names; recipe caches clear on engine reset. These correctness checks explain the extra tens of nanoseconds in cached operations. Public style inputs retain the existing identity-cache contract; mutating an already compiled style object is not made reactive.

## Download size

Matching minified ESM builds without source maps: 45,917 → 46,225 raw bytes; 15,344 → 15,579 gzip bytes (Node zlib defaults). The additional guards and lazy engine access cost **235 gzip bytes**. This change improves initialization and CSSOM loading, not download size. The existing bundle comparison reports 13,222 raw / 4,679 gzip bytes attributable to styling versus its synthetic no-style entry; that entry is not a supported package API.

## Validation

The styling suite covers CSS ordering, named classes, SSR hydration, cross-entry state, recipe reset, mutable class inputs, and stylesheet recovery. Full tests, typechecking, coverage, and production build are run using the package's configured Node toolchain. Running Vitest through Bun instead caused four unrelated DOM collectability assertions to fail; the Node run passed. ESLint currently ignores these TypeScript paths, so its successful exit is not a lint validation claim.

## December 3, 2026 follow-up: registry memory and composition paths

Measured against commit `fd8201c` (before) and the staged change on top of it (after), with Bun and no DOM. Microbenchmarks are noisy; memory is a forced-GC heap delta and will differ in a browser, where CSSOM holds its own copy of every rule.

### Retained memory

`bun bench/style.bench.ts` ends by compiling 20,000 unique styles of the shape `{ p, color, row, items, rounded, hover: { color, opacity }, md: { p } }`, three classes each, and reporting the heap delta after a forced collection:

| | Before | After |
| --- | ---: | ---: |
| Retained heap per style (3 classes) | 2,331 B | 889 B |
| Same, after one `getCssText()` call (ad hoc variant of the same loop) | 2,483 B | 1,034 B |

Each generated class previously kept its declarations as an array of `[prop, value]` tuples and a second copy of its rule text in `baseRules`/`queryRules` (an unflattened rope under JavaScriptCore, which is where most of the bytes were). Neither is retained now: the rule lists hold a reference to the class's `BlockMeta`, and declarations and rule text are decoded from the class's existing `atomCache` key when a `cx()` merge, a stylesheet replay, or `getCssText()` needs them. `getCssText()` still memoizes its output, and additionally keeps the serialized text of each rule list so that a call after new rules serializes only the new entries. That text is only built by `getCssText()`, so a browser that never serializes the sheet retains none of it; the second row above is the server-rendering case.

Rebuilding rule text from keys made a full `getCssText()` rebuild slower than joining stored strings, which is why the per-list text is kept. Time for `getCssText()` after one new rule, measured ad hoc with N existing styles of three rules each:

| Existing styles | Before | Full rebuild from keys | Incremental (shipped) |
| ---: | ---: | ---: | ---: |
| 500 | 0.031 ms | 0.149 ms | 0.004 ms |
| 2,000 | 0.204 ms | 0.642 ms | 0.019 ms |
| 10,000 | 1.358 ms | 2.774 ms | 0.051 ms |

`bun bench/style-memory.bench.ts` (conversion-cache retention) is unchanged within noise: 13 KiB before, 8 KiB after.

### Hot paths

`bun bench/style.bench.ts`, first of two runs on each side (nanoseconds/op). The realistic-shape, alternating, three-block, and external-class cases were added to the benchmark with this change; "before" runs the extended benchmark against the old `src/style`.

| Operation | Before | After |
| --- | ---: | ---: |
| Same-object css | 39 | 51 |
| Equal temporary css | 275 | 211 |
| Equal temporary css, realistic shape | 928 | 642 |
| Two-object cx | 46 | 44 |
| Single-input cx | 17 | 19 |
| `cx(base, cond && active)` alternating | 95 | 54 |
| Three-block cx | 769 | 260 |
| External class + two blocks cx | 463 | 200 |
| Cached variants | 103 | 68 |
| Unique css block | 577 | 486 |
| Unique css, realistic shape, cold | 2,379 | 1,631 |

Same-object css is the first case measured and swings between runs (37 on the second "after" run); that path is unchanged apart from the `ensureSheet()` reordering.

`mergeBlocks()` results are cached per class pair, and `cx()` groups classes by a numeric context id instead of rebuilding a context key string per class. The `cx()` identity memo now also covers a falsy or missing second argument. `css()` collects declarations into one flat array per selector context and resolves that context once per block rather than once per property. A cached `variants()` call builds only its lookup key. `ensureSheet()` checks the already-bound sheet before probing `document.getElementById`.

`bun bench/style-dom.bench.ts` (jsdom) is roughly flat: 2,000 responsive rules went from 6.5 ms cold / 11.2 ms hydrate to 6.4 ms / 10.6 ms.

### Download size and internals

Minified ESM `dist/nuclo.mjs`: 56,153 → 57,071 raw bytes; 18,909 → 19,228 gzip bytes (**+319 gzip bytes**).

`atomBlock()` now takes a flat `[prop, value, …]` list, and the shared engine state key moved from `nuclo.style.engine.v1` to `v2` because the state shape changed. Generated class names are unchanged.

### Validation

Typecheck, the full Vitest suite (3,009 tests), coverage, and the production build pass on the Node toolchain. Six regression tests were added to `test/style/cache-regressions.test.ts`: the falsy-argument `cx()` memo across `resetStyles()`, a cached three-way merge across `resetStyles()`, `getCssText()` output matching inserted rules for values containing colons and digits, no class minted for a block with no declarations (`raw: {}`), no stale cached merge after a named class is redefined, and incremental `getCssText()` keeping cascade order.
