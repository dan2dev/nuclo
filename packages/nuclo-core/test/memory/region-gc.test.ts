/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { render } from "../../src/render";
import { update } from "../../src/update/update";
import { pendingViewCount } from "../../src/region/runtime";
import "../../src";

/**
 * Real GC test for the region registry.
 *
 * Regions are addressed by a string id, and a plain `Map<string, runtime>`
 * would be a permanent leak: the runtime holds its host element and every
 * view's content, so a layout that is rendered and thrown away (a route
 * change, an island re-mounting, HMR) would stay in memory for the life of the
 * page — with nothing to notice, because the id is reused and the next region
 * answers to it just fine.
 *
 * The id map therefore holds only a WeakRef to the start marker, which the DOM
 * holds strongly while the region is in the tree.
 *
 * See gc-collectability.test.ts for the querySelector() retention gotcha: node
 * references here are walked off render()'s return value, never queried, and
 * are taken inside a helper whose frame has popped before the collection runs.
 */
const hasGc = typeof globalThis.gc === "function";
const itGc = hasGc ? it : it.skip;

async function collectGarbage(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    globalThis.gc!();
    // Yield a macrotask so FinalizationRegistry callbacks can run too.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe("real GC — region registry", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  /** Renders a region with a view in it, then drops the whole tree. */
  function mountAndRemove(): WeakRef<Node>[] {
    const container = document.createElement("div");
    document.body.appendChild(container);

    const root = render(
      div(
        div({ id: "host" }, region({ id: "main", type: "stack", empty: p("empty") })),
        into("main", section({ id: "page" }, "content")),
      ),
      container,
    );

    const host = (root as unknown as Element).children[0];
    // The view's content, which region() inserted between the host's markers.
    const refs = [new WeakRef(host), new WeakRef(host.children[0])];

    container.remove();
    document.body.innerHTML = "";
    return refs;
  }

  itGc("collects a region's host and view content once the tree is dropped", async () => {
    const refs = mountAndRemove();
    await collectGarbage();

    expect(refs.map((r) => r.deref())).toEqual([undefined, undefined]);
  });

  itGc("re-registers the same id on a later tree without retaining the earlier one", async () => {
    const first = mountAndRemove();
    mountAndRemove();
    await collectGarbage();

    expect(first.map((r) => r.deref())).toEqual([undefined, undefined]);
  });

  /** Renders a view whose region never comes, then drops the whole tree. */
  function mountWaitingAndRemove(): WeakRef<Node>[] {
    const container = document.createElement("div");
    document.body.appendChild(container);

    const root = render(div(div({ id: "from" }, into("nowhere", section({ id: "page" }, "content")))), container);
    const from = (root as unknown as Element).children[0];
    // The view's anchor, and the element it was written in.
    const refs = [new WeakRef(from), new WeakRef(from.firstChild!)];

    container.remove();
    document.body.innerHTML = "";
    return refs;
  }

  itGc("lets go of the entries of trees wiped by hand when no update() runs", async () => {
    const wiped = document.body.appendChild(document.createElement("div"));
    render(div(...Array.from({ length: 100 }, (_, i) => div(region({ id: `wiped-r${i}` }), into(`wiped-w${i}`, span("x"))))), wiped);
    wiped.innerHTML = "";
    await collectGarbage();
    // A dead entry still counts as a view waiting under its id.
    expect(pendingViewCount("wiped-w0")).toBe(1);

    // Later registrations sweep what was collected, render() alone.
    const live = document.body.appendChild(document.createElement("div"));
    render(div(...Array.from({ length: 1000 }, (_, i) => region({ id: `live-r${i}` }))), live);
    expect(pendingViewCount("wiped-w0")).toBe(0);
  });

  itGc("collects a waiting view once its tree is dropped", async () => {
    const refs = mountWaitingAndRemove();
    await collectGarbage();

    expect(refs.map((r) => r.deref())).toEqual([undefined, undefined]);

    // And the region that finally arrives does not show the dead view.
    const container = document.createElement("div");
    document.body.appendChild(container);
    render(div({ id: "host" }, region({ id: "nowhere", empty: p({ id: "none" }, "empty") })), container);
    expect(container.querySelector("#page")).toBeNull();
    expect(container.querySelector("#none")).not.toBeNull();
  });

  /** A region inside a when() that is switched off, its view left waiting. */
  function mountRegionAndClose(): { refs: WeakRef<Node>[]; reopen: () => void } {
    const container = document.createElement("div");
    document.body.appendChild(container);
    let show = true;

    const root = render(
      div(
        when(() => show, div({ id: "host" }, region({ id: "main", type: "stack" }))),
        into("main", section({ id: "page" }, "content")),
      ),
      container,
    );
    const host = (root as unknown as Element).children[0];
    const refs = [new WeakRef(host), new WeakRef(host.children[0])];

    show = false;
    update();
    return {
      refs,
      reopen: () => {
        show = true;
        update();
      },
    };
  }

  itGc("collects a region removed by when(), while its view keeps waiting", async () => {
    const { refs, reopen } = mountRegionAndClose();
    await collectGarbage();

    expect(refs.map((r) => r.deref())).toEqual([undefined, undefined]);

    reopen();
    expect(document.querySelectorAll("#page").length).toBe(1);
  });

  /** A layout wiped behind nuclo's back while the view's own tree lives on. */
  function wipeLayoutUnderLiveView(): WeakRef<Node>[] {
    const layoutRoot = document.createElement("div");
    const pageRoot = document.createElement("div");
    document.body.append(layoutRoot, pageRoot);

    const layout = render(div({ id: "host" }, region({ id: "main" })), layoutRoot);
    render(div(into("main", section({ id: "page" }, "content"))), pageRoot);
    const host = layout as unknown as Element;
    const refs = [new WeakRef(host), new WeakRef(host.children[0])];

    layoutRoot.innerHTML = "";
    // The view still stands in pageRoot; update() is where nuclo notices the
    // region left the document and lets go of it.
    update();
    return refs;
  }

  itGc("lets go of a wiped layout on update() while the view that filled it lives on", async () => {
    const refs = wipeLayoutUnderLiveView();
    await collectGarbage();

    expect(refs.map((r) => r.deref())).toEqual([undefined, undefined]);
  });

  /**
   * The same, with no update() at all — a router whose pages outlive the app
   * they were placed in. The views hold the region weakly, so nothing waits
   * for nuclo to notice.
   */
  function wipeLayoutUnderLiveViews(): WeakRef<Node>[] {
    const layoutRoot = document.createElement("div");
    const pageRoot = document.createElement("div");
    document.body.append(layoutRoot, pageRoot);

    const layout = render(div({ id: "host" }, region({ id: "main", type: "stack" })), layoutRoot);
    render(div(into("main", section({ id: "a" }, "a")), into("main", section({ id: "b" }, "b"))), pageRoot);
    const host = layout as unknown as Element;
    const refs = [new WeakRef(host), new WeakRef(host.children[0]), new WeakRef(host.children[1])];

    layoutRoot.remove();
    return refs;
  }

  itGc("lets go of a wiped layout with no update() while the views that filled it live on", async () => {
    const refs = wipeLayoutUnderLiveViews();
    await collectGarbage();

    expect(refs.map((r) => r.deref())).toEqual([undefined, undefined, undefined]);

    // The next region with the id takes the orphaned views, in arrival order.
    const other = document.createElement("div");
    document.body.appendChild(other);
    const host = render(div({ id: "host" }, region({ id: "main", type: "stack" })), other) as unknown as Element;
    expect([...host.children].map((c) => c.id)).toEqual(["a", "b"]);
  });

  /** A waiting view opened and closed repeatedly: every anchor it leaves behind. */
  function churnWaitingView(): WeakRef<Node>[] {
    const container = document.createElement("div");
    document.body.appendChild(container);
    let open = false;
    const root = render(div(when(() => open, into("nowhere", span("x")))), container) as unknown as Element;
    const refs: WeakRef<Node>[] = [];
    for (let i = 0; i < 5; i++) {
      open = true;
      update();
      refs.push(new WeakRef(root.childNodes[1]));
      open = false;
      update();
    }
    return refs;
  }

  itGc("collects the anchors of a waiting view that was opened and closed", async () => {
    const refs = churnWaitingView();
    await collectGarbage();

    expect(refs.map((r) => r.deref())).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  /** A latest region: B replaces A, then B leaves and A comes back rebuilt. */
  function replaceAndRestore(): { refs: WeakRef<Node>[]; close: () => void } {
    const container = document.createElement("div");
    document.body.appendChild(container);
    let open = true;
    const root = render(
      div(
        div({ id: "host" }, region({ id: "main" })),
        into("main", section({ id: "a" }, "a")),
        when(() => open, into("main", section({ id: "b" }, "b"))),
      ),
      container,
    ) as unknown as Element;
    const host = root.children[0];
    // B is shown; A's DOM is gone already and must stay collectible.
    const refs = [new WeakRef(host.children[0])];
    return {
      refs,
      close: () => {
        open = false;
        update();
      },
    };
  }

  itGc("releases the DOM of a view a latest region replaced, and of the one that replaced it", async () => {
    const { refs, close } = replaceAndRestore();
    close();
    await collectGarbage();

    // B's node, dropped when B left; A is on screen again as a fresh node.
    expect(refs.map((r) => r.deref())).toEqual([undefined]);
    expect(document.querySelectorAll("#a").length).toBe(1);
    expect(document.querySelectorAll("#b").length).toBe(0);
  });

  /**
   * A router's layer stack over a latest region: every row is a view's anchor,
   * and all but the newest are hidden, held only by the region's runtime.
   */
  function stackLayersAndClose(): WeakRef<Node>[] {
    const container = document.createElement("div");
    document.body.appendChild(container);
    let pages = [0];

    const root = render(
      div(
        div({ id: "host" }, region({ id: "main" })),
        ul(list(() => pages, (n) => into("main", section({ id: `page-${n}` }, `page ${n}`)))),
      ),
      container,
    );
    for (let n = 1; n < 16; n++) {
      pages = [...pages, n];
      update();
    }
    const [host, rows] = (root as unknown as Element).children;
    // Every anchor between the list's markers, and the one page on screen.
    const refs = [...rows.childNodes].slice(1, -1).map((anchor) => new WeakRef(anchor));
    refs.push(new WeakRef(host.children[0]));

    pages = [];
    update();
    return refs;
  }

  itGc("collects every stacked layer of a latest region once its rows go", async () => {
    const refs = stackLayersAndClose();
    expect(refs).toHaveLength(17);
    await collectGarbage();

    expect(refs.filter((r) => r.deref())).toEqual([]);
  });
});
