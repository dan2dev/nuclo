/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
/**
 * when() blocks inside list() row templates.
 *
 * A row with a when() used to send the whole list down the normal build
 * path. The row is now a skeleton clone; its when() block is rendered into
 * the clone, in place, by the normal build — with the content the row's
 * render function gave it, rebuilt out of real factories (rows past the first
 * are rendered with recycled metadata-only stubs).
 *
 * Rows are compared with the same rows built one by one outside any list.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createListRuntime } from "../../src/list/runtime";
import { update } from "../../src/update/update";
import "../../src";

type Mods = (...mods: unknown[]) => unknown;
declare const div: Mods, span: Mods, b: Mods, em: Mods, ul: Mods, li: Mods, button: Mods, select: Mods, option: Mods;
declare const svgSvg: Mods, circleSvg: Mods, aSvg: Mods, a: Mods;

interface Item {
  id: number;
  label: string;
  on: boolean;
}
type Build = (parent: Element, index: number) => Element;
type Render = (item: Item) => unknown;

let container: HTMLElement;
let items: Item[];

const makeItems = (n: number): Item[] => Array.from({ length: n }, (_, id) => ({ id, label: `L${id}`, on: id % 2 === 0 }));
const mount = (render: Render) => createListRuntime(() => items, render as never, container as never, 0);
const rows = () => Array.from(container.children) as HTMLElement[];
const listed = () => rows().map((el) => el.outerHTML);
/** The same rows built one by one outside a list, each with its row index: the normal path. */
const reference = (render: Render) =>
  items.map((item, index) => (render(item) as Build)(document.createElement("div"), index).outerHTML);
/** A start marker records the branch it was first rendered with; a toggled block keeps the old text. */
const unbranched = (html: string[]) => html.map((h) => h.replace(/(when-start-\d+)-b[-\dn]+/g, "$1"));

beforeEach(() => {
  document.body.innerHTML = "";
  container = document.createElement("div");
  document.body.appendChild(container);
  items = makeItems(5);
});

/**
 * Renders, compares with the normal build, flips every row, compares again —
 * twice. (Labels stay put: text a row was built with is not reactive.)
 */
function expectLikeNormalBuild(render: Render, templated = true) {
  const runtime = mount(render);
  if (templated) expect(runtime.template).toBeTruthy();
  else expect(runtime.template).toBeNull();
  expect(listed()).toEqual(reference(render));
  for (let turn = 0; turn < 2; turn++) {
    for (const item of items) item.on = !item.on;
    update();
    expect(unbranched(listed())).toEqual(unbranched(reference(render)));
  }
  return runtime;
}

describe("SLOT_WHEN — when() blocks on template rows", () => {
  const POSITIONS: [string, Render][] = [
    ["the only child", (item) => li(when(() => item.on, b(item.label)))],
    ["first, before text and a child", (item) => li(when(() => item.on, b(item.label)), "text", span("s"))],
    ["between text and a child", (item) => li("pre", when(() => item.on, b(item.label)), span(() => item.label), "post")],
    ["last, after a reactive text", (item) => li(() => item.label, when(() => item.on, b(item.label)))],
    ["with an else branch", (item) => li("pre", when(() => item.on, b(item.label)).else(em("off"), "!"), "post")],
    ["chained conditions", (item) => li(when(() => item.on, b("a")).when(() => item.id > 2, em("big")).else("small"), "post")],
    ["two blocks side by side", (item) => li("a", when(() => item.on, b("x")), when(() => !item.on, em("y")), "z")],
    ["text content", (item) => li("pre", when(() => item.on, "yes", item.id).else("no"), span("s"))],
    ["on a nested child", (item) => li({ id: `r${item.id}` }, span("in", when(() => item.on, b(item.label)), "out"), "tail")],
    ["a block nested in a block", (item) => li("a", when(() => item.id < 4, b("lt4"), when(() => item.on, em(item.label)), "x"), "z")],
    ["a block inside the content's own element", (item) => li(when(() => item.id < 4, span("s", when(() => item.on, em(item.label)))), "z")],
    ["next to reactive attributes and class", (item) =>
      li({ className: "row" }, { className: () => (item.on ? "on" : ""), title: () => item.label }, when(() => item.on, b(item.label)), "t")],
  ];
  for (const [name, render] of POSITIONS) {
    it(`${name}: rows are clones and match the normal build`, () => {
      expectLikeNormalBuild(render);
    });
  }

  it("renders a block that turns on later with that row's own content", () => {
    for (const item of items) item.on = false;
    const hits: number[] = [];
    const render: Render = (item) =>
      li(when(() => item.on, button({ id: `b${item.id}`, onClick: () => hits.push(item.id) }, () => item.label, span(item.id))), "t");
    expect(mount(render).template).toBeTruthy();
    expect(container.querySelectorAll("button").length).toBe(0);

    // Long after the rows were read: more rows have gone through the stub pool.
    items = items.concat(makeItems(8).slice(5).map((item) => ({ ...item, on: false })));
    update();
    items[3]!.on = true;
    items[6]!.on = true;
    update();
    expect(Array.from(container.querySelectorAll("button"), (el) => el.outerHTML)).toEqual([
      '<button id="b3">L3<span>3</span></button>',
      '<button id="b6">L6<span>6</span></button>',
    ]);
    for (const el of container.querySelectorAll("button")) el.click();
    expect(hits).toEqual([3, 6]);

    items[3]!.label = "changed";
    update();
    expect(container.querySelector("#b3")!.textContent).toBe("changed3");
  });

  it("builds SVG content in the SVG namespace", () => {
    const render: Render = (item) => li(when(() => item.on, svgSvg(circleSvg({ r: "1" }), aSvg("link"))), a("html"));
    expectLikeNormalBuild(render);
    for (const item of items) item.on = true;
    update();
    const svgs = Array.from(container.querySelectorAll("svg"));
    expect(svgs.length).toBe(5);
    for (const el of svgs) {
      expect(el.namespaceURI).toBe("http://www.w3.org/2000/svg");
      expect(el.querySelector("a")!.namespaceURI).toBe("http://www.w3.org/2000/svg");
    }
    for (const el of rows()) expect(el.lastElementChild!.namespaceURI).toBe("http://www.w3.org/1999/xhtml");
  });

  it("uses a factory made once in the row for both a child and a block's content", () => {
    const render: Render = (item) => {
      const badge = b(item.label);
      return li(badge, when(() => item.on, badge), "t");
    };
    expectLikeNormalBuild(render);
  });

  it("mounts and destroys elements in a block's content, once each", () => {
    const mounted: number[] = [];
    const destroyed: number[] = [];
    const render: Render = (item) =>
      li(when(() => item.on, b({ onMount: () => { mounted.push(item.id); }, onDestroy: () => { destroyed.push(item.id); } }, item.label)), "t");
    expect(mount(render).template).toBeTruthy();
    update();
    expect(mounted).toEqual([0, 2, 4]);

    // One row out, the rest cleared in bulk.
    items = items.filter((item) => item.id !== 2);
    update();
    expect(destroyed).toEqual([2]);
    items = [];
    update();
    expect(destroyed.sort()).toEqual([0, 2, 4]);
    expect(mounted).toEqual([0, 2, 4]);
  });

  it("removes listeners in a block's content when the row leaves", () => {
    const hits: number[] = [];
    const render: Render = (item) => li(when(() => true, button({ onClick: () => hits.push(item.id) }, "go")), "t");
    expect(mount(render).template).toBeTruthy();
    const buttons = Array.from(container.querySelectorAll("button"));
    items = [];
    update();
    for (const el of buttons) el.click();
    expect(hits).toEqual([]);
  });

  it("keeps the content of an abandoned clone from mounting", () => {
    const mounted: number[] = [];
    // Row 2 has a child where the others have text: its clone is given up
    // after the block before it was rendered.
    const render: Render = (item) =>
      li(when(() => true, b({ onMount: () => { mounted.push(item.id); } }, "x")), item.id === 2 ? span("child") : "text");
    const runtime = mount(render);
    expect(runtime.template).toBeNull();
    update();
    expect(mounted).toEqual([0, 1, 2, 3, 4]);
    expect(listed()).toEqual(reference(render));
  });

  it("steps over a block nested in a block: what follows it is still that row's", () => {
    const destroyed: number[] = [];
    const render: Render = (item) =>
      li(
        when(() => true, when(() => item.on, em("in")), b({ onDestroy: () => { destroyed.push(item.id); } }, "after")),
        () => item.label,
      );
    expect(mount(render).template).toBeTruthy();
    // The first row is the one the template adopts instead of cloning.
    for (const item of items) item.label += "!";
    update();
    expect(rows().map((el) => el.lastChild!.nodeValue)).toEqual(["L0!", "L1!", "L2!", "L3!", "L4!"]);
    expect(rows().map((el) => el.querySelector("b")!.textContent)).toEqual(["after", "after", "after", "after", "after"]);

    items = [];
    update();
    expect(destroyed.sort()).toEqual([0, 1, 2, 3, 4]);
  });

  it("fails like the normal build when a block's condition throws", () => {
    const render: Render = (item) =>
      li(when(() => { if (item.id === 3) throw new Error("boom"); return item.on; }, b("x")), "t");
    expect(() => mount(render)).toThrow("boom");
  });
});

describe("SLOT_WHEN — content the template cannot vouch for keeps the normal build", () => {
  const OPAQUE: [string, Render][] = [
    ["a list() in the content", (item) => li(when(() => item.on, list(() => [1, 2], (n: number) => b(n))), "t")],
    ["a list() inside a content element", (item) => li(when(() => item.on, ul(list(() => [1, 2], (n: number) => li(n)))), "t")],
    ["a custom modifier", (item) => li(when(() => item.on, (parent: Element) => { parent.setAttribute("data-x", "1"); return null; }), "t")],
    ["an attribute object for the row", (item) => li(when(() => item.on, { title: "on" }), "t")],
    ["a resolver directly in the content", (item) => li(when(() => item.on, () => item.label), "t")],
    ["an on() for the row", (item) => li(when(() => item.on, on("click", () => {})), "t")],
    ["a block in a <select>", (item) => select({ value: "b" }, option({ value: "a" }, "a"), when(() => item.on, option({ value: "b" }, "b")))],
  ];
  for (const [name, render] of OPAQUE) {
    it(name, () => {
      const runtime = mount(render);
      expect(runtime.template).toBeNull();
      expect(listed()).toEqual(reference(render));
      for (const item of items) item.on = true;
      update();
      expect(unbranched(listed())).toEqual(unbranched(reference(render)));
    });
  }

  it("is decided on the first row when the content at the top of the block shows it", () => {
    items = makeItems(1);
    for (const [name, render] of OPAQUE) {
      if (name === "a list() inside a content element") continue;
      container.textContent = "";
      expect(mount(render).template, name).toBeNull();
    }
    // Inside a content element the first row's factories are real ones,
    // taken as they are: that one shows on the second row.
    container.textContent = "";
    expect(mount(OPAQUE[1]![1]).template).toBeTruthy();
  });

  it("is decided again on every row: a later row's content may act on the row", () => {
    const render: Render = (item) =>
      li({ className: () => (item.on ? "on" : "") }, when(() => true, item.id === 0 ? b("x") : () => ({ className: "extra" })), "t");
    const runtime = mount(render);
    expect(runtime.template).toBeNull();
    expect(listed()).toEqual(reference(render));
  });

  it("a factory captured by a custom modifier in a later row", () => {
    // The first row's content is real, so only the second row shows it.
    const render: Render = (item) => {
      const badge = b(item.label);
      return li(when(() => item.on, span((parent: Element, index: number) => (badge as Build)(parent, index))), "t");
    };
    const runtime = mount(render);
    expect(runtime.template).toBeNull();
    for (const item of items) item.on = true;
    update();
    expect(unbranched(listed())).toEqual(unbranched(reference(render)));
  });
});

describe("render functions that do more than pass their factories on", () => {
  it("builds rows normally once the render function calls a factory", () => {
    // Rows past the first are rendered with metadata-only factories, which
    // have no element to give.
    const renders: Render[] = [
      (item) => li(when(() => item.on, (b(item.label) as Build)(document.createElement("i"), 0)), "t"),
      (item) => li(when(() => item.on, span((b(item.label) as Build)(document.createElement("i"), 0))), "t"),
      (item) => li(item.id > 0 ? (b(item.label) as Build)(document.createElement("i"), 0) : null, "t"),
    ];
    for (const render of renders) {
      container.textContent = "";
      const runtime = mount(render);
      expect(runtime.template).toBeNull();
      expect(listed()).toEqual(reference(render));
      for (const item of items) item.on = !item.on;
      update();
      expect(unbranched(listed())).toEqual(unbranched(reference(render)));
    }
  });

  it("builds rows normally when the render function works on the element it built", () => {
    const render: Render = (item) => {
      const inner = (b(item.label) as Build)(document.createElement("i"), 0);
      inner.setAttribute("data-id", `${item.id}`);
      return li(when(() => true, inner));
    };
    const runtime = mount(render);
    expect(runtime.template).toBeNull();
    expect(rows().map((row) => row.querySelector("b")?.getAttribute("data-id"))).toEqual(["0", "1", "2", "3", "4"]);
  });

  it("still throws what the render function itself throws", () => {
    const render: Render = (item) => {
      if (item.id === 2) throw new Error("boom");
      return li(when(() => item.on, b(item.label)), "t");
    };
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => mount(render)).toThrow("boom");
    errors.mockRestore();
  });

  it("reports a factory kept from one row's render and used in another, without overflowing", () => {
    // A cache filled from inside the render function holds a recycled stub:
    // nothing can build from it. It must not take the list down with it.
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const cache = new Map<string, unknown>();
    const icon = (kind: string) => cache.get(kind) ?? (cache.set(kind, b(kind)), cache.get(kind));
    const render: Render = (item) => li(when(() => true, icon(item.id === 0 ? "x" : "y")), "t");
    expect(() => mount(render)).not.toThrow();
    expect(rows()).toHaveLength(5);
    expect(rows()[0]!.querySelector("b")?.textContent).toBe("x");
    expect(rows()[1]!.querySelector("b")?.textContent).toBe("y");
    expect(errors.mock.calls.some((call) => String(call[0]).includes("kept and used after its row was built"))).toBe(true);
    errors.mockRestore();
  });
});
