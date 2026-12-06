/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createListRuntime, sync } from "../../src/list/runtime";
import { renderToString } from "../../src/ssr/render-to-string";
import "../../src/index";

/**
 * A template row's static text is written as the value it was given: the DOM
 * converts a number itself (no String() call, which would fill V8's
 * number-to-string cache with every row id). Only strings, numbers and
 * booleans are templated; anything else builds the row normally.
 */

declare const tr: ExpandedElementBuilder<"tr">;
declare const td: ExpandedElementBuilder<"td">;
declare const ul: ExpandedElementBuilder<"ul">;
declare const li: ExpandedElementBuilder<"li">;

let host: HTMLElement;

beforeEach(() => {
  host = document.createElement("tbody");
  document.body.appendChild(host);
});

afterEach(() => {
  host.remove();
});

describe("template rows - static text values", () => {
  it("renders numbers (0 included) and booleans as their text", () => {
    const items: unknown[] = [0, 1, 2.5, -3, true, false, "x"];
    const runtime = createListRuntime(() => items, (v: unknown) => tr(td(v as number)), host as never, 0);
    expect(runtime.template).toBeTruthy();
    expect(Array.from(host.querySelectorAll("td"), (cell) => cell.textContent)).toEqual(["0", "1", "2.5", "-3", "true", "false", "x"]);
    expect(runtime.records.every((record) => record.dyn !== null)).toBe(true);
  });

  it("serializes a number 0 child as \"0\"", () => {
    const html = renderToString(() => ul(list(() => [0, 7], (n: number) => li(n))));
    expect(html).toContain(">0<");
    expect(html).toContain(">7<");
  });

  it("builds a row with a symbol child normally (the DOM cannot convert it)", () => {
    const items: unknown[] = [1, Symbol("s"), 2];
    const runtime = createListRuntime(() => items, (v: unknown) => tr(td(v as number)), host as never, 0);
    expect(Array.from(host.querySelectorAll("td"), (cell) => cell.textContent)).toEqual(["1", "Symbol(s)", "2"]);
    // The row that does not fit deactivates the template for the rest.
    expect(runtime.template).toBeNull();
    items.push(3);
    sync(runtime);
    expect(host.querySelectorAll("td")[3].textContent).toBe("3");
  });

  it("a symbol in the first row leaves the list on the normal build", () => {
    const items: unknown[] = [Symbol("first"), 1];
    const runtime = createListRuntime(() => items, (v: unknown) => tr(td(v as number)), host as never, 0);
    expect(Array.from(host.querySelectorAll("td"), (cell) => cell.textContent)).toEqual(["Symbol(first)", "1"]);
    expect(runtime.template).toBeNull();
  });
});
