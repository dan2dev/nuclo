/// <reference path="../types/index.d.ts" />
/**
 * Type-level tests for attribute values, element/modifier contracts and the
 * boundaries of the builder API — compiled by `npm run typecheck`
 * (tsconfig.typecheck.json), never executed. A wrong inference either fails
 * to compile directly or trips an `Expect<Equal<...>>` / `@ts-expect-error`
 * probe.
 *
 * Covers: ExpandedElement as a real Node, host-tag inference inside when(),
 * nullish / css() / cx() / resolver attribute values, rejected readonly and
 * method keys, modifier return types, SVG roots in render/hydrate/forceUpdate,
 * variant value typing, lifecycle on() overloads and list() item boundaries.
 */
import "../src";
import * as api from "../types/index";
import * as source from "../src/index";
import { NucloDocument } from "../types/polyfill";
import { NucloDocument as SourceNucloDocument } from "../src/polyfill";

type Equal<X, Y> =
  (<T>() => T extends X ? 1 : 2) extends (<T>() => T extends Y ? 1 : 2) ? true : false;
type Expect<T extends true> = T;
type IsAny<T> = 0 extends 1 & T ? true : false;

declare const maybeStr: string | undefined;
declare const maybeNull: string | null;
declare const flag: boolean;

// ─── ExpandedElement is a real DOM node ──────────────────────────────────────

const rendered = render(div());
type _Rendered = Expect<Equal<typeof rendered, ExpandedElement<"div">>>;
document.body.append(rendered);
document.body.appendChild(rendered);
rendered.remove();
render(div()).remove();
const asNode: Node = rendered;
const asHtml: HTMLElement = rendered;
void asNode;
void asHtml;

// Tag-specific members stay optional; HTMLElement members are always there.
const link = render(a({ href: "/x" }));
type _LinkHref = Expect<Equal<typeof link.href, string | undefined>>;
type _LinkId = Expect<Equal<typeof link.id, string>>;
type _LinkTag = Expect<Equal<typeof link.tagName, string>>;

const detached = div("x")();
type _Detached = Expect<Equal<typeof detached, ExpandedElement<"div">>>;
document.body.append(detached, api.render(span()), source.render(span()));

// @ts-expect-error a bare `{ tagName }` object is not an element
const fakeInput: ExpandedElement<"input"> = { tagName: "INPUT" };
// @ts-expect-error nor is one for the default tag
const fakeElement: ExpandedElement = { tagName: "DIV" };
// @ts-expect-error a text node is not an element
const textAsElement: ExpandedElement<"div"> = document.createTextNode("x");

// Real DOM elements are ExpandedElements of their tag.
const realInput: ExpandedElement<"input"> = document.createElement("input");
const realDiv: ExpandedElement = document.createElement("div");
void realInput;
void realDiv;

// ─── when(): the host tag reaches handlers in its content ────────────────────

button(when(true, on("click", (e) => {
  type _Target = Expect<Equal<typeof e.currentTarget, EventTarget & HTMLButtonElement>>;
})));
button(when(true, { onClick(e) {
  type _Target = Expect<Equal<typeof e.currentTarget, EventTarget & HTMLButtonElement>>;
} }));
input(when(true, { onInput: (e) => {
  type _Value = Expect<Equal<typeof e.currentTarget.value, string>>;
} }));
input(when(() => flag, on("input", (e) => {
  type _Target = Expect<Equal<typeof e.currentTarget, EventTarget & HTMLInputElement>>;
})));
div(when(true, { onClick: (e) => {
  type _Event = Expect<Equal<typeof e, PointerEvent & { currentTarget: HTMLDivElement }>>;
} }));

// The last branch of a chain is typed by the host it is mounted in.
input(when(true, "a").when(flag, { onInput: (e) => {
  type _Target = Expect<Equal<typeof e.currentTarget, EventTarget & HTMLInputElement>>;
} }));
input(when(true, "a").when(flag, "b").else({ onChange: (e) => {
  type _Target = Expect<Equal<typeof e.currentTarget, EventTarget & HTMLInputElement>>;
} }));
// Earlier branches have no host to infer from (TypeScript does not type a
// call chain backwards): they see the generic element unless the chain names
// its tag up front, which every later branch then inherits.
input(
  when<"input">(true, { onInput: (e) => {
    type _Target = Expect<Equal<typeof e.currentTarget, EventTarget & HTMLInputElement>>;
  } })
    .when(flag, { onInput: (e) => {
      type _Target = Expect<Equal<typeof e.currentTarget, EventTarget & HTMLInputElement>>;
    } })
    .else({ onChange: (e) => {
      type _Value = Expect<Equal<typeof e.currentTarget.value, string>>;
    } }),
);
input(
  when(true, { onInput: (e) => {
    type _Target = Expect<Equal<typeof e.currentTarget, EventTarget & HTMLElementTagNameMap[ElementTagName]>>;
  } }).else("x"),
);
button(when(true, "a").else(on("click", (e) => {
  type _Target = Expect<Equal<typeof e.currentTarget, EventTarget & HTMLButtonElement>>;
})));

// The module and source signatures infer the same way.
button(api.when(true, { onClick: (e) => {
  type _Target = Expect<Equal<typeof e.currentTarget, EventTarget & HTMLButtonElement>>;
} }));
input(source.when(true, { onInput: (e) => {
  type _Target = Expect<Equal<typeof e.currentTarget, EventTarget & HTMLInputElement>>;
} }));
type _WhenSignature = Expect<Equal<typeof api.when, typeof source.when>>;
type _WhenGlobal = Expect<Equal<typeof api.when, typeof when>>;

// An explicit tag still works, and standalone builders keep the default tag.
const typedWhen = when<"input">(true, { value: "x" });
type _TypedWhen = Expect<Equal<typeof typedWhen, WhenBuilder<"input">>>;
const looseWhen = when(true, "a").when(false, "b").else("c");
type _LooseWhen = Expect<Equal<typeof looseWhen, WhenBuilder>>;
input(typedWhen);
div(looseWhen, span(looseWhen));
// A built WhenBuilder mounts under any parent, like every block modifier.
div(typedWhen);

// Elements of another tag stay valid content under any host.
ul(when(true, div("x")).else(li("y")));
ul(when(true, div()));
div(when(true, "text", 42, span("el"), when(false, "nested")));
const whenAnchor = render(when(true, "x"));
type _WhenAnchor = Expect<Equal<typeof whenAnchor, Comment>>;

// @ts-expect-error attribute values in when() content are checked against the host
div(when(true, { id: 123 }));
// @ts-expect-error `value` is not a div attribute handler target
div(when(true, { onClick: (e) => e.currentTarget.value }));

// ─── Attribute values: nullish, css()/cx(), resolvers ────────────────────────

div({ title: null });
div({ title: undefined });
div({ title: maybeNull });
div({ title: maybeStr });
div({ title: () => maybeStr });
div({ title: () => maybeNull });
div({ hidden: () => (flag ? true : null) });
input({ value: () => maybeStr, disabled: undefined, checked: () => flag });

// Optional props forwarded as-is (an `exactOptionalPropertyTypes`-style
// explicit undefined included).
declare const props: { title?: string; id?: string | undefined; label?: string | null };
div({ title: props.title, id: props.id, ariaLabel: props.label });
div({ title: () => props.title });

div({ className: "a" });
div({ className: css({ padding: "4px" }) });
div({ className: cx("a", flag && "b") });
div({ className: () => cx("a", "b") });
div({ className: () => css({ padding: "4px" }) });
div({ className: () => maybeStr });
div({ className: null });
div({ className: undefined });
div({ className: () => (flag ? "on" : null) });

div({ style: { color: "red", opacity: 0.5 } });
div({ style: { color: null } });
div({ style: null });
div({ style: undefined });
div({ style: () => null });
div({ style: () => (maybeStr ? { color: maybeStr } : undefined) });

// @ts-expect-error className is a string or a css()/cx() result
div({ className: 5 });
// @ts-expect-error className does not take an array
div({ className: ["a", "b"] });
// @ts-expect-error a className resolver must return a string or css()/cx() result
div({ className: () => 5 });
// @ts-expect-error style values are strings, numbers or null
div({ style: { color: true } });
// @ts-expect-error style values cannot be resolvers
div({ style: { color: () => "red" } });
// @ts-expect-error a style resolver returns a style object or nullish
div({ style: () => 5 });

// Reactive factories must return the attribute's own type.
// @ts-expect-error title resolves to a string
div({ title: () => 5 });
// @ts-expect-error disabled resolves to a boolean
button({ disabled: () => "yes" });
// @ts-expect-error href resolves to a string
a({ href: () => ({ url: "/x" }) });
// @ts-expect-error tabIndex is a number
div({ tabIndex: "1" });
// @ts-expect-error a non-nullish wrong value is still rejected
a({ href: 5 });

// ─── Attribute keys: only settable native members ────────────────────────────

div({ id: "a", title: "b", hidden: true, tabIndex: 1, dir: "ltr", lang: "en" });
input({ type: "checkbox", checked: true, value: "x", readOnly: true });
a({ href: "/x", target: "_blank", rel: "noopener" });
label({ htmlFor: "x" });

// Custom attributes keep working with primitive values and resolvers.
div({ "data-id": 1, "data-on": true, "data-big": 1n, "aria-hidden": "true", role: "button" });
div({ "data-id": () => 1, "aria-label": () => maybeStr, "data-x": null, "data-y": undefined });
div({ ariaHidden: "true", ariaLabel: () => "x" });
div({ onCustomThing: (_e: CustomEvent) => {} });

// @ts-expect-error readonly members are not attributes
div({ nodeType: 3 });
// @ts-expect-error readonly members are not attributes
div({ offsetWidth: 5 });
// @ts-expect-error readonly members are not attributes
div({ tagName: "X" });
// @ts-expect-error readonly members are not attributes
div({ children: document.body.children });
// @ts-expect-error readonly members are not attributes
div({ classList: document.body.classList });
// @ts-expect-error methods are not attributes
div({ click: () => undefined });
// @ts-expect-error methods are not attributes
div({ appendChild: () => document.body });
// @ts-expect-error readonly members are rejected on tag-specific elements too
input({ validity: null });
// @ts-expect-error readonly members are rejected inside when() content too
div(when(true, { nodeType: 3 }));

// @ts-expect-error custom attribute values must be primitive
div({ "aria-hidden": { nope: 1 } });
// @ts-expect-error custom attribute values must be primitive
div({ "data-x": Symbol("x") });
// @ts-expect-error custom attribute values must be primitive
div({ "data-list": ["a", "b"] });

// ─── Modifier return types ───────────────────────────────────────────────────

div((parent, index) => {
  type _Parent = Expect<Equal<typeof parent, ExpandedElement<"div">>>;
  type _Index = Expect<Equal<typeof index, number>>;
});
div((_parent, _index) => "text");
div((_parent, _index) => 42);
div((_parent, _index) => null);
div((_parent, _index) => ({ id: "x" }));
div((_parent, _index) => document.createElement("span"));
div((_parent, _index) => document.createTextNode("x"));
const voidModifier: NodeModFn<"div"> = (parent) => { parent.hidden = true; };
div(voidModifier);

// A returned function is never called by the runtime, so it is rejected.
// @ts-expect-error a modifier cannot return a text resolver
div((_parent, _index) => () => "text");
// @ts-expect-error a modifier cannot return an element factory
div((_parent, _index) => span("x"));
// @ts-expect-error NodeModFn itself rejects function results
const functionModifier: NodeModFn<"div"> = (_parent, _index) => () => "text";

// ─── render / hydrate / forceUpdate: SVG roots ───────────────────────────────

const svgRoot = render(svgSvg({ viewBox: "0 0 1 1" }));
type _SvgRoot = Expect<Equal<typeof svgRoot, SVGSVGElement>>;
const svgLazy = render(() => circleSvg());
type _SvgLazy = Expect<Equal<typeof svgLazy, SVGCircleElement>>;
const svgHydrated = hydrate(svgSvg());
type _SvgHydrated = Expect<Equal<typeof svgHydrated, SVGSVGElement>>;
const svgForced = forceUpdate(circleSvg());
type _SvgForced = Expect<Equal<typeof svgForced, SVGCircleElement>>;
svgRoot.viewBox.baseVal.width;
document.body.append(svgRoot);

const moduleSvg = api.render(svgSvg());
const sourceSvg = source.render(svgSvg());
const moduleSvgHydrated = api.hydrate(svgSvg());
const sourceSvgForced = source.forceUpdate(svgSvg());
type _ModuleSvg = Expect<Equal<typeof moduleSvg, SVGSVGElement>>;
type _SourceSvg = Expect<Equal<typeof sourceSvg, SVGSVGElement>>;
type _ModuleSvgHydrated = Expect<Equal<typeof moduleSvgHydrated, SVGSVGElement>>;
type _SourceSvgForced = Expect<Equal<typeof sourceSvgForced, SVGSVGElement>>;
type _RenderGlobal = Expect<Equal<typeof api.render, typeof render>>;
type _HydrateGlobal = Expect<Equal<typeof api.hydrate, typeof hydrate>>;
type _ForceGlobal = Expect<Equal<typeof api.forceUpdate, typeof forceUpdate>>;

// HTML roots and block roots are unaffected by the SVG overload.
const htmlHydrated = hydrate(input());
type _HtmlHydrated = Expect<Equal<typeof htmlHydrated, ExpandedElement<"input">>>;
const htmlForced = forceUpdate(() => div());
type _HtmlForced = Expect<Equal<typeof htmlForced, ExpandedElement<"div">>>;
const listAnchor = render(list(() => [1], () => null));
type _ListAnchor = Expect<Equal<typeof listAnchor, Comment>>;

// @ts-expect-error an SVG root is not an HTML element
const svgAsDiv: HTMLDivElement = render(svgSvg());
// @ts-expect-error an HTML root is not an SVG element
const divAsSvg: SVGSVGElement = render(div());
// @ts-expect-error render needs a modifier, not a string
render("text");

// ─── variants(): value typing ────────────────────────────────────────────────

const sized = variants({
  variants: {
    size: { 1: { padding: "4px" }, 2: { padding: "8px" } },
    tone: { info: {}, warn: {} },
    solid: { true: {}, false: {} },
    ghost: { true: {} },
  },
});
type _SizedProps = Expect<Equal<
  NonNullable<Parameters<typeof sized>[0]>,
  {
    readonly size?: 1 | 2 | "1" | "2";
    readonly tone?: "info" | "warn";
    readonly solid?: boolean;
    readonly ghost?: boolean;
  }
>>;
sized({ size: 1 });
sized({ size: "2" });
sized({ tone: "info", solid: true, ghost: false });
sized({ size: undefined });
sized();

// @ts-expect-error numeric groups are not boolean
sized({ size: true });
// @ts-expect-error only declared numeric values
sized({ size: 3 });
// @ts-expect-error only declared numeric values, as strings too
sized({ size: "3" });
// @ts-expect-error only declared tone names
sized({ tone: "danger" });
// @ts-expect-error boolean groups do not take their key names as strings
sized({ solid: "true" });
// @ts-expect-error boolean groups do not take numbers
sized({ ghost: 1 });
// @ts-expect-error unknown variant group
sized({ weight: "bold" });

const moduleSized = api.variants({ variants: { size: { 1: {}, 2: {} } } });
moduleSized({ size: 2 });
// @ts-expect-error numeric groups are not boolean on the module surface either
moduleSized({ size: false });

// ─── on(): lifecycle overloads ───────────────────────────────────────────────

div(on("mount", (el) => {
  type _El = Expect<Equal<typeof el, HTMLDivElement>>;
}));
div(on("destroy", (el) => {
  type _El = Expect<Equal<typeof el, HTMLDivElement>>;
}));
div(on("mount", async () => {}), { onMount: async () => {} });
div(on("click", () => {}, true), on("click", () => {}, { once: true }));
div(on("my-event", (e) => {
  type _Event = Expect<Equal<typeof e, Event & { currentTarget: HTMLDivElement }>>;
}, { passive: true }));
div(on<"my-event", CustomEvent<number>>("my-event", (e) => {
  type _Detail = Expect<Equal<typeof e.detail, number>>;
}));
declare const dynamicEvent: string;
div(on(dynamicEvent, () => {}, true));

// Lifecycle listeners take no listener options.
// @ts-expect-error "mount" has no options
on("mount", () => {}, true);
// @ts-expect-error "mount" has no options
div(on("mount", () => {}, { once: true }));
// @ts-expect-error "destroy" has no options
on("destroy", () => {}, false);
// @ts-expect-error "mount" has no options on the module surface
api.on("mount", () => {}, true);
// @ts-expect-error "destroy" has no options on the source surface
source.on("destroy", () => {}, { once: true });
type _OnSignature = Expect<Equal<typeof api.on, typeof source.on>>;
type _OnGlobal = Expect<Equal<typeof api.on, typeof on>>;

// ─── NucloDocument.createElement ─────────────────────────────────────────────

const ssrDocument = new NucloDocument();
const ssrInput = ssrDocument.createElement("input");
type _SsrInput = Expect<Equal<typeof ssrInput, ExpandedElement<"input">>>;
type _SsrInputValue = Expect<Equal<typeof ssrInput.value, string | undefined>>;
declare const tagUnion: "ul" | "ol";
const ssrListElement = ssrDocument.createElement(tagUnion);
type _SsrListElement = Expect<Equal<typeof ssrListElement, ExpandedElement<"ul" | "ol">>>;
// Custom element names and dynamic strings fall back to the generic element.
const ssrCustom = ssrDocument.createElement("x-widget");
type _SsrCustom = Expect<Equal<typeof ssrCustom, ExpandedElement>>;
declare const dynamicTag: string;
const ssrDynamic = ssrDocument.createElement(dynamicTag);
type _SsrDynamic = Expect<Equal<typeof ssrDynamic, ExpandedElement>>;
const sourceSsrInput = new SourceNucloDocument().createElement("input");
type _SourceSsrInput = Expect<Equal<typeof sourceSsrInput, ExpandedElement<"input">>>;

// @ts-expect-error a tag name is required
ssrDocument.createElement();
// @ts-expect-error a tag name is a string
ssrDocument.createElement(5);
// @ts-expect-error an input element is not a div element
const ssrWrongTag: HTMLDivElement = ssrDocument.createElement("input");

// Custom element tags are typed only once HTMLElementTagNameMap declares them.
// @ts-expect-error "x-widget" is not a known tag name
type _CustomBuilder = ExpandedElementBuilder<"x-widget">;

// ─── Boundaries: list() items, tuples, union tags ────────────────────────────

declare const anyItems: any[];
div(list(() => anyItems, (item, index) => {
  type _Item = Expect<IsAny<typeof item>>;
  type _Index = Expect<Equal<typeof index, number>>;
  return null;
}));

declare const neverItems: never[];
div(list(() => neverItems, (item) => {
  type _Item = Expect<Equal<typeof item, never>>;
  return null;
}));
div(list(() => [], (item) => {
  type _Item = Expect<Equal<typeof item, never>>;
  return null;
}));

declare const pair: readonly [number, string];
div(list(() => pair, (item) => {
  type _Item = Expect<Equal<typeof item, number | string>>;
  return span(String(item));
}));
div(list(() => [1, 2] as const, (item) => {
  type _Item = Expect<Equal<typeof item, 1 | 2>>;
  return null;
}));
declare const frozen: readonly { readonly id: number }[];
ul(list(() => frozen, (item) => {
  type _Item = Expect<Equal<typeof item, { readonly id: number }>>;
  return li({ "data-id": item.id, title: () => maybeStr });
}));

// @ts-expect-error list rows are checked like any other attribute object
ul(list(() => frozen, (item) => li({ nodeType: item.id })));
// @ts-expect-error the provider must return an iterable
div(list(() => 5, () => null));

// Union tags: a builder of either tag, and modifiers typed for both.
declare const headingBuilder: ExpandedElementBuilder<"h1"> | ExpandedElementBuilder<"h2">;
const heading = render(headingBuilder({ title: null }, "x"));
const headingElement: HTMLElement = heading;
heading.remove();
void headingElement;
// @ts-expect-error attributes must be valid for every tag in the union
headingBuilder({ nodeType: 1 });

const sharedModifier: NodeModFn<"input" | "textarea"> = (parent) => {
  type _Value = Expect<Equal<typeof parent.value, string | undefined>>;
};
void sharedModifier;
