/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, hydrate, forceUpdate } from "../../src/render";
import { renderToString } from "../../src/ssr/render-to-string";
import { CLASS_BLIND } from "../../src/element/factory-meta";
import "../../src";

/**
 * Class state of claimed elements (hydrate()/forceUpdate()): a modifier
 * marked class-blind does not settle the stale class, attribute-less elements
 * skip the stale bookkeeping, and claims leave no marker on the element.
 */
describe("claimed elements - class bookkeeping", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function classMutations(fn: () => void) {
    const observer = new MutationObserver(() => {});
    observer.observe(container, { attributes: true, attributeFilter: ["class"], subtree: true });
    fn();
    const count = observer.takeRecords().length;
    observer.disconnect();
    return count;
  }

  it("a class-blind modifier before className leaves an unchanged class untouched", () => {
    let seen = 0;
    const blind = Object.assign((_parent: Element) => { seen++; }, { [CLASS_BLIND]: 1 as const });
    const App = () => div(blind, { className: "card" }, span("x"));

    render(App, container);
    expect(classMutations(() => forceUpdate())).toBe(0);
    expect((container.firstChild as HTMLElement).className).toBe("card");

    container.innerHTML = renderToString(App);
    expect(classMutations(() => hydrate(App, container))).toBe(0);
    expect((container.firstChild as HTMLElement).className).toBe("card");
    expect(seen).toBe(4);
  });

  it("when() content that writes the host's class converges like a fresh build", () => {
    let open = false;
    const App = () =>
      div(
        when(() => open, (el: HTMLElement) => { el.classList.add("open"); }),
        { className: "card" },
      );
    render(App, container);
    open = true;
    forceUpdate();

    const fresh = document.createElement("div");
    render(App, fresh);
    expect((container.firstChild as HTMLElement).className).toBe((fresh.firstChild as HTMLElement).className);
    expect((container.firstChild as HTMLElement).className).toBe("open card");
  });

  it("attribute-less claimed elements need no removeAttribute()", () => {
    let text = "a";
    const App = () => div(span(text), b("c"));
    render(App, container);
    const removeAttribute = vi.spyOn(Element.prototype, "removeAttribute");

    text = "z";
    forceUpdate();

    expect(removeAttribute).not.toHaveBeenCalled();
    expect(container.textContent).toBe("zc");
  });

  it("claims leave no per-element marker behind", () => {
    // Elements below the root: the root itself carries its component slot.
    let theme = "light";
    const App = () => div(section({ className: `card ${theme}` }, p({ className: "x" }, "t")));
    render(App, container);
    theme = "dark";
    forceUpdate();

    const card = container.querySelector("section")!;
    expect(card.className).toBe("card dark");
    expect(Object.getOwnPropertySymbols(card)).toEqual([]);
    expect(Object.getOwnPropertySymbols(card.firstChild!)).toEqual([]);

    container.innerHTML = renderToString(App);
    hydrate(App, container);
    expect(Object.getOwnPropertySymbols(container.querySelector("section")!)).toEqual([]);
  });
});
