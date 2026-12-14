// docs.ts: the documentation, in English. Each section's text is HTML written with the
// blocks helpers; the live parts (render, apiSig) are wired here and shared by every
// locale. pt/docs.ts and es/docs.ts carry the same groups and section ids with their
// title, content and afterContent translated (see DocGroupText in pages/docs/content.ts).
import { code, sh, sig, QuickStartTabs, CREATE_COMMANDS } from "../../pages/docs/blocks.ts";
import { API_DEMOS, Live } from "../../components/api-demos.ts";
import { NUCLO_ROUTER_GZIP_KB } from "../../generated/nuclo-stats.ts";
import type { DocGroup } from "../../pages/docs/content.ts";

export const GROUPS: DocGroup[] = [
  // ── Introduction ─────────────────────────────────────────────────────────
  {
    title: "Introduction",
    sections: [
      {
        id: "overview",
        title: "Overview",
        content: `
      <p>Nuclo is a small DOM library for TypeScript. You build the page with plain functions such as <code>div()</code> and <code>button()</code>, keep state in ordinary variables, and call <code>update()</code> when the page should change.</p>
      <p>Nuclo has no virtual DOM, no compiler, no proxies and no signals.</p>
      ${code("main.ts", `
import 'nuclo'

let count = 0

const App = () =>
  div(
    h1(() => \`Count: \${count}\`),
    button('Add one', { onClick: () => { count++; update() } }),
  )

render(App, document.getElementById('app')!)
`)}
      <div class="docs-callout"><strong>Status: alpha.</strong> Nuclo has not reached 1.0, so its API can still change between releases. Pin the version you install and test your app before you upgrade.</div>
      <h3>The mental model</h3>
      <ol>
        <li>Build the UI with tag builders.</li>
        <li>Pass a function for every value that depends on state.</li>
        <li>Change state with plain JavaScript.</li>
        <li>Call <code>update()</code>. Nuclo runs the functions again and patches the DOM.</li>
      </ol>
      <p>Changing a variable does not touch the DOM. The page changes only when you call <code>update()</code>.</p>
    `,
      },
      {
        id: "quick-start",
        title: "Quick Start",
        content: `
      <p><code>create-nuclo</code> scaffolds a Vite and TypeScript project that is ready for Nuclo:</p>
    `,
        render: QuickStartTabs,
        renderText: sh(...Object.values(CREATE_COMMANDS)),
        afterContent: `
      <p>It asks for a project name. To skip the prompt, pass the name and flags. With npm, put <code>--</code> before the flags:</p>
      ${sh("npm create nuclo@latest my-app -- --template basic --yes")}
      <p>Then install and start the dev server:</p>
      ${sh("cd my-app", "npm install", "npm run dev")}
      <h3>Options</h3>
      <ul>
        <li><code>[project-name]</code>: the target folder. The default is <code>nuclo-app</code>.</li>
        <li><code>-t, --template &lt;name&gt;</code>: the template to copy. Only <code>basic</code> exists today.</li>
        <li><code>-y, --yes</code>: never prompt, use the defaults.</li>
        <li><code>-f, --force</code>: write into a folder that is not empty.</li>
        <li><code>-h, --help</code>: print the help.</li>
      </ul>
    `,
      },
      {
        id: "installation",
        title: "Installation & Imports",
        content: `
      <p>To add Nuclo to an existing project:</p>
      ${sh("npm install nuclo")}
      <p>Or use <code>pnpm add nuclo</code>, <code>yarn add nuclo</code> or <code>bun add nuclo</code>. Nuclo has no dependencies.</p>
      <p>Routing is not part of the core package. It ships separately as <a href="#router-overview"><code>nuclo-router</code></a>, which you install next to <code>nuclo</code> when you need it.</p>
      <h3>Globals</h3>
      <p><code>import 'nuclo'</code> puts these on <code>globalThis</code>:</p>
      <ul>
        <li><strong>175 tag builders</strong>: 112 for HTML (<code>div</code>, <code>span</code>, <code>button</code>, …) and 63 for SVG, with an <code>Svg</code> suffix (<code>svgSvg</code>, <code>pathSvg</code>, …). See <a href="#tag-builders">Tag Builders</a>.</li>
        <li><strong>16 helpers</strong>: <code>update</code>, <code>scope</code>, <code>when</code>, <code>list</code>, <code>region</code>, <code>into</code>, <code>on</code>, <code>render</code>, <code>hydrate</code>, <code>forceUpdate</code>, <code>css</code>, <code>cx</code>, <code>createCss</code>, <code>variants</code>, <code>keyframes</code> and <code>globalStyle</code>.</li>
      </ul>
      <p>The import must run before any code that calls a builder. ES modules run in import order, so this fails:</p>
      ${code("main.ts", `
import { App } from './app' // app.ts calls div() → ReferenceError: div is not defined
import 'nuclo'
`)}
      <p>Put <code>import 'nuclo'</code> first in your entry file, or import it in every file that uses the globals.</p>
      <h3>Named imports</h3>
      <p>The helpers are also named exports. They are the same functions as the globals. <code>getCssText()</code> and <code>resetStyles()</code> are named exports only. Tag builders are globals only, so <code>import { div } from 'nuclo'</code> does not work.</p>
      ${code("main.ts", `
import { render, update, getCssText } from 'nuclo'
`)}
      <h3>Entry points</h3>
      <ul>
        <li><code>nuclo</code>: registers the globals and exports the 16 helpers plus <code>getCssText</code> and <code>resetStyles</code>.</li>
        <li><code>nuclo/ssr</code>: <code>renderToString</code>, <code>renderManyToString</code>, <code>renderToStringWithContainer</code> and <code>getCssText</code>. See <a href="#api-ssr">Server Rendering</a>.</li>
        <li><code>nuclo/polyfill</code>: a small DOM for Node and Bun. See <a href="#api-polyfill">nuclo/polyfill</a>.</li>
        <li><code>nuclo/types</code>: types only. See <a href="#typescript-setup">TypeScript</a>.</li>
      </ul>
    `,
      },
      {
        id: "typescript-setup",
        title: "TypeScript",
        content: `
      <p>Nuclo ships its own types. You need two things:</p>
      <ul>
        <li><code>"moduleResolution": "bundler"</code>. <code>node16</code> and <code>nodenext</code> are not supported yet.</li>
        <li>The <code>DOM</code> lib. TypeScript includes it by default when you do not set <code>lib</code>.</li>
      </ul>
      <p>If any file in the project imports <code>'nuclo'</code>, every file sees the global types. You need nothing else. If no file imports it, for example in a separate tsconfig for tests, add the types yourself:</p>
      ${code("tsconfig.json", `
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "types": ["nuclo/types"]
  }
}
`)}
      <p>Or add <code>/// &lt;reference types="nuclo/types" /&gt;</code> to a <code>.d.ts</code> file.</p>
      <h3>Useful types</h3>
      <p>These types are global, so you use them without an import:</p>
      <ul>
        <li><code>NodeModFn&lt;Tag&gt;</code>: what a tag builder returns. Use it as a component's return type.</li>
        <li><code>NodeModLike&lt;Tag&gt;</code>: anything a tag builder accepts as an argument.</li>
        <li><code>ExpandedElement&lt;Tag&gt;</code>: what <code>render()</code> and <code>hydrate()</code> return.</li>
        <li><code>ElementTagName</code>: any HTML tag name.</li>
        <li><code>ExpandedElementAttributes&lt;Tag&gt;</code>: the attribute object a tag builder accepts, including <code>on*</code> handlers, <code>onMount</code> and <code>onDestroy</code>. Use it for components that pass attributes through.</li>
        <li><code>MountCallback</code> and <code>DestroyCallback</code>: <code>onMount</code> and <code>onDestroy</code> handlers.</li>
        <li><code>WhenBuilder</code>, <code>ListModifier</code>: what <code>when()</code> and <code>list()</code> return.</li>
        <li><code>RegionOptions</code>, <code>RegionType</code>: the options <code>region()</code> takes.</li>
        <li><code>StyleResult</code>, <code>Style</code>, <code>ThemeConfig</code>, <code>CssInstance</code> and the other styling types. You can also import these: <code>import type { StyleResult } from 'nuclo'</code>.</li>
      </ul>
      ${code("badge.ts", `
function Badge(text: string): NodeModFn<'span'> {
  return span(text)
}
`)}
      <p><code>ExpandedElement&lt;Tag&gt;</code> marks every DOM member as optional. Cast it when you need the full element type: <code>render(App, root) as HTMLDivElement</code>.</p>
    `,
      },
    ],
  },

  // ── Building UI ──────────────────────────────────────────────────────────
  {
    title: "Building UI",
    sections: [
      {
        id: "tag-builders",
        title: "Tag Builders",
        content: `
      <p>Every HTML tag is a global function with the same name: <code>div</code>, <code>span</code>, <code>input</code>, … The one exception is <code>&lt;var&gt;</code>, which is <code>var_</code> because <code>var</code> is a reserved word. Every SVG tag has an <code>Svg</code> suffix: <code>svgSvg</code>, <code>pathSvg</code>, <code>circleSvg</code>, …</p>
      <p>Calling a tag builder does not create an element yet. <code>div('Hi')</code> returns a <strong>builder</strong>: a function that creates the element later. Nuclo calls it when you mount it with <code>render()</code> or place it inside another builder, <code>when()</code> or <code>list()</code>. Each use creates a new element.</p>
      ${code("card.ts", `
let name = 'Ada'

const Card = () =>
  div(
    { id: 'card', className: 'card' },
    h2('Profile'),
    p(() => \`Hello, \${name}\`),
    button('Rename', { onClick: () => { name = 'Grace'; update() } }),
  )

render(Card, document.body)
`)}
    `,
        render: () => Live("tag-builders"),
        afterContent: `
      <h3>Arguments</h3>
      <p>A builder takes any number of arguments and applies them from left to right:</p>
      <ul>
        <li><strong>string, number, bigint</strong>: a text node.</li>
        <li><strong><code>() =&gt; value</code></strong>: text that changes on <code>update()</code>. See <a href="#dynamic-functions">Dynamic Values</a>.</li>
        <li><strong><code>null</code>, <code>undefined</code></strong>: skipped.</li>
        <li><strong><code>true</code>, <code>false</code></strong>: rendered as the text "true" or "false". Use <code>when()</code> for conditions.</li>
        <li><strong>A plain object</strong>: attributes. See <a href="#attributes">Attributes</a>.</li>
        <li><strong>A <code>css()</code>, <code>cx()</code> or <code>variants()</code> result</strong>: adds its classes.</li>
        <li><strong><code>on(...)</code></strong>: an event listener or lifecycle hook.</li>
        <li><strong>Another builder, <code>when()</code> or <code>list()</code></strong>: a child.</li>
        <li><strong>A DOM <code>Node</code></strong>: appended as it is.</li>
        <li><strong><code>(el, index) =&gt; …</code></strong>: a custom modifier. See below.</li>
      </ul>
      <h3>Gotchas</h3>
      <ul>
        <li><code>div(isAdmin &amp;&amp; span('Admin'))</code> renders the text "false". Write <code>div(when(() =&gt; isAdmin, span('Admin')))</code>.</li>
        <li>Arrays are not children. Spread them: <code>ul(...names.map((n) =&gt; li(n)))</code>. For lists that change, use <code>list()</code>.</li>
        <li>A local variable with a tag name hides the builder. Inside <code>function Row(label: string)</code>, <code>label(...)</code> is not callable. Rename locals such as <code>label</code>, <code>title</code>, <code>data</code>, <code>p</code>, <code>a</code> and <code>i</code>.</li>
        <li>Browsers expose every element that has an <code>id</code> as a global variable. The builders take precedence: with <code>&lt;main id="main"&gt;</code> on the page, <code>main(...)</code> is still the builder. Reach that element with <code>document.getElementById('main')</code>.</li>
      </ul>
      <h3>Custom modifiers</h3>
      <p>A function that declares at least one parameter runs once, in argument order, while the element is being built. Its first argument is the element. The second is an internal index, so do not rely on it. If it returns a string or number, that becomes text. A <code>Node</code> is appended. An object is applied as attributes.</p>
      ${code("example.ts", `
const field = input((el) => {
  el.autocomplete = 'off'
})
`)}
      <h3>Getting the element</h3>
      <p><code>render()</code> returns the root element. Inside a tree, use <code>on("mount", (el) =&gt; …)</code> or a custom modifier. You can also call the builder function yourself to create a detached element:</p>
      ${code("example.ts", `
const el = div('Hello')() as HTMLDivElement
document.body.append(el)
`)}
      <p>Attach it before the next <code>update()</code>. A node that is not in the document when <code>update()</code> runs stops updating for good.</p>
      <h3>SVG</h3>
      <p>SVG builders take the same arguments. Nuclo sets every SVG attribute with <code>setAttribute</code>, so names such as <code>"stroke-width"</code> work as written.</p>
      ${code("icon.ts", `
const Icon = () =>
  svgSvg(
    { viewBox: '0 0 24 24', width: 24, height: 24, className: 'icon' },
    circleSvg({ cx: 12, cy: 12, r: 10, fill: 'currentColor' }),
  )
`)}
      <h3>All builders</h3>
      <p><strong>HTML:</strong> a abbr address area article aside audio b base bdi bdo blockquote body br button canvas caption cite code col colgroup data datalist dd del details dfn dialog div dl dt em embed fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hgroup hr html i iframe img input ins kbd label legend li link main map mark menu meta meter nav noscript object ol optgroup option output p picture pre progress q rp rt ruby s samp script search section select slot small source span strong style sub summary sup table tbody td template textarea tfoot th thead time title tr track u ul var_ video wbr</p>
      <p><strong>SVG:</strong> aSvg animateSvg animateMotionSvg animateTransformSvg circleSvg clipPathSvg defsSvg descSvg ellipseSvg feBlendSvg feColorMatrixSvg feComponentTransferSvg feCompositeSvg feConvolveMatrixSvg feDiffuseLightingSvg feDisplacementMapSvg feDistantLightSvg feDropShadowSvg feFloodSvg feFuncASvg feFuncBSvg feFuncGSvg feFuncRSvg feGaussianBlurSvg feImageSvg feMergeSvg feMergeNodeSvg feMorphologySvg feOffsetSvg fePointLightSvg feSpecularLightingSvg feSpotLightSvg feTileSvg feTurbulenceSvg filterSvg foreignObjectSvg gSvg imageSvg lineSvg linearGradientSvg markerSvg maskSvg metadataSvg mpathSvg pathSvg patternSvg polygonSvg polylineSvg radialGradientSvg rectSvg scriptSvg setSvg stopSvg styleSvg svgSvg switchSvg symbolSvg textSvg textPathSvg titleSvg tspanSvg useSvg viewSvg</p>
    `,
      },
      {
        id: "components",
        title: "Components",
        content: `
      <p>A component is a plain function that returns a builder, such as <code>button(...)</code>. There is no component API. Nothing is created until you render it or place it in a tree.</p>
      ${code("counter.ts", `
function Counter(label: string) {
  let count = 0 // one per call
  return button(() => \`\${label}: \${count}\`, {
    onClick: () => { count++; update() },
  })
}

render(() => div(Counter('A'), Counter('B')))
`)}
    `,
        render: () => Live("components"),
        afterContent: `
      <p>State declared inside the function belongs to that instance. State declared outside is shared by every instance. <code>forceUpdate()</code> calls components again, which resets the state declared inside them.</p>
      <p>Children are just arguments:</p>
      ${code("card.ts", `
function Card(heading: string, ...children: NodeModLike<'div'>[]) {
  return div({ className: 'card' }, h2(heading), ...children)
}

render(() => Card('Hi', p('one'), p('two')))
`)}
    `,
      },
      {
        id: "attributes",
        title: "Attributes",
        content: `
      <p>Pass a plain object to set attributes. You can pass several objects. For the same key, the later value wins, except <code>className</code> and <code>style</code>, which merge. A value can be static, or a function with no parameters that runs again on every <code>update()</code>.</p>
      ${code("example.ts", `
let busy = false

const save = button(
  { type: 'submit', disabled: () => busy, 'aria-busy': () => String(busy), 'data-id': 42 },
  'Save',
)
`)}
    `,
        render: () => Live("attributes"),
        afterContent: `
      <h3>How a value is set</h3>
      <ul>
        <li>If the HTML element has a property with that name (<code>value</code>, <code>checked</code>, <code>disabled</code>, <code>htmlFor</code>, <code>tabIndex</code>, …), Nuclo sets the property. Otherwise it calls <code>setAttribute(key, String(value))</code>, for example for <code>"aria-*"</code> and <code>"data-*"</code>.</li>
        <li>On SVG elements, Nuclo always calls <code>setAttribute</code>.</li>
        <li><code>null</code> and <code>undefined</code> are skipped. A dynamic value that returns <code>null</code> or <code>undefined</code> keeps the old value. To clear a value, return <code>""</code>, or <code>false</code> for a boolean property.</li>
        <li>Booleans work for DOM boolean properties, such as <code>disabled</code> on a button, <code>checked</code>, <code>hidden</code> and <code>required</code>. Anywhere else, <code>true</code> and <code>false</code> are written as the strings "true" and "false".</li>
        <li>Use <code>"data-*"</code> keys. <code>dataset</code> is not supported.</li>
        <li><code>innerHTML</code> is not escaped, and server rendering does not output it. Avoid it.</li>
      </ul>
      <h3>Classes</h3>
      <p>Use <code>className</code>. Static class strings, <code>css()</code> results and a dynamic <code>className</code> all merge. A dynamic <code>className</code> keeps the static classes, and when it returns <code>""</code> only the static classes remain.</p>
      ${code("example.ts", `
let active = false
const base = css({ p: 8 })

const item = li(base, { className: 'item' }, { className: () => (active ? 'active' : '') }, 'Home')
// class="<base> item", then "<base> item active" after active = true; update()
`)}
      <p>Do not use the <code>class</code> key on HTML elements. It sets the raw attribute and replaces every class applied before it, including <code>css()</code> classes.</p>
      <h3>Inline styles</h3>
      <p><code>style</code> takes an object with camelCase keys, or a function that returns one.</p>
      ${code("example.ts", `
let progress = 30

const bar = div({ style: () => ({ width: \`\${progress}%\`, backgroundColor: 'teal' }) })
`)}
      <ul>
        <li>Nuclo adds no units. Write <code>"12px"</code>, not <code>12</code>. Unitless properties such as <code>opacity</code> and <code>zIndex</code> accept numbers.</li>
        <li><code>""</code>, <code>null</code> and <code>undefined</code> clear a property.</li>
        <li>A dynamic style sets only the keys it returns. A key it stops returning keeps its old value, so return <code>""</code> to clear it.</li>
        <li>Style strings (<code>"color: red"</code>) and custom properties (<code>"--gap"</code>) are not supported. Use <code>css()</code> instead. It takes custom properties through <a href="#style-objects"><code>raw</code></a>.</li>
      </ul>
    `,
      },
      {
        id: "events",
        title: "Events",
        apiTag: "fn",
        apiSig: sig(`
// DOM events such as "click". El and Ev are inferred from the tag and the event name.
function on(type: DOMEventName, listener: (this: El, e: Ev) => unknown, options?: boolean | AddEventListenerOptions): NodeModFn
// Custom events
function on<K extends string, E extends Event = Event>(type: K, listener: (this: El, e: E) => unknown, options?: boolean | AddEventListenerOptions): NodeModFn
// Lifecycle, see Lifecycle
function on(type: "mount", listener: MountCallback): NodeModFn
function on(type: "destroy", listener: DestroyCallback): NodeModFn
`),
        content: `
      <p>There are two ways to listen to events: <code>on*</code> attributes and the <code>on()</code> modifier.</p>
      <h3><code>on*</code> attributes</h3>
      <p>In an attribute object, a function under a key such as <code>onClick</code> (<code>on</code> followed by a capital letter) is an event handler, not a dynamic value.</p>
      ${code("search.ts", `
let query = ''

const search = input({
  placeholder: 'Search',
  value: () => query,
  onInput: (e) => { query = e.currentTarget.value; update() },
  onKeyDown: (e) => { if (e.key === 'Escape') { query = ''; update() } },
})
`)}
      <ul>
        <li>TypeScript infers the event type from the key and the element. <code>e.currentTarget</code> and <code>this</code> are the element.</li>
        <li>Nuclo sets the native property, so <code>onClick</code> becomes <code>el.onclick</code>. There is one handler per event: a later <code>onClick</code> replaces an earlier one. In most rows of a <code>list()</code> with two or more items, the handler is not on <code>el.onclick</code>: one capture listener per event type on the list's parent finds it, and it runs from a listener on its own element when the event gets there. See <a href="#api-list">Event handlers in rows</a>.</li>
        <li><code>onDoubleClick</code> and <code>onDblClick</code> both mean <code>dblclick</code>. Lowercase keys such as <code>onclick</code> are type errors.</li>
        <li>A name that is not a known event listens to its lowercase form: <code>onMyEvent</code> listens to <code>"myevent"</code>.</li>
        <li>Errors thrown by the handler are not caught.</li>
      </ul>
    `,
        render: () => Live("events"),
        afterContent: `
      <h3><code>on()</code></h3>
      <p><code>on()</code> returns a modifier that calls <code>addEventListener</code> on the element.</p>
      ${code("panel.ts", `
const panel = div(
  on('scroll', onScroll, { passive: true }),
  on('click', logClick),
  on('click', closeMenu),
)
`)}
      <ul>
        <li>Every <code>on()</code> adds a listener. All of them run, in order.</li>
        <li><code>options</code> goes straight to <code>addEventListener</code>: <code>capture</code>, <code>once</code>, <code>passive</code>, <code>signal</code>.</li>
        <li>Pass <code>on()</code> straight to a builder and the element type is inferred: <code>input(on('input', (e) =&gt; e.currentTarget.value))</code>.</li>
        <li>If a listener throws, Nuclo logs the error with <code>console.error</code>, and the other listeners still run.</li>
        <li>Nuclo removes the listener when it removes the element. On the server, <code>on()</code> does nothing.</li>
        <li>You can reuse one <code>on()</code> value on many elements.</li>
      </ul>
      <p>For a custom event, pass the event type as a generic:</p>
      ${code("picker.ts", `
type PickEvent = CustomEvent<{ id: number }>

const picker = ul(on<'pick', PickEvent>('pick', (e) => choose(e.detail.id)))
`)}
      <h3>Which to use</h3>
      <p>Use <code>on*</code> attributes for the usual case. Use <code>on()</code> when you need more than one listener for an event, listener options, or a custom event name such as <code>"my-event"</code>.</p>
    `,
      },
      {
        id: "lifecycle",
        title: "Lifecycle",
        apiTag: "fn",
        apiSig: sig(`
// As attributes
{ onMount?: (el: El) => void | (() => void), onDestroy?: (el: El) => void }
// Or with on()
function on(type: "mount", listener: (el: El) => void | (() => void)): NodeModFn
function on(type: "destroy", listener: (el: El) => void): NodeModFn
`),
        content: `
      <p><code>onMount</code> runs once, after the element is inserted. <code>onDestroy</code> runs once, when Nuclo removes the element. Write them as attributes or with <code>on()</code>. Both forms behave the same, and the element is typed from its tag.</p>
      ${code("timer.ts", `
let seconds = 0

const Timer = () =>
  span(
    {
      onMount: () => {
        const id = setInterval(() => { seconds++; update() }, 1000)
        return () => clearInterval(id) // runs when the span is removed
      },
    },
    () => \`\${seconds}s\`,
  )

const search = input(on('mount', (el) => el.focus()))
`)}
    `,
        render: () => Live("lifecycle"),
        afterContent: `
      <h3>When they run</h3>
      <ul>
        <li><code>onMount</code> runs at the end of the <code>render()</code>, <code>hydrate()</code>, <code>update()</code> or <code>forceUpdate()</code> call that inserted the element. It never runs while the tree is being built.</li>
        <li>If <code>onMount</code> returns a function, that function runs on destroy, after the element's <code>onDestroy</code> callbacks.</li>
        <li><code>onDestroy</code> runs when Nuclo removes the element: a <code>list()</code> row is removed, a <code>when()</code> branch switches, an <code>into()</code> leaves its region, or <code>forceUpdate()</code> drops it. It runs just before removal, so the element is still in the document.</li>
      </ul>
      <h3>Raw DOM removal</h3>
      <p>If you remove an element yourself, with <code>node.remove()</code> or <code>innerHTML = ''</code>, its <code>onDestroy</code> and cleanups never run, and timers keep running. Nuclo has no <code>unmount()</code>. To tear down an app with cleanup, wrap it in <code>when()</code>:</p>
      ${code("main.ts", `
let mounted = true
render(() => div(when(() => mounted, App())), root)

mounted = false
update() // App's onDestroy hooks and cleanups run
`)}
      <h3>Order and errors</h3>
      <ul>
        <li>You can register as many hooks as you like, in either form. They run in registration order.</li>
        <li><code>onDestroy</code> always runs children first, then the parent.</li>
        <li>Elements mount in the order of their first <code>onMount</code> hook, which follows argument order, and each element runs all its hooks together. Pass a parent's hook before its children if they depend on it.</li>
        <li>A hook that throws is logged with <code>console.error</code>. The other hooks still run.</li>
        <li>The callback must return nothing or a cleanup function, so do not make it <code>async</code>. A returned Promise is never used as a cleanup. Start async work inside it: <code>{ onMount: (el) =&gt; { void load(el) } }</code>.</li>
        <li>Hooks never run on the server. On the client, they run after <code>hydrate()</code>.</li>
      </ul>
      <div class="docs-callout"><strong>Note:</strong> Hooks are not effects. They never run again when state changes. Each one runs at most once per element.</div>
    `,
      },
    ],
  },

  // ── Updates ──────────────────────────────────────────────────────────────
  {
    title: "Updates",
    sections: [
      {
        id: "explicit-updates",
        title: "Explicit Updates",
        content: `
      <p>Nuclo never updates the page on its own. Change your state, then call <code>update()</code>.</p>
      ${code("counter.ts", `
let count = 0

const Counter = () =>
  button(() => \`Clicked \${count} times\`, {
    onClick: () => { count++; update() },
  })

render(Counter)
`)}
    `,
        render: () => Live("explicit-updates"),
        afterContent: `
      <p>Change as much state as you like, then call <code>update()</code> once:</p>
      ${code("example.ts", `
let first = 'Ada'
let last = 'Lovelace'

render(() => p(() => \`\${first} \${last}\`))

first = 'Grace'
last = 'Hopper'
update() // one pass, both changes
`)}
      <p>Call <code>update()</code> from event handlers, timers, fetch callbacks or <code>onMount</code>. Do not call it from inside a dynamic value.</p>
    `,
      },
      {
        id: "dynamic-functions",
        title: "Dynamic Values",
        content: `
      <p>A function with <strong>no parameters</strong> is a <strong>dynamic value</strong>. Nuclo runs it once when it builds the element, and again on every <code>update()</code>. Use dynamic values for text children, attribute values, <code>style</code> and <code>className</code>. For children that appear, disappear or repeat, use <a href="#api-when"><code>when()</code></a> and <a href="#api-list"><code>list()</code></a>.</p>
      ${code("example.ts", `
let name = 'Alice'
let busy = false

const Profile = () =>
  div(
    h1('Welcome'),              // static
    p(() => \`Hello, \${name}\`),  // dynamic text
    button({ disabled: () => busy }, 'Save'),
  )
`)}
    `,
        render: () => Live("dynamic-functions"),
        afterContent: `
      <p>Nuclo checks the parameter count (<code>fn.length</code>). A function that declares a parameter is a <a href="#tag-builders">custom modifier</a> and runs only once. <code>(x = 0) =&gt; …</code> and <code>(...args) =&gt; …</code> have a length of 0, so they are dynamic.</p>
      <h3>Dynamic text</h3>
      <ul>
        <li>A string, number, bigint or boolean renders as <code>String(value)</code>. <code>() =&gt; ok &amp;&amp; 'Saved'</code> shows "false", so write <code>() =&gt; (ok ? 'Saved' : '')</code>.</li>
        <li><code>null</code> and <code>undefined</code> render as empty text.</li>
        <li>A <code>css()</code> or <code>cx()</code> result on the first run makes the function a dynamic class, not text. See <a href="#api-cx"><code>cx()</code></a>.</li>
        <li>A node, builder, array or plain object renders nothing, and never updates.</li>
      </ul>
      <h3>Dynamic attributes</h3>
      <ul>
        <li>Nuclo writes a value only when it differs from the last value Nuclo wrote. It does not compare against the live DOM, so if a user types into an input and your function returns the same value as before, the text they typed stays.</li>
        <li>A result of <code>null</code> or <code>undefined</code> writes nothing, so the old value stays. <code>className</code> is the exception: any falsy result removes the dynamic classes and keeps the static ones.</li>
        <li>A <code>style</code> function applies the returned object on every update.</li>
      </ul>
      <h3>Errors</h3>
      <p>If a dynamic value throws, Nuclo catches the error and the rest of the update still runs. Text becomes empty or keeps its old value, and an attribute keeps its old value. Both recover on the next <code>update()</code> that succeeds. The exception: a text function that throws on its <strong>first</strong> run stays empty for good.</p>
    `,
      },
      {
        id: "api-update",
        title: "update()",
        apiTag: "fn",
        apiSig: sig(`function update(...scopeIds: string[]): void`),
        content: `
      <p>Runs one synchronous pass over every dynamic value on the page. With ids, it only updates what is inside the elements marked with those <a href="#api-scope"><code>scope()</code></a> ids. Each pass runs these steps in order:</p>
      <ol>
        <li><code>list()</code>: reads the items again and adds, moves or removes rows.</li>
        <li><code>when()</code>: checks the conditions again. A branch is rebuilt only when a different branch becomes active.</li>
        <li>Dynamic attributes, including <code>style</code> and <code>className</code>.</li>
        <li>Dynamic text.</li>
        <li><code>onMount</code> for the elements that steps 1 and 2 inserted.</li>
      </ol>
      <ul>
        <li><strong>It runs everything.</strong> Every dynamic value runs on every call, even when its data did not change. Only the DOM write is skipped. Keep dynamic values fast and free of side effects.</li>
        <li><strong>Only nodes in the document.</strong> If a node is not in the document when <code>update()</code> runs, Nuclo stops tracking it. It never updates again, even after you attach it. This applies to <code>list()</code> and <code>when()</code> too. Render into a container that is in the document.</li>
        <li><strong>Static values never change.</strong> Plain strings and attribute values are fixed when the element is built. To rebuild them, use <a href="#api-force-update"><code>forceUpdate()</code></a>.</li>
        <li><strong>Errors.</strong> Errors are caught and logged, and the pass continues. A <code>when()</code> or <code>list()</code> function that throws runs again on the next <code>update()</code>. If it threw while rendering a branch or a row, that block stays empty until then.</li>
        <li><strong>Server.</strong> <code>update()</code> does nothing on the server.</li>
      </ul>
    `,
        render: () => Live("api-update"),
      },
      {
        id: "api-scope",
        title: "scope()",
        apiTag: "fn",
        apiSig: sig(`function scope(...ids: string[]): NodeModFn`),
        content: `
      <p>Gives the element it is passed to one or more scope ids. <code>update('id')</code> then updates only what is inside that element, including the element's own attributes.</p>
      ${code("example.ts", `
let cartItems: string[] = []
let user = 'Ada'

const App = () =>
  div(
    header(() => \`Hi, \${user}\`),
    aside(scope('cart'), span(() => \`Items: \${cartItems.length}\`)),
  )

render(App)

cartItems.push('apple')
user = 'Grace'
update('cart') // "Items: 1", the header still says "Hi, Ada"
update()       // everything, the header now says "Hi, Grace"
`)}
    `,
        render: () => Live("api-scope"),
        afterContent: `
      <ul>
        <li>An element can have several ids: <code>scope('cart', 'sidebar')</code>.</li>
        <li><code>update('a', 'b')</code> updates everything inside <code>a</code> or <code>b</code>. If several elements use the same id, all of them update.</li>
        <li>With nested scopes, <code>update('outer')</code> includes the inner scope. <code>update('inner')</code> does not touch the outer one.</li>
        <li>An id that no element in the document has updates <strong>nothing</strong> and raises no error, so check the spelling.</li>
        <li><code>scope()</code> does nothing on the server.</li>
      </ul>
    `,
      },
      {
        id: "api-when",
        title: "when()",
        apiTag: "fn",
        apiSig: sig(`
function when(condition: boolean | (() => boolean), ...content: NodeModLike[]): WhenBuilder

interface WhenBuilder {
  when(condition: boolean | (() => boolean), ...content: NodeModLike[]): WhenBuilder
  else(...content: NodeModLike[]): WhenBuilder
}
`),
        content: `
      <p>Renders content based on a condition. Nuclo checks the conditions again on every <code>update()</code>. The first true condition wins. If none is true, the <code>.else()</code> content renders. Without <code>.else()</code>, nothing renders.</p>
      ${code("status.ts", `
let status: 'loading' | 'error' | 'ready' = 'loading'

const Status = () =>
  div(
    when(() => status === 'loading', p('Loading…'))
      .when(() => status === 'error', p('Something went wrong'))
      .else(p('Ready')),
  )
`)}
    `,
        render: () => Live("api-when"),
        afterContent: `
      <h3>Conditions</h3>
      <ul>
        <li>For state, pass a function. A plain boolean is read once: <code>when(open, …)</code> never changes.</li>
        <li>In TypeScript the function must return a boolean. Write <code>() =&gt; items.length &gt; 0</code> or <code>() =&gt; user != null</code>.</li>
      </ul>
      <h3>What updates</h3>
      <ul>
        <li>While the same branch stays active, its elements are kept. Dynamic values, lists and <code>when()</code> blocks inside it keep updating.</li>
        <li>When a different branch becomes active, the old content is removed and its <code>onDestroy</code> hooks run. The new branch is built from scratch and its <code>onMount</code> hooks run. State in the old elements, such as input text or focus, is lost.</li>
      </ul>
      <h3>Branch content</h3>
      <p>Put children in a branch: text, dynamic text, builders, <code>list()</code> and nested <code>when()</code>. Pass builders such as <code>p('Hi')</code>, not DOM nodes: a DOM node stops updating after its branch hides once.</p>
      <p>Attribute objects and <code>on()</code> in a branch apply to the parent element, and they stay after the branch hides. For a conditional attribute, use a dynamic attribute: <code>{ className: () =&gt; (active ? 'active' : '') }</code>.</p>
      <h3>Chaining</h3>
      <p><code>.when()</code> and <code>.else()</code> return a new builder and do not change the original. If you call <code>.else()</code> twice, the last call wins.</p>
    `,
      },
      {
        id: "api-list",
        title: "list()",
        apiTag: "fn",
        apiSig: sig(`
function list<T>(
  items: () => readonly T[] | Iterable<T>,
  renderItem: (item: T, index: number) => ListRenderResult,
): ListModifier
`),
        content: `
      <p>Renders one row per item. On every <code>update()</code>, Nuclo calls <code>items()</code> again and matches the new items to the existing rows by identity (<code>===</code>).</p>
      ${code("fruits.ts", `
let fruits = ['Apple', 'Banana']

const Fruits = () => ul(list(() => fruits, (fruit) => li(fruit)))

render(Fruits)

fruits.push('Cherry')
update()
`)}
      <h3>How rows are matched</h3>
      <ul>
        <li>An item that is still there keeps its row. Nuclo moves the row if needed, and does not call <code>renderItem</code> again.</li>
        <li>A new item gets a new row. A removed item loses its row, and its <code>onDestroy</code> hooks run.</li>
        <li>Duplicate items each get their own row.</li>
        <li>You can change the array in place (<code>push</code>, <code>splice</code>, <code>sort</code>) or return a new array.</li>
      </ul>
      <p>A kept row is never rendered again, so use dynamic values for the fields that change:</p>
      ${code("todos.ts", `
const todos = [{ text: 'Write docs', done: false }]

const Todos = () =>
  ul(
    list(() => todos, (todo) =>
      li({ className: () => (todo.done ? 'done' : '') }, () => todo.text),
    ),
  )

render(Todos)

todos[0].done = true
update() // same <li>, its class is now "done"
`)}
      <p>Copies are new items, so replacing the array with <code>todos.map((t) =&gt; ({ ...t }))</code> rebuilds every row.</p>
    `,
        render: () => Live("api-list"),
        afterContent: `
      <h3>What <code>renderItem</code> returns</h3>
      <ul>
        <li>Return one element, such as <code>li(...)</code>, <code>tr(...)</code> or an SVG builder. Return <code>null</code> or <code>undefined</code> to skip an item. Strings, text nodes and fragments render nothing.</li>
        <li>Do not return <code>when()</code> or <code>list()</code> directly. Put them inside the row element: <code>li(todo.text, when(() =&gt; todo.done, ' ✓'))</code>.</li>
        <li>To hide items, filter in <code>items()</code>, not in <code>renderItem</code>.</li>
        <li>Keep <code>renderItem</code> free of side effects. Nuclo may call it more than once for the same item.</li>
      </ul>
      <h3>The index</h3>
      <p><code>index</code> is the item's position when its row was created. It is not updated when rows move. For the current position, use a dynamic value: <code>li(() =&gt; \`\${names.indexOf(name) + 1}. \${name}\`)</code>.</p>
      <h3>Iterables</h3>
      <p>Any iterable works: arrays, <code>Set</code>, generators and <code>map.values()</code>. Returning the same array or <code>Set</code> each time is fine. An iterator, such as a generator or <code>map.values()</code>, is used up after one pass, so create it inside <code>items()</code> on every call. Iterating a <code>Map</code> directly creates new <code>[key, value]</code> arrays each time, so every row is rebuilt. Use <code>map.values()</code> instead.</p>
      <h3>Placement</h3>
      <p>Rows appear where <code>list()</code> sits among its siblings, between two comment markers. Other children of the parent are not touched. <code>list()</code> also works inside SVG builders.</p>
      <h3>Event handlers in rows</h3>
      <p>Once a <code>list()</code> has two or more items, it builds its rows from a template when it can, and most of those rows do not keep their <code>on*</code> handlers on their elements, so a thousand rows do not cost thousands of handlers. One capture listener per event type, on the list's parent element, finds the handlers that an event will reach. Each handler then runs from a listener that the event meets on the handler's own element. <code>this</code>, <code>e.currentTarget</code>, <code>e.eventPhase</code>, <code>stopPropagation()</code>, <code>return false</code>, thrown errors and the order against listeners on other elements work as they do for the element's own handler. What differs:</p>
      <ul>
        <li>On its own element, the handler runs after the listeners your code added to that element, so <code>stopImmediatePropagation()</code> in one of them stops it too.</li>
        <li><code>el.onclick</code> reads <code>null</code>, and setting it to <code>null</code> does not remove the handler. A function set there runs instead of the handler until <code>el.onclick</code> is <code>null</code> again. To turn a handler off, have it check a flag in your state: <code>update()</code> does not change the handlers of a row it keeps.</li>
        <li>A handler's element is found by its place in the row: at each level below the row, down to the element, the tag and the position among the siblings with that tag. Moving, adding or removing an element by hand can change these places, for its later siblings with the same tag and for everything inside an element whose place changes. Each element gets the handler of the place it then holds, in its own row or in another one. For example, in rows <code>tr(td(a(...)), td(a(...)))</code>, a <code>td</code> inserted by hand in front of the cells gives the first link the second link's handler, and the second link none. An element moved out of the rows gets none, and a row that is no longer a direct child of the element holding the list's comment markers runs none of its own. A list whose nodes your code wrapped in an element inside the list's parent keeps its handlers. A list moved out of that parent runs none of the handlers its rows keep off their elements until it is put back, rows added later included, while <code>update()</code> keeps updating it if it stays in the document.</li>
        <li>A template row's attributes can come out of <code>outerHTML</code> in another order than those of the same row built on its own.</li>
      </ul>
      <p>Until the list first has two items, rows are built the normal way, with the handlers on their elements. So a <code>list()</code> that only ever has one item, such as a parent page's <code>outlet()</code>, never shares listeners. <code>router.outlet()</code> has one row per open layer, so the page of a layer opened with <code>push()</code> can share them. From then on, so can a later page with the same structure as that page, even a base page that <code>go()</code> or a link shows as the outlet's only row, until the outlet builds a page of another structure. A row of another structure, or an item you skip with <code>null</code>, turns the template off: from there on, rows are built the normal way, with the handlers on their elements, until <code>forceUpdate()</code> rebuilds the list. A row keeps all its handlers on its elements if it has a <code>when()</code>, an <code>on()</code> modifier, a handler for an event its element has no property for (such as <code>onMyEvent</code>), or a touch, wheel or <code>webkit</code>-prefixed handler. So do rows that <code>hydrate()</code> claims, rows that <code>forceUpdate()</code> rebuilds, and the rows of a list built straight into a <code>DocumentFragment</code> other than a shadow root.</p>
    `,
      },
      {
        id: "api-region",
        title: "region() & into()",
        apiTag: "fn",
        apiSig: sig(`
function region(options: RegionOptions): NodeModFn
function into(id: string, ...content: NodeModLike[]): NodeModFn
function into(regions: Record<string, NodeModLike | NodeModLike[]>): NodeModFn

interface RegionOptions {
  id: string
  type?: 'latest' | 'stack' // default: 'latest'
  empty?: NodeModLike
}
`),
        content: `
      <p><code>region()</code> marks a named place in the tree. <code>into()</code> fills it from anywhere else, at any depth. The layout does not receive the content as a prop, and the component that builds the content does not know where it lands.</p>
      ${code("app.ts", `
const Layout = () =>
  div(
    aside(nav(a({ href: '/' }, 'Home'))),
    main(region({ id: 'main', empty: p('Nothing open.') })),
  )

// Anywhere in the tree, before or after the region
const Article = () => into('main', article(h1('Hello')))

render(() => div(Layout(), Article()))
`)}
      <h3>How it works</h3>
      <ul>
        <li><code>into()</code> leaves only a comment where it is written. Its content renders between the region's markers.</li>
        <li>Order does not matter. An <code>into()</code> built before its region waits and shows the moment the region is built. Views show in the order they were written.</li>
        <li>The content lives as long as the view. When the <code>when()</code> that holds an <code>into()</code> closes, or its <code>list()</code> row is removed, the content leaves the region. Opening it again adds one copy, not two.</li>
        <li>When a region goes away, for example its <code>when()</code> closes, its views wait again. A region built later with the same id shows them.</li>
        <li>An <code>into()</code> whose id matches no region renders nothing and raises no error, so check the spelling.</li>
        <li>Ids are unique in the tree. A second region built under a live id logs a warning.</li>
        <li>Regions work with <a href="#api-ssr">server rendering</a>. On <code>hydrate()</code>, each view claims the HTML the server rendered instead of building it again.</li>
      </ul>
      <h3>Options</h3>
      <ul>
        <li><code>id</code>: the name <code>into()</code> calls use to find the region.</li>
        <li><code>type</code>: <code>'latest'</code> (the default) shows only the newest view. <code>'stack'</code> shows every view, in arrival order.</li>
        <li><code>empty</code>: rendered while the region holds no views.</li>
      </ul>
      <h3>Stacked regions</h3>
      <p>With <code>type: 'stack'</code>, a view that opens over another does not rebuild the one underneath. Its DOM, focus and form state stay. Use this for a layer such as a dialog over a page.</p>
      ${code("layers.ts", `
let open = false

const App = () =>
  div(
    region({ id: 'main', type: 'stack' }),
    into('main', form(input({ placeholder: 'Keeps its text' }))),
    when(() => open, into('main', div('On top'))),
  )
`)}
      <h3>Several regions at once</h3>
      <p>Pass an object to fill more than one region from a single <code>into()</code>. A value can be one child or an array of children. Either form nests: an <code>into()</code> inside another view's content targets its own region.</p>
      ${code("page.ts", `
const Page = () =>
  into({
    main: article(h1('Eager route')),
    sidebar: [h2('Related'), ul(li('One'), li('Two'))],
  })
`)}
      <h3>A dialog opened from deep in the tree</h3>
      <p>The overlay region sits at the root. Any component, at any depth, opens a dialog by wrapping an <code>into()</code> in a <code>when()</code>. Closing the <code>when()</code> removes the dialog from the region.</p>
      ${code("dialog.ts", `
let confirming = false

const App = () =>
  div(
    Page(),
    div({ className: 'overlay' }, region({ id: 'overlay' })),
  )

// Deep inside Page()
const DeleteButton = () =>
  div(
    button('Delete', { onClick: () => { confirming = true; update() } }),
    when(() => confirming,
      into('overlay',
        dialog({ open: true },
          p('Delete this item?'),
          button('Cancel', { onClick: () => { confirming = false; update() } }),
        ),
      ),
    ),
  )
`)}
      <h3>Toasts from list rows</h3>
      <p>Each row of a <code>list()</code> is a view. A stacked region shows them in order, and removing an item from the array removes its toast.</p>
      ${code("toasts.ts", `
const toasts: { text: string }[] = []

const notify = (text: string) => {
  toasts.push({ text })
  update()
}

const dismiss = (toast: { text: string }) => {
  toasts.splice(toasts.indexOf(toast), 1)
  update()
}

const App = () =>
  div(
    button('Save', { onClick: () => notify('Saved.') }),
    div({ className: 'toasts' }, region({ id: 'toasts', type: 'stack' })),
    list(() => toasts, (toast) =>
      into('toasts', div(toast.text, button('×', { onClick: () => dismiss(toast) }))),
    ),
  )
`)}
      <h3>A page title set by the page</h3>
      <p>With the default <code>type: 'latest'</code>, the newest view wins. The layout owns the heading, and whichever page is open names it. A page without an <code>into('title', …)</code> leaves the <code>empty</code> text.</p>
      ${code("title.ts", `
let page: 'home' | 'settings' = 'home'

const Layout = () =>
  div(
    h1(region({ id: 'title', empty: 'My app' })),
    when(() => page === 'home', Home()).else(Settings()),
  )

const Home = () => p('Welcome.')

const Settings = () =>
  div(
    into('title', 'Settings'),
    form(/* … */),
  )
`)}
      <h3>Dynamic values inside a view</h3>
      <p>The content of an <code>into()</code> is ordinary Nuclo content. Functions in it are state-dependent values and refresh on <code>update()</code>, wherever the region is.</p>
      ${code("status.ts", `
const selected = new Set<string>()

const Layout = () =>
  div(
    header(region({ id: 'status' })),
    Table(),
  )

const Table = () =>
  div(
    into('status', () => \`\${selected.size} selected\`),
    list(() => rows, (row) =>
      label(
        input({ type: 'checkbox', onChange: (e) => {
          e.currentTarget.checked ? selected.add(row.id) : selected.delete(row.id)
          update()
        } }),
        row.name,
      ),
    ),
  )
`)}
      <h3>A region that comes and goes</h3>
      <p>The dashboard's <code>into()</code> is written once. While the user is signed out there is no <code>main</code> region, so the view waits. Signing in builds the region and the view shows. Signing out removes the region and the view waits again.</p>
      ${code("auth.ts", `
let user: { name: string } | null = null

const App = () =>
  div(
    when(() => user !== null,
      main(region({ id: 'main' })),
    ).else(
      LoginForm(),
    ),
    into('main', Dashboard()),
  )
`)}
      <h3>A view with its own region</h3>
      <p>A view can contain a <code>region()</code>, and other views can target it. Here the editor page brings a <code>tabs</code> region with it, and each tab fills it. When the editor closes, its region goes with it.</p>
      ${code("editor.ts", `
let tab: 'code' | 'preview' = 'code'

const Editor = () =>
  into('main',
    div(
      nav(
        button('Code', { onClick: () => { tab = 'code'; update() } }),
        button('Preview', { onClick: () => { tab = 'preview'; update() } }),
      ),
      section(region({ id: 'tabs' })),
    ),
    when(() => tab === 'code', into('tabs', textarea()))
      .else(into('tabs', iframe({ src: '/preview' }))),
  )
`)}
      <h3>Live example</h3>
      ${code("region-app.ts", API_DEMOS.find((d) => d.id === "api-region")!.code)}
    `,
        render: () => Live("api-region"),
      },
      {
        id: "api-force-update",
        title: "forceUpdate()",
        apiTag: "fn",
        apiSig: sig(`
function forceUpdate(): void
function forceUpdate(nodeModFn: NodeModFn | (() => NodeModFn), parent?: Element): ExpandedElement
`),
        content: `
      <p><code>update()</code> only runs dynamic values. Static values, such as the text in <code>h1(labels[lang].title)</code>, are fixed when the tree is built. <code>forceUpdate()</code> calls your components again and patches the live DOM to match, static values included. Use it for rare, app-wide changes, such as switching the language. Use <code>update()</code> for everything else.</p>
      ${code("i18n.ts", `
const labels = { en: { title: 'Hello' }, pt: { title: 'Olá' } }
let lang: keyof typeof labels = 'en'

const App = () => div(h1(labels[lang].title))
render(App, root)

lang = 'pt'
forceUpdate() // same <h1> element, now "Olá"
`)}
    `,
        render: () => Live("api-force-update"),
        afterContent: `
      <p>With no arguments, <code>forceUpdate()</code> rebuilds every element root rendered with <code>render(App)</code> or <code>hydrate(App)</code> that is in the document. A root that is not in the document when it runs is skipped, and later calls with no arguments skip it too, even after you attach it. Roots rendered with <code>render(App())</code> are skipped. If a component throws, the error is logged and that root keeps its old DOM. An error thrown later, while the new build is applied, is logged too, but the parts already patched stay patched.</p>
      <h3>What stays and what changes</h3>
      <ul>
        <li>Children are matched in order: each new child is compared with the first old child not yet reused, which can be an element, a text or a block such as <code>when()</code> or <code>list()</code>. An element matches an element with the same tag, a text matches any text, and a block matches a block of the same kind. Elements and blocks skip whitespace-only text. A matching element is reused, so focus stays, a typed input value stays unless the build sets <code>value</code>, and its <code>onMount</code> hooks do not run again. A child that does not match is built fresh, and the same old child is tried against the next one. So inserting a child keeps the elements after it, unless it is an element with the same tag as the next one. Removing a child, even a text such as <code>error ? 'Invalid: ' : null</code>, or replacing it with one that does not match, rebuilds the elements after it. Where tags repeat, as in a row of inputs, elements shift instead: an element can be reused for a different child, with the focus, typed value and hooks it had. To add or remove a child without touching the ones after it, wrap it in <code>when()</code>.</li>
        <li>Text, attributes, classes, styles, listeners, <code>when()</code> branches and <code>list()</code> rows follow the new build.</li>
        <li>Values already in place are not written again for <code>src</code> (except on <code>&lt;img&gt;</code>), <code>srcdoc</code>, an <code>&lt;object&gt;</code>'s <code>data</code>, SVG attributes and attributes with no property of that name, such as <code>data-*</code> and <code>aria-*</code>. So a reused <code>&lt;iframe&gt;</code> or <code>&lt;video&gt;</code> whose <code>src</code> did not change does not reload. One that is rebuilt, as described above, loads again. Other properties, such as <code>title</code> or <code>value</code>, are written again. An <code>&lt;img&gt;</code>'s <code>src</code> is set again too, which fires its <code>load</code> event again.</li>
        <li>New elements are created, and their <code>onMount</code> hooks run. Elements the new build no longer makes are removed, and their <code>onDestroy</code> hooks run.</li>
        <li><code>list()</code> rows are matched by position too, not by item, so a reused row element can end up showing a different item.</li>
        <li>Attributes the new build no longer sets are not removed.</li>
      </ul>
      <div class="docs-callout"><strong>Watch out:</strong> state declared inside a component function is reset, because the function runs again. Keep state that must survive outside the component.</div>
      <p><strong>Explicit form.</strong> <code>forceUpdate(App(), parent)</code> rebuilds one tree in <code>parent</code> and returns its root. It starts at the root that <code>render()</code> or <code>hydrate()</code> left in <code>parent</code>. Nodes around it, such as a <code>&lt;script&gt;</code>, are left alone, and a root whose tag changed is replaced in place. With several roots in one parent, it can only tell them apart by tag: it starts at the first root with the new root's tag, or at the first root if none has that tag, so it can rebuild or replace the wrong root. Rebuild such roots with a bare <code>forceUpdate()</code>, or give each one its own parent. The explicit form never registers a root or moves a registration. A root from <code>render(App)</code> or <code>hydrate(App)</code> that keeps its tag stays registered, so a bare <code>forceUpdate()</code> rebuilds it from <code>App</code> again, even if you passed a different tree here. A root whose tag changed is replaced by one that is not registered, so a bare <code>forceUpdate()</code> stops rebuilding that tree.</p>
      <p>A tree that is not a tag builder's own result, such as a <code>when()</code>, <code>list()</code>, <code>region()</code> or <code>into()</code> root or a <code>NodeModFn</code> you wrote (even one that calls <code>div()</code>), and a parent with no root from <code>render()</code> or <code>hydrate()</code>, such as server HTML that is not hydrated yet, are walked from the parent's first child that is not whitespace. As with <code>hydrate()</code>, the tree must come first there. If another node comes first, even a <code>&lt;script&gt;</code>, the new tree is built at that node, replacing it if the root is an element, and the old tree stays, so the app appears twice. If that node is another root of the same kind, such as a second <code>when()</code> root in the same parent, the new tree takes it over and that root is lost, so give each such root its own parent. For an <code>into()</code> root, any other node is left alone, but the new content stays in the region only until the next <code>update()</code>, which removes it. A bare <code>forceUpdate()</code> skips a <code>when()</code>, <code>list()</code>, <code>region()</code> or <code>into()</code> root from <code>render(App)</code> or <code>hydrate(App)</code>: they register only element roots.</p>
      <p>On the server, <code>forceUpdate()</code> does nothing.</p>
    `,
      },
    ],
  },

  // ── Rendering ────────────────────────────────────────────────────────────
  {
    title: "Rendering",
    sections: [
      {
        id: "api-render",
        title: "render()",
        apiTag: "fn",
        apiSig: sig(`function render(nodeModFn: NodeModFn | (() => NodeModFn), parent?: Element, index?: number): ExpandedElement`),
        content: `
      <p>Builds your tree and appends its root element to <code>parent</code>. <code>parent</code> defaults to <code>document.body</code>. It returns the root element.</p>
      ${code("main.ts", `
import 'nuclo'
import { App } from './app.ts'

render(App, document.getElementById('app')!)
`)}
      <ul>
        <li>You can pass the component (<code>render(App)</code>) or the builder it returns (<code>render(App())</code>). The DOM is the same. Only <code>render(App)</code> lets <a href="#api-force-update"><code>forceUpdate()</code></a> rebuild the root later, so prefer it.</li>
        <li>It appends. It does not clear <code>parent</code>, so calling it twice adds two copies.</li>
        <li>Every <code>onMount</code> in the tree has run when <code>render()</code> returns.</li>
        <li>Render into an element that is in the document. See <a href="#api-update"><code>update()</code></a>.</li>
        <li>Prefer an element root, such as <code>div(...)</code>. A <code>when()</code>, <code>list()</code>, <code>region()</code> or <code>into()</code> root renders and updates too, but <code>render()</code> then returns a comment instead of an element, and a bare <code>forceUpdate()</code> never rebuilds it.</li>
        <li><code>index</code> is internal. It does not choose where the element is inserted. Leave it out.</li>
      </ul>
      <p>A component passed as <code>render(App)</code> must take no parameters. A required parameter is a type error. An optional one type-checks, but <code>render()</code> throws at runtime. Wrap a component that takes props:</p>
      ${code("main.ts", `
const Page = (props: { name: string }) => div(h1('Hi ', props.name))

render(() => Page({ name: 'Ana' }), root)
`)}
    `,
      },
      {
        id: "api-hydrate",
        title: "hydrate()",
        apiTag: "fn",
        apiSig: sig(`function hydrate(nodeModFn: NodeModFn | (() => NodeModFn), parent?: Element): ExpandedElement`),
        content: `
      <p>Takes over HTML made by <a href="#api-ssr"><code>renderToString()</code></a>. It reuses the existing elements, attaches event listeners, and connects dynamic values, <code>when()</code> and <code>list()</code>, so <code>update()</code> works afterward. Then it runs the <code>onMount</code> hooks. <code>parent</code> defaults to <code>document.body</code>. It returns the root element.</p>
      ${code("client.ts", `
import 'nuclo'
import { App } from './app.ts'

hydrate(App, document.getElementById('root')!)
`)}
      <ul>
        <li>Use the same component, and the same data, as the server.</li>
        <li>Values that the server HTML already holds are not written again for <code>src</code> (except on <code>&lt;img&gt;</code>), <code>srcdoc</code>, an <code>&lt;object&gt;</code>'s <code>data</code>, SVG attributes and attributes with no property of that name, such as <code>data-*</code> and <code>aria-*</code>. So an <code>&lt;iframe&gt;</code> or <code>&lt;video&gt;</code> from the server does not reload, and a handler that <code>hydrate()</code> adds to it, such as an <code>&lt;iframe&gt;</code>'s <code>onLoad</code> or a <code>&lt;video&gt;</code>'s <code>onLoadedData</code>, runs only for events that fire after <code>hydrate()</code>. Other properties, such as <code>title</code>, <code>value</code> or <code>checked</code>, are written again. So if the build sets <code>value</code>, text typed into a server-rendered input before <code>hydrate()</code> runs is replaced, even when the value is the one the server rendered, and a <code>checked</code> in the build resets a box ticked before then.</li>
        <li>Hydrate into a dedicated container. The app's root must be its first node, although whitespace is fine. If another node comes first, Nuclo replaces that node and leaves the server copy behind.</li>
        <li>As with <code>render()</code>, pass <code>App</code>, not <code>App()</code>, so <code>forceUpdate()</code> can rebuild the root later. <code>App</code> must take no parameters. With an optional one, <code>hydrate()</code> silently attaches nothing. Wrap a component that takes props: <code>hydrate(() =&gt; Page(props), root)</code>.</li>
        <li>If there is no server HTML, use <code>render()</code>.</li>
      </ul>
      <h3>When the server and the client differ</h3>
      <p>The client wins:</p>
      <ul>
        <li>A different root tag: that node is replaced with fresh DOM. An empty container: fresh DOM is appended.</li>
        <li>Different text is patched. Different <code>list()</code> items and <code>when()</code> branches follow the client.</li>
        <li>Extra server children are removed, and missing ones are created.</li>
        <li>Attributes that the server wrote but the client does not set are left as they are.</li>
      </ul>
      <p><code>renderToString()</code> writes HTML comments as markers, such as <code>&lt;!-- text-0 --&gt;</code> before each text node. <code>hydrate()</code> needs them, so do not strip comments from the server HTML. Without the markers, hydration deletes the <code>list()</code> rows, and <code>list()</code> and <code>when()</code> stop updating.</p>
    `,
      },
      {
        id: "api-ssr",
        title: "Server Rendering",
        apiTag: "fn",
        apiSig: sig(`
// import { ... } from 'nuclo/ssr'
function renderToString(input: RenderableInput): string
function renderManyToString(inputs: RenderableInput[]): string[]
function renderToStringWithContainer(input: RenderableInput, containerTag?: string, containerAttrs?: Record<string, string>): string
function getCssText(): string

type RenderableInput = NodeModFn | (() => NodeModFn) | Element | Node | null | undefined
`),
        content: `
      <p>Render a component to an HTML string on the server. In the browser, call <a href="#api-hydrate"><code>hydrate()</code></a> with the same component to make that HTML interactive. Server runtimes have no <code>document</code>, so import <a href="#api-polyfill"><code>nuclo/polyfill</code></a> first.</p>
      ${code("app.ts", `
let count = 0
const heading = css({ color: 'red' })

export const App = () =>
  main(
    h1(heading, () => \`Count: \${count}\`),
    button({ onClick: () => { count++; update() } }, '+1'),
  )
`)}
      ${code("server.ts", `
import 'nuclo/polyfill'
import 'nuclo'
import { renderToString, getCssText } from 'nuclo/ssr'
import { App } from './app.ts'

const html = renderToString(App)
const page = \`<!doctype html>
<html>
  <head><style id="nuclo-styles">\${getCssText()}</style></head>
  <body>
    <div id="root">\${html}</div>
    <script type="module" src="/client.js"></script>
  </body>
</html>\`
`)}
      ${code("client.ts", `
import 'nuclo'
import { App } from './app.ts'

hydrate(App, document.getElementById('root')!)
`)}
      <p>Keep <code>id="nuclo-styles"</code> on the style tag. The client reuses that element and adds only new rules. See <a href="#api-css-text"><code>getCssText()</code></a>.</p>
      <h3>What runs on the server</h3>
      <ul>
        <li>Each <code>renderToString()</code> call builds the tree and runs each dynamic value once.</li>
        <li>Event handlers, <code>onMount</code> and <code>onDestroy</code> never run. <code>update()</code>, <code>scope()</code> and <code>forceUpdate()</code> do nothing.</li>
        <li>Rendering is synchronous. Load your data first, then render.</li>
        <li>Nothing stays registered after a render, so one process can serve many requests. Pass request data as arguments, such as <code>renderToString(Page(user))</code>. Module-level variables are shared by all requests.</li>
        <li>Do not call <code>render()</code> on the server. It appends to the shared <code>document.body</code>.</li>
      </ul>
      <h3><code>renderToString()</code></h3>
      <p>Takes a builder (<code>App()</code>), a component (<code>App</code>) or a DOM node. <code>null</code> and <code>undefined</code> return <code>""</code>. The root must be an element: a <code>when()</code>, <code>list()</code>, <code>region()</code> or <code>into()</code> root returns only a comment, without its content, and logs nothing. A component passed as <code>renderToString(Page)</code> must take no parameters, so pass <code>Page(user)</code> for one that takes data.</p>
      ${code("example.ts", `
renderToString(p('Hello'))
// '<p><!-- text-0 -->Hello</p>'
`)}
      <ul>
        <li>Text and attribute values are HTML-escaped. Text inside <code>script()</code> and <code>style()</code> is written as is, with only closing tags broken up, so never put user input there.</li>
        <li>It does not throw. If the component, a <code>list()</code> function or a <code>when()</code> condition throws, or the polyfill is missing, it logs the error and returns <code>""</code>. Check for an empty result if the request should fail. A text or attribute function that throws only renders empty.</li>
      </ul>
      <h3><code>renderManyToString()</code></h3>
      <p>The same as <code>inputs.map(renderToString)</code>.</p>
      <h3><code>renderToStringWithContainer()</code></h3>
      <p>Wraps the output in one element. <code>containerTag</code> defaults to <code>"div"</code>, and <code>containerAttrs</code> to <code>{}</code>. Attribute values are escaped. Attribute names are written as given, so use HTML names such as <code>class</code>. Never pass user input as the tag.</p>
      ${code("example.ts", `
renderToStringWithContainer(p('Hi'), 'section', { id: 'main', class: 'page' })
// '<section id="main" class="page"><p><!-- text-0 -->Hi</p></section>'
`)}
    `,
      },
      {
        id: "api-polyfill",
        title: "nuclo/polyfill",
        apiSig: sig(`
import 'nuclo/polyfill'
// Named exports:
// document, Event, CustomEvent, Node, Element, HTMLElement,
// NucloDocument, NucloElement, NucloText, NucloNode
`),
        content: `
      <p>A small DOM so Nuclo can build trees in Node and Bun. Import it once, before your first render. Most apps only need the plain import.</p>
      <ul>
        <li>When there is no <code>window</code>, it sets <code>globalThis.document</code>, <code>Node</code>, <code>Element</code> and <code>HTMLElement</code>, but only the ones that are missing. It does not create <code>window</code>.</li>
        <li>In a browser, or under jsdom, it does nothing.</li>
        <li><code>Event</code> and <code>CustomEvent</code> are the runtime's own constructors. <code>Node</code>, <code>Element</code> and <code>HTMLElement</code> are aliases of the polyfill classes.</li>
      </ul>
      <p>It is a DOM for building trees, not a browser. It has no <code>innerHTML</code> and no <code>getElementById</code>, <code>querySelector()</code> returns <code>null</code>, and event listeners are ignored. Use <code>renderToString()</code> to get the HTML.</p>
    `,
      },
    ],
  },

  // ── Styling ──────────────────────────────────────────────────────────────
  {
    title: "Styling",
    sections: [
      {
        id: "api-styling",
        title: "css()",
        apiTag: "fn",
        apiSig: sig(`
function css(style: Style): StyleResult
function css(name: string, style: Style): StyleResult

type StyleResult = { className: string }
`),
        content: `
      <p>Turns a typed style object into generated CSS classes. Pass the result to any tag builder. In the browser, the rules go into one <code>&lt;style id="nuclo-styles"&gt;</code> element. On the server, <a href="#api-css-text"><code>getCssText()</code></a> returns them.</p>
      ${code("card.ts", `
const card = css({
  p: 16,
  rounded: 8,
  bg: '#fff7ed',
  hover: { bg: '#ffedd5' },
})

const Card = () => div(card, 'Simple card')
`)}
      <ul>
        <li><code>css()</code> makes one class for the base declarations, plus one class for each pseudo key, selector and media block. The card above gets two classes.</li>
        <li>Class names are hashes of the content. Identical styles share a class, and the server and the client produce the same names.</li>
        <li>Define styles once, at module level. <code>css()</code> caches by object, so a new object on every call is processed again each time.</li>
        <li>Changing a style object after passing it to <code>css()</code> does nothing.</li>
        <li>Every style stays registered for the life of the page or server process. For values that change per item, such as a width from data, use the <a href="#attributes"><code>style</code> attribute</a>.</li>
      </ul>
      <h3>Named styles</h3>
      <p>Pass a name first to get a readable class name:</p>
      ${code("title.ts", `
const pageTitle = css('page-title', { text: 24, hover: { color: 'red' } })

pageTitle.className // "page-title page-title-<hash>"
`)}
      <ul>
        <li>The base class is exactly the name. Other blocks get <code>name-&lt;hash&gt;</code>.</li>
        <li>The name must be a valid class name. Otherwise Nuclo warns and generates one.</li>
        <li>Names are global. If two different styles use the same name, Nuclo warns.</li>
      </ul>
      <h3>Using the result</h3>
      ${code("example.ts", `
const card = css({ p: 8 })

div(card)                           // best
div(card, { className: 'featured' }) // className merges
div(card, { class: 'featured' })     // replaces: only "featured" is left
`)}
      <p><code>String(card)</code> and <code>card.className</code> both return the class names.</p>
      <h3>Apps that do not use styles</h3>
      <p>If your app calls none of <code>createCss</code>, <code>css</code>, <code>cx</code>, <code>variants</code>, <code>keyframes</code> or <code>globalStyle</code>, define <code>__NUCLO_STYLE__</code> as <code>false</code> in your bundler. Nuclo then skips those globals, and the style engine drops out of the bundle: about 12 KB minified, or 4.5 KB gzipped.</p>
      ${code("vite.config.ts", `
import { defineConfig } from 'vite'

export default defineConfig({
  define: { __NUCLO_STYLE__: false },
})
`)}
      <p>With esbuild, pass <code>--define:__NUCLO_STYLE__=false</code>. Named imports such as <code>import { css } from 'nuclo'</code> still work. A global <code>css()</code> call throws a <code>ReferenceError</code>, although the global types still declare it.</p>
    `,
      },
      {
        id: "style-objects",
        title: "Style Objects",
        content: `
      <p>The object you pass to <code>css()</code> uses common CSS properties in camelCase, a set of shorthands, and nested keys for pseudo states, selectors and media queries. TypeScript autocompletes all of them. Properties outside the typed set, such as <code>borderTopLeftRadius</code>, <code>fill</code> or <code>paddingInline</code>, go in <code>raw</code> (see below).</p>
      <h3>Values</h3>
      <ul>
        <li>Numbers become <code>px</code>, except <code>0</code> and unitless properties: <code>zIndex</code>, <code>opacity</code>, <code>fontWeight</code>, <code>lineHeight</code>, <code>flex</code>, <code>flexGrow</code>, <code>flexShrink</code>, <code>order</code>, <code>aspectRatio</code>, <code>gridColumn</code> and <code>gridRow</code>. In <code>raw</code>, <code>zoom</code>, <code>scale</code>, <code>column-count</code>, <code>orphans</code>, <code>widows</code>, <code>tab-size</code> and <code>animation-iteration-count</code> are unitless too.</li>
        <li>Strings are used as written. <code>null</code>, <code>undefined</code> and <code>false</code> are skipped.</li>
        <li><code>lineHeight</code> (and <code>leading</code>) is unitless, so <code>leading: 24</code> means 24 times the font size. Write <code>"24px"</code> for pixels.</li>
      </ul>
      ${code("example.ts", `
css({ p: 16, m: 0, opacity: 0.5, leading: 1.5, z: 10, w: '50%' })
// padding:16px; margin:0; opacity:0.5; line-height:1.5; z-index:10; width:50%
`)}
      <h3>Shorthands</h3>
      <table>
        <thead><tr><th>Key</th><th>CSS</th></tr></thead>
        <tbody>
          <tr><td><code>p</code>, <code>pt</code>, <code>pr</code>, <code>pb</code>, <code>pl</code></td><td>padding, and each side</td></tr>
          <tr><td><code>px</code> / <code>py</code></td><td>padding left and right / top and bottom</td></tr>
          <tr><td><code>m</code>, <code>mt</code>, <code>mr</code>, <code>mb</code>, <code>ml</code>, <code>mx</code>, <code>my</code></td><td>the same for margin</td></tr>
          <tr><td><code>w</code>, <code>h</code>, <code>minW</code>, <code>maxW</code>, <code>minH</code>, <code>maxH</code></td><td>width, height, and their min and max</td></tr>
          <tr><td><code>size</code></td><td>width and height</td></tr>
          <tr><td><code>bg</code></td><td>background</td></tr>
          <tr><td><code>text</code> / <code>font</code> / <code>weight</code></td><td>font-size / font-family / font-weight</td></tr>
          <tr><td><code>leading</code> / <code>tracking</code></td><td>line-height / letter-spacing</td></tr>
          <tr><td><code>align</code> / <code>items</code> / <code>justify</code></td><td>text-align / align-items / justify-content</td></tr>
          <tr><td><code>z</code> / <code>rounded</code> / <code>shadow</code> / <code>select</code></td><td>z-index / border-radius / box-shadow / user-select</td></tr>
        </tbody>
      </table>
      <p>These keys take <code>true</code>:</p>
      <table>
        <thead><tr><th>Key</th><th>CSS</th></tr></thead>
        <tbody>
          <tr><td><code>row</code></td><td>display: flex; flex-direction: row</td></tr>
          <tr><td><code>col</code></td><td>display: flex; flex-direction: column</td></tr>
          <tr><td><code>center</code></td><td>align-items: center; justify-content: center (does not set display)</td></tr>
          <tr><td><code>truncate</code></td><td>overflow: hidden; text-overflow: ellipsis; white-space: nowrap</td></tr>
        </tbody>
      </table>
      <h3>Pseudo states</h3>
      <p><code>hover</code>, <code>focus</code>, <code>focusVisible</code>, <code>focusWithin</code>, <code>active</code>, <code>visited</code>, <code>disabled</code>, <code>enabled</code>, <code>checked</code>, <code>required</code>, <code>invalid</code>, <code>valid</code>, <code>readOnly</code>, <code>first</code> (<code>:first-child</code>), <code>last</code> (<code>:last-child</code>), <code>only</code> (<code>:only-child</code>), <code>odd</code>, <code>even</code>, <code>empty</code>, <code>placeholderShown</code>, <code>placeholder</code>, <code>before</code>, <code>after</code>, <code>selection</code>, <code>marker</code>, <code>firstLine</code> and <code>firstLetter</code>. They nest: <code>hover: { focus: {…} }</code> gives <code>:hover:focus</code>.</p>
      <h3>Selectors and at-rules</h3>
      <p>A key that starts with <code>&amp;</code> is a selector, and each <code>&amp;</code> becomes the class. A key that starts with <code>@</code> is an at-rule: <code>@media</code>, <code>@container</code> or <code>@supports</code>.</p>
      ${code("menu.ts", `
const menu = css({
  p: 8,
  '& > li': { py: 4 },
  '& > li:hover': { color: 'red' },
  '&:is(.dark *)': { color: 'white' },
  '@media (min-width: 768px)': { p: 16 },
})
`)}
      <ul>
        <li>The key must start with <code>&amp;</code>. A key such as <code>".dark &amp;"</code> is ignored, so write <code>"&amp;:is(.dark *)"</code>.</li>
        <li>Two nested <code>@media</code> blocks combine with <code>and</code>. A query led by a media type (<code>print</code>, <code>only screen</code>) is placed first, because the grammar allows a type only at the start. A pair that cannot be flattened — two media types, or a leading <code>not</code> — warns and uses the inner query alone. Any other nested at-rule replaces the outer one.</li>
      </ul>
      <h3><code>raw</code></h3>
      <p>Use <code>raw</code> for any property, with the name written exactly as in CSS. Numbers still get <code>px</code>, so pass strings:</p>
      ${code("example.ts", `
css({ raw: { '--gap': '8px', '-webkit-line-clamp': '2' } })
`)}
      <p>Any other flat key is converted to kebab-case and written out as is, so a typo such as <code>colr: 'red'</code> becomes a declaration the browser drops. A nested object under a key that is not a pseudo state, a screen, or an <code>&amp;</code> or <code>@</code> key is ignored. TypeScript reports both.</p>
    `,
      },
      {
        id: "api-cx",
        title: "cx()",
        apiTag: "fn",
        apiSig: sig(`
function cx(...inputs: ClassInput[]): StyleResult

type ClassInput = StyleResult | string | false | null | undefined | ClassInput[]
`),
        content: `
      <p>Combines styles. When two inputs set the same property, the later input wins.</p>
      ${code("example.ts", `
const base = css({ p: 8, color: 'red' })
const blue = css({ color: 'blue' })

cx(base, blue)                  // padding: 8px; color: blue
cx(base, false, null, 'extra')  // base's classes plus "extra"
div(cx(base, blue), 'Blue text')
`)}
      <ul>
        <li>Falsy inputs are skipped, arrays are flattened, and strings are split and de-duplicated.</li>
        <li>Generated classes for the same block (base, the same pseudo, the same media query) merge into one new class. Other class names pass through unchanged.</li>
        <li>Only <code>cx()</code> knows argument order. With <code>div(base, blue)</code>, both classes are added, and the rule that was created last wins. Put styles that override each other in one <code>cx()</code> call.</li>
        <li>When a named style's block merges with another input's block, the merged class is <code>name-&lt;hash&gt;</code>, not the bare name. Blocks that do not merge keep their class, so <code>cx(pageTitle, 'extra')</code> still has <code>page-title</code>.</li>
      </ul>
      <h3>Dynamic classes</h3>
      <p>Pass a function that always returns <code>cx(...)</code>:</p>
      ${code("toggle.ts", `
const baseButton = css({ px: 12, py: 8, border: '1px solid #ccc' })
const activeButton = css({ bg: '#ff3f00', color: 'white' })

let active = false

const Toggle = () =>
  button(
    () => cx(baseButton, active && activeButton),
    () => (active ? 'Active' : 'Inactive'),
    { onClick: () => { active = !active; update() } },
  )
`)}
      <p>The function must return a style result on its first run. <code>() =&gt; active &amp;&amp; activeButton</code> renders the text "false" instead of a class.</p>
    `,
      },
      {
        id: "api-create-css",
        title: "createCss()",
        apiTag: "fn",
        apiSig: sig(`
function createCss<const T extends ThemeConfig>(theme?: T): CssInstance<T>

// CssInstance<T> = { css, cx, variants, keyframes, globalStyle, theme }
`),
        content: `
      <p>Returns its own <code>css</code>, <code>cx</code>, <code>variants</code>, <code>keyframes</code> and <code>globalStyle</code>, bound to a theme. A theme gives names to values: with the theme below, <code>borderColor: 'border'</code> writes <code>#e5e7eb</code>, and TypeScript autocompletes the names. Each entry in <code>screens</code> becomes a style key for a media query, such as <code>md: {…}</code>.</p>
      ${code("theme.ts", `
export const { css, cx, variants } = createCss({
  colors: { primary: '#ff3f00', border: '#e5e7eb' },
  radii: { card: '12px' },
  screens: { md: '(min-width: 768px)' },
})

const panel = css({
  p: 12,
  rounded: 'card',
  border: '1px solid',
  borderColor: 'border',
  md: { p: 24 },
})
`)}
      <table>
        <thead><tr><th>Theme key</th><th>Used by</th></tr></thead>
        <tbody>
          <tr><td><code>colors</code></td><td><code>bg</code>, <code>backgroundColor</code>, <code>color</code>, <code>borderColor</code> and each side, <code>outlineColor</code>, <code>caretColor</code>, <code>textDecorationColor</code></td></tr>
          <tr><td><code>fonts</code></td><td><code>font</code>, <code>fontFamily</code></td></tr>
          <tr><td><code>shadows</code></td><td><code>shadow</code>, <code>boxShadow</code></td></tr>
          <tr><td><code>radii</code></td><td><code>rounded</code>, <code>borderRadius</code></td></tr>
          <tr><td><code>screens</code></td><td>new style keys, such as <code>md: {…}</code></td></tr>
        </tbody>
      </table>
      <ul>
        <li>A theme name resolves only when it is the whole value. <code>border: "1px solid primary"</code> is not resolved.</li>
        <li>A screen value without <code>@</code> becomes <code>@media &lt;value&gt;</code>. A value that starts with <code>@</code> is used as written, for example <code>"@container (min-width: 400px)"</code>.</li>
        <li>Screens exist only on instances made with <code>createCss()</code>. The global <code>css()</code> has none, but it accepts <code>@media</code> keys.</li>
        <li>All instances and the global helpers share one stylesheet. Screen media rules are output in the order the screens are declared, not the order you use them, so list <code>min-width</code> screens from small to large. Use one <code>createCss()</code> instance per app, so that order is the one in your theme.</li>
        <li><code>theme</code> on the result is the theme you passed.</li>
      </ul>
    `,
      },
      {
        id: "api-variants",
        title: "variants()",
        apiTag: "fn",
        apiSig: sig(`
function variants(config: {
  base?: Style
  variants?: { [group: string]: { [value: string]: Style } }
  defaultVariants?: { [group: string]: value }
  compoundVariants?: ({ [group: string]: value } & { css: Style })[]
}): (props?: { [group: string]: value }) => StyleResult
`),
        content: `
      <p>Builds a function that returns a style for a set of options, such as a button's intent and size.</p>
      ${code("button.ts", `
const buttonClass = variants({
  base: { px: 12, py: 8, rounded: 6 },
  variants: {
    intent: { primary: { bg: '#2563eb' }, danger: { bg: '#dc2626' } },
    size: { sm: { text: 12 }, lg: { text: 18 } },
    block: { true: { w: '100%' } },
  },
  defaultVariants: { intent: 'primary', size: 'sm' },
  compoundVariants: [{ intent: 'danger', size: 'lg', css: { weight: 700 } }],
})

button(buttonClass(), 'Save')                                                // primary, sm
button(buttonClass({ intent: 'danger', size: 'lg', block: true }), 'Delete') // bold, full width
`)}
      <ul>
        <li>Styles merge in this order: <code>base</code>, the chosen value of each group, then each matching compound. Later styles win per property.</li>
        <li>A missing, <code>undefined</code> or <code>null</code> option uses the default. A group with no default is skipped.</li>
        <li>A group with only <code>true</code> and <code>false</code> keys takes a boolean.</li>
        <li>A compound applies when every group it lists matches, defaults included.</li>
        <li>Each selection is built once and cached.</li>
      </ul>
    `,
      },
      {
        id: "api-keyframes",
        title: "keyframes() & globalStyle()",
        apiTag: "fn",
        apiSig: sig(`
function keyframes(frames: KeyframeFrames): string
function globalStyle(selector: string, style: FlatStyle): void
`),
        content: `
      <p><code>keyframes()</code> registers an animation and returns its generated name. Frame keys are <code>from</code>, <code>to</code> and percentages, such as <code>"50%"</code> or <code>"0%, 100%"</code>. Frames take flat properties only. Identical frames return the same name.</p>
      ${code("fade.ts", `
const fadeIn = keyframes({
  from: { opacity: 0 },
  to: { opacity: 1 },
})

const panel = css({ animation: \`\${fadeIn} 200ms ease-out\` })
`)}
      <p><code>globalStyle()</code> adds a rule for any selector:</p>
      ${code("reset.ts", `
globalStyle('*, *::before, *::after', { boxSizing: 'border-box' })
globalStyle('body', { m: 0, font: 'system-ui, sans-serif' })
`)}
      <ul>
        <li>The selector is used exactly as written.</li>
        <li>Only flat properties work. Pseudo keys, screens and <code>@</code> keys are ignored, so <code>globalStyle()</code> cannot write media rules.</li>
        <li>The same rule is added once. A different style for the same selector adds a second rule, and the later one wins.</li>
      </ul>
    `,
      },
      {
        id: "api-css-text",
        title: "getCssText() & resetStyles()",
        apiTag: "fn",
        apiSig: sig(`
function getCssText(): string   // from 'nuclo/ssr' or 'nuclo'
function resetStyles(): void    // from 'nuclo'
`),
        content: `
      <p><code>getCssText()</code> returns every rule that <code>css()</code>, <code>cx()</code>, <code>variants()</code>, <code>keyframes()</code> and <code>globalStyle()</code> have created in this process: base rules first, then the <code>@media</code>, <code>@container</code> and <code>@supports</code> blocks. Use it for server rendering.</p>
      <ul>
        <li>Call it after <code>renderToString()</code>. Rules created during the render are included.</li>
        <li>It covers the whole process, not one page or request, and it only grows. That is safe, because class names are content hashes.</li>
        <li>Put it in <code>&lt;style id="nuclo-styles"&gt;</code>. The client reuses that element and skips the rules already in it. With another id, or none, the client adds a second stylesheet with every rule again.</li>
        <li>A <code>&lt;/style</code> inside a rule gets a backslash before the slash, which CSS reads as the same text, so the output cannot close the <code>&lt;style&gt;</code> element early. Nothing else is escaped, so never put untrusted input into style values.</li>
      </ul>
      <p><code>resetStyles()</code> is a test helper. It removes every rule and the <code>#nuclo-styles</code> element. Styles you created earlier keep their class names but lose their CSS. Do not call it in an app or on a server.</p>
      ${code("setup.test.ts", `
import { resetStyles } from 'nuclo'

beforeEach(() => resetStyles())
`)}
    `,
      },
    ],
  },

  // ── Routing ──────────────────────────────────────────────────────────────
  {
    title: "Routing",
    sections: [
      {
        id: "router-overview",
        title: "nuclo-router",
        content: `
      <div class="docs-callout"><strong>Separate package:</strong> <code>nuclo-router</code> is not part of the Nuclo core package. Install it next to <code>nuclo</code>. It is a preview release, so its API may still change.</div>
      <p>Routing for Nuclo: server rendering, hydration, code-split routes and idle preloading, built on <code>list()</code> and <code>update()</code>. About ${NUCLO_ROUTER_GZIP_KB} KB gzipped, with no dependencies beyond Nuclo itself and no side effects, so it tree-shakes away when unused.</p>
      ${sh("npm install nuclo nuclo-router")}
      <p>Or use <code>pnpm add</code>, <code>yarn add</code> or <code>bun add</code> with the same two names. It needs <code>nuclo</code> 0.3 or later as a peer dependency.</p>
      <p>The router decides <em>what</em> to load. The app says <em>where</em> with <code>router.outlet()</code>: one <code>list()</code> over the layer stack, one row per layer, so an ordinary page is a single row. The server and the client build the same tree, so <code>hydrate()</code> claims the server's nodes instead of replacing them. Everything else is <code>history</code>, one delegated <code>click</code> listener and <code>requestIdleCallback</code>.</p>
      <h3>One import</h3>
      ${code("main.ts", `
export const router = createRouter(routes)   // define once, import anywhere
await router.start()                          // resolve the current URL
render(App, document.getElementById('app')!) // App places router.outlet() and reads router.path, router.go(), …
`)}
      <p><code>start()</code> resolves the matching route's modules before it returns, so the first tree is complete on both the server and the client. After that the router reads through to the route it started: <code>router.path</code>, <code>router.pending</code>, <code>router.go()</code>.</p>
      <h3>A whole app</h3>
      ${code("routes.ts", `
// isomorphic: imported by the browser and the server
import { createRouter } from 'nuclo-router'

export const router = createRouter({
  '/':           () => import('./pages/Home.ts'),
  '/docs':       () => import('./pages/Docs.ts'),
  '/blog/:slug': () => import('./pages/Post.ts'),
  '*':           () => import('./pages/NotFound.ts'),
})

export const App = () =>
  div(
    header(a({ href: router.href('/') }, 'Home'), a({ href: router.href('/docs') }, 'Docs')),
    main(
      when(() => router.pending, Spinner()),
      when(() => router.error !== null, ErrorView()),
      router.outlet(),   // where the pages land
    ),
    footer('© nuclo'),
  )
`)}
      ${code("pages/Post.ts", `
import type { RouteContext } from 'nuclo-router'
import { router } from '../routes.ts'

// A page is plain content
export default function Post(ctx: RouteContext) {
  // A query-only change keeps the page, so the query is read live.
  return article(h1(ctx.params.slug), p(() => (router.search.has('preview') ? 'draft' : '')))
}
`)}
      ${code("main.ts", `
import 'nuclo'
import { router, App } from './routes.ts'

await router.start()
hydrate(App, document.getElementById('app')!)   // or render() without SSR
`)}
      ${code("server.ts", `
import 'nuclo/polyfill'
import 'nuclo'
import { renderToString } from 'nuclo/ssr'
import { router, App } from './routes.ts'

// one Route per request
const route = await router.start(request.url)
const html = route.run(() => renderToString(App))
`)}
      <p>That is the whole integration. Links work because an <code>&lt;a href&gt;</code> is just an <code>&lt;a href&gt;</code>. One delegated listener on <code>document</code> intercepts the links the router owns and leaves every other link to the browser.</p>
      <p>On the server, <code>start()</code> returns a <code>Route</code> per request and leaves the router alone, so concurrent requests cannot see each other's route. <code>route.run()</code> makes that Route the one the router, and so the outlet, reads for the length of the render. In the browser there is one Route per page load, and <code>start()</code> makes it the router's own. No <code>run()</code> is needed.</p>
      <p>A page receives its <a href="#router-api"><code>RouteContext</code></a> and its <a href="#router-api"><code>PageProps</code></a>, as <code>(ctx, { layer, data, outlet, beforeLeave })</code>, and may take fewer arguments. It returns anything <code>list()</code> accepts. To fill another part of the layout as well, return an <code>into()</code> from inside the page, such as <code>div(article(…), into('sidebar', nav(…)))</code>. That content leaves with the page. See <a href="#router-regions">Pages &amp; Regions</a>.</p>
    `,
      },
      {
        id: "router-patterns",
        title: "Patterns & Nested Routes",
        content: `
      <table>
        <thead><tr><th>Pattern</th><th>Matches</th><th><code>params</code></th></tr></thead>
        <tbody>
          <tr><td><code>/</code>, <code>/docs/intro</code></td><td>exactly that path</td><td><code>{}</code></td></tr>
          <tr><td><code>/blog/:slug</code></td><td><code>/blog/hello</code></td><td><code>{ slug: 'hello' }</code></td></tr>
          <tr><td><code>/u/:id/edit</code></td><td><code>/u/7/edit</code></td><td><code>{ id: '7' }</code></td></tr>
          <tr><td><code>/files/*rest</code></td><td><code>/files/a/b.txt</code></td><td><code>{ rest: 'a/b.txt' }</code></td></tr>
          <tr><td><code>*</code></td><td>anything unmatched, your 404</td><td><code>{ '*': '…' }</code></td></tr>
        </tbody>
      </table>
      <p>Precedence is static, then dynamic in declaration order, then catch-all with the longest prefix first. So <code>'*'</code> only matches what nothing else does and can sit anywhere in the table. Trailing slashes, duplicate slashes and percent-encoding are normalized, and param values arrive decoded. Matching is a segment comparison per pattern. No regexes are built or run.</p>
      <h3>Relative routes</h3>
      <p>A pattern written with <code>./</code> is relative to the parent that declares it, and an href written with <code>./</code> is relative to the active route. Together they make a reusable section that means the same thing under every parent. A table's value is either a loader or another table, whose keys are relative to it:</p>
      ${code("records/routes.ts", `
import type { RouteTable } from 'nuclo-router'

// a section, with no idea where it lives
export const recordSection: RouteTable = {
  '/':             () => import('./Record.ts'),   // the parent path itself
  './preview':     () => import('./Preview.ts'),
  './preview/raw': () => import('./Raw.ts'),
}
`)}
      ${code("routes.ts", `
// declare it wherever it belongs
createRouter({
  '/': () => import('./pages/Home.ts'),
  '/invoices/:id':  recordSection,
  '/customers/:id': recordSection,
  '*': () => import('./pages/NotFound.ts'),
})
`)}
      <p>Those two lines produce all six patterns with no path written twice. Both parents get the same loader objects, so they share one module cache and one <code>import()</code>.</p>
      <ul>
        <li>Inside a child table, <code>'./x'</code>, <code>'/x'</code> and <code>'x'</code> all mean the same thing, <code>'/'</code> means the parent path itself, and <code>'*rest'</code> gives the section its own catch-all. Nesting goes as deep as you like.</li>
        <li>Top-level keys are used as written, so <code>'*'</code> stays <code>'*'</code>.</li>
        <li>A child under a <code>*catch-all</code> parent is a <code>createRouter()</code> error, since a catch-all has to end its pattern.</li>
      </ul>
      <h3>Parent pages and <code>outlet()</code></h3>
      <p>A parent and its children are a real hierarchy. The parent renders, and its child renders inside it, wherever it calls <code>outlet()</code>:</p>
      ${code("records/Record.ts", `
import type { PageProps, RouteContext } from 'nuclo-router'

// a parent page takes its outlet from (ctx, { outlet })
export default function Record(ctx: RouteContext, { outlet }: PageProps) {
  return div(Header(ctx), input({ id: 'notes' }), main(outlet()))
}
`)}
      <p>Navigating between children does not rebuild the parent. Its DOM node is the same node, so its focus, its scroll position, its half-typed input and any state in its closure all survive.</p>
      <ul>
        <li>A page with no child route renders nothing from its outlet, so a layout can call it unconditionally. A parent that has a child and never calls <code>outlet()</code> swallows it.</li>
        <li>There are no index routes. <code>'/'</code> is the layout itself, so the parent path renders the layout with an empty outlet rather than a separate index page inside it. Put the landing content in the layout, or give it a real child path.</li>
      </ul>
      <p>The same call then works from either parent, and from a page that does not know which one it is in:</p>
      ${code("example.ts", `
router.href('./preview')      // '/invoices/42/preview' or '/customers/7/preview'
await router.go('./preview')
await layer.push('./preview') // the usual shape: a child layer
`)}
      <p><code>./x</code>, <code>../x</code>, <code>.</code> and <code>..</code> resolve against the current route's path, not the URL's "directory". From <code>/invoices/42</code>, <code>./preview</code> is <code>/invoices/42/preview</code>, where a browser would have said <code>/invoices/preview</code>, and a trailing slash on the URL changes nothing. <code>../</code> walks up a segment and stops at the root. The query and hash are carried through, <code>base</code> is re-added, and the resolved absolute path is what goes into history. This is the same deviation from URL resolution that React Router makes for <code>&lt;Link to="./x"&gt;</code>.</p>
      <ul>
        <li>Only <code>./</code> and <code>../</code> are route-relative. A bare <code>preview</code> in an href is left to ordinary browser rules.</li>
        <li>Build relative links with <code>router.href('./preview')</code> rather than writing <code>href="./preview"</code> by hand. <code>href()</code> resolves at render time, so the markup that ships is absolute and still correct for a crawler, for a middle-click and with JavaScript disabled.</li>
      </ul>
      <h3>What is kept, and what is rebuilt</h3>
      <table>
        <thead><tr><th>Node</th><th>On navigation</th></tr></thead>
        <tbody>
          <tr><td>a parent whose pattern and path are unchanged</td><td><strong>kept</strong>: same node, and its <code>load()</code> is not re-run</td></tr>
          <tr><td>the matched page</td><td><strong>kept</strong> when its pattern and path are unchanged and it has no <code>load()</code>, so a query or hash change keeps it. A route with a loader refreshes on every visit.</td></tr>
          <tr><td>a parent whose path changed</td><td>rebuilt, along with everything under it</td></tr>
          <tr><td>a pushed layer</td><td>renders the matched page alone. Its parents are already mounted in the row beneath it.</td></tr>
        </tbody>
      </table>
      <p>A kept page keeps the <code>ctx</code> it was built with. That is the meaning of <code>ctx</code> everywhere: read <code>router.*</code> for live values. Query-driven state, such as filters, pagination and tabs, reads <code>router.search</code> inside a dynamic value and writes with <code>router.go('?page=2', { replace: true })</code>. The page, its focus and its half-typed input stay put.</p>
    `,
      },
      {
        id: "router-regions",
        title: "Pages & Regions",
        content: `
      <p><code>router.outlet()</code> puts the page in one place. A page that also needs a sidebar, a toolbar or a heading somewhere else in the layout fills it with <a href="#api-region"><code>into()</code></a>. The layout marks the place with <code>region()</code>, and the page returns an <code>into()</code> next to its own content. The layout never receives page content as a prop, and navigation never rebuilds it.</p>
      ${code("app.ts", `
export const App = () =>
  div(
    aside(
      input({ placeholder: 'Filter' }),   // keeps its text across navigations
      region({ id: 'sidebar', empty: p('Nothing to show.') }),
    ),
    main(router.outlet()),
  )
`)}
      ${code("pages/Post.ts", `
import type { PageProps, RouteContext } from 'nuclo-router'

export default function Post(_ctx: RouteContext, { data: post }: PageProps<Post>) {
  return div(
    article(h1(post.title), p(post.body)),
    into('sidebar', nav(h2('In this post'), ul(list(() => post.headings, (h) => li(h))))),
  )
}
`)}
      <p>The page's content is a row of the outlet's <code>list()</code>, and an <code>into()</code> lives as long as the row that holds it. So the sidebar content arrives with the page and leaves with it: navigating to a page without an <code>into('sidebar', …)</code> shows the region's <code>empty</code> content again. The page can use its <code>ctx</code> and <code>data</code> for both parts, since both are built by the same function.</p>
      <h3>What happens on navigation</h3>
      <ul>
        <li><strong>A kept page keeps its regions.</strong> A query or hash change that <a href="#router-patterns">keeps the page</a> does not touch the region content either. Read <code>router.search</code> inside a dynamic value if the sidebar depends on it.</li>
        <li><strong>A rebuilt page refills them.</strong> When the route changes, the old row is removed and the new page's <code>into()</code> views take over. Nothing is left behind.</li>
        <li><strong>A pushed layer adds a view.</strong> The layer is a later row of the outlet, so its <code>into()</code> is a newer view of the same region. With the default <code>type: 'latest'</code> it covers the page's view until the layer closes, and then the page's view shows again. With <code>type: 'stack'</code> both show.</li>
        <li><strong>A parent page can fill regions too.</strong> Its views stay while its children change, because the parent is not rebuilt.</li>
        <li><strong>Server rendering works as is.</strong> The server builds the page inside <code>route.run()</code>, so its <code>into()</code> views are in the HTML, and <code>hydrate()</code> claims them.</li>
      </ul>
      <h3>Several regions from one page</h3>
      <p>Pass an object to fill more than one region at once. The page's main content still goes through the outlet, so return it beside the <code>into()</code>:</p>
      ${code("pages/Report.ts", `
export default function Report(ctx: RouteContext) {
  return div(
    table(…),
    into({
      toolbar: [button('Export'), button('Print')],
      sidebar: nav(a({ href: router.href('./summary') }, 'Summary')),
    }),
  )
}
`)}
      <h3>Which tool for which job</h3>
      <ul>
        <li><strong><code>outlet()</code></strong> is for a child route: content the URL decides, rendered inside its parent page. See <a href="#router-patterns">Nested Routes</a>.</li>
        <li><strong><code>into()</code></strong> is for the matched page spreading itself across the layout. The content belongs to the page and uses its data.</li>
        <li><strong><code>matches()</code></strong> is for the layout deciding from the URL alone, with its own small table and no page involved. See <a href="#router-matches"><code>matches()</code></a>.</li>
      </ul>
      <p>All of these belong to the one matched route. The router does not drive two independent areas from one URL, so a sidebar with its own routes is a region a page fills, not a second outlet. A sidebar that really wants its own router, loading and fallback keeps one unstarted and resolves with <code>match()</code> — see <a href="#router-multi">Multiple Routers &amp; Combined Loading</a>.</p>
    `,
      },
      {
        id: "router-loaders",
        title: "Route Loaders & Code Splitting",
        content: `
      <p>A page module may export a <code>load</code> function. It runs before the page is built, on every navigation to that route, and whatever it returns is handed to the page as <code>data</code>:</p>
      ${code("pages/Post.ts", `
import type { DataLoader, PageProps, RouteContext } from 'nuclo-router'

export const load: DataLoader<Post> = (ctx) => fetchPost(ctx.params.slug)

export default function Post(_ctx: RouteContext, { data: post }: PageProps<Post>) {
  return article(h1(post.title), p(post.body))
}
`)}
      <p>The route table is unchanged. The loader travels with the page. It gets the matched <code>RouteContext</code>, so <code>params</code>, <code>search</code> and <code>path</code> are all available. It may be sync or async, and it runs on the server too, so a server-rendered page ships with its data already in the HTML instead of fetching after hydration.</p>
      <p><strong>The module is cached. The data is not.</strong> A route's chunk is fetched once and reused, and its loader runs again on every navigation. That is why <code>/blog/a</code> and <code>/blog/b</code> cannot be confused, and why a failed loader can simply be retried.</p>
      <table>
        <thead><tr><th>Situation</th><th>Behavior</th></tr></thead>
        <tbody>
          <tr><td>while it runs</td><td><code>router.pending</code> is true and the page you were on stays up</td></tr>
          <tr><td>it throws or rejects</td><td>lands on <code>router.error</code>. <code>go()</code> still never rejects, and the navigation can be retried.</td></tr>
          <tr><td>during <code>start()</code></td><td>the rejection comes out of <code>start()</code>. There is no Route yet to put it on.</td></tr>
          <tr><td>a pushed layer</td><td>runs its own loader, with its own data</td></tr>
          <tr><td>the idle preloader</td><td>warms modules only. It has no context to pass, and would be fetching data for a route you may never open.</td></tr>
          <tr><td>re-navigating to the same URL</td><td>the loader runs again and the row rebuilds. A route without a loader keeps its row.</td></tr>
        </tbody>
      </table>
      <p>To revalidate, navigate to where you already are without adding a history entry:</p>
      ${code("example.ts", `
await router.go(router.url, { replace: true })   // runs load() again
`)}
      <h3>Starting the data with the chunk</h3>
      <p>A <code>load</code> exported by the page module can only run once that module has arrived, so a cold navigation fetches the chunk, then the data. To start both at once, declare the loader in the table with <code>withLoad()</code>:</p>
      ${code("routes.ts", `
import { createRouter, withLoad } from 'nuclo-router'
import { loadPost } from './data.ts'   // small, in the main bundle

createRouter({
  '/blog/:slug': withLoad(() => import('./pages/Post.ts'), loadPost),
})
`)}
      <p>It replaces the module's own <code>load</code> and runs on every visit like it. A rejection while the chunk is still loading lands on <code>router.error</code> like any other.</p>
      <p>There is no serialization of server data into the HTML, by design. The client's <code>load</code> runs again on hydration. If that matters, have the server emit <code>route.data</code>, for example as <code>window.__DATA__</code>, and the loader take it first. <code>route.data</code> is the matched page's data only. A parent's <code>load()</code> result is not on it.</p>
      <h3>Code splitting and preloading</h3>
      <p>A route's value is always a function that returns the page component, so the component is reached lazily:</p>
      ${code("routes.ts", `
'/a': () => import('./A.ts'),                      // default export (+ optional load)
'/b': () => import('./B.ts').then(m => m.BPage),   // named export
'/c': () => CPage,                                 // eager, not split
'/d': () => ({ default: DPage, load: loadD }),     // eager, module-shaped
`)}
      <p>Only the module-shaped forms can carry a <code>load</code> export. Picking a named component with <code>.then(m =&gt; m.BPage)</code> hands the router the function alone.</p>
      <p>Each module is imported once and cached. Concurrent navigations to the same route share one <code>import()</code>. Once the user has left the page alone for <code>idleTimeout</code> (a second by default; no taps, keys, wheel or scroll), the remaining routes are loaded in the background, one per idle slice (<code>requestIdleCallback</code>). Any input, or a navigation the user is waiting for, pauses it until the page is idle again.</p>
      <p>A preloaded or eager route never flips <code>router.pending</code> and lands before the next paint: no spinner frame, no layout shift. <code>router.pending</code> is only true for a module or loader that has to be waited for, and the outgoing page stays on screen while it is. A chunk that fails to load surfaces as <code>router.error</code>, never as an unhandled rejection, and can simply be retried.</p>
    `,
      },
      {
        id: "router-api",
        title: "Router API",
        apiTag: "fn",
        apiSig: sig(`
// import { ... } from 'nuclo-router'
function createRouter(table: RouteTable, options?: RouterOptions): Router
function withLoad(loader: RouteLoader, load: DataLoader): RouteLoader

interface RouterOptions { base?: string; preload?: boolean; idleTimeout?: number; onNavigate?: (ctx: RouteContext, kind: NavigationKind) => void }
`),
        content: `
      <h3><code>createRouter(table, options?)</code></h3>
      <p><code>table</code> maps a pattern to a loader, or to a nested table. Options:</p>
      <table>
        <thead><tr><th>Option</th><th>Default</th><th></th></tr></thead>
        <tbody>
          <tr><td><code>base</code></td><td><code>'/'</code></td><td>URL prefix the app is served under, such as <code>'/docs'</code>. It only matches at a segment boundary: <code>/docs/intro</code> is inside <code>'/docs'</code>, <code>/docsearch</code> is not. URLs outside it match nothing, so <code>start()</code> rejects (your server-side 404) and links to them are left to the browser.</td></tr>
          <tr><td><code>preload</code></td><td><code>true</code></td><td>Load the remaining routes' modules in the background once the page is idle. <code>false</code> turns it off.</td></tr>
          <tr><td><code>idleTimeout</code></td><td><code>1000</code></td><td>Milliseconds without taps, keys, wheel or scroll before preloading starts, or resumes after the user was busy.</td></tr>
          <tr><td><code>onNavigate</code></td><td></td><td><code>(ctx, kind) =&gt; void</code>, called after every resolved navigation in the browser, including the initial one, once the DOM has caught up. <code>kind</code> is <code>'start'</code>, <code>'push'</code>, <code>'replace'</code>, <code>'pop'</code> (Back, Forward, <code>close()</code>) or <code>'layer'</code>. The hook for <code>document.title</code>, meta tags, focus, scrolling and analytics. Never called during SSR.</td></tr>
        </tbody>
      </table>
      <p>Returns the router: <code>start()</code>, <code>match()</code>, <code>outlet()</code>, <code>matches()</code>, and every <code>Route</code> member except <code>run()</code>, read through to the active Route. That is the one the last <code>start()</code> returned in the browser, or the one whose <code>run()</code> is executing on the server. Reading a member with neither throws. The route table, the compiled matcher and the module cache live on the router, so they are shared across requests on a server.</p>
      <h3><code>router.start(url?)</code></h3>
      <p>Resolves <code>url</code> (default: <code>location.href</code> in the browser) to its page modules and returns a <code>Promise&lt;Route&gt;</code>. Rejects when nothing matches and the table has no <code>'*'</code> route. On a server, that is your 404. In the browser it also makes the Route the router's active one, attaches the <code>popstate</code> and delegated <code>click</code> listeners and schedules preloading. A second <code>start()</code> retires the previous Route for you. On the server it touches nothing shared, so render inside <code>route.run()</code>.</p>
      <h3><code>router.match(url?)</code></h3>
      <p>Resolves a URL against the table without loading anything: no import, no history, no listeners, no Route. Returns a <code>RouteContext</code>, or <code>null</code> when the URL is outside <code>base</code>, matches no pattern or, in the browser, is on another origin. Absolute URLs only, since <code>./</code> resolution needs an active route.</p>
      ${code("example.ts", `
// 404 before importing a single chunk
if (!router.match(request.url)) return new Response(null, { status: 404 })

// "is this link ours?" for a custom link component or a prefetch rule
const owned = router.match(href) !== null
`)}
      <h3><code>router.outlet()</code></h3>
      <p>The active route's pages as a <code>list()</code>. Place it once, wherever the pages go. A pushed layer is a later row of it. It is empty before <code>start()</code> resolves and after <code>stop()</code>. On the server it renders the Route whose <code>run()</code> is executing.</p>
      <h3><code>router.matches(table)</code></h3>
      <p>Renders the view of a second table that the active route's path matches, as a <code>list()</code> you place anywhere. See <a href="#router-matches"><code>matches()</code></a>.</p>
      <h3><code>Route</code></h3>
      <p>Every member but <code>run()</code> is also on the router, which is where an app reads it.</p>
      <table>
        <thead><tr><th>Member</th><th></th></tr></thead>
        <tbody>
          <tr><td><code>path</code>, <code>pattern</code>, <code>params</code>, <code>search</code>, <code>hash</code>, <code>url</code></td><td>the active match. <code>search</code> is a <code>URLSearchParams</code>. <code>search</code>, <code>hash</code> and <code>url</code> are live.</td></tr>
          <tr><td><code>pending</code></td><td>a navigation is waiting for a module or a loader</td></tr>
          <tr><td><code>error</code></td><td>the last failed load, cleared by the next navigation</td></tr>
          <tr><td><code>data</code></td><td>what the matched page's <code>load()</code> returned, for a server to serialize. A parent's is not on it.</td></tr>
          <tr><td><code>depth</code></td><td>how many layers are on the stack (1 for an ordinary page)</td></tr>
          <tr><td><code>go(href, { replace })</code></td><td>navigate, loading the module if needed. Never rejects: a module that fails, by rejecting or by throwing, lands on <code>error</code>.</td></tr>
          <tr><td><code>push(href)</code></td><td>open a route as a new layer on top, resolving with what it closes with. Accepts <code>./</code>. Rejects on no match or a failed module.</td></tr>
          <tr><td><code>href(path)</code></td><td>prefix a path with <code>base</code>, for <code>a({ href })</code>. Resolves <code>./</code> and <code>../</code> against the active route.</td></tr>
          <tr><td><code>stop()</code></td><td>detach every listener, dismiss open layers, empty the outlet. Idempotent. A stopped Route still answers with its last match, and <code>go()</code> does nothing.</td></tr>
          <tr><td><code>run(fn)</code></td><td>call <code>fn</code> with this Route as the router's active one and return its result: <code>route.run(() =&gt; renderToString(App))</code> on the server. Synchronous only. The Route stops being active when <code>fn</code> returns.</td></tr>
        </tbody>
      </table>
      <h3><code>RouteContext</code></h3>
      <p>A page's first argument: <code>path</code>, <code>pattern</code>, <code>params</code>, <code>search</code>, <code>hash</code>, <code>url</code>. It is the context the page was built with. Read <code>router.*</code> for live values. They differ only when the query or hash changed without a rebuild.</p>
      <p><code>params</code> is <code>{ [name]: string }</code> by default. A page can type it from its own pattern with <code>Params</code>, which turns <code>'/blog/:slug'</code> into <code>{ slug: string }</code> and <code>'/files/*rest'</code> into <code>{ rest: string }</code>:</p>
      ${code("pages/Post.ts", `
import type { Params, RouteContext } from 'nuclo-router'

export default function Post(ctx: RouteContext<Params<'/blog/:slug'>>) {
  return article(h1(ctx.params.slug))   // slug: string, nothing else exists
}
`)}
      <h3><code>PageProps</code></h3>
      <p>A page's second argument. Destructure what the page needs.</p>
      <table>
        <thead><tr><th>Prop</th><th></th></tr></thead>
        <tbody>
          <tr><td><code>layer</code></td><td>where the page sits in the stack. See <code>Layer</code> below.</td></tr>
          <tr><td><code>data</code></td><td>what the route's <code>load()</code> returned, or <code>undefined</code> without one. Typed by <code>PageProps&lt;TData&gt;</code>.</td></tr>
          <tr><td><code>outlet</code></td><td>where a parent page renders its child route. See <a href="#router-patterns">Nested Routes</a>.</td></tr>
          <tr><td><code>beforeLeave</code></td><td>registers a guard asked before this page is discarded. See <a href="#router-layers">Leave guards</a>.</td></tr>
        </tbody>
      </table>
      <h3><code>Layer</code></h3>
      <p>Where a page sits in the stack, and its way out.</p>
      <table>
        <thead><tr><th>Member</th><th></th></tr></thead>
        <tbody>
          <tr><td><code>depth</code></td><td>0 for the base page, 1 and up for pushed layers</td></tr>
          <tr><td><code>push(href)</code></td><td>open another layer from inside a page, same as <code>Route.push()</code></td></tr>
          <tr><td><code>replace(href)</code></td><td>swap this layer's page for another route in place: same depth, same history entry, and the <code>push()</code> that opened it resolves when the new page closes. Top layer only; at depth 0 it is <code>go(href, { replace: true })</code>.</td></tr>
          <tr><td><code>close(result?)</code></td><td>close this layer and everything above it, resolving the <code>push()</code> that opened it. No argument means dismissed. A no-op at depth 0.</td></tr>
        </tbody>
      </table>
      <h3><code>DataLoader</code> and <code>withLoad()</code></h3>
      <p><code>DataLoader</code> is <code>(ctx: RouteContext) =&gt; TData | Promise&lt;TData&gt;</code>, a page module's optional <code>load</code> export. <code>withLoad(loader, load)</code> makes a route whose <code>load</code> starts beside its chunk's import instead of after it. See <a href="#router-loaders">Route Loaders</a>.</p>
      <h3>Types</h3>
      <p>Every type is a named export of <code>nuclo-router</code>, so a page, a loader or a guard can be typed without importing from a path.</p>
      <table>
        <thead><tr><th>Type</th><th>What it is</th></tr></thead>
        <tbody>
          <tr><td><code>Params&lt;'/blog/:slug'&gt;</code></td><td>the params object for a pattern. <code>RouteParams</code> is the untyped shape, and <code>Match</code> is the matcher's result.</td></tr>
          <tr><td><code>PageComponent</code></td><td>a page: <code>(ctx, { layer, data, outlet, beforeLeave }) =&gt; …</code></td></tr>
          <tr><td><code>RouteModule</code></td><td>a page module: the component itself, or <code>{ default, load? }</code> as <code>import()</code> yields</td></tr>
          <tr><td><code>RouteLoader</code></td><td><code>() =&gt; RouteModule | Promise&lt;RouteModule&gt;</code>, optionally carrying a <code>load</code> from <code>withLoad()</code></td></tr>
          <tr><td><code>RouteTable</code></td><td>the table <code>createRouter()</code> takes: pattern to loader, or to a nested table</td></tr>
          <tr><td><code>RouterOptions</code></td><td><code>{ base?, preload?, idleTimeout?, onNavigate? }</code></td></tr>
          <tr><td><code>NavigateOptions</code></td><td><code>{ replace? }</code>, the second argument of <code>go()</code></td></tr>
          <tr><td><code>NavigationKind</code></td><td><code>'start' | 'push' | 'replace' | 'pop' | 'layer'</code>, the second argument of <code>onNavigate</code></td></tr>
          <tr><td><code>Outlet</code></td><td>the type of <code>outlet()</code> from <code>PageProps</code></td></tr>
          <tr><td><code>LeaveGuard</code></td><td><code>(to) =&gt; boolean | void | Promise&lt;…&gt;</code>, what <code>beforeLeave()</code> takes</td></tr>
          <tr><td><code>MatchView</code></td><td>what a <code>matches()</code> view is: params in, content or <code>import()</code> of a page out</td></tr>
        </tbody>
      </table>
    `,
      },
      {
        id: "router-layers",
        title: "Layers & Leave Guards",
        content: `
      <p><code>push()</code> opens a route on top of the current one instead of replacing it, and resolves with whatever that layer closes with. Because the pages are a single <code>list()</code> over the stack, opening a layer is an append. The page underneath is not re-rendered, so its DOM, its focus and its half-filled form are all still there when the layer closes.</p>
      <p>That makes the "I need a record that doesn't exist yet" flow work without throwing away the form the user was filling in:</p>
      ${code("pages/Edit.ts", `
// the page underneath
const created = await layer.push<Option>('/options/new')
if (created) { options.push(created); selected = created.id; update() }
`)}
      ${code("pages/NewOption.ts", `
// the pushed page: (ctx, { layer })
layer.close(created)   // resolves the push() above with the new option
layer.close()          // dismissed: resolves with undefined
`)}
      <p>Layers nest. A dialog that needs its own dialog calls <code>layer.push()</code> and awaits it, with no reference to the Route.</p>
      <ul>
        <li><strong>The URL is the top layer.</strong> <code>push()</code> adds a history entry, so a layer is linkable and Back closes it, resolving its <code>push()</code> as dismissed, exactly like Cancel. Back and <code>close()</code> are one code path: <code>close()</code> records its result and walks history back, and the depth in <code>history.state</code> is the authority. Browsers keep about 50 entries a tab, so after a long walk through layers the entry beneath may be gone: then <code>close()</code> closes the layers in place and rewrites the current entry to the page left showing.</li>
        <li><strong>An ordinary navigation clears the stack.</strong> A link click or <code>go()</code> is not a layer. It replaces everything and dismisses every open layer, so no caller is left awaiting.</li>
        <li><strong>A cold load is a standalone page.</strong> The URL names the top layer but not the stack beneath it, so opening a layer's URL directly renders it at depth 1 with <code>layer.depth === 0</code> and an inert <code>close()</code>. A pushed route has to make sense on its own. Branch on <code>layer.depth</code> to offer a link out instead of a dead Cancel button.</li>
        <li><strong>The promise cannot survive a reload</strong>, because it lives in a closure. Treat the result as a shortcut through a flow that also works the long way round.</li>
        <li><strong>Nothing is left awaiting.</strong> <code>stop()</code> dismisses every open layer, and a layer abandoned by a navigation resolves with <code>undefined</code>.</li>
      </ul>
      <h3>Leave guards</h3>
      <p>A page that holds something worth keeping, such as a half-filled form, registers a guard. It is asked before the page is discarded, and returning <code>false</code> (or a promise of it) keeps the page:</p>
      ${code("pages/Edit.ts", `
import type { PageProps, RouteContext } from 'nuclo-router'

export default function Edit(_ctx: RouteContext, { beforeLeave }: PageProps) {
  let dirty = false
  beforeLeave(() => !dirty || confirm('Discard your changes?'))
  return form(input({ onInput: () => (dirty = true) }), …)
}
`)}
      <ul>
        <li><strong>Only when the page goes.</strong> A child navigation under a layout, or a query or hash change that keeps the page, does not ask. A guard lives and dies with its page, so there is nothing to unregister.</li>
        <li><strong>Every way out.</strong> A link, <code>go()</code>, Back and Forward, a layer's <code>close()</code>, and <code>go()</code> to a URL the router does not own (leaving the app, where <code>to</code> is <code>null</code>). A refused Back or Forward is walked back, so the address bar stays on the page. Closing the tab or reloading is <code>beforeunload</code>'s job.</li>
        <li><strong><code>to</code></strong> is the <code>RouteContext</code> the navigation is heading to. Guards run innermost first and stop at the first refusal. One that throws keeps the page. <code>close(result)</code> goes through the guard too, so clear your flag before closing with a result.</li>
        <li>The router can only walk back history entries it wrote. A Back or Forward onto one it did not, such as a native <code>#fragment</code> link or another script's <code>pushState</code>, is not asked.</li>
      </ul>
    `,
      },
      {
        id: "router-matches",
        title: "matches() & Sub-routers",
        content: `
      <p><code>router.outlet()</code> renders the page. <code>router.matches(table)</code> renders something else that depends on where you are, such as a sidebar, breadcrumbs or a toolbar, from its own small table, without loading a route or adding a page:</p>
      ${code("app.ts", `
div(
  aside(
    router.matches({
      '/':           () => nav('Home links'),
      '/blog/new':   () => nav('Drafting tips'),
      '/blog/:slug': ({ slug }) => nav(\`More like \${slug}\`),
      '*':           () => import('./Sidebar.ts'),   // code-split, rendered once loaded
    }),
  ),
  main(router.outlet()),
)
`)}
      <ul>
        <li><strong>Same matching as the route table.</strong> The patterns, precedence, raw-path matching and <code>base</code> stripping are the router's own, so a view and a page always agree about the URL. It reads the top layer's path, like <code>router.path</code>.</li>
        <li><strong>A view</strong> is <code>(params, ctx) =&gt; content</code>, where <code>params</code> is typed from its pattern and <code>ctx</code> is the <code>RouteContext</code> with the view's <code>pattern</code> and <code>params</code>. It may instead return <code>import()</code> of a page module, which is called with <code>ctx</code> once it lands.</li>
        <li><strong>Nothing matches, nothing renders.</strong> Add a <code>'*'</code> view for a fallback. It is empty before <code>start()</code> and after <code>stop()</code>, like the outlet.</li>
        <li><strong>It re-renders only when the route changes</strong>, so a view keeps its DOM across anything that keeps the page.</li>
        <li><strong>A lazy view renders nothing until its module arrives.</strong> A failed <code>import()</code> is logged with <code>console.error</code>, does not set <code>router.error</code>, and is retried on the next navigation. A plain <code>update()</code> does not retry.</li>
        <li><strong>On the server</strong> a lazy view ships nothing, since its module lands on the client. Use a synchronous view for anything the first HTML must contain.</li>
      </ul>
      <h3>Sub-routers</h3>
      <p>Routes nest, so a sub-router is usually just a nested table. One router: the section's own <code>'/'</code> page is its chrome, and its children render in that page's <code>outlet()</code>, so the chrome survives navigation within the section:</p>
      ${code("routes.ts", `
createRouter({ '/': …, '/docs': docsRoutes, '*': … })
`)}
      <p>Or give the feature a router of its own, created but never started. The parent owns a single catch-all entry and the child resolves the tail against its own patterns, params and fallback:</p>
      ${code("routes.ts", `
// parent table
'/docs/*rest': () => import('./docs/Shell.ts'),
`)}
      ${code("docs/Shell.ts", `
const docs = createRouter(docsRoutes, { base: '/docs' })
const hit = docs.match()                       // { pattern: '/:topic', … }
const page = await docsRoutes[hit.pattern]()   // the app's own lookup
`)}
      <p>Never starting it is the point. <code>start()</code> is what attaches the listeners, and two started routers conflict. The trade is that the child owns resolution, so route loaders, which a started router runs, are yours to call. This shape also rebuilds the shell when the tail changes, because the router sees one route and the shell resolves the rest itself. A nested table is what gets you a parent the router keeps mounted, so prefer it unless the feature really needs its own router, base and fallback.</p>
    `,
      },
      {
        id: "router-multi",
        title: "Multiple Routers & Combined Loading",
        content: `
      <p>An app can have as many routers as it has areas. The rule that keeps this simple: <strong>start exactly one per document</strong>, and let every other router stay unstarted, resolving URLs with <code>match()</code>. Only the started router owns the URL, the history and the click listener. The rest are tables you ask questions of — and each area can load on its own clock, with its own spinner.</p>
      <h3>Combined loading: a chain of loaders</h3>
      <p>Every page on a matched chain may export <code>load()</code>. On a cold navigation to a child route, the layout's loader and the page's loader run <strong>in parallel</strong>, and one <code>router.pending</code> covers the whole chain: the previous page stays on screen until the pair resolves, so a half-loaded tree never paints. Each component receives its own <code>data</code>:</p>
      ${code("routes.ts", `
'/shop': {
  '/':          () => import('./pages/Shop.ts'),    // layout, has a load()
  './:section': () => import('./pages/Section.ts'), // page, has a load()
},
`)}
      ${code("pages/Shop.ts", `
import type { DataLoader, PageProps, RouteContext } from 'nuclo-router'

export const load: DataLoader<ShopData> = async () => {
  await wait(500)                              // a slow API
  return { sections: ['toys', 'books', 'music'] }
}

// the layout gets its own data, and its outlet for the child page
export default function Shop(_ctx: RouteContext, { data, outlet }: PageProps<ShopData>) {
  return div(
    h1('Shop'),
    nav(...data.sections.map((s) => a({ href: router.href(\`/shop/\${s}\`) }, s))),
    main(outlet()),
  )
}
`)}
      ${code("pages/Section.ts", `
export const load: DataLoader<SectionData> = async (ctx) => {
  await wait(900)                              // slower than the layout's
  return { section: ctx.params.section, items: catalog[ctx.params.section] }
}

// the page gets its own data: the two loaders ran beside each other
export default function Section(_ctx: RouteContext, { data }: PageProps<SectionData>) {
  return article(h2(data.section), ul(...data.items.map((i) => li(i))))
}
`)}
      <p>Both loaders start together, not one after the other. <code>router.pending</code> is true while either one is awaited, and false the rest of the time — a preloaded or eager route never flips it. Moving between sections keeps the layout, so only the section's loader runs again; the layout's data, its DOM and a half-typed input all survive. Re-navigating to the same URL re-runs the leaf's loader and rebuilds its row, exactly as with a single page.</p>
      <h3>Multiple loading: a second router with its own spinner</h3>
      <p>An independent area — a sidebar, a tray, a live region — gets a router of its own, created but never started, and its own loading flag. <code>router.pending</code> belongs to the started router and says nothing about this area, so the two can load side by side and either can finish first:</p>
      ${code("sidebar.ts", `
import { createRouter } from 'nuclo-router'

// Created but never started: start() is what attaches the history and click
// listeners, and only the main router is started. match() attaches nothing.
const standIn = () => ({ default: () => div() })   // never rendered

const sidebarRouter = createRouter({
  '/shop':          standIn,
  '/shop/:section': standIn,
  '*':              standIn,
}, { base: '/docs' })              // the same base as the main router

export const sidebar = { loading: false, info: null as SidebarInfo | null }

export async function refreshSidebar(at: string) {
  const hit = sidebarRouter.match(at)          // the second router resolves
  if (!hit || (hit.pattern !== '/shop' && hit.pattern !== '/shop/:section')) {
    sidebar.info = null; update(); return
  }
  sidebar.loading = true                       // its own flag, its own spinner
  sidebar.info = null; update()
  const data = await fetchSidebar(hit.params.section)
  sidebar.loading = false; sidebar.info = data
  update()
}
`)}
      ${code("routes.ts", `
createRouter(routes, {
  onNavigate: (ctx, kind) => {
    announce(kind)
    refreshSidebar(ctx.url)   // every navigation re-resolves the sidebar
  },
})
`)}
      <p>The second router is asked, never told: <code>match()</code> reads the URL and returns a context, and nothing about the sidebar ever enters the main route table. <code>onNavigate</code> runs after every resolved navigation, the initial one included, so it is the one place that keeps an independent area in step with the URL.</p>
      <ul>
        <li><strong><code>pending</code> belongs to the started router.</strong> A never-started router has no Route, no <code>pending</code> and no <code>error</code>. The area tracks its own flags, and a second spinner can sit next to the first. In the demo the sidebar loads for 800ms while the route's loaders run for 900ms, so the page can finish before the sidebar or the other way round.</li>
        <li><strong><code>match()</code> attaches nothing.</strong> Any number of unstarted routers may share the document; each has its own table, base and module cache, and none of them touch history. They cost a table and a matcher.</li>
        <li><strong>Its loaders never run.</strong> The started router runs the <code>load()</code> of the pages it matches. A never-started router only resolves, so if its views need data, fetch it yourself — the demo's <code>refreshSidebar()</code>. If you want loaders, a <a href="#router-matches">nested table</a> or a <a href="#router-regions">region a page fills</a> keeps that job with the started router.</li>
        <li><strong>Guard stale replies.</strong> A slow sidebar fetch must not land on the section you navigated away from. Bump a generation counter per refresh and drop replies that no longer match, the way the router itself retires overtaken navigations.</li>
        <li><strong>A lazy <code>matches()</code> view has no <code>pending</code> either.</strong> It renders nothing until its module lands. Three loading systems, three independent clocks: the route's <code>pending</code>, your own flags, and a lazy view that simply is not there yet.</li>
      </ul>
    `,
      },
      {
        id: "router-links",
        title: "Link Handling",
        content: `
      <p>The delegated listener navigates a left-click on an <code>&lt;a href&gt;</code>, including an SVG <code>&lt;a&gt;</code> and clicks on anything nested inside one, and steps aside for everything else: modifier-clicks and middle-clicks, a <code>target</code> other than <code>_self</code>, <code>download</code>, <code>rel="external"</code>, cross-origin hrefs, hash-only links on the current page, paths outside <code>base</code>, paths no route matches (so a server-rendered 404 is still reachable), and any event an app handler already called <code>preventDefault()</code> on. Opt a link out explicitly with <code>data-nuclo-router="off"</code>.</p>
      <h3>Scrolling</h3>
      <p>A pushed navigation preserves the current scroll position. When the new URL has a <code>#hash</code> matching an element on the page, that element is scrolled into view. <code>popstate</code> leaves scrolling to the browser. To land new pages at the top, do it in <code>onNavigate</code>, which says how the navigation happened:</p>
      ${code("routes.ts", `
let shown = ''
createRouter(routes, {
  onNavigate: (ctx, kind) => {
    // Not on Back/Forward (the browser restores those), nor for a query change on the same page.
    if (kind === 'push' && ctx.path !== shown && !ctx.hash) window.scrollTo(0, 0)
    shown = ctx.path
  },
})
`)}
      <h3>Notes</h3>
      <ul>
        <li><strong>Nothing is retained.</strong> The Route holds the page function and its context, never DOM. Navigating away releases the previous page. <code>stop()</code> releases the listeners and any in-flight load, and clears <code>pending</code>, so a retired Route never strands a spinner. A module that resolves after <code>stop()</code> is dropped silently.</li>
        <li><strong>Concurrency-safe on the server.</strong> <code>start()</code> returns per-request state and <code>run()</code> scopes it to one synchronous render, so interleaved requests cannot see each other's route. Only the module cache is shared. The scope ends when <code>run()</code>'s function returns. <code>renderToString()</code> is synchronous, so that is enough. An async or streaming render would need the Route carried across <code>await</code>s, which <code>run()</code> does not do.</li>
        <li><strong>Scroll restoration on <code>popstate</code></strong> is the browser's (<code>scrollRestoration</code>), not the router's.</li>
        <li><strong>Start one router per document.</strong> Each <code>start()</code> adds its own delegated <code>click</code> listener, and a second router's <code>start()</code> does not retire the first. Only a second <code>start()</code> on the same router does. To resolve a URL against another table, create a router and call only <code>match()</code>. It attaches nothing. An independent area can run its own loading beside the route's <code>pending</code> that way. See <a href="#router-multi">Multiple Routers &amp; Combined Loading</a>.</li>
        <li><strong>Not included, by design:</strong> hash and memory history, since the route lives in the pathname and a server must serve every route; two independently routed areas driven by one URL, since a page can fill several regions with <code>into()</code> but they all belong to the one matched route — an independent area can still keep its own unstarted router and loading, as in <a href="#router-multi">Multiple Routers &amp; Combined Loading</a>; and hover preloading, which you get by calling the route's own loader from a <code>mouseenter</code>.</li>
      </ul>
      <h3>Examples</h3>
      <p>Two runnable examples in the repository complement each other, so every setting is observable somewhere:</p>
      <ul>
        <li><a href="https://github.com/dan2dev/nuclo/tree/main/examples/router"><code>examples/router</code></a>: a client-side tour of the whole API. Every pattern form and precedence rule, the link-handling opt-outs, every Route member with live controls, a sub-router, the layer stack three deep, a relative section mounted at two parents, and route loaders with <code>pending</code> and <code>error</code>. Sets <code>preload: false</code> so those states stay visible.</li>
        <li><a href="https://github.com/dan2dev/nuclo/tree/main/examples/router-ssr"><code>examples/router-ssr</code></a>: <code>renderToString()</code> per request, hydration that provably claims the server's nodes, real 404 status codes, a non-root <code>base</code>, idle preloading you can watch in the network panel, and a loader whose data is handed from the server to the client so hydration does not refetch.</li>
      </ul>
    `,
      },
    ],
  },

  // ── Patterns ─────────────────────────────────────────────────────────────
  {
    title: "Patterns",
    sections: [
      {
        id: "computed",
        title: "Computed Values",
        content: `
      <p>Nuclo has no computed API. Use a plain function, and call it from dynamic values:</p>
      ${code("example.ts", `
let items = ['apple', 'banana', 'cherry']
let filter = ''

const visible = () => items.filter((item) => item.includes(filter))

const Fruits = () =>
  div(
    p(() => \`Showing \${visible().length} of \${items.length}\`),
    ul(list(visible, (item) => li(item))),
  )

filter = 'an'
update()
`)}
    `,
      },
      {
        id: "async",
        title: "Async & Loading",
        content: `
      <p>Use plain <code>async</code>/<code>await</code>, and call <code>update()</code> each time the state changes. For a fetch, that means once before the <code>await</code> and once after:</p>
      ${code("example.ts", `
let status: 'idle' | 'loading' | 'done' | 'error' = 'idle'
let result: unknown = null

async function loadData() {
  status = 'loading'
  update()
  try {
    result = await fetch('/api/data').then((r) => r.json())
    status = 'done'
  } catch {
    status = 'error'
  }
  update()
}
`)}
    `,
      },
      {
        id: "best-practices",
        title: "Best Practices",
        content: `
      <ul>
        <li><strong>Batch changes.</strong> Change all the state you need, then call <code>update()</code> once.</li>
        <li><strong>Keep dynamic values fast and pure.</strong> All of them run on every <code>update()</code>.</li>
        <li><strong>Use <code>scope()</code></strong> for small, frequent updates, such as typing or timers.</li>
        <li><strong>Render into the document.</strong> Nodes that are not in the document when <code>update()</code> runs stop updating.</li>
        <li><strong>Use <code>when()</code> and <code>list()</code></strong> for children that change, not a function that returns nodes.</li>
        <li><strong>Use <code>className</code>, not <code>class</code></strong>, and use <code>() =&gt; cx(...)</code> or <code>{ className: () =&gt; … }</code> for dynamic classes.</li>
        <li><strong>Define styles once</strong>, at module level.</li>
        <li><strong>Server rendering:</strong> render first, then put <code>getCssText()</code> in <code>&lt;style id="nuclo-styles"&gt;</code>. Pass request data as arguments, and keep HTML comments in the output.</li>
      </ul>
    `,
      },
    ],
  },

  // ── Reference ────────────────────────────────────────────────────────────
  {
    title: "Reference",
    sections: [
      {
        id: "api-index",
        title: "API Index",
        content: `
      <p>Every public function, and where it comes from.</p>
      <h3><code>nuclo</code> (global and named export)</h3>
      <ul>
        <li><a href="#api-update"><code>update(...scopeIds)</code></a>: run all dynamic values, or those in the given scopes.</li>
        <li><a href="#api-scope"><code>scope(...ids)</code></a>: give an element scope ids for <code>update(id)</code>.</li>
        <li><a href="#api-when"><code>when(condition, ...content)</code></a>: conditional content, with <code>.when()</code> and <code>.else()</code>.</li>
        <li><a href="#api-list"><code>list(items, renderItem)</code></a>: one row per item, matched by identity.</li>
        <li><a href="#api-region"><code>region(options)</code></a> and <a href="#api-region"><code>into(id, ...content)</code></a>: a named place in the tree, and content that fills it from anywhere.</li>
        <li><a href="#events"><code>on(type, listener, options?)</code></a>: an event listener, or <a href="#lifecycle"><code>on('mount')</code> / <code>on('destroy')</code></a>.</li>
        <li><a href="#api-render"><code>render(App, parent?)</code></a>: build and append.</li>
        <li><a href="#api-hydrate"><code>hydrate(App, parent?)</code></a>: take over server HTML.</li>
        <li><a href="#api-force-update"><code>forceUpdate()</code></a>: call components again and patch the DOM.</li>
        <li><a href="#api-styling"><code>css(name?, style)</code></a>: generated classes from a style object.</li>
        <li><a href="#api-cx"><code>cx(...inputs)</code></a>: combine styles, later wins.</li>
        <li><a href="#api-create-css"><code>createCss(theme)</code></a>: themed <code>css</code>, <code>cx</code>, <code>variants</code>, <code>keyframes</code> and <code>globalStyle</code>.</li>
        <li><a href="#api-variants"><code>variants(config)</code></a>: styles from options.</li>
        <li><a href="#api-keyframes"><code>keyframes(frames)</code></a> and <a href="#api-keyframes"><code>globalStyle(selector, style)</code></a>.</li>
      </ul>
      <h3><code>nuclo</code> (named export only)</h3>
      <ul>
        <li><a href="#api-css-text"><code>getCssText()</code></a> and <a href="#api-css-text"><code>resetStyles()</code></a>.</li>
      </ul>
      <h3><code>nuclo/ssr</code></h3>
      <ul>
        <li><a href="#api-ssr"><code>renderToString(input)</code></a>, <code>renderManyToString(inputs)</code>, <code>renderToStringWithContainer(input, tag?, attrs?)</code> and <code>getCssText()</code>.</li>
      </ul>
      <h3><code>nuclo/polyfill</code></h3>
      <ul>
        <li><a href="#api-polyfill">A side-effect import</a>, plus <code>document</code>, <code>Event</code>, <code>CustomEvent</code>, <code>Node</code>, <code>Element</code>, <code>HTMLElement</code> and the <code>Nuclo*</code> classes.</li>
      </ul>
      <h3><code>nuclo-router</code> (separate package)</h3>
      <ul>
        <li><a href="#router-api"><code>createRouter(table, options?)</code></a>: the router, with <code>start()</code>, <code>match()</code>, <code>outlet()</code>, <code>matches()</code>, <code>go()</code>, <code>push()</code>, <code>href()</code> and <code>stop()</code>.</li>
        <li><a href="#router-loaders"><code>withLoad(loader, load)</code></a>: a route whose data loader starts beside its chunk.</li>
        <li><a href="#router-api">Types</a>: <code>RouteContext</code>, <code>PageProps</code>, <code>Params</code>, <code>DataLoader</code>, <code>RouteTable</code> and more.</li>
      </ul>
      <h3>Globals only</h3>
      <ul>
        <li><a href="#tag-builders">175 tag builders</a>: <code>div</code>, <code>span</code>, …, <code>var_</code>, and <code>svgSvg</code>, <code>pathSvg</code>, ….</li>
        <li><a href="#typescript-setup">Types</a>: <code>NodeModFn</code>, <code>NodeModLike</code>, <code>ExpandedElement</code> and more. Styling types such as <code>StyleResult</code> can also be imported from <code>'nuclo'</code>.</li>
      </ul>
      <h3>Special keys</h3>
      <ul>
        <li><a href="#attributes">Attributes</a>: <code>className</code>, <code>style</code>, <a href="#events"><code>on*</code> handlers</a>, <a href="#lifecycle"><code>onMount</code> and <code>onDestroy</code></a>.</li>
        <li><a href="#style-objects">Style objects</a>: shorthands, pseudo states, <code>&amp;</code> selectors, <code>@</code> rules and <code>raw</code>.</li>
      </ul>
    `,
      },
      {
        id: "faq",
        title: "Frequently Asked Questions",
        content: `
      <h3>Does changing state update the UI?</h3>
      <p>No. The DOM stays as it is until you call <code>update()</code>.</p>

      <h3>Does Nuclo use signals, proxies or a virtual DOM?</h3>
      <p>No. State stays plain JavaScript. When a tree is rendered, Nuclo creates real elements and text nodes. <code>update()</code> runs every registered dynamic value, or those inside the given scopes, and patches those same nodes where a value changed. There is no dependency graph and no virtual tree.</p>

      <h3>Why does my page show "false"?</h3>
      <p>Booleans render as text. <code>div(ok &amp;&amp; span('Done'))</code> shows "false". Use <code>when(() =&gt; ok, span('Done'))</code> for children, and <code>ok ? 'Done' : ''</code> for text.</p>

      <h3>Why doesn't my list row change when I edit the item?</h3>
      <p>Rows for items that are still in the list are kept, not rendered again. Use dynamic values such as <code>() =&gt; todo.text</code> for fields that change. See <a href="#api-list"><code>list()</code></a>.</p>

      <h3>Why does part of my UI stop updating?</h3>
      <p>Usually its nodes were not in the document when <code>update()</code> ran. Nuclo stops tracking those nodes, even after you attach them, so render into a container that is in the document. Two other causes: a <code>when()</code> whose condition keeps throwing does not change, and a text function that throws on its first run stays empty. See <a href="#api-update"><code>update()</code></a>.</p>

      <h3>When should I use <code>forceUpdate()</code>?</h3>
      <p>Only for rare changes to static values, such as switching the language. For everything else, use <code>update()</code>. See <a href="#api-force-update"><code>forceUpdate()</code></a>.</p>

      <h3>How do I put a page into a layout without passing it down as a prop?</h3>
      <p>Mark the place with <code>region({ id: 'main' })</code> and have the page return <code>into('main', …)</code>. See <a href="#api-region"><code>region()</code> &amp; <code>into()</code></a>.</p>

      <h3>How do I unmount an app?</h3>
      <p>Wrap it in <code>when()</code> and switch the condition off. Removing the DOM yourself does not run <code>onDestroy</code>. See <a href="#lifecycle">Lifecycle</a>.</p>

      <h3>Does Nuclo include a router?</h3>
      <p>Not in the core package. Routing ships separately as <code>nuclo-router</code>, with server rendering, hydration, code-split routes and idle preloading. Install it with <code>npm install nuclo nuclo-router</code>. See <a href="#router-overview">nuclo-router</a>.</p>

      <h3>Does Nuclo have effects?</h3>
      <p>No. <code>onMount</code> and <code>onDestroy</code> run once per element, tied to insertion and removal. Nothing runs again because some state changed.</p>
    `,
      },
    ],
  },
];

// ── The docs page's chrome ──
export const LABELS = {
  documentation: "Documentation",
  title: "Nuclo documentation",
  lead: "Build your first Nuclo app, then explore explicit updates, typed CSS, and server-side rendering.",
  quickStart: "Quick start",
  quickStartLink: "Quick Start",
  nucloMark: "Nuclo mark",
  facts: { release: "Current release", builders: "Tag builders", gzipped: "Core, gzipped", model: "Runtime model", modelValue: "Explicit" },
  noResults: "No matching sections",
  filterSections: "Filter sections",
  filter: "Filter",
  closeNavigator: "Close navigator",
  docsSections: "Docs sections",
  docsNavigation: "Docs navigation",
  onThisPage: "On this page",
  publicApi: "Public API",
  linkTo: (title: string) => `Link to ${title}`,
  openExample: (title: string) => `Open the ${title} example`,
  example: (title: string) => `Example: ${title}`,
};
