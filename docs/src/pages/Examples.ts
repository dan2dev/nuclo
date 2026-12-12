/**
 * /examples - the grid of every example. A card opens its example as a layer
 * (see examples/open.ts), so the grid stays mounted beneath the modal. A direct
 * load of /examples/:id renders the example as this page's child route instead:
 * it lands in outlet() and sends its modal to the app's region the same way,
 * and the grid fills in after hydration (showPageBeneath).
 */
import type { DataLoader, PageProps, RouteContext } from "nuclo-router";
import { applyLocale, loadLocale, type Locale } from "../i18n/index.ts";
import { s } from "../styles.ts";
import { withCode } from "../components/inline-code.ts";
import { es } from "./examples/styles.ts";
import { exampleGroups, examplesText, type Example, type ExampleGroup } from "./examples/registry.ts";
import { exampleHref, onOpenExample } from "./examples/open.ts";
import { showPageBeneath } from "./examples/frame.ts";

function ArrowIcon() {
  return svgSvg(
    { width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" },
    pathSvg({ d: "M5 12h14 M13 6l6 6-6 6" }),
  );
}

function Card(ex: Example, index: number) {
  return a(
    es.card,
    { href: exampleHref(ex.id), onClick: onOpenExample(ex.id) },
    div(es.cardHead,
      span(es.cardNum, String(index + 1).padStart(2, "0")),
      h3(es.cardTitle, ex.title),
      span(es.cardArrow, { "data-arrow": "" }, ArrowIcon()),
    ),
    p(es.cardDesc, ...withCode(ex.desc)),
    ex.install ? span(es.cardPkg, { title: examplesText().LABELS.needsPackage(ex.install) }, `+ ${ex.install}`) : null,
  );
}

function Group(group: ExampleGroup, offset: number) {
  return section(
    es.group, { id: group.key },
    div(
      s.container, es.directory,
      div(es.groupHead, h2(es.groupTitle, group.title), p(es.groupSub, group.sub)),
      div(es.grid, ...group.examples.map((ex, i) => Card(ex, offset + i))),
    ),
  );
}

export const load: DataLoader<Locale | null> = (ctx) => loadLocale(ctx.params);

export function ExamplesPage(_ctx: RouteContext, { outlet, data }: PageProps<Locale | null>) {
  applyLocale(data);
  const L = examplesText().LABELS;
  let offset = 0;
  const categories = exampleGroups();
  const groups = categories.map((g) => {
    const node = Group(g, offset);
    offset += g.examples.length;
    return node;
  });

  return div(
    { id: "examples-page" },
    div(
      es.header,
      div(
        s.container,
        h1(s.sectionTitle, L.title),
        p(s.sectionSub, L.sub),
        nav(es.categories, { "aria-label": L.examples },
          ...categories.map(({ key, title, examples }) =>
            a(es.jump, { href: `#${key}` }, title, span(String(examples.length))),
          ),
        ),
      ),
    ),
    when(showPageBeneath, ...groups),
    outlet(),
  );
}
