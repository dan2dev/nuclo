/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { trySelectValue } from "../../src/element/attributes";
import { isTextMarker } from "../../src/hydration";
import { getFactoryMods, getFactoryTag } from "../../src/element/factory-meta";
import { NucloText } from "../../src/polyfill/Text";
import { NucloDocument } from "../../src/polyfill/Document";
import "../../src";

describe("trySelectValue()", () => {
  function select(...values: string[]) {
    const el = document.createElement("select");
    for (const value of values) {
      const option = document.createElement("option");
      option.value = option.textContent = value;
      el.appendChild(option);
    }
    return el;
  }

  it("shows a value an option carries", () => {
    const el = select("a", "b");
    expect(trySelectValue(el, "b")).toBe(true);
    expect(el.value).toBe("b");
  });

  it("keeps the previous selection when no option carries the value", () => {
    const el = select("a", "b");
    el.value = "b";
    expect(trySelectValue(el, "zzz")).toBe(false);
    expect(el.selectedIndex).toBe(1);
  });
});

describe("isTextMarker()", () => {
  it("matches text-N after optional leading whitespace", () => {
    expect(isTextMarker(" text-0 ")).toBe(true);
    expect(isTextMarker("text-12")).toBe(true);
    expect(isTextMarker("\n  text-3 ")).toBe(true);
    expect(isTextMarker(" when-start-1 ")).toBe(false);
    expect(isTextMarker("x text-1")).toBe(false);
    expect(isTextMarker("")).toBe(false);
    expect(isTextMarker("   ")).toBe(false);
  });
});

describe("factory metadata", () => {
  it("an SVG factory has a tag and no modifier list, so templates never clone it", () => {
    const svg = circleSvg({ r: "1" });
    expect(getFactoryTag(svg)).toBe("circle");
    expect(getFactoryMods(svg)).toBeUndefined();

    const html = div("x");
    expect(getFactoryTag(html)).toBe("div");
    expect(getFactoryMods(html)).toEqual(["x"]);
  });
});

describe("SSR polyfill text: numbers arrive unconverted", () => {
  it("stores and serializes them as strings, 0 included", () => {
    const zero = new NucloText(0 as unknown as string);
    expect(zero.data).toBe("0");
    expect(zero.textContent).toBe("0");
    zero.nodeValue = 5 as unknown as string;
    expect(zero.nodeValue).toBe("5");
    expect(zero.textContent).toBe("5");

    const doc = new NucloDocument();
    expect(doc.createTextNode(7 as unknown as string).textContent).toBe("7");
  });
});
