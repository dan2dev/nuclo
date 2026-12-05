/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { render, hydrate, forceUpdate } from "../../src/render";
import { update } from "../../src/update/update";
import { renderToString } from "../../src/ssr/render-to-string";
import { when } from "../../src/when";
import "../../src";

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * when() on the client: the start marker carries no branch (only hydration
 * of server markup reads one), the chain methods are shared functions, and
 * tag factories are recognised before their arity is asked.
 */
describe("when() — client-built blocks", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  function comments(el: Node): string[] {
    return Array.from(el.childNodes).filter((n) => n.nodeType === 8).map((n) => n.textContent ?? "");
  }

  it("client markers carry no branch; SSR markers do", () => {
    const el = render(div(when(() => true, span("a")).else(span("b"))), container) as HTMLElement;
    expect(comments(el)).toEqual(["when-start-0", "when-end"]);

    expect(renderToString(div(when(() => true, span("a")).else(span("b"))))).toContain("<!--when-start-0-b0-->");
    expect(renderToString(div(when(() => false, span("a")).else(span("b"))))).toContain("<!--when-start-0-b-1-->");
    expect(renderToString(div(when(() => false, span("a"))))).toBe("<div><!--when-start-0-bn--><!--when-end--></div>");
  });

  it("a client-built block switches branches and updates its content", () => {
    let state = 0;
    let label = "x";
    const el = render(
      div(when(() => state === 0, span(() => `zero ${label}`)).when(() => state === 1, b("one")).else("other")),
      container,
    ) as HTMLElement;
    expect(el.textContent).toBe("zero x");
    label = "y";
    update();
    expect(el.textContent).toBe("zero y");
    state = 1;
    update();
    expect(el.innerHTML).toBe("<!--when-start-0--><b>one</b><!--when-end-->");
    state = 2;
    update();
    expect(el.textContent).toBe("other");
    state = 0;
    update();
    expect(el.textContent).toBe("zero y");
  });

  it("forceUpdate() over a client-built block reads the live branch, not the marker", () => {
    let on = true;
    const App = () => div(when(() => on, span("yes")).else(p("no")));
    const el = render(App, container) as HTMLElement;
    const yes = el.firstElementChild;
    forceUpdate();
    expect(el.firstElementChild).toBe(yes); // same branch: claimed

    on = false;
    forceUpdate();
    expect(el.innerHTML).toBe("<!--when-start-0--><p>no</p><!--when-end-->");
    on = true;
    update();
    expect(el.textContent).toBe("yes");
  });

  it("hydrate() over a live client-built block keeps it working", () => {
    let on = true;
    const App = () => div(when(() => on, span("yes")).else(p("no")));
    const el = render(App, container) as HTMLElement;
    const yes = el.firstElementChild;
    hydrate(App, container);
    expect(el.firstElementChild).toBe(yes);
    on = false;
    update();
    expect(el.textContent).toBe("no");
  });

  it("hydrates server markup: matching branch is claimed, a different one is replaced", () => {
    let on = true;
    const App = () => div(when(() => on, span("yes")).else(p("no")));
    container.innerHTML = renderToString(App);
    const serverSpan = container.firstElementChild!.firstElementChild;
    const el = hydrate(App, container) as HTMLElement;
    expect(el.firstElementChild).toBe(serverSpan);
    // The server's marker is left as the server wrote it.
    expect(comments(el)).toEqual(["when-start-0-b0", "when-end"]);
    on = false;
    update();
    expect(el.textContent).toBe("no");

    // Server rendered the `on` branch, the client wants the else branch.
    on = true;
    container.innerHTML = renderToString(App);
    on = false;
    const mismatched = hydrate(App, container) as HTMLElement;
    expect(mismatched.querySelector("span")).toBeNull();
    expect(mismatched.textContent).toBe("no");
    on = true;
    update();
    expect(mismatched.textContent).toBe("yes");
  });

  it("a block built fresh during hydration (no server markers) is a live client block", () => {
    let on = true;
    container.innerHTML = "<div></div>";
    const App = () => div(when(() => on, span("a")).else(p("b")));
    const el = hydrate(App, container) as HTMLElement;
    expect(el.textContent).toBe("a");
    // A later pass asks the live runtime which branch is rendered.
    on = false;
    hydrate(App, container);
    expect(el.textContent).toBe("b");
    on = true;
    update();
    expect(el.textContent).toBe("a");
  });
});

describe("when() — chaining through the shared chain functions", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("when().when().else() picks the first truthy branch and re-evaluates", () => {
    let n = 0;
    const el = render(
      div(when(() => n === 0, "zero").when(() => n === 1, "one").when(() => n === 2, "two").else("many")),
      container,
    ) as HTMLElement;
    const seen: string[] = [];
    for (n = 0; n < 4; n++) {
      update();
      seen.push(el.textContent!);
    }
    expect(seen).toEqual(["zero", "one", "two", "many"]);
  });

  it("every builder shares the same chain functions and stays immutable", () => {
    const base = when(() => false, "a");
    const left = base.when(() => true, "left");
    const right = base.else("right");
    expect(left.when).toBe(base.when);
    expect(right.else).toBe(base.else);
    expect(Object.keys(base).sort()).toEqual(["else", "when"]);

    const hostA = render(div(base), container) as HTMLElement;
    const hostB = render(div(left), container) as HTMLElement;
    const hostC = render(div(right), container) as HTMLElement;
    expect([hostA.textContent, hostB.textContent, hostC.textContent]).toEqual(["", "left", "right"]);
  });

  it("a later else() replaces the earlier one without touching the chain it came from", () => {
    const first = when(() => false, "a").else("first");
    const second = first.else("second");
    expect((render(div(first), container) as HTMLElement).textContent).toBe("first");
    expect((render(div(second), container) as HTMLElement).textContent).toBe("second");
  });

  it("nested chains render in source order", () => {
    let outer = true;
    let inner = false;
    const el = render(
      div("[", when(() => outer, "o", when(() => inner, "i").else("e"), "!").else("none"), "]"),
      container,
    ) as HTMLElement;
    expect(el.textContent).toBe("[oe!]");
    inner = true;
    update();
    expect(el.textContent).toBe("[oi!]");
    outer = false;
    update();
    expect(el.textContent).toBe("[none]");
  });
});

describe("when() — factories are told from resolvers without asking their arity first", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("mixed content: HTML factory, SVG factory, resolver, text, attributes", () => {
    let on = true;
    let n = 1;
    const el = render(
      div(when(() => on, span("s"), svgSvg(circleSvg({ r: "1" })), () => `n${n}`, "t", { title: "set" })),
      container,
    ) as HTMLElement;
    expect(el.textContent).toBe("sn1t");
    expect(el.getAttribute("title")).toBe("set");
    expect(el.querySelector("svg")!.namespaceURI).toBe(SVG_NS);
    expect(el.querySelector("circle")!.namespaceURI).toBe(SVG_NS);
    n = 2;
    update();
    expect(el.textContent).toBe("sn2t");
    on = false;
    update();
    expect(el.children.length).toBe(0);
    on = true;
    update();
    expect(el.textContent).toBe("sn2t");
  });

  it("when() inside an SVG element switches SVG factory content", () => {
    let shape = "circle";
    const App = () => svgSvg(
      { viewBox: "0 0 10 10" },
      when(() => shape === "circle", circleSvg({ r: "1" }))
        .when(() => shape === "rect", rectSvg({ width: "2" }), linearGradientSvg({ id: "g" }))
        .else(pathSvg({ d: "M0 0" })),
    );
    const svg = render(App, container) as unknown as SVGSVGElement;
    const names = () => Array.from(svg.children).map((c) => `${c.localName}:${c.namespaceURI === SVG_NS}`);
    expect(names()).toEqual(["circle:true"]);
    shape = "rect";
    update();
    expect(names()).toEqual(["rect:true", "linearGradient:true"]);
    shape = "path";
    update();
    expect(names()).toEqual(["path:true"]);
  });

  it("an SVG when() block hydrates from server markup and keeps switching", () => {
    let on = true;
    const App = () => svgSvg(when(() => on, circleSvg({ r: "1" }), clipPathSvg({ id: "c" })).else(rectSvg({ width: "2" })));
    container.innerHTML = renderToString(App);
    const circle = container.firstElementChild!.firstElementChild;
    const clip = container.firstElementChild!.lastElementChild;
    const svg = hydrate(App, container) as unknown as SVGSVGElement;
    expect(svg.firstElementChild).toBe(circle);
    expect(svg.lastElementChild).toBe(clip);
    expect(clip!.localName).toBe("clipPath");
    on = false;
    update();
    expect(Array.from(svg.children).map((c) => c.localName)).toEqual(["rect"]);
    expect(svg.firstElementChild!.namespaceURI).toBe(SVG_NS);
  });

  it("element children: factories build elements, zero-arity functions stay reactive text", () => {
    let n = 0;
    const el = render(div(span("a"), () => `r${n}`, svgSvg(pathSvg({ d: "M0 0" })), b()), container) as HTMLElement;
    expect(el.innerHTML).toBe('<span>a</span>r0<svg><path d="M0 0"></path></svg><b></b>');
    n = 1;
    update();
    expect(el.childNodes[1].textContent).toBe("r1");
  });
});
