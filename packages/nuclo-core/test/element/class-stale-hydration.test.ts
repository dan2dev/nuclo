/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { render, hydrate, forceUpdate } from "../../src/render";
import { update } from "../../src/update/update";
import { renderToString } from "../../src/ssr/render-to-string";
import { mergeStaticClassName } from "../../src/element/class-name";
import "../../src";

/**
 * A claimed element's class is the previous build's output. It is not removed
 * and written back: it counts as empty until the new build writes it, the
 * write is skipped when the DOM already holds that value, and the attribute
 * is removed only when the new build never sets a class.
 */
describe("claimed elements — class is settled, not rewritten", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  /** Runs `pass` and returns the attribute names it mutated under the container. */
  function mutatedAttributes(pass: () => void): (string | null)[] {
    const observer = new MutationObserver(() => {});
    observer.observe(container, { attributes: true, subtree: true });
    pass();
    const names = observer.takeRecords().map((record) => record.attributeName);
    observer.disconnect();
    return names;
  }

  it("hydrate() does not touch a class the build sets to the same value", () => {
    const App = () => div({ className: "page" }, span({ className: "a b" }, "x"), p({ className: "c" }, "y"));
    const html = renderToString(App);
    expect(html).toContain('<span class="a b">');
    container.innerHTML = html;
    expect(mutatedAttributes(() => hydrate(App, container))).toEqual([]);
    expect(container.innerHTML).toBe(html);
  });

  it("forceUpdate() does not touch an unchanged class either", () => {
    const App = () => div({ className: "page" }, span({ className: "a" }, "x"));
    render(App, container);
    expect(mutatedAttributes(() => forceUpdate())).toEqual([]);
    expect(mutatedAttributes(() => forceUpdate(App, container))).toEqual([]);
    expect(container.innerHTML).toBe('<div class="page"><span class="a">x</span></div>');
  });

  it("removes a class the new tree no longer sets", () => {
    container.innerHTML = '<div class="old"><span class="gone">x</span></div>';
    const el = hydrate(() => div(span("x")), container) as HTMLElement;
    expect(el.hasAttribute("class")).toBe(false);
    expect(el.firstElementChild!.hasAttribute("class")).toBe(false);
  });

  it("replaces a class the new tree changed, without merging the old one in", () => {
    container.innerHTML = '<div class="old extra">x</div>';
    const el = hydrate(() => div({ className: "new" }, "x"), container) as HTMLElement;
    expect(el.className).toBe("new");
  });

  it("merges several className modifiers from an empty start", () => {
    container.innerHTML = '<div class="a b stale">x</div>';
    const el = hydrate(() => div({ className: "a" }, { className: "b" }, "x"), container) as HTMLElement;
    expect(el.className).toBe("a b");
  });

  it("static + reactive className: untouched while equal, reactive afterwards", () => {
    let on = true;
    const App = () => div({ className: "base" }, { className: () => (on ? "on" : "") }, "x");
    container.innerHTML = '<div class="base on">x</div>';
    let el!: HTMLElement;
    // The static class lands first ("base"), the merge then restores "base on".
    mutatedAttributes(() => { el = hydrate(App, container) as HTMLElement; });
    expect(el.className).toBe("base on");

    on = false;
    update();
    expect(el.className).toBe("base");
    on = true;
    update();
    expect(el.className).toBe("base on");
  });

  it("reactive-only className equal to the server's is not rewritten", () => {
    let cls = "a";
    const App = () => div({ className: () => cls }, "x");
    container.innerHTML = '<div class="a">x</div>';
    let el!: HTMLElement;
    expect(mutatedAttributes(() => { el = hydrate(App, container) as HTMLElement; })).toEqual([]);
    cls = "b";
    update();
    expect(el.className).toBe("b");
  });

  it("a reactive className resolving to '' drops the server class", () => {
    container.innerHTML = '<div class="server">x</div>';
    const el = hydrate(() => div({ className: () => "" }, "x"), container) as HTMLElement;
    expect(el.hasAttribute("class")).toBe(false);
  });

  it("forceUpdate() drops a class the component stopped setting, and restores it", () => {
    let withClass = true;
    const App = () => div(withClass ? { className: "a" } : null, "x");
    const el = render(App, container) as HTMLElement;
    withClass = false;
    forceUpdate();
    expect(el.hasAttribute("class")).toBe(false);
    withClass = true;
    forceUpdate();
    expect(el.className).toBe("a");
  });

  it("a `class` attribute key counts as writing the class", () => {
    container.innerHTML = '<div class="a">x</div>';
    const attrs = { class: "a" } as unknown as ExpandedElementAttributes<"div">;
    const el = hydrate(() => div(attrs, "x"), container) as HTMLElement;
    expect(el.getAttribute("class")).toBe("a");
    forceUpdate(() => div({ class: "b" } as unknown as ExpandedElementAttributes<"div">, "x"), container);
    expect(el.getAttribute("class")).toBe("b");
  });

  it("SVG: class kept when unchanged, replaced when changed, removed when dropped", () => {
    container.innerHTML = '<svg class="icon"><path class="p" d="M0 0"></path></svg>';
    const svg = container.firstElementChild!;
    expect(mutatedAttributes(() => hydrate(() => svgSvg({ className: "icon" }, pathSvg({ className: "p", d: "M0 0" })), container)))
      .not.toContain("class");
    expect(svg.getAttribute("class")).toBe("icon");

    forceUpdate(() => svgSvg({ className: "big" }, pathSvg({ d: "M0 0" })), container);
    expect(container.firstElementChild).toBe(svg);
    expect(svg.getAttribute("class")).toBe("big");
    expect(svg.firstElementChild!.hasAttribute("class")).toBe(false);
  });

  it("a custom modifier finds the class a fresh build would, and its own write survives", () => {
    container.innerHTML = '<div class="mine">x</div>';
    let seen: string | null = "unset";
    const addMine = (el: ExpandedElement<"div">) => {
      seen = (el as unknown as Element).getAttribute("class");
      (el as unknown as Element).classList.add("mine");
    };
    const App = () => div(addMine, "x");
    const el = hydrate(App, container) as HTMLElement;
    expect(seen).toBeNull();
    expect(el.className).toBe("mine");
    forceUpdate(App, container);
    expect(el.className).toBe("mine");
  });

  it("a custom modifier after a className modifier adds to the new class", () => {
    container.innerHTML = '<div class="a extra">x</div>';
    const addExtra = (el: ExpandedElement<"div">) => { (el as unknown as Element).classList.add("extra"); };
    const el = hydrate(() => div({ className: "a" }, addExtra, "x"), container) as HTMLElement;
    expect(el.className).toBe("a extra");
  });

  it("a build that throws leaves the element unmarked", () => {
    container.innerHTML = '<div class="a"><span>x</span></div>';
    const el = container.firstElementChild as HTMLElement;
    const boom = (_el: ExpandedElement<"span">) => { throw new Error("boom"); };
    // Thrown from the child's build: nothing settles the parent on the way out.
    expect(() => hydrate(() => div(span(boom, "x")), container)).toThrow("boom");
    // Still marked, the class would read as empty and "b" would replace "a".
    mergeStaticClassName(el, "b");
    expect(el.className).toBe("a b");
  });

  it("a build that throws after writing the class keeps what it wrote", () => {
    container.innerHTML = '<div class="old"><span>x</span></div>';
    const el = container.firstElementChild as HTMLElement;
    const boom = (_el: ExpandedElement<"div">) => { throw new Error("boom"); };
    expect(() => hydrate(() => div({ className: "new" }, boom), container)).toThrow("boom");
    expect(el.className).toBe("new");
    // The next pass over the same element settles normally.
    hydrate(() => div(span("x")), container);
    expect(el.hasAttribute("class")).toBe(false);
  });
});
