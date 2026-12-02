/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { createListRuntime } from "../../src/list/runtime";
import { update } from "../../src/update/update";
import "../../src";

/**
 * The row-template patch pass stops reading sibling pointers after an
 * element's last node-producing slot (TemplateNode.lastNode). Cloned rows
 * (every row past the first) must still patch every text and child, wherever
 * the non-node slots (attribute objects, nulls, on()) sit around them.
 */
describe("list() row template — patch walk stops at the last child node", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  it("patches every node when non-node slots trail, lead and interleave", () => {
    let items = [{ id: 1, label: "a" }, { id: 2, label: "b" }, { id: 3, label: "c" }];
    const clicks: number[] = [];
    const runtime = createListRuntime(
      () => items,
      (it: { id: number; label: string }) =>
        li(
          null,
          String(it.id),
          { title: `t${it.id}` },
          span(() => it.label, null, { className: "s" }),
          em(), // no child nodes at all
          b({ id: `b${it.id}` }, "x", i(String(it.id)), on("click", () => { clicks.push(it.id); })),
          { lang: "en" },
          null,
        ),
      container as never,
      0,
    );
    const html = (it: { id: number; label: string }) =>
      `<li title="t${it.id}" lang="en">${it.id}<span class="s">${it.label}</span><em></em><b id="b${it.id}">x<i>${it.id}</i></b></li>`;
    const rows = () => Array.from(container.querySelectorAll("li"), (el) => el.outerHTML);
    expect(rows()).toEqual(items.map(html));

    items[2]!.label = "changed";
    items = [...items, { id: 4, label: "d" }];
    update();
    expect(rows()).toEqual(items.map(html));

    for (const el of container.querySelectorAll("b")) el.click();
    expect(clicks).toEqual([1, 2, 3, 4]);
    // Still cloning: a wrong walk would have failed the patch and deactivated the template.
    expect(runtime.template).toBeTruthy();

    // Removed rows release their handlers.
    const removed = Array.from(container.querySelectorAll("b"));
    items = [];
    update();
    for (const el of removed) el.click();
    expect(clicks).toEqual([1, 2, 3, 4]);
  });
});
