/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { all, membersOf, TEXT_KIND, ELEMENT_KIND, WHEN_KIND } from "../../src/update/scope";
import { render, hydrate, forceUpdate } from "../../src/render";
import "../../src";

/**
 * A bare update()'s passes prune the global sets as they go. An app driven
 * only by render()/forceUpdate(), or only by update(id), never runs them, so
 * registration itself drops collected refs once a set (or, with scope roots,
 * a pending queue) doubles.
 *
 * Bounds here are loose on purpose (a multiple of the live count, far below
 * the number of nodes that went by): which husks a given GC run reclaims is
 * the engine's business.
 */
const hasGc = typeof globalThis.gc === "function";
const itGc = hasGc ? it : it.skip;

async function collectGarbage(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    globalThis.gc!();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe("registries without update() — real GC", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    update();
  });

  // Own stack frame: a live test-function frame can pin its locals.
  function churn(count: number) {
    for (let i = 0; i < count; i++) {
      const host = document.createElement("div");
      document.body.appendChild(host);
      render(div({ title: () => "a" }, () => "b", when(() => true, "c")), host);
      host.remove(); // raw removal: nothing unregisters
    }
  }

  itGc("render/remove churn keeps the global sets bounded with no update() at all", async () => {
    const before = [all[ELEMENT_KIND].size, all[TEXT_KIND].size, all[WHEN_KIND].size];
    const ROUNDS = 12;
    const PER_ROUND = 500;
    for (let round = 0; round < ROUNDS; round++) {
      churn(PER_ROUND);
      await collectGarbage();
    }
    churn(1); // one more registration, so a set past its threshold is swept
    const total = ROUNDS * PER_ROUND;
    // Unswept, each set would hold all 6000; the sweeps keep about two rounds.
    expect(all[ELEMENT_KIND].size - before[0]).toBeLessThan(total / 3);
    expect(all[TEXT_KIND].size - before[1]).toBeLessThan(total / 3);
    expect(all[WHEN_KIND].size - before[2]).toBeLessThan(total / 3);
  }, 60_000);

  itGc("compaction keeps every live registration: a later update() still reaches them", async () => {
    let n = 0;
    const root = render(div(scope("no-update"))) as unknown as HTMLElement;
    // Live members registered while husks pile up around them.
    const kept: HTMLElement[] = [];
    for (let round = 0; round < 6; round++) {
      churn(300);
      for (let i = 0; i < 20; i++) {
        kept.push(render(span({ title: () => `t${n}` }, () => `x${n}`), root) as unknown as HTMLElement);
      }
      await collectGarbage();
    }
    churn(1);
    n = 1;
    update("no-update"); // first update(): indexes what is pending
    expect(membersOf(root, ELEMENT_KIND).size).toBe(kept.length);
    expect(membersOf(root, TEXT_KIND).size).toBe(kept.length);
    for (const el of kept) {
      expect(el.title).toBe("t1");
      expect(el.textContent).toBe("x1");
    }
    root.remove();
  }, 60_000);

  itGc("forceUpdate()-only apps do not grow the sets either", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    let rows = 40;
    const App = () => div(...Array.from({ length: rows }, (_, i) => span({ title: () => `t${i}` }, () => `x${i}`)));
    render(App, host);
    const before = [all[ELEMENT_KIND].size, all[TEXT_KIND].size];
    for (let i = 0; i < 300; i++) {
      // Rows come and go: the removed ones are unregistered, the new ones tracked.
      rows = i % 2 ? 40 : 20;
      forceUpdate();
      if (i % 50 === 49) await collectGarbage();
    }
    expect(all[ELEMENT_KIND].size - before[0]).toBeLessThanOrEqual(0);
    expect(all[TEXT_KIND].size - before[1]).toBeLessThanOrEqual(0);
    host.remove();
  }, 60_000);

  itGc("apps that only call update(id) keep the global sets bounded too", async () => {
    const root = render(div(scope("scoped-only"))) as unknown as HTMLElement;
    const before = [all[ELEMENT_KIND].size, all[TEXT_KIND].size, all[WHEN_KIND].size];
    const ROUNDS = 10;
    const PER_ROUND = 400;
    for (let round = 0; round < ROUNDS; round++) {
      churn(PER_ROUND);
      await collectGarbage();
      update("scoped-only"); // scoped passes never visit the churned nodes
    }
    churn(1);
    const total = ROUNDS * PER_ROUND;
    expect(all[ELEMENT_KIND].size - before[0]).toBeLessThan(total / 3);
    expect(all[TEXT_KIND].size - before[1]).toBeLessThan(total / 3);
    expect(all[WHEN_KIND].size - before[2]).toBeLessThan(total / 3);
    root.remove();
  }, 60_000);
});

describe("repeated hydrate() — real GC", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  function hydrateRepeatedly(host: HTMLElement, passes: number): WeakRef<object>[] {
    const payloads: WeakRef<object>[] = [];
    const make = () => {
      const payload = { big: new Array(1000).fill(0) };
      payloads.push(new WeakRef(payload));
      return () => div(button("x", on("click", () => payload.big.length), { onClick: () => payload.big.length }));
    };
    render(make(), host);
    for (let i = 0; i < passes; i++) hydrate(make(), host);
    return payloads;
  }

  itGc("listeners of earlier passes are released: their closures are collectible", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const payloads = hydrateRepeatedly(host, 40);
    await collectGarbage();
    // Only the last pass's listeners are attached. Unfixed, all 41 stay.
    const alive = payloads.filter((ref) => ref.deref() !== undefined).length;
    expect(alive).toBeLessThan(10);
    host.remove();
  }, 60_000);
});
