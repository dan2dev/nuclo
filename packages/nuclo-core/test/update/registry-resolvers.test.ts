/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { ENTRY, registerReactiveElement, resetReactiveElement, reactiveElementsByNode, type ReactiveElement } from "../../src/update/registry";
import { createAttributeRecord, registerAttributeResolver } from "../../src/update/reactive-attributes";
import "../../src";

const setTitle = (element: Element, _key: string, value: unknown) => element.setAttribute("title", String(value));
const record = (key: string) => createAttributeRecord(key, () => key, setTitle);

describe("registerReactiveElement: one record per key", () => {
  it("appends new keys in order, replaces a key in place, and keeps the entry", () => {
    const el = document.createElement("div");
    const a1 = record("a");
    const entry = registerReactiveElement(el, a1);
    expect(entry.attributeResolvers).toEqual([a1]);

    const b1 = record("b");
    expect(registerReactiveElement(el, b1)).toBe(entry);
    expect(entry.attributeResolvers).toEqual([a1, b1]);

    const a2 = record("a");
    registerReactiveElement(el, a2);
    expect(entry.attributeResolvers).toEqual([a2, b1]);
    expect(entry.attributeResolvers[0]).toBe(a2);

    // No record: just the lookup.
    expect(registerReactiveElement(el)).toBe(entry);
    expect(entry.attributeResolvers).toEqual([a2, b1]);
  });

  it("starts over after a forceUpdate() reset, on the same entry and ref", () => {
    const el = document.createElement("div");
    const entry = registerReactiveElement(el, record("a"));
    const ref = entry.ref;
    registerReactiveElement(el, record("b"));
    resetReactiveElement(el);
    expect(entry.attributeResolvers).toEqual([]);

    const b = record("b");
    expect(registerReactiveElement(el, b)).toBe(entry);
    expect(entry.attributeResolvers).toEqual([b]);
    expect(entry.ref).toBe(ref);
  });

  it("stores the entry on the node under ENTRY, where the test-only views read it", () => {
    const el = document.createElement("div");
    const entry = registerReactiveElement(el, record("a"));
    expect((el as ReactiveElement)[ENTRY]).toBe(entry);
    expect(reactiveElementsByNode.get(el)).toBe(entry);
  });
});

describe("updateAttributeRecord: a throw leaves the record as it was", () => {
  // test/setup.ts spies on console.error.
  const logged = (message: string) => expect(console.error).toHaveBeenCalledWith(expect.stringContaining(message), expect.any(Error));

  it("a throwing resolver is logged with its key and the attribute keeps its value", () => {
    let fail = false;
    let n = 0;
    const el = render(div({ title: () => { if (fail) throw new Error("boom"); return `t${n}`; } })) as unknown as HTMLElement;
    expect(el.title).toBe("t0");

    fail = true;
    n = 1;
    update();
    expect(el.title).toBe("t0");
    expect(console.error).toHaveBeenCalledTimes(1);
    logged("Failed to update reactive attribute: title");

    fail = false;
    update();
    expect(el.title).toBe("t1");
    el.remove();
  });

  it("a throwing applier is logged, and the same value is applied again on the next update()", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    let fail = true;
    let writes = 0;
    registerAttributeResolver(el as unknown as ExpandedElement<"div">, "data-x", () => "same", (element, _key, value) => {
      if (fail) throw new Error("boom");
      writes++;
      element.setAttribute("data-x", String(value));
    });
    expect(console.error).toHaveBeenCalledTimes(1);
    logged("Failed to update reactive attribute: data-x");
    expect(el.hasAttribute("data-x")).toBe(false);

    fail = false;
    update();
    expect(el.getAttribute("data-x")).toBe("same");
    update(); // cached now: not written again
    expect(writes).toBe(1);
    el.remove();
  });
});
