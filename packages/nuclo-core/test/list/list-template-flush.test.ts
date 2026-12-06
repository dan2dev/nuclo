/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
/**
 * What an update() re-runs in the template rows that survive a sync: their
 * leaves, in the order the rows now stand, and a leaf that fails is logged
 * without costing the list its rows.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { createListRuntime } from "../../src/list/runtime";
import { render } from "../../src/render";
import { update } from "../../src/update/update";
import { list } from "../../src/list";
import "../../src/index";

declare const li: ExpandedElementBuilder<"li">;

interface Item {
  name: string;
}

const makeItems = (...names: string[]): Item[] => names.map((name) => ({ name }));

let container: HTMLElement;
beforeEach(() => {
  document.body.textContent = "";
  container = document.body.appendChild(document.createElement("ul"));
});

const texts = () => Array.from(container.querySelectorAll("li"), (el) => el.textContent);

describe("template rows that survive a sync", () => {
  it.each([
    ["reversed", (items: Item[]) => [...items].reverse()],
    ["rotated", (items: Item[]) => [...items.slice(1), items[0]!]],
    ["sorted", (items: Item[]) => [...items].sort((x, y) => x.name.localeCompare(y.name))],
    ["swapped", ([a, b, c, d, e, f]: Item[]) => [a!, e!, c!, d!, b!, f!]],
    ["reversed between the first and last", ([a, b, c, d, e, f]: Item[]) => [a!, e!, d!, c!, b!, f!]],
    ["unchanged", (items: Item[]) => items],
  ])("re-run their leaves top to bottom when %s", (_, reorder) => {
    let items = makeItems("d", "b", "a", "c", "f", "e");
    let counter = 100;
    render(list(() => items, (item: Item) => li(() => `${++counter}${item.name}`)), container);
    items = reorder(items);
    counter = 0;
    update();
    expect(texts()).toEqual(items.map((item, k) => `${k + 1}${item.name}`));
  });

  it("keep their rows when a leaf's value fails to convert while they re-run", () => {
    const unprintable = Object.create(null);
    let broken = false;
    let items = makeItems("a", "b", "c");
    const runtime = createListRuntime(
      () => items,
      (item: Item) => li({ className: () => (!broken ? `c-${item.name}` : item.name === "b" ? unprintable : `d-${item.name}`) }, () => (broken ? item.name.toUpperCase() : item.name)),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    broken = true;
    items = [...items].reverse();
    update();
    expect(console.error).toHaveBeenCalled();
    expect(texts()).toEqual(["C", "B", "A"]);
    expect(runtime.records).toHaveLength(3);
    expect(Array.from(container.querySelectorAll("li"), (el) => el.className)).toEqual(["d-c", "c-b", "d-a"]);
  });
});
