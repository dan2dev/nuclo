/// <reference path="../../types/index.d.ts" />
// @vitest-environment node
/**
 * Targets uncovered lines 79 and 82 in src/style/engine.ts:
 *  - line 79: no document at all → registry-only mode
 *  - line 82: nuclo polyfill document (no getElementById) → registry-only mode
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { atomBlock, getCssText, resetStyles } from "../../src/style/engine";
import { NucloDocument } from "../../src/polyfill/Document";
import { createCss } from "../../src/style";
import { JSDOM } from "jsdom";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("style engine without a browser document", () => {
  it("records rules with no document available", () => {
    expect(typeof document).toBe("undefined");
    const className = atomBlock(undefined, "", ["color", "red"]);
    expect(getCssText()).toContain(`.${className}{color:red}`);
  });

  it("records rules with the SSR polyfill document (no getElementById)", () => {
    vi.stubGlobal("document", new NucloDocument());
    const className = atomBlock(undefined, "", ["color", "green"]);
    expect(getCssText()).toContain(`.${className}{color:green}`);
  });

  it("resetStyles clears the registry without a DOM to clean", () => {
    atomBlock(undefined, "", ["color", "purple"]);
    expect(getCssText()).not.toBe("");
    expect(() => resetStyles()).not.toThrow();
    expect(getCssText()).toBe("");
  });

  it("takes a theme's screens after the document that bound the sheet went away", () => {
    const g = globalThis as Record<string, unknown>;
    g.document = new JSDOM("<!doctype html><html><head></head><body></body></html>").window.document;
    try {
      createCss().css({ color: "red" });
    } finally {
      // As jsdom-global's cleanup does before an SSR test in the same process.
      delete g.document;
    }
    createCss({ screens: { md: "(min-width: 768px)" } }).css({ md: { color: "blue" } });
    expect(getCssText()).toContain("@media (min-width: 768px)");
    resetStyles();
  });
});
