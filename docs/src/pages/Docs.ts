import type { DataLoader, PageProps, RouteContext } from "nuclo-router";
import { applyLocale, loadLocale, t, type Locale } from "../i18n/index.ts";
import { css, cx, s } from "../styles.ts";
import { docsIndex, docsText, type DocSection } from "./docs/content.ts";
import { CREATE_COMMANDS, TerminalCommand } from "./docs/blocks.ts";
import { copyText } from "../components/clipboard.ts";
import { ds } from "./docs/styles.ts";
import { NUCLO_VERSION, NUCLO_GZIP_KB } from "../generated/nuclo-stats.ts";
import { docsSection } from "../docs-state.ts";
import { NucloLogo } from "../components/NucloBrand.ts";
import { allExamples } from "./examples/registry.ts";
import { exampleHref, onOpenExample } from "./examples/open.ts";
import { showPageBeneath } from "./examples/frame.ts";

// The route's hash, not window.location's: the page builds before the address bar changes.
function getInitialSectionId(hash: string, known: Map<string, DocSection>): string {
  if (typeof window === "undefined") return "overview";
  const id = hash.replace(/^#/, "").split("--")[0];
  return known.has(id) ? id : "overview";
}

function PlayIcon() {
  return svgSvg(
    { width: "12", height: "12", viewBox: "0 0 24 24", fill: "currentColor", "aria-hidden": "true" },
    pathSvg({ d: "M7 4.5v15l12-7.5z" }),
  );
}

/** Pills that open the examples demonstrating this section, in the examples modal. */
function ExampleLinks(sectionId: string) {
  const L = docsText().LABELS;
  const related = allExamples().filter((ex) => ex.docs === sectionId);
  if (!related.length) return null;
  const grouped = related.length > 2;
  const links = div(
    ds.exampleLinks,
    { id: `examples-${sectionId}` },
    ...related.map((ex) =>
      // The href is the canonical URL (crawlers, new tabs); a plain click opens it over the docs.
      a(ds.exampleLink, {
        href: exampleHref(ex.id), title: L.openExample(ex.title), "aria-label": L.example(ex.title),
        onClick: onOpenExample(ex.id, "docs"),
      }, PlayIcon(), ex.title),
    ),
  );
  if (!grouped) return links;
  let expanded = false;
  return div(
    ds.examples,
    button(
      ds.examplesToggle,
      { type: "button", "aria-expanded": () => String(expanded), "aria-controls": `examples-${sectionId}` },
      PlayIcon(), `${t.nav.examples} (${related.length})`, icon(14, CHEVRON),
      { onClick: () => { expanded = !expanded; update(); } },
    ),
    links,
  );
}

// Each group is keyed by its first section, independent of the language.
const groupIcons: Record<string, string> = {
  overview: "M12 6C9 4 6 4 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  "tag-builders": "M3 4h18v16H3z M3 9h18 M9 9v11",
  "explicit-updates": "M20 10a8 8 0 0 0-14-3L3 10m0-5v5h5m-4 4a8 8 0 0 0 14 3l3-3m0 5v-5h-5",
  "api-render": "M12 3 2 8l10 5 10-5z M2 12l10 5 10-5M2 16l10 5 10-5",
  "api-styling": "M9 13 18 3q3-2 3 2L11 16M9 13c-6-1-3 6-7 7 6 2 12-1 9-5z",
  "router-overview": "M8 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0h9a3 3 0 0 1 0 6H7a3 3 0 0 0 0 6h9a3 3 0 1 1 6 0 3 3 0 1 1-6 0",
  computed: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  "api-index": "m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16",
};

// The header breadcrumb reads the active section from docsSection.
function publishSection(sec: DocSection | undefined) {
  docsSection.group = sec?.groupTitle ?? "";
  docsSection.title = sec?.title ?? "";
}

// The hero's mark, built once: a locale switch rebuilds the page over the same svg (see NucloBrand.ts).
const heroMark = NucloLogo({ animate: "visible", class: ds.heroMark, label: () => docsText().LABELS.nucloMark });

const CHEVRON = "M6 9l6 6 6-6";
const CLOSE = "M6 6l12 12 M18 6L6 18";

function icon(size: number, d: string) {
  return svgSvg(
    { width: String(size), height: String(size), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" },
    pathSvg({ d }),
  );
}

export const load: DataLoader<Locale | null> = (ctx) => loadLocale(ctx.params);

export function DocsPage(ctx: RouteContext, { outlet, data }: PageProps<Locale | null>) {
  // The docs in the URL's locale, fetched by load(). Read per build: a locale switch builds the page again.
  applyLocale(data);
  const { groups: DOC_GROUPS, sections: SECTIONS, byId: SECTION_MAP } = docsIndex();
  const L = docsText().LABELS;
  const DOC_FACTS = [
    { label: L.facts.release, value: `v${NUCLO_VERSION}` },
    { label: L.facts.builders, value: "175" },
    { label: L.facts.gzipped, value: `~${NUCLO_GZIP_KB} KB` },
    { label: L.facts.model, value: L.facts.modelValue },
  ];
  let activeId = getInitialSectionId(ctx.hash, SECTION_MAP);
  publishSection(SECTION_MAP.get(activeId));
  // Docs navigation state, shared by the sidebar and the mobile sheet.
  let filter = "";
  let results: Set<string> | undefined;
  let sheetOpen = false;
  let sheetMounted = false; // stays true while the exit animation plays
  let sheetEl: HTMLElement | undefined;
  let scrimEl: HTMLElement | undefined;
  const toggled: Record<string, boolean> = {}; // groups the user opened/closed; the rest follow the active section

  function setActive(id: string) {
    if (activeId === id) return;
    activeId = id;
    publishSection(SECTION_MAP.get(id));
    update();
    requestAnimationFrame(revealCurrentLinks);
  }

  // Scroll only the navigation lists. scrollIntoView here would move the article too.
  function revealCurrentLinks() {
    for (const list of document.querySelectorAll<HTMLElement>("[data-docs-list]")) {
      const current = list.querySelector<HTMLElement>('[aria-current="location"]');
      if (!current?.offsetHeight) continue;
      const bounds = list.getBoundingClientRect();
      const item = current.getBoundingClientRect();
      if (item.top < bounds.top || item.bottom > bounds.bottom) {
        list.scrollTop += item.top - bounds.top - list.clientHeight / 3;
      }
    }
  }

  // Match headings as well as sections. Keep the parent of each match for context.
  function setFilter(value: string) {
    filter = value;
    const query = value.trim().toLowerCase();
    results = undefined;
    if (!query) return;
    results = new Set();
    const includesQuery = (text: string) => text.toLowerCase().includes(query);
    for (const sec of SECTIONS) {
      if (includesQuery(sec.title) || includesQuery(sec.groupTitle)) results.add(sec.id);
      for (const heading of sec.headings) {
        if (includesQuery(heading.text)) {
          results.add(sec.id);
          results.add(heading.id);
        }
      }
    }
  }

  const matches = (id: string) => !results || results.has(id);
  const isOpen = (group: (typeof DOC_GROUPS)[number]) =>
    !!results || (toggled[group.title] ?? group.sections.includes(activeId));

  function onSheetKey(e: KeyboardEvent) {
    if (e.key === "Escape") return setSheet(false);
    if (e.key !== "Tab") return;
    // aria-modal: Tab wraps between the sheet's first and last visible controls.
    const items = [...document.querySelectorAll<HTMLElement>('[role="dialog"] :is(a, button, input)')].filter(el => el.offsetParent && !el.matches(':disabled'));
    const edge = e.shiftKey ? items[0] : items[items.length - 1];
    if (document.activeElement === edge) {
      e.preventDefault();
      (e.shiftKey ? items[items.length - 1] : items[0]).focus();
    }
  }

  // Opening the sheet locks page scroll and listens for Escape; closing undoes both.
  const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
  const dur = (ms: number) => (matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ms);

  // Slides the sheet (from `fromPx` down) and fades the scrim out, then unmounts both.
  function animateOut(fromPx = 0, fade = 1) {
    const sheet = sheetEl, scrim = scrimEl;
    if (!sheet) { sheetMounted = false; update(); return; }
    const opts = { duration: dur(240), easing: EASE, fill: "forwards" as const };
    scrim?.animate([{ opacity: fade }, { opacity: 0 }], opts);
    sheet.animate([{ transform: `translateY(${fromPx}px)` }, { transform: "translateY(100%)" }], opts).finished
      .catch(() => {})
      .then(() => { if (!sheetOpen) { sheetMounted = false; update(); } });
  }

  // Drag down to dismiss: from the grabber/header always, and from the list while it is scrolled to the top.
  // The sheet follows the finger, then closes (far or fast enough) or springs back.
  function enableDrag(zone: HTMLElement) {
    let startY = 0, dy = 0, t0 = 0, active = false;
    const begin = (y: number, t: number) => { active = true; startY = y; dy = 0; t0 = t; };
    const move = (y: number) => {
      if (!active || !sheetEl) return;
      dy = Math.max(0, y - startY);
      sheetEl.style.transform = `translateY(${dy}px)`;
      if (scrimEl) scrimEl.style.opacity = String(1 - dy / sheetEl.offsetHeight);
    };
    const end = (t: number) => {
      if (!active || !sheetEl) return;
      active = false;
      const h = sheetEl.offsetHeight, fade = 1 - dy / h;
      if (dy > h * 0.3 || (dy > 30 && dy / (t - t0) > 0.6)) {
        sheetOpen = false;
        document.documentElement.style.overflow = "";
        document.removeEventListener("keydown", onSheetKey);
        update();
        animateOut(dy, fade);
        document.getElementById("docs-section-bar")?.focus({ preventScroll: true });
      } else {
        sheetEl.animate([{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }], { duration: dur(200), easing: EASE });
        scrimEl?.animate([{ opacity: fade }, { opacity: 1 }], { duration: dur(200) });
        sheetEl.style.transform = "";
        if (scrimEl) scrimEl.style.opacity = "";
      }
    };

    // Grabber + header (touch-action: none, so pointer events are enough).
    zone.addEventListener("pointerdown", (e) => {
      if ((e.target as HTMLElement).closest("button")) return;
      begin(e.clientY, e.timeStamp);
      zone.setPointerCapture(e.pointerId);
    });
    zone.addEventListener("pointermove", (e) => move(e.clientY));
    zone.addEventListener("pointerup", (e) => end(e.timeStamp));
    zone.addEventListener("pointercancel", (e) => end(e.timeStamp));

    // Rest of the sheet: touch events, so we can take over from native scrolling only at scrollTop 0.
    const body = zone.parentElement!;
    let armed = false, y0 = 0;
    body.addEventListener("touchstart", (e) => {
      if (zone.contains(e.target as Node)) return;
      const sc = (e.target as HTMLElement).closest<HTMLElement>("nav");
      armed = !sc || sc.scrollTop <= 0;
      y0 = e.touches[0].clientY;
    }, { passive: true });
    body.addEventListener("touchmove", (e) => {
      if (zone.contains(e.target as Node)) return;
      const y = e.touches[0].clientY;
      if (!active) {
        if (!armed) return;
        const sc = (e.target as HTMLElement).closest<HTMLElement>("nav");
        if (y - y0 > 0 && (!sc || sc.scrollTop <= 0)) begin(y, e.timeStamp);
        else { armed = false; return; }
      }
      e.preventDefault();
      move(y);
    }, { passive: false });
    body.addEventListener("touchend", (e) => { armed = false; end(e.timeStamp); });
    body.addEventListener("touchcancel", (e) => { armed = false; end(e.timeStamp); });

    // Mouse: click-drag anywhere on the sheet (same rule: the list must be at the top). A drag swallows its click.
    let mArmed = false, mId = -1, mY0 = 0;
    body.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0 || zone.contains(e.target as Node) || (e.target as HTMLElement).closest("input")) return;
      const sc = (e.target as HTMLElement).closest<HTMLElement>("nav");
      mArmed = !sc || sc.scrollTop <= 0;
      mId = e.pointerId; mY0 = e.clientY;
    });
    body.addEventListener("pointermove", (e) => {
      if (!mArmed || e.pointerId !== mId) return;
      if (!active) {
        if (e.clientY - mY0 < 4) return;
        begin(e.clientY, e.timeStamp);
        body.setPointerCapture(e.pointerId);
        body.addEventListener("click", (c) => c.stopPropagation(), { capture: true, once: true });
      }
      move(e.clientY);
    });
    const mEnd = (e: PointerEvent) => { if (e.pointerId === mId) { mArmed = false; end(e.timeStamp); } };
    body.addEventListener("pointerup", mEnd);
    body.addEventListener("pointercancel", mEnd);
  }

  function setSheet(open: boolean) {
    sheetOpen = open;
    if (open) sheetMounted = true;
    document.documentElement.style.overflow = open ? "hidden" : "";
    if (open) {
      document.addEventListener("keydown", onSheetKey);
      requestAnimationFrame(revealCurrentLinks);
    } else document.removeEventListener("keydown", onSheetKey);
    update();
    if (!open) animateOut();
    document.getElementById(open ? "docs-sheet-close" : "docs-section-bar")?.focus({ preventScroll: true });
  }

  // As deferred sections above a long jump get their actual height, keep the
  // heading aligned until layout settles or the reader starts scrolling.
  let stopJump: (() => void) | undefined;
  function jumpTo(id: string) {
    const target = document.getElementById(id);
    const article = target?.closest("article");
    if (!target || !article) return;
    stopJump?.();
    const ac = new AbortController();
    const align = () => target.scrollIntoView({ block: "start" });
    const resize = new ResizeObserver(align);
    const stop = () => {
      resize.disconnect();
      clearTimeout(timer);
      ac.abort();
      stopJump = undefined;
    };
    const timer = setTimeout(stop, 500);
    stopJump = stop;
    for (const event of ["wheel", "touchstart", "pointerdown", "keydown"]) {
      window.addEventListener(event, stop, { signal: ac.signal, passive: true });
    }
    resize.observe(article);
    align();
  }

  function follow(e: MouseEvent, id: string) {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const sectionId = id.split("--")[0];
    const group = SECTION_MAP.get(sectionId)!.groupTitle;
    if (filter || toggled[group] === false) {
      setFilter("");
      delete toggled[group];
      if (activeId === sectionId) {
        update();
        requestAnimationFrame(revealCurrentLinks);
      }
    }
    if (sheetOpen) setSheet(false);
    window.history.replaceState(window.history.state, "", `#${id}`);
    setActive(sectionId);
    jumpTo(id);
  }

  function SectionLinks(id: string) {
    const sec = SECTION_MAP.get(id)!;
    return [
      a(
        {
          class: () => cx(ds.navLink, activeId === id ? ds.navLinkActive : null, matches(id) ? null : ds.hidden).className,
          href: `#${id}`,
          "aria-current": () => activeId === id ? "location" : "false",
          onClick: e => follow(e, id),
        },
        sec.title,
      ),
      // Only expand the current section's outline. A filter can reveal a
      // matching subheading directly without expanding every sibling.
      ...sec.headings.map(h => a(
        {
          class: () => cx(ds.subLink, (results ? results.has(h.id) : activeId === id) ? null : ds.hidden).className,
          href: `#${h.id}`,
          onClick: e => follow(e, h.id),
        },
        h.text,
      )),
    ];
  }

  function Filter(wrapStyle: ReturnType<typeof css>) {
    return label(
      wrapStyle,
      span(ds.srOnly, L.filterSections),
      span(
        ds.filterBox,
        icon(17, "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6"),
        input(
          ds.filter,
          { type: "search", placeholder: L.filterSections, autocomplete: "off", value: () => filter },
          { onInput: (e) => { setFilter((e.target as HTMLInputElement).value); update(); } },
        ),
        span(ds.shortcut, { "aria-hidden": "true" }, "/"),
      ),
    );
  }

  function onFilterShortcut(e: KeyboardEvent) {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable]") || document.querySelector('[role="dialog"]')) return;
    const input = document.querySelector<HTMLInputElement>("#docs-sidebar input");
    if (!input?.offsetWidth) return;
    e.preventDefault();
    input.select();
  }

  function NoResults() {
    return div(ds.empty, { role: "status" }, () => results?.size === 0 ? L.noResults : "");
  }

  // Collapsible groups; while filtering, every group is open and empty ones hide.
  function NavGroups() {
    return DOC_GROUPS.map(group =>
      div(
        { class: () => group.sections.some(matches) ? "" : ds.hidden.className },
        button(
          ds.navGroupButton,
          { type: "button", "aria-expanded": () => String(isOpen(group)), disabled: () => !!results },
          icon(17, groupIcons[group.sections[0]]),
          span(group.title),
          icon(14, CHEVRON),
          {
            onClick: () => {
              if (results) return;
              toggled[group.title] = !isOpen(group);
              update();
            },
          },
        ),
        div(
          ds.navLinks,
          { class: () => cx(ds.navLinks, isOpen(group) ? null : ds.hidden).className },
          ...group.sections.flatMap(SectionLinks),
        ),
      )
    );
  }

  function DocsIntro() {
    return header(
      ds.hero,
      div(
        ds.heroCopy,
        h1(L.title, span({ "aria-hidden": "true" }, ".")),
        p(L.lead),
        div(
          ds.quickstart,
          a(ds.quickstartLink, { href: "#quick-start", onClick: e => follow(e, "quick-start") },
            L.quickStartLink, icon(16, "M4 12h16m-6-6 6 6-6 6")),
          TerminalCommand(CREATE_COMMANDS.npm),
        ),
      ),
      div(
        ds.heroMarkWrap,
        svgSvg(
          { viewBox: "0 0 200 200", fill: "none", stroke: "currentColor", "aria-hidden": "true" },
          circleSvg({ cx: 100, cy: 100, r: 74 }),
          circleSvg({ cx: 100, cy: 100, r: 91, "stroke-dasharray": "1 5", "stroke-width": 2 }),
          pathSvg({ d: "M2 100h196M100 2v196M15 51l170 98M15 149l170-98", "stroke-dasharray": "3 5" }),
          ...[0, 120, 240].map(angle =>
            circleSvg({ cx: 174, cy: 100, r: 3, transform: `rotate(${angle} 100 100)`, fill: "var(--c-primary)", stroke: "none" })
          ),
        ),
        heroMark,
      ),
    );
  }

  function SectionBar() {
    return div(
      ds.sectionBar,
      button(
        ds.sectionBarButton,
        { type: "button", id: "docs-section-bar", "aria-haspopup": "dialog", "aria-expanded": () => String(sheetOpen) },
        span(ds.sectionBarGroup, () => SECTION_MAP.get(activeId)?.groupTitle ?? ""),
        span({ "aria-hidden": "true" }, "/"),
        span(ds.sectionBarTitle, () => SECTION_MAP.get(activeId)?.title ?? ""),
        icon(16, CHEVRON),
        { onClick: () => setSheet(true) },
      ),
    );
  }

  function Sheet() {
    return when(
      () => sheetMounted,
      button(ds.scrim, {
        type: "button",
        "aria-label": L.closeNavigator,
        onClick: () => setSheet(false),
        onMount: (el) => {
          scrimEl = el;
          el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: dur(240), easing: "ease-out" });
          return () => { if (scrimEl === el) scrimEl = undefined; };
        },
      }),
      div(
        ds.sheet,
        {
          role: "dialog", "aria-modal": "true", "aria-label": L.documentation,
          onMount: (el) => {
            sheetEl = el;
            el.animate([{ transform: "translateY(100%)" }, { transform: "translateY(0)" }], { duration: dur(340), easing: EASE });
            return () => { if (sheetEl === el) sheetEl = undefined; };
          },
        },
        div(
          ds.sheetDrag,
          { onMount: (el) => queueMicrotask(() => enableDrag(el)) },
          div(ds.sheetGrabber, { "aria-hidden": "true" }),
          div(
            ds.sheetHead,
            h2(ds.sheetTitle, L.documentation),
            button(
              ds.sheetClose,
              { type: "button", id: "docs-sheet-close", "aria-label": L.closeNavigator },
              icon(18, CLOSE),
              { onClick: () => setSheet(false) },
            ),
          ),
        ),
        Filter(ds.sheetFilterWrap),
        nav(ds.sheetList, { "aria-label": L.docsSections, "data-docs-list": "" }, ...NavGroups(), NoResults()),
      ),
    );
  }

  function Sidebar() {
    return nav(
      ds.sidebar,
      { id: "docs-sidebar", "aria-label": L.docsNavigation },
      Filter(ds.filterWrap),
      div(ds.navGroups, { "data-docs-list": "" }, ...NavGroups(), NoResults()),
    );
  }

  function Facts() {
    return div(
      ds.facts,
      ...DOC_FACTS.map(({ label, value }) => div(span(label), strong({ dir: "auto" }, value))),
    );
  }

  // Delegate copy actions for all static examples, including those below the fold.
  async function copySnippet(e: MouseEvent) {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>(".code-block-copy");
    if (!btn) return;
    const frame = btn.closest(".code-block-frame");
    const source = frame?.querySelector("pre")?.textContent;
    if (!source) return;
    const terminal = frame?.querySelector(".code-block-filename")?.textContent === "terminal";
    if (!await copyText(terminal ? source.replace(/^\$ /gm, "") : source)) return;
    btn.textContent = t.common.copied;
    setTimeout(() => { btn.textContent = t.common.copy; }, 1800);
  }

  function Content() {
    return article(
      ds.content,
      { "data-docs-content": "", onClick: copySnippet },
      // On mount, not at build: under a directly loaded example the content arrives after hydration.
      on("mount", observeSections),
      SectionBar(),
      DocsIntro(),
      ...SECTIONS.map(sec =>
        section(
          ds.section,
          { id: sec.id },
          div(
            ds.sectionHead,
            div(
              ds.sectionTitleRow,
              h2(sec.title),
              a(
                ds.sectionAnchor,
                {
                  class: `${ds.sectionAnchor.className} section-anchor`,
                  href: `#${sec.id}`,
                  title: L.linkTo(sec.title),
                  "aria-label": L.linkTo(sec.title),
                },
                "#",
                { onClick: () => setActive(sec.id) },
              ),
            ),
            ExampleLinks(sec.id),
          ),
          ...(sec.apiSig ? [
            div(
              { class: "code-block-frame" },
              div(
                { class: "code-block-header" },
                span(ds.apiLabel, ...(sec.apiTag ? [span(ds.apiTag, sec.apiTag)] : []), L.publicApi),
                button({ class: "code-block-copy", type: "button", "aria-live": "polite" }, t.common.copy),
              ),
              pre(ds.apiSig, { innerHTML: sec.apiSig }),
            ),
          ] : []),
          div({ innerHTML: sec.content }),
          ...(sec.id === "overview" ? [Facts()] : []),
          ...(sec.render ? [sec.render()] : []),
          ...(sec.afterContent ? [div({ innerHTML: sec.afterContent })] : []),
        )
      ),
    );
  }

  const page = div(
    s.container, ds.layout,
    // Leaving the page with the sheet open (e.g. browser back) must not leave the body locked.
    {
      onMount: () => {
        document.addEventListener("keydown", onFilterShortcut);
        return () => document.removeEventListener("keydown", onFilterShortcut);
      },
      onDestroy: () => {
        stopJump?.();
        if (!sheetOpen) return;
        document.documentElement.style.overflow = "";
        document.removeEventListener("keydown", onSheetKey);
      },
    },
    Sidebar(),
    when(showPageBeneath, Content()),
    Sheet(),
    outlet(), // /docs/example-<id> on a direct load; it renders into the app's modal region
  );

  // Measure the reading position in viewport pixels. A percentage rootMargin
  // would be relative to the width and miss sections on wide, short windows.
  function observeSections(article: HTMLElement) {
    let observer: IntersectionObserver | undefined;
    function observe() {
      observer?.disconnect();
      const y = Math.max(130, Math.round(window.innerHeight * 0.22));
      observer = new IntersectionObserver(entries => {
        if (stopJump) return;
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(entry.target.id);
        }
      }, { rootMargin: `-${y}px 0px -${Math.max(0, window.innerHeight - y - 50)}px 0px` });
      for (const section of article.querySelectorAll("section[id]")) observer.observe(section);
      revealCurrentLinks();
    }
    const frame = requestAnimationFrame(() => {
      observe();
      onHashChange();
    });
    function onHashChange() {
      const target = window.location.hash.slice(1);
      if (!SECTION_MAP.has(target.split("--")[0]) || !article.contains(document.getElementById(target))) return;
      setActive(target.split("--")[0]);
      jumpTo(target);
    }
    window.addEventListener("hashchange", onHashChange);
    window.addEventListener("resize", observe);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("hashchange", onHashChange);
      window.removeEventListener("resize", observe);
    };
  }

  return page;
}
