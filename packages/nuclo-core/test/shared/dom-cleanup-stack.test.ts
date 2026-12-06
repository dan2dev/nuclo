/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render } from "../../src/render";
import { update } from "../../src/update/update";
import { when } from "../../src/when";
import { cleanupNodeTree, setMarkerRelease } from "../../src/shared/dom";
import { reactiveTextNodesByNode } from "../../src/update/registry";
import { hasActiveLifecycleRegistrations } from "../../src/element/lifecycle";
import "../../src";

/**
 * While lifecycle hooks exist, cleanupNodeTree() snapshots each level's
 * children on one shared stack before visiting them, so callbacks that
 * change the tree mid-walk cannot make it skip a node, and a walk that
 * throws leaves none of its nodes on the stack.
 */
describe("cleanupNodeTree() with lifecycle hooks", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  function texts(root: Node): Text[] {
    const out: Text[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n as Text);
    return out;
  }

  for (const type of ["stack", "latest"] as const) {
    it(`cleans every node after a view anchor whose disposer moves its siblings (${type})`, () => {
      let open = true;
      const host = render(
        div(
          when(() => open,
            // onMount: the walk below takes the snapshot path whether or not
            // region markers count as lifecycle registrations.
            div({ id: "h", onMount: () => {} },
              into(`cs-${type}`, span(() => "view")),
              region({ id: `cs-${type}`, type, empty: p(() => "empty") }),
              span({ id: "after" }, () => "after"),
              into(`cs-${type}`, b(() => "v2")),
            ),
          ),
        ),
        container,
      ) as HTMLElement;
      expect(hasActiveLifecycleRegistrations()).toBe(true);
      const reactive = texts(host).filter((t) => reactiveTextNodesByNode.get(t));
      expect(reactive.length).toBeGreaterThan(1);

      open = false;
      update();

      expect(host.querySelector("#h")).toBeNull();
      expect(reactive.filter((t) => reactiveTextNodesByNode.get(t)).map((t) => t.data)).toEqual([]);
    });
  }

  const hasGc = typeof globalThis.gc === "function";
  const itGc = hasGc ? it : it.skip;

  async function collectGarbage(): Promise<void> {
    for (let i = 0; i < 5; i++) {
      globalThis.gc!();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  /** Builds a detached tree, walks it into a throw, and keeps only WeakRefs. */
  function walkThatThrows(): WeakRef<Node>[] {
    const parent = document.createElement("div");
    const inner = document.createElement("section");
    const marker = document.createComment("m");
    setMarkerRelease(marker, () => {
      throw new Error("boom");
    });
    inner.append(document.createElement("span"), marker, document.createElement("b"));
    parent.append(inner, document.createElement("i"));
    const refs = [parent, inner, ...Array.from(inner.childNodes), ...Array.from(parent.childNodes)].map((n) => new WeakRef(n));
    expect(() => cleanupNodeTree(parent)).toThrow("boom");
    return refs;
  }

  itGc("a walk that throws midway keeps none of its nodes alive", async () => {
    render(div({ onMount: () => {} }), container);
    expect(hasActiveLifecycleRegistrations()).toBe(true);

    const refs = walkThatThrows();
    await collectGarbage();

    expect(refs.filter((ref) => ref.deref() !== undefined).length).toBe(0);
  });
});
