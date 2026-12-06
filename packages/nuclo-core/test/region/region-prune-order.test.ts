/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, forceUpdate } from "../../src/render";
import { update } from "../../src/update/update";
import "../../src";

/**
 * A region wiped behind nuclo's back, with or without its views. Nothing may
 * be rebuilt (or mounted) into it when one of its views goes: update() drops
 * the region before its views, and removeView() drops a wiped region it
 * meets instead of falling back to `empty` or the view underneath.
 */
describe("region() pruning when a region and its views go together", () => {
  let container: HTMLDivElement;
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => warn.mockRestore());

  /** A second root that stays in the document. */
  function liveRoot() {
    const root = document.createElement("div");
    document.body.appendChild(root);
    return root;
  }

  it("stack: does not build (or mount) `empty` into the wiped region", () => {
    let mounts = 0;
    let built = 0;
    render(
      div(
        div(
          { id: "main-host" },
          region({
            id: "wipe1",
            type: "stack",
            empty: div({ id: "none", onMount: () => { mounts++; } }, () => { built++; return "e"; }),
          }),
        ),
        into("wipe1", span({ id: "page" }, "page")),
      ),
      container,
    );
    const builtBefore = built;
    const mountsBefore = mounts;

    container.innerHTML = "";
    update();

    expect({ mounts: mounts - mountsBefore, built: built - builtBefore }).toEqual({ mounts: 0, built: 0 });
  });

  it("latest: does not rebuild the view underneath, which lives on elsewhere, into the wiped region", () => {
    let mounts = 0;
    render(div(into("wipe2", div({ id: "under", onMount: () => { mounts++; } }, "under"))), liveRoot());
    render(div(div({ id: "main-host" }, region({ id: "wipe2" })), into("wipe2", div({ id: "top" }, "top"))), container);
    const before = mounts;

    container.innerHTML = "";
    update();

    expect(mounts - before).toBe(0);
  });

  it("does not build `empty` into a wiped region whose id a duplicate took over", () => {
    let mounts = 0;
    let built = 0;
    render(
      div(
        div(region({ id: "wipe3", empty: div({ onMount: () => { mounts++; } }, () => { built++; return "e"; }) })),
        into("wipe3", span("page")),
      ),
      container,
    );
    // A second region under the same id: the registry now points at it.
    render(div(region({ id: "wipe3" })), liveRoot());
    const before = { mounts, built };

    container.innerHTML = "";
    update();

    expect({ mounts: mounts - before.mounts, built: built - before.built }).toEqual({ mounts: 0, built: 0 });
  });

  it("does not build `empty` into a wiped region when its view leaves before any update()", () => {
    let mounts = 0;
    let built = 0;
    render(div(region({ id: "wipe4", empty: div({ onMount: () => { mounts++; } }, () => { built++; return "e"; }) })), container);
    let show = true;
    render(() => div(show ? into("wipe4", span("page")) : null), liveRoot());
    const before = { mounts, built };

    container.innerHTML = "";
    show = false;
    forceUpdate();

    expect({ mounts: mounts - before.mounts, built: built - before.built }).toEqual({ mounts: 0, built: 0 });
  });
});

/**
 * A region whose view leaves during the very cleanup that removes the region
 * (both under one when()) must not rebuild `empty` or the view underneath on
 * the detached subtree: nothing would ever mount or destroy it.
 */
describe("region() removed together with its view by one cleanup", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("does not build `empty`", () => {
    const log: string[] = [];
    let open = true;
    render(
      div(
        p({ onMount() { log.push("p-mount"); } }),
        when(() => open, div(
          into("tear1", span("view")),
          region({ id: "tear1", empty: b({ onMount: () => { log.push("empty-mount"); }, onDestroy: () => { log.push("empty-destroy"); } }, "e") }),
        )),
      ),
      container,
    );
    update();
    open = false;
    update();
    expect(log).toEqual(["p-mount"]);
  });

  it("does not build the view underneath", () => {
    const log: string[] = [];
    let open = true;
    render(
      div(
        p({ onMount() { log.push("p-mount"); } }),
        into("tear2", section({ onMount: () => { log.push("under-mount"); }, onDestroy: () => { log.push("under-destroy"); } }, "under")),
        when(() => open, div(into("tear2", span("top")), region({ id: "tear2" }))),
      ),
      container,
    );
    update();
    open = false;
    update();
    expect(log).toEqual(["p-mount"]);
  });
});

/**
 * A view taken out by a removal walk that leaves its region with nothing: the
 * region is rebuilt once the walk is over, if it is still there by then.
 */
describe("region() whose last view leaves during a removal elsewhere", () => {
  let container: HTMLDivElement;
  let open: boolean;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
    open = true;
  });

  // An onMount anywhere makes removals walk snapshots of the trees they remove.
  const hooked = () => p({ onMount() {} });

  it("shows `empty` in a region outside the removed tree", () => {
    const log: string[] = [];
    render(
      div(
        hooked(),
        div({ id: "host" }, region({ id: "out1", empty: b({ onMount: () => { log.push("empty-mount"); } }, "e") })),
        when(() => open, div(into("out1", span("view")))),
      ),
      container,
    );
    log.length = 0;
    open = false;
    update();
    expect(container.querySelector("#host")!.textContent).toBe("e");
    expect(log).toEqual(["empty-mount"]);
  });

  it("latest: shows the view underneath again", () => {
    render(
      div(
        hooked(),
        div({ id: "host" }, region({ id: "out2", type: "latest" })),
        into("out2", section("under")),
        when(() => open, div(into("out2", span("top")))),
      ),
      container,
    );
    expect(container.querySelector("#host")!.textContent).toBe("top");
    open = false;
    update();
    expect(container.querySelector("#host")!.textContent).toBe("under");
  });

  it("latest: keeps a view an onDestroy added meanwhile on top", () => {
    const live = container.appendChild(document.createElement("div"));
    render(
      div(
        hooked(),
        div({ id: "host" }, region({ id: "late", type: "latest" })),
        into("late", section("under")),
        when(() => open, div(into("late", span("top")), span({ onDestroy: () => { render(into("late", em("late")), live); } }))),
      ),
      container,
    );
    open = false;
    update();
    expect(container.querySelector("#host")!.textContent).toBe("late");
  });

  it("shows `empty` in a region an onDestroy moves out of the removed tree first", () => {
    const keep = document.createElement("div");
    render(
      div(
        hooked(),
        when(() => open, div(
          into("moved", span("view")),
          span({ onDestroy: () => { keep.appendChild(container.querySelector("#rhost")!); } }),
          div(div({ id: "rhost" }, region({ id: "moved", empty: "empty" }))),
        )),
      ),
      container,
    );
    container.appendChild(keep);
    open = false;
    update();
    expect(keep.querySelector("#rhost")!.textContent).toBe("empty");
  });

  it("tears down rows that each empty their own region without a scan per row", () => {
    const rows = 100;
    render(
      div(
        hooked(),
        when(() => open, div(...Array.from({ length: rows }, (_, k) => div(into(`row${k}`, span("v")), region({ id: `row${k}` }))))),
      ),
      container,
    );
    const contains = vi.spyOn(Node.prototype, "contains");
    open = false;
    update();
    const calls = contains.mock.calls.length;
    contains.mockRestore();
    expect(calls).toBeLessThan(rows);
  });
});
