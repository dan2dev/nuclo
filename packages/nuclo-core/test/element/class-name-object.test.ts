/// <reference path="../../types/index.d.ts" />
import { describe, it, expect, beforeEach } from "vitest";
import { isClassNameOnlyObject, classNameOf } from "../../src/element/modifiers";
import { renderToString } from "../../src/ssr/render-to-string";
import "../../src";

class StyleResultLike {
  readonly className: string;
  constructor(className: string) {
    this.className = className;
  }
  toString() {
    return this.className;
  }
}

describe("isClassNameOnlyObject()", () => {
  it("accepts a StyleResult-shaped instance and a plain { className } literal", () => {
    expect(isClassNameOnlyObject(new StyleResultLike("a"))).toBe(true);
    expect(isClassNameOnlyObject({ className: "a b" })).toBe(true);
    expect(isClassNameOnlyObject({ className: "" })).toBe(true);
  });

  it("rejects other keys, non-string classNames, non-objects and nodes", () => {
    expect(isClassNameOnlyObject({ className: "a", id: "x" })).toBe(false);
    expect(isClassNameOnlyObject({ id: "x", className: "a" })).toBe(false);
    expect(isClassNameOnlyObject({ className: 1 })).toBe(false);
    expect(isClassNameOnlyObject({})).toBe(false);
    expect(isClassNameOnlyObject(null)).toBe(false);
    expect(isClassNameOnlyObject("a")).toBe(false);
    expect(isClassNameOnlyObject(() => ({ className: "a" }))).toBe(false);
    const el = document.createElement("div");
    el.className = "a";
    expect(isClassNameOnlyObject(el)).toBe(false);
    // SSR polyfill nodes are plain objects with a numeric nodeType.
    expect(isClassNameOnlyObject({ nodeType: 1, className: "a" })).toBe(false);
  });
});

describe("classNameOf()", () => {
  it("uses the probed first value once, then calls the resolver", () => {
    let calls = 0;
    const read = classNameOf(() => {
      calls++;
      return { className: `c${calls}` };
    }, { className: "first" });
    expect(read()).toBe("first");
    expect(calls).toBe(0);
    expect(read()).toBe("c1");
    expect(read()).toBe("c2");
  });

  it("maps a non-class value to an empty class", () => {
    expect(classNameOf(() => "text")()).toBe("");
  });
});

describe("reactive css()/cx() className: one resolver call per evaluation", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("evaluates once at build, once per update()", () => {
    let calls = 0;
    let active = false;
    const el = render(
      div({ className: "base" }, () => {
        calls++;
        return { className: active ? "on" : "off" };
      }),
      container,
    ) as HTMLElement;
    expect(calls).toBe(1);
    expect(el.className).toBe("base off");

    active = true;
    update();
    expect(calls).toBe(2);
    expect(el.className).toBe("base on");
  });

  it("evaluates once when hydrating and once when serializing", () => {
    let calls = 0;
    const App = () =>
      div(() => {
        calls++;
        return { className: "x" };
      });
    container.innerHTML = renderToString(App);
    expect(calls).toBe(1);
    expect(container.innerHTML).toBe('<div class="x"></div>');

    calls = 0;
    hydrate(App, container);
    expect(calls).toBe(1);
    expect((container.firstChild as HTMLElement).className).toBe("x");
  });
});
