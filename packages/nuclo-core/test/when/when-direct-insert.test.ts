/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render } from "../../src/render";
import { update } from "../../src/update/update";
import { when } from "../../src/when";
import "../../src";

/**
 * when() content that only builds nodes is inserted ahead of the end marker
 * directly. SVG factories and nested when() blocks never take the scoped
 * path (withScopedInsertion()), whose own `appendChild` on the host drops the
 * host out of the engine's fast property mode for good; a custom modifier
 * still does, so its appends land inside the block.
 */
describe("when() content inserted without scoped insertion", () => {
  let container: HTMLDivElement;
  let deleteProperty: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
    deleteProperty = vi.spyOn(Reflect, "deleteProperty");
  });

  afterEach(() => deleteProperty.mockRestore());

  /** Hosts the scoped path ran on: it ends by deleting the own `appendChild`. */
  const scopedHosts = () => deleteProperty.mock.calls.filter((call) => call[1] === "appendChild").map((call) => call[0]);

  const kinds = (el: Node) =>
    Array.from(el.childNodes).map((n) => (n.nodeType === 8 ? n.textContent!.split("-")[0] : n.nodeName.toLowerCase()));

  it("SVG factories in a branch", () => {
    let on = true;
    const el = render(
      div(span("before"), when(() => on, svgSvg(circleSvg({ r: "1" })), b("x")), span("after")),
      container,
    ) as HTMLElement;
    expect(kinds(el)).toEqual(["span", "when", "svg", "b", "when", "span"]);

    on = false;
    update();
    expect(kinds(el)).toEqual(["span", "when", "when", "span"]);
    on = true;
    update();
    expect(kinds(el)).toEqual(["span", "when", "svg", "b", "when", "span"]);
    expect(el.querySelector("circle")!.namespaceURI).toBe("http://www.w3.org/2000/svg");

    expect(scopedHosts()).toEqual([]);
    expect(Object.prototype.hasOwnProperty.call(el, "appendChild")).toBe(false);
  });

  it("nested when() blocks, built at render and on a switch", () => {
    let outer = true;
    let inner = false;
    const el = render(
      div("[", when(() => outer, "o", when(() => inner, b("i")).else(i("e")), "!").else("none"), "]"),
      container,
    ) as HTMLElement;
    expect(el.textContent).toBe("[oe!]");
    expect(kinds(el)).toEqual(["#text", "when", "#text", "when", "i", "when", "#text", "when", "#text"]);

    inner = true;
    update();
    expect(el.textContent).toBe("[oi!]");
    outer = false;
    update();
    expect(el.textContent).toBe("[none]");
    outer = true;
    update();
    expect(el.textContent).toBe("[oi!]");
    expect(kinds(el)).toEqual(["#text", "when", "#text", "when", "b", "when", "#text", "when", "#text"]);

    expect(scopedHosts()).toEqual([]);
  });

  it("a custom modifier still appends inside the block", () => {
    let on = true;
    const el = render(
      div(
        when(() => on, (host: HTMLElement) => {
          host.appendChild(document.createElement("hr"));
        }),
        span("after"),
      ),
      container,
    ) as HTMLElement;
    expect(kinds(el)).toEqual(["when", "hr", "when", "span"]);
    expect(scopedHosts()).toEqual([el]);

    on = false;
    update();
    on = true;
    update();
    expect(kinds(el)).toEqual(["when", "hr", "when", "span"]);
    expect(Object.prototype.hasOwnProperty.call(el, "appendChild")).toBe(false);
  });
});
