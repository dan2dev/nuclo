/**
 * A card opens its example as a layer, leaving the filtered catalog mounted.
 * Direct links render the child route alone until hydration (showPageBeneath).
 */
import type { DataLoader, PageProps, RouteContext } from "nuclo-router";
import { applyLocale, loadLocale, type Locale } from "../i18n/index.ts";
import { s } from "../styles.ts";
import { withCode } from "../components/inline-code.ts";
import { gallery as g } from "./examples/gallery-styles.ts";
import { Thumbnail, Wave } from "./examples/illustrations.ts";
import { exampleGroups, examplesText, type Example, type ExampleGroup } from "./examples/registry.ts";
import { exampleHref, onOpenExample } from "./examples/open.ts";
import { isExampleOpen, showPageBeneath } from "./examples/frame.ts";

function Icon(d: string) {
  return svgSvg(
    { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" },
    pathSvg({ d }),
  );
}

function summary(description: string) {
  const first = description.split(/(?<=[.!?])\s+|(?<=[。！？])/u, 1)[0];
  return description.length > 104 && first.length >= 48 ? first : description;
}

function Card(ex: Example) {
  return a(
    g.card,
    { href: exampleHref(ex.id), onClick: onOpenExample(ex.id) },
    div(g.art, { "aria-hidden": "true", dir: "ltr" }, Thumbnail(ex.id)),
    div(
      g.copy,
      h3(g.cardTitle, ex.title, Icon("M5 19 18 6M6 6h12v12")),
      p(g.description, ...withCode(summary(ex.desc))),
      ex.install ? span(g.package, { title: examplesText().LABELS.needsPackage(ex.install) }, `+ ${ex.install}`) : null,
    ),
  );
}

function Catalog() {
  const L = examplesText().LABELS;
  const groups = exampleGroups();
  const cards = groups.flatMap(group => group.examples);
  const index = new Map(cards.map(ex => [ex, [ex.title, ex.id, ex.group, ex.install, summary(ex.desc)].join(" ").toLowerCase()]));
  let category: ExampleGroup["key"] | null = null;
  let query = "";
  let results = groups;
  let catalog: HTMLElement;
  const scopeId = "examples-catalog";

  function filter() {
    const terms = query.trim().toLowerCase().split(/\s+/);
    results = groups.filter(group => !category || group.key === category).map(group => ({
      ...group,
      examples: group.examples.filter(ex => terms.every(term => index.get(ex)!.includes(term))),
    })).filter(group => group.examples.length);
    update(scopeId);
    // If the controls are pinned, bring the first match back into view.
    const top = catalog.getBoundingClientRect().top;
    const inset = parseFloat(getComputedStyle(catalog).scrollMarginTop);
    if (top < inset) catalog.scrollIntoView({ block: "start" });
  }

  function clearFilters() {
    query = "";
    category = null;
    filter();
    const active = catalog.querySelector<HTMLElement>('[aria-pressed="true"]');
    active?.focus({ preventScroll: true });
    active?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function Category(group?: ExampleGroup) {
    const key = group?.key ?? null;
    return button(
      g.tab,
      {
        type: "button", "aria-pressed": () => String(category === key),
        onClick: (event) => {
          category = key;
          filter();
          (event.currentTarget as HTMLElement).scrollIntoView({ inline: "nearest", block: "nearest" });
        },
      },
      group?.title ?? L.allExamples,
      !group ? span(g.count, String(cards.length)) : null,
    );
  }

  return div(
    g.catalog, scope(scopeId),
    on("mount", el => { catalog = el; }),
    div(
      g.toolbar,
      div(g.categories, { role: "group", "aria-label": L.examplesNavigation }, Category(), ...groups.map(Category)),
      label(
        g.search,
        Icon("M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6"),
        input(
          {
            type: "search", placeholder: L.search, "aria-label": L.search, value: () => query,
            onInput: event => { query = (event.target as HTMLInputElement).value; filter(); },
          },
          on("mount", el => {
            function shortcut(event: KeyboardEvent) {
              if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented || isExampleOpen()) return;
              if (document.querySelector('[role="dialog"]') || (event.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
              event.preventDefault();
              el.focus();
            }
            document.addEventListener("keydown", shortcut);
            return () => document.removeEventListener("keydown", shortcut);
          }),
        ),
        kbd({ "aria-hidden": "true" }, "/"),
      ),
    ),
    span(g.status, { role: "status" }, () => {
      const count = results.reduce((n, group) => n + group.examples.length, 0);
      return count ? `${L.examples} (${count})` : L.noResults;
    }),
    div(
      ...groups.map(group => {
        const matches = () => results.find(item => item.key === group.key)?.examples ?? [];
        return section(
          g.group, { hidden: () => !matches().length },
          h2(g.groupTitle, group.title, span(g.count, () => String(matches().length))),
          when(() => category === group.key && !query.trim(), p(g.groupSub, group.sub)),
          div(g.grid, list(matches, Card)),
        );
      }),
      when(() => !results.length, div(g.empty,
        h2(L.noResults),
        button({ type: "button", onClick: clearFilters }, L.clearFilters),
      )),
    ),
  );
}

export const load: DataLoader<Locale | null> = (ctx) => loadLocale(ctx.params);

export function ExamplesPage(_ctx: RouteContext, { outlet, data }: PageProps<Locale | null>) {
  applyLocale(data);
  const L = examplesText().LABELS;
  return div(
    s.container, { id: "examples-page" },
    when(showPageBeneath,
      div(g.hero,
        div(g.titleRow,
          h1(g.title, L.examples, span({ "aria-hidden": "true" }, ".")),
          div(g.wave, { "aria-hidden": "true" }, Wave()),
        ),
        p(g.subtitle, L.sub),
      ),
      Catalog(),
    ),
    outlet(),
  );
}
