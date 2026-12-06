# Source layout

Every folder maps to one feature of the framework. If you know which public
function you are working on, you know which folder to open.

```
src/
├── index.ts        Public entry point — exports the whole API, auto-runs bootstrap
├── bootstrap.ts    Puts div(), span(), update(), list(), when(), css()… on globalThis
├── render.ts       render(), hydrate() and forceUpdate() — mounting and rebuilding an app
├── hydration.ts    Cursor that walks server-rendered HTML during hydrate()/SSR
│
├── element/        How div("hi", { id: "x" }) becomes a real DOM element
│   ├── tags.ts           List of all HTML/SVG tags + global builder registration
│   ├── factory.ts        Creates the element and applies its modifier list
│   ├── modifiers.ts      Interprets each argument: text, attributes, children…
│   ├── attributes.ts     Applies attribute objects (static and reactive)
│   ├── class-name.ts     className merge rules (static + reactive classes)
│   ├── inline-style.ts   The style attribute/property
│   ├── event-attributes.ts  onClick-style attribute props → listeners
│   ├── events.ts         on("click", …) modifier + listener cleanup
│   └── lifecycle.ts      onMount / onDestroy (attributes and on("mount" | "destroy"))
│
├── update/         update() — the reactivity engine
│   ├── update.ts             update(): re-runs everything below
│   ├── scope.ts              scope("id") + UpdateScope so update("id") is targeted
│   ├── reactive-attributes.ts  Re-evaluates function-valued attributes
│   ├── reactive-text.ts        Re-evaluates function-valued text nodes
│   └── registry.ts             Bookkeeping: which nodes update() must visit
│
├── list/           list(items, render) — list rendering, items tracked by identity
├── when/           when(cond, …).else(…) — conditional blocks
├── region/         region() and into() — named places in the tree filled from elsewhere
├── style/          css(), cx(), variants(), keyframes(), globalStyle() — the CSS-in-TS engine
├── ssr/            renderToString() — server-side rendering
├── polyfill/       Minimal DOM implementation for running nuclo without a browser
│
└── shared/         Small generic helpers used by several features (no feature logic)
    ├── dom.ts            Low-level DOM ops: remove nodes, markers, cleanup
    ├── type-guards.ts    isFunction, isNode, isPrimitive…
    ├── strings.ts        escapeHtml, camelToKebab…
    ├── environment.ts    isBrowser
    └── errors.ts         logError
```

Rules of thumb:

- **Features never live in `shared/`.** If a file knows about lists, when(),
  styling or updating, it belongs in that feature's folder.
- **`update/registry.ts` imports only `update/scope.ts`.** It is pure bookkeeping,
  which keeps the dependency graph acyclic: scope ← registry ← shared/dom ←
  everything else.
- **Tests mirror this tree**: `test/element/`, `test/update/`, `test/shared/`…
  one test folder per source folder.
- The published type surface lives in `../types/*.d.ts` and is hand-written;
  it does not depend on this internal layout.
