/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { render } from "../../src/render";
import { update } from "../../src/update/update";
import { when } from "../../src/when";
import "../../src";

/**
 * A when() block whose end marker was removed behind nuclo's back (its start
 * marker still in place): clearing up to the end marker would run on to the
 * end of the parent, so the block is dropped instead of switching.
 */
describe("when() with its end marker removed alone", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("a switch drops the block and clears nothing past it", () => {
    let on = true;
    const el = render(div(when(() => on, span("a")).else(i("b")), p({ id: "after" }, "after"), b("tail")), container) as HTMLElement;
    const end = Array.from(el.childNodes).find((n) => n.nodeType === 8 && n.textContent === "when-end")!;
    end.remove();

    on = false;
    expect(() => update()).not.toThrow();
    expect(el.innerHTML).toBe('<!--when-start-0--><span>a</span><p id="after">after</p><b>tail</b>');

    // Dropped for good: later passes leave it alone.
    on = true;
    update();
    on = false;
    update();
    expect(el.innerHTML).toBe('<!--when-start-0--><span>a</span><p id="after">after</p><b>tail</b>');
  });

  it("a block that does not switch is left as it is", () => {
    let label = "a";
    const el = render(div(when(() => true, span(() => label)), p("after")), container) as HTMLElement;
    Array.from(el.childNodes).find((n) => n.nodeType === 8 && n.textContent === "when-end")!.remove();

    label = "b";
    update();
    expect(el.innerHTML).toBe("<!--when-start-0--><span>b</span><p>after</p>");
  });
});
