/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
/**
 * Template rows whose only handlers are `on*` attributes delegate them to one
 * capture listener per event type on the list's host. Each case asserts a
 * delegated handler behaves as the element's own handler property would.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createListRuntime, sync } from "../../src/list/runtime";
import { render, forceUpdate } from "../../src/render";
import { update } from "../../src/update/update";
import { list } from "../../src/list";
import "../../src/index";

declare const tr: ExpandedElementBuilder<"tr">;
declare const td: ExpandedElementBuilder<"td">;
declare const a: ExpandedElementBuilder<"a">;
declare const b: ExpandedElementBuilder<"b">;
declare const div: ExpandedElementBuilder<"div">;
declare const span: ExpandedElementBuilder<"span">;
declare const input: ExpandedElementBuilder<"input">;
declare const ul: ExpandedElementBuilder<"ul">;
declare const li: ExpandedElementBuilder<"li">;
declare const p: ExpandedElementBuilder<"p">;
declare const button: ExpandedElementBuilder<"button">;
declare const slot: ExpandedElementBuilder<"slot">;

interface Row {
  id: number;
  label: string;
}

const makeRows = (n: number, from = 0): Row[] => Array.from({ length: n }, (_, i) => ({ id: from + i, label: `L${from + i}` }));
const click = (el: Element) => {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true });
  el.dispatchEvent(event);
  return event;
};

let container: HTMLElement;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(() => {
  container.remove();
});

describe("template rows — delegated `on*` handlers", () => {
  it("delegates: no handler property on the row's elements, one listener on the host", () => {
    const rows = makeRows(3);
    const host = document.createElement("tbody");
    const add = vi.spyOn(host, "addEventListener");
    container.appendChild(host);
    const runtime = createListRuntime(() => rows, (row: Row) => tr(td(a({ onClick: () => {} }, row.label)), td(b({ onClick: () => {} }, "x"))), host as never, 0);
    expect(runtime.template).toBeTruthy();
    expect(Array.from(host.querySelectorAll("a, b"), (el) => (el as HTMLElement).onclick)).toEqual([null, null, null, null, null, null]);
    expect(add.mock.calls.map(([type, , capture]) => [type, capture])).toEqual([["click", true]]);
  });

  it("builds a list showing a single item like any element, and templates the rows it builds once it shows more", () => {
    const rows = makeRows(1);
    const host = container.appendChild(document.createElement("ul"));
    const add = vi.spyOn(host, "addEventListener");
    const runtime = createListRuntime(() => rows, (row: Row) => li(a({ onClick: () => {} }, row.label)), host as never, 0);
    expect(runtime.template).toBeUndefined();
    expect(typeof host.querySelector("a")!.onclick).toBe("function");
    expect(add).not.toHaveBeenCalled();
    rows.push(...makeRows(1, 1));
    sync(runtime);
    expect(runtime.template).toBeTruthy();
    expect(Array.from(host.querySelectorAll("a"), (el) => typeof el.onclick)).toEqual(["function", "object"]);
  });

  it("calls the handler with the element as this and currentTarget, and return false cancels", () => {
    const seen: [unknown, unknown, unknown, number][] = [];
    const rows = makeRows(3);
    createListRuntime(
      () => rows,
      (row: Row) =>
        tr(td(a({
          onClick(this: unknown, e: MouseEvent) {
            seen.push([this, e.currentTarget, e.target, e.eventPhase]);
            return row.id === 1 ? false : undefined;
          },
        } as ExpandedElementAttributes<"a">, span(row.label)))),
      container as never,
      0,
    );
    const anchors = Array.from(container.querySelectorAll("a"));
    const events = anchors.map((el) => click(el.firstElementChild!));
    expect(seen).toEqual(anchors.map((el) => [el, el, el.firstElementChild, Event.BUBBLING_PHASE]));
    expect(events.map((e) => e.defaultPrevented)).toEqual([false, true, false]);
    // Back to the browser's own values once the handler returned.
    expect(events[0]!.currentTarget).toBeNull();
    const direct = click(anchors[0]!);
    expect(seen.at(-1)![3]).toBe(Event.AT_TARGET);
    expect(direct.currentTarget).toBeNull();
  });

  it("runs the target's handler first, then its ancestors' in the row, then the host's own", () => {
    const log: string[] = [];
    const rows = makeRows(2);
    render(
      ul(
        { onClick: () => { log.push("host"); } },
        list(() => rows, (row: Row) => li({ onClick: () => { log.push(`li${row.id}`); } }, a({ onClick: () => { log.push(`a${row.id}`); } }, row.label))),
      ),
      container,
    );
    for (const el of Array.from(container.querySelectorAll("a"))) click(el);
    expect(log).toEqual(["a0", "li0", "host", "a1", "li1", "host"]);
  });

  it("stopPropagation() ends the row's handlers and keeps the event from the host", () => {
    const log: string[] = [];
    const rows = makeRows(2);
    render(
      ul(
        { onClick: () => { log.push("host"); } },
        list(() => rows, (row: Row) =>
          li({ onClick: () => { log.push(`li${row.id}`); } }, a({ onClick: (e: MouseEvent) => { log.push(`a${row.id}`); e.stopPropagation(); } }, row.label)),
        ),
      ),
      container,
    );
    click(container.querySelectorAll("a")[1]!);
    expect(log).toEqual(["a1"]);
    // An earlier capture listener stopping the event keeps it from the rows.
    const outer = vi.fn((e: Event) => e.stopPropagation());
    container.addEventListener("click", outer, true);
    click(container.querySelectorAll("a")[0]!);
    expect(outer).toHaveBeenCalledOnce();
    expect(log).toEqual(["a1"]);
  });

  it("reaches only the target's handler with a non-bubbling event", () => {
    const log: string[] = [];
    const rows = makeRows(2);
    createListRuntime(
      () => rows,
      (row: Row) => div({ onFocus: () => { log.push(`div${row.id}`); } }, input({ onFocus: () => { log.push(`input${row.id}`); } })),
      container as never,
      0,
    );
    const inputs = Array.from(container.querySelectorAll("input"));
    inputs[1]!.dispatchEvent(new FocusEvent("focus"));
    expect(log).toEqual(["input1"]);
    container.querySelectorAll("div")[0]!.dispatchEvent(new FocusEvent("focus"));
    expect(log).toEqual(["input1", "div0"]);
  });

  it("reports a throwing handler as the browser reports a listener's, and still runs the row's next one", () => {
    const log: string[] = [];
    const error = new Error("boom");
    const reported: unknown[] = [];
    const onError = (e: ErrorEvent) => {
      reported.push(e.error);
      e.preventDefault();
    };
    window.addEventListener("error", onError);
    try {
      const rows = makeRows(2);
      createListRuntime(
        () => rows,
        (row: Row) => li({ onClick: () => { log.push(`li${row.id}`); } }, a({ onClick: () => { throw error; } }, row.label)),
        container as never,
        0,
      );
      click(container.querySelector("a")!);
    } finally {
      window.removeEventListener("error", onError);
    }
    expect(reported).toEqual([error]);
    expect(log).toEqual(["li0"]);
  });

  it("stops at a handler that removes its own row, as the row's handlers are released", () => {
    const log: string[] = [];
    let rows = makeRows(3);
    const runtime = createListRuntime(
      () => rows,
      (row: Row) =>
        tr({ onClick: () => { log.push(`tr${row.id}`); } }, td(a({ onClick: () => { log.push(`remove${row.id}`); rows = rows.filter((r) => r !== row); sync(runtime); } }, "x"))),
      container as never,
      0,
    );
    const anchors = Array.from(container.querySelectorAll("a"));
    click(anchors[1]!);
    expect(log).toEqual(["remove1"]);
    expect(container.querySelectorAll("tr")).toHaveLength(2);
    // The removed row is off the host: nothing reaches its handlers.
    click(anchors[1]!);
    click(anchors[2]!);
    expect(log).toEqual(["remove1", "remove2"]);
  });

  it("runs each handler once after forceUpdate() rebuilds the rows in place", () => {
    const log: number[] = [];
    const rows = makeRows(3);
    const App = () => ul(list(() => rows, (row: Row) => li(a({ onClick: () => { log.push(row.id); } }, row.label))));
    render(App, container);
    forceUpdate();
    for (const el of Array.from(container.querySelectorAll("a"))) click(el);
    expect(log).toEqual([0, 1, 2]);
    // Rows added later go through the template again.
    rows.push(...makeRows(2, 3));
    update();
    log.length = 0;
    for (const el of Array.from(container.querySelectorAll("a"))) click(el);
    expect(log).toEqual([0, 1, 2, 3, 4]);
  });

  it("runs a row's handlers once when one of them calls forceUpdate()", () => {
    const log: string[] = [];
    let lang = "en";
    const App = () =>
      div(p(lang), ul(list(() => ["x", "y"], (label: string) =>
        li({ onClick: () => { log.push("li"); } }, button({ onClick: () => { log.push("button"); lang = "fr"; forceUpdate(); } }, label)))));
    render(App, container);
    click(container.querySelector("button")!);
    expect(log).toEqual(["button", "li"]);
    expect(container.querySelector("p")!.textContent).toBe("fr");
    // The handlers set aside during that event are back for the next one.
    log.length = 0;
    click(container.querySelector("button")!);
    expect(log).toEqual(["button", "li"]);
  });

  it("runs a row's handler once, after the target's own listeners, when one of those calls forceUpdate()", () => {
    const log: string[] = [];
    render(() => div(ul(list(() => ["x", "y"], (label: string) => li({ onClick: () => { log.push("li"); } }, button(label))))), container);
    container.querySelector("button")!.addEventListener("click", () => { log.push("hand"); forceUpdate(); });
    click(container.querySelector("button")!);
    expect(log).toEqual(["hand", "li"]);
  });

  it("keeps each list's handlers apart when two lists share a host", () => {
    const log: string[] = [];
    const left = makeRows(2);
    const right = makeRows(2, 10);
    render(
      div(
        list(() => left, (row: Row) => span({ onClick: () => { log.push(`left${row.id}`); } }, row.label)),
        list(() => right, (row: Row) => b({ onClick: () => { log.push(`right${row.id}`); } }, row.label)),
      ),
      container,
    );
    for (const el of Array.from(container.querySelectorAll("span, b"))) click(el);
    expect(log).toEqual(["left0", "left1", "right10", "right11"]);
  });

  it("leaves wheel and touch handlers on their own elements", () => {
    const rows = makeRows(2);
    const runtime = createListRuntime(() => rows, (row: Row) => div({ onWheel: () => {} }, row.label), container as never, 0);
    expect(runtime.template).toBeTruthy();
    expect(runtime.rowShape!.held).toBeNull();
    expect(Array.from(container.querySelectorAll("div"), (el) => typeof el.onwheel)).toEqual(["function", "function"]);
  });
});

describe("template rows — a rebuild or another dispatch during the event", () => {
  const toggleList = (log: string[], state: { dark: boolean }) =>
    ul(list(() => ["toggle", "other"], (x: string) => li({ onClick: () => { log.push(x); state.dark = !state.dark; forceUpdate(); } }, x)));

  it("runs a handler once when it calls forceUpdate() in the later of two delegating lists", () => {
    const log: string[] = [];
    const state = { dark: false };
    render(() => div(ul(list(() => ["menu", "more"], (x: string) => li({ onClick: () => { log.push(x); } }, x))), toggleList(log, state)), container);
    click(container.querySelectorAll("li")[2]!);
    expect(log).toEqual(["toggle"]);
    expect(state.dark).toBe(true);
  });

  it("runs a handler once when it calls forceUpdate() in the later of two lists on one host", () => {
    const log: string[] = [];
    render(() => div(
      list(() => ["a", "a2"], (x: string) => span({ onClick: () => { log.push(`left ${x}`); } }, x)),
      list(() => ["b", "b2"], (x: string) => b({ onClick: () => { log.push(`right ${x}`); forceUpdate(); } }, x)),
    ), container);
    click(container.querySelector("b")!);
    expect(log).toEqual(["right b"]);
  });

  it("runs a handler once when it calls forceUpdate() in an app rendered into a shadow root", () => {
    const log: string[] = [];
    const state = { dark: false };
    const root = container.attachShadow({ mode: "open" }).appendChild(document.createElement("div"));
    render(() => div(toggleList(log, state)), root);
    click(root.querySelector("li")!);
    expect(log).toEqual(["toggle"]);
    expect(state.dark).toBe(true);
  });

  it("runs each handler once when a key handler clicks and the click's handler calls forceUpdate()", () => {
    const log: string[] = [];
    let dark = false;
    render(() => div(p(() => (dark ? "dark" : "light")), ul(list(() => ["toggle", "other"], (x: string) =>
      li(button({
        onKeyDown: (e: KeyboardEvent) => {
          log.push("keydown");
          if (e.key === "Enter") (e.currentTarget as HTMLButtonElement).click();
        },
        onClick: () => { log.push("click"); dark = !dark; forceUpdate(); },
      }, x))))), container);
    container.querySelector("button")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(log).toEqual(["keydown", "click"]);
    expect(container.querySelector("p")!.textContent).toBe("dark");
  });

  it("still runs the row's next handler after an app listener between them dispatches another click", () => {
    const log: string[] = [];
    const at = (name: string) => (e: MouseEvent) => { log.push(`${name} ${e.detail}`); };
    render(() => ul(list(() => ["x", "y"], () => li({ onClick: at("li") }, span(button({ onClick: at("btn") }, "x")), b({ onClick: at("b") }, "b")))), container);
    const wrap = container.querySelector("span")!;
    const clickWith = (el: Element, detail: number) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, detail }));
    wrap.addEventListener("click", (e) => { if (e.detail === 1) clickWith(wrap.nextElementSibling!, 2); });
    clickWith(wrap.firstElementChild!, 1);
    expect(log).toEqual(["btn 1", "b 2", "li 2", "li 1"]);
  });

  it("runs the next click's handler after one that stopped the event and called forceUpdate()", () => {
    const log: string[] = [];
    render(() => ul(list(() => ["x", "y"], (x: string) => li(button({ onClick: (e: MouseEvent) => { log.push("btn"); e.stopPropagation(); forceUpdate(); } }, x)))), container);
    click(container.querySelector("button")!);
    click(container.querySelector("button")!);
    expect(log).toEqual(["btn", "btn"]);
  });

  it("runs no handler that a later rebuild dropped", async () => {
    const log: string[] = [];
    let enabled = true;
    render(() => ul(list(() => ["x", "y"], (x: string) =>
      li(button(enabled ? { onClick: (e: MouseEvent) => { log.push("run"); e.stopPropagation(); forceUpdate(); } } : {}, x)))), container);
    click(container.querySelector("button")!);
    enabled = false;
    forceUpdate();
    await new Promise((resolve) => setTimeout(resolve));
    click(container.querySelector("button")!);
    expect(log).toEqual(["run"]);
  });

  it("runs a row's handler once per click after a forceUpdate() whose render threw partway", () => {
    const log: string[] = [];
    let lang = "en";
    render(() => ul(list(() => [0, 1, 2], (n: number) => {
      if (lang === "fr" && n === 2) throw new Error("row");
      const said = lang;
      return li({ onClick: () => { log.push(`${said}:${n}`); } }, String(n));
    })), container);
    lang = "fr";
    const report = vi.spyOn(console, "error").mockImplementation(() => {});
    try { forceUpdate(); } catch { /* the row's error */ }
    report.mockRestore();
    const first = container.querySelector("li")!;
    click(first);
    click(first);
    expect(log).toEqual(["fr:0", "fr:0"]);
  });

  it("runs a handler once after a list pruned while detached is put back and rebuilt by forceUpdate()", () => {
    const log: string[] = [];
    let lang = "en";
    render(() => div(ul(list(() => [1, 2], (n: number) => {
      const said = lang;
      return li({ onClick: () => { log.push(`${said}:${n}`); } }, String(n));
    }))), container);
    const app = container.firstElementChild!;
    app.remove();
    update();
    container.appendChild(app);
    lang = "fr";
    forceUpdate();
    click(container.querySelector("li")!);
    expect(log).toEqual(["fr:1"]);
  });

  it("runs a row's handler once on the click after one that a later host listener stopped", () => {
    const log: string[] = [];
    render(ul(list(() => ["x", "y"], (x: string) => li(a({ onClick: () => { log.push("a"); } }, x)))), container);
    let block = true;
    container.firstElementChild!.addEventListener("click", (e) => { if (block) e.stopPropagation(); }, true);
    click(container.querySelector("a")!);
    block = false;
    click(container.querySelector("a")!);
    expect(log).toEqual(["a"]);
  });

  it("adds no listener above a handler that stopped the event", () => {
    render(ul(list(() => ["x", "y"], (x: string) => li({ onClick: () => {} }, a({ onClick: (e: MouseEvent) => e.stopPropagation() }, x)))), container);
    const row = container.querySelector("li")!;
    const add = vi.spyOn(row, "addEventListener");
    click(row.querySelector("a")!);
    click(row.querySelector("a")!);
    expect(add).not.toHaveBeenCalled();
  });

  it("keeps the handlers of a list built into a DocumentFragment", () => {
    const log: number[] = [];
    const items = [1, 2];
    const fragment = document.createDocumentFragment();
    list(() => items, (n: number) => li({ onClick: () => { log.push(n); } }, String(n)))(fragment as never, 0);
    const host = container.appendChild(document.createElement("ul"));
    host.appendChild(fragment);
    items.push(3);
    update();
    for (const el of Array.from(host.querySelectorAll("li"))) click(el);
    expect(log).toEqual([1, 2, 3]);
  });
});

describe("template rows — delegated handlers find their element by its place in the row", () => {
  it("keeps working when text is wrapped and a foreign element is added", () => {
    const log: string[] = [];
    const rows = makeRows(2);
    createListRuntime(
      () => rows,
      (row: Row) => tr(td(a({ onClick: () => { log.push(`a${row.id}`); } }, () => row.label)), td(b({ onClick: () => { log.push(`b${row.id}`); } }, "x"))),
      container as never,
      0,
    );
    const row = container.querySelectorAll("tr")[1]!;
    // A translation tool wraps the text; an extension adds an element of its own.
    const link = row.querySelector("a")!;
    const font = document.createElement("font");
    font.appendChild(link.firstChild!);
    link.appendChild(font);
    row.insertBefore(document.createElement("x-extension"), row.firstChild);
    click(font);
    click(row.querySelector("b")!);
    expect(log).toEqual(["a1", "b1"]);
  });

  it("routes by place: a same-tag cell moved by hand gets the handler of the place it now holds", () => {
    const log: string[] = [];
    createListRuntime(
      () => [{ id: 1 }, { id: 2 }],
      (row: { id: number }) => tr(td({ onClick: () => { log.push(`edit${row.id}`); } }, "e"), td({ onClick: () => { log.push(`delete${row.id}`); } }, "d")),
      container as never,
      0,
    );
    const row = container.querySelector("tr")!;
    const [edit, del] = [row.firstElementChild!, row.lastElementChild!];
    row.appendChild(edit);
    click(edit);
    click(del);
    expect(log).toEqual(["delete1", "edit1"]);
  });

  it("calls nothing for an element that is not where the handler's element was", () => {
    const log: string[] = [];
    const rows = makeRows(2);
    createListRuntime(
      () => rows,
      (row: Row) => tr(td(a({ onClick: () => { log.push("a"); } }, "x")), td(b({ onClick: () => { log.push("b"); } }, "y"))),
      container as never,
      0,
    );
    const row = container.querySelector("tr")!;
    // A cell inserted in front by hand: each element now sits one cell later.
    row.insertBefore(document.createElement("td"), row.firstChild);
    click(row.querySelector("a")!);
    click(row.querySelector("b")!);
    expect(log).toEqual([]);
  });
});

describe("template rows — the host listener's lifetime and lookup cost", () => {
  const captures = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.filter(([type, , capture]) => type === "click" && capture === true).length;

  it("takes the listener a stopped click left on a row off when a rebuild keeps the row", () => {
    render(() => ul(list(() => ["x", "y"], (x: string) => li(button({ onClick: () => {} }, x)))), container);
    const target = container.querySelector("button")!;
    target.addEventListener("click", (e) => { e.stopImmediatePropagation(); });
    const add = vi.spyOn(target, "addEventListener");
    const remove = vi.spyOn(target, "removeEventListener");
    click(target);
    const left = add.mock.calls.map(([, listener]) => listener);
    forceUpdate();
    const removed = remove.mock.calls.map(([, listener]) => listener);
    add.mockRestore();
    remove.mockRestore();
    expect(container.querySelector("button")).toBe(target);
    expect(left).toHaveLength(1);
    expect(removed).toContain(left[0]);
  });

  it.each([
    ["it runs the handler", 0],
    ["an app listener always stops the click first", 1],
  ])("piles no listeners up on a row element when %s", (_, stops) => {
    let ran = 0;
    render(() => ul(list(() => ["x", "y"], (x: string) => li(button({ onClick: () => { ran++; } }, x)))), container);
    const target = container.querySelector("button")!;
    if (stops) target.addEventListener("click", (e) => { e.stopImmediatePropagation(); });
    const add = vi.spyOn(target, "addEventListener");
    const remove = vi.spyOn(target, "removeEventListener");
    for (let k = 0; k < 10; k++) click(target);
    const left = add.mock.calls.length - remove.mock.calls.length;
    add.mockRestore();
    remove.mockRestore();
    expect(ran).toBe(stops ? 0 : 10);
    expect(left).toBeLessThanOrEqual(stops);
  });

  it("adds the host's listener once for a list whose first sync throws, however often it is retried", () => {
    let show = false;
    render(
      div(when(() => show, list(() => [1, 2], (n: number, i: number) => {
        if (i > 0) throw new Error("row");
        return li({ onClick: () => {} }, String(n));
      }))),
      container,
    );
    const host = container.firstElementChild!;
    const add = vi.spyOn(host, "addEventListener");
    const remove = vi.spyOn(host, "removeEventListener");
    const report = vi.spyOn(console, "error").mockImplementation(() => {});
    show = true;
    for (let k = 0; k < 3; k++) {
      try { update(); } catch { /* the row's error */ }
    }
    report.mockRestore();
    expect([captures(add), captures(remove)]).toEqual([1, 0]);
  });

  it.each([
    ["with no update()", false],
    ["with update() between", true],
  ])("keeps one listener on a host whose lists are wiped by hand and built again, %s", (_, updates) => {
    const host = container.appendChild(document.createElement("ul"));
    const add = vi.spyOn(host, "addEventListener");
    const remove = vi.spyOn(host, "removeEventListener");
    let ran = 0;
    for (let k = 0; k < 4; k++) {
      host.innerHTML = "";
      if (updates) update();
      render(list(() => ["x", "y"], (label: string) => li({ onClick: () => { ran++; } }, label)), host);
    }
    click(host.querySelector("li")!);
    expect([captures(add), captures(remove), ran]).toEqual([1, 0, 1]);
  });

  it("adds no listener when the template rejects the first row", () => {
    const host = document.createElement("ul");
    container.appendChild(host);
    const add = vi.spyOn(host, "addEventListener");
    const remove = vi.spyOn(host, "removeEventListener");
    const runtime = createListRuntime(() => [1, 2], (n: number) => li({ className: "", onClick: () => {} }, { className: () => "x" }, String(n)), host as never, 0);
    expect(runtime.template).toBeNull();
    expect([captures(add), captures(remove)]).toEqual([0, 0]);
    // The rows keep their own handlers.
    expect(typeof host.querySelector("li")!.onclick).toBe("function");
  });

  it("finds the row of a repeated event without scanning the records, and skips a foreign element", () => {
    const rows = makeRows(1000);
    let hits = 0;
    const runtime = createListRuntime(() => rows, (row: Row) => span({ onMouseOver: () => { hits++; } }, row.label), container as never, 0);
    const foreign = container.appendChild(document.createElement("p"));
    const last = foreign.previousElementSibling!;
    let reads = 0;
    runtime.records = new Proxy(runtime.records, {
      get(target, key, receiver) {
        if (typeof key === "string" && /^\d+$/.test(key)) reads++;
        return Reflect.get(target, key, receiver);
      },
    });
    const over = (el: Element) => el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    over(last);
    reads = 0;
    over(last);
    expect(reads).toBeLessThanOrEqual(2);
    reads = 0;
    over(foreign);
    expect(reads).toBe(0);
    expect(hits).toBe(2);
  });
});

describe("template rows — rows moved by hand, slotted content, an event dispatched again", () => {
  it.each([
    ["inside an element of the shadow root", true],
    ["hosted by the shadow root itself", false],
  ])("runs a row's handlers for content slotted into the row, for a list %s", (_, wrapped) => {
    const log: string[] = [];
    const root = container.attachShadow({ mode: "open" });
    const rows = list(() => ["a", "b"], (t: string) => li({ onClick: () => { log.push(`li ${t}`); } }, button({ onClick: () => { log.push(t); } }, slot({ name: t }))));
    render(wrapped ? ul(rows) : rows, root as never);
    const label = container.appendChild(document.createElement("span"));
    label.slot = "b";
    label.click();
    expect(log).toEqual(["b", "li b"]);
  });

  it("runs the handlers of an event dispatched again once, after an app listener stopped it the first time", () => {
    const log: string[] = [];
    render(() => ul(list(() => ["x", "y"], (x: string) => li({ onClick: () => { log.push("li"); } }, span(button({ onClick: () => { log.push("button"); } }, x))))), container);
    let stop = true;
    container.querySelector("span")!.addEventListener("click", (e) => { if (stop) e.stopPropagation(); });
    const target = container.querySelector("button")!;
    const event = new MouseEvent("click", { bubbles: true });
    target.dispatchEvent(event);
    stop = false;
    target.dispatchEvent(event);
    expect(log).toEqual(["button", "button", "li"]);
  });

  it("runs the rest of a row's handlers when one takes the row out by hand", () => {
    const log: string[] = [];
    render(() => ul(list(() => ["x", "y"], (x: string) => li(
      { onClick: () => { log.push("li"); } },
      button({ onClick: (e) => { log.push("button"); (e.currentTarget as Element).closest("li")!.remove(); } }, x),
    ))), container);
    click(container.querySelector("button")!);
    expect(log).toEqual(["button", "li"]);
  });

  it("keeps running the rows' handlers while app code has the list's nodes wrapped, or out and back", () => {
    const log: string[] = [];
    const host = container.appendChild(document.createElement("div"));
    render(list(() => ["x", "y"], (x: string) => p({ onClick: () => { log.push(x); } }, x)), host);
    const wrapper = document.createElement("section");
    wrapper.append(...host.childNodes);
    host.appendChild(wrapper);
    click(wrapper.querySelector("p")!);
    host.append(...wrapper.childNodes);
    wrapper.remove();
    const nodes = Array.from(host.childNodes);
    for (const node of nodes) node.remove();
    // An event of a delegated type meanwhile.
    click(host);
    host.append(...nodes);
    click(host.lastElementChild!);
    expect(log).toEqual(["x", "y"]);
  });

  it("leaves no listener on the row when a handler's forceUpdate() rebuilds the list and an app listener stops the event before the row", () => {
    render(() => ul(list(() => ["x", "y"], (x: string) => li({ onClick: () => {} }, span(button({ onClick: () => { forceUpdate(); } }, x))))), container);
    const row = container.querySelector("li")!;
    container.querySelector("span")!.addEventListener("click", (e) => { e.stopPropagation(); });
    const add = vi.spyOn(row, "addEventListener");
    const remove = vi.spyOn(row, "removeEventListener");
    click(container.querySelector("button")!);
    const left = add.mock.calls.length - remove.mock.calls.length;
    add.mockRestore();
    remove.mockRestore();
    expect(container.querySelector("li")).toBe(row);
    expect(left).toBe(0);
  });
});
