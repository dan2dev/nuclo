# nuclo

**A lightweight, type-safe JS/TS DOM framework with plain mutable state and explicit updates.**

> **Status: alpha.** Nuclo has not reached 1.0, so its API can still change between releases. Pin the version you install and test your app before you upgrade.

Create elements with plain functions, and pass a function anywhere a value depends on state — that function is registered so Nuclo can evaluate it again later. Change regular JavaScript values directly, then call `update()` when you want Nuclo to synchronize the DOM. No virtual DOM, no proxies, no signals, and no automatic state tracking.

Nuclo's workflow has three parts:

1. **Create the UI with builder functions** — text, attributes, conditions, and lists can be passed a function whenever they depend on state; this registers the function as a state-dependent value.
2. **Mutate regular JavaScript state** — no signals, no proxies, no wrapped values. `count++` is just `count++`. Mutating state does not, by itself, touch the DOM.
3. **Call `update()`** — this explicitly starts synchronization: Nuclo reevaluates the state-dependent values registered in step 1 and applies changed results to the real DOM.

```ts
import 'nuclo';

let count = 0;

const Counter = () =>
  div(
    h1(() => `Count: ${count}`),
    button('Increment', { onClick: () => {
      count++;
      update();
    } })
  );

render(Counter, document.body);
```

## Why nuclo?

- **State-Dependent Values** – Pass a function for any text, attribute, condition, or list that depends on state; Nuclo can evaluate it again later
- **Explicit and Predictable** – Reevaluation doesn't happen on mutation — you trigger it yourself with a simple `update()` call
- **Real DOM, No Virtual Layer** – Nuclo creates and updates real DOM nodes directly; there's no virtual DOM to diff
- **Tiny Footprint** – ~<!-- size:core-gzip -->21.8<!-- /size --> KB gzipped, zero dependencies
- **Global Tag Builders** – Natural API with global functions for all HTML and SVG elements
- **TypeScript-First** – Full type definitions for all 175 HTML and SVG builders
- **Targeted DOM Updates** – `update()` re-runs registered state-dependent values and only touches DOM where values changed
- **Typed Styling** – Built-in `css()` / `createCss()` with TypeScript autocomplete, theming, and SSR CSS collection
- **Server-Side Rendering** – `renderToString()` + `hydrate()` with a lightweight DOM polyfill

---

## Quick Start

Scaffold a new Nuclo + Vite project with a single command:

```bash
# npm
npm create nuclo@latest

# pnpm
pnpm create nuclo

# yarn
yarn create nuclo

# bun
bun create nuclo

# deno
deno run -A npm:create-nuclo
```

Then follow the prompts for a project name and template, or skip them:

```bash
npm create nuclo@latest my-app -- --template basic --yes
```

```bash
cd my-app
npm install
npm run dev
```

## Installation

Already have a project and just want to add Nuclo to it?

```bash
npm install nuclo
```

### Usage

Simply import once to register all global functions:

```ts
import 'nuclo';

// Now use div(), update(), on(), list(), when(), render(), etc. globally
let count = 0;
const App = () =>
  div(
    h1(() => `Count: ${count}`),
    button('Click', { onClick: () => { count++; update(); } })
  );
render(App, document.body);
```

Pass the component (`render(App, root)`), not the built tree (`render(App(), root)`). The DOM is the same, but only the component form can be rebuilt later by `forceUpdate()`.

### TypeScript Setup

Nuclo ships its own types. You need two things:

- `"moduleResolution": "bundler"`. `node16` and `nodenext` are not supported yet.
- The `DOM` lib. TypeScript includes it by default when you do not set `lib`.

If any file in the project imports `'nuclo'`, every file sees the global types, and you need nothing else. If no file imports it, for example in a separate tsconfig for tests, add the types yourself:

```json
{
  "compilerOptions": {
    "moduleResolution": "bundler",
    "types": ["nuclo/types"]
  }
}
```

Or add this to a `.d.ts` file:

```ts
/// <reference types="nuclo/types" />
```

---

## Quick Examples

### Counter

```ts
import 'nuclo';

let count = 0;

const App = () =>
  div(
    h1(() => `Count: ${count}`),
    button('Increment', { onClick: () => { count++; update(); } }),
    button('Reset', { onClick: () => { count = 0; update(); } })
  );

render(App, document.body);
```

### Todo List

```ts
import 'nuclo';

type Todo = { id: number; text: string; done: boolean };

let todos: Todo[] = [];
let nextId = 1;
let inputValue = '';

function addTodo() {
  if (!inputValue.trim()) return;
  todos.push({ id: nextId++, text: inputValue, done: false });
  inputValue = '';
  update();
}

const App = () => div(
  { className: 'todo-app' },

  // Input
  div(
    input({ value: () => inputValue },
      on('input', e => { inputValue = e.currentTarget.value; update(); }),
      on('keydown', e => e.key === 'Enter' && addTodo())
    ),
    button('Add', { onClick: addTodo })
  ),

  // List
  when(() => todos.length > 0,
    list(() => todos, (todo) =>
      div(
        { className: () => todo.done ? 'done' : '' },
        input({ type: 'checkbox', checked: () => todo.done },
          on('change', () => { todo.done = !todo.done; update(); })
        ),
        span(() => todo.text),
        button('×', { onClick: () => {
          todos = todos.filter(t => t.id !== todo.id);
          update();
        } })
      )
    )
  ).else(
    p('No todos yet!')
  )
);

render(App, document.body);
```

### Real-time Search Filter

```ts
import 'nuclo';

const users = [
  { id: 1, name: 'Alice Johnson', email: 'alice@example.com' },
  { id: 2, name: 'Bob Smith', email: 'bob@example.com' },
  { id: 3, name: 'Charlie Brown', email: 'charlie@example.com' }
];

let searchQuery = '';

function filteredUsers() {
  const q = searchQuery.toLowerCase();
  return users.filter(u =>
    u.name.toLowerCase().includes(q) ||
    u.email.toLowerCase().includes(q)
  );
}

const App = () => div(
  h1('User Directory'),

  input(
    {
      type: 'search',
      placeholder: 'Search users...',
      value: () => searchQuery
    },
    on('input', e => {
      searchQuery = e.currentTarget.value;
      update();
    })
  ),

  when(() => filteredUsers().length > 0,
    list(() => filteredUsers(), user =>
      div(
        { className: 'user-card' },
        h3(user.name),
        p(user.email)
      )
    )
  ).else(
    p(() => `No users found for "${searchQuery}"`)
  )
);

render(App, document.body);
```

### Loading States & Async

```ts
import 'nuclo';

type Product = { id: number; title: string; category: string };
type State = { status: 'idle' | 'loading' | 'error'; products: Product[]; error?: string };

const state: State = { status: 'idle', products: [] };
let searchQuery = 'phone';

async function fetchProducts() {
  if (!searchQuery.trim()) return;

  state.status = 'loading';
  update();

  try {
    const response = await fetch(`https://dummyjson.com/products/search?q=${searchQuery}`);
    const data = await response.json();
    state.products = data.products;
    state.status = 'idle';
  } catch (err) {
    state.status = 'error';
    state.error = err.message;
  }
  update();
}

const App = () => div(
  div(
    input(
      {
        type: 'search',
        placeholder: 'Search products...',
        value: () => searchQuery
      },
      on('input', e => {
        searchQuery = e.currentTarget.value;
        update();
      }),
      on('keydown', e => e.key === 'Enter' && fetchProducts())
    ),
    button('Search', { onClick: fetchProducts })
  ),

  when(() => state.status === 'loading',
    div('Loading...')
  ).when(() => state.status === 'error',
    div({ className: 'error' }, () => `Error: ${state.error}`)
  ).when(() => state.products.length > 0,
    list(() => state.products, product =>
      div(
        { className: 'product-card' },
        h3(product.title),
        p(() => `Category: ${product.category}`)
      )
    )
  ).else(
    div('Click search to load products')
  )
);

render(App, document.body);
```

---

## Core Concepts

**The mental model:**

1. Create the UI with builder functions — `h1(...)`, `when()`, `list()`.
2. Use functions for values that depend on state — `h1(() => \`Count: ${count}\`)`. This registers a state-dependent value.
3. Mutate regular JavaScript state — `count++`.
4. Call `update()`.
5. Nuclo reevaluates the registered state-dependent values and applies the changes to the existing DOM.

State mutation and the `update()` call are plain JavaScript: you write `count++` and call `update()` yourself. Nuclo does not watch your variables — nothing reevaluates until `update()` runs. The function from step 2 stays registered so it can be evaluated again, but only `update()` starts that evaluation.

### 1. **Explicit Updates**

nuclo doesn't auto-detect changes. You call `update()` when ready:

```ts
let name = 'World';

// Mutate freely
name = 'Alice';
name = name.toUpperCase();

// Update once when ready
update();
```

**Advantages of explicit `update()`:**

- **Performance**: Batch multiple mutations into a single update cycle
- **Control**: You decide exactly when the UI should refresh
- **Predictability**: Zero surprise re-renders, explicit update flow
- **Simplicity**: No proxies, no dependency graphs, just objects and functions
- **Debugging**: Set a breakpoint at `update()` to trace all state changes

```ts
// Example: Batch updates for better performance
items.push(item1);
items.push(item2);
items.sort();
user.name = 'Alice';
update();  // One update for all changes

// vs. automatic tracking (hypothetical)
items.push(item1);  // triggers update
items.push(item2);  // triggers update
items.sort();       // triggers update
user.name = 'Alice'; // triggers update
// 4 updates instead of 1!
```

### 2. **Dynamic Functions**

Zero-arg functions become state-dependent values: Nuclo keeps them registered and can evaluate them again, but only when you call `update()` — mutating the state they read does nothing on its own:

```ts
let count = 0;

div(
  () => `Count: ${count}`,  // Updates when update() is called
  { title: () => `Current: ${count}` }  // Attributes too
)
```

### 3. **Conditional Rendering with `when`**

First matching condition wins:

```ts
when(() => user.isAdmin,
  div('Admin Panel')
).when(() => user.isLoggedIn,
  div('User Dashboard')
).else(
  div('Please log in')
)
```

DOM is preserved if the active branch doesn't change.

### 4. **List Synchronization**

Lists use object identity (not keys) to track items:

```ts
list(() => items, (item, index) =>
  div(() => `${index}: ${item.name}`)
)
```

Mutate the array (push, splice, reverse), then call `update()`. Elements are reused if the item reference is the same.

### 5. **Named regions**

`region({ id })` marks a place in the tree and `into(id, …)` fills it from
anywhere else, so a layout can place content it never receives as a prop:

```ts
main(region({ id: "main" }))
// …elsewhere in the tree
into("main", article("the page"))
```

## API Reference

### Core Functions

#### `update()`

Runs one synchronous update pass across every dynamic binding. Call this after mutating state:

```ts
count++;
items.push(newItem);
update();
```

#### `list(provider, renderer)`

Synchronizes an array to DOM elements:

```ts
list(
  () => items,           // Provider function
  (item, index) => div(  // Renderer
    () => `${index}: ${item.name}`
  )
)
```

Items are tracked by object identity. Mutate the array and call `update()` to sync.

#### `when(condition, ...content)`

Conditional rendering with chaining:

```ts
when(() => count > 10,
  div('High')
).when(() => count > 0,
  div('Low')
).else(
  div('Zero')
)
```

First matching condition wins. DOM is preserved if the active branch doesn't change.

#### `region(options)` and `into(id, ...content)`

A **region** is a named place in the tree; `into()` fills it from anywhere
else. This decouples *where* content appears from *who* builds it, so a layout
can host content it never receives as a prop:

```ts
// the layout — knows nothing about what goes in it
div(
  aside(nav(/* … */)),
  main(region({ id: "main", empty: p("Nothing open.") })),
)

// anywhere after it, at any depth
into("main", article(h1("Hello")))
```

`into()` leaves only an anchor comment where it is written — it is a pointer,
not a container.

| option | |
| --- | --- |
| `id` | the name `into()` calls use to find the region. Unique in the tree. |
| `type` | `"latest"` (the default) renders only the newest view; `"stack"` renders every view, in arrival order. |
| `empty` | rendered whenever the region holds no views. |

A stacked region is how one view opens *over* another: the one underneath is
not re-rendered, so its DOM, its focus and its half-filled form are all still
there.

**One region per id.** If two regions in the document share an id, the views
rendered after the second one is built go to it, and the views the first one
already shows stay there. nuclo warns in the console
(`two regions share the id "..."`) only when a region is built while another
with its id is already in the document, so it doesn't catch two regions in one
tree that a single `render()` call builds (that tree joins the document only
once it's built). Give each region its own id.

**Any order.** A `into()` written before its region — or rendered into another
root earlier — waits and shows the moment the region is built; views arrive in
the order they were written. A region that goes away (its `when()` closes)
hands its views back to waiting, so a region that returns under the same id
shows them again.

**Content lives as long as the view.** When the `when()` holding an `into()`
closes, or its `list()` row goes, the content leaves the region too — a closed
layer does not stay on screen, and re-opening it adds one copy, not two.

**Examples.** A dialog opened from deep in the tree — the overlay region sits
at the root, and closing the `when()` removes the dialog:

```ts
let confirming = false

const App = () => div(Page(), div({ className: "overlay" }, region({ id: "overlay" })))

// deep inside Page()
const DeleteButton = () =>
  div(
    button("Delete", { onClick: () => { confirming = true; update() } }),
    when(() => confirming,
      into("overlay", dialog({ open: true },
        p("Delete this item?"),
        button("Cancel", { onClick: () => { confirming = false; update() } }),
      )),
    ),
  )
```

Toasts from `list()` rows — each row is a view, a stacked region shows them in
order, and removing the item removes its toast:

```ts
const toasts: { text: string }[] = []

div(
  div({ className: "toasts" }, region({ id: "toasts", type: "stack" })),
  list(() => toasts, (toast) =>
    into("toasts", div(toast.text, button("×", { onClick: () => {
      toasts.splice(toasts.indexOf(toast), 1); update()
    } }))),
  ),
)
```

A heading owned by the layout and named by the page — with `"latest"` the
newest view wins, and a page without an `into("title", …)` leaves the `empty`
text:

```ts
const Layout = () =>
  div(
    h1(region({ id: "title", empty: "My app" })),
    when(() => page === "home", Home()).else(Settings()),
  )

const Settings = () => div(into("title", "Settings"), form(/* … */))
```

Dynamic values inside a view — `into()` content is ordinary Nuclo content, so
its functions refresh on `update()` wherever the region is:

```ts
header(region({ id: "status" }))
// …
into("status", () => `${selected.size} selected`)
```

A region that comes and goes — the view is written once; it waits while the
user is signed out, shows when the region is built, and waits again when it
goes:

```ts
div(
  when(() => user !== null, main(region({ id: "main" }))).else(LoginForm()),
  into("main", Dashboard()),
)
```

A view with its own region — the editor brings a `tabs` region with it, each
tab fills it, and the region leaves with the editor:

```ts
const Editor = () =>
  into("main",
    div(nav(/* tab buttons */), section(region({ id: "tabs" }))),
    when(() => tab === "code", into("tabs", textarea()))
      .else(into("tabs", iframe({ src: "/preview" }))),
  )
```

Regions survive SSR — each view claims the server's nodes on hydration rather
than rebuilding them.

#### Events

Attach strongly typed handlers directly as camel-cased `on*` attribute props such as `onClick`, `onInput`, and `onChange`. The event and `currentTarget` types are inferred from the attribute and element:

```ts
button('Remove', { className: 'remove', onClick: () => doDelete(row.id) })
```

This is the preferred way to wire up events — it reads naturally inside object literals (e.g. row templates in a `list()`).

Inside a `list()` with two or more items, rows rendered from one template usually keep their `on*` handlers off their elements, so a thousand rows don't cost thousands of handlers: one capture listener per event type on the list's parent element finds the handlers an event will reach, and each one runs from a listener the event meets on the handler's own element. `this`, `event.currentTarget`, `event.eventPhase`, `stopPropagation()`, a thrown error, `return false` and the order against listeners on other elements work as they do for the element's own handler. What differs:

- on its own element, the handler runs after the listeners app code added to that element, so `stopImmediatePropagation()` in one of them stops it too;
- `el.onclick` reads `null` on those elements, and setting it to `null` does not take the handler off; a function set there runs instead of the handler until `el.onclick` is `null` again (to turn a handler off, have it check a flag in your state: `update()` doesn't change the handlers of a row it keeps);
- a handler's element is found by its place in the row: for the element and for each of its parents below the row, the tag and the position among siblings with that tag. Moving, adding or removing an element by hand can change these places, also for everything inside an element whose place changed, and each element gets the handler of the place it then holds, in its own row or in another one; an element moved out of the rows gets none, and a row that is no longer a direct child of the element holding the list's comment markers runs none of its own (a list whose nodes your code wrapped in an element inside the list's parent element keeps its handlers; the rows of one moved out of that parent element run none of the handlers they keep off their elements until they are put back, though `update()` still updates them if they stay in the document);
- a template row's attributes can come out of `outerHTML` in another order than those of the same row built on its own.

Until the list first has two items, rows are built the normal way, with the handlers on their elements, so a `list()` that only ever has one item (like a parent page's `outlet()` in nuclo-router) never delegates; `router.outlet()` has one row per open layer, so the page of a layer opened with `push()` can. From then on, so can a later page with the same structure as that page, even a base page that `go()` or a link shows as the outlet's only row, until the outlet builds a page of another structure. A row of another structure, or an item the renderer returns `null` for, turns the template off: from there on, rows are built the normal way, with the handlers on their elements, until `forceUpdate()` rebuilds the list. A row keeps all its handlers on its own elements if it has a `when()`, an `on()` modifier, a handler for an event its element has no property for (such as `onMyEvent`), or a touch, wheel or `webkit`-prefixed handler. So do rows that `hydrate()` claims, rows that `forceUpdate()` rebuilds in place, and the rows of a list built straight into a `DocumentFragment` other than a shadow root.

Use the `on(event, handler, options?)` helper instead when you need multiple listeners for the same event type on one element, or want to pass listener `options` such as `{ passive: true }`:

```ts
button('Click me',
  on('click', trackClick),
  on('click', logClick, { passive: true })
)
```

Standard names are inferred from the common HTML, media, video, and body event maps. Custom events can provide their event type explicitly with `on<"app:ready", CustomEvent<Detail>>(...)`.

#### Lifecycle (`onMount` / `onDestroy`)

Run code once an element is created and connected to the document, and once it's removed — as an `onMount`/`onDestroy` attribute pair (same object-literal style as events) or via `on("mount", ...)`/`on("destroy", ...)`:

```ts
div({
  onMount(el) {
    const id = setInterval(() => tick(el), 1000);
    return () => clearInterval(id); // ran on destroy, like onDestroy
  },
  onDestroy(el) {
    analytics.track('closed', el.id);
  },
})
```

`onMount` may return a cleanup function (no arguments) — it's called on destroy exactly like a separate `onDestroy` would be, so a subscription started in `onMount` can be released right next to where it's opened.

Because nuclo builds a tree off-document before attaching it in one shot, `onMount` can't fire the instant the element is built — it's queued and fires once `render()`/`hydrate()`/`update()` finishes inserting that element, with it already connected. `onDestroy` fires when nuclo removes the element itself (a `list()` row is removed, a `when()` branch switches, or `forceUpdate()` drops it). If you remove an element yourself — a raw `node.remove()` or `innerHTML = ''` — its `onDestroy` and cleanups never run, and timers keep running. To tear down an app with cleanup, wrap it in `when()` and switch the condition off. Nuclo's own bookkeeping doesn't keep a removed element alive — no manual cleanup registry to manage — with two exceptions: a `list()` row you remove by hand stays in the list's records until its item leaves the list, and when a listener stops an event before it reaches a row's delegated handler, the list keeps that row until its next delegated event (or until the list goes).

#### `scope(...ids)`

Registers an element as a named update root, so `update("id")` re-runs only the dynamic bindings contained within it instead of the whole page:

```ts
div(
  scope('cart'),
  span(() => `Items: ${cartItems.length}`)
)

cartItems.push(nextItem);
update('cart'); // only updates runtimes inside the "cart" scope
```

#### `forceUpdate()`

`update()` only runs dynamic values. Static values, such as the text in `h1(labels[lang].title)`, are fixed when the tree is built. `forceUpdate()` calls the components again and patches the live DOM to match, static values included. Use it for rare, app-wide changes, such as switching the language:

```ts
lang = 'pt';
forceUpdate(); // rebuilds every element root rendered with render(App) or hydrate(App)
```

Roots rendered with `render(App())` are skipped, so pass the component. A root that is not in the document when a bare `forceUpdate()` runs is skipped, and later bare calls skip it too, even after you attach it. On the server, `forceUpdate()` does nothing.

`forceUpdate(App(), parent)` rebuilds one tree in place. Its walk starts at the root `render()` or `hydrate()` left in the parent, so nodes around it (a `<script>`, a header) are left alone, and a root whose tag changed is replaced in place. With several roots in one parent it can only tell them apart by tag: it starts at the first root with the new root's tag, or at the first root if none has that tag, so it can rebuild or replace the wrong root; rebuild such roots with bare `forceUpdate()`, or give each one its own parent. The explicit form never registers a root or moves a registration. A root from `render(App)` or `hydrate(App)` that keeps its tag stays registered, so a bare `forceUpdate()` rebuilds it from `App` again. A root whose tag changed is replaced by one that is not registered, so a bare `forceUpdate()` stops rebuilding that tree. A tree that is not a tag builder's own result, such as a `when()`, `list()`, `region()` or `into()` root or a `NodeModFn` you wrote (even one that calls `div()`), and a parent with no root of `render()` or `hydrate()`, such as server markup not hydrated yet, are walked from the parent's first child that is not whitespace. As with `hydrate()`, the tree must come first there: if another node comes first, even a `<script>`, the new tree is built at that node (replacing it if the root is an element) and the old tree stays, so the app appears twice. If that node is another root of the same kind, such as a second `when()` root in the same parent, the new tree takes it over and that root is lost, so give each such root its own parent. For an `into()` root, any other node is left alone, but the new content stays in the region only until the next `update()`, which removes it. Bare `forceUpdate()` skips a `when()`, `list()`, `region()` or `into()` root from `render(App)` or `hydrate(App)`: they register only element roots. `hydrate()` and `forceUpdate()` don't write `src` (except on `<img>`), `srcdoc`, an `<object>`'s `data`, an SVG attribute or an attribute with no DOM property of that name (`data-*`, `aria-*`) again when it already holds the same value, so a reused `<iframe>`/`<video>` whose `src` did not change is not reloaded, and a handler that `hydrate()` gives such an element (an `<iframe>`'s `onLoad`, a `<video>`'s `onLoadedData`) runs only for events that fire after it; `forceUpdate()` matches children in order, by tag, so if the new build drops an earlier sibling of the element or of one of its ancestors, or changes that sibling's tag, the element usually loads again. Other properties, such as `title` or `value`, are written again, and an `<img>` `src` is still set again, which re-fires its `load` event.

### Tag Builders

All HTML and SVG tags are available globally:

```ts
div(), span(), button(), input(), h1(), p(), ul(), li()
svgSvg(), circleSvg(), pathSvg(), rectSvg(), gSvg()
// ... 175 HTML and SVG builders total
```

Builders are plain globals installed when nuclo loads. They take precedence over the browser's named access for an element whose `id` or `name` matches a tag (`<div id="main">`, `<form name="search">`), so `main()` and `search()` are always builders; reach such elements through the document (`document.getElementById('main')` for one found by its `id`, `document.getElementsByName('search')[0]` for one found by its `name`). `var_` is the same builder as `globalThis.var`.

### Attributes

Pass attributes as objects:

```ts
div('Hello', {
  className: 'container',
  id: 'main',
  'data-test': 'value',
  style: { color: 'red', fontSize: '16px' }
})
```

Dynamic attributes use functions:

```ts
div({
  className: () => isActive ? 'active' : '',
  disabled: () => !isValid,
  style: () => ({ opacity: isVisible ? 1 : 0 })
})
```

### Styling

Nuclo includes a block-based CSS-in-TS engine. `css()` is available globally after `import 'nuclo'`. For theming and responsive breakpoints use `createCss()`:

```ts
import 'nuclo';

const { css } = createCss({
  colors: { primary: '#14b8a6' },
  screens: { md: '(min-width: 768px)' },
});

const card = css({
  p: 16,
  rounded: 8,
  md: { p: 24 },
  hover: { borderColor: 'primary' },
});

const el = div(card, 'Hello');
```

`css()` returns an object with a `className` key that can be passed directly to any tag builder. Global styles and keyframe animations use `globalStyle()` and `keyframes()`.

Every distinct declaration block `css()` ever compiles mints a class that lives for the life of the process (only a manual test reset clears it) — this is what lets identical styles dedupe globally, but it means `css()` is for a bounded design-token vocabulary, not per-instance dynamic values. For data that varies per element instance (a user's chosen color, a computed position), use the `style` prop instead of routing it through `css({ raw: {...} })`.

`getCssText()` and `resetStyles()` are named exports. `resetStyles()` is a test helper that removes every rule and the `#nuclo-styles` element. Do not call it in an app or on a server.

**Apps that never style.** If your app calls none of `createCss`, `css`, `cx`, `variants`, `keyframes` or `globalStyle`, define `__NUCLO_STYLE__` as `false` when bundling: `define: { __NUCLO_STYLE__: false }` in `vite.config.ts`, or `esbuild src/main.ts --bundle --minify --define:__NUCLO_STYLE__=false`. The style globals are then not installed and the style engine tree-shakes out: about 12 KB minified / 4.5 KB gzip for an app that only does `import 'nuclo'`. Named imports such as `import { css } from 'nuclo'` still work; a global `css()` call throws a `ReferenceError`, even though the global types still declare it.

#### Composing with `cx()`

`cx()` composes styles with exact, last-wins conflict resolution. When two generated classes target the same selector context, their declaration blocks are merged and the later value wins per property. It accepts results, raw class strings, falsy values, and nested arrays:

```ts
cx(base, isActive && activeStyle);          // conditional
cx([base, isActive && activeStyle], extra); // arrays are flattened
```

#### Typed variants with `variants()`

`variants()` turns a base style plus named variant groups into a strongly-typed recipe. Variant names and values are inferred, so selecting an unknown one is a compile error, and `true`/`false` value groups are selected with real booleans. Each selected combination is merged, compiled once, and cached for subsequent calls.

```ts
import 'nuclo';

const { variants } = createCss({
  colors: { primary: '#6366f1', danger: '#ef4444' },
});

const button = variants({
  base: { rounded: 8, weight: 600, cursor: 'pointer' },
  variants: {
    intent: {
      primary: { bg: 'primary', color: '#fff' },
      danger:  { bg: 'danger',  color: '#fff' },
    },
    size: {
      sm: { px: 10, py: 6,  text: 14 },
      lg: { px: 18, py: 12, text: 16 },
    },
    block: { true: { display: 'block', w: '100%' } },
  },
  defaultVariants: { intent: 'primary', size: 'sm' },
  compoundVariants: [
    { intent: 'danger', size: 'lg', css: { weight: 700 } },
  ],
});

div(button({ intent: 'danger', size: 'lg' }), 'Delete'); // StyleResult — drop-in attributes
div(button(), 'Save');                                    // uses defaultVariants

button({ intent: 'ghost' }); // ✗ compile error: "ghost" is not a defined intent
```

The result is a `StyleResult`, so it drops straight into any tag builder or composes further with `cx(button({ size: 'lg' }), extraClass)`.

### Server-Side Rendering

Import `nuclo/polyfill` before `nuclo` in your Node.js server entry, then use `renderToString()` and `getCssText()` from `nuclo/ssr`:

```ts
import 'nuclo/polyfill';
import 'nuclo';
import { renderToString, getCssText } from 'nuclo/ssr';
import { App } from './app.ts';

const html = renderToString(App);

const page = `<!doctype html><html><head><style id="nuclo-styles">${getCssText()}</style></head>
<body><div id="app">${html}</div></body></html>`;
```

`getCssText()` can go inside a `<style>` element: a `</style` inside a rule gets a backslash before the slash, which CSS reads as the same text, so the output can't close the element early. Nothing else is escaped, so never put untrusted input into style values.

Keep `id="nuclo-styles"` on the style tag — the client reuses that element and adds only new rules. Without the id, the client injects a second stylesheet with every rule again.

On the client, call `hydrate(App, document.getElementById('app')!)` instead of `render()` to attach Nuclo runtimes to the existing markup without re-creating DOM nodes. Don't strip HTML comments from the server output — `hydrate()` needs the `<!-- text-N -->` markers.

`nuclo/ssr` also exports `renderManyToString(inputs)` for rendering a batch of trees at once, and `renderToStringWithContainer(input, containerTag?, containerAttrs?)` to wrap the output in a container element without a second serialization pass.

### Nuclo Logo

`nuclo/nuclo-logo` draws the Nuclo logo (mark and name) as an `<svg>`, the way nuclo.dev does. It's a separate entry, so apps that don't import it don't ship it:

```ts
import 'nuclo';
import nucloLogo from 'nuclo/nuclo-logo';

render(() => header(nucloLogo({ height: 48 }, { className: 'brand' })), document.body);
```

`height` is in px (default `32`). The name takes the text color. It draws itself once on mount; pass `animate: false`, or prefer reduced motion, to get the finished logo straight away. Extra modifiers after the options go on the `<svg>`.

---

## Best Practices

### Batch Updates

Make multiple changes, then update once:

```ts
// Efficient: One update for all changes
items.push(item1);
items.push(item2);
items.sort();
update();

// Works but inefficient: Multiple updates
items.push(item1);
update();
items.push(item2);
update();
```

### Object Identity for Lists

Lists track items by reference. Mutate objects in place:

```ts
// Good: Mutate the object
todos[0].done = true;
update();

// Avoid: Creates new object, DOM element recreated
todos[0] = { ...todos[0], done: true };
update();
```

### Use `.else()` for Clarity

Even if not initially needed:

```ts
when(() => isLoading,
  div('Loading...')
).else(
  div('Ready')  // Clear intent
)
```

---

## Advanced Patterns

### Nested Structures

Combine `when` and `list`:

```ts
when(() => user.isLoggedIn,
  div(
    h1(() => `Welcome, ${user.name}`),
    list(() => user.notifications, n =>
      div(n.message, { className: () => n.read ? 'read' : 'unread' })
    )
  )
).else(
  div('Please log in')
)
```

### Component-like Functions

```ts
function UserCard(user: User) {
  return div(
    { className: 'user-card' },
    img({ src: user.avatar }),
    h3(user.name),
    p(user.bio)
  );
}

list(() => users, user => UserCard(user))
```

### Computed Values

```ts
function activeCount() {
  return todos.filter(t => !t.done).length;
}

div(
  () => `${activeCount()} remaining`
)
```

---

## Performance

- **No virtual DOM diffing** – Direct DOM manipulation for maximum efficiency
- **Fine-grained updates** – Only updates what changed, nothing more
- **Element reuse** – Lists intelligently reuse DOM elements when items move
- **Branch preservation** – Conditional branches persist until conditions change

For high-frequency updates (animations, game loops), batch mutations before calling `update()`.

---

## Debugging

### Inspect Markers

Open DevTools to see comment markers that help you understand the structure:

```html
<!-- when-start-1 -->
<div>Content</div>
<!-- when-end -->

<!-- list-start-2 -->
<div>Item 1</div>
<div>Item 2</div>
<!-- list-end -->
```

These markers identify conditional and list boundaries in the DOM.

### Common Issues

**Content not updating?**
- Ensure you're calling `update()` after state changes
- Verify your dynamic functions are returning the expected values — functions that return `null`/`undefined` render as empty text and fill in on the next `update()`

**List items not reusing elements?**
- Keep object references stable (mutate instead of replacing)
- Avoid creating new objects when updating properties

### Gotchas

**Parameter count decides what a function modifier means.**
A modifier with **zero declared parameters** is treated as dynamic text (or a dynamic `cx()` className) and is called with no arguments. A modifier with **one or more declared parameters** is a node-modifier function receiving `(element, index)`. Default and rest parameters don't count as declared parameters (`fn.length` is 0), so these are all treated as *dynamic text*, not node modifiers:

```ts
div((el = fallback) => el.id);   // dynamic text — el is undefined!
div((...args) => args[0]);       // dynamic text — args is empty!
div((el) => el.id = "x");        // node modifier — el is the element ✓
```

If a modifier needs the element, declare it as a plain required parameter.

**Detached nodes stop updating.**
Registered state-dependent values (text, attributes, `list()`, `when()`) are pruned for any node that is disconnected from the DOM when `update()` runs. Re-attaching the node later does **not** restore them. Keep-alive and portal-style patterns should rebuild content after re-attaching instead of moving live subtrees between updates.

---

## Documentation

Full documentation is available at [https://nuclo.dev/](https://nuclo.dev/)

- [Getting Started](https://nuclo.dev/en/docs#quick-start)
- [API Reference](https://nuclo.dev/en/docs#api-index)
- [Examples](https://nuclo.dev/en/examples)

---

## Author

Created by **Danilo Celestino de Castro**

- GitHub: [@dan2dev](https://github.com/dan2dev)
- Twitter: [@dan2dev](https://twitter.com/dan2dev)

---

## License

MIT License - see [LICENSE.md](LICENSE.md) for details.

This library is free and open source. When using nuclo, please include attribution in your documentation or application.

**TL;DR:** Use it freely, give credit where it's due!
