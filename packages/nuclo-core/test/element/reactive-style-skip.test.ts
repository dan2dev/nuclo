/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
/**
 * A reactive style writes nothing on an update() that resolves the same
 * properties, with the same values, in the same order as the last one it
 * wrote — and writes all of them again, in order, on any difference.
 *
 * "Wrote nothing" is observed by changing the inline style from outside
 * between updates: a property the pass skipped keeps the outside value.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { createListRuntime } from "../../src/list/runtime";
import { render, update } from "../../src";

declare const div: ExpandedElementBuilder<"div">;

let container: HTMLElement;
const first = () => container.querySelector("div")!;

beforeEach(() => {
  document.body.innerHTML = "";
  container = document.createElement("section");
  document.body.appendChild(container);
});

describe("reactive style — unchanged passes write nothing", () => {
  it("skips an update() that resolves the same style", () => {
    const state = { color: "red", width: "1px" };
    render(div({ style: () => ({ color: state.color, width: state.width }) }), container);
    expect(first().style.color).toBe("red");

    first().style.color = "green";
    update();
    expect(first().style.color).toBe("green");
  });

  it("writes every property again, in order, when one value changes", () => {
    const state = { color: "red", width: "1px" };
    render(div({ style: () => ({ color: state.color, width: state.width }) }), container);

    first().style.width = "9px";
    state.color = "blue";
    update();
    expect(first().style.color).toBe("blue");
    expect(first().style.width).toBe("1px");

    // …and that pass is the new baseline.
    first().style.width = "9px";
    update();
    expect(first().style.width).toBe("9px");
  });

  it("keeps a later longhand over its shorthand when only the shorthand changes", () => {
    const state = { margin: "1px" };
    render(div({ style: () => ({ margin: state.margin, marginTop: "5px" }) }), container);
    state.margin = "2px";
    update();
    expect(first().style.marginTop).toBe("5px");
    expect(first().style.marginBottom).toBe("2px");
  });

  it("treats a different set, or a different order, of properties as a change", () => {
    let styles: Record<string, string> = { color: "red", width: "1px" };
    render(div({ style: () => styles }), container);

    // Fewer properties, the ones left unchanged.
    first().style.color = "green";
    styles = { color: "red" };
    update();
    expect(first().style.color).toBe("red");

    // More properties.
    first().style.color = "green";
    styles = { color: "red", width: "1px" };
    update();
    expect(first().style.color).toBe("red");

    // The same ones in another order.
    first().style.width = "9px";
    styles = { width: "1px", color: "red" };
    update();
    expect(first().style.width).toBe("1px");
  });

  it("still applies a style object mutated in place", () => {
    const styles = { color: "red" };
    render(div({ style: () => styles }), container);
    styles.color = "blue";
    update();
    expect(first().style.color).toBe("blue");
  });

  it("writes nothing for a null pass, and nothing when the same style comes back", () => {
    let on = true;
    render(div({ style: () => (on ? { color: "red" } : null) }), container);
    on = false;
    update();
    expect(first().style.color).toBe("red");

    first().style.color = "green";
    on = true;
    update();
    expect(first().style.color).toBe("green");
  });

  it("does the same for list() template rows, the first included", () => {
    const rows = [{ color: "red" }, { color: "red" }, { color: "red" }];
    const runtime = createListRuntime(() => rows, (row: { color: string }) => div({ style: () => ({ color: row.color }) }), container as never, 0);
    expect(runtime.template).toBeTruthy();
    const els = Array.from(container.querySelectorAll("div"));

    for (const el of els) el.style.color = "green";
    rows[1]!.color = "blue";
    update();
    expect(els.map((el) => el.style.color)).toEqual(["green", "blue", "green"]);
  });
});
