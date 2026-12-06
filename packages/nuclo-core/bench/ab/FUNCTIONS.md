# nuclo-core: análise função a função

Inventário gerado na auditoria da branch `perf/core-max`: 550 funções e métodos em 44 arquivos de `src/`, cada um lido por até 9 lentes (element, render-hydrate, template, listrt, update, when-region, style, memory, bundle).
Veredito por lente: **ótima** (nada a mudar), **melhorável** (há proposta), **redundante** (duplica outro código ou pode sumir), **morta** (só testes a usam).
A coluna *Status* lista as propostas citadas nas notas: ✔ aplicada nesta branch, ✘ não aplicada (motivo). As notas estão em inglês, como os auditores as escreveram, e citam números de linha do `main` (0.3.51).
O resumo, as medições e os motivos estão em [REPORT.md](REPORT.md).

| Pior veredito | Funções |
|---|---|
| ótima | 346 |
| melhorável | 159 |
| redundante | 42 |
| morta | 3 |

## `src/element/factory.ts`

Ótimas em todas as lentes: `createHtmlTagBuilder`, `createSvgTagBuilder`, `createElementFactory, factory (inner closure)`, `createHtmlTagBuilder, createSvgTagBuilder`, `createElementFactory`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `applyModifiers` | element: melhorável, render-hydrate: melhorável, memory: melhorável | [element] Hoisted hydration flags and the static-text fast path are good. Child factories still go through applyNodeModifier and a parentNode C++ getter (factory-child-fastpath). Static text could use insertAdjacentText (static-text-adjacent). [render-hydrate] The text fast path and hoisted flags are good. In force passes, `force && peekChild(parentNode) === produced` does a cursor lookup for every claimed child (875 WeakMap.get per Big pass) that can never match a just-claimed element. With RH-1 that lookup is a cheap frame read, so keep the check: a typeof-based skip is not identical for custom NodeModFns that return nodes already in place. [memory] String(mod) on number children grows the smi-to-string cache to 64 KB; pass mod to createTextNode (M2) | factory-child-fastpath ✘ (ver A/B no relatório); static-text-adjacent ✘ (verificação incerta); RH-1 ✔; M2 ✔ |
| `resetReusedElement` | element: melhorável, render-hydrate: melhorável, memory: melhorável | [element] Per claim: WeakMap.delete + WeakSet.delete (resetClassNameTracking), a STALE symbol store on the wrapper, 2 symbol loads, and removeAttribute('style') on force. classname-record-statics and class-stale-stack reduce it to symbol loads. [render-hydrate] Every claim does 2 collection deletes, a stale mark and removeAllListeners. Force passes add resetReactiveElement and removeAttribute('style'). Elements without attributes still pay no-op removeAttribute calls here and in settleClass: 1250 per Big pass. Fixed by the RH-5 hasAttributes guard and the RH-9 class-tracking trim. [memory] markClassStale leaves a STALE expando on every claimed element, ~50 B each (M12) | classname-record-statics: parte ✔ (o WeakSet saiu, então o claim não faz mais o WeakSet.delete; o resto ✘, verificação incerta); class-stale-stack ✘ (verificação incerta); RH-5 ✔; RH-9 ✔; M12 ✔ |
| `createElementFactory (+ inner factory closure)` | element: melhorável | [element] Per factory: closure + FunctionContext[5] (28 B) + PropertyArray[3] for 2 symbol stores. SVG uses a separate marker symbol (svg-factory-meta-unify). The context is avoidable (factory-context-free, low gain). The two `tagName === 'select'` compares are pointer compares; fine. | svg-factory-meta-unify ✔; factory-context-free ✘ (verificação incerta) |
| `createElementFactory (returned factory closure)` | render-hydrate: melhorável | [render-hydrate] Claim branch: claimElement, resetReusedElement, try/finally, settleClass and cleanup. With RH-1 the hydrating branch also pushes and pops a frame, for fresh elements too. Creation costs a closure plus two symbol stores that allocate an out-of-object PropertyArray on the function (setFactoryMeta). That runs per row in list renders; it is outside this area but worth a look. | RH-1 ✔ |

## `src/element/factory-meta.ts`

Ótimas em todas as lentes: `setFactoryMeta`, `getFactoryMods`, `getFactoryTag`, `markEventModifier`, `isEventModifier`, `markSvgFactory, isSvgFactory, setFactoryMeta, getFactoryMods, getFactoryTag, markEventModifier, isEventModifier`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `markSvgFactory` | element: redundante | [element] Replaceable by giving SVG factories FACTORY_TAG without FACTORY_MODS (svg-factory-meta-unify). | svg-factory-meta-unify ✔ |
| `isSvgFactory` | element: redundante | [element] Its only callers (modifiers.ts:143, when/builder.ts:26) can use the FACTORY_TAG check once SVG factories carry it. |  |

## `src/element/modifiers.ts`

Ótimas em todas as lentes: `isTextMarker`, `classNameFn (inner closure in applyNodeModifier)`, `emptyText`, `nextChildIsTextComment, claimTextAfterMarker`, `wrapTextNode, emptyText`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `isClassNameOnlyObject` | element: melhorável, render-hydrate: melhorável, bundle: melhorável, memory: melhorável | [element] `'className' in v` is redundant with the typeof load. Object.keys allocates per call on template class-object leaf updates and css() class updates (classname-object-check). [render-hydrate] Object.keys allocates an array on every call. That is per row per update for class-object leaves in list/template.ts (RH-13). [bundle] Object.keys(v).length === 1 allocates an array on every update of a reactive class built from css() or cx(). Check the StyleResultImpl brand first, or count keys with for-in and stop at 2 (B13). [memory] Object.keys() array per call on css()/cx() flushes; count keys with for-in | classname-object-check ✔; RH-13 ✔; B13 ✔ |
| `nextChildIsTextComment` | render-hydrate: melhorável | [render-hydrate] skipWhitespaceText + peekChild = 2 cursor lookups for every marker text in plain hydrate(), and for every non-bare text in force passes. Both become frame reads with RH-1. | RH-1 ✔ |
| `claimTextAfterMarker` | render-hydrate: melhorável | [render-hydrate] peek + claimChild (peek + set) + compare/patch duplicates claimBareText's claim-and-patch logic. After RH-6 both can share one claimText(parent, expected) path, which also saves bytes. | RH-6 ✔ |
| `applyNodeModifier` | element: melhorável, render-hydrate: melhorável, memory: melhorável | [element] Factory results still run the generic NodeModFn tail (nodemod-factory-shortcircuit). css() classes build a `{className}` literal + for-in (css-class-no-literal). The isSvgFactory test becomes redundant after svg-unify. [render-hydrate] Factory children are still probed with isPrimitive and instanceof Node (RH-7). settleClass runs before nuclo's own block modifiers (RH-3). Force text claims read textContent twice (RH-6). [memory] Inline hydration block is compiled in CSR apps (6.5 KB retained); String() fills the smi cache; closure per css() class (M2, M6, M19) | nodemod-factory-shortcircuit ✔; css-class-no-literal ✔; RH-7 ✔; RH-3 ✔; RH-6 ✔; M2 ✔; M6 ✔; M19 ✘ (refutado) |
| `wrapTextNode` | render-hydrate: melhorável | [render-hydrate] Force passes count as hydrating, so fresh texts get an SSR marker and a DocumentFragment that then stay in the client tree (RH-12). | RH-12 ✘ (refutado) |
| `applyNodeModifier > classNameFn (css()/cx() reactive className closure)` | render-hydrate: melhorável | [render-hydrate] On every update it re-evaluates the modifier and re-runs isClassNameOnlyObject, which allocates via Object.keys (RH-13). Otherwise minimal. | RH-13 ✔ |
| `classNameFn (closure in applyNodeModifier)` | bundle: redundante | [bundle] Identical to list/template.ts classNameOf. Export one helper (B13). | B13 ✔ |

## `src/element/tags.ts`

Ótimas em todas as lentes: `registerHtmlTag, registerSvgTag`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `defineLazyGlobal (+ get/set accessor closures)` | element: redundante | [element] Costs 2 closures + a 4-slot context + a descriptor + defineProperty per tag, then defineProperty again on first use. Measured: more idle heap than eager builders (tags-eager). | tags-eager ✔ |
| `registerHtmlTag` | element: melhorável, memory: melhorável | [element] The `in` guard sees window named access and drops builders whose name matches an element id (verified in jsdom; tags-own-guard). Fold into the eager loop. [memory] Use target[tag] = createHtmlTagBuilder(tag) (M5) | tags-own-guard ✔; M5 ✔ |
| `registerSvgTag` | element: melhorável, memory: melhorável | [element] Same `in` issue (`!(exportName in target)`); use Object.hasOwn. [memory] Use target[name] = createSvgTagBuilder(tag) (M5) | M5 ✔ |
| `registerGlobalTagBuilders` | element: melhorável | [element] Eager assignment with own-property guards: -325 B min / -110 B gzip with the guard fix, -10 to -14 KB idle heap. Rolldown already compacts the tag lists to split('.') (~1.5 KB), and the public tags can't be dropped. |  |
| `defineLazyGlobal, defineLazyGlobal.get, defineLazyGlobal.set` | bundle: melhorável | [bundle] Each lazy tag costs an AccessorPair, 2 closures and a context, which is more than the one-closure builder it defers. Measured in V8: 328 B vs 219 B per tag, and +279 B of code. Register eagerly instead (B6). | B6 ✔ |
| `defineLazyGlobal` | memory: redundante | [memory] Accessor pair + context per tag outweighs the builder it defers; eager saves 10-13 KB heap (M5) | M5 ✔ |

## `src/element/attributes.ts`

Ótimas em todas as lentes: `retrySelectValue`, `forgetSelectValue`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `setSelectValue` | bundle: melhorável | [bundle] Same 'try the value, else restore selectedIndex' logic as list/runtime.ts sync(). Share one trySelectValue helper (B13). | B13 ✔ |
| `setAttributeValue` | element: melhorável, bundle: melhorável, memory: melhorável | [element] The `merge` param is dead once static className is handled upstream. `el instanceof Element &&` before namespaceURI is redundant (attr-params). Dashed keys pay namespaceURI + a full prototype `in` miss (attr-dash). The try/catch fallback for read-only props (input.list/form) is correct; keep. [bundle] Its three instanceof Element checks can never fail. Drop them (B12): -66 B and one or two prototype walks less per static attribute. [memory] classWritten() symbol load per class write (M12) | attr-params ✔; attr-dash ✘ (refutado); B12 ✔; M12 ✔ |
| `applyReactiveClassName` | element: melhorável | [element] A thin wrapper doing a WeakMap lookup per change. Belongs in class-name.ts as the record applier reading statics from `this.written` (classname-record-statics). | classname-record-statics ✘ (verificação incerta) |
| `applySingleAttribute` | element: melhorável | [element] The branch order is good (onClick before generic on*). The `shouldMergeClassName` flag is always `key === 'className'`, and static className can merge directly (attr-params). | attr-params ✔ |
| `applyAttributes` | element: melhorável | [element] The for-in uses the enum cache with no allocation. `mergeClassName` is never false at any call site, so it is a dead parameter. | B12 ✔ |

## `src/element/class-name.ts`

Ótimas em todas as lentes: `readClass`, `addClassTokens`, `appendReactiveClasses`, `useBaseClassName`, `hasClassTokens`, `mergedClassName`, `mergeStaticClassName`, `markClassStale, classWritten, settleClass`, `getClass, setClass`, `addClassTokens, joinClasses`, `initReactiveClassName, resetClassNameTracking, hasReactiveClassName, addStaticClasses`, `useBaseClassName, hasClassTokens, mergedClassName`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `markClassStale` | element: melhorável, memory: melhorável | [element] Adds a permanent symbol slot (map transition + PropertyArray) to every claimed wrapper (class-stale-stack). [memory] Expando never deleted; use a module Set cleared at endHydration (M12) | class-stale-stack ✘ (verificação incerta); M12 ✔ |
| `classWritten` | element: melhorável, memory: melhorável | [element] A symbol load/store per call; with class-stale-stack it becomes an array op that only runs while something is stale. [memory] STALE symbol load on every class write (M12) | class-stale-stack ✘ (verificação incerta); M12 ✔ |
| `settleClass` | element: melhorável, memory: melhorável | [element] Same as classWritten. [memory] Sets STALE=undefined; the property stays forever (M12) | M12 ✔ |
| `getClass` | element: melhorável, memory: melhorável | [element] A megamorphic STALE symbol-miss load on every class read, even on fresh builds (class-stale-stack). [memory] Reads the STALE expando on every merge (M12) | class-stale-stack ✘ (verificação incerta); M12 ✔ |
| `setClass` | element: melhorável, memory: melhorável | [element] Same STALE load; skipping an equal class on claimed elements is good. [memory] Reads the STALE expando on every write (M12) | M12 ✔ |
| `joinClasses` | element: melhorável | [element] Manual Set join. Becomes Array.join(' ') once tokens are arrays (classname-record-statics), which is smaller. | classname-record-statics ✘ (verificação incerta) |
| `initReactiveClassName` | element: melhorável, memory: melhorável | [element] WeakSet.add creates an identity hash + ephemeron entry per reactive-class element, plus Set + WeakMap when statics exist (classname-record-statics). [memory] Per-element Set<string> (~80 B + 16 B/token); store the static string and use the useBaseClassName memo | classname-record-statics: parte ✔ (o WeakSet.add saiu: a tabela de um WeakSet não encolhe e crescia ~5 KB por ciclo no app stress; o Set de estáticos ficou, ✘ verificação incerta) |
| `resetClassNameTracking` | element: melhorável | [element] 2 weak-collection deletes per claim; becomes clearing record.written. |  |
| `hasReactiveClassName` | element: melhorável | [element] A WeakSet probe per static className write; the registry entry already knows (classname-record-statics). | ✔ lê o registro (`el[ENTRY]` tem um resolver `className`); num build de servidor, onde não há registro, uma marca de símbolo no elemento |
| `addStaticClasses` | element: melhorável, memory: melhorável | [element] Lazily allocates a Set + WeakMap entry; can live on the className record. [memory] Same per-element Set; storing the string in the WeakMap costs no extra bytes |  |
| `mergeReactiveClassName` | element: melhorável, bundle: melhorável, memory: melhorável | [element] A WeakMap.get per change; the getClass-equality skip is good. Merges into the record applier. [bundle] When static classes exist, it re-runs joinClasses(staticClasses) on every reactive update. Cache the joined string next to the Set, as useBaseClassName does for list rows. This is app-hot only for non-template elements that mix static and reactive classes. [memory] joinClasses() rebuilds the static string on every update; reuse the mergedClassName memo |  |

## `src/element/inline-style.ts`

Ótimas em todas as lentes: `sameStyles`, `applyStyleAttribute`, `assignInlineStyles, sameStyles, applyReactiveStyle, applyStyleAttribute`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `assignInlineStyles` | element: melhorável | [element] Fine for objects. Nits: it reads element.style (which may materialize the declaration) before testing `styles`, and an untyped string style iterates characters and logs one error per char (pre-existing; types forbid it). |  |
| `applyReactiveStyle` | element: melhorável | [element] On change it allocates [] (push grows it to 17+ slots) and then slice(). When the key sequence is unchanged it could overwrite this.written in place while still writing all properties in order (-2 allocations per change). |  |

## `src/element/event-attributes.ts`

Ótimas em todas as lentes: `addRecord`, `trackListener`, `matches`, `findRecord`, `isListenerRecord`, `release`, `removeAllListeners`, `addRecord, trackListener, matches, findRecord, isListenerRecord, release`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `eventAttributeToProperty` | element: melhorável | [element] A Set for 2 names (evname-set). toLowerCase allocates and forces re-internalization on every non-click on* attribute (evattr-name-cache). | evname-set ✔; evattr-name-cache ✘ (refutado) |
| `setEventAttribute` | memory: melhorável | [memory] Normal builds pay a record per handler plus the EVENTS expando; template rows should delegate (M1) | M1 ✔ |

## `src/element/events.ts`

Ótimas em todas as lentes: `noopEventModifier`, `createLifecycleModifier (+ inner closure)`, `TrackedListener.constructor`, `TrackedListener.handleEvent`, `noopEventModifier, createLifecycleModifier`, `on`, `createLifecycleModifier`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `on (+ inner modifier closure)` | element: melhorável | [element] Per call: record + closure + 3-slot context + PropertyArray for the marker. The context could go via self-reference (options on the record), ~28 B. The `typeof addEventListener` guard is pinned by on-edge-cases.test.ts:35. |  |

## `src/shared/type-guards.ts`

Ótimas em todas as lentes: `isPrimitive`, `isNode`, `isObject`, `isFunction`, `isZeroArityFunction`, `isPrimitive, isNode, isObject, isFunction, isZeroArityFunction`.

## `src/shared/strings.ts`

Ótimas em todas as lentes: `camelToKebab`, `escapeHtml`, `propertyToAttribute`, `camelToKebab, escapeHtml, propertyToAttribute`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `escapeText` | element: melhorável, bundle: melhorável | [element] Duplicates escapeHtml's scan loop minus 2 cases; could share one loop with an attr flag (about -100 B in nuclo.ssr; the main bundle tree-shakes it). [bundle] Copy of escapeHtml without the quote cases. Share one loop parameterized by regex (SSR bundle, about 150 B). |  |

## `src/bootstrap.ts`

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `initializeRuntime` | element: melhorável, bundle: melhorável, memory: melhorável | [element] An exported wrapper with no other caller; Object.assign at top level saves 40 B (bootstrap-inline). Registering style globals pins 14.6 KB into every bundle (style-core-entry). [bundle] Registers every tag, API and style global from one module graph, so no app can drop style, region or when (40% of the bundle). Split it into core and style entries (B1). The assignments themselves are minimal. [memory] Registers style and region globals in every app: +21.6 KB min, +30-49 KB JS heap in JFB (M4) | bootstrap-inline ✔; style-core-entry ✘ (a flag __NUCLO_STYLE__ (F1) dá o mesmo ganho com uma entrada só); B1 ✘ (a flag __NUCLO_STYLE__ (F1) dá o mesmo ganho com uma entrada só); M4 ✘ (a flag __NUCLO_STYLE__ (F1) dá o mesmo ganho com uma entrada só) |

## `src/index.ts`

Ótimas em todas as lentes: `(module exports)`.

## `src/list/template.ts`

Ótimas em todas as lentes: `slot`, `isStaticKind`, `openLeaves`, `attributeOf`, `specsSet`, `setsAttribute`, `replacesChildren`, `isWritable`, `shapesInputValue`, `keepsSkeletonValue`, `staticClassSlot`, `isWhenStart`, `baseClassOf`, `putMergedClass`, `isStaticKind, slot, leafCursor, restoreLeafCursor, openLeaves, putLeaf`, `attributeOf, specsSet, setsAttribute, replacesChildren, isWritable, shapesInputValue`, `settleInput, keepsSkeletonValue`, `handlerSpecs, holdHandlers`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `leafCursor` | template: redundante | [template] Exists only to save the module-global leafPos around rows; fixed per-leaf offsets (P2) remove it. | P2 ✔ |
| `restoreLeafCursor` | template: redundante | [template] Partner of leafCursor; with fixed offsets the per-row try/finally in renderItem goes away. |  |
| `putLeaf` | template: melhorável | [template] Writes at a global cursor and bumps it; pass the template-static offset instead (P2). With fixed offsets the kind slot is static too, though stride 3 is low value. | P2 ✔ |
| `settleInput` | template: melhorável | [template] splice/push moves the input value spec out of key order, which blocks a positional for-in. Mark its kind instead and write it after the loop (P3). | P3 ✘ (A/B sem ganho significativo (−3,5%, p=0,12)) |
| `analyzeFactory` | template: melhorável, bundle: melhorável, memory: melhorável | [template] The `events` field it returns (L574) is never read, and `pristine` goes away with P1. Its summary loop is the natural place for fixed leaf offsets (P2) and node positions/fixed flags (P6). A throwing probe (L412-416) bails, although the normal build treats that as empty reactive text. [bundle] Eight copies of the same AttrSpec literal. Use an attrSpec() helper (B7, -275 B). The pristine bookkeeping goes away with B3. [memory] Recurses ~8x per list, so V8 keeps 15.2 KB of code; move rare attr kinds out (M6) | P1 ✔; P2 ✔; B7 ✔; B3 ✘ (como escrito regredia; P1 resolve o mesmo); M6 ✔ |
| `buildStaticRow` | memory: melhorável | [memory] Should build every first row (M7); String(mods[i]) fills the smi cache (M2) | P1 ✔; B3 ✘ (como escrito regredia; P1 resolve o mesmo); M7 ✔; M2 ✔ |
| `whenEnd` | bundle: melhorável | [bundle] Duplicates the scan in hydration.claimMarkerPair. If shared, keep .data on this path. |  |
| `cleanupTemplateRow` | template: melhorável, memory: melhorável | [template] The held fast path still costs one Blink on* setter per handler per row on clear/remove (2 per JFB row); P7 replaces that with one expando store. Any on() listener forces the slower path, which walks the row with firstChild/nextSibling. [memory] Nulls held IDL handlers per row (M1); 6 KB retained code | M1 ✔ |
| `prepareSkeleton` | template: melhorável | [template] After P1 the classBase reset and class/style scrubbing are dead, because a static row never carries them. `child && child.nextSibling` and `if (!child) return true` are purely defensive. It could also collect handler specs, which would remove handlerSpecs. | P1 ✔ |
| `handlerSpecs` | template: melhorável | [template] A second walk only to collect specs prepareSkeleton already classified. Delegation (P7) would also need a per-element onClick+onclick dedupe here. | M1 ✔ |
| `holdHandlers` | template: melhorável, memory: melhorável | [template] Small; can fold into prepareSkeleton's result. With P7 each handler takes 2 slots plus one names slot. [memory] Holds handler elements so clear can null them; hold the fns for delegation instead (M1) | M1 ✔ |
| `classNameOf` | template: melhorável, bundle: redundante, memory: melhorável | [template] Allocates a wrapper closure per row for merged css()/cx() classes; a dedicated merged-object leaf kind would avoid it (only matters for such rows). [bundle] Same closure as modifiers.ts classNameFn (B13). [memory] New closure (~32 B) per row for a merged css() class; use a leaf kind (M19) | B13 ✔; M19 ✘ (refutado) |
| `adoptMergedClass` | template: redundante, bundle: redundante, memory: redundante | [template] Only serves adoptTemplateLeaves; deleted with P1. [bundle] Only adoptTemplateLeaves uses it; delete it with B3. [memory] Exists only for first-row adoption (M7) | P1 ✔; B3 ✘ (como escrito regredia; P1 resolve o mesmo); M7 ✔ |
| `instantiateTemplate` | template: melhorável, memory: melhorável | [template] The hot per-row patch. Issues: a for-in count plus megamorphic attrs[spec.key] reads (P3); ATTR_STATIC type checks before the unchanged fast path and a DOM pre-read even when `cloned` proves a difference; eager firstChild/nextSibling for nodes it never writes (P6); dead getFactoryMods (L984, L1022) and !child (L976, L985, L1005) checks; per-row on* setters (P7); a throwing resolver turns the template off; stale comment at L927-929. [memory] 2 IDL handler sets per row (336 B DOM, M1); String(mod) (M2); walks static subtrees (M23) | P3 ✘ (A/B sem ganho significativo (−3,5%, p=0,12)); M1 ✔; M2 ✔; M23 ✔ |
| `adoptTemplateLeaves` | template: redundante, bundle: redundante, memory: redundante | [template] A second first-row walker that undoes the normal build's registry work (about 1.7 KB min with adoptMergedClass); building row 0 through the template (P1) deletes it. [bundle] About 1.5 KB that mirrors instantiateTemplate, used for the first row only. Delete it with B3. [memory] Second walker used only for the first row; 9.8 KB retained code (M7) | P1 ✔; B3 ✘ (como escrito regredia; P1 resolve o mesmo); M7 ✔ |
| `flushRowLeaves` | template: melhorável | [template] The flat loop is tight. But a throwing resolver silently keeps stale text with no log, while the normal path logs and writes ''. leaves[i] is also reloaded up to 3 times per leaf after the resolver call; read the kind once. |  |

## `src/list/runtime.ts`

Ótimas em todas as lentes: `newRuntime`, `normalizeItems`, `longestIncreasingSubsequence`, `selectOwning`, `createListRuntime`, `createListRuntimeNormal`, `registerListRuntime, normalizeItems`, `cleanupRow, releaseTemplateRows, removeRow, bulkClearRecords`, `newRuntime, createListRuntime, createListRuntimeNormal`, `updateListRuntimes, updateListSet, list marker FinalizationRegistry callback`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `renderItem` | template: melhorável, listrt: melhorável, bundle: melhorável, memory: melhorável | [template] Row 0 takes its own normal-build + adopt path with separate failure handling (P1 unifies it). Every row pays a leafCursor save plus try/finally (P2 removes it). [listrt] Hands leaves back through a runtime.lastRenderLeaves side channel written at 4 sites. The 35-line first-row analysis is inlined into the per-row function, and canUseTemplate is recomputed per row. Return the record and split out firstRow/plainRow (listrt-05, −189 B). [bundle] Row 1 goes through the normal build and then adoptTemplateLeaves. Make it a skeleton clone like the other rows (B3, -1693 B). [memory] First row is built normally, then adopted; keeps 9.8 KB of adopt code (M7) | P1 ✔; P2 ✔; listrt-05 ✔; B3 ✘ (como escrito regredia; P1 resolve o mesmo); M7 ✔ |
| `toRowElement` | bundle: melhorável | [bundle] Imports isViewAnchor from region/runtime, which pins region into every bundle. Route it through a nullable region hook (B1). | B1 ✘ (a flag __NUCLO_STYLE__ (F1) dá o mesmo ganho com uma entrada só); M4 ✘ (a flag __NUCLO_STYLE__ (F1) dá o mesmo ganho com uma entrada só) |
| `cleanupRow` | memory: melhorável | [memory] Per-row handler nulling, needed only because handlers live on row elements (M1) | M1 ✔ |
| `releaseTemplateRows` | memory: melhorável | [memory] Walks every record to null IDL handlers (M1) | listrt-14 ✘ (regressão medida (+85 B)); listrt-18 ✔; M1 ✔ |
| `removeRow` | listrt: melhorável | [listrt] Its boolean returns are never read. The template branch can be `else if (node.parentNode) { cleanupTemplateRow(...); node.parentNode.removeChild(node) }` (listrt-07). | listrt-07 ✔ |
| `bulkClearRecords` | listrt: melhorável, memory: melhorável | [listrt] Has dead `records[i].element` and `node &&` guards. Its false return only feeds two duplicated removeRow fallback loops in diffRows, so it should absorb them (listrt-07, −68 B). The held on* nulling per row is clear1k's main JS cost (owner trade-off, listrt-11). The textContent fast clear itself is right. [memory] Runs a cleanupRow loop before textContent='' just to null 2 handlers per row (M1) | listrt-07 ✔; listrt-11 ✘ (substituído pela delegação de eventos (M1/E7)); M1 ✔ |
| `buildAndInsert` | listrt: melhorável, memory: melhorável | [listrt] Inserting straight into the parent with no fragment is right. But the record literal duplicates the placement loop's, and it writes dynCreatedAt and resets lastRenderLeaves per row (listrt-01, listrt-05). [memory] 4-field record per row (33 B) next to its leaves array (M11) | listrt-01 ✔; listrt-05 ✔; M11 ✘ (~25 B/linha só no run1k; verificação incerta) |
| `updateListSet` | listrt: melhorável | [listrt] Three duplicated prune blocks (listrt-08). A try/finally only to set and clear currentFlushEpoch, and a flush loop with two epoch checks per row (listrt-01). A WeakMap probe per list (listrt-14). Re-visits lists registered during the same pass (listrt-16). | listrt-08 ✔; listrt-01 ✔; listrt-14 ✘ (regressão medida (+85 B)); listrt-16 ✔ |
| `updateListRuntimes` | listrt: melhorável | [listrt] Apart from dispatching to the global or scoped sets, its only work is the epoch increment, which goes away with listrt-01. | listrt-01 ✔ |
| `hydrateListRuntime` | listrt: melhorável, bundle: melhorável | [listrt] Rows never adopt the template, so a hydrated or forceUpdate()d list keeps every leaf in the global registries (listrt-15, probe-confirmed). The currentItems.slice() snapshot is redundant (listrt-02). The runFreshAtCursor thunk is a one-off closure, which is fine. [bundle] Hand-written loop that removes leftovers. Use removeUntil (B8). | listrt-15 ✘ (forceUpdate deixa as linhas fora do template; arriscado, próximo passo); listrt-02 ✔; B8 ✔ |
| `arraysEqual` | listrt: redundante | [listrt] Compares against an items.slice() copy of what records[i].item already holds. `a === b` can never be true because the snapshot is private. Replace with a records-based unchanged() (listrt-02). | listrt-02 ✔ |
| `listMarkerFinalizer callback (FinalizationRegistry cleanup arrow)` | listrt: redundante | [listrt] scope.ts track()/compactPending plus updateListSet pruning already bound all[LIST_KIND], and registry.ts has no FR by design. Delete it (listrt-06, −118 B). | listrt-06 ✔ |
| `registerListRuntime` | listrt: melhorável, memory: melhorável | [listrt] Per list: WeakMap get+set, a WeakRef, track() and FR.register. Keep the `existing` check (forceUpdate reclaim); drop FR.register (listrt-06); could share code with registerWhenRuntime (listrt-14). [memory] FinalizationRegistry.register per list (39 B) duplicates the sweeps (M14) | listrt-06 ✔; listrt-14 ✘ (regressão medida (+85 B)); M14 ✔ |
| `sync` | listrt: melhorável, bundle: melhorável, memory: melhorável | [listrt] Uses arraysEqual against a slice snapshot (listrt-02). Once epochs go, it should own the survivor flush (listrt-01). The catch path drops template rows without releasing their held handlers (listrt-18). [bundle] Its select restore duplicates setSelectValue. Share trySelectValue (B13). [memory] items.slice() keeps a 4 B/row copy and allocates O(n) per op (M10) | listrt-02 ✔; listrt-01 ✔; listrt-18 ✔; B13 ✔; M10 ✘ (refutado) |
| `diffRows` | listrt: melhorável, memory: melhorável | [listrt] Separate pin and bucket passes plus a Map.delete per match (listrt-04). Copies windowRecords into merged (listrt-09). No edge-swap shortcut (listrt-10). A middle insert allocates 4 arrays (listrt-17). items.slice() at 5 exits (listrt-02). A full replace is detected only after the whole-window Map, sources and claimed are built (~1k Map.set per replace1k, est. 30–50 µs); that cost is inherent to identity keying. The prefix/suffix trims and pinned-only placement are good. [memory] 2 KB bytecode becomes 18.4 KB retained; move the general window diff out (M6, M10) | listrt-04 ✔; listrt-09 ✔; listrt-17 ✘ (refutado); listrt-02 ✔; M6 ✔; M10 ✘ (refutado) |

## `src/list/types.ts`

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `ListItemRecord (interface)` | listrt: melhorável | [listrt] dynCreatedAt can go (listrt-01, −4 B/row). With listrt-03 the record and its RowLeaves become one array (−16 B/row and −1 allocation per JFB row). | listrt-01 ✔; listrt-03 ✘ (~25 B/linha só no run1k; verificação incerta) |
| `ListRuntime (interface)` | listrt: melhorável | [listrt] lastRenderLeaves, currentFlushEpoch and allRecordsCreatedAt can go (listrt-01/05). lastSyncedItems becomes `TItem[] \| null` and is only set when a render dropped a row (listrt-02). | listrt-01 ✔; listrt-02 ✔ |

## `src/list/index.ts`

Ótimas em todas as lentes: `list`, `list modifier closure (returned function)`.

## `src/update/update.ts`

Ótimas em todas as lentes: `updaters (array)`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `update` | update: melhorável, bundle: melhorável, memory: melhorável | [update] The rest array and {roots} object per call are negligible. Hook points for F1 (closePass) and F2 (sink suspension). indexPending runs on every update even when no scoped update follows. [bundle] The static updaters tuple pins pruneRegions and updateWhenRuntimes. Fixed slots filled by those modules make them optional (B1). The loop itself is optimal. [memory] Runs indexPending and all 5 passes unconditionally; guards save 40 KB at runclear5 (M3) | F1 ✔; F2 ✘ (verificação incerta); B1 ✘ (a flag __NUCLO_STYLE__ (F1) dá o mesmo ganho com uma entrada só); M3 ✔ |

## `src/update/scope.ts`

Ótimas em todas as lentes: `membersOf`, `rootsAtOrAbove`, `scopeRootFinalizer callback`, `scope`, `scope -> returned modifier closure`, `track, membersOf, rootsAtOrAbove, indexMember, indexPending`, `normalizeScopeIds, sweepCollected, compactPending, addScopeRoot, getScopeRoots, scopeRootFinalizer callback`, `scope (and the modifier it returns)`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `track` | update: melhorável, memory: melhorável | [update] Pushes to pending even when no scope() exists, and compactPending then derefs the queue (TRACK-NO-ROOTS). Set.add costs about 25 ns (F3). [memory] Queues every registration in pending even when no scope() exists (M3) | TRACK-NO-ROOTS ✘ (refutado como proposto; M3 cobre a parte correta); F3 ✔; M3 ✔ |
| `indexMember` | update: melhorável, memory: melhorável | [update] deref plus isConnected per new member on every update once any root exists (2000 extra derefs after a 1000-row create). A sweepAt WeakMap probe on each add, and 4 Sets allocated eagerly per root. [memory] Allocates 4 Sets per root on the first member: 350 B measured (M9) | M9 ✔ |
| `indexPending` | update: melhorável, memory: melhorável | [update] 4 sweepAt WeakMap probes per update. Indexes every new member even if no scoped update ever follows; could defer until the next scoped update(). [memory] Runs on every update() with no roots: 4.9 KB retained code (M3) | M3 ✔ |
| `normalizeScopeIds` | update: melhorável, memory: melhorável | [update] Allocates an array and a dedup Set per call; a single-id fast path avoids both (SCOPEIDS-FAST). [memory] Allocates a Set per call to dedupe 1-2 ids; includes() on the result is enough | SCOPEIDS-FAST ✘ (abaixo do que o A/B resolve) |
| `sweepCollected` | update: melhorável | [update] Amortized O(1) and correct, but its threshold lives in a WeakMap (SWEEPAT-NUMERIC). | SWEEPAT-NUMERIC ✘ (refutado) |
| `compactPending` | update: melhorável | [update] Derefs every queued ref each time the queue doubles (about 1 deref per registration during first growth). Useless when no scope() exists. |  |
| `addScopeRoot` | update: melhorável, memory: melhorável | [update] Allocates a Set per root in idsByRoot for a single id, plus a FinalizationRegistry register per root (kept). [memory] Set per root + Set per id + WeakRef + FR.register, ~200 B (M9) | M9 ✔ |
| `getScopeRoots` | update: melhorável | [update] A roots Set, Array.from and a parent walk per scoped update; fine at current scale. |  |

## `src/update/registry.ts`

Ótimas em todas as lentes: `resetReactiveElement`, `cleanupReactiveTextNode`, `cleanupReactiveElement`, `registerReactiveTextNode, registerReactiveElement, resetReactiveElement, freezeReactiveTextNode, cleanupReactiveTextNode, cleanupReactiveElement`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `entryStore` | update: redundante | [update] Closures from the same literal site share one FeedbackCell, so Text and Element symbol loads go megamorphic. Replace with direct node[ENTRY] (A-direct-entry: -216/-59 B). | A-direct-entry ✔ |
| `entryStore.get` | update: redundante | [update] Megamorphic keyed load inlined into every caller; replace with a direct (n as Entry<T>)[ENTRY]. |  |
| `entryStore.has` | update: morta | [update] Only tests call it (registry-node-store.test.ts) but it ships in the bundle. Becomes tree-shaken with test-only pure stores. |  |
| `entryStore.set` | update: redundante | [update] Shared megamorphic store; replace with a direct assignment. |  |
| `entryStore.delete` | update: redundante | [update] Returns a boolean that no library caller reads; replace with node[ENTRY] = undefined. |  |
| `registerReactiveTextNode` | update: melhorável, memory: melhorável | [update] About 75 B and 100 ns per node (WeakRef, entry, expando, Set.add, pending push); F2 sends list-row nodes to a row sink instead. [memory] WeakRef (20 B) + entry (24 B) + expando; a WeakRef subclass saves ~20 B (M13) | F2 ✘ (verificação incerta); M13 ✘ (inseguro: prenderia linhas na memória) |
| `registerReactiveElement` | update: melhorável, memory: melhorável | [update] An empty array followed by an index store grows to FixedArray[17], wasting 64 B per element (C6A). [memory] attributeResolvers: [] becomes FixedArray[17] on the first store (M8) | C6A ✔; M8 ✔ |
| `freezeReactiveTextNode` | memory: melhorável | [memory] Closure per frozen node; store the text and use a shared resolver (M19) | M19 ✘ (refutado) |
| `entryStore, entryStore.get, entryStore.has, entryStore.set, entryStore.delete` | bundle: redundante | [bundle] A WeakMap-shaped wrapper over one symbol property. Its two instances share the same key, and has is never called but still ships. Replace with entryOf/setEntry (B10). | B10 ✔ |

## `src/update/reactive-text.ts`

Ótimas em todas as lentes: `toText`, `createReactiveTextNode`, `toText, createReactiveTextNode, notifyReactiveTextNodes`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `notifyReactiveTextNodes` | memory: melhorável | [memory] Called on every update() even with an empty set (M3) | M3 ✔ |
| `notifyTextSet` | update: melhorável, bundle: melhorável, memory: melhorável | [update] Per visit: deref, megamorphic entry load and isConnected. Visits same-pass registrations (F1). When set is the global set, pruning does a redundant second delete. The textContent setter could be `data`. [bundle] Same as notifyElementSet: read the symbol directly (B10). [memory] 3.3 KB retained code in JFB for iterating an empty set (M3) | F1 ✔; B10 ✔; M3 ✔ |

## `src/update/reactive-attributes.ts`

Ótimas em todas as lentes: `createAttributeRecord`, `createAttributeRecord, updateAttributeRecord, registerAttributeResolver, notifyReactiveElements`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `updateAttributeRecord` | update: melhorável | [update] Hot logic is fine. Two try/catch blocks and two template messages cost about 93 B (C3) plus message length (C4). | C3 ✔; C4 ✘ (não aplicado (C3 já encurtou a mensagem do caminho quente)) |
| `registerAttributeResolver` | update: melhorável, memory: melhorável | [update] The first record grows the array to 17 slots (C6A). The F2 sink branch goes here. [memory] Writes into [], which becomes FixedArray[17]: 96 B vs 28 B for [record] (M8) | C6A ✔; F2 ✘ (verificação incerta); M8 ✔ |
| `notifyReactiveElements` | memory: melhorável | [memory] Called on every update() even with an empty set (M3) | M3 ✔ |
| `notifyElementSet` | update: melhorável, bundle: melhorável, memory: melhorável | [update] Same per-visit deref, entry and isConnected costs as notifyTextSet; also double-evaluates same-pass registrations (F1). [bundle] Reads each element's entry through the entryStore wrapper. Read the symbol directly (B10). [memory] 3.1 KB retained code in JFB for iterating an empty set (M3) | F1 ✔; B10 ✔; M3 ✔ |

## `src/shared/dom.ts`

Ótimas em todas as lentes: `setMarkerRelease`, `createMarker`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `cleanupNodeTree` | update: melhorável, memory: melhorável | [update] Falls back to an Array.from(childNodes) snapshot once any lifecycle record or region exists, and reads the gate twice per node (C7B). [memory] Takes an Array.from(childNodes) snapshot while activeCount > 0, which can stick (M20) | C7B ✔; M20 ✔ |
| `safeRemoveChild` | update: melhorável | [update] Reads parentNode twice and enters a try/catch per node; clearBetweenMarkers can hoist both (CLEAR-MARKERS). | CLEAR-MARKERS ✘ (refutado) |
| `safeInsertBefore` | bundle: redundante, memory: redundante | [bundle] Only insertNodesBefore calls it (B9). [memory] Single caller; inline it (M18) | B9 ✔; M18 ✔ |
| `createMarkerPair` | update: melhorável | [update] Rebuilds the constant `${prefix}-end` string on every call (MARKER-STRINGS). | MARKER-STRINGS ✔ |
| `clearBetweenMarkers` | update: melhorável, bundle: melhorável | [update] Calls safeRemoveChild per node; hoist the parent and use one try (CLEAR-MARKERS). [bundle] Write it as removeUntil(start.nextSibling, end) and reuse that at the 5 hand-written sites (B8). | CLEAR-MARKERS ✘ (refutado); B8 ✔ |
| `insertNodesBefore` | update: redundante, bundle: redundante, memory: redundante | [update] The only caller passes [node], allocating an array per content item (C1). [bundle] Its only caller passes [node], allocating an array per when or region item (B9). [memory] Its only caller wraps one node in an array per call (M18) | C1 ✔; B9 ✔; M18 ✔ |
| `withScopedInsertion` | update: melhorável, memory: melhorável | [update] Per nested block: a descriptor read and an own appendChild add/delete, with a dictionary-mode risk for the host (SCOPED-INSERT). [memory] Adds and deletes an own appendChild on the host, leaving its wrapper in dictionary mode (M16) | SCOPED-INSERT ✘ (refutado); M16 ✔ |
| `withScopedInsertion -> appendChild override` | update: melhorável | [update] One closure per scoped call; an explicit insertion point removes it. |  |
| `insertNodesBefore / safeInsertBefore (cross-file)` | when-region: morta | [when-region] Only caller is renderContentItems. Dead after WR10; delete them and their dom-* test cases. | WR10 ✔ |
| `withScopedInsertion (cross-file)` | when-region: melhorável | [when-region] An own-property define/delete on the host makes it dictionary-mode for its lifetime. Avoid it for known nuclo blocks (WR6/WR7, plus list() once it accepts `before`). hydration.ts runFreshAtCursor also uses it (cold). | WR6 ✔; WR7 ✔ |

## `src/element/lifecycle.ts`

Ótimas em todas as lentes: `shouldSkip`, `pushSlot`, `registerMount`, `registerDestroy`, `setNodeDisposer`, `runDestroy`, `fireMount`, `flushMountQueue`, `mountQueueMark`, `cancelMountsSince`, `isMounted`, `shouldSkip, ensureRecord, pushSlot, registerMount, registerDestroy, setNodeDisposer`, `runMount, runDestroy, fireMount, flushMountQueue, mountQueueMark, cancelMountsSince`, `disposeElementLifecycle, isMounted, hasActiveLifecycleRegistrations`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `ensureRecord` | memory: melhorável | [memory] Record + WeakRef + WeakMap entry per node; activeCount never drops for raw removals (M20) | M20 ✔ |
| `runMount` | update: melhorável | [update] Probes records.get(element) again although its record argument is the same object (C2). | C2 ✔ |
| `disposeElementLifecycle` | update: melhorável | [update] Probes the WeakMap for every element and comment in every cleanup walk even when no record exists; an activeCount gate skips it (C2). | C2 ✔ |
| `hasActiveLifecycleRegistrations` | update: melhorável, memory: melhorável | [update] Gates the slow snapshot path. After C7B only SSR tests observe it, but keep it: deleting it breaks 2 tests to save 15 B. [memory] Stays true after raw removals, so cleanupNodeTree keeps taking snapshots (M20) | C7B ✔; M20 ✔ |
| `ensureRecord / disposeElementLifecycle activeCount (cross-file)` | when-region: melhorável | [when-region] Counting marker (comment) records keeps cleanup in Array.from(childNodes) snapshot mode app-wide while any region/into lives. Count only element records (WR2). | WR2 ✔ |

## `src/shared/environment.ts`

Ótimas em todas as lentes: `isBrowser`.

## `src/shared/serializing.ts`

Ótimas em todas as lentes: `isSerializing`, `serializingScratch`, `runSerializing`, `isSerializing, serializingScratch, runSerializing`.

## `src/shared/errors.ts`

Ótimas em todas as lentes: `logError`.

## `src/when/index.ts`

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `when` | when-region: melhorável, memory: melhorável | [when-region] Allocates a fresh [] for the else branch on every call (use a shared NO_ELSE, WR12) and a WhenBuilderImpl plus a forwarding closure (WR5 folds the builder into the function). [memory] A fresh [] else-content per when() that the runtime keeps; share a frozen EMPTY (M15) | WR12 ✔; WR5 ✔; M15 ✔ |

## `src/when/builder.ts`

Ótimas em todas as lentes: `producesNodes (module)`, `encodeBranch`, `decodeBranch`, `WhenBuilderImpl.render`, `WhenBuilderImpl.createRuntimeFromMarkers`, `chainWhen`, `chainElse`, `producesNodes (module function), encodeBranch, decodeBranch`, `WhenBuilderImpl.constructor, WhenBuilderImpl.render`, `WhenBuilderImpl.cloneWith, WhenBuilderImpl.producesNodes, WhenBuilderImpl.freshRender, WhenBuilderImpl.createRuntimeFromMarkers`, `chainWhen, chainElse, createWhenBuilderFunction`, `producesNodes`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `getWhenBuilder` | when-region: redundante, bundle: melhorável | [when-region] Correct and cheap, but becomes asWhen(fn), a symbol check on the function itself, once the builder class is gone (WR5). [bundle] list/template.ts imports it only for a symbol check. Move WHEN_BUILDER to factory-meta (B1). | WR5 ✔; B1 ✘ (a flag __NUCLO_STYLE__ (F1) dá o mesmo ganho com uma entrada só) |
| `WhenBuilderImpl.constructor` | when-region: redundante | [when-region] Allocates an object per when()/.when()/.else() call that only holds groups and else. WR5 stores them on the function under symbols. | WR5 ✔ |
| `WhenBuilderImpl.cloneWith` | when-region: redundante | [when-region] WR5: chainWhen and chainElse call makeWhen([...groups, g], else) and makeWhen(groups, content) directly. | WR5 ✔ |
| `WhenBuilderImpl.producesNodes` | when-region: melhorável | [when-region] groups.every(arrow) allocates a closure per call, and list/template calls it per row (SLOT_WHEN). An index loop fixes it (WR12). | WR12 ✔ |
| `WhenBuilderImpl.freshRender` | when-region: melhorável | [when-region] isHydrating() at :109 is dead (WR14). createMarkerPair builds two strings and an object per block (WR16, tested contract). Registering the runtime before inserting the markers is fine. | WR14 ✔; WR16 ✘ (muda o markup (decisão do dono)) |
| `WhenBuilderImpl.hydrateRender` | when-region: melhorável, bundle: melhorável | [when-region] The runWithoutHydration wrapper at :158 is redundant once renderContentItems builds fresh itself (WR1). The leftover loop at 146-151 duplicates removeRange (WR13). Allocates [item] per item on branch match (cold). [bundle] Loop that removes leftovers. Use removeUntil (B8). | WR1 ✔; WR13 ✔; B8 ✔ |
| `createWhenBuilderFunction` | when-region: melhorável | [when-region] A closure plus 3 property stores plus a separate builder instance per when(). WR5 merges the builder into the closure (−374 B overall). | WR5 ✔ |
| `createWhenBuilderFunction → nodeModFn` | when-region: redundante | [when-region] Pure forwarder to builder.render. Under WR5 the closure calls renderWhen(fn, host, index) directly. | WR5 ✔ |

## `src/when/runtime.ts`

Ótimas em todas as lentes: `evaluateActiveCondition`, `getWhenRuntime`, `evaluateActiveCondition, renderWhenContent`, `registerWhenRuntime, getWhenRuntime, updateWhenRuntimes, updateWhenSet, whenMarkerFinalizer callback`, `whenRuntimeByMarker.get`, `whenRuntimeByMarker.set`, `whenRuntimeByMarker.delete`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `whenRuntimeByMarker.get/set/delete` | when-region: redundante | [when-region] An object of 3 one-line methods around marker[RUNTIME]. Read and write the symbol directly (WR4). | WR4 ✔ |
| `whenMarkerFinalizer (cleanup callback)` | when-region: redundante | [when-region] One WeakCell per block, only to delete a WeakRef that the update pass and scope.ts amortized sweeps already remove (WR4). | WR4 ✔ |
| `renderWhenContent` | when-region: melhorável | [when-region] Destructures 5 fields on every call, even when nothing switches, and clears even when activeIndex is null. Becomes evaluate + showBranch (WR8). | WR8 ✔ |
| `registerWhenRuntime` | when-region: melhorável, memory: melhorável | [when-region] FinalizationRegistry.register per block (WR4). Static-only blocks are tracked although they can never switch (WR9). [memory] FinalizationRegistry.register per when (39 B) duplicates the sweeps (M14) | WR4 ✔; WR9 ✘ (refutado); M14 ✔ |
| `updateWhenRuntimes` | memory: melhorável | [memory] Called on every update() with no when(): 2 KB retained code (M3) | M3 ✔ |
| `updateWhenSet` | when-region: melhorável, memory: melhorável | [when-region] Three separate prune branches and two isConnected reads per block per update. The end marker only matters on a switch (WR8). The error path (cancelMountsSince, reset to null) is correct and kept. [memory] 3.7 KB retained code in JFB with no when() (M3) | WR8 ✔; M3 ✔ |
| `renderContentItem` | when-region: melhorável, memory: melhorável | [when-region] SVG factories (WR7) and nested when() (WR6) fall onto the scoped appendChild override, which puts the host into dictionary mode (verified with %HasFastProperties). Nested list() needs list-side `before` support. [memory] Scoped path patches host.appendChild, leaving it in dictionary mode (M16) | WR7 ✔; WR6 ✔; M16 ✔ |
| `renderContentItem → withScopedInsertion callback` | when-region: melhorável | [when-region] A closure allocated per non-factory item. After WR6/WR7 only custom modifiers and list() reach it. | WR6 ✔; WR7 ✔ |
| `renderContentItems` | when-region: melhorável, bundle: melhorável, memory: melhorável | [when-region] Builds through the hydration cursor while hydrating, which is how region views steal server nodes (WR1). Allocates [node] per node and goes through insertNodesBefore/safeInsertBefore (WR10). [bundle] insertNodesBefore([node], endMarker) allocates an array and adds two call layers per item. Insert directly (B9). [memory] insertNodesBefore([node]) allocates per node; call insertBefore directly (M18) | WR1 ✔; WR10 ✔; B9 ✔; M18 ✔ |
| `whenRuntimeByMarker.get, whenRuntimeByMarker.set, whenRuntimeByMarker.delete` | bundle: redundante | [bundle] Wrapper object over marker[RUNTIME] (B11). | B11 ✔ |

## `src/region/index.ts`

Ótimas em todas as lentes: `region`, `region → returned modifier`, `claimAnchor`, `makeRuntime, freshRegion, hydrateRegion`, `region, into`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `makeRuntime` | when-region: melhorável | [when-region] `claiming` duplicates claimCursor (WR11). The `empty` array logic is repeated in hydrateRegion's live branch (an emptyOf(options) helper in patch 3). | WR11 ✔ |
| `freshRegion` | when-region: melhorável | [when-region] Its showEmpty + registerRegion pair is repeated twice in hydrateRegion. Share one fill(rt) helper: `registerRegion(rt); if (rt.views.length === 0) showEmpty(rt)` (patch 3). |  |
| `hydrateRegion` | when-region: melhorável | [when-region] The runWithoutHydration wrapper at 96-99 is redundant after WR1. The live-mismatch and recreated branches repeat fill logic. `claiming` + claimCursor (WR11). Cold. | WR1 ✔; WR11 ✔ |
| `into` | memory: melhorável | [memory] View literal lacks placedRef, so showIn adds it later as a shape transition (M17) | M17 ✔ |
| `into → returned modifier` | when-region: melhorável | [when-region] The view literal lacks placedRef, which is added later and gives ViewRuntime a second hidden class. Under WR3 a single `ref: null` field is in the literal. Builds a `view-${index}` string per render. | WR3 ✔ |

## `src/region/runtime.ts`

Ótimas em todas as lentes: `registry`, `isViewAnchor`, `getRegion`, `liveRegionAt`, `stamp`, `decodeCount`, `regionOf`, `setRange`, `showEmpty`, `claimAt`, `boundaryAfter`, `reclaimView`, `claimEmpty`, `reclaimEmpty`, `onMarkerDisposed`, `emptyRegistry, registry, markerFinalizer callback, dropped`, `registerRegion, takeOrphans, getRegion, liveRegionAt`, `waitingView, forgetPending, pendView, unpend, attachViews, stamp, decodeCount, regionOf, showIn, detach, setRange, showEmpty, addView, placeView, claimAt`, `boundaryAfter, reclaimView, claimEmpty, reclaimEmpty`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `emptyRegistry` | when-region: melhorável | [when-region] Three maps; two with WR3 (regions + views). | WR3 ✔ |
| `markerFinalizer (cleanup callback)` | when-region: redundante | [when-region] A WeakCell register/unregister on every region registration and every waiting↔placed move. update(), getRegion and the registerRegion drain already skip and prune dead entries (WR3, −361 B by itself). | WR3 ✔ |
| `dropped` | when-region: melhorável | [when-region] Swap the operands so the isConnected flag is read before the WeakMap lookup (WR15). | WR15 ✔ |
| `dropRegion` | when-region: melhorável | [when-region] pendView per view allocates a WeakRef + WeakCell and moves Set entries. Under WR3 views stay listed and only wiped ones are delisted. The [...hidden, ...views] copy is needed because detach runs inside the loop. | WR3 ✔ |
| `pruneRegions` | when-region: melhorável, bundle: melhorável, memory: melhorável | [when-region] Runs first in every update(), scoped ones included (it ignores `scope`). It walks 3 maps and allocates [...hidden, ...views] per live region. WR3 cuts it to one views pass and one regions pass with no allocation. With nothing registered (JFB) it costs about 2-3 empty Map iterations (≈30-50 ns per update): not worth a guard. [bundle] Allocates [...rt.hidden, ...rt.views] for every live region on every update(). Iterate both arrays backwards instead, since removeView splices. App-hot only when regions exist. update.ts also imports it statically (B1). [memory] Runs on every update() with no regions: 18.4 KB retained code in JFB; guard at the call site (M3) | WR3 ✔; B1 ✘ (a flag __NUCLO_STYLE__ (F1) dá o mesmo ganho com uma entrada só); M3 ✔ |
| `registerRegion` | when-region: melhorável | [when-region] Finalizer register, a pending drain followed by takeOrphans in two orders, and a long warning string. WR3 makes it one arrival-ordered drain, and WR11 shortens the warning. | WR3 ✔; WR11 ✔; M3 ✔ |
| `takeOrphans` | when-region: redundante | [when-region] Folded into the WR3 drain (`!regionOf(view)` covers both waiting views and orphans). | WR3 ✔ |
| `pendingViewCount` | bundle: morta, memory: morta | [bundle] Test-only export, already tree-shaken from dist (0 B). [memory] Test-only export; tree-shaken from bundles | WR3 ✔ |
| `waitingView` | when-region: redundante | [when-region] Replaced by viewAt(ref) under WR3. | WR3 ✔ |
| `forgetPending` | when-region: redundante | [when-region] Replaced by delist(view) under WR3. | WR3 ✔ |
| `pendView` | when-region: redundante | [when-region] New WeakRef + WeakCell per wait. Under WR3 a view is enlisted once for its whole life. | WR3 ✔ |
| `unpend` | when-region: redundante | [when-region] Replaced by delist (WR3). | WR3 ✔ |
| `attachViews` | when-region: melhorável | [when-region] The pendingRef hand-off plus the unpend/pendView branch becomes `enlist(view, before); const rt = getRegion(view.id); if (rt) addView(rt, view, before);` (WR3). views.some and earlier.find are O(views per anchor), usually 1. | WR3 ✔; M3 ✔ |
| `showIn` | when-region: redundante, memory: melhorável | [when-region] Its placed-map bookkeeping disappears under WR3. Callers set view.region directly or hand over earlier.region. [memory] New WeakRef on every show, and placedRef added late (M17) | WR3 ✔; M17 ✔ |
| `detach` | when-region: melhorável | [when-region] Under WR3 it only clears region, first and last; the placed-set bookkeeping goes. | WR3 ✔ |
| `addView` | when-region: melhorável | [when-region] Allocates `rt.deferred = []` and sets up try/finally on every placement, even when nothing defers. The array could be created lazily on first push. Minor: once per view placement. |  |
| `placeView` | when-region: melhorável | [when-region] The fresh branch at :531 claims during hydration (WR1). `rt.claiming && rt.claimCursor` (WR11). The hidden swap goes through showIn (WR3). | WR1 ✔; WR11 ✔; WR3 ✔ |
| `claimRange` | when-region: melhorável, bundle: melhorável | [when-region] Its leftover loop becomes removeRange (WR13). The boundary comment is needed. Cold. [bundle] Loop that removes leftovers. Use removeUntil (B8). | WR13 ✔; B8 ✔ |
| `removeView` | when-region: melhorável, bundle: melhorável | [when-region] unpend + an inline range loop become delist(view) + removeRange(first, last ? last.nextSibling : null) (WR3/WR13). indexOf on views and hidden is fine (small arrays). [bundle] Its removal loop becomes removeUntil (B8). | WR3 ✔; WR13 ✔; B8 ✔ |
| `sweepRegions` | when-region: melhorável, bundle: melhorável | [when-region] Runs after every render()/hydrate() pass, and is a no-op when claimingRegions is empty. Its leftover loop becomes removeRange(rt.claimCursor, rt.endMarker) (WR13), and the claiming flag goes (WR11). [bundle] Its removal loop becomes removeUntil (B8). render.ts imports it statically (B1). | WR13 ✔; WR11 ✔; B8 ✔; B1 ✘ (a flag __NUCLO_STYLE__ (F1) dá o mesmo ganho com uma entrada só); M4 ✘ (a flag __NUCLO_STYLE__ (F1) dá o mesmo ganho com uma entrada só) |

## `src/render.ts`

Ótimas em todas as lentes: `render`, `hydrate`, `unwrapComponent, registerForcedRoot, forced-root finalizer callback`, `render, hydrate, forceUpdate`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `forcedRootFinalizer (FinalizationRegistry callback)` | render-hydrate: redundante | [render-hydrate] Does indexOf + splice per collected root, which is O(n) each and O(n^2) on mass GC, while the forceUpdate() loop already prunes dead and disconnected roots. RH-8 replaces it with an amortized WeakRef sweep (-159 B min). | RH-8 ✔ |
| `unwrapComponent` | render-hydrate: melhorável, memory: melhorável | [render-hydrate] Cold. Allocates a {build, component} pair on every render/hydrate/forceUpdate(fn) call. A zero-arity function that returns a non-function is called here and then called again as `build`, so its side effects run twice. [memory] Allocates a result object per call; cold, minor |  |
| `registerForcedRoot` | render-hydrate: melhorável, memory: melhorável | [render-hydrate] Per component root: WeakMap.get, 2 objects, a WeakRef, WeakMap.set and FinalizationRegistry.register. RH-8 replaces this with one symbol slot on the root plus one WeakRef in an array. [memory] FinalizationRegistry plus indexOf/splice per root; an amortized prune is enough (M22) | RH-8 ✔; M22 ✘ (refutado) |
| `forceUpdate` | render-hydrate: melhorável | [render-hydrate] The bare loop is O(roots) and cheap per root (deref, isConnected, parentNode, WeakMap.get, try/catch); replacement bookkeeping touches WeakMap + FinalizationRegistry (RH-8). The explicit form claims from the container's first child, which destroys a foreign leading sibling and duplicates the root (RH-10). | RH-8 ✔; RH-10 ✔ |
| `hydrateRoot` | render-hydrate: melhorável, bundle: melhorável | [render-hydrate] Allocates two WeakMaps per pass through start/endHydration (RH-1 removes them; the prototype pushes the container frame here). The explicit force path does not locate the existing root (RH-10). Replacement and mount flushing are otherwise minimal, and sweepRegions is a no-op loop when there are no regions. [bundle] Its static sweepRegions import pins region. Call it through a hook (B1). | RH-1 ✔; RH-10 ✔; B1 ✘ (a flag __NUCLO_STYLE__ (F1) dá o mesmo ganho com uma entrada só) |

## `src/hydration.ts`

Ótimas em todas as lentes: `isHydrating`, `isForceHydrating`, `runWithoutHydration`, `isHydrating, isForceHydrating, startHydration, endHydration, runWithoutHydration`, `peekChild, setCursor, runFreshAtCursor, isWhitespaceText, skipWhitespaceText, claimChild`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `startHydration` | render-hydrate: melhorável | [render-hydrate] Allocates a new WeakMap per pass. With frame-stack cursors (RH-1) this becomes `top = -2`. | RH-1 ✔ |
| `endHydration` | render-hydrate: melhorável, memory: melhorável | [render-hydrate] Allocates a second WeakMap per pass only to drop cursor references. With RH-1: `top = -2; frames.length = 0`. [memory] Allocates a new WeakMap just to drop cursors; assign a shared empty one | RH-1 ✔ |
| `peekChild` | render-hydrate: melhorável | [render-hydrate] One WeakMap.get per call: 6.4 per element (5630 per pass) in an unchanged-tree force pass on Big. With RH-1 it is a frame lookup that hits the innermost frame in one comparison. | RH-1 ✔ |
| `setCursor` | render-hydrate: melhorável | [render-hydrate] One WeakMap.set per call: 2.7 per element (2378 per Big pass). With RH-1 it writes the frame slot, and an unknown parent becomes a temporary top frame. | RH-1 ✔ |
| `runFreshAtCursor` | render-hydrate: melhorável | [render-hydrate] Cold (only for fresh list/when/region blocks during hydration). withScopedInsertion defines and then deletes an own appendChild on the host. That drops the element wrapper into dictionary mode for the rest of its life, slowing nuclo's later symbol-property reads (EVENTS/STALE). An insertion-anchor variable consulted by applyModifiers/list/when would avoid the property churn. |  |
| `isWhitespaceText` | render-hydrate: melhorável | [render-hydrate] nodeType + textContent + regex on every call; claimBareText calls it for every bare text (625 regex tests per Big pass). A first-char fast path for chars 33-159 skips the regex for content text (RH-6). | RH-6 ✔ |
| `skipWhitespaceText` | render-hydrate: melhorável | [render-hydrate] Called before every element claim, so it costs a cursor lookup and a nodeType read even when the candidate is the element itself. With RH-1, claimElement calls it only when the candidate is a text node. | RH-1 ✔ |
| `claimChild` | render-hydrate: melhorável | [render-hydrate] Re-reads the cursor its callers just peeked (get + set per claim). claimElement and claimBareText should advance with setCursor(parent, next.nextSibling) directly (RH-1, RH-6). Keep it for marker claims. | RH-1 ✔; RH-6 ✔ |
| `claimBareText` | render-hydrate: melhorável, bundle: melhorável | [render-hydrate] Does peek, isWhitespaceText (textContent) and claimChild (peek + set), and then both callers read textContent again to compare. RH-6's claimBareText(parent, expected) reads once, compares, patches and advances. [bundle] Re-implements isTextMarker with trimStart(), which allocates a string on each check. Reuse isTextMarker (B13). | RH-6 ✔; B13 ✔ |
| `claimMarkerPair` | render-hydrate: melhorável, bundle: melhorável | [render-hydrate] Minor. Concatenates prefix + '-start-' and prefix + '-end' on every call and reads textContent of every comment up to the matching end. Per-prefix constants would avoid the 2 concats; the linear scan is fine. [bundle] Same depth-counted end-marker scan as list/template.ts whenEnd. They could share one helper parameterized by prefix (~80 B). Hydration only. |  |
| `claimElement` | render-hydrate: melhorável | [render-hydrate] Per claim: skipWhitespaceText (peek) + peekChild + claimChild (peek + set) = 3 WeakMap.get + 1 set, plus 2 nodeType reads. RH-1 cuts this to one frame read, one nodeType read, a whitespace skip only for text candidates and one direct cursor write (-876 nodeType and -1127 firstChild per Big pass). | RH-1 ✔ |
| `cleanupUnclaimedChildren` | render-hydrate: melhorável | [render-hydrate] Reads lastOriginalChild.parentNode, then the cursor, then sets the cursor to null even when nothing is left, which is the case for most claimed elements. With RH-1 it checks the cursor first and returns early (-876 parentNode reads and -876 get/set per Big pass). | RH-1 ✔ |

## `src/style/css.ts`

Ótimas em todas as lentes: `toQuery`, `isBareCondition`, `leadsWithNot`, `mergeStyle`, `StyleResultImpl.toString`, `makeResult`, `pickClass`, `collectClassString`, `collectClasses`, `composeClassName`, `toCssValue`, `bucketFor`, `walk`, `flatDecls`, `compoundVariants map callback`, `getDefaultInstance`, `variants (exported wrapper)`, `keyframes (exported wrapper)`, `globalStyle (exported wrapper)`, `kebab, toQuery, isBareCondition, leadsWithNot, combineQuery, mergeStyle`, `StyleResultImpl.constructor, StyleResultImpl.toString`, `makeResult, pickClass, collectClassString, collectClasses, composeClassName, isPlainCxObject, cx`, `createCss, toCssValue, bucketFor, walk, css (inner), flatDecls, keyframes (inner), globalStyle (inner), variants (inner), normalize`, `getDefaultInstance, css, variants, keyframes, globalStyle (default wrappers)`, `css`, `variants`, `keyframes`, `globalStyle`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `kebab` | style: melhorável | [style] Runs a regex literal, then a 512-entry Map, then the SSR camelToKebab, only on css() misses. A single replace(/[A-Z]/g,'-$&').toLowerCase() is -329/-87 B (F5). | F5 ✔ |
| `combineQuery` | style: melhorável | [style] Flattening respects the media-query grammar; only the long JSON.stringify warning can shrink (part of F8's -196/-92 B). | F8 ✘ (incerto; B4 deixou as mensagens em ASCII) |
| `StyleResultImpl.constructor` | style: melhorável | [style] The `readonly className` class field adds a field initializer to every construction; `declare` removes it (F13). | F13 ✔ |
| `isPlainCxObject` | style: redundante | [style] Used only by the pair memo; F3's instanceof StyleResultImpl checks replace it. | F3 ✔ |
| `cx` | style: melhorável | [style] A single StyleResult input pays for a regex, the memo and ensureSheet (~45-55 ns) although it is already composed. F3 returns it unchanged and simplifies the memo (-107/-51 B). | F3 ✔ |
| `createCss` | style: melhorável | [style] Registers screens only once, so theme order is lost after resetStyles() (F16, +30/+16 B). Moving the module tables into it saves 19 KB of import heap (F2). | F16 ✔; F2 ✘ (verificação incerta) |
| `css (createCss inner)` | style: melhorável | [style] Takes over name validation once per miss (F6) and re-registers screens after reset (F16). The {epoch,name,result} memo entry (~24 B per style object) could be the bare result only if named calls skipped the memo; not proposed. | F6 ✔; F16 ✔ |
| `keyframes (createCss inner)` | style: melhorável | [style] Dedupes by a separate name key; F10 dedupes on the rule text. | F10 ✔ |
| `globalStyle (createCss inner)` | style: melhorável | [style] 'g\|' + rule stores a second copy of every global rule in rawKeys (F10). | F10 ✔ |
| `variants (createCss inner)` | style: melhorável | [style] Allocates a normalize closure (identical to String) per recipe (F9); F11 checks hasOwn first. | F9 ✔; F11 ✔ |
| `normalize (variants arrow)` | style: redundante | [style] Same as String() for every input (F9). | F9 ✔ |
| `recipe` | style: melhorável | [style] Each hit builds and hashes a fresh key string (~200 B of garbage, 410 scavenges per 2M hits); nested per-group Maps make hits allocation-free (F20, +117/+23 B). | F20 ✔ |
| `css (exported wrapper)` | style: melhorável | [style] Branches on typeof only for the overloads, though inner css() already does (F12, -31/-6 B). | F12 ✔ |

## `src/style/engine.ts`

Ótimas em todas as lentes: `createState`, `getState`, `registerQueries`, `groupQueryOf`, `record`, `hash`, `contextKeyOf`, `appendKeyPart`, `decodeKeyParts`, `expandAmpersands`, `selectorFor`, `ruleText`, `mergeBlocks`, `conflictKeyOf`, `getStyleEpoch`, `listText`, `createState, getState`, `registerQueries, createGroup, groupQueryOf, ruleIdentity, rememberExternalRule, consumeExternalRule, indexExternalRules, insertBase, insertGrouped, getOrCreateGroup, ensureSheet, record`, `hash, contextKeyOf, appendKeyPart, decodeKeyParts, expandAmpersands, selectorFor, ruleText, isValidClassName, atomBlock, mergeBlocks, conflictKeyOf, getStyleEpoch, addRawRule, listText`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `createGroup` | style: redundante | [style] Duplicates the insert/try logic of getOrCreateGroup's normalization path (F7). | F7 ✔ |
| `ruleIdentity` | style: redundante | [style] Only feeds the two-level external index; a flat scope+cssText Set removes it (F4). | F4 ✔ |
| `rememberExternalRule` | style: redundante | [style] Only feeds the two-level external index; replaced by a Set.add in F4's single adopt pass. | F4 ✔ |
| `consumeExternalRule` | style: melhorável | [style] Builds a contextKey and does two lookups per insert; Set.delete(scope+'\n'+cssText) is enough (F4). | F4 ✔ |
| `indexExternalRules` | style: redundante | [style] Second pass over adopted rules that repeats ensureSheet's base-region scan (F4). | F4 ✔ |
| `insertBase` | style: melhorável | [style] Reads cssRules[i] after every insert even without hydration, so Blink creates and keeps a CSSOM wrapper per rule (F4). | F4 ✔ |
| `insertGrouped` | style: melhorável | [style] Same unconditional cssRules[index] wrapper read (F4). | F4 ✔ |
| `getOrCreateGroup` | style: melhorável | [style] Does insert, delete, then insert again while hydrating; a merged single path is -175/-23 B (F7). | F7 ✔ |
| `ensureSheet` | style: melhorável | [style] The fast path calls two DOM getters (F18); the adopt path scans twice (F4). | F18 ✘ (refutado (regressão demonstrada)); F4 ✔ |
| `isValidClassName` | style: redundante | [style] Char loop that runs per bucket and per named merge; one regex check per css() miss replaces it (F6). | F6 ✔ |
| `atomBlock` | style: melhorável | [style] Validates the name before the cache lookup on every call (F6). It calls ensureSheet per bucket on cache hits, which is cheap. | F6 ✔ |
| `addRawRule` | style: melhorável | [style] A separate dedupe key duplicates the globalStyle text (F10). | F10 ✔ |
| `getCssText` | style: melhorável | [style] Does not escape '</style' for the documented inline <style> SSR recipe (F19). | F19 ✔ |
| `resetStyles` | style: melhorável | [style] Clears queryRules, so instances created earlier re-register screens in usage order (cascade bug, F16). | F16 ✔; B1 ✘ (a flag __NUCLO_STYLE__ (F1) dá o mesmo ganho com uma entrada só) |

## `src/style/index.ts`

Ótimas em todas as lentes: `(module re-exports)`.

## `src/logo/geometry.ts`

Ótimas em todas as lentes: `lap, placeIcon, place, line, at (3 inner), arc, trace, arch, open, cut, corner, pill, ring, box, pathD`, `lap`, `placeIcon`, `line`, `arc`, `trace`, `arch`, `open`, `pill`, `ring`, `box`, `pathD`.

## `src/logo/index.ts`

Ótimas em todas as lentes: `nucloLogo, piece, paint, seg, draw, frame, pen, arm, trace, reactive attribute arrows (cx, cy, opacity, x1, y1, x2, y2, d, fill-opacity, stroke-opacity)`, `nucloLogo`.

## `src/polyfill/Document.ts`

Ótimas em todas as lentes: `SSRDocumentFragment.get firstChild, get lastChild, appendChild, insertBefore, removeChild, replaceChild, querySelector, querySelectorAll`, `NucloDocument.constructor, createElement, createElementNS, createTextNode, createComment, createDocumentFragment, querySelector, querySelectorAll, addEventListener, removeEventListener, dispatchEvent, contains`, `SSRDocumentFragment.get firstChild`, `SSRDocumentFragment.get lastChild`, `SSRDocumentFragment.appendChild`, `SSRDocumentFragment.insertBefore`, `SSRDocumentFragment.removeChild`, `SSRDocumentFragment.replaceChild`, `SSRDocumentFragment.querySelector`, `SSRDocumentFragment.querySelectorAll`, `NucloDocument.constructor`, `NucloDocument.createElement`, `NucloDocument.createElementNS`, `NucloDocument.createTextNode`, `NucloDocument.createComment`, `NucloDocument.createDocumentFragment`, `NucloDocument.querySelector`, `NucloDocument.querySelectorAll`, `NucloDocument.addEventListener`, `NucloDocument.removeEventListener`, `NucloDocument.dispatchEvent`, `NucloDocument.contains`.

## `src/polyfill/Element.ts`

Ótimas em todas as lentes: `SSRStyle.get cssText, setProperty, getPropertyValue`, `SSRClassList.constructor, tokens, add, remove, contains, toggle, replace, item, get length, get value, set value, toString, supports, forEach, [Symbol.iterator], entries, keys, values`, `NucloElement accessors (nodeName, attributes, innerText, style, classList get/set; childNodes) and constructor`, `NucloElement.appendChild, setAttribute, getAttribute, removeAttribute, hasAttribute, insertBefore, removeChild, replaceChild, addEventListener, removeEventListener, dispatchEvent, querySelector, querySelectorAll`, `SSRStyle.get cssText`, `SSRStyle.setProperty`, `SSRStyle.getPropertyValue`, `SSRClassList.constructor`, `SSRClassList.tokens`, `SSRClassList.add`, `SSRClassList.remove`, `SSRClassList.contains`, `SSRClassList.toggle`, `SSRClassList.replace`, `SSRClassList.item`, `SSRClassList.get length`, `SSRClassList.get value`, `SSRClassList.set value`, `SSRClassList.toString`, `SSRClassList.supports`, `SSRClassList.forEach`, `SSRClassList.[Symbol.iterator]`, `SSRClassList.entries`, `SSRClassList.keys`, `SSRClassList.values`, `NucloElement.get nodeName`, `NucloElement.set nodeName`, `NucloElement.get attributes`, `NucloElement.set attributes`, `NucloElement.get innerText`, `NucloElement.set innerText`, `NucloElement.get style`, `NucloElement.set style`, `NucloElement.get classList`, `NucloElement.set classList`, `NucloElement.constructor`, `NucloElement.get childNodes`, `NucloElement.appendChild`, `NucloElement.setAttribute`, `NucloElement.getAttribute`, `NucloElement.removeAttribute`, `NucloElement.hasAttribute`, `NucloElement.insertBefore`, `NucloElement.removeChild`, `NucloElement.replaceChild`, `NucloElement.addEventListener`, `NucloElement.removeEventListener`, `NucloElement.dispatchEvent`, `NucloElement.querySelector`, `NucloElement.querySelectorAll`.

## `src/polyfill/Node.ts`

Ótimas em todas as lentes: `siblingOf, setOwnNodeName`, `NucloNode.get nodeName, set nodeName, get childNodes, get nextSibling, get previousSibling`, `NucloComment.get nodeName, set nodeName, constructor`, `setOwnNodeName`, `NucloNode.get nodeName`, `NucloNode.set nodeName`, `NucloNode.get childNodes`, `NucloNode.get nextSibling`, `NucloNode.get previousSibling`, `NucloComment.get nodeName`, `NucloComment.set nodeName`, `NucloComment.constructor`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `siblingOf` | memory: melhorável | [memory] indexOf on every sibling access makes SSR walks O(n^2) |  |

## `src/polyfill/Text.ts`

Ótimas em todas as lentes: `NucloText.constructor, get nodeValue, set nodeValue, get childNodes`, `NucloText.constructor`, `NucloText.get nodeValue`, `NucloText.set nodeValue`, `NucloText.get childNodes`, `NucloText.get nextSibling`, `NucloText.get previousSibling`.

| Função | Vereditos | Notas | Status |
|---|---|---|---|
| `NucloText.get nextSibling, get previousSibling` | bundle: redundante | [bundle] Copies of NucloNode's getters. Copy those descriptors onto NucloText.prototype instead of extending, so instanceof results stay the same. Polyfill bundle only, about 80 B. |  |

## `src/ssr/render-to-string.ts`

Ótimas em todas as lentes: `htmlAttributeName, serializeAttribute, serializeAttributes, escapeRawText, formStateAttributes, textOf, serializeNode, renderToString, renderManyToString, renderToStringWithContainer`, `htmlAttributeName`, `serializeAttribute`, `serializeAttributes`, `escapeRawText`, `formStateAttributes`, `textOf`, `serializeNode`, `renderToString`, `renderManyToString`, `renderToStringWithContainer`.


## Funções novas ou reescritas depois da auditoria

As tabelas acima descrevem as funções do `main` e o que a auditoria propôs para cada uma. Estas nasceram ou mudaram de papel depois, nas correções da verificação; o porquê está no [REPORT.md](REPORT.md).

| Função | Arquivo | O que faz |
|---|---|---|
| `delegate`, `undelegate` | `src/list/runtime.ts` | Ligam e desligam a delegação da lista. O pai guarda a lista por `WeakRef`, numa lista por tipo de evento, e um `WeakMap` do marcador de início mantém a lista viva enquanto o marcador vive. |
| `dispatchHost` | `src/list/runtime.ts` | O listener de captura do pai, um por tipo de evento, compartilhado pelas listas que delegam nele: chama `dispatchRow` para cada uma e descarta as coletadas ou desligadas. |
| `dispatchRow` | `src/list/runtime.ts` | Acha a linha do evento sob o pai atual dos marcadores (pelo `composedPath()` para conteúdo de `<slot>`) e os elementos com handler pela posição, e põe no mais fundo um listener que roda o handler quando o evento chega lá (desenho J). |
| `settled`, `forgetWaiting` | `src/list/runtime.ts` | Apagam o registro de um evento que terminou de passar pela linha, e os listeners que eventos parados deixaram em elementos das linhas, inclusive os de um evento despachado de novo. |
| `renderRow` (parâmetro `many`) | `src/list/runtime.ts` | Só ativa o template a partir do primeiro sync com dois itens ou mais, e só delega depois que a primeira linha cabe no template. |
| `diffRows` (troca de duas linhas) | `src/list/runtime.ts` | Faz dois `insertBefore`, ou um só quando as linhas são vizinhas. |
| `instantiateTemplate` (atributo estático) | `src/list/template.ts` | Um `className` estático vazio tira o atributo `class`, como o build normal. |
| `markRoot` | `src/render.ts` | Marca a raiz de `render()`/`hydrate()`, onde `forceUpdate(App(), parent)` começa. Aceita uma função que não devolve raiz. Uma raiz sem tag (`when()`, `list()`, `region()`) começa no primeiro filho que não é espaço em branco. |
| `fill` | `src/region/index.ts` | Monta o `empty` e depois registra a region nova, como no `main`. |
| `afterCleanup`, `settle` | `src/shared/dom.ts` | Adiam um trabalho até o fim da limpeza mais externa em curso. Substituem `cleanupWillVisit`. |
| `refill` | `src/region/runtime.ts` | Reconstrói o `empty` ou a view de baixo de uma region que ficou vazia, depois da limpeza e só se ela continua registrada, no documento e vazia. |
| `noteEntry` | `src/region/runtime.ts` | Varre de tempos em tempos as entradas mortas do registro de regions, sem esperar um `update()`. Entradas de árvores apagadas ainda não coletadas não contam como vivas, e uma view apagada para de esperar. |
| `claimText` | `src/element/modifiers.ts` | Tenta o texto puro antes do marcador `<!-- text-N -->` em todo passe e congela o texto estático reclamado. |
| `resetReusedElement` | `src/element/factory.ts` | Tira de todo elemento reclamado os resolvers do build anterior. |
