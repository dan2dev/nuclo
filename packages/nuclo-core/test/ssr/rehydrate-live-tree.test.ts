/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
/**
 * hydrate() run again over a live tree (HMR, islands re-mounting). Content
 * nuclo built itself carries no `<!-- text-N -->` markers, and every claimed
 * node may still hold the previous build's resolvers. Both must converge on
 * what a single build of the same state gives.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { hydrate, render, forceUpdate } from "../../src/render";
import { update } from "../../src/update/update";
import { renderToString } from "../../src/ssr";
import { when } from "../../src/when";
import { region, into } from "../../src/region";
import "../../src";

let c: HTMLElement;
beforeEach(() => {
  document.body.textContent = "";
  c = document.body.appendChild(document.createElement("div"));
});

const textNodes = (el: Element) => Array.from(el.childNodes).filter((n) => n.nodeType === 3).length;

describe("hydrate() again over content a hydrate() built fresh", () => {
  it("claims a region view the server did not render", () => {
    const log: string[] = [];
    const App = (views: string[]) =>
      div(
        div({ id: "host" }, region({ id: "r" })),
        ...views.map((v) =>
          into("r", section({ id: v }, v, " ", b("x"), input({ id: "in" }), button({ onClick: () => log.push("click") }, "go"))),
        ),
      );
    c.innerHTML = renderToString(App([]));
    hydrate(() => App(["a"]), c);
    const field = c.querySelector("#in") as HTMLInputElement;
    const go = c.querySelector("button");
    field.value = "typed";

    hydrate(() => App(["a"]), c);
    (c.querySelector("button") as HTMLElement).click();

    expect(c.querySelector("#in")).toBe(field);
    expect(field.value).toBe("typed");
    expect(c.querySelector("button")).toBe(go);
    expect(log).toEqual(["click"]);
    expect(c.querySelector("#a")!.textContent).toBe("a xgo");
  });

  it("keeps a region view's whitespace text single", () => {
    const App = (views: string[]) =>
      div(
        div({ id: "host" }, region({ id: "s", type: "stack" })),
        ...views.map((v) => into("s", section({ id: v }, b(v), " ", span("tail"), input()))),
      );
    c.innerHTML = renderToString(App([]));
    for (let k = 0; k < 3; k++) hydrate(() => App(["a"]), c);
    const view = c.querySelector("#a")!;
    expect(view.textContent).toBe("a tail");
    expect(textNodes(view)).toBe(1);
  });

  it("claims an into() view a claimed when() branch adds", () => {
    const App = (view: boolean) =>
      div(
        when(() => true, "z", view ? into("n", em("view", " ", () => "t", input({ id: "vin" }))) : null),
        div({ id: "nhost" }, region({ id: "n" })),
      );
    c.innerHTML = renderToString(App(false));
    hydrate(() => App(true), c);
    const field = c.querySelector("#vin") as HTMLInputElement;
    field.value = "typed";

    hydrate(() => App(true), c);

    expect(c.querySelector("#vin")).toBe(field);
    expect(field.value).toBe("typed");
    expect(c.querySelector("em")!.textContent).toBe("view t");
  });

  it("claims a when() branch the server did not render", () => {
    const App = (on: boolean) => div(when(() => on, section({ id: "w" }, b("x"), " ", span("tail"), input({ id: "win" }))));
    c.innerHTML = renderToString(App(false));
    hydrate(() => App(true), c);
    const field = c.querySelector("#win") as HTMLInputElement;
    field.value = "typed";

    hydrate(() => App(true), c);

    expect(c.querySelector("#win")).toBe(field);
    expect(field.value).toBe("typed");
    const branch = c.querySelector("#w")!;
    expect(branch.textContent).toBe("x tail");
    expect(textNodes(branch)).toBe(1);
  });
});

describe("a claimed element starts over with the new build's resolvers", () => {
  let on = false;
  beforeEach(() => {
    on = false;
  });
  // A class a modifier writes between a static and a reactive className.
  const Marked = () => div({ className: "a" }, (el: HTMLElement) => { el.classList.add("m"); }, { className: () => (on ? "x" : "y") });

  it("render() then hydrate() keeps the class a modifier wrote", () => {
    const el = render(Marked, c) as HTMLElement;
    hydrate(Marked, c);
    expect(el.className).toBe("a m y");
    on = true;
    update();
    expect(el.className).toBe("a m x");
  });

  it("hydrate() twice over server output keeps it", () => {
    c.innerHTML = renderToString(Marked);
    const el = hydrate(Marked, c) as HTMLElement;
    hydrate(Marked, c);
    expect(el.className).toBe("a m y");
    on = true;
    update();
    expect(el.className).toBe("a m x");
  });

  it.each([
    ["a when() modifier", () => div({ className: "card" }, when(() => true, (el: HTMLElement) => { el.classList.add("open"); }), { className: () => (on ? "x" : "y") })],
    ["a class attribute", () => div({ className: "a" }, { class: "k" } as never, { className: () => (on ? "x" : "y") })],
  ])("hydrate() over a live tree with %s gives the class a fresh build gives", (_, App) => {
    const el = render(App, c) as HTMLElement;
    hydrate(App, c);
    expect(el.className).toBe((render(App(), document.createElement("div")) as HTMLElement).className);
  });

  it("a className reactive in the previous build and static now stays static", () => {
    const store = { dynamic: true, cls: "one" };
    const App = () => div(span({ id: "s" }, { className: "base" }, store.dynamic ? { className: () => store.cls } : { className: "static" }));
    c.innerHTML = renderToString(App);
    hydrate(App, c);
    store.dynamic = false;
    hydrate(App, c);
    store.cls = "two";
    update();
    expect(c.querySelector("#s")!.className).toBe("base static");
  });

  it("a text reactive in the previous build and static now stays static", () => {
    const store = { dynamic: true, text: "one" };
    const App = () => div({ id: "t" }, store.dynamic ? () => store.text : "fixed");
    c.innerHTML = renderToString(App);
    hydrate(App, c);
    store.dynamic = false;
    hydrate(App, c);
    store.text = "two";
    update();
    expect(c.querySelector("#t")!.textContent).toBe("fixed");
  });

  it("an element render() built while serializing keeps its class when forceUpdate() claims it", () => {
    renderToString(() => div(() => { render(Marked, c); }));
    const el = c.firstElementChild as HTMLElement;
    expect(el.className).toBe("a m y");
    forceUpdate();
    expect(el.className).toBe("a m y");
  });
});
