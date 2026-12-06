/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render } from "../../src/render";
import { reactiveTextNodesByNode } from "../../src/update/registry";
import { hasActiveLifecycleRegistrations } from "../../src/element/lifecycle";
import "../../src";

/**
 * Region markers and view anchors carry lifecycle disposers, but those only
 * touch region content: they must not switch every cleanup walk into its
 * snapshot mode. Element hooks still do. The tests share the module's counts,
 * so their order matters.
 */
function texts(root: Node): Text[] {
  const out: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n as Text);
  return out;
}

describe("region markers and the cleanup snapshot mode", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("a live region/into alone does not force snapshot cleanup", () => {
    const c = document.createElement("div");
    document.body.appendChild(c);
    expect(hasActiveLifecycleRegistrations()).toBe(false);
    render(div(div(region({ id: "m" })), into("m", span("x"))), c);
    expect(hasActiveLifecycleRegistrations()).toBe(false);
  });

  for (const type of ["stack", "latest"] as const) {
    it(`a view anchor before its region in the same host (${type}): every later node is still cleaned`, () => {
      const c = document.createElement("div");
      document.body.appendChild(c);
      let open = true;
      const host = render(
        div(
          when(() => open,
            div({ id: "h" },
              into("mw-" + type, span({ id: "v" }, () => "view")),
              region({ id: "mw-" + type, type, empty: p(() => "empty") }),
              span({ id: "after" }, () => "after"),
              into("mw-" + type, b(() => "v2")),
            ),
          ),
        ),
        c,
      ) as HTMLElement;
      const reactive = texts(host).filter((t) => reactiveTextNodesByNode.get(t));
      expect(reactive.length).toBeGreaterThan(1);
      // The sibling walk (no snapshot) is the one under test.
      expect(hasActiveLifecycleRegistrations()).toBe(false);

      open = false;
      update();

      expect(host.querySelector("#h")).toBeNull();
      expect(reactive.filter((t) => reactiveTextNodesByNode.get(t)).map((t) => t.data)).toEqual([]);
    });
  }

  it("an element hook still switches to snapshot mode until it is disposed", () => {
    const c = document.createElement("div");
    document.body.appendChild(c);
    let open = true;
    let destroyed = 0;
    render(div(when(() => open, p({ onDestroy: () => { destroyed++; } }, "x"))), c);
    expect(hasActiveLifecycleRegistrations()).toBe(true);

    open = false;
    update();
    expect(destroyed).toBe(1);
    expect(hasActiveLifecycleRegistrations()).toBe(false);
  });
});
