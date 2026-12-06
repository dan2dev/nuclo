/// <reference path="../../types/index.d.ts" />
// @vitest-environment node
import "../../src/polyfill";
import { describe, it, expect } from "vitest";
import { renderToString } from "../../src/ssr/render-to-string";
import { css } from "../../src/style";
import "../../src";

/**
 * On the server an element has no update entry, so a later reactive className
 * must still know the element has one: otherwise it drops the static classes
 * written in between.
 */
describe("renderToString() — static classes between reactive classNames (Node.js)", () => {
  it("keeps the static classes a later reactive className merges with", () => {
    const red = css({ color: "red" });
    const pad = css({ padding: "4px" });
    expect(renderToString(div({ className: "a" }, () => red, { className: "b" }, () => pad))).toBe(`<div class="a b ${pad.className}"></div>`);
    expect(renderToString(div(() => red, { className: "b" }, () => pad))).toBe(`<div class="b ${pad.className}"></div>`);
    expect(renderToString(div({ className: "card" }, { className: () => "dyn" }, { className: "wide" }, when(() => true, { className: () => "active" }))))
      .toContain('class="card wide active"');
  });
});
