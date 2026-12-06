/// <reference path="../../types/index.d.ts" />
/** @vitest-environment jsdom */
/**
 * update() skips a full pass whose registry is empty, and the index stays
 * idle until the first scope() root exists. Own file, tests in this order:
 * the first one needs empty registries, the second no scope root yet.
 */
import { it, expect } from "vitest";
import "../../src";

it("a pass whose registry was empty when update() began runs once an earlier pass fills it", () => {
  let open = false;
  let version = 0;
  const host = render(
    div(
      when(() => open, b({ title: () => `t${version}` }, () => `v${version}`)),
      // Also in the when() pass, after the first block: bumps what the new leaves show.
      when(() => (version++, true), "on"),
    ),
  ) as unknown as HTMLElement;

  open = true;
  update(); // the when() pass registers the page's first reactive attribute and text
  const leaf = host.querySelector("b")!;
  expect(leaf.title).toBe(`t${version}`);
  expect(leaf.textContent).toBe(`v${version}`);
});

it("the first scope root indexes what registered before it, even while it is still detached", () => {
  let n = 0;
  // The span's text registers before scope() runs on its parent: arguments apply in order.
  const root = render(div(span(() => `${n}`), scope("late-first"))) as unknown as HTMLElement;
  n = 1;
  update("late-first");
  expect(root.textContent).toBe("1");
});
