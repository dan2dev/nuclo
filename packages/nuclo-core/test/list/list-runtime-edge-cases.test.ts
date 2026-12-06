/// <reference path="../../types/index.d.ts" />
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createListRuntime, sync, updateListRuntimes } from "../../src/list/runtime";

describe("list runtime edge cases", () => {
  let container: HTMLElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    if (container.parentNode) {
      document.body.removeChild(container);
    }
  });

  describe("sync function", () => {
    it("should handle items array that hasn't changed (early return)", () => {
      const items = [1, 2, 3];
      const itemsProvider = () => items;
      const renderItem = (item: number) => {
        const div = document.createElement("div");
        div.textContent = String(item);
        return div;
      };

      const runtime = createListRuntime(itemsProvider, renderItem, container, 0);
      const initialCount = container.querySelectorAll("div").length;

      // Sync again with same items
      sync(runtime);
      expect(container.querySelectorAll("div").length).toBe(initialCount);
    });

    it("should handle parent node being null", () => {
      const items = [1, 2, 3];
      const itemsProvider = () => items;
      const renderItem = (item: number) => {
        const div = document.createElement("div");
        div.textContent = String(item);
        return div;
      };

      const runtime = createListRuntime(itemsProvider, renderItem, container, 0);
      
      // Remove markers from DOM
      container.removeChild(runtime.startMarker);
      container.removeChild(runtime.endMarker);

      // Sync should handle missing parent gracefully
      sync(runtime);
      // Should not throw
      expect(true).toBe(true);
    });

    it("should handle items that are equal but not same reference", () => {
      const items1 = [1, 2, 3];
      const items2 = [1, 2, 3];
      let currentItems = items1;
      const itemsProvider = () => currentItems;
      const renderItem = (item: number) => {
        const div = document.createElement("div");
        div.textContent = String(item);
        return div;
      };

      const runtime = createListRuntime(itemsProvider, renderItem, container, 0);
      expect(container.querySelectorAll("div").length).toBe(3);

      // Switch to different array with same values
      currentItems = items2;
      sync(runtime);

      // A new array with the same items matches the records: nothing to re-render.
      expect(container.querySelectorAll("div").length).toBe(3);
    });

    it("should handle removing all items", () => {
      let items = [1, 2, 3];
      const itemsProvider = () => items;
      const renderItem = (item: number) => {
        const div = document.createElement("div");
        div.textContent = String(item);
        return div;
      };

      const runtime = createListRuntime(itemsProvider, renderItem, container, 0);
      expect(container.querySelectorAll("div").length).toBe(3);

      items = [];
      sync(runtime);
      expect(container.querySelectorAll("div").length).toBe(0);
    });

    it("should handle inserting items at beginning", () => {
      let items = [2, 3];
      const itemsProvider = () => items;
      const renderItem = (item: number) => {
        const div = document.createElement("div");
        div.textContent = String(item);
        return div;
      };

      const runtime = createListRuntime(itemsProvider, renderItem, container, 0);
      expect(container.querySelectorAll("div").length).toBe(2);

      items = [1, 2, 3];
      sync(runtime);
      const divs = container.querySelectorAll("div");
      expect(divs.length).toBe(3);
      expect(divs[0].textContent).toBe("1");
    });

    it("should handle inserting items in middle", () => {
      let items = [1, 3];
      const itemsProvider = () => items;
      const renderItem = (item: number) => {
        const div = document.createElement("div");
        div.textContent = String(item);
        return div;
      };

      const runtime = createListRuntime(itemsProvider, renderItem, container, 0);
      expect(container.querySelectorAll("div").length).toBe(2);

      items = [1, 2, 3];
      sync(runtime);
      const divs = container.querySelectorAll("div");
      expect(divs.length).toBe(3);
      expect(divs[1].textContent).toBe("2");
    });

    it("reuses existing records for unchanged positions", () => {
      let items = [1, 2, 3];
      const itemsProvider = () => items;
      const renderItem = (item: number) => {
        const div = document.createElement("div");
        div.dataset.id = String(item);
        div.textContent = String(item);
        return div;
      };

      const runtime = createListRuntime(itemsProvider, renderItem, container, 0);
      const initial = Array.from(container.querySelectorAll("div"));
      expect(initial.map((d) => d.dataset.id)).toEqual(["1", "2", "3"]);

      const [d1, d2] = initial;
      items = [1, 2, 4];
      sync(runtime);

      const updated = Array.from(container.querySelectorAll("div"));
      expect(updated.map((d) => d.dataset.id)).toEqual(["1", "2", "4"]);
      expect(updated[0]).toBe(d1);
      expect(updated[1]).toBe(d2);
    });

    it("reorders elements by reusing available records", () => {
      let items = [1, 2, 3];
      const itemsProvider = () => items;
      const renderItem = (item: number) => {
        const div = document.createElement("div");
        div.dataset.id = String(item);
        div.textContent = String(item);
        return div;
      };

      const runtime = createListRuntime(itemsProvider, renderItem, container, 0);
      const initial = Array.from(container.querySelectorAll("div"));
      const [d1, d2, d3] = initial;

      items = [2, 1, 3];
      sync(runtime);

      const updated = Array.from(container.querySelectorAll("div"));
      expect(updated.map((d) => d.dataset.id)).toEqual(["2", "1", "3"]);
      expect(updated[0]).toBe(d2);
      expect(updated[1]).toBe(d1);
      expect(updated[2]).toBe(d3);
    });

    it("keeps extra duplicates available after stable matches", () => {
      let items = [1, 1, 2];
      const itemsProvider = () => items;
      const renderItem = (item: number) => {
        const div = document.createElement("div");
        div.dataset.id = String(item);
        return div;
      };

      const runtime = createListRuntime(itemsProvider, renderItem, container, 0);
      const initial = Array.from(container.querySelectorAll("div"));
      const [a, b] = initial;

      // The first "1" is stable and should keep its record, leaving the second "1" available.
      items = [1, 2, 1];
      sync(runtime);

      const updated = Array.from(container.querySelectorAll("div"));
      expect(updated.map((d) => d.dataset.id)).toEqual(["1", "2", "1"]);
      expect(updated[0]).toBe(a);
      expect(updated[2]).toBe(b);
    });

    it("reuses multiple duplicates without exhausting the bucket immediately", () => {
      let items = [1, 1, 2, 2];
      const itemsProvider = () => items;
      const renderItem = (item: number) => {
        const div = document.createElement("div");
        div.dataset.id = String(item);
        return div;
      };

      const runtime = createListRuntime(itemsProvider, renderItem, container, 0);
      const initial = Array.from(container.querySelectorAll("div"));

      items = [2, 2, 1, 1];
      sync(runtime);

      const updated = Array.from(container.querySelectorAll("div"));
      expect(updated.map((d) => d.dataset.id)).toEqual(["2", "2", "1", "1"]);
      // Reuses all existing nodes (order changes, but identity remains)
      expect(updated).toEqual(expect.arrayContaining(initial));
    });

    it("matches three or more displaced duplicates FIFO (first old copy → first new position)", () => {
      // The three "1"s all change position, so none is pinned and the bucket
      // for "1" must hold all three old indices at once.
      let items = [1, 1, 1, "x", "y", "z"] as Array<number | string>;
      const itemsProvider = () => items;
      const renderItem = (item: number | string) => {
        const div = document.createElement("div");
        div.dataset.id = String(item);
        return div;
      };

      const runtime = createListRuntime(itemsProvider, renderItem, container, 0);
      const [a1, a2, a3] = Array.from(container.querySelectorAll('[data-id="1"]'));

      items = ["x", "y", "z", 1, 1, 1];
      sync(runtime);

      const updated = Array.from(container.querySelectorAll("[data-id]"));
      expect(updated.map((d) => (d as HTMLElement).dataset.id)).toEqual(["x", "y", "z", "1", "1", "1"]);
      // FIFO: the duplicates keep their relative order (first old copy backs
      // the first new "1" position, and so on).
      expect(updated[3]).toBe(a1);
      expect(updated[4]).toBe(a2);
      expect(updated[5]).toBe(a3);
    });

    it("should handle renderItem returning null for specific items", () => {
      let items = [1, 2, 3];
      const itemsProvider = () => items;
      const renderItem = (item: number) => {
        if (item === 2) return null;
        const div = document.createElement("div");
        div.textContent = String(item);
        return div;
      };

      const runtime = createListRuntime(itemsProvider, renderItem, container, 0);
      expect(container.querySelectorAll("div").length).toBe(2);
      expect(container.textContent).not.toContain("2");

      // Change items while keeping a "stable" null-rendered slot to ensure the
      // runtime handles missing records without crashing.
      items = [1, 2, 4];
      sync(runtime);
      expect(container.textContent).toContain("1");
      expect(container.textContent).toContain("4");
      expect(container.textContent).not.toContain("3");
    });
  });

  describe("createListRuntime", () => {
    it("should create runtime with markers", () => {
      const items = [1, 2, 3];
      const itemsProvider = () => items;
      const renderItem = (item: number) => {
        const div = document.createElement("div");
        div.textContent = String(item);
        return div;
      };

      const runtime = createListRuntime(itemsProvider, renderItem, container, 0);
      
      expect(runtime.startMarker).toBeInstanceOf(Comment);
      expect(runtime.endMarker).toBeInstanceOf(Comment);
      expect(runtime.records.map((record) => record.item)).toEqual(items);
      // Every item got a row: the records are the snapshot, no copy is kept.
      expect(runtime.lastSyncedItems).toBeNull();
    });

    it("should append markers to host", () => {
      const items = [1];
      const itemsProvider = () => items;
      const renderItem = (item: number) => {
        const div = document.createElement("div");
        div.textContent = String(item);
        return div;
      };

      const runtime = createListRuntime(itemsProvider, renderItem, container, 0);
      
      expect(container.childNodes.length).toBeGreaterThan(0);
      expect(container.contains(runtime.startMarker)).toBe(true);
      expect(container.contains(runtime.endMarker)).toBe(true);
    });
  });

  describe("updateListRuntimes", () => {
    it("should clean up disconnected runtimes", () => {
      const items = [1, 2, 3];
      const itemsProvider = () => items;
      const renderItem = (item: number) => {
        const div = document.createElement("div");
        div.textContent = String(item);
        return div;
      };

      const runtime = createListRuntime(itemsProvider, renderItem, container, 0);
      expect(container.querySelectorAll("div").length).toBe(3);

      // Remove markers from DOM
      container.removeChild(runtime.startMarker);
      container.removeChild(runtime.endMarker);

      // Update should clean up
      updateListRuntimes();

      // Runtime should be removed from active set
      // (can't directly test, but sync won't be called)
      expect(true).toBe(true);
    });

    it("should update multiple runtimes", () => {
      const items1 = [1, 2];
      const items2 = [3, 4];
      const itemsProvider1 = () => items1;
      const itemsProvider2 = () => items2;
      const renderItem = (item: number) => {
        const div = document.createElement("div");
        div.textContent = String(item);
        return div;
      };

      const container2 = document.createElement("div");
      document.body.appendChild(container2);

      const _runtime1 = createListRuntime(itemsProvider1, renderItem, container, 0);
      const _runtime2 = createListRuntime(itemsProvider2, renderItem, container2, 0);

      expect(container.querySelectorAll("div").length).toBe(2);
      expect(container2.querySelectorAll("div").length).toBe(2);

      updateListRuntimes();

      // Both should still be updated
      expect(container.querySelectorAll("div").length).toBe(2);
      expect(container2.querySelectorAll("div").length).toBe(2);

      document.body.removeChild(container2);
    });
  });
});
