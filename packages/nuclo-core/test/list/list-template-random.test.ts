/// <reference path="../../types/index.d.ts" />
// @vitest-environment jsdom
/**
 * Randomized comparison of list() row templates with the normal build.
 *
 * Each seed draws a row shape out of every construct the template handles (or
 * has to decline): text, reactive text, attributes of every kind, class
 * sources in any mix, style objects and resolvers, handlers in their three
 * forms, children, when() blocks with any content. Two lists render the same
 * items with it — one left to use the template, one pinned to the normal
 * build — then the same random edits hit both (toggle, relabel, swap, remove,
 * insert, reverse, clear) with an update() after each.
 *
 * After every update the two must match: markup (marker comments included),
 * form values, which handlers fire for which row, and how often content
 * mounted and was destroyed. The shape is data, so a failure prints the seed
 * and the shape that produced it.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { createListRuntime } from "../../src/list/runtime";
import { update } from "../../src/update/update";
import "../../src";

type Mods = (...mods: unknown[]) => unknown;

interface Item {
  id: number;
  label: string;
  on: boolean;
}

/** Deterministic PRNG (mulberry32). */
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── shapes (plain data) ─────────────────────────────────────────────────────

type Value =
  | ["const", string | number | boolean | null]
  | ["id"] // per-row static
  | ["num"] // per-row static number
  | ["kind"] // per-row static input type
  | ["label"] // per-row static, captured at build
  | ["fn-label"] // () => item.label
  | ["fn-on", string, string | null] // () => (item.on ? a : b)
  | ["style", Record<string, string>]
  | ["fn-style", string] // () => ({ [prop]: by item.on, width by id })
  | ["handler"];

type Mod =
  | ["text", Value]
  | ["null"]
  | ["attrs", Array<[string, Value]>]
  | ["class-fn", string, string] // () => ({ className: item.on ? a : b })
  | ["on"]
  | ["el", El]
  | ["when", string, Content[], Content[] | null]
  | ["list"] // an opaque modifier: list() of two static rows
  | ["node"] // an element the render function built itself, by calling a factory
  | ["select", Value, Value, Value]; // select({ value }, option({ value }), option({ value }))

type Content = Mod;

interface El {
  tag: string;
  mods: Mod[];
}

const TAGS = ["div", "span", "b", "em", "p"];
const CLASSES = ["a", "b", "a b", "on", "", " ", "x  y"];

function pick<T>(r: () => number, from: readonly T[]): T {
  return from[Math.floor(r() * from.length)]!;
}

function genValue(r: () => number, key: string): Value {
  if (key === "style") {
    const roll = r();
    if (roll < 0.45) return ["style", pick(r, [{ color: "red" }, { color: "blue", width: "2px" }, {}, { margin: "1px", marginTop: "3px" }])];
    if (roll < 0.9) return ["fn-style", pick(r, ["color", "opacity"])];
    return ["const", null];
  }
  if (key === "onClick" || key === "onclick") return r() < 0.9 ? ["handler"] : ["const", null];
  if (key === "className" || key === "class") {
    const roll = r();
    if (roll < 0.4) return ["const", pick(r, CLASSES)];
    if (roll < 0.5) return ["id"];
    if (roll < 0.9 && key === "className") return ["fn-on", pick(r, CLASSES), pick(r, [...CLASSES, null])];
    return ["const", null];
  }
  if (key === "hidden") return pick(r, [["const", true], ["const", false], ["fn-on", "x", null]] as Value[]);
  const roll = r();
  if (roll < 0.3) return ["const", pick(r, ["v", "", 0, 7, null])];
  if (roll < 0.5) return ["id"];
  if (roll < 0.6) return ["label"];
  if (roll < 0.8) return ["fn-label"];
  return ["fn-on", "yes", pick(r, ["no", null, ""])];
}

function genAttrs(r: () => number, tag: string): Mod {
  const keys = tag === "input"
    ? ["value", "value", "max", "min", "step", "type", "type", "title"]
    : ["title", "lang", "className", "className", "class", "data-x", "style", "onClick", "onclick", "hidden", "id"];
  const entries: Array<[string, Value]> = [];
  const count = 1 + Math.floor(r() * 3);
  for (let i = 0; i < count; i++) {
    const key = pick(r, keys);
    if (entries.some(([k]) => k === key)) continue;
    // Bounds, types and values of every kind: an <input>'s value depends on
    // the order they are written in.
    if (tag === "input" && key === "type") entries.push([key, pick(r, [["const", "range"], ["const", "range"], ["const", "text"], ["const", "number"], ["kind"]] as Value[])]);
    else if (tag === "input") entries.push([key, pick(r, [["const", 150], ["const", 5], ["const", "50"], ["id"], ["num"], ["fn-on", "40", "60"], ["fn-on", "7", null], ["const", null]] as Value[])]);
    else entries.push([key, genValue(r, key)]);
  }
  return ["attrs", entries];
}

function genWhen(r: () => number, depth: number, inContent: boolean): Mod {
  const content = (): Content[] => {
    const items: Content[] = [];
    const count = 1 + Math.floor(r() * 2);
    for (let i = 0; i < count; i++) {
      const roll = r();
      if (roll < 0.3) items.push(["text", pick(r, [["const", "w"], ["label"], ["id"]] as Value[])]);
      else if (roll < 0.75) items.push(["el", genEl(r, depth + 1, true)]);
      else if (roll < 0.87 && depth < 3) items.push(genWhen(r, depth + 1, inContent));
      // What a block on a template element must not hold; fine inside content.
      else if (roll < 0.91) items.push(["attrs", [["title", ["const", "from-when"]]]]);
      else if (roll < 0.93) items.push(["text", ["fn-label"]]);
      else if (roll < 0.94) items.push(["node"]);
      else if (roll < 0.97) items.push(["list"]);
      else items.push(["on"]);
    }
    return items;
  };
  return ["when", pick(r, ["on", "off", "big", "true"]), content(), r() < 0.4 ? content() : null];
}

function genEl(r: () => number, depth: number, inContent: boolean): El {
  const tag = r() < 0.1 ? "input" : pick(r, TAGS);
  const mods: Mod[] = [];
  if (tag === "input") {
    const count = 1 + Math.floor(r() * 3);
    for (let i = 0; i < count; i++) mods.push(genAttrs(r, tag));
    return { tag, mods };
  }
  const count = Math.floor(r() * 6);
  for (let i = 0; i < count; i++) {
    const roll = r();
    if (roll < 0.14) mods.push(["text", pick(r, [["const", "t"], ["const", 3], ["const", ""], ["label"], ["id"]] as Value[])]);
    else if (roll < 0.26) mods.push(["text", pick(r, [["fn-label"], ["fn-on", "T", null], ["fn-on", "T", ""]] as Value[])]);
    else if (roll < 0.3) mods.push(["null"]);
    else if (roll < 0.56) mods.push(genAttrs(r, tag));
    else if (roll < 0.61) mods.push(["class-fn", pick(r, CLASSES), pick(r, CLASSES)]);
    else if (roll < 0.62) mods.push(["node"]);
    else if (roll < 0.63) {
      const optionValue = (): Value => pick(r, [["const", "i0"], ["const", "i1"], ["id"], ["fn-on", "i0", "i2"]] as Value[]);
      mods.push(["select", pick(r, [["const", "i1"], ["id"], ["const", "zz"]] as Value[]), optionValue(), optionValue()]);
    }
    else if (roll < 0.67) mods.push(["on"]);
    else if (roll < 0.82 && depth < 3) mods.push(["el", genEl(r, depth + 1, inContent)]);
    else if (roll < 0.97 && depth < 3) mods.push(genWhen(r, depth, inContent));
    else if (inContent) mods.push(["list"]);
  }
  return { tag, mods };
}

// ── shape → modifiers for one row ───────────────────────────────────────────

interface Env {
  /** Which list this row is in; handlers and hooks report under it. */
  log: string[];
}

function value(v: Value, item: Item, env: Env, path: string): unknown {
  switch (v[0]) {
    case "const": return v[1];
    case "id": return `i${item.id % 3}`;
    case "num": return 20 + (item.id % 4) * 45;
    case "kind": return item.id % 3 === 1 ? "text" : "range";
    case "label": return item.label;
    case "fn-label": return () => item.label;
    case "fn-on": return () => (item.on ? v[1] : v[2]);
    case "style": return { ...v[1] };
    case "fn-style": return () => ({ [v[1]]: item.on ? (v[1] === "color" ? "red" : "0.5") : "", width: `${item.id % 4}px` });
    case "handler": return () => { env.log.push(`click ${item.id} ${path}`); };
  }
}

const g = globalThis as unknown as Record<string, Mods>;

function modsOf(mods: Mod[], item: Item, env: Env, path: string, inContent: boolean): unknown[] {
  return mods.map((mod, i) => {
    const at = `${path}/${i}`;
    switch (mod[0]) {
      case "text": return value(mod[1], item, env, at);
      case "null": return null;
      case "attrs": {
        const attrs: Record<string, unknown> = {};
        for (const [key, v] of mod[1]) attrs[key] = value(v, item, env, `${at}.${key}`);
        return attrs;
      }
      case "class-fn": return () => ({ className: item.on ? mod[1] : mod[2] });
      case "on": return on("click", () => { env.log.push(`on ${item.id} ${at}`); });
      case "el": return element(mod[1], item, env, at, inContent);
      case "when": {
        const cond = mod[1] === "on" ? () => item.on : mod[1] === "off" ? () => !item.on : mod[1] === "big" ? () => item.id > 2 : () => true;
        const block = when(cond, ...(modsOf(mod[2], item, env, `${at}?`, true) as never[]));
        return mod[3] ? block.else(...(modsOf(mod[3], item, env, `${at}:`, true) as never[])) : block;
      }
      case "list": return list(() => [1, 2], (n: number) => g.b!(`${n}`) as never);
      case "node": return (g.b!(item.label) as (parent: Element, index: number) => Element)(document.createElement("i"), 0);
      case "select": {
        const [, picked, first, second] = mod;
        return g.select!(
          { value: value(picked, item, env, at) },
          g.option!({ value: value(first, item, env, at) }, "A"),
          g.option!({ value: value(second, item, env, at) }, "B"),
        );
      }
    }
  });
}

function element(el: El, item: Item, env: Env, path: string, inContent: boolean): unknown {
  const mods = modsOf(el.mods, item, env, path, inContent);
  // Content elements report their lifecycle: it must run once per row either way.
  if (inContent && el.tag !== "input") {
    mods.push({
      onMount: () => { env.log.push(`mount ${item.id} ${path}`); },
      onDestroy: () => { env.log.push(`destroy ${item.id} ${path}`); },
    });
  }
  return g[el.tag]!(...mods);
}

// ── the comparison ──────────────────────────────────────────────────────────

let host: HTMLElement;

beforeEach(() => {
  document.body.innerHTML = "";
  host = document.createElement("main");
  document.body.appendChild(host);
});

interface Side {
  root: HTMLElement;
  env: Env;
  templated: () => boolean;
}

function mountSide(shapes: El[], items: () => Item[], normal: boolean): Side {
  const root = document.createElement("section");
  host.appendChild(root);
  const env: Env = { log: [] };
  let open = false;
  const runtime = createListRuntime(
    () => (open ? items() : []),
    ((item: Item) => element(shapes[item.id % shapes.length]!, item, env, "", false)) as never,
    root as never,
    0,
  );
  // Pinned to the normal build before the first row exists.
  if (normal) runtime.template = null;
  open = true;
  return { root, env, templated: () => !!runtime.template };
}

/** innerHTML with attributes sorted: a cloned row sets them in another order. */
function html(node: Node): string {
  if (node instanceof Comment) return `<!--${node.data}-->`;
  if (!(node instanceof Element)) return node.textContent ?? "";
  const attrs = Array.from(node.attributes, (a) => ` ${a.name}="${a.value}"`).sort().join("");
  return `<${node.localName}${attrs}>${Array.from(node.childNodes, html).join("")}</${node.localName}>`;
}

function state(side: Side) {
  const inputs = Array.from(side.root.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select"), (el) => `${el.type}=${el.value}`);
  return { html: Array.from(side.root.childNodes, html).join(""), inputs };
}

/** Clicks every element and returns what fired, in order. */
function clicks(side: Side) {
  side.env.log.length = 0;
  for (const el of side.root.querySelectorAll("*")) el.dispatchEvent(new Event("click"));
  return side.env.log.splice(0);
}

function run(seed: number): boolean {
  const r = prng(seed);
  // Mostly one shape for every row; sometimes rows alternate between two.
  const shapes = [genEl(r, 0, false)];
  if (r() < 0.25) shapes.push(genEl(r, 0, false));
  else if (r() < 0.15) shapes.push(structuredClone(shapes[0]!), genEl(r, 0, false));

  let nextId = 0;
  const make = (): Item => {
    const id = nextId++;
    return { id, label: `L${id}`, on: r() < 0.5 };
  };
  let items: Item[] = Array.from({ length: 5 }, make);
  const template = mountSide(shapes, () => items, false);
  const normal = mountSide(shapes, () => items, true);

  const check = (step: string) => {
    const where = `seed ${seed}, ${step}\n${JSON.stringify(shapes)}`;
    expect(state(template), where).toEqual(state(normal));
    expect(template.env.log, where).toEqual(normal.env.log);
    expect(clicks(template), where).toEqual(clicks(normal));
  };

  update();
  check("mount");
  const used = template.templated();

  for (let step = 0; step < 8; step++) {
    const roll = r();
    let op: string;
    if (items.length === 0 || roll < 0.12) {
      const at = Math.floor(r() * (items.length + 1));
      items = [...items.slice(0, at), make(), make(), ...items.slice(at)];
      op = "insert";
    } else if (roll < 0.4) {
      pick(r, items).on = !pick(r, items).on;
      for (const item of items) if (r() < 0.3) item.on = !item.on;
      op = "toggle";
    } else if (roll < 0.55) {
      pick(r, items).label += "!";
      op = "relabel";
    } else if (roll < 0.68 && items.length > 1) {
      const a = Math.floor(r() * items.length);
      const b = Math.floor(r() * items.length);
      items = items.slice();
      [items[a], items[b]] = [items[b]!, items[a]!];
      op = "swap";
    } else if (roll < 0.82) {
      const gone = pick(r, items);
      items = items.filter((item) => item !== gone);
      op = "remove";
    } else if (roll < 0.92) {
      items = items.slice().reverse();
      op = "reverse";
    } else {
      items = [];
      op = "clear";
    }
    update();
    check(`step ${step} (${op})`);
  }

  // Rows gone: nothing they held may still answer.
  const leftovers = [template, normal].map((side) => Array.from(side.root.querySelectorAll("*")));
  items = [];
  update();
  check("final clear");
  for (const [i, side] of [template, normal].entries()) {
    side.env.log.length = 0;
    for (const el of leftovers[i]!) el.dispatchEvent(new Event("click"));
    expect(side.env.log, `seed ${seed}, handlers after removal`).toEqual([]);
  }
  host.textContent = "";
  return used;
}

describe("list() row template — random shapes behave like the normal build", () => {
  // NUCLO_RANDOM_SEEDS=50000 widens the search when the template changes.
  const SEEDS = Number(process.env.NUCLO_RANDOM_SEEDS) || 1200;
  const PER_TEST = 100;
  let templated = 0;
  for (let from = 0; from < SEEDS; from += PER_TEST) {
    it(`seeds ${from}–${from + PER_TEST - 1}`, async () => {
      for (let seed = from; seed < from + PER_TEST; seed++) if (run(seed)) templated++;
      // A WeakRef keeps its target until the running task ends: without this
      // a wide run holds every row it ever built.
      await new Promise((resolve) => setTimeout(resolve));
    });
  }
  it("exercises the template, not only its fallback", () => {
    // Roughly a third of the shapes are ones the template takes on.
    expect(templated).toBeGreaterThan(SEEDS / 5);
  });
});
