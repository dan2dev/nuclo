/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { render, hydrate, forceUpdate } from "../../src/render";
import { renderToString } from "../../src/ssr/render-to-string";
import "../../src";

/**
 * hydrate() may run again over a tree that is already live (HMR, an island
 * re-mounting). Every pass re-applies the modifiers, so each claim detaches
 * the previous pass's listeners first, and lifecycle hooks re-applied to an
 * element that is already mounted are dropped.
 */
describe("hydrate() repeated over a live tree", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("on() and event attributes fire once per event, lifecycle hooks once per lifetime", () => {
    const counts = { click: 0, attr: 0, mount: 0, onMount: 0, destroy: 0, onDestroy: 0, cleanup: 0 };
    const App = () => div(
      button(
        "x",
        on("click", () => { counts.click++; }),
        on("mount", () => { counts.onMount++; }),
        on("destroy", () => { counts.onDestroy++; }),
        {
          onClick: () => { counts.attr++; },
          onMount: () => { counts.mount++; return () => { counts.cleanup++; }; },
          onDestroy: () => { counts.destroy++; },
        },
      ),
    );
    render(App, container);
    const btn = container.firstElementChild!.firstElementChild as HTMLButtonElement;
    for (let i = 0; i < 5; i++) hydrate(App, container);
    expect(container.firstElementChild!.firstElementChild).toBe(btn);

    btn.click();
    expect(counts.click).toBe(1);
    expect(counts.attr).toBe(1);
    expect(counts.mount).toBe(1);
    expect(counts.onMount).toBe(1);

    forceUpdate(() => div(), container); // the button leaves through nuclo
    expect(counts.destroy).toBe(1);
    expect(counts.onDestroy).toBe(1);
    expect(counts.cleanup).toBe(1);
  });

  it("the listener of the latest pass is the one attached", () => {
    const calls: number[] = [];
    const App = (pass: number) => () => div(button("x", on("click", () => { calls.push(pass); })));
    render(App(0), container);
    hydrate(App(1), container);
    hydrate(App(2), container);
    (container.firstElementChild!.firstElementChild as HTMLButtonElement).click();
    expect(calls).toEqual([2]);
  });

  it("a listener the new tree no longer declares is gone", () => {
    let clicks = 0;
    render(() => div(button("x", on("click", () => { clicks++; }))), container);
    hydrate(() => div(button("x")), container);
    (container.firstElementChild!.firstElementChild as HTMLButtonElement).click();
    expect(clicks).toBe(0);
  });

  it("the first hydrate() of server markup still registers and fires mount/destroy once", () => {
    const counts = { click: 0, mount: 0, onMount: 0, destroy: 0, onDestroy: 0 };
    let mountedConnected = false;
    const App = () => div(
      button(
        "x",
        on("click", () => { counts.click++; }),
        on("mount", (el) => { counts.onMount++; mountedConnected = el.isConnected; }),
        on("destroy", () => { counts.onDestroy++; }),
        { onMount: () => { counts.mount++; }, onDestroy: () => { counts.destroy++; } },
      ),
    );
    container.innerHTML = renderToString(App);
    const btn = container.firstElementChild!.firstElementChild as HTMLButtonElement;
    hydrate(App, container);
    expect(container.firstElementChild!.firstElementChild).toBe(btn);
    expect(counts.mount).toBe(1);
    expect(counts.onMount).toBe(1);
    expect(mountedConnected).toBe(true);

    hydrate(App, container); // again, now over a mounted tree
    expect(counts.mount).toBe(1);
    expect(counts.onMount).toBe(1);
    btn.click();
    expect(counts.click).toBe(1);

    forceUpdate(() => div(), container);
    expect(counts.destroy).toBe(1);
    expect(counts.onDestroy).toBe(1);
  });

  it("an element a later pass builds fresh still mounts", () => {
    let mounts = 0;
    render(() => div(span("a")), container);
    hydrate(() => div(span("a"), p({ onMount: () => { mounts++; } }, "new")), container);
    expect(mounts).toBe(1);
    hydrate(() => div(span("a"), p({ onMount: () => { mounts++; } }, "new")), container);
    expect(mounts).toBe(1);
  });

  it("repeated forceUpdate() keeps one listener too", () => {
    let clicks = 0;
    const App = () => div(button("x", on("click", () => { clicks++; }), { onClick: () => { clicks += 10; } }));
    render(App, container);
    for (let i = 0; i < 5; i++) forceUpdate();
    (container.firstElementChild!.firstElementChild as HTMLButtonElement).click();
    expect(clicks).toBe(11);
  });
});
