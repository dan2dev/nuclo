/// <reference path="../../types/index.d.ts" />
import { describe, it, expect } from "vitest";
import { JSDOM } from "jsdom";
import { registerGlobalTagBuilders } from "../../src/element/tags";

/**
 * A window exposes elements by id/name (named access) through its prototype
 * chain. A page whose markup has <div id="main"> or <form name="search">
 * before nuclo loads must still get the main()/search() builders.
 */
describe("registerGlobalTagBuilders() and window named access", () => {
  it("installs builders whose names an element id or name already takes", () => {
    const { window } = new JSDOM(
      '<div id="main"></div><form name="search"></form><svg><rect id="rectSvg"/></svg>',
    );
    const target = window as unknown as Record<string, unknown>;
    expect(typeof target.main).toBe("object"); // the named access

    registerGlobalTagBuilders(target);

    expect(typeof target.main).toBe("function");
    expect(typeof target.search).toBe("function");
    expect(typeof target.rectSvg).toBe("function");
    const built = (target.main as (...mods: unknown[]) => NodeModFn<"main">)("x")(undefined as never, 0) as HTMLElement;
    expect(built.localName).toBe("main");
    expect(built.textContent).toBe("x");
    // The elements themselves are still reachable through the document.
    expect(window.document.getElementById("main")).not.toBeNull();
  });

  it("installs builders as plain writable data properties, var_ sharing var's", () => {
    const target: Record<string, unknown> = {};
    registerGlobalTagBuilders(target);
    expect(Object.getOwnPropertyDescriptor(target, "div")).toEqual({
      value: target.div,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    expect(typeof target.circleSvg).toBe("function");
    expect(target.var_).toBe(target.var);
  });

  it("still overwrites an own function property", () => {
    const own = () => "mine";
    const target: Record<string, unknown> = { div: own };
    registerGlobalTagBuilders(target);
    expect(target.div).not.toBe(own);
    expect(typeof target.div).toBe("function");
  });
});
