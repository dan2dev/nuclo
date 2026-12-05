/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { all, membersOf, ELEMENT_KIND, TEXT_KIND } from "../../src/update/scope";
import { reactiveElementsByNode, reactiveTextNodesByNode } from "../../src/update/registry";
import { render, forceUpdate } from "../../src/render";
import "../../src";

/**
 * A forceUpdate() reclaim keeps each node's registration (and its WeakRef).
 * Unregistering and registering again would leave the old ref — still live,
 * so never swept — in every scope member set, one more per pass, until a
 * scoped update of that exact root happened to prune it.
 */
describe("forceUpdate() — registrations are reused, scope member sets stay bounded", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
    update();
  });

  it("member sets and global sets do not grow across forceUpdate() + bare update()", () => {
    let n = 0;
    const App = () => div(scope("fu-app"), ...Array.from({ length: 50 }, () => span({ title: () => `t${n}` }, () => `x${n}`)));
    const root = render(App, container) as unknown as Element;
    update();
    const globalElements = all[ELEMENT_KIND].size;
    const globalTexts = all[TEXT_KIND].size;
    expect(membersOf(root, ELEMENT_KIND).size).toBe(50);
    expect(membersOf(root, TEXT_KIND).size).toBe(50);

    for (let i = 0; i < 20; i++) {
      n++;
      forceUpdate();
      update();
      expect(membersOf(root, ELEMENT_KIND).size).toBe(50);
      expect(membersOf(root, TEXT_KIND).size).toBe(50);
    }
    expect(all[ELEMENT_KIND].size).toBe(globalElements);
    expect(all[TEXT_KIND].size).toBe(globalTexts);

    // The kept registrations are the live ones: both passes still reach them.
    n = 99;
    update("fu-app");
    expect(root.firstElementChild!.getAttribute("title")).toBe("t99");
    expect(root.lastElementChild!.textContent).toBe("x99");
    n = 100;
    update();
    expect(root.firstElementChild!.getAttribute("title")).toBe("t100");
  });

  it("forceUpdate() alone (no update() in between) indexes each element once", () => {
    const App = () => div(scope("fu-only"), ...Array.from({ length: 30 }, () => span({ title: () => "t" })));
    const root = render(App, container) as unknown as Element;
    const before = all[ELEMENT_KIND].size;
    for (let i = 0; i < 100; i++) forceUpdate();
    expect(all[ELEMENT_KIND].size).toBe(before);
    update();
    expect(membersOf(root, ELEMENT_KIND).size).toBe(30);
  });

  it("keeps the entry and its ref, with only the new build's resolvers", () => {
    let both = true;
    let n = 0;
    const App = () => div(both ? { title: () => `t${n}`, lang: () => `l${n}` } : { lang: () => `L${n}` });
    const el = render(App, container) as unknown as Element;
    const entry = reactiveElementsByNode.get(el)!;
    const ref = entry.ref;
    expect(entry.attributeResolvers.map((r) => r.key)).toEqual(["title", "lang"]);

    both = false;
    forceUpdate();
    expect(reactiveElementsByNode.get(el)).toBe(entry);
    expect(entry.ref).toBe(ref);
    expect(entry.attributeResolvers.map((r) => r.key)).toEqual(["lang"]);

    // The dropped resolver no longer runs; the kept key uses the new one.
    n = 1;
    update();
    expect(el.getAttribute("title")).toBe("t0");
    expect(el.getAttribute("lang")).toBe("L1");
  });

  it("an element whose new build has no reactive attribute stays registered but inert", () => {
    let reactive = true;
    let n = 0;
    const App = () => div(reactive ? { title: () => `t${n}` } : { title: "static" });
    const el = render(App, container) as unknown as Element;
    reactive = false;
    forceUpdate();
    expect(el.getAttribute("title")).toBe("static");
    n = 1;
    update();
    expect(el.getAttribute("title")).toBe("static");
    expect(reactiveElementsByNode.get(el)!.attributeResolvers).toEqual([]);

    reactive = true;
    forceUpdate();
    update();
    expect(el.getAttribute("title")).toBe("t1");
  });

  it("a reactive style dropped by forceUpdate() is not re-applied", () => {
    let reactive = true;
    let color = "red";
    const App = () => div(reactive ? { style: () => ({ color }) } : { style: { color: "blue" } });
    const el = render(App, container) as unknown as HTMLElement;
    expect(el.style.color).toBe("red");
    reactive = false;
    forceUpdate();
    color = "green";
    update();
    expect(el.style.color).toBe("blue");
  });

  it("a text node flipping static <-> reactive keeps one registration and the right text", () => {
    let reactive = true;
    let n = 0;
    const App = () => div(scope("fu-flip"), reactive ? () => `r${n}` : `s${n}`);
    const root = render(App, container) as unknown as Element;
    const text = root.firstChild as Text;
    update();
    const ref = reactiveTextNodesByNode.get(text)!.ref;
    const globalTexts = all[TEXT_KIND].size;

    for (let i = 0; i < 10; i++) {
      n++;
      reactive = !reactive;
      forceUpdate();
      expect(root.firstChild).toBe(text);
      expect(text.textContent).toBe(reactive ? `r${n}` : `s${n}`);
      const shown = text.textContent;
      // Static: update() must not bring a previous resolver's value back.
      n++;
      update();
      expect(text.textContent).toBe(reactive ? `r${n}` : shown);
      update("fu-flip");
      expect(text.textContent).toBe(reactive ? `r${n}` : shown);
      expect(reactiveTextNodesByNode.get(text)!.ref).toBe(ref);
      expect(membersOf(root, TEXT_KIND).size).toBe(1);
    }
    expect(all[TEXT_KIND].size).toBe(globalTexts);
  });

  it("a pinned static text is released when nuclo removes it", () => {
    let reactive = true;
    let show = true;
    const App = () => div(show ? span(reactive ? () => "r" : "s") : null);
    const root = render(App, container) as unknown as Element;
    const text = root.firstElementChild!.firstChild as Text;
    reactive = false;
    forceUpdate();
    expect(reactiveTextNodesByNode.has(text)).toBe(true);
    show = false;
    forceUpdate();
    expect(reactiveTextNodesByNode.has(text)).toBe(false);
  });
});
