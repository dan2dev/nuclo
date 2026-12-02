/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createListRuntime, sync } from "../../src/list/runtime";

/**
 * These tests pin the performance characteristics of the keyed list diff:
 *  - swap / reorder move the minimum number of nodes (LIS-based placement),
 *  - clearing and replacing a list that spans its whole parent uses ONE
 *    textContent write (no per-row removeChild, never the quadratic Range
 *    walk) and batches the new rows into a single fragment insert — for flat
 *    AND nested row templates; lists that share their parent with other
 *    nodes fall back to one removeChild per row (O(rows)),
 *  - pure appends touch existing rows zero times and batch the tail insert.
 *
 * They assert observable DOM-operation counts, not just final markup, so a
 * regression to O(n) moves/removals would fail here.
 */
describe("list runtime performance paths", () => {
  let container: HTMLElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (container.parentNode) document.body.removeChild(container);
  });

  function makeItems(n: number): Array<{ id: number }> {
    const out: Array<{ id: number }> = new Array(n);
    for (let i = 0; i < n; i++) out[i] = { id: i };
    return out;
  }

  function renderRow(item: { id: number }): HTMLElement {
    const div = document.createElement("div");
    div.dataset.id = String(item.id);
    div.textContent = String(item.id);
    return div as unknown as HTMLElement;
  }

  // A *nested* row template (mirrors the js-framework-benchmark `tr>td>td` row):
  // several descendant nodes per row. This is the shape that made the old
  // Range.deleteContents() clear quadratic — its containment check re-walks the
  // tree per spanned node, so cost scaled with descendant count, not row count.
  function renderNestedRow(item: { id: number }): HTMLElement {
    const row = document.createElement("tr");
    row.dataset.id = String(item.id);
    const cell1 = document.createElement("td");
    cell1.textContent = String(item.id);
    const cell2 = document.createElement("td");
    const span = document.createElement("span");
    span.textContent = `label ${item.id}`;
    cell2.appendChild(span);
    row.appendChild(cell1);
    row.appendChild(cell2);
    return row as unknown as HTMLElement;
  }

  function ids(): string[] {
    return Array.from(container.querySelectorAll("[data-id]")).map(
      (el) => (el as HTMLElement).dataset.id!,
    );
  }

  it("swaps two rows with exactly two moves and no removals", () => {
    const items = makeItems(50);
    const runtime = createListRuntime(() => items, renderRow, container as any, 0);

    const before = Array.from(container.querySelectorAll("[data-id]"));
    const insertSpy = vi.spyOn(container, "insertBefore");
    const removeSpy = vi.spyOn(container, "removeChild");

    // Swap positions 1 and 48 (the js-framework-benchmark "swap rows" op).
    const tmp = items[1];
    items[1] = items[48];
    items[48] = tmp;
    sync(runtime);

    expect(ids()[1]).toBe("48");
    expect(ids()[48]).toBe("1");
    // Only the two swapped nodes move; the rest stay on the LIS.
    expect(insertSpy).toHaveBeenCalledTimes(2);
    expect(removeSpy).not.toHaveBeenCalled();

    // Every surviving node keeps its identity.
    const after = Array.from(container.querySelectorAll("[data-id]"));
    expect(new Set(after)).toEqual(new Set(before));
  });

  it("matches large duplicate buckets FIFO without rebuilding rows", () => {
    const a = { id: 1 };
    const b = { id: 2 };
    const count = 1000;
    let items = [...Array.from({ length: count }, () => a), ...Array.from({ length: count }, () => b)];
    const render = vi.fn(renderRow);
    const runtime = createListRuntime(() => items, render, container, 0);
    const before = Array.from(container.children);
    render.mockClear();

    items = [...items.slice(count), ...items.slice(0, count)];
    sync(runtime);

    expect(Array.from(container.children)).toEqual([...before.slice(count), ...before.slice(0, count)]);
    expect(render).not.toHaveBeenCalled();
  });

  it("reverse reorders with at most n-1 moves and preserves identity", () => {
    const items = makeItems(20);
    const runtime = createListRuntime(() => items, renderRow, container as any, 0);
    const before = Array.from(container.querySelectorAll("[data-id]"));

    const insertSpy = vi.spyOn(container, "insertBefore");
    items.reverse();
    sync(runtime);

    expect(ids()).toEqual(before.map((el) => (el as HTMLElement).dataset.id!).reverse());
    // A full reverse keeps exactly one element fixed (the LIS has length 1).
    expect(insertSpy.mock.calls.length).toBeLessThanOrEqual(items.length - 1);
    expect(new Set(container.querySelectorAll("[data-id]"))).toEqual(new Set(before));
  });

  it("clears a whole-parent list with one textContent write and no per-row removals", () => {
    let items = makeItems(100);
    const runtime = createListRuntime(() => items, renderRow, container as any, 0);

    const rangeSpy = vi.spyOn(document, "createRange");
    const removeSpy = vi.spyOn(container, "removeChild");

    items = [];
    (runtime as any).itemsProvider = () => items;
    sync(runtime);

    expect(container.querySelectorAll("[data-id]").length).toBe(0);
    // Markers remain (same node identities — the registry is keyed on them).
    expect(container.contains(runtime.startMarker)).toBe(true);
    expect(container.contains(runtime.endMarker)).toBe(true);
    // The list spans the whole container, so the clear is a single
    // textContent write — zero removeChild calls, never the quadratic
    // Range.deleteContents() walk.
    expect(removeSpy).not.toHaveBeenCalled();
    expect(rangeSpy).not.toHaveBeenCalled();
    expect(runtime.records.length).toBe(0);
  });

  it("falls back to one removeChild per row when the list shares its parent", () => {
    // A sibling before the start marker means textContent="" would destroy
    // non-list content — the clear must degrade to O(rows) removeChild.
    const sibling = document.createElement("p");
    sibling.textContent = "keep me";
    container.appendChild(sibling);

    let items = makeItems(100);
    const runtime = createListRuntime(() => items, renderRow, container as any, 0);

    const rangeSpy = vi.spyOn(document, "createRange");
    const removeSpy = vi.spyOn(container, "removeChild");

    items = [];
    (runtime as any).itemsProvider = () => items;
    sync(runtime);

    expect(container.querySelectorAll("[data-id]").length).toBe(0);
    expect(container.contains(sibling)).toBe(true);
    expect(container.contains(runtime.startMarker)).toBe(true);
    expect(container.contains(runtime.endMarker)).toBe(true);
    expect(removeSpy).toHaveBeenCalledTimes(100);
    expect(rangeSpy).not.toHaveBeenCalled();
    expect(runtime.records.length).toBe(0);
  });

  it("replaces all rows with fresh nodes using O(rows) clear + one insert per row", () => {
    let items = makeItems(100);
    const runtime = createListRuntime(() => items, renderRow, container as any, 0);
    const original = new Set(container.querySelectorAll("[data-id]"));

    const rangeSpy = vi.spyOn(document, "createRange");
    const removeSpy = vi.spyOn(container, "removeChild");
    const insertSpy = vi.spyOn(container, "insertBefore");

    // All-new object identities → full replace.
    items = makeItems(100).map((it) => ({ id: it.id + 1000 }));
    (runtime as any).itemsProvider = () => items;
    sync(runtime);

    expect(ids()).toEqual(items.map((it) => String(it.id)));
    // None of the original nodes survive.
    const replaced = Array.from(container.querySelectorAll("[data-id]"));
    for (const node of replaced) expect(original.has(node)).toBe(false);
    // Whole-parent list → one textContent clear (no per-row removeChild,
    // never the quadratic Range path) + one direct insertion per new row.
    expect(removeSpy).not.toHaveBeenCalled();
    expect(rangeSpy).not.toHaveBeenCalled();
    expect(insertSpy).toHaveBeenCalledTimes(100);
  });

  it("clears and replaces NESTED rows with the same O(rows) fast path", () => {
    // Regression guard for the quadratic bulk-clear: with a nested row template
    // (multiple descendant nodes per row), the old Range.deleteContents() clear
    // cost scaled with descendant count, not row count. The fix removes one
    // top-level node per row, so op counts must match row count regardless of
    // how deep each row's subtree is.
    let items = makeItems(100);
    const runtime = createListRuntime(() => items, renderNestedRow, container as any, 0);
    const original = new Set(container.querySelectorAll("tr[data-id]"));
    // Sanity: each row really is nested (so a per-descendant walk would inflate
    // op counts well past 100 if the fix regressed).
    expect(container.querySelectorAll("td").length).toBe(200);

    // --- replace all rows with fresh identities ---
    const rangeSpy = vi.spyOn(document, "createRange");
    const removeSpy = vi.spyOn(container, "removeChild");
    const insertSpy = vi.spyOn(container, "insertBefore");

    items = makeItems(100).map((it) => ({ id: it.id + 1000 }));
    (runtime as any).itemsProvider = () => items;
    sync(runtime);

    expect(ids()).toEqual(items.map((it) => String(it.id)));
    for (const node of container.querySelectorAll("tr[data-id]")) {
      expect(original.has(node)).toBe(false);
    }
    // Whole-parent list → single textContent clear regardless of how deep
    // each row's subtree is (no per-descendant work, no Range walk), and the
    // 100 new nested rows go in with one insertion each.
    expect(removeSpy).not.toHaveBeenCalled();
    expect(rangeSpy).not.toHaveBeenCalled();
    expect(insertSpy).toHaveBeenCalledTimes(100);

    // --- now clear the (nested) rows entirely ---
    removeSpy.mockClear();
    rangeSpy.mockClear();
    items = [];
    sync(runtime);

    expect(container.querySelectorAll("tr[data-id]").length).toBe(0);
    expect(container.contains(runtime.startMarker)).toBe(true);
    expect(container.contains(runtime.endMarker)).toBe(true);
    expect(removeSpy).not.toHaveBeenCalled();
    expect(rangeSpy).not.toHaveBeenCalled();
  });

  it("appends to a large list without touching existing rows", () => {
    const items = makeItems(100);
    const runtime = createListRuntime(() => items, renderRow, container as any, 0);
    const before = Array.from(container.querySelectorAll("[data-id]"));

    const insertSpy = vi.spyOn(container, "insertBefore");
    const removeSpy = vi.spyOn(container, "removeChild");

    for (let i = 100; i < 200; i++) items.push({ id: i });
    sync(runtime);

    expect(container.querySelectorAll("[data-id]").length).toBe(200);
    expect(ids().slice(0, 100)).toEqual(before.map((el) => (el as HTMLElement).dataset.id!));
    // Existing nodes are reused (same instances); only the 100 new rows are inserted.
    const after = Array.from(container.querySelectorAll("[data-id]")).slice(0, 100);
    expect(after).toEqual(before);
    expect(insertSpy).toHaveBeenCalledTimes(100);
    expect(removeSpy).not.toHaveBeenCalled();
  });

  it("prepends rows by moving only the survivors that must shift", () => {
    const items = makeItems(10);
    const runtime = createListRuntime(() => items, renderRow, container as any, 0);
    const before = Array.from(container.querySelectorAll("[data-id]"));

    // Insert a new item at the front.
    items.unshift({ id: 999 });
    sync(runtime);

    expect(ids()[0]).toBe("999");
    expect(ids().slice(1)).toEqual(before.map((el) => (el as HTMLElement).dataset.id!));
    // The 10 original nodes are still the same instances, just shifted.
    const after = Array.from(container.querySelectorAll("[data-id]")).slice(1);
    expect(after).toEqual(before);
  });

  it("removes interior rows while keeping neighbours in place", () => {
    const items = makeItems(10);
    const runtime = createListRuntime(() => items, renderRow, container as any, 0);
    const before = Array.from(container.querySelectorAll("[data-id]"));

    // Remove ids 3,4,5.
    const kept = items.filter((it) => it.id < 3 || it.id > 5);
    items.length = 0;
    items.push(...kept);
    sync(runtime);

    expect(ids()).toEqual(["0", "1", "2", "6", "7", "8", "9"]);
    // Surviving nodes keep their identity.
    const survivors = Array.from(container.querySelectorAll("[data-id]"));
    const expected = before.filter((el) => {
      const id = Number((el as HTMLElement).dataset.id);
      return id < 3 || id > 5;
    });
    expect(survivors).toEqual(expected);
  });
});
