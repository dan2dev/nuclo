/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
/**
 * Edge cases for on() event modifiers inside list() row templates (SLOT_EVENT).
 *
 * Cloned rows replay each marked on() modifier on the clone instead of
 * building the row from scratch. Every case below asserts the clone behaves
 * exactly like a normally built row: same listeners, same order, same
 * options, same error handling, same removal — and that the template never
 * double-attaches, leaks listeners onto the skeleton, or keeps a listener on
 * a clone it abandoned.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createListRuntime, sync } from "../../src/list/runtime";
import { on, removeAllListeners } from "../../src/element/events";
import { render } from "../../src/render";
import { update } from "../../src/update/update";
import { list } from "../../src/list";
import "../../src/index";

declare const tr: ExpandedElementBuilder<"tr">;
declare const td: ExpandedElementBuilder<"td">;
declare const a: ExpandedElementBuilder<"a">;
declare const b: ExpandedElementBuilder<"b">;
declare const p: ExpandedElementBuilder<"p">;
declare const div: ExpandedElementBuilder<"div">;
declare const span: ExpandedElementBuilder<"span">;
declare const ul: ExpandedElementBuilder<"ul">;
declare const li: ExpandedElementBuilder<"li">;
declare const when: (condition: () => boolean, ...content: unknown[]) => NodeModFn<ElementTagName>;

interface Row {
  id: number;
  label: string;
}

const makeRows = (n: number, from = 0): Row[] => Array.from({ length: n }, (_, i) => ({ id: from + i, label: `L${from + i}` }));
const click = (el: Element, init: MouseEventInit = {}) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, ...init }));

let container: HTMLElement;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(() => {
  container.remove();
});

describe("SLOT_EVENT — listener shapes on clones", () => {
  it("replays several on() modifiers of different types on the same element", () => {
    const log: string[] = [];
    const rows = makeRows(4);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) =>
        span(
          on("click", () => { log.push(`click:${row.id}`); }),
          on("mouseover", () => { log.push(`over:${row.id}`); }),
          on<"row:ping", CustomEvent<string>>("row:ping", (e) => { log.push(`ping:${row.id}:${e.detail}`); }),
          row.label,
        ),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();

    const spans = container.querySelectorAll("span");
    click(spans[3]!);
    spans[2]!.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    spans[1]!.dispatchEvent(new CustomEvent("row:ping", { detail: "hi" }));
    expect(log).toEqual(["click:3", "over:2", "ping:1:hi"]);
  });

  it("keeps registration order for several on() listeners of the same type", () => {
    const log: string[] = [];
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) =>
        span(
          on("click", () => { log.push(`first:${row.id}`); }),
          on("click", () => { log.push(`second:${row.id}`); }),
          on("click", () => { log.push(`third:${row.id}`); }),
        ),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    for (const el of Array.from(container.querySelectorAll("span"))) click(el);
    expect(log).toEqual([
      "first:0", "second:0", "third:0",
      "first:1", "second:1", "third:1",
      "first:2", "second:2", "third:2",
    ]);
  });

  it("replays listeners on deeply nested descendants of the clone", () => {
    const log: number[] = [];
    const rows = makeRows(5);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => div(p(span(b(on("click", () => { log.push(row.id); }), row.label)))),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    const bold = container.querySelectorAll("b");
    click(bold[4]!);
    click(bold[0]!);
    click(bold[2]!);
    expect(log).toEqual([4, 0, 2]);
  });

  it("bubbles from a child listener to the row root listener, like the normal build", () => {
    const log: string[] = [];
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) =>
        tr(
          on("click", () => { log.push(`row:${row.id}`); }),
          td(a(on("click", () => { log.push(`link:${row.id}`); }), row.label)),
        ),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    const anchors = container.querySelectorAll("a");
    click(anchors[0]!); // first row: built normally
    click(anchors[2]!); // clone
    expect(log).toEqual(["link:0", "row:0", "link:2", "row:2"]);
  });

  it("lets a child stopPropagation() shield the row root on clones exactly as on the first row", () => {
    const log: string[] = [];
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) =>
        tr(
          on("click", () => { log.push(`row:${row.id}`); }),
          td(a(on("click", (e) => { e.stopPropagation(); log.push(`link:${row.id}`); }), row.label)),
        ),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    const anchors = container.querySelectorAll("a");
    click(anchors[0]!);
    click(anchors[1]!);
    expect(log).toEqual(["link:0", "link:1"]);
  });

  it("honors passive listeners on clones (preventDefault is ignored) like on the first row", () => {
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) =>
        div(
          span(on("click", (e) => { e.preventDefault(); }, { passive: true }), `passive-${row.id}`),
          b(on("click", (e) => { e.preventDefault(); }), `active-${row.id}`),
        ),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    const passive = Array.from(container.querySelectorAll("span"));
    const active = Array.from(container.querySelectorAll("b"));
    const prevented = (el: Element) => {
      const event = new MouseEvent("click", { bubbles: true, cancelable: true });
      el.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(passive.map(prevented)).toEqual([false, false, false]);
    expect(active.map(prevented)).toEqual([true, true, true]);
  });

  it("passes capture=true given as a boolean option to clones", () => {
    const log: string[] = [];
    const rows = makeRows(2);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) =>
        div(
          on("click", () => { log.push(`capture:${row.id}`); }, true),
          span(on("click", () => { log.push(`target:${row.id}`); }), row.label),
        ),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    click(container.querySelectorAll("span")[1]!);
    expect(log).toEqual(["capture:1", "target:1"]);
  });
});

describe("SLOT_EVENT — no double attachment, no stray listeners", () => {
  it("fires each row's handler exactly once per click — first row included", () => {
    const handler = vi.fn();
    const rows = makeRows(6);
    const runtime = createListRuntime(() => rows, (row: Row) => span(on("click", () => handler(row.id)), row.label), container as never, 0);
    expect(runtime.template).toBeTruthy();
    for (const el of Array.from(container.querySelectorAll("span"))) click(el);
    expect(handler.mock.calls.map((c) => c[0])).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("keeps the skeleton listener-free", () => {
    const handler = vi.fn();
    const rows = makeRows(3);
    const runtime = createListRuntime(() => rows, (row: Row) => span(on("click", handler), row.label), container as never, 0);
    const skeleton = runtime.template!.skeleton;
    click(skeleton);
    expect(handler).not.toHaveBeenCalled();
    // Clones built later from that same skeleton get exactly one listener each.
    click(container.querySelectorAll("span")[2]!);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("does not leave a listener on a clone abandoned after its event slot was replayed", () => {
    const handler = vi.fn();
    const rows = makeRows(4);
    const runtime = createListRuntime(
      () => rows,
      // Row 2's child tag differs: the clone gets its listener replayed, then
      // the child slot mismatches and the row is rebuilt normally.
      (row: Row) => div(on("click", () => handler(row.id)), row.id === 2 ? p(row.label) : span(row.label)),
      container as never,
      0,
    );
    expect(runtime.template).toBeNull();
    const divs = Array.from(container.children);
    expect(divs.map((d) => d.firstElementChild!.tagName)).toEqual(["SPAN", "SPAN", "P", "SPAN"]);
    for (const el of divs) click(el);
    expect(handler.mock.calls.map((c) => c[0])).toEqual([0, 1, 2, 3]);
  });

  it("keeps listeners on rows cloned before the template was deactivated", () => {
    const log: number[] = [];
    let rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => (row.id >= 100 ? p(on("click", () => { log.push(row.id); }), row.label) : span(on("click", () => { log.push(row.id); }), row.label)),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();

    rows = [...rows, ...makeRows(2, 100)];
    sync(runtime);
    expect(runtime.template).toBeNull();

    for (const el of Array.from(container.children)) click(el);
    expect(log).toEqual([0, 1, 2, 100, 101]);
  });

  it("gives rows re-created after a clear fresh listeners from the retained template", () => {
    const log: string[] = [];
    let rows = makeRows(3);
    let generation = "a";
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => span(on("click", () => { log.push(`${generation}:${row.id}`); }), row.label),
      container as never,
      0,
    );
    const template = runtime.template;
    expect(template).toBeTruthy();

    rows = [];
    sync(runtime);
    generation = "b";
    rows = makeRows(3, 10);
    sync(runtime);

    expect(runtime.template).toBe(template);
    for (const el of Array.from(container.querySelectorAll("span"))) click(el);
    expect(log).toEqual(["b:10", "b:11", "b:12"]);
  });

  it("releases `on*` attribute handlers and on() listeners of every template row on a bulk clear", () => {
    const log: string[] = [];
    let rows = makeRows(4);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) =>
        tr(
          td(a({ onClick: () => { log.push(`attr:${row.id}`); } }, row.label)),
          td(a(on("click", () => { log.push(`on:${row.id}`); }), "x")),
        ),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    // Both the normally built first row and the clones.
    const retained = Array.from(container.querySelectorAll("tr"));
    expect(retained).toHaveLength(4);
    for (const el of Array.from(container.querySelectorAll("a"))) click(el);
    expect(log).toHaveLength(8);
    log.length = 0;

    rows = [];
    sync(runtime);
    expect(container.querySelectorAll("tr")).toHaveLength(0);
    for (const row of retained) {
      expect((row.querySelectorAll("a")[0] as HTMLAnchorElement).onclick).toBeNull();
      for (const el of Array.from(row.querySelectorAll("a"))) click(el);
    }
    expect(log).toEqual([]);
  });

  it("removeAllListeners() on one clone detaches only that row's listeners", () => {
    const log: string[] = [];
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) =>
        span(
          on("click", () => { log.push(`click:${row.id}`); }),
          on("keydown", () => { log.push(`key:${row.id}`); }),
          row.label,
        ),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    const spans = Array.from(container.querySelectorAll("span"));
    removeAllListeners(spans[1] as HTMLElement);

    for (const el of spans) click(el);
    for (const el of spans) el.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true }));
    expect(log).toEqual(["click:0", "click:2", "key:0", "key:2"]);
  });
});

describe("SLOT_EVENT — errors and heterogeneous slot values", () => {
  it("logs a throwing clone handler without affecting other listeners or rows", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const log: string[] = [];
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) =>
        span(
          on("click", () => { if (row.id === 1) throw new Error(`boom ${row.id}`); log.push(`a:${row.id}`); }),
          on("click", () => { log.push(`b:${row.id}`); }),
        ),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    for (const el of Array.from(container.querySelectorAll("span"))) click(el);
    expect(log).toEqual(["a:0", "b:0", "b:1", "a:2", "b:2"]);
    expect(errors).toHaveBeenCalled();
    expect(String(errors.mock.calls[0]?.[0])).toContain("click");
  });

  it("falls back when a later row puts a plain NodeModFn in an event slot — and still applies it", () => {
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) =>
        span(
          row.id === 2
            ? (parent: ExpandedElement<"span">) => { (parent as unknown as HTMLElement).setAttribute("data-plain", "yes"); }
            : on("click", () => undefined),
          row.label,
        ),
      container as never,
      0,
    );
    expect(runtime.template).toBeNull();
    const spans = container.querySelectorAll("span");
    expect(spans[2]!.getAttribute("data-plain")).toBe("yes");
    expect(spans[1]!.hasAttribute("data-plain")).toBe(false);
  });

  it("falls back when a later row puts on(\"mount\") in an event slot — and the mount still fires", () => {
    const mounted: number[] = [];
    const clicks: number[] = [];
    const rows = makeRows(3);
    render(
      ul(list(() => rows, (row: Row) =>
        li(
          row.id === 1 ? on("mount", () => { mounted.push(row.id); }) : on("click", () => { clicks.push(row.id); }),
          row.label,
        ))),
      container,
    );
    expect(mounted).toEqual([1]);
    for (const el of Array.from(container.querySelectorAll("li"))) click(el);
    expect(clicks).toEqual([0, 2]);
  });

  it("falls back when a later row replaces the event slot with static text", () => {
    const clicks: number[] = [];
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => span(row.id === 1 ? "text-instead" : on("click", () => { clicks.push(row.id); }), row.label),
      container as never,
      0,
    );
    expect(runtime.template).toBeNull();
    const spans = Array.from(container.querySelectorAll("span"));
    expect(spans.map((s) => s.textContent)).toEqual(["L0", "text-insteadL1", "L2"]);
    for (const el of spans) click(el);
    expect(clicks).toEqual([0, 2]);
  });

  it("falls back when on(\"mount\") sits in a nested child of an otherwise supported row", () => {
    const rows = makeRows(2);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => div(on("click", () => undefined), span(on("mount", () => undefined), row.label)),
      container as never,
      0,
    );
    expect(runtime.template).toBeNull();
    expect(Array.from(container.querySelectorAll("span"), (s) => s.textContent)).toEqual(["L0", "L1"]);
  });
});

describe("SLOT_EVENT — through render()/update()", () => {
  it("binds listeners on rows appended by update() and after reorders", () => {
    const log: number[] = [];
    let rows = makeRows(2);
    render(ul(list(() => rows, (row: Row) => li(on("click", () => { log.push(row.id); }), row.label))), container);

    rows = [...rows, ...makeRows(3, 10)];
    update();
    rows = [...rows].reverse();
    update();

    const items = Array.from(container.querySelectorAll("li"));
    expect(items.map((el) => el.textContent)).toEqual(["L12", "L11", "L10", "L1", "L0"]);
    for (const el of items) click(el);
    expect(log).toEqual([12, 11, 10, 1, 0]);
  });
});

/**
 * Lowercase native handler properties (`onclick`) are rejected by the public
 * types but accepted from untyped JavaScript, where the normal build treats
 * them as handlers only when the element has that property. Template rows
 * must match: such rows are cloned, and every other lowercase `on…` key keeps
 * the normal build.
 */
describe("ATTR_EVENT — lowercase native handler properties", () => {
  type Attrs = ExpandedElementAttributes<"a">;

  it("clones rows whose handler is a lowercase native property, one handler per row", () => {
    const log: number[] = [];
    const rows = makeRows(4);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => tr(td(a({ onclick: () => { log.push(row.id); } } as unknown as Attrs, () => row.label))),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    const anchors = Array.from(container.querySelectorAll("a"));
    expect(anchors.map((el) => el.textContent)).toEqual(["L0", "L1", "L2", "L3"]);
    for (const el of anchors) click(el);
    expect(log).toEqual([0, 1, 2, 3]);
  });

  it("releases lowercase handlers of every row on a bulk clear", () => {
    const log: number[] = [];
    let rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => tr(td(a({ onclick: () => { log.push(row.id); } } as unknown as Attrs, row.label))),
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    const retained = Array.from(container.querySelectorAll("a"));
    rows = [];
    sync(runtime);
    for (const el of retained) {
      expect(el.onclick).toBeNull();
      click(el);
    }
    expect(log).toEqual([]);
  });

  it("falls back when a later row has no function in the handler slot", () => {
    const log: number[] = [];
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => a({ onclick: row.id === 1 ? null : () => { log.push(row.id); } } as unknown as Attrs, row.label),
      container as never,
      0,
    );
    expect(runtime.template).toBeNull();
    for (const el of Array.from(container.querySelectorAll("a"))) click(el);
    expect(log).toEqual([0, 2]);
  });

  it("builds rows normally when a lowercase on… key is not a property of the element", () => {
    const rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => span({ once: () => row.label } as unknown as ExpandedElementAttributes<"span">, "x"),
      container as never,
      0,
    );
    expect(runtime.template).toBeNull();
    // A reactive attribute, exactly as outside a list.
    expect(Array.from(container.querySelectorAll("span"), (el) => el.getAttribute("once"))).toEqual(["L0", "L1", "L2"]);
    rows[1]!.label = "changed";
    update();
    expect(container.querySelectorAll("span")[1]!.getAttribute("once")).toBe("changed");
  });

  it("builds rows normally for onMount in a nested child, and the mount still fires", () => {
    const mounted: number[] = [];
    let rows: Row[] = [];
    render(ul(list(() => rows, (row: Row) => li(span({ onMount: () => { mounted.push(row.id); } }, row.label)))), container);
    rows = makeRows(3);
    update();
    expect(mounted).toEqual([0, 1, 2]);
  });
});

describe("template rows — an ancestor removes the whole list", () => {
  // Template rows hold their `on*` handlers as plain properties, with no
  // listener record for the cleanup walk to find: the list releases them
  // when the walk reaches its marker.
  type Attrs = ExpandedElementAttributes<ElementTagName>;
  const HANDLERS: [string, (fn: () => void) => Attrs][] = [
    ["onclick", (fn) => ({ onclick: fn }) as unknown as Attrs],
    ["onClick", (fn) => ({ onClick: fn }) as unknown as Attrs],
  ];

  for (const [name, attrs] of HANDLERS) {
    it(`releases ${name} handlers of every row when a when() around the list closes`, () => {
      const log: number[] = [];
      const rows = makeRows(4);
      let open = true;
      render(div(when(() => open, ul(list(() => rows, (row: Row) => li(a(attrs(() => { log.push(row.id); }), row.label)))))), container);
      const anchors = Array.from(container.querySelectorAll("a"));
      for (const el of anchors) click(el);
      expect(log).toEqual([0, 1, 2, 3]);

      open = false;
      update();
      expect(container.querySelector("ul")).toBeNull();
      for (const el of anchors) click(el);
      expect(log).toEqual([0, 1, 2, 3]);
      expect(anchors.map((el) => el.onclick)).toEqual([null, null, null, null]);

      // Rows built when it opens again have handlers of their own.
      open = true;
      update();
      for (const el of Array.from(container.querySelectorAll("a"))) click(el);
      expect(log).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
    });
  }

  it("releases handlers on the row element itself and in nested children", () => {
    const log: string[] = [];
    const rows = makeRows(3);
    let open = true;
    render(
      div(when(() => open, ul(list(() => rows, (row: Row) =>
        li({ onclick: () => { log.push(`row:${row.id}`); } } as unknown as Attrs, span(b({ onclick: () => { log.push(`b:${row.id}`); } } as unknown as Attrs, row.label))),
      )))),
      container,
    );
    const cells = Array.from(container.querySelectorAll("b"));
    open = false;
    update();
    for (const el of cells) click(el);
    expect(log).toEqual([]);
  });

  it("releases handlers of a list nested in a row of another list", () => {
    const log: number[] = [];
    let groups = [{ id: 0, rows: makeRows(2) }, { id: 1, rows: makeRows(2, 10) }];
    render(
      div(list(() => groups, (group: { id: number; rows: Row[] }) =>
        ul(list(() => group.rows, (row: Row) => li(a({ onclick: () => { log.push(row.id); } } as unknown as Attrs, row.label)))),
      )),
      container,
    );
    const anchors = Array.from(container.querySelectorAll("a"));
    groups = [groups[1]!];
    update();
    for (const el of anchors) click(el);
    // The first group left; the second is still on the page.
    expect(log).toEqual([10, 11]);
  });

  it("releases handlers of a list inside a when() block of a template row", () => {
    const log: number[] = [];
    const outer = [{ id: 0, open: true, rows: makeRows(2) }, { id: 1, open: true, rows: makeRows(2, 10) }];
    render(
      div(list(() => outer, (item: { id: number; open: boolean; rows: Row[] }) =>
        div(when(() => item.open, ul(list(() => item.rows, (row: Row) => li(a({ onclick: () => { log.push(row.id); } } as unknown as Attrs, row.label)))))),
      )),
      container,
    );
    const anchors = Array.from(container.querySelectorAll("a"));
    outer[0]!.open = false;
    update();
    for (const el of anchors) click(el);
    expect(log).toEqual([10, 11]);
    // …and when the outer row itself leaves.
    log.length = 0;
    outer.pop();
    update();
    for (const el of anchors) click(el);
    expect(log).toEqual([]);
  });

  it("leaves a list's rows alone when a sibling subtree is removed", () => {
    const log: number[] = [];
    const rows = makeRows(2);
    let open = true;
    render(
      div(when(() => open, p("gone")), ul(list(() => rows, (row: Row) => li(a({ onclick: () => { log.push(row.id); } } as unknown as Attrs, row.label)))),
      ),
      container,
    );
    open = false;
    update();
    for (const el of Array.from(container.querySelectorAll("a"))) click(el);
    expect(log).toEqual([0, 1]);
  });
});

describe("template rows — handlers kept with the row's leaves", () => {
  // A row keeps its own `on*` handlers after its leaves, in slot order: the
  // host's listener calls them from there, and the row's elements hold none.
  type Attrs = ExpandedElementAttributes<ElementTagName>;
  const handler = (fn: () => void) => ({ onclick: fn }) as unknown as Attrs;

  it("keeps each row's handlers in slot order, on the first row and on clones", () => {
    const rows = makeRows(3);
    const fns = rows.map(() => ({ row() {}, aClick() {}, aOver() {}, bClick() {} }));
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => {
        const own = fns[row.id]!;
        return tr(handler(own.row), td(a(handler(own.aClick), { onmouseover: own.aOver } as unknown as Attrs, () => row.label)), td(b(handler(own.bClick))));
      },
      container as never,
      0,
    );
    expect(runtime.template).toBeTruthy();
    expect(runtime.records).toHaveLength(3);
    for (const [i, record] of runtime.records.entries()) {
      // One reactive text leaf, then the handlers: the row's, the link's
      // two, the <b>'s.
      const held = record.dyn!.slice(4);
      const own = fns[i]!;
      expect(held).toHaveLength(4);
      [own.row, own.aClick, own.aOver, own.bClick].forEach((fn, k) => expect(held[k]).toBe(fn));
    }
  });

  it("releases every handler on a bulk clear, a single removal and a replace", () => {
    const log: string[] = [];
    let rows = makeRows(4);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => tr(handler(() => { log.push(`row${row.id}`); }), td(a(handler(() => { log.push(`a${row.id}`); }), () => row.label))),
      container as never,
      0,
    );
    const anchors = () => Array.from(container.querySelectorAll("a"));
    const first = anchors();

    rows = rows.filter((row) => row.id !== 1);
    sync(runtime);
    click(first[1]!);
    expect(log).toEqual([]);
    expect([first[1]!.onclick, first[1]!.parentElement!.parentElement!.onclick]).toEqual([null, null]);

    rows = makeRows(2, 10);
    sync(runtime);
    for (const el of first) click(el);
    expect(log).toEqual([]);

    const second = anchors();
    rows = [];
    sync(runtime);
    for (const el of second) click(el);
    expect(log).toEqual([]);
    expect(second.map((el) => el.onclick)).toEqual([null, null]);
  });

  it("releases a handler whose row was rearranged by hand", () => {
    const log: number[] = [];
    let rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) => tr(td("x"), td(a(handler(() => { log.push(row.id); }), row.label))),
      container as never,
      0,
    );
    const anchors = Array.from(container.querySelectorAll("a"));
    // The first cell is gone and the link sits somewhere else in the row.
    const row = container.querySelectorAll("tr")[1]!;
    row.firstElementChild!.remove();
    row.appendChild(anchors[1]!);

    rows = [];
    sync(runtime);
    for (const el of anchors) click(el);
    expect(log).toEqual([]);
    expect(anchors.map((el) => el.onclick)).toEqual([null, null, null]);
  });

  it("keeps no element when the row has an on() listener or a when() block", () => {
    const noop = () => {};
    const withOn = createListRuntime(() => makeRows(2), (row: Row) => tr(td(a(handler(noop), on("click", noop), row.label))), container as never, 0);
    const withWhen = createListRuntime(() => makeRows(2), (row: Row) => tr(td(a(handler(noop), row.label)), td(when(() => true, span("on")))), container as never, 1);
    for (const runtime of [withOn, withWhen]) {
      expect(runtime.template).toBeTruthy();
      expect(runtime.records.every((record) => record.dyn!.length === 0)).toBe(true);
    }
  });
});
