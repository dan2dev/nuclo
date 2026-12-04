/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
/**
 * Reactive attributes and static style objects inside list() row templates.
 *
 * Both used to send the whole list down the normal build path. Rows are now
 * cloned: a reactive attribute is a leaf owned by the row's record (not the
 * global registry), and a style object is assigned to each clone. Every case
 * asserts the template is active and that rows match a normal build.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createListRuntime } from "../../src/list/runtime";
import { reactiveElementsByNode } from "../../src/update/registry";
import { update } from "../../src/update/update";
import { css, cx } from "../../src/style";
import "../../src/index";

declare const div: ExpandedElementBuilder<"div">;
declare const span: ExpandedElementBuilder<"span">;
declare const input: ExpandedElementBuilder<"input">;
declare const select: ExpandedElementBuilder<"select">;
declare const option: ExpandedElementBuilder<"option">;

interface Row {
  id: number;
  label: string | null;
  done: boolean;
}

const makeRows = (n: number): Row[] => Array.from({ length: n }, (_, id) => ({ id, label: `L${id}`, done: id % 2 === 0 }));

let container: HTMLElement;
const all = <T extends Element>(selector: string): T[] => Array.from(container.querySelectorAll<T>(selector));

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(() => {
  container.remove();
  vi.restoreAllMocks();
});

describe("ATTR_REACTIVE — reactive attributes on template rows", () => {
  it("clones rows, resolves the attribute per row and follows update()", () => {
    const rows = makeRows(4);
    const runtime = createListRuntime(() => rows, (row: Row) => span({ title: () => row.label }, String(row.id)), container as never, 0);
    expect(runtime.template).toBeTruthy();
    expect(all<HTMLElement>("span").map((el) => el.title)).toEqual(["L0", "L1", "L2", "L3"]);

    rows[0]!.label = "first";
    rows[3]!.label = "last";
    update();
    expect(all<HTMLElement>("span").map((el) => el.title)).toEqual(["first", "L1", "L2", "last"]);
  });

  it("keeps every row, the first included, out of the global registry", () => {
    const rows = makeRows(3);
    createListRuntime(() => rows, (row: Row) => span({ title: () => row.label, className: () => (row.done ? "done" : "") }), container as never, 0);
    for (const el of all("span")) expect(reactiveElementsByNode.has(el)).toBe(false);

    rows[0]!.label = "changed";
    rows[0]!.done = false;
    update();
    expect(all<HTMLElement>("span")[0]!.title).toBe("changed");
    expect(all<HTMLElement>("span")[0]!.className).toBe("");
  });

  it("does not hand the first row's value to a row whose resolver returns null", () => {
    const rows = makeRows(3);
    rows[1]!.label = null;
    const runtime = createListRuntime(() => rows, (row: Row) => span({ title: () => row.label }), container as never, 0);
    expect(runtime.template).toBeTruthy();
    expect(all("span").map((el) => el.getAttribute("title"))).toEqual(["L0", null, "L2"]);
  });

  it("does not hand the first row's property state to clones (checked)", () => {
    const rows = makeRows(4);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => input({ type: "checkbox", checked: () => row.done }),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    expect(all<HTMLInputElement>("input").map((el) => el.checked)).toEqual([true, false, true, false]);

    for (const row of rows) row.done = !row.done;
    update();
    expect(all<HTMLInputElement>("input").map((el) => el.checked)).toEqual([false, true, false, true]);
  });

  it("writes only when the resolved value changes, on the first row and on clones", () => {
    const rows = makeRows(3);
    createListRuntime(() => rows, (row: Row) => input({ value: () => row.label }), container as never, 0);
    const inputs = all<HTMLInputElement>("input");
    for (const el of inputs) el.value = "typed";

    update(); // state unchanged: nothing is written back
    expect(inputs.map((el) => el.value)).toEqual(["typed", "typed", "typed"]);

    rows[1]!.label = "new";
    update();
    expect(inputs.map((el) => el.value)).toEqual(["typed", "new", "typed"]);
  });

  it("logs a throwing resolver on a clone and keeps the other rows working", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => span({ title: () => { if (row.id === 1 && row.done === false) throw new Error("boom"); return row.label; } }),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    expect(error).toHaveBeenCalled();
    expect(all("span").map((el) => el.getAttribute("title"))).toEqual(["L0", null, "L2"]);

    rows[1]!.done = true; // stops throwing: the next update() applies it
    update();
    expect(all<HTMLElement>("span")[1]!.title).toBe("L1");
  });

  it("falls back when a later row has no resolver in the reactive slot", () => {
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => span({ title: row.id === 1 ? "static" : () => row.label } as ExpandedElementAttributes<"span">),
      container as never,
      0,
    );
    expect(runtime.template).toBeNull();
    expect(all<HTMLElement>("span").map((el) => el.title)).toEqual(["L0", "static", "L2"]);
  });

  it("keeps the normal build for a <select>'s reactive value", () => {
    const rows = [{ pick: "b" }, { pick: "a" }];
    const runtime = createListRuntime(
      () => rows,
      (row: { pick: string }) => select({ value: () => row.pick }, option({ value: "a" }, "A"), option({ value: "b" }, "B")),
      container as never,
      0,
    );
    expect(runtime.template).toBeNull();
    expect(all<HTMLSelectElement>("select").map((el) => el.value)).toEqual(["b", "a"]);
  });

  it("templates an <input> whose reactive value comes after the keys that constrain it", () => {
    const rows = [{ v: 150 }, { v: 180 }, { v: 20 }];
    const runtime = createListRuntime(
      () => rows,
      (row: { v: number }) => input({ type: "range", max: 200, value: () => row.v }),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    expect(all<HTMLInputElement>("input").map((el) => el.value)).toEqual(["150", "180", "20"]);
  });

  it("keeps the normal build when an <input>'s reactive value comes before them", () => {
    const rows = [{ v: 150 }, { v: 180 }];
    const runtime = createListRuntime(
      () => rows,
      (row: { v: number }) => input({ value: () => row.v, type: "range", max: 200 }),
      container as never,
      0,
    );
    expect(runtime.template).toBeNull();
    expect(all<HTMLInputElement>("input").map((el) => el.value)).toEqual(["150", "180"]);
  });

  it("still templates an <input> with a reactive value followed only by a handler", () => {
    const typed: number[] = [];
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => input({ value: () => row.label, onInput: () => { typed.push(row.id); } }),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    for (const el of all("input")) el.dispatchEvent(new Event("input"));
    expect(typed).toEqual([0, 1, 2]);
  });
});

describe("ATTR_STYLE — static style objects on template rows", () => {
  it("clones rows and assigns each row's own style object", () => {
    const rows = makeRows(4);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => div({ style: { order: String(row.id), color: row.done ? "red" : "blue" } }, row.label),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    expect(all<HTMLElement>("div").map((el) => `${el.style.order}:${el.style.color}:${el.textContent}`))
      .toEqual(["0:red:L0", "1:blue:L1", "2:red:L2", "3:blue:L3"]);
  });

  it("does not hand the first row's properties to a row that omits them", () => {
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => div({ style: row.id === 0 ? { color: "red", margin: "1px" } : {} }),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    expect(all("div").map((el) => el.hasAttribute("style"))).toEqual([true, false, false]);
  });

  it("falls back when a later row has no style object", () => {
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => div({ style: row.id === 1 ? null : { color: "red" } }),
      container as never,
      0,
    );
    expect(runtime.template).toBeNull();
    expect(all<HTMLElement>("div").map((el) => el.style.color)).toEqual(["red", "", "red"]);
  });

  it("combines with a reactive attribute on the same element", () => {
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => div({ style: { order: String(row.id) }, title: () => row.label }),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    expect(all<HTMLElement>("div").map((el) => `${el.style.order}:${el.title}`)).toEqual(["0:L0", "1:L1", "2:L2"]);
  });
});

describe("SLOT_CLASS — css()/cx() resolver modifiers on template rows", () => {
  it("clones rows, resolves the class per row and follows update()", () => {
    const rows = makeRows(4);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => div(() => ({ className: row.done ? "on" : "off" }), String(row.id)),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    expect(all("div").map((el) => el.className)).toEqual(["on", "off", "on", "off"]);
    for (const el of all("div")) expect(reactiveElementsByNode.has(el)).toBe(false);

    for (const row of rows) row.done = !row.done;
    update();
    expect(all("div").map((el) => el.className)).toEqual(["off", "on", "off", "on"]);
  });

  it("works with real cx() results, on a nested child too", () => {
    const base = css({ color: "red" });
    const active = css({ fontWeight: "bold" });
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => div(span(() => cx(base, row.done && active), row.label)),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    const expected = (row: Row) => cx(base, row.done && active).className;
    expect(all("span").map((el) => el.className)).toEqual(rows.map(expected));

    rows[1]!.done = true;
    update();
    expect(all("span").map((el) => el.className)).toEqual(rows.map(expected));
  });

  it("does not hand the first row's class to a row that resolves an empty one", () => {
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => div(() => ({ className: row.id === 0 ? "first" : "" })),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    expect(all("div").map((el) => el.hasAttribute("class"))).toEqual([true, false, false]);
  });

  it("clears the class when a later update() resolves something that is not a class object", () => {
    const rows = makeRows(2);
    let plain = false;
    createListRuntime(() => rows, () => div(() => (plain ? null : { className: "on" })), container as never, 0);
    expect(all("div").map((el) => el.className)).toEqual(["on", "on"]);
    plain = true;
    update();
    expect(all("div").map((el) => el.className)).toEqual(["", ""]);
  });

  it("keeps the normal build, and its merge, when the static className comes after", () => {
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => span(() => ({ className: row.done ? "on" : "" }), { className: "base" }),
      container as never,
      0,
    );
    expect(runtime.template).toBeNull();
    for (const row of rows) row.done = !row.done;
    update();
    expect(all("span").map((el) => el.className)).toEqual(["base", "base on", "base"]);
  });

  it("keeps the normal build for two class resolvers on one element", () => {
    const rows = makeRows(2);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => div(() => ({ className: "a" }), () => ({ className: row.done ? "b" : "" })),
      container as never,
      0,
    );
    expect(runtime.template).toBeNull();
  });

  it("falls back when a later row resolves text in the class slot", () => {
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => div((() => (row.id === 1 ? "text" : { className: "on" })) as () => string),
      container as never,
      0,
    );
    expect(runtime.template).toBeNull();
    expect(all("div").map((el) => `${el.className}|${el.textContent}`)).toEqual(["on|", "|text", "on|"]);
  });
});

describe("static className + reactive className on one template element", () => {
  interface Item {
    id: number;
    base: string;
    cls: string;
  }
  type Build = (parent: Element, index: number) => Element;
  type Render = (item: Item) => ExpandedElement<"div">;

  /** The reactive class as an attribute function, and as a css()/cx()-style resolver modifier. */
  const FORMS: [string, (item: Item) => unknown][] = [
    ["className: () => string", (item) => ({ className: () => item.cls })],
    ["() => ({ className })", (item) => () => ({ className: item.cls })],
  ];
  const WHERE: [string, (item: Item, reactive: unknown) => unknown][] = [
    ["row root", (item, reactive) => (div as (...mods: unknown[]) => unknown)({ className: item.base, id: `r${item.id}` }, reactive, "text")],
    ["nested child", (item, reactive) => (div as (...mods: unknown[]) => unknown)((span as (...mods: unknown[]) => unknown)({ className: item.base }, "in", reactive), "out")],
  ];

  /** The same rows built one by one outside a list: the normal path. */
  const reference = (render: Render, items: Item[]) =>
    items.map((item) => (render(item) as unknown as Build)(document.createElement("div"), 0).outerHTML);
  const listed = () => Array.from(container.children, (el) => el.outerHTML);

  const BASES = ["base", "a b", "a  a b", " lead", "trail "];
  const CLASSES = ["", "on", "a", "a on", "on  on x", " b "];

  for (const [formName, form] of FORMS)
    for (const [whereName, where] of WHERE) {
      it(`${formName}, ${whereName}: every static × reactive class matches the normal build`, () => {
        const render = ((item: Item) => where(item, form(item))) as Render;
        for (const base of BASES) {
          container.textContent = "";
          const items: Item[] = CLASSES.map((cls, id) => ({ id, base, cls }));
          const runtime = createListRuntime(() => items, render, container as never, 0);
          expect(runtime.template, base).toBeTruthy();
          expect(listed(), base).toEqual(reference(render, items));
          for (const el of all("div, span")) expect(reactiveElementsByNode.has(el)).toBe(false);

          // Every row moves through every reactive value.
          for (let turn = 1; turn <= CLASSES.length; turn++) {
            for (const item of items) item.cls = CLASSES[(item.id + turn) % CLASSES.length]!;
            update();
            expect(listed(), `${base} turn ${turn}`).toEqual(reference(render, items));
          }
          expect(runtime.template, base).toBeTruthy();
        }
      });
    }

  it("merges each row with its own static className", () => {
    const items: Item[] = [
      { id: 0, base: "even x", cls: "on" },
      { id: 1, base: "odd", cls: "" },
      { id: 2, base: "even x", cls: "x" },
      { id: 3, base: "odd  odd", cls: "odd on" },
    ];
    const render: Render = (item) => div({ className: item.base }, { className: () => item.cls });
    const runtime = createListRuntime(() => items, render, container as never, 0);
    expect(runtime.template).toBeTruthy();
    expect(all("div").map((el) => el.className)).toEqual(["even x on", "odd", "even x", "odd on"]);
    expect(listed()).toEqual(reference(render, items));

    for (const item of items) item.cls = "odd new";
    update();
    expect(all("div").map((el) => el.className)).toEqual(["even x odd new", "odd new", "even x odd new", "odd new"]);
  });

  it("does not hand the first row's reactive class to the other rows", () => {
    const items: Item[] = [0, 1, 2].map((id) => ({ id, base: "row", cls: id === 0 ? "danger" : "" }));
    const runtime = createListRuntime(() => items, (item: Item) => div({ className: item.base }, { className: () => item.cls }), container as never, 0);
    // The skeleton carries the static class alone, so clones need no write for it.
    expect(runtime.template?.skeleton.className).toBe("row");
    expect(all("div").map((el) => el.className)).toEqual(["row danger", "row", "row"]);
  });

  it("builds a row normally when its static className names no class", () => {
    for (const empty of ["", "  "]) {
      for (const at of [0, 2]) {
        container.textContent = "";
        const items: Item[] = [0, 1, 2, 3].map((id) => ({ id, base: id === at ? empty : "base", cls: "on" }));
        const render: Render = (item) => div({ className: item.base }, { className: () => item.cls });
        const runtime = createListRuntime(() => items, render, container as never, 0);
        expect(runtime.template).toBeNull();
        expect(listed()).toEqual(reference(render, items));
        // (An updated row keeps an empty class attribute a fresh build never has.)
        for (const item of items) item.cls = "off";
        update();
        expect(listed(), `"${empty}" at ${at}`).toEqual(reference(render, items));
      }
    }
  });

  it("keeps the normal build for any other mix of class sources", () => {
    const item: Item = { id: 0, base: "base", cls: "on" };
    const fn = () => item.cls;
    const obj = () => ({ className: item.cls });
    const mixes: unknown[][] = [
      [{ className: "a" }, { className: "b" }, { className: fn }],
      [{ className: "a" }, { className: "b" }, obj],
      [{ className: "a" }, { className: fn }, obj],
      [{ className: "a" }, obj, { className: fn }],
      [{ className: "a" }, { className: fn }, { className: "b" }],
      [{ class: "a" }, obj],
      [{ class: "a" }, { className: fn }],
      [{ class: "a" }, { className: "b" }],
      [{ className: "a" }, { class: "b" }],
      [{ className: "a", class: "b" }, obj],
      [{ className: "a", class: "b" }, { className: fn }],
    ];
    for (const mods of mixes) {
      container.textContent = "";
      const render = (() => (div as (...mods: unknown[]) => unknown)(...mods)) as Render;
      const runtime = createListRuntime(() => [item, item], render, container as never, 0);
      expect(runtime.template, JSON.stringify(mods)).toBeNull();
      expect(listed()).toEqual(reference(render, [item, item]));
      // (Token order after an update is the normal path's own business.)
      item.cls = item.cls === "on" ? "x" : "on";
      update();
      const tokens = (html: string) => html.split(/[" ]/).sort().join(" ");
      expect(listed().map(tokens)).toEqual(reference(render, [item, item]).map(tokens));
    }
  });

  it("writes the class on the first update() after a first-row resolver that threw", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let broken = true;
    const items: Item[] = [0, 1].map((id) => ({ id, base: "base", cls: "on" }));
    const render: Render = (item) =>
      div({ className: item.base }, {
        className: () => {
          if (broken && item.id === 0) throw new Error("not yet");
          return item.cls;
        },
      });
    createListRuntime(() => items, render, container as never, 0);
    expect(all("div").map((el) => el.className)).toEqual(["base", "base on"]);
    broken = false;
    update();
    expect(all("div").map((el) => el.className)).toEqual(["base on", "base on"]);
  });
});

describe("ATTR_REACTIVE — style resolvers on template rows", () => {
  interface Item {
    id: number;
    color: string | null;
    width: string | null;
  }
  type Build = (parent: Element, index: number) => Element;
  type Render = (item: Item) => ExpandedElement<"div">;

  const makeItems = (n: number): Item[] =>
    Array.from({ length: n }, (_, id) => ({ id, color: id % 2 ? "red" : "blue", width: `${id + 1}px` }));
  /** The same rows built one by one outside a list: the normal path. */
  const reference = (render: Render, items: Item[]) =>
    items.map((item) => (render(item) as unknown as Build)(document.createElement("div"), 0).outerHTML);
  const listed = () => Array.from(container.children, (el) => el.outerHTML);

  it("clones rows, resolves the style per row and follows update()", () => {
    const items = makeItems(4);
    const render: Render = (item) => div({ style: () => ({ color: item.color, width: item.width }) }, String(item.id));
    const runtime = createListRuntime(() => items, render, container as never, 0);
    expect(runtime.template).toBeTruthy();
    expect(listed()).toEqual(reference(render, items));
    expect(all<HTMLElement>("div").map((el) => el.style.color)).toEqual(["blue", "red", "blue", "red"]);
    for (const el of all("div")) expect(reactiveElementsByNode.has(el)).toBe(false);

    for (const item of items) item.color = "green";
    items[2]!.width = "9px";
    update();
    expect(listed()).toEqual(reference(render, items));
    expect(runtime.template).toBeTruthy();
  });

  it("works on a nested child, next to static attributes and a reactive className", () => {
    const items = makeItems(3);
    const render: Render = (item) =>
      div(
        { id: `r${item.id}` },
        span({ className: "cell" }, { className: () => (item.color === "red" ? "hot" : ""), style: () => ({ color: item.color }) }, "x"),
      );
    const runtime = createListRuntime(() => items, render, container as never, 0);
    expect(runtime.template).toBeTruthy();
    expect(listed()).toEqual(reference(render, items));
    items[0]!.color = "red";
    update();
    expect(listed()).toEqual(reference(render, items));
  });

  it("does not hand the first row's style to a row whose resolver returns nothing", () => {
    const items = makeItems(3);
    const render: Render = (item) => div({ style: () => (item.id === 0 ? { color: "red" } : item.id === 1 ? null : undefined) });
    const runtime = createListRuntime(() => items, render, container as never, 0);
    expect(runtime.template).toBeTruthy();
    expect(all("div").map((el) => el.getAttribute("style"))).toEqual(["color: red;", null, null]);
  });

  it("removes a property the resolver later sets to null, as the normal build does", () => {
    const items = makeItems(2);
    const render: Render = (item) => div({ style: () => ({ color: item.color }) });
    createListRuntime(() => items, render, container as never, 0);
    items[1]!.color = null;
    update();
    expect(all<HTMLElement>("div").map((el) => el.style.color)).toEqual(["blue", ""]);
  });

  it("applies a style object the resolver mutates in place", () => {
    const shared = { color: "red" };
    createListRuntime(() => makeItems(2), () => div({ style: () => shared }), container as never, 0);
    shared.color = "blue";
    update();
    expect(all<HTMLElement>("div").map((el) => el.style.color)).toEqual(["blue", "blue"]);
  });

  it("keeps a row whose resolver throws, and styles it once it stops", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let broken = true;
    const items = makeItems(3);
    const render: Render = (item) =>
      div({
        style: () => {
          if (broken && item.id === 1) throw new Error("not yet");
          return { color: item.color };
        },
      });
    const runtime = createListRuntime(() => items, render, container as never, 0);
    expect(runtime.template).toBeTruthy();
    expect(all<HTMLElement>("div").map((el) => el.style.color)).toEqual(["blue", "", "blue"]);
    broken = false;
    update();
    expect(all<HTMLElement>("div").map((el) => el.style.color)).toEqual(["blue", "red", "blue"]);
  });

  it("keeps the normal build next to a static style on the same element", () => {
    const items = makeItems(3);
    const render: Render = (item) => div({ style: { width: "1px" } }, { style: () => ({ color: item.color }) });
    const runtime = createListRuntime(() => items, render, container as never, 0);
    expect(runtime.template).toBeNull();
    expect(listed()).toEqual(reference(render, items));
  });

  it("keeps the normal build for a style function that takes a parameter", () => {
    const render = ((item: Item) => (div as (...mods: unknown[]) => unknown)({ style: (_x: unknown) => ({ color: item.color }) })) as Render;
    const items = makeItems(2);
    const runtime = createListRuntime(() => items, render, container as never, 0);
    expect(runtime.template).toBeNull();
    expect(listed()).toEqual(reference(render, items));
  });

  it("falls back when a later row has a style object instead of a resolver", () => {
    const items = makeItems(3);
    const render = ((item: Item) => div({ style: item.id === 1 ? { color: "red" } : () => ({ color: item.color }) })) as Render;
    const runtime = createListRuntime(() => items, render, container as never, 0);
    expect(runtime.template).toBeNull();
    expect(listed()).toEqual(reference(render, items));
  });
});
