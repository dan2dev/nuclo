/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { hydrate } from "../../src/render";
import { claimElement, startHydration, endHydration } from "../../src/hydration";
import { renderToString } from "../../src/ssr/render-to-string";
import "../../src";

/**
 * claimElement() matches on localName (lowercase for HTML, case-preserved for
 * SVG) instead of lowercasing tagName per claim, and the text-marker check
 * scans the comment without allocating. Both must accept exactly what the
 * previous checks did.
 */
describe("hydration claims — localName match", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("claims HTML elements, whatever case the markup used", () => {
    container.innerHTML = "<DIV><SPAN>a</SPAN><Section><h2>t</h2></Section></DIV>";
    const before = Array.from(container.querySelectorAll("*"));
    const el = hydrate(() => div(span("a"), section(h2("t"))), container) as HTMLElement;
    expect(el).toBe(before[0]);
    expect(Array.from(container.querySelectorAll("*"))).toEqual(before);
  });

  it("does not claim a different tag: the element is rebuilt in place", () => {
    container.innerHTML = "<div><span>a</span><p>b</p></div>";
    const oldSpan = container.querySelector("span");
    const el = hydrate(() => div(b("a"), p("b")), container) as HTMLElement;
    expect(el.innerHTML.replace(/<!--.*?-->/g, "")).toBe("<b>a</b><p>b</p>");
    expect(oldSpan!.isConnected).toBe(false);
  });

  it("claims camelCase SVG elements and never an HTML element of the lowercased name", () => {
    const App = () => svgSvg(defsSvg(linearGradientSvg({ id: "g" }), clipPathSvg({ id: "c" })));
    container.innerHTML = renderToString(App);
    const gradient = container.querySelector("linearGradient");
    expect(gradient!.localName).toBe("linearGradient");
    hydrate(App, container);
    expect(container.querySelector("linearGradient")).toBe(gradient);

    // The HTML parser lowercases unknown elements outside <svg>.
    container.innerHTML = "<div><lineargradient></lineargradient></div>";
    const impostor = container.firstElementChild!.firstElementChild!;
    expect(impostor.localName).toBe("lineargradient");
    hydrate(() => div(linearGradientSvg({ id: "g" })), container);
    expect(impostor.isConnected).toBe(false);
    expect(container.firstElementChild!.firstElementChild!.localName).toBe("linearGradient");
  });

  describe("a DOM without localName", () => {
    afterEach(() => endHydration());

    function parentOf(tagName: string) {
      const child = { nodeType: 1, tagName, nextSibling: null, textContent: "" };
      return { parent: { firstChild: child } as unknown as Node, child };
    }

    it("falls back to tagName: exact match first, then case-insensitive", () => {
      startHydration();
      const html = parentOf("DIV");
      expect(claimElement(html.parent, "div")).toBe(html.child);
      const svg = parentOf("linearGradient");
      expect(claimElement(svg.parent, "linearGradient")).toBe(svg.child);
      const other = parentOf("SPAN");
      expect(claimElement(other.parent, "div")).toBeNull();
    });
  });
});

describe("hydration claims — text markers", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  function hydratedText(markup: string): { claimed: boolean; html: string } {
    container.innerHTML = markup;
    const text = Array.from(container.firstElementChild!.childNodes).find((n) => n.nodeType === 3);
    const el = hydrate(() => div("new"), container) as HTMLElement;
    return { claimed: !!text && text.parentNode === el, html: el.innerHTML };
  }

  it.each([
    ["<div><!-- text-0 -->old</div>"],
    ["<div><!--text-0-->old</div>"],
    ["<div><!--   \t\n text-7 -->old</div>"],
    ["<div>  \n  <!-- text-0 -->old</div>"],
  ])("recognises %j and claims its text node", (markup) => {
    const { claimed, html } = hydratedText(markup);
    expect(claimed).toBe(true);
    expect(html.endsWith("new")).toBe(true);
  });

  it.each([
    ["<div><!---->old</div>"],
    ["<div><!--   -->old</div>"],
    ["<div><!-- context-0 -->old</div>"],
    ["<div><!-- x text-0 -->old</div>"],
    ["<div><!--when-end-->old</div>"],
  ])("does not take %j for a text marker", (markup) => {
    const { claimed, html } = hydratedText(markup);
    expect(claimed).toBe(false);
    expect(html.replace(/<!--.*?-->/g, "")).toBe("new");
  });

  it("reactive text claims through the same marker check", () => {
    let n = 1;
    container.innerHTML = "<div><!--text-0-->n1</div>";
    const text = container.firstElementChild!.lastChild;
    const el = hydrate(() => div(() => `n${n}`), container) as HTMLElement;
    expect(el.lastChild).toBe(text);
    n = 2;
    update();
    expect(text!.textContent).toBe("n2");
  });
});
