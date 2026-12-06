/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render } from "../../src/render";
import { update } from "../../src/update/update";
import { when } from "../../src/when";
import "../../src";

/**
 * when() blocks, regions and views register no FinalizationRegistry entry:
 * their registries hold WeakRefs that update() prunes (and, for when(),
 * track()'s amortized sweep between passes). See gc-collectability.test.ts,
 * region-gc.test.ts and track-without-update-gc.test.ts for the collection
 * side.
 */
describe("marker registries without finalizers", () => {
  let container: HTMLDivElement;
  let register: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
    register = vi.spyOn(FinalizationRegistry.prototype, "register");
  });

  afterEach(() => register.mockRestore());

  it("when(), region() and into() never call FinalizationRegistry#register", () => {
    let on = true;
    render(
      div(
        div({ id: "host" }, region({ id: "fin", empty: p("empty") })),
        when(() => on, into("fin", span("view")), when(() => !on, b("nested"))).else(i("off")),
      ),
      container,
    );
    on = false;
    update();
    expect(container.querySelector("#host")!.textContent).toBe("empty");
    on = true;
    update();

    expect(container.querySelector("#host")!.textContent).toBe("view");
    expect(register).not.toHaveBeenCalled();
  });
});
