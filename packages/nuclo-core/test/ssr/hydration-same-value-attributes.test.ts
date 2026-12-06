/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { render, hydrate, forceUpdate } from "../../src/render";
import { renderToString } from "../../src/ssr/render-to-string";
import "../../src";

/**
 * A claim re-applies every attribute modifier of the element it reuses.
 * Setting src again, even to the same value, reloads an <iframe> and restarts
 * <video>/<audio>; an equal setAttribute still queues a mutation and re-parses
 * the value. Unchanged values are left alone, changed ones still written.
 */
describe("hydrate()/forceUpdate() - attributes that already hold their value", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  function mutations(fn: () => void) {
    const observer = new MutationObserver(() => {});
    observer.observe(container, { attributes: true, subtree: true });
    fn();
    const records = observer.takeRecords().map((r) => `${(r.target as Element).localName}.${r.attributeName}`);
    observer.disconnect();
    return records;
  }

  let src = "/a.mp4";
  const App = () =>
    div(
      iframe({ src: "/embed" }),
      video({ src }),
      span({ "data-k": "1", "aria-label": "x" }, "t"),
      svgSvg({ viewBox: "0 0 10 10" }, pathSvg({ d: "M0 0L10 10" })),
    );

  beforeEach(() => {
    src = "/a.mp4";
  });

  it("hydrate() does not re-set an SSR iframe, video, SVG or data attribute", () => {
    container.innerHTML = renderToString(App);
    expect(mutations(() => hydrate(App, container))).toEqual([]);
    expect(container.querySelector("video")!.getAttribute("src")).toBe("/a.mp4");
  });

  it("forceUpdate() leaves unchanged values alone and writes changed ones", () => {
    render(App, container);
    expect(mutations(() => forceUpdate())).toEqual([]);

    src = "/b.mp4";
    expect(mutations(() => forceUpdate())).toEqual(["video.src"]);
    expect(container.querySelector("video")!.getAttribute("src")).toBe("/b.mp4");
  });

  it("leaves an unchanged iframe srcdoc and object data alone on hydrate() and forceUpdate()", () => {
    const Embed = () => div(iframe({ srcdoc: "<p>hi</p>" }), object({ data: "/movie" }));
    container.innerHTML = renderToString(Embed);
    expect(mutations(() => hydrate(Embed, container))).toEqual([]);
    expect(mutations(() => forceUpdate())).toEqual([]);
  });

  it("an <img> src is still re-set, which re-fires its load event", () => {
    const Img = () => div(img({ src: "/i.png" }));
    container.innerHTML = renderToString(Img);
    expect(mutations(() => hydrate(Img, container))).toEqual(["img.src"]);
  });
});
