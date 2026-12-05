/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { render, hydrate, forceUpdate } from "../../src/render";
import { update } from "../../src/update/update";
import { renderToString } from "../../src/ssr/render-to-string";
import "../../src";

/**
 * Static string/number children of a fresh build are appended by
 * applyModifiers() itself. The DOM must be what the modifier path produced:
 * bare text nodes on the client, `<!-- text-N -->` + text when serializing.
 */
describe("static text children — direct append", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("client render: one bare text node per string/number, in order, no markers", () => {
    const el = render(div("a", 1, span("b"), 0, "c", -2.5), container) as HTMLElement;
    expect(el.innerHTML).toBe("a1<span>b</span>0c-2.5");
    expect(Array.from(el.childNodes).map((n) => n.nodeType)).toEqual([3, 3, 1, 3, 3, 3]);
    expect(el.childNodes[1].textContent).toBe("1");
  });

  it("an empty string is still its own (empty) text node", () => {
    const el = render(div("", "x", ""), container) as HTMLElement;
    expect(el.childNodes.length).toBe(3);
    expect(Array.from(el.childNodes).map((n) => n.textContent)).toEqual(["", "x", ""]);
  });

  it("NaN, Infinity and other primitives render as before", () => {
    const el = render(div(NaN, Infinity, true as unknown as string, 10n as unknown as number), container) as HTMLElement;
    expect(el.textContent).toBe("NaNInfinitytrue10");
    expect(el.childNodes.length).toBe(4);
  });

  it("text is escaped by the DOM, never parsed", () => {
    const el = render(div("<b>&</b>"), container) as HTMLElement;
    expect(el.childNodes.length).toBe(1);
    expect(el.textContent).toBe("<b>&</b>");
  });

  it("SSR output keeps a text-N marker per text child, numbered per child", () => {
    const App = () => div("a", 1, "", span("b", "c"), () => "d", "e");
    expect(renderToString(App)).toBe(
      "<div><!-- text-0 -->a<!-- text-1 -->1<!-- text-2 --><span><!-- text-3 -->b<!-- text-4 -->c</span>" +
      "<!-- text-4 -->d<!-- text-5 -->e</div>",
    );
  });

  it("SSR output starts numbering at the element's own index", () => {
    expect(renderToString(div(span("a"), span("b", 2)))).toBe(
      "<div><span><!-- text-0 -->a</span><span><!-- text-1 -->b<!-- text-2 -->2</span></div>",
    );
  });

  it("hydrates server text: nodes are claimed, mismatches patched, empty text restored", () => {
    const server = () => div("a", 1, "", span("b"), "tail");
    container.innerHTML = renderToString(server);
    const root = container.firstElementChild!;
    const first = root.childNodes[1];
    const spanEl = root.querySelector("span")!;

    const el = hydrate(() => div("a", 2, "", span("b"), "tail"), container) as HTMLElement;
    expect(el).toBe(root);
    expect(el.childNodes[1]).toBe(first);
    expect(el.querySelector("span")).toBe(spanEl);
    expect(el.textContent).toBe("a2btail");
  });

  it("forceUpdate() claims and patches the bare text nodes of a client render", () => {
    let label = "one";
    let n = 1;
    const App = () => div(label, n, span("s"));
    const el = render(App, container) as HTMLElement;
    const nodes = Array.from(el.childNodes);
    label = "two";
    n = 2;
    forceUpdate();
    expect(Array.from(el.childNodes)).toEqual(nodes);
    expect(el.innerHTML).toBe("two2<span>s</span>");
  });

  it("static text next to reactive text keeps the reactive node updating", () => {
    let n = 0;
    const el = render(div("count: ", () => n, "!"), container) as HTMLElement;
    expect(el.textContent).toBe("count: 0!");
    n = 5;
    update();
    expect(el.textContent).toBe("count: 5!");
    expect(el.childNodes.length).toBe(3);
  });

  it("fresh children built during a hydration mismatch stay hydratable (markers kept)", () => {
    container.innerHTML = "<div></div>";
    const el = hydrate(() => div(span("fresh", 1)), container) as HTMLElement;
    expect(el.textContent).toBe("fresh1");
    // A second pass over the repaired DOM claims everything.
    const spanEl = el.firstElementChild;
    hydrate(() => div(span("fresh", 1)), container);
    expect(el.firstElementChild).toBe(spanEl);
    expect(el.textContent).toBe("fresh1");
  });
});
