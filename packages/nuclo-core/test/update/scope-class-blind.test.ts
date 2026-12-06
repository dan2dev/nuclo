/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { render, hydrate, forceUpdate } from "../../src/render";
import { renderToString } from "../../src/ssr/render-to-string";
import "../../src";

/**
 * scope() never reads or writes its host's class, so a claim does not settle
 * the reused host's class before it runs (CLASS_BLIND): an unchanged class is
 * left alone. when() is not class-blind: its content may write the class.
 */
describe("claims of an element with scope() before its className", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  function classMutations(fn: () => void) {
    const observer = new MutationObserver(() => {});
    observer.observe(container, { attributes: true, attributeFilter: ["class"], subtree: true });
    fn();
    const count = observer.takeRecords().length;
    observer.disconnect();
    return count;
  }

  const App = () => div(scope("s"), { className: "card" }, span("x"));

  it("forceUpdate() leaves the class alone", () => {
    render(App, container);
    expect(classMutations(() => forceUpdate())).toBe(0);
    expect(container.querySelector("div")!.className).toBe("card");
  });

  it("hydrate() leaves the class alone", () => {
    container.innerHTML = renderToString(App);
    expect(classMutations(() => hydrate(App, container))).toBe(0);
    expect(container.querySelector("div")!.className).toBe("card");
  });

  it("a when() whose content writes the class still converges with a fresh build", () => {
    let open = false;
    const Toggle = () => div(when(() => open, (el: HTMLElement) => { el.classList.add("open"); }), { className: "card" });
    render(Toggle, container);
    open = true;
    forceUpdate();
    const fresh = document.createElement("div");
    document.body.appendChild(fresh);
    render(Toggle, fresh);
    expect(container.querySelector("div")!.className).toBe(fresh.querySelector("div")!.className);
  });
});
