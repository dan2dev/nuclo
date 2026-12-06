// Paths the js-framework-benchmark app never takes: list rows built through
// the normal element path (a custom modifier keeps them off the row
// template), forceUpdate() over a static tree, when() toggles, scoped
// update(), and update() with nothing to change. Each op is a button.
import "nuclo";

interface Row { id: number; label: string }
let nextId = 1;
let rows: Row[] = [];
let selected = 0;
const build = (n: number) => {
  const out: Row[] = new Array(n);
  for (let i = 0; i < n; i++) out[i] = { id: nextId, label: `row ${nextId++}` };
  return out;
};
// Any custom modifier makes the row shape unsupported by the template.
function plain(_parent: unknown) {}

let lang = 0;
const words = [["one", "two", "three"], ["um", "dois", "três"]];
const Big = () =>
  div(
    { id: "force-root" },
    ...Array.from({ length: 250 }, (_, i) =>
      div(
        { className: `c${i % 7}`, title: words[lang][i % 3] },
        span(words[lang][i % 3]),
        b(String(i + lang)),
        i % 2 ? em("x") : null,
      ),
    ),
  );

let toggles = false;
let scopeTick = 0;

const btn = (id: string, onClick: () => void) => button({ id, onClick }, id);

const app = div(
  div(
    btn("b-run", () => { rows = build(1000); update(); }),
    btn("b-update", () => { for (let i = 0; i < rows.length; i += 10) rows[i].label += " !"; update(); }),
    btn("b-select", () => { selected = rows[5]?.id ?? 0; update(); }),
    btn("b-clear", () => { rows = []; update(); }),
    btn("f-force", () => { lang = 1 - lang; forceUpdate(); }),
    btn("w-toggle", () => { toggles = !toggles; update(); }),
    btn("s-update", () => { scopeTick++; update("c7"); }),
    btn("p-update", () => update()),
  ),
  table(tbody({ id: "plain-body" },
    list(() => rows, (row) =>
      tr(
        plain,
        { className: () => (selected === row.id ? "danger" : "") },
        td(String(row.id)),
        td(a({ onClick: () => { selected = row.id; update(); } }, () => row.label)),
        td(a({ className: "remove", onClick: () => { rows = rows.filter((r) => r !== row); update(); } }, span({ className: "x" }))),
        td(),
      ),
    ),
  )),
  div({ id: "whens" },
    ...Array.from({ length: 300 }, (_, i) =>
      when(() => toggles, span({ className: "on" }, `on ${i}`)).else(em(`off ${i}`)),
    ),
  ),
  div({ id: "scopes" },
    ...Array.from({ length: 100 }, (_, i) =>
      div(scope(`c${i}`), ...Array.from({ length: 20 }, (_, j) => span(() => `${i}.${j}.${scopeTick}`))),
    ),
  ),
  div({ id: "force-host" }),
);

render(app, document.getElementById("main")!);
render(Big, document.getElementById("force-host")!);
