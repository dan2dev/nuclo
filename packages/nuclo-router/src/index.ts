/// <reference types="nuclo" />
/**
 * nuclo-router: routing for nuclo. The active route's pages are one list()
 * over the layer stack, placed by the app with `router.outlet()`. See README.md.
 */
import { list, update } from "nuclo";
import {
  createMatcher,
  decode,
  joinSegments,
  normalizeBase,
  normalizePath,
  splitPath,
  stripBase,
  type RouteParams,
} from "./match";

export type { Match, RouteParams } from "./match";

const isBrowser = typeof window !== "undefined" && typeof document !== "undefined";
/** Only the path, search and hash of a parsed URL are used; off-browser the origin is a placeholder. */
const ORIGIN = isBrowser ? window.location.origin : "http://nuclo.local";
/** The browser's app-relative href: pathname + search + hash. */
const here = (): string => window.location.pathname + window.location.search + window.location.hash;

/** The params a pattern yields, as a type: `Params<"/blog/:slug">` is `{ readonly slug: string }`. */
export type Params<TPattern extends string> = Flatten<ParamsOf<TPattern>>;
type ParamsOf<T extends string> = T extends `${infer Head}/${infer Tail}`
  ? SegmentParam<Head> & ParamsOf<Tail>
  : SegmentParam<T>;
type SegmentParam<S extends string> = S extends `:${infer Name}`
  ? { readonly [K in Name]: string }
  : S extends `*${infer Rest}`
    ? { readonly [K in Rest extends "" ? "*" : Rest]: string }
    : {};
type Flatten<T> = { readonly [K in keyof T]: T[K] };

/** What the matched route resolved to; a page's first argument. */
export interface RouteContext<TParams extends RouteParams = RouteParams> {
  /** Canonical decoded path, base stripped: "/blog/hello". */
  readonly path: string;
  /** The table key that matched: "/blog/:slug". */
  readonly pattern: string;
  readonly params: TParams;
  readonly search: URLSearchParams;
  /** With the leading "#", or "". */
  readonly hash: string;
  /** The href this context was resolved from. */
  readonly url: string;
}

/** A page's place in the layer stack, and its way out. */
export interface Layer {
  /** 0 for the base page; 1 and up for pages opened with push(). */
  readonly depth: number;
  /** Opens another layer on top and resolves with what it closes with. */
  push<T = unknown>(href: string): Promise<T | undefined>;
  /**
   * Swaps this layer's page for another route in place: same depth, same history entry, and the push() that
   * opened it now resolves when the new page closes. Only the top layer can; at depth 0 it is
   * `go(href, { replace: true })`. Rejects on no match or a failed module.
   */
  replace(href: string): Promise<void>;
  /** Closes this layer and every one above it, resolving the push() that opened it. No-op at depth 0. */
  close(result?: unknown): void;
}

/** Where a parent page renders its child route: its own one-item list(), so a child swap leaves the parent's DOM alone. */
export type Outlet = () => ListModifier;

/** Asked before its page is discarded; false (or a promise of it) keeps the page. `to` is where the navigation goes, null when it leaves the app. */
export type LeaveGuard = (to: RouteContext | null) => boolean | void | Promise<boolean | void>;

/** How a navigation happened: the first resolve, a link or go() (push, replace), Back, Forward or close() (pop), or a pushed layer. */
export type NavigationKind = "start" | "push" | "replace" | "pop" | "layer";

/** A page's second argument. */
export interface PageProps<TData = unknown> {
  readonly layer: Layer;
  /** What the route's load() returned, or undefined. */
  readonly data: TData;
  readonly outlet: Outlet;
  /** Registers a guard asked before this page is discarded, never while it is kept (a child, query or hash change). It goes with the page. */
  readonly beforeLeave: (guard: LeaveGuard) => void;
}

/** A page. Returns anything list() accepts. */
export type PageComponent<TData = unknown, TParams extends RouteParams = RouteParams> = (
  ctx: RouteContext<TParams>,
  props: PageProps<TData>,
) => ListRenderResult;

/** Runs before the page on every navigation, server included; its result is the page's `data`. Never cached. */
export type DataLoader<TData = unknown, TParams extends RouteParams = RouteParams> = (
  ctx: RouteContext<TParams>,
) => TData | Promise<TData>;

/** A page module: the component itself, or `{ default, load? }` as import() yields. Params are `any` so a page typed with its own pattern still fits. */
export type RouteModule<TData = unknown> =
  | PageComponent<TData, any>
  | { readonly default: PageComponent<TData, any>; readonly load?: DataLoader<TData, any> };

/** Produces a page module lazily: `() => import("./Home.ts")`, `() => import("./Home.ts").then(m => m.Home)` or `() => Home`. A `load` on it comes from withLoad(). */
export type RouteLoader<TData = unknown> = (() => RouteModule<TData> | Promise<RouteModule<TData>>) & {
  readonly load?: DataLoader<TData, any>;
};

/** A page matches() renders: it takes the context alone. */
type MatchPage = (ctx: RouteContext<any>) => ListRenderResult;

/** A matches() view: renders from the match's params, or returns `import()` of a page module (code-split, rendered once loaded). */
export type MatchView<TParams extends RouteParams = RouteParams> = (
  params: TParams,
  ctx: RouteContext<TParams>,
) => ListRenderResult | Promise<MatchPage | { readonly default: MatchPage }>;

/** Pattern -> loader, or -> a nested table whose keys are relative to it ("/" is the parent's own page). */
export type RouteTable = Readonly<{ [pattern: string]: RouteLoader<any> | RouteTable }>;

export interface RouterOptions {
  /** URL prefix the app is served under, e.g. "/docs". */
  base?: string;
  /** Load the other routes' modules once the user has left the page alone for `idleTimeout`. Default true; skipped under Save-Data, on a 2G link or with 2 GB of memory or less. */
  preload?: boolean;
  /** Milliseconds without input before preloading starts, or resumes after the user was busy. Default 1000. */
  idleTimeout?: number;
  /** Called in the browser after every navigation, the initial one included, with how it happened. Never during SSR. */
  onNavigate?: (ctx: RouteContext, kind: NavigationKind) => void;
}

export interface NavigateOptions {
  /** Replace the current history entry instead of pushing one. */
  replace?: boolean;
}

/** The active route: one per page load in the browser, one per request on the server. */
export interface Route extends RouteContext {
  /** True while a navigation waits for a module or a loader. */
  readonly pending: boolean;
  /** Set when a module or loader failed; cleared by the next navigation. */
  readonly error: Error | null;
  /** The matched page's load() result, for a server to serialize. A parent's is not on it. */
  readonly data: unknown;
  /** Layers on the stack: 1 for an ordinary page. */
  readonly depth: number;
  /** Runs fn with this Route active: `route.run(() => renderToString(App))` on the server. Synchronous scope only. */
  run<T>(fn: () => T): T;
  /** Navigates, loading what it needs. Never rejects: failures land on `error`. */
  go(href: string, options?: NavigateOptions): Promise<void>;
  /** Opens a route as a new layer over the current page and resolves with what it closes with. Rejects on no match or a failed module. Browser only. */
  push<T = unknown>(href: string): Promise<T | undefined>;
  /** Prefixes a path with the base, resolving "./" and "../" against the active route, for `a({ href })`. */
  href(path: string): string;
  /** Detaches every listener, cancels preloading, dismisses open layers. Idempotent. */
  stop(): void;
}

/** The route table plus the active Route's members read through it: `router.path`, `router.go()`. */
export interface Router extends Omit<Route, "run"> {
  /** Resolves url (default: the browser location) to its modules and returns the Route; in the browser it becomes the active one. Rejects when nothing matches. */
  start(url?: string): Promise<Route>;
  /** Resolves a URL against the table without loading anything, or null when it is outside the base, unmatched or on another origin. */
  match(url?: string): RouteContext | null;
  /** The active route's pages as a list(). Place it once, where the pages go. */
  outlet(): ListModifier;
  /** Renders the view of the `table` pattern the active route's path matches, by the route table's patterns and precedence; nothing when none does. */
  matches<const T extends string>(table: { readonly [K in T]: MatchView<Params<K> & RouteParams> }): ListModifier;
}

/** A loaded page module. */
interface Shape {
  readonly component: PageComponent;
  readonly load?: DataLoader;
}
/** One page of a matched route. */
interface RouteNode {
  readonly pattern: string;
  readonly loader: RouteLoader;
  /** Segment count, to slice a leaf path down to this parent. */
  readonly segments: number;
}
/** A matched route: its parents outermost first, then the page itself. */
type Chain = readonly RouteNode[];
/** One level of a navigation with the context it renders with. */
interface Planned {
  readonly node: RouteNode;
  readonly ctx: RouteContext;
}
/** A level with its module and data resolved. */
interface Level extends Planned {
  readonly component: PageComponent;
  readonly data: unknown;
}
/** A mounted level. `children` holds 0 or 1 entries and is what its outlet renders. */
interface Instance {
  readonly level: Level;
  readonly children: Instance[];
  /** What beforeLeave() registered; dropped with the instance. */
  readonly guards: LeaveGuard[];
}
/** One row of the layer stack. */
interface Entry {
  readonly root: Instance;
  readonly layer: Layer;
  /** Resolves the push() that opened this layer; cleared once run. */
  settle?: (result: unknown) => void;
  /** What close() asked to resolve with, held until the layer is popped. */
  result?: unknown;
}

/** history.state key for the top layer's index, so Back, Forward and a reload agree with the stack. */
const DEPTH_KEY = "nucloRouterDepth";
/** history.state key for the entry's position, so a Back or Forward a guard refuses can be walked back. */
const INDEX_KEY = "nucloRouterIndex";
/** Input that means the user is busy: each one pauses preloading for another idleTimeout. */
const ACTIVITY = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;
/** The rows the router's outlet renders for a Route. */
const rowsOf = new WeakMap<Route, () => readonly Entry[]>();

const isPromise = (value: unknown): value is Promise<unknown> =>
  typeof (value as { then?: unknown } | null)?.then === "function";

const toError = (value: unknown): Error => (value instanceof Error ? value : new Error(String(value)));

/**
 * Resolves after the browser paints its next frame. A navigation lands after it, so the tap or key that
 * started it gets its frame (the pressed link, a pending state) before the new page is built: on a slow
 * device the input answers at once instead of after the whole page. A hidden tab paints nothing, so it
 * does not wait.
 */
const afterPaint = (): Promise<void> =>
  typeof requestAnimationFrame !== "function" || document.hidden
    ? Promise.resolve()
    : new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)));

/** Save-Data, a 2G link or a device with 2 GB of memory or less: idle preloading is skipped, and a route loads when a link to it is pressed. */
function constrained(): boolean {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string }; deviceMemory?: number };
  return !!nav.connection?.saveData || /2g/.test(nav.connection?.effectiveType ?? "") || (nav.deviceMemory ?? Infinity) <= 2;
}

function depthOf(state: unknown): number {
  const depth = (state as Record<string, unknown> | null)?.[DEPTH_KEY];
  return typeof depth === "number" && depth > 0 ? depth : 0;
}

function indexOf(state: unknown): number | null {
  const index = (state as Record<string, unknown> | null)?.[INDEX_KEY];
  return typeof index === "number" ? index : null;
}

/** A route whose `load` starts beside its chunk's import instead of after it: `withLoad(() => import("./Post.ts"), loadPost)`. It replaces the module's own `load`. */
export function withLoad(loader: RouteLoader<any>, load: DataLoader<unknown, any>): RouteLoader<any> {
  return Object.assign(() => loader(), { load });
}

const guarded = (leaving: readonly Instance[]): boolean => leaving.some((at) => at.guards.length > 0);

/** Asks the guards of the pages a navigation discards, innermost first. One that throws keeps the page. */
async function mayLeave(leaving: readonly Instance[], to: RouteContext | null): Promise<boolean> {
  for (const at of [...leaving].reverse()) {
    for (const guard of at.guards) {
      try {
        if ((await guard(to)) === false) return false;
      } catch (cause) {
        console.error("nuclo-router: a beforeLeave guard threw — staying on the page", cause);
        return false;
      }
    }
  }
  return true;
}

function node(pattern: string, loader: RouteLoader): RouteNode {
  return { pattern, loader, segments: splitPath(pattern).length };
}

/** Resolves nesting into absolute patterns. A section object reused under two parents shares its loaders, so one module cache entry. */
function flatten(
  table: RouteTable,
  prefix: string | null = null,
  parents: Chain = [],
  out: Record<string, Chain> = {},
): Record<string, Chain> {
  const own = prefix === null ? undefined : (table["/"] ?? table["./"]);
  const chain = typeof own === "function" ? [...parents, node(prefix || "/", own)] : parents;
  for (const [key, value] of Object.entries(table)) {
    // Top-level keys are used verbatim, so "*" stays "*" and a stray "./x" is rejected by the matcher.
    const pattern = prefix === null ? key : normalizePath(`${prefix}/${key.replace(/^\.\//, "")}`);
    // The table's own page sits beside its parents, not under itself.
    const isSelf = prefix !== null && (key === "/" || key === "./");
    if (typeof value === "function") out[pattern] = [...(isSelf ? parents : chain), node(pattern, value)];
    else flatten(value, normalizeBase(pattern), chain, out);
  }
  return out;
}

function levels(entry: Entry): Instance[] {
  const out: Instance[] = [];
  for (let at: Instance | undefined = entry.root; at; at = at.children[0]) out.push(at);
  return out;
}

const leaf = (entry: Entry): Level => levels(entry).at(-1)!.level;

function build(lv: readonly Level[]): Instance | undefined {
  let child: Instance | undefined;
  for (let i = lv.length - 1; i >= 0; i--) child = { level: lv[i], children: child ? [child] : [], guards: [] };
  return child;
}

/** Renders one level with an outlet over its own children, so a child swap touches only that subtree. */
function renderLevel(instance: Instance, layer: Layer): ListRenderResult {
  const outlet: Outlet = () => list(() => instance.children, (child: Instance) => renderLevel(child, layer));
  // A re-run of the page (forceUpdate()) registers its guards again: the earlier run's are dropped.
  instance.guards.length = 0;
  const beforeLeave = (guard: LeaveGuard): void => void instance.guards.push(guard);
  return instance.level.component(instance.level.ctx, { layer, data: instance.level.data, outlet, beforeLeave });
}

function pick(mod: RouteModule, pattern: string): Shape {
  if (typeof mod === "function") return { component: mod };
  if (typeof mod?.default !== "function") {
    throw new Error(
      `nuclo-router: the module for "${pattern}" has no default export — use () => import("…").then(m => m.YourPage) to pick a named one`,
    );
  }
  return { component: mod.default, load: mod.load };
}

export function createRouter(table: RouteTable, options: RouterOptions = {}): Router {
  const routes = flatten(table);
  const match = createMatcher(routes);
  const base = normalizeBase(options.base);
  const { onNavigate, idleTimeout = 1000 } = options;
  /** Each parsed context's undecoded path, base stripped, so matches() matches what the router did instead of a decoded (lossy) path. */
  const rawPath = new WeakMap<RouteContext, string>();
  /** Modules by loader, an in-flight promise under the same key, so concurrent navigations share one import(). A failed load is evicted so it can be retried. */
  const cache = new Map<RouteLoader, Shape | Promise<Shape>>();
  /** The Route the router reads through: the last start() in the browser, the running run() on the server. */
  let active: Route | null = null;

  function activeRoute(): Route {
    if (!active) {
      throw new Error("nuclo-router: no active route — await router.start() first (on the server, render inside route.run())");
    }
    return active;
  }

  function load(at: RouteNode): Shape | Promise<Shape> {
    let hit = cache.get(at.loader);
    if (hit) return hit;
    const result = at.loader();
    hit = isPromise(result)
      ? result.then(
          (mod) => {
            const shape = pick(mod as RouteModule, at.pattern);
            cache.set(at.loader, shape);
            return shape;
          },
          (error: unknown) => {
            cache.delete(at.loader);
            throw error;
          },
        )
      : pick(result, at.pattern);
    cache.set(at.loader, hit);
    return hit;
  }

  function withData(shape: Shape, p: Planned, data: unknown): Level | Promise<Level> {
    return isPromise(data)
      ? data.then((value) => ({ ...p, component: shape.component, data: value }))
      : { ...p, component: shape.component, data };
  }

  /** Each level's module (cached) and data (never cached). `onWait` runs when something actually has to be waited for, so a loaded route never flips `pending`. */
  async function resolve(planned: readonly Planned[], onWait?: () => void): Promise<Level[]> {
    const parts = planned.map((p) => {
      const own = p.node.loader.load;
      // A withLoad() route's data starts beside the import, not after it.
      const early = own?.(p.ctx);
      const shape = load(p.node);
      const data = (loaded: Shape): unknown => (own ? early : loaded.load?.(p.ctx));
      // all() claims `early` now, so a rejection while the chunk is still loading is never unhandled.
      return isPromise(shape) || isPromise(early)
        ? Promise.all([shape, early]).then(([loaded]) => withData(loaded, p, data(loaded)))
        : withData(shape, p, data(shape));
    });
    if (parts.some(isPromise)) onWait?.();
    return Promise.all(parts);
  }

  /** The levels a match renders, outermost first. Parents share the leaf's params, search and hash, with their own pattern and slice of the path. */
  function plan(chain: Chain, ctx: RouteContext): Planned[] {
    const segs = splitPath(ctx.path);
    return chain.map((at, i) =>
      i === chain.length - 1
        ? { node: at, ctx }
        : { node: at, ctx: { ...ctx, pattern: at.pattern, path: joinSegments(segs.slice(0, at.segments)) } },
    );
  }

  const withBase = (path: string): string => (path === "/" ? base || "/" : base + path);

  /** The canonical app-relative href: base + path + ?search + #hash. */
  function hrefOf(ctx: RouteContext): string {
    const search = ctx.search.toString();
    return withBase(ctx.path) + (search ? `?${search}` : "") + ctx.hash;
  }

  function parse(href: string): { chain: Chain; ctx: RouteContext } | null {
    let url: URL;
    try {
      url = new URL(href, ORIGIN + (isBrowser ? here() : "/"));
    } catch {
      return null;
    }
    // Another site is never ours. Only a browser has an origin to compare; a server matches whatever it is handed.
    if (isBrowser && url.origin !== ORIGIN) return null;
    const inner = stripBase(url.pathname, base);
    const found = inner === null ? null : match(inner);
    if (!found) return null;
    const ctx = { path: found.path, pattern: found.pattern, params: found.params, search: url.searchParams, hash: url.hash, url: href };
    rawPath.set(ctx, inner!);
    return { chain: found.value, ctx };
  }

  function matches(table: Readonly<Record<string, MatchView>>): ListModifier {
    const find = createMatcher(table);
    /** Imported pages by the view that imported them; the promise while in flight. */
    const pages = new Map<MatchView, MatchPage | Promise<void>>();
    let last: { readonly at: RouteContext; readonly page: unknown; readonly view: MatchView; readonly ctx: RouteContext } | null = null;
    return list(
      () => {
        // The top layer's page, like route.path; nothing once stopped, like the outlet.
        const top = (active && rowsOf.get(active)?.())?.at(-1);
        const at = top && leaf(top).ctx;
        const found = at && find(rawPath.get(at)!);
        if (!found) return [];
        // A new row only when the route or the page's load state changed: otherwise the row keeps its DOM.
        const page = pages.get(found.value);
        if (last?.at !== at || last.page !== page) {
          last = { at, page, view: found.value, ctx: { ...at, pattern: found.pattern, params: found.params } };
        }
        return [last];
      },
      ({ view, ctx }) => {
        const page = pages.get(view);
        if (typeof page === "function") return page(ctx);
        if (page) return null;
        const out = view(ctx.params, ctx);
        if (!isPromise(out)) return out;
        // ponytail: a server render ships without a lazy view (it lands on the client); preload in start() if SSR needs it.
        pages.set(
          view,
          out
            .then((mod) => {
              pages.set(view, pick(mod, ctx.pattern).component as MatchPage);
              update();
            })
            .catch((cause: unknown) => {
              // Evicted, so the next navigation here retries.
              pages.delete(view);
              console.error(`nuclo-router: failed to load the view for "${ctx.pattern}"`, cause);
            }),
        );
        return null;
      },
    );
  }

  async function start(url?: string): Promise<Route> {
    const href = url ?? (isBrowser ? here() : "/");
    const parsed = parse(href);
    if (!parsed) throw new Error(`nuclo-router: no route matches "${href}" — add a "*" route to handle unknown paths`);
    // The whole chain: a deep link renders its layouts too, and on a server they must be in the first HTML.
    const resolved = await resolve(plan(parsed.chain, parsed.ctx));

    /** The layer stack: index 0 is the base page, push() appends. A reload always starts at depth 1. */
    const slot: Entry[] = [];
    let current: Entry = pushEntry(resolved);
    let pendingPath: string | null = null;
    let error: Error | null = null;
    let stopped = false;
    /** Inside run(): a retired Route still renders there. */
    let running = 0;
    /** The last history event handled, as depth + href: Safari fires popstate on load, and two layers can sit on one href. */
    let handled: string | null = null;
    /** Bumped by every navigation and by stop(): a module resolving under a stale generation is dropped. */
    let generation = 0;
    /** The current entry's INDEX_KEY, so a refused Back or Forward knows how far to walk back. */
    let index = 0;
    /** The newest entry's INDEX_KEY: the entries between `index` and it are Forward entries, until the next push drops them. */
    let last = 0;
    /** Set while walking a refused Back or Forward back: that popstate is the router's own. */
    let reverting = false;
    /** The href a navigation is landing on, while the DOM catches up and before history names it: search, hash and url read it. */
    let landing: string | null = null;
    const live = (): string => landing ?? here();

    /** Updates the DOM with `href` already live, then writes it to history: the page changes before the address bar. */
    function land(href: string, write: "pushState" | "replaceState", state: object): void {
      const url = new URL(href, window.location.href);
      landing = url.pathname + url.search + url.hash;
      try {
        update();
      } finally {
        // Written even if a page threw, so history still agrees with the stack.
        landing = null;
        window.history[write](state, "", href);
        if (write === "pushState") last = index;
        handled = null;
      }
    }

    function makeEntry(lv: readonly Level[], depth: number): Entry {
      return {
        root: build(lv)!,
        layer: {
          depth,
          push: <T,>(href: string) => pushLayer(href) as Promise<T | undefined>,
          replace: (href: string) => replaceLayer(depth, href),
          close: (result?: unknown) => closeLayer(depth, result),
        },
      };
    }

    function pushEntry(lv: readonly Level[]): Entry {
      const entry = makeEntry(lv, slot.length);
      slot.push(entry);
      return entry;
    }

    /** Resolves each discarded layer's push(), topmost first, with what close() left on it. */
    function settleAll(discarded: readonly Entry[]): void {
      for (const entry of [...discarded].reverse()) {
        const settle = entry.settle;
        entry.settle = undefined;
        settle?.(entry.result);
      }
    }

    /** Pops the stack down to `length`; settled after the DOM has caught up. */
    function trimTo(length: number): void {
      const discarded = slot.splice(length);
      current = slot[slot.length - 1];
      // A push() or go() still loading was asked for from a layer that is gone: it must not land over what is left.
      generation++;
      pendingPath = null;
      update();
      settleAll(discarded);
    }

    /** "./x", "../x", "." and ".." resolve against the active route's path as a directory; anything else passes through. */
    function abs(href: string): string {
      if (!/^\.\.?(?:\/|$)/.test(href)) return href;
      const url = new URL(href, `http://x${leaf(current).ctx.path}/`);
      return withBase(normalizePath(url.pathname)) + url.search + url.hash;
    }

    /**
     * The leading planned levels already mounted and unchanged, by pattern and path. The page itself is kept
     * through a query or hash change (it reads router.search). One with a load() refreshes on every visit,
     * `revisit` (going to the URL already shown) included, but a hash change within it is no visit: the hash
     * never reaches load().
     */
    function reusable(planned: readonly Planned[], revisit: boolean): Level[] {
      if (current.layer.depth !== 0 || slot.length !== 1) return [];
      const mounted = levels(current).map((at) => at.level);
      const kept: Level[] = [];
      for (const [i, have] of mounted.entries()) {
        const want = planned[i];
        if (!want || have.node.pattern !== want.node.pattern || have.ctx.path !== want.ctx.path) break;
        if (i === planned.length - 1) {
          const shape = cache.get(want.node.loader);
          if (!shape || isPromise(shape) || shape.component !== have.component) break;
          const hashOnly = !revisit && mounted.length === planned.length && have.ctx.search.toString() === want.ctx.search.toString();
          if ((shape.load || want.node.loader.load) && !hashOnly) break;
        }
        kept.push(have);
      }
      return kept;
    }

    /** Lands a navigation: `kept` leading levels stay mounted, `fresh` replace what was under them. An ordinary navigation is not a layer: open layers are dismissed. */
    function commit(kept: readonly Level[], fresh: readonly Level[], ctx: RouteContext, mode: "push" | "replace" | "pop", href: string): void {
      if (kept.length === 0) {
        const entry = makeEntry(fresh, 0);
        settleAll(slot.splice(0, slot.length, entry));
        current = entry;
      } else {
        const mounted = levels(current);
        // Graft onto the deepest kept level; nothing changed at all leaves the DOM alone.
        if (fresh.length > 0 || mounted.length > kept.length) {
          const branch = build(fresh);
          mounted[kept.length - 1].children.splice(0, Infinity, ...(branch ? [branch] : []));
        }
      }
      pendingPath = null;
      error = null;
      // A pop's URL is already in the address bar.
      if (mode === "pop") update();
      else land(href, mode === "push" ? "pushState" : "replaceState", { [INDEX_KEY]: mode === "push" ? ++index : index });
      if (mode !== "pop" && ctx.hash.length > 1) document.getElementById(decode(ctx.hash.slice(1)))?.scrollIntoView();
      // After the DOM caught up, so the hook can read the new page (focus its heading, say).
      onNavigate?.(ctx, mode);
    }

    /** `revert` walks a popstate back; a pop without one is not asked, since the router could not stay. */
    async function navigate(raw: string, mode: "push" | "replace" | "pop", revert?: () => void): Promise<void> {
      if (!isBrowser || stopped) return;
      const href = abs(raw);
      const parsed = parse(href);
      if (!parsed) {
        // Not ours: go() to it is a request to leave the app; a popstate onto it is an entry the router cannot render.
        if (mode !== "pop") {
          const leaving = slot.flatMap(levels);
          if (guarded(leaving) && !(await mayLeave(leaving, null))) return;
          return window.location.assign(href);
        }
        generation++;
        pendingPath = null;
        error = new Error(`nuclo-router: no route matches "${href}"`);
        update();
        return;
      }
      // Going where we already are (same path, query, hash) is not a new history entry. Retry after an error, or with layers open, still runs.
      const revisit = mode !== "pop" && new URL(href, window.location.href).href === window.location.href;
      if (mode === "push" && revisit && !error && pendingPath === null && slot.length <= 1) return;
      const planned = plan(parsed.chain, parsed.ctx);
      const kept = reusable(planned, revisit);
      // Awaited only when a guard is set, so an unguarded navigation starts loading in this tick.
      const leaving = kept.length > 0 ? levels(current).slice(kept.length) : slot.flatMap(levels);
      if (guarded(leaving) && (mode !== "pop" || revert)) {
        const before = generation;
        const stay = !(await mayLeave(leaving, parsed.ctx));
        // Overtaken while asking: the later navigation decides.
        if (stopped || generation !== before) return;
        if (stay) return revert?.();
      }
      const mine = ++generation;
      const wait = (): void => {
        pendingPath = parsed.ctx.path;
        error = null;
        update();
      };
      let fresh: Level[];
      try {
        fresh = await resolve(planned.slice(kept.length), wait);
      } catch (cause) {
        if (generation !== mine) return;
        pendingPath = null;
        error = toError(cause);
        // Logged so the failure is never silent, even if nothing renders `error`.
        console.error(`nuclo-router: failed to load "${parsed.ctx.path}"`, cause);
        update();
        return;
      }
      await afterPaint();
      if (generation !== mine) return;
      // History is written once the page is on screen, so the address bar never names a page that is not.
      commit(kept, fresh, parsed.ctx, mode, href);
    }

    /**
     * The page a push() or a layer's replace() is about to show, loaded: nothing when a guard of `leaving`
     * kept its page, or when another navigation overtook this one. `method` names the caller in the error.
     */
    async function loadLayer(raw: string, method: string, leaving: readonly Instance[] = []): Promise<{ href: string; ctx: RouteContext; resolved: Level[] } | undefined> {
      const href = abs(raw);
      const parsed = parse(href);
      if (!parsed) throw new Error(`nuclo-router: ${method}("${raw}") — no route matches it`);
      if (guarded(leaving)) {
        const before = generation;
        const stay = !(await mayLeave(leaving, parsed.ctx));
        if (stopped || generation !== before || stay) return undefined;
      }
      const mine = ++generation;
      // A layer renders the matched page alone: its layouts are already in the row beneath.
      const wait = (): void => {
        pendingPath = parsed.ctx.path;
        error = null;
        update();
      };
      let resolved: Level[];
      try {
        resolved = await resolve(plan(parsed.chain, parsed.ctx).slice(-1), wait);
      } catch (cause) {
        if (generation === mine) {
          pendingPath = null;
          update();
        }
        // Rejected rather than surfaced: nothing opened, and the caller is awaiting.
        throw toError(cause);
      }
      await afterPaint();
      // Overtaken by a navigation, or retired: open nothing.
      if (stopped || generation !== mine) return undefined;
      pendingPath = null;
      error = null;
      return { href, ctx: parsed.ctx, resolved };
    }

    async function pushLayer(raw: string): Promise<unknown> {
      if (!isBrowser || stopped) return undefined;
      const loaded = await loadLayer(raw, "push");
      if (!loaded) return undefined;
      const entry = pushEntry(loaded.resolved);
      current = entry;
      // History once the layer is on screen, so a failed push leaves the URL alone. Back now closes this layer.
      land(loaded.href, "pushState", { [DEPTH_KEY]: entry.layer.depth, [INDEX_KEY]: ++index });
      onNavigate?.(loaded.ctx, "layer");
      return new Promise((settle) => {
        entry.settle = settle;
      });
    }

    /** A layer's replace(): a new row in the old one's place, on the old one's history entry. */
    async function replaceLayer(depth: number, raw: string): Promise<void> {
      if (!isBrowser || stopped) return;
      if (depth === 0) return navigate(raw, "replace");
      // ponytail: only the top layer; one beneath would have to walk history back over those above it first.
      if (depth !== slot.length - 1) return;
      const old = slot[depth];
      const loaded = await loadLayer(raw, "replace", levels(old));
      // Any close or navigation since bumped the generation, so `old` is still the top row here.
      if (!loaded) return;
      const entry = makeEntry(loaded.resolved, depth);
      // The push() that opened this place is still waiting: it resolves with what the new page closes with.
      entry.settle = old.settle;
      old.settle = undefined;
      slot[depth] = entry;
      current = entry;
      land(loaded.href, "replaceState", { [DEPTH_KEY]: depth, [INDEX_KEY]: index });
      onNavigate?.(loaded.ctx, "replace");
    }

    /** close() records the result and walks history back, so Back and close() are one code path. */
    function closeLayer(depth: number, result: unknown): void {
      if (!isBrowser || stopped || depth < 1 || depth >= slot.length) return;
      // Closing overtakes a push() still loading, now: history.go() below only reports back a task later.
      generation++;
      // Nothing is on its way any more, even if a guard goes on to refuse the close.
      if (pendingPath !== null) {
        pendingPath = null;
        update();
      }
      slot[depth].result = result;
      const steps = slot.length - depth;
      if (steps < window.history.length - (last - index)) return window.history.go(-steps);
      // Browsers keep about 50 entries a tab and drop the oldest, so a deep enough stack
      // has lost the entry beneath this layer, and history.go() would do nothing. Close
      // here instead, and rewrite the current entry to the layer that is left.
      const leaving = slot.slice(depth).flatMap(levels);
      const drop = (): void => {
        window.history.replaceState({ [DEPTH_KEY]: depth - 1, [INDEX_KEY]: index }, "", hrefOf(leaf(slot[depth - 1]).ctx));
        handled = null;
        trimTo(depth);
        onNavigate?.(leaf(current).ctx, "pop");
      };
      if (!guarded(leaving)) return drop();
      const before = generation;
      void mayLeave(leaving, leaf(slot[depth - 1]).ctx).then((leave) => {
        if (stopped || generation !== before) return;
        if (leave) drop();
        else for (const entry of slot.slice(depth)) entry.result = undefined;
      });
    }

    const locationKey = (): string => `${depthOf(window.history.state)} ${here()}`;

    function onLocationChange(): void {
      if (reverting) {
        reverting = false;
        handled = locationKey();
        return;
      }
      const key = locationKey();
      if (key === handled) return;
      handled = key;
      // How far Back or Forward moved. An entry the router did not write (a native #fragment) has no index, and cannot be walked back.
      const to = indexOf(window.history.state);
      const delta = to === null ? 0 : to - index;
      index = to ?? index;
      last = Math.max(last, index);
      const revert = delta
        ? (): void => {
            index -= delta;
            reverting = true;
            window.history.go(-delta);
          }
        : undefined;
      // Back out of open layers: the depth in history.state is the authority, however many entries were jumped.
      const target = depthOf(window.history.state) + 1;
      if (target < slot.length) {
        const pop = (): void => {
          trimTo(target);
          onNavigate?.(leaf(current).ctx, "pop");
        };
        const leaving = slot.slice(target).flatMap(levels);
        if (!revert || !guarded(leaving)) return pop();
        const before = generation;
        void mayLeave(leaving, leaf(slot[target - 1]).ctx).then((leave) => {
          if (stopped || generation !== before) return;
          if (leave) return pop();
          // Staying: what close() asked to resolve with no longer applies.
          for (const entry of slot.slice(target)) entry.result = undefined;
          revert();
        });
        return;
      }
      // Anything else replaces the stack, Forward into a layer the router no longer holds included.
      void navigate(here(), "pop", revert);
    }

    function onClick(event: MouseEvent): void {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a");
      // The attribute, not anchor.href: an SVG <a> has no string href.
      const attr = anchor?.getAttribute("href");
      if (!anchor || !attr || attr[0] === "#" || anchor.hasAttribute("download") || anchor.getAttribute("data-nuclo-router") === "off") return;
      const target = anchor.getAttribute("target");
      if ((target && target !== "_self") || anchor.relList?.contains("external")) return;
      let url: URL;
      try {
        url = new URL(abs(attr), ORIGIN + here());
      } catch {
        return;
      }
      if (url.origin !== ORIGIN) return;
      const href = url.pathname + url.search + url.hash;
      // Not ours (outside base, or unmatched): a real navigation, which keeps a server-rendered 404 reachable.
      const to = parse(href);
      if (!to) return;
      const from = parse(here());
      if (from && from.ctx.path === to.ctx.path && from.ctx.search.toString() === to.ctx.search.toString()) {
        // A fragment to scroll to is the browser's job. The same URL would only reload: swallow it, unless it drops a fragment, and land at the top as the reload would.
        if (url.hash) return;
        event.preventDefault();
        window.scrollTo(0, 0);
        if (from.ctx.hash) void navigate(href, "push");
        return;
      }
      event.preventDefault();
      void navigate(href, "push");
    }

    /** A press on a link starts loading its route's modules, so the click that follows finds them on their way. Data waits for the click. */
    function onPress(event: PointerEvent): void {
      const attr = (event.target as Element | null)?.closest?.("a")?.getAttribute("href");
      const to = attr && attr[0] !== "#" ? parse(abs(attr)) : null;
      for (const at of to?.chain ?? []) {
        try {
          const shape = load(at);
          // A failure is the click's to report.
          if (isPromise(shape)) shape.catch(() => {});
        } catch {
          // Likewise a loader that throws.
        }
      }
    }

    /** When the user last did something: the preloader only runs once idleTimeout ms have passed since. */
    let lastInput = 0;
    const onInput = () => {
      lastInput = Date.now();
    };
    /** Ends the wait in progress; stop() calls it so preload() exits and drops its listeners with the Route. */
    let endWait = (): void => {};

    /** Resolves in the browser's next idle slice, once the user has left the page alone for idleTimeout. */
    const idle = (): Promise<void> =>
      new Promise((done) => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const check = () => {
          // A navigation the user is waiting for counts as activity.
          if (pendingPath !== null) lastInput = Date.now();
          const left = lastInput + idleTimeout - Date.now();
          if (stopped) done();
          else if (left > 0) timer = setTimeout(check, left);
          else if (typeof requestIdleCallback === "function") requestIdleCallback(() => done());
          else done();
        };
        endWait = () => {
          clearTimeout(timer);
          done();
        };
        check();
      });

    /** Warms every route's module, one per idle slice, while the page has been left alone for idleTimeout. Modules only: a data loader has no context here. */
    async function preload(): Promise<void> {
      // Loading the page is activity too: the first module waits a full quiet period.
      lastInput = Date.now();
      for (const type of ACTIVITY) window.addEventListener(type, onInput, { capture: true, passive: true });
      try {
        const seen = new Set<RouteLoader>();
        for (const at of Object.values(routes).flat()) {
          if (seen.has(at.loader) || cache.has(at.loader)) continue;
          seen.add(at.loader);
          // ponytail: an idle slice already asked for still runs after stop(); it only resolves a settled wait.
          do await idle();
          while (!stopped && pendingPath !== null);
          if (stopped) return;
          try {
            await load(at);
          } catch {
            // A preload failure is not the user's problem.
          }
        }
      } finally {
        for (const type of ACTIVITY) window.removeEventListener(type, onInput, true);
      }
    }

    const route: Route = {
      get path() {
        return leaf(current).ctx.path;
      },
      get pattern() {
        return leaf(current).ctx.pattern;
      },
      get params() {
        return leaf(current).ctx.params;
      },
      /** Live, like `hash`: a query-only navigation keeps the page, which reads this instead of its ctx. */
      get search() {
        return isBrowser && !stopped ? new URL(live(), ORIGIN).searchParams : leaf(current).ctx.search;
      },
      /** Live, like `url`: an in-page anchor changes the fragment without a navigation. */
      get hash() {
        if (!isBrowser || stopped) return leaf(current).ctx.hash;
        const href = live();
        const at = href.indexOf("#");
        return at === -1 ? "" : href.slice(at);
      },
      /** The live app-relative href, base included. */
      get url() {
        return isBrowser && !stopped ? live() : hrefOf(leaf(current).ctx);
      },
      get pending() {
        return pendingPath !== null;
      },
      get error() {
        return error;
      },
      get data() {
        return leaf(current).data;
      },
      get depth() {
        return slot.length;
      },
      run: (fn) => {
        const previous = active;
        active = route;
        running++;
        try {
          return fn();
        } finally {
          running--;
          active = previous;
        }
      },
      go: (href, navOptions) => navigate(href, navOptions?.replace ? "replace" : "push"),
      push: <T,>(href: string) => pushLayer(href) as Promise<T | undefined>,
      // Resolved at render time, so the markup that ships is absolute and correct without JavaScript.
      href: (path) => {
        const resolved = abs(path);
        return resolved !== path ? resolved : withBase(normalizePath(path));
      },
      stop: () => {
        if (stopped) return;
        stopped = true;
        // Nothing can commit after stop(), and no push() is left awaiting.
        generation++;
        settleAll(slot.splice(1));
        current = slot[0];
        pendingPath = null;
        if (isBrowser) {
          window.removeEventListener("popstate", onLocationChange);
          document.removeEventListener("click", onClick);
          document.removeEventListener("pointerdown", onPress, true);
          endWait();
          // The rows are [] now: the outlet empties.
          update();
        }
      },
    };

    rowsOf.set(route, () => (stopped && !running ? [] : slot));

    if (isBrowser) {
      // One page, one Route: a second start() (HMR, a re-mount) retires the previous one.
      active?.stop();
      active = route;
      // Seeded with the current location: a popstate some browsers fire on load changes nothing.
      handled = locationKey();
      // A reload keeps the entry's index; a fresh entry is stamped 0. Its depth goes:
      // a reloaded layer is the base page now, and a stale depth would make Back
      // onto it rebuild the stack instead of popping.
      index = indexOf(window.history.state) ?? 0;
      last = index;
      window.history.replaceState({ ...window.history.state, [DEPTH_KEY]: 0, [INDEX_KEY]: index }, "");
      window.addEventListener("popstate", onLocationChange);
      document.addEventListener("click", onClick);
      document.addEventListener("pointerdown", onPress, { capture: true, passive: true });
      onNavigate?.(leaf(current).ctx, "start");
      // An app rendered before start() resolved has an empty outlet until now.
      update();
      if (options.preload !== false && !constrained()) void preload();
    }
    return route;
  }

  const router = {
    start,
    match: (url?: string) => parse(url ?? (isBrowser ? here() : "/"))?.ctx ?? null,
    stop: () => active?.stop(),
    outlet: () =>
      list(
        () => (active && rowsOf.get(active)?.()) || [],
        (entry: Entry) => renderLevel(entry.root, entry.layer),
      ),
    matches,
  } as Router;
  for (const key of DELEGATED) {
    Object.defineProperty(router, key, { get: () => activeRoute()[key], enumerable: true });
  }
  return router;
}

/** The Route members the router reads through to its active Route. */
const DELEGATED = [
  "path", "pattern", "params", "search", "hash", "url", "pending", "error", "data", "depth", "go", "push", "href",
] as const satisfies ReadonlyArray<Exclude<keyof Route, "run" | "stop">>;
