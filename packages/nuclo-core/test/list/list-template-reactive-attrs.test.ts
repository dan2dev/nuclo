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

  it("keeps the normal build, and its merge, next to a static className — before or after", () => {
    const rows = makeRows(3);
    const before = createListRuntime(
      () => rows,
      (row: Row) => div({ className: "base" }, () => ({ className: row.done ? "on" : "" })),
      container as never,
      0,
    );
    expect(before.template).toBeNull();
    expect(all("div").map((el) => el.className)).toEqual(["base on", "base", "base on"]);

    container.textContent = "";
    const after = createListRuntime(
      () => rows,
      (row: Row) => span(() => ({ className: row.done ? "on" : "" }), { className: "base" }),
      container as never,
      0,
    );
    expect(after.template).toBeNull();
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
