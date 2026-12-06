/// <reference path="../../types/index.d.ts" />
/** @vitest-environment jsdom */
/**
 * A root usually has one id and an id usually has one root. These walk what
 * happens when a second one arrives, and when one of them goes.
 */
import { it, expect } from "vitest";
import { scope, getScopeRoots, scopeRootsById } from "../../src/update/scope";
import "../../src";

it("an id with two roots: removing one keeps the other reachable, and the id goes with the last", () => {
  let n = 0;
  const a = render(div(scope("pair"), span(() => `${n}`))) as unknown as HTMLElement;
  const b = render(div(scope("pair"), span(() => `${n}`))) as unknown as HTMLElement;
  n = 1;
  update("pair");
  expect([a.textContent, b.textContent]).toEqual(["1", "1"]);

  a.remove();
  n = 2;
  update("pair");
  expect([a.textContent, b.textContent]).toEqual(["1", "2"]);
  expect(scopeRootsById.has("pair")).toBe(true);

  b.remove();
  expect(getScopeRoots(["pair"])).toEqual([]);
  expect(scopeRootsById.has("pair")).toBe(false);
});

it("a root with two ids: each reaches it, re-registering either adds nothing", () => {
  let n = 0;
  const root = render(div(scope("first-id", "second-id"), span(() => `${n}`))) as unknown as HTMLElement;
  scope("first-id", "second-id")(root as never, 0);
  expect(getScopeRoots(["first-id"])).toEqual([root]);
  expect(getScopeRoots(["second-id"])).toEqual([root]);
  n = 1;
  update("first-id");
  expect(root.textContent).toBe("1");
  n = 2;
  update("second-id");
  expect(root.textContent).toBe("2");
  root.remove();
});

it("a disconnected root is dropped from the id that found it, and only that one", () => {
  const root = document.createElement("div");
  document.body.appendChild(root);
  scope("x", "y")(root as never, 0);
  root.remove();
  expect(getScopeRoots(["x"])).toEqual([]);

  document.body.appendChild(root);
  expect(getScopeRoots(["y"])).toEqual([root]);
  expect(getScopeRoots(["x"])).toEqual([]);
  scope("x")(root as never, 0); // comes back under x as well
  expect(getScopeRoots(["x"])).toEqual([root]);
  scope("y")(root as never, 0); // still known under y: not added twice
  const underY = scopeRootsById.get("y");
  expect(underY instanceof Set ? underY.size : underY ? 1 : 0).toBe(1);
  root.remove();
});
