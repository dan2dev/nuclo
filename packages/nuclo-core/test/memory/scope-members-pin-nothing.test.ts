/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { it, expect } from "vitest";
import "../../src";

/**
 * A root's member sets keep their members until a pass of that root drops
 * them, so they must hold nothing but WeakRefs: a set that held a member's
 * entry (and its resolver) would keep alive whatever the resolver reaches —
 * here the removed row itself — for as long as no update(id) names the root.
 */
const hasGc = typeof globalThis.gc === "function";
const itGc = hasGc ? it : it.skip;

async function collectGarbage(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    globalThis.gc!();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

let items = [1, 2, 3];

// Own frame, so no local pins the rows.
function build(): { root: Element; texts: WeakRef<Node>[] } {
  const root = render(div(scope("keeper"), ul(list(() => items, (item) => {
    let row: unknown;
    // The resolver reaches its own row, as a label reading a sibling input would.
    return li((parent: unknown) => { row = parent; }, () => `${item}${row ? "" : "?"}`);
  })))) as unknown as Element;
  // childNodes, not querySelectorAll(): jsdom's selector cache pins what it matched.
  const rows = Array.from((root.firstChild as Element).childNodes).filter((n) => n.nodeType === 1);
  return { root, texts: rows.map((row) => new WeakRef(row.firstChild!)) };
}

itGc("rows nuclo removed from under a live root are collected even if their resolvers reach the row", async () => {
  const { root, texts } = build();
  expect(texts.length).toBe(3);
  update("keeper"); // files the row texts under the root
  items = [];
  update(); // a bare pass removes the rows; the root's sets still list them
  await collectGarbage();
  expect(texts.filter((text) => text.deref() !== undefined).length).toBe(0);
  root.remove();
}, 30_000);
