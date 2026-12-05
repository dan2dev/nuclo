/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import {
  reactiveElementsByNode,
  reactiveTextNodesByNode,
  registerReactiveElement,
  registerReactiveTextNode,
  cleanupReactiveElement,
  cleanupReactiveTextNode,
} from "../../src/update/registry";
import { getWhenRuntime } from "../../src/when/runtime";
import { render } from "../../src/render";
import "../../src";

/**
 * Reactive entries (and when() runtimes) live on their node under a symbol;
 * the by-node lookups keep the WeakMap shape their callers use.
 */
describe("registry — entries stored on the node", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("behaves like the WeakMap it replaced: get / has / set / delete", () => {
    const el = document.createElement("div");
    expect(reactiveElementsByNode.get(el)).toBeUndefined();
    expect(reactiveElementsByNode.has(el)).toBe(false);
    expect(reactiveElementsByNode.delete(el)).toBe(false);

    const entry = registerReactiveElement(el);
    expect(reactiveElementsByNode.get(el)).toBe(entry);
    expect(reactiveElementsByNode.has(el)).toBe(true);
    expect(reactiveElementsByNode.delete(el)).toBe(true);
    expect(reactiveElementsByNode.has(el)).toBe(false);
    expect(reactiveElementsByNode.delete(el)).toBe(false);

    reactiveElementsByNode.set(el, entry);
    expect(reactiveElementsByNode.get(el)).toBe(entry);
    cleanupReactiveElement(el);
    expect(reactiveElementsByNode.has(el)).toBe(false);
  });

  it("text entries work the same way and re-register after cleanup", () => {
    const text = document.createTextNode("a");
    registerReactiveTextNode(text, () => "a", "a");
    const first = reactiveTextNodesByNode.get(text)!;
    expect(first.ref.deref()).toBe(text);
    cleanupReactiveTextNode(text);
    expect(reactiveTextNodesByNode.get(text)).toBeUndefined();
    registerReactiveTextNode(text, () => "b", "a");
    expect(reactiveTextNodesByNode.get(text)).not.toBe(first);
  });

  it("the entry is invisible to enumeration and is not copied by cloneNode()", () => {
    let n = 0;
    const el = render(div({ title: () => `t${n}` }, () => `x${n}`)) as unknown as HTMLElement;
    expect(reactiveElementsByNode.has(el)).toBe(true);
    expect(Object.keys(el)).toEqual([]);
    expect(JSON.stringify(Object.assign({}, el))).toBe("{}");

    const copy = el.cloneNode(true) as HTMLElement;
    expect(reactiveElementsByNode.has(copy)).toBe(false);
    expect(reactiveTextNodesByNode.has(copy.firstChild as Text)).toBe(false);
    document.body.appendChild(copy);
    n = 1;
    update();
    expect(el.title).toBe("t1");
    expect(copy.title).toBe("t0");
    expect(copy.textContent).toBe("x0");
  });

  it("a when() runtime is found on its start marker and dropped once the block leaves the document", () => {
    let on = true;
    const el = render(div(when(() => on, span("a")))) as unknown as HTMLElement;
    const marker = el.firstChild as Comment;
    const runtime = getWhenRuntime(marker)!;
    expect(runtime.startMarker).toBe(marker);
    expect(getWhenRuntime(el.lastChild as Comment)).toBeUndefined(); // the end marker carries nothing

    on = false;
    update();
    expect(getWhenRuntime(marker)).toBe(runtime);
    expect(runtime.activeIndex).toBeNull();

    el.remove();
    update(); // prunes the disconnected block
    expect(getWhenRuntime(marker)).toBeUndefined();
  });
});
