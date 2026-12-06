/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { render, hydrate, forceUpdate } from "../../src/render";
import { renderToString } from "../../src/ssr";
import "../../src";

const strip = (html: string) => html.replace(/<!--[\s\S]*?-->/g, "");

describe("forceUpdate(App(), parent) - where the walk starts", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("leaves foreign elements before the root alone", () => {
    const container = document.createElement("div");
    container.innerHTML = "<header>foreign</header>";
    document.body.appendChild(container);
    let label = "a";
    const App = () => div({ className: "app" }, label);

    const first = render(App(), container);
    label = "b";
    const again = forceUpdate(App(), container);

    expect(again).toBe(first);
    expect(container.innerHTML).toBe('<header>foreign</header><div class="app">b</div>');
  });

  it("keeps a <script> in the default parent and does not duplicate the app", () => {
    document.body.innerHTML = "<script>/* page */</script>";
    const App = () => main("x");

    const first = render(App());
    const again = forceUpdate(App());

    expect(again).toBe(first);
    expect(Array.from(document.body.children, (el) => el.localName)).toEqual(["script", "main"]);
  });

  it("replaces a hydrated root whose tag changed in place, not a later element with that tag", () => {
    const container = document.body.appendChild(document.createElement("div"));
    const App = (compact: boolean) => (compact ? section({ id: "root" }, "compact") : div({ id: "root" }, "full"));
    container.innerHTML = renderToString(App(false)) + '<section id="foreign">foreign</section>';
    hydrate(() => App(false), container);

    forceUpdate(App(true), container);

    expect(strip(container.innerHTML)).toBe('<section id="root">compact</section><section id="foreign">foreign</section>');
  });

  it("replaces a root whose tag changed in place past a foreign element, and finds the new one", () => {
    const container = document.body.appendChild(document.createElement("div"));
    container.innerHTML = "<header>foreign</header>";
    const App = (compact: boolean) => (compact ? section("compact") : div("full"));
    render(App(false), container);

    forceUpdate(App(true), container);
    expect(strip(container.innerHTML)).toBe("<header>foreign</header><section>compact</section>");
    forceUpdate(App(false), container);
    expect(strip(container.innerHTML)).toBe("<header>foreign</header><div>full</div>");
  });

  it("of two roots in one parent, rebuilds the one with the root's tag", () => {
    const container = document.body.appendChild(document.createElement("div"));
    let label = "a";
    const top = render(header("top"), container);
    const first = render(main(() => label), container);
    label = "b";

    expect(forceUpdate(main(label), container)).toBe(first);
    expect(Array.from(container.children)).toEqual([top, first]);
    expect(container.textContent).toBe("topb");
  });

  it("rebuilds the hydrated island, not another island that has the new root's tag", () => {
    const container = document.body.appendChild(document.createElement("div"));
    const log: string[] = [];
    const Island = (name: string, compact: boolean) =>
      compact
        ? article({ id: name }, `${name} compact`, button({ onClick: () => log.push(`${name}-a`) }, "b"))
        : section({ id: name }, `${name} full`, button({ onClick: () => log.push(`${name}-s`) }, "b"));
    container.innerHTML = renderToString(Island("A", false)) + renderToString(Island("B", true));
    hydrate(Island("A", false), container);

    forceUpdate(Island("A", true), container);
    container.querySelectorAll("button").forEach((el) => el.click());

    expect(Array.from(container.children, (el) => `${el.localName}#${el.id}`)).toEqual(["article#A", "article#B"]);
    expect(log).toEqual(["A-a"]);
  });
  it("rebuilds a when() root in place when another render() root follows it in the parent", () => {
    const lang = { hello: "Hello" };
    let clicks = 0;
    const App = () => when(() => true, main(h1(lang.hello), button({ onClick: () => { clicks++; } }, "go")));
    render(App, document.body);
    render(() => div({ id: "toasts" }), document.body);
    lang.hello = "Hallo";
    forceUpdate(App(), document.body);
    expect(document.body.querySelectorAll("main").length).toBe(1);
    expect(document.querySelector("h1")!.textContent).toBe("Hallo");
    expect(document.getElementById("toasts")).not.toBeNull();
    document.body.querySelectorAll("button").forEach((el) => el.click());
    expect(clicks).toBe(1);
  });

  it("takes a NodeModFn that renders no root node, in hydrate() and forceUpdate()", () => {
    const container = document.body.appendChild(document.createElement("div"));
    const island = (parent: Element) => { parent.appendChild(document.createTextNode("island")); };
    expect(() => hydrate(island as never, container)).not.toThrow();
    expect(() => forceUpdate(island as never, container)).not.toThrow();
    expect(() => hydrate((() => null) as never, container)).not.toThrow();
  });
});

describe("bare forceUpdate() - root registry", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("drops a root that left the document, clearing its component slot", () => {
    let calls = 0;
    const root = render(() => {
      calls++;
      return div("x");
    }, container) as HTMLElement;
    const slot = Object.getOwnPropertySymbols(root).find((s) => s.description === "nuclo.component")!;
    const component = () => (root as unknown as Record<symbol, unknown>)[slot];
    expect(typeof component()).toBe("function");

    container.remove();
    forceUpdate();
    expect(component()).toBeUndefined();

    document.body.appendChild(container);
    forceUpdate();
    expect(calls).toBe(1);
  });

  it("keeps rebuilding a root whose tag changed", () => {
    let tag: "div" | "section" = "div";
    let calls = 0;
    const App = () => {
      calls++;
      return tag === "div" ? div("a") : section("b");
    };
    render(App, container);
    tag = "section";
    forceUpdate();
    expect(container.firstElementChild!.localName).toBe("section");
    expect(container.textContent).toBe("b");

    forceUpdate();
    expect(calls).toBe(3);
    expect(container.children).toHaveLength(1);
  });

  it("keeps every root when an onMount render()s another one mid-pass", () => {
    const second = document.createElement("div");
    document.body.appendChild(second);
    let withChild = false;
    let appCalls = 0;
    let innerCalls = 0;
    const Inner = () => {
      innerCalls++;
      return span("inner");
    };
    const App = () => {
      appCalls++;
      return div(withChild ? p({ onMount: () => { render(Inner, second); } }, "child") : "empty");
    };

    render(App, container);
    withChild = true;
    forceUpdate(); // the <p> is fresh: its onMount registers Inner during the pass
    expect(innerCalls).toBeGreaterThanOrEqual(1);

    const app = appCalls;
    const inner = innerCalls;
    forceUpdate();
    expect(appCalls).toBe(app + 1);
    expect(innerCalls).toBe(inner + 1);
    expect(second.textContent).toBe("inner");
  });

  it("a nested bare forceUpdate() from an onMount mid-pass loses no root", () => {
    const hosts = [0, 1, 2].map(() => document.body.appendChild(document.createElement("div")));
    const calls = [0, 0, 0];
    let fresh = false;
    let nested = false;
    hosts.forEach((host, i) => render(() => {
      calls[i]++;
      if (i > 0) return div("x");
      // A fresh <section> mounts during the pass; its onMount runs forceUpdate() once.
      return div(fresh ? section({ onMount: () => { if (!nested) { nested = true; forceUpdate(); } } }, "s") : p("p"));
    }, host));

    fresh = true;
    forceUpdate();
    calls.fill(0);
    forceUpdate();
    expect(calls).toEqual([1, 1, 1]);
  });

  it("many short-lived roots: survivors are still rebuilt after the registry sweeps", () => {
    const keep: HTMLElement[] = [];
    let label = "a";
    for (let i = 0; i < 40; i++) {
      const host = document.createElement("div");
      document.body.appendChild(host);
      render(() => span(label), host);
      if (i % 4 === 0) keep.push(host);
      else host.remove();
    }
    label = "b";
    forceUpdate();
    for (const host of keep) expect(host.textContent).toBe("b");
  });
});
