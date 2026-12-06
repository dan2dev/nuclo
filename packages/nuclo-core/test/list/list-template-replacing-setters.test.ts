/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
/**
 * Rows whose setters replace children (`text` on <a>/<option>, a textarea's
 * `defaultValue`, an <output>'s `value`, a select's `length`) or the element
 * itself (`outerHTML`) cannot be a skeleton clone plus a patch. Each shape
 * must render through list() exactly as each row renders on its own.
 */
import { describe, it, expect, vi } from "vitest";
import { render } from "../../src/render";
import { update } from "../../src/update/update";
import { list } from "../../src/list";
import "../../src/index";

declare const a: ExpandedElementBuilder<"a">;
declare const div: ExpandedElementBuilder<"div">;
declare const span: ExpandedElementBuilder<"span">;
declare const li: ExpandedElementBuilder<"li">;
declare const option: ExpandedElementBuilder<"option">;
declare const select: ExpandedElementBuilder<"select">;
declare const textarea: ExpandedElementBuilder<"textarea">;
declare const output: ExpandedElementBuilder<"output">;
declare const input: ExpandedElementBuilder<"input">;

interface Item {
  t: string;
  s: string;
  n: number;
}

type Row = (item: Item) => unknown;

const makeItems = (count: number, from = 1): Item[] =>
  Array.from({ length: count }, (_, k) => ({ t: `t${from + k}`, s: `s${from + k}`, n: from + k }));

/** The rows list() renders into a fresh host, as HTML. */
function listed(items: () => Item[], row: Row) {
  document.body.textContent = "";
  const host = document.body.appendChild(document.createElement("div"));
  render(div(list(items, row as never)), host);
  return { host: host.firstElementChild!, html: () => Array.from(host.firstElementChild!.children, (el) => el.outerHTML) };
}

/** Each row rendered on its own. */
const reference = (items: Item[], row: Row) =>
  items.map((item, k) => (render(row(item) as never, document.createElement("div"), k) as unknown as Element).outerHTML);

const SHAPES: [string, Row][] = [
  ["a({ text }, span())", (x) => a({ text: x.t }, span(x.s))],
  ["a(span(), { text })", (x) => a(span(x.s), { text: x.t })],
  ["a({ text }, text, number)", (x) => a({ text: x.t }, x.s, x.n)],
  ["a({ text }, text)", (x) => a({ text: x.t }, x.s)],
  ["option({ text }, text)", (x) => option({ text: x.t }, x.s)],
  ["textarea({ defaultValue }, text)", (x) => textarea({ defaultValue: x.t }, x.s)],
  ["output({ value }, text)", (x) => output({ value: x.t }, x.s)],
  ["a({ text: () => … }, span())", (x) => a({ text: () => x.t }, span(x.s))],
  ["select({ length }, option())", (x) => select({ length: 2 }, option(x.s))],
  ["li(text, span({ outerHTML }))", (x) => li(() => x.s, span({ outerHTML: `<b>${x.t}</b>` }))],
];

describe("list() rows with setters that replace children or the element", () => {
  it.each(SHAPES)("%s renders each row as it renders on its own", (_, row) => {
    const items = makeItems(3);
    expect(listed(() => items, row).html()).toEqual(reference(items, row));
  });

  it.each(SHAPES)("%s keeps rendering each row as on its own after the items change", (_, row) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    let items = makeItems(2);
    const { html } = listed(() => items, row);
    items = [...makeItems(2, 7), items[0]!];
    update();
    error.mockRestore();
    expect(error).not.toHaveBeenCalled();
    expect(html()).toEqual(reference(items, row));
  });

  it("gives a file input its value the way the normal build does", () => {
    const row: Row = (x) => input({ type: "file", value: x.s });
    const items = makeItems(2);
    expect(listed(() => items, row).html()).toEqual(reference(items, row));
  });
});
