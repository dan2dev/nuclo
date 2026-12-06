/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { hydrate, render, forceUpdate } from "../../src/render";
import { update } from "../../src/update/update";
import { renderToString } from "../../src/ssr/render-to-string";
import "../../src";

/**
 * Content a region builds fresh while a pass is hydrating (a view the server
 * did not have, `empty` content) is plain client content: it must not claim
 * the nodes that follow the region in its host, which belong to whatever
 * comes after it.
 */
describe("region() content built fresh mid-hydration", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("a client-only view does not take the region host's later sibling", () => {
    const app = (pages: number[]) => () =>
      div(
        ul(list(() => pages, (n) => into("main", section({ id: `page-${n}` }, `page ${n}`)))),
        div({ id: "main-host" }, region({ id: "main" }), section({ id: "footer" }, "footer")),
      );
    container.innerHTML = renderToString(app([0])());
    const footer = container.querySelector("#footer");

    hydrate(app([0, 1]), container);

    const host = container.querySelector("#main-host")!;
    expect([...host.children].map((c) => c.id)).toEqual(["page-1", "footer"]);
    expect(container.querySelector("#footer")).toBe(footer);
    expect(footer!.textContent).toBe("footer");
  });

  it("forceUpdate() adding a view to a live region keeps the host's later sibling", () => {
    let show = false;
    const App = () =>
      div(
        { id: "host" },
        region({ id: "fs" }),
        show ? into("fs", section({ id: "page" }, "page")) : null,
        section({ id: "footer" }, "footer"),
      );
    render(App, container);
    const footer = container.querySelector("#footer");

    show = true;
    forceUpdate();

    expect(container.querySelector("#footer")).toBe(footer);
    expect(container.querySelector("#page")).not.toBe(footer);
    expect([...container.querySelector("#host")!.children].map((c) => c.id)).toEqual(["page", "footer"]);
  });

  it("`empty` content a forceUpdate() brings back is built once, as plain client content", () => {
    let show = true;
    const App = () =>
      div(
        div({ id: "views" }, show ? into("fe", section({ id: "page" }, "page")) : null),
        div({ id: "host" }, region({ id: "fe", empty: section({ id: "none" }, "none") }), section({ id: "footer" }, "footer")),
      );
    render(App, container);
    const footer = container.querySelector("#footer");

    show = false;
    forceUpdate();

    expect(container.querySelector("#none")!.innerHTML).toBe("none");
    expect(container.querySelector("#footer")).toBe(footer);
    expect([...container.querySelector("#host")!.children].map((c) => c.id)).toEqual(["none", "footer"]);

    show = true;
    forceUpdate();
    update();
    expect([...container.querySelector("#host")!.children].map((c) => c.id)).toEqual(["page", "footer"]);
  });
});
