/**
 * Row-template cloning for list().
 *
 * Building a row through the normal pipeline costs one createElement + a full
 * modifier pass per element. For a keyed list every row comes from the same
 * render function, so the structure is identical across rows and only the
 * leaves differ (text values, event handlers, reactive resolvers, and —
 * rarely — static attribute values). This module:
 *
 *  1. analyzes the first row's factory tree (via the internal factory
 *     metadata symbols) and, when every modifier falls into a supported
 *     shape, records a slot program for the row;
 *  2. builds a skeleton from the first row's static slots only (no reactive
 *     value, no handler, no when() content — see buildStaticRow());
 *  3. builds every row, the first included, as skeleton.cloneNode(true) + a
 *     patch pass that walks the row's factory tree in lockstep with the slot
 *     program.
 *
 * on() modifiers for native DOM events are supported: they only attach a
 * listener to their parent, so each clone replays them exactly as the normal
 * build would (cloneNode never copies addEventListener listeners, so the
 * skeleton itself stays listener-free).
 *
 * Reactive attributes (`{ title: () => … }`, a `style` resolver included) are
 * record-owned leaves like reactive text; a static style object is assigned
 * to each clone. A resolver
 * returning a css()/cx() result (`() => cx(…)`) is a reactive className leaf.
 * A reactive className may follow one static className on the same element:
 * each row then merges the two exactly as the normal build does.
 *
 * A when() block is not part of the skeleton: each clone renders its own, in
 * place, through the normal build (see SLOT_WHEN). Its content is whatever
 * the row's render function gave it, rebuilt out of real factories.
 *
 * Any construct outside the supported shape (on("mount") /
 * on("destroy") and other arbitrary NodeModFns, nested list(), node
 * children, text resolvers returning non-primitives, the same attribute
 * set twice on one element, an <input> whose value a later object shapes or
 * that has none under reactive bounds, a property that replaces the children
 * next to children, SVG) bails to the normal build path —
 * the template is per-list state, so unsupported lists simply never activate
 * it. A per-row shape mismatch (heterogeneous render output) deactivates the
 * template for that list and rebuilds the row normally.
 */

import { getFactoryMods, getFactoryTag, isEventModifier } from "../element/factory-meta";
import { applyAttributes, setAttributeValue } from "../element/attributes";
import { eventAttributeToProperty, setEventAttribute } from "../element/event-attributes";
import { applyReactiveStyle, assignInlineStyles } from "../element/inline-style";
import { removeAllListeners } from "../element/events";
import { hasClassTokens, mergedClassName } from "../element/class-name";
import { classNameOf, isClassNameOnlyObject } from "../element/modifiers";
import { isNode } from "../shared/type-guards";
import { cleanupNodeTree } from "../shared/dom";
import { isWhen, renderWhen, whenProducesNodes } from "../when/builder";
import type { AttributeResolverRecord } from "../update/registry";
import { logError } from "../shared/errors";
import { createAttributeRecord, updateAttributeRecord } from "../update/reactive-attributes";
import { toText } from "../update/reactive-text";

export const LEAF_TEXT = 0;
export const LEAF_CLASSNAME = 1;
/** A reactive attribute: the `fn` slot holds its AttributeResolverRecord, `last` is unused. */
export const LEAF_ATTR = 2;
/** A reactive className whose resolver returns a css()/cx() result. */
export const LEAF_CLASS_OBJECT = 3;

/**
 * A reactive className merged with a static one has no kind constant: its
 * `kind` slot holds that row's static className (the only string kind), `fn`
 * resolves the reactive class string and `last` is its last value.
 */

/** Array slots per leaf in RowLeaves: kind, node, resolver, last value. */
export const LEAF_STRIDE = 4;

/**
 * A clone's dynamic leaves, owned by its list record instead of the global
 * reactive registries: template rows have a known lifetime (they live and die
 * with their record), so update() can flush them with a tight array walk —
 * no WeakRef/WeakMap bookkeeping per row, nothing for the GC sweeps to prune.
 *
 * Stored flat — [kind, node, fn, last, kind, node, fn, last, ...] — rather
 * than as one object per leaf: a row costs a single small array instead of an
 * array plus an object per leaf, which is the bulk of a template row's
 * retained bookkeeping and allocation.
 *
 * After the leaves come the row's delegated `on*` handlers, one per handler
 * (see TemplateNode.held).
 */
export type RowLeaves = unknown[];

export const SLOT_ATTRS = 0;
export const SLOT_TEXT = 1;
export const SLOT_REACTIVE_TEXT = 2;
export const SLOT_CHILD = 3;
export const SLOT_NULL = 4;
export const SLOT_EVENT = 5;
/** A zero-arity modifier returning a css()/cx() result: a reactive className, no node. */
export const SLOT_CLASS = 6;
/**
 * A when() block. The skeleton holds nothing for it: every clone renders the
 * row's own block at its place among the children, exactly as the normal
 * build would, and update() keeps it current like any other when().
 */
export const SLOT_WHEN = 7;

export const ATTR_STATIC = 0;
export const ATTR_EVENT = 1;
export const ATTR_REACTIVE_CLASSNAME = 2;
export const ATTR_NULL = 3;
export const ATTR_REACTIVE = 4;
export const ATTR_STYLE = 5;
/** A static attribute every row must give the first row's value (see settleInput()). */
export const ATTR_FIXED = 6;
/** An <input>'s static value: every row writes it, after the object's other keys. */
export const ATTR_INPUT_VALUE = 7;
/** A <select>'s static value: applied once the row's options are patched, as the element factory does. */
export const ATTR_SELECT_VALUE = 8;

/** Kinds whose row value is a plain attribute value (what buildStaticRow() applies). */
const isStaticKind = (kind: number) => kind === ATTR_STATIC || kind >= ATTR_FIXED;

export interface AttrSpec {
  key: string;
  kind: number;
  /** Static attrs: element exposes the key as a property (filled from the skeleton). */
  prop: boolean;
  /**
   * Static attrs: a skeleton clone already carries the first-row value, so a
   * row with that same value needs no write. False for state cloneNode() does
   * not copy (e.g. a <select>'s value) — those rows always write.
   */
  cloned: boolean;
  /** Events: where the row's leaves array keeps this handler (see TemplateNode.held); -1 when not delegated. */
  hold: number;
  /** Reactive kinds: the leaf's index in a row's leaves, relative to its element's first leaf. */
  at: number;
  /** Static attrs: first-row value. Events: normalized native property name. Else undefined (one shape for every spec). */
  value: unknown;
}

/**
 * One object shape for every slot (unused fields null) so `slot.kind` reads
 * stay monomorphic in the per-row patch loop; a union of shapes made that
 * property access polymorphic for every slot of every row.
 */
export interface TemplateSlot {
  kind: number;
  /** SLOT_ATTRS only. */
  keys: AttrSpec[] | null;
  /** SLOT_CHILD only. */
  child: TemplateNode | null;
  /**
   * Child nodes the slots before this one produce: what the normal build
   * adds to the element's own index for this modifier (a when() block's
   * marker and a child's own modifiers are numbered from it).
   */
  at: number;
  /** SLOT_REACTIVE_TEXT / SLOT_CLASS: the leaf's index relative to the element's first leaf; SLOT_CHILD: where the child's leaves start. */
  leaf: number;
}

function slot(kind: number, keys: AttrSpec[] | null = null, child: TemplateNode | null = null): TemplateSlot {
  return { kind, keys, child, at: 0, leaf: 0 };
}

/** One object shape for every spec, like slot(). */
function attrSpec(key: string, kind: number, value?: unknown): AttrSpec {
  return { key, kind, prop: false, cloned: false, hold: -1, at: -1, value };
}

/**
 * A delegated handler: its event type, and where its element is in the row —
 * per level below the row, the element's tag and how many earlier siblings
 * have that tag. Text nodes and elements of other tags that something else
 * puts into the row (a translation tool wrapping text in <font>, an extension
 * adding its own element) leave that unchanged.
 */
export interface HeldHandler {
  type: string;
  tags: string[];
  nth: number[];
}

export interface TemplateNode {
  tag: string;
  slots: TemplateSlot[];
  /** Any element in this subtree (itself included) carries event handlers. */
  subtreeEvents: boolean;
  /**
   * Native IDL handler properties (`onclick`, ...) this element's `on*`
   * attributes set. Filled by prepareSkeleton(). Clones assign these
   * directly — no per-element bookkeeping, the slot program is the record of
   * what to release — and cleanup nulls them.
   */
  eventProps: string[] | null;
  /**
   * Index of the last slot that produces a child node (text or element), -1
   * when there is none. The patch pass stops reading sibling pointers there:
   * each firstChild/nextSibling is a DOM getter call, paid once per row.
   */
  lastNode: number;
  /** Slots a row's RowLeaves array needs (LEAF_STRIDE per dynamic leaf, subtree included). */
  leafCount: number;
  /** A when() block sits in this subtree: cleanup has its content to visit. */
  blocks: boolean;
  /**
   * Index of the attribute slot holding this element's static className when
   * a reactive className is merged with it; -1 when a reactive className is
   * the element's only class source (or it has none).
   */
  classBase: number;
  /**
   * Handlers that went through addEventListener (on() modifiers, or an `on*`
   * attribute the element has no IDL property for) and are tracked per
   * element; cleanup releases them with removeAllListeners().
   */
  tracked: boolean;
  /**
   * Root only, set by holdHandlers(): every `on*` handler in the row, in the
   * order the row's leaves array keeps them. The list delegates them — one
   * capture listener per event type on its host, see dispatchRow() — instead
   * of giving every element its own handler: that was ~150 bytes of engine
   * memory per handler, a setter call to attach and another to release, and
   * kept the element's JS wrapper alive. A row keeps only the handlers, and
   * its elements that carry nothing else are never touched. Removed rows
   * need nothing: off the host, no event reaches them. Null when the row has
   * a tracked listener or a when() block (elements whose listeners cleanup
   * walks to release, children whose index varies), or an event the host
   * must not listen for in their place.
   */
  held: HeldHandler[] | null;
  /**
   * Only static attributes, nulls, delegated handlers and inert children: a
   * row giving it the skeleton's values needs nothing from its DOM (see
   * inertDiffers()).
   */
  inert: boolean;
  /**
   * Index of the last slot whose node every row has to reach (text to write,
   * a child that is not inert, a when() block); -1 when there is none. The
   * patch pass stops reading sibling pointers there: each firstChild /
   * nextSibling is a DOM getter call that creates the node's JS wrapper.
   */
  lastDom: number;
}

/**
 * Shared leaves of a template row that has none. Every template-built row
 * gets a non-null `dyn`, which is how the cleanup paths tell it from a row
 * built normally (whose subtree may hold registrations the template never
 * produces).
 */
export const NO_LEAVES: RowLeaves = [];

/**
 * A row's exact-size leaves array. Every leaf has a fixed index
 * (TemplateSlot.leaf, AttrSpec.at), so rows are written by index — no cursor,
 * nothing for a nested list rendered mid-row to disturb.
 */
export function openLeaves(tmpl: TemplateNode): RowLeaves {
  const size = tmpl.leafCount + (tmpl.held === null ? 0 : tmpl.held.length);
  return size === 0 ? NO_LEAVES : new Array<unknown>(size);
}

function putLeaf(leaves: RowLeaves, at: number, kind: number | string, node: Node, fn: unknown, last: string | null) {
  leaves[at] = kind;
  leaves[at + 1] = node;
  leaves[at + 2] = fn;
  leaves[at + 3] = last;
}

export interface ListTemplate {
  tmpl: TemplateNode;
  skeleton: Element;
}

/** The attribute a key writes: two spellings of one attribute clash like one key set twice. */
const attributeOf = (key: string) => (key === "className" ? "class" : key === "htmlFor" ? "for" : key);

/** True when one of `specs` sets the attribute `name`. */
function specsSet(specs: readonly AttrSpec[], name: string) {
  for (let k = 0; k < specs.length; k++) {
    if (specs[k].kind !== ATTR_NULL && attributeOf(specs[k].key) === name) return true;
  }
  return false;
}

/** True when an earlier attribute object of the same element already sets `key`'s attribute. */
function setsAttribute(slots: readonly TemplateSlot[], key: string) {
  const name = attributeOf(key);
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    if (slot.kind === SLOT_CLASS && name === "class") return true;
    if (slot.kind === SLOT_ATTRS && specsSet(slot.keys!, name)) return true;
  }
  return false;
}

/** Setters that replace the element's children (`text`: an <a>/<option>/<title>/<script>'s). */
const replacesChildren = (key: string, tag: string) =>
  key === "innerHTML" || key === "textContent" || key === "innerText" || key === "text" || key === "defaultValue" || (key === "value" && tag === "output");

/** False for a getter-only property (`form`, `list`): the normal build falls back to the attribute. */
function isWritable(target: object, key: string) {
  for (let o: object | null = target; o !== null; o = Object.getPrototypeOf(o) as object | null) {
    const d = Object.getOwnPropertyDescriptor(o, key);
    if (d) return d.set !== undefined || d.writable === true;
  }
  return false;
}

/** What an <input> sanitizes its value against. */
const shapesInputValue = (key: string) => key === "type" || key === "min" || key === "max" || key === "step";

/**
 * An <input>'s value depends on the order it and its type/min/max/step were
 * written in (a range input clamps to its bounds and defaults to their
 * midpoint), and a clone starts from the skeleton's. Two ways a clone still
 * ends where the normal build does, which this arranges or returns false:
 *
 *  - the row writes its value after everything that shapes it. applyAttributes()
 *    writes `value` after its object's other keys, so the spec moves last;
 *    a shaping key in a later object would come after it.
 *  - the row writes no value, and nothing that shapes it differs from the
 *    skeleton's: those keys are ATTR_FIXED.
 */
function settleInput(slots: readonly TemplateSlot[]) {
  let valued = false;
  for (const slot of slots) {
    if (slot.kind !== SLOT_ATTRS) continue;
    const specs = slot.keys!;
    if (valued && specs.some((spec) => spec.kind !== ATTR_NULL && shapesInputValue(spec.key))) return false;
    const at = specs.findIndex((spec) => spec.key === "value" && spec.kind !== ATTR_NULL);
    if (at < 0) continue;
    const value = specs.splice(at, 1)[0];
    // Written by every row, whatever the clone holds: what shapes it may
    // have changed underneath, and not every DOM sanitizes again for that.
    if (value.kind === ATTR_STATIC) value.kind = ATTR_INPUT_VALUE;
    specs.push(value);
    valued = true;
  }
  if (valued) return true;
  for (const slot of slots) {
    if (slot.kind !== SLOT_ATTRS) continue;
    for (const spec of slot.keys!) {
      if (!shapesInputValue(spec.key)) continue;
      if (spec.kind === ATTR_REACTIVE) return false;
      if (spec.kind === ATTR_STATIC) spec.kind = ATTR_FIXED;
    }
  }
  return true;
}

/**
 * True when everything shaping this <input> row's value is what the skeleton
 * was built with: a row whose value resolver wrote nothing may then keep the
 * skeleton's value.
 */
function keepsSkeletonValue(slots: readonly TemplateSlot[], mods: readonly unknown[]) {
  for (let i = 0; i < slots.length; i++) {
    if (slots[i].kind !== SLOT_ATTRS) continue;
    for (const spec of slots[i].keys!) {
      if (spec.kind === ATTR_NULL || !shapesInputValue(spec.key)) continue;
      if (spec.kind !== ATTR_STATIC || (mods[i] as Record<string, unknown>)[spec.key] !== spec.value) return false;
    }
  }
  return true;
}

/**
 * Index of the slot whose static className is the element's only class source
 * so far, or -1 (several, a `class` attribute, or a reactive one already).
 */
function staticClassSlot(slots: readonly TemplateSlot[]) {
  let found = -1;
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    if (slot.kind === SLOT_CLASS) return -1;
    if (slot.kind !== SLOT_ATTRS) continue;
    for (let k = 0; k < slot.keys!.length; k++) {
      const spec = slot.keys![k];
      if (spec.kind === ATTR_NULL) continue;
      if (spec.key === "class") return -1;
      if (spec.key !== "className") continue;
      if (spec.kind !== ATTR_STATIC || found >= 0) return -1;
      found = i;
    }
  }
  return found;
}

/**
 * Classifies a factory's modifier tree into a slot program, or returns null
 * when any modifier falls outside the supported shape.
 */
export function analyzeFactory(tag: string, mods: readonly unknown[]): TemplateNode | null {
  const slots: TemplateSlot[] = [];
  let classBase = -1;
  let replaces = false;

  for (let i = 0; i < mods.length; i++) {
    const mod = mods[i];
    if (mod == null) {
      slots.push(slot(SLOT_NULL));
      continue;
    }

    const t = typeof mod;

    if (t === "function") {
      const childMods = getFactoryMods(mod);
      if (childMods !== undefined) {
        const childTag = getFactoryTag(mod);
        if (!childTag) return null;
        const child = analyzeFactory(childTag, childMods);
        if (!child) return null;
        slots.push(slot(SLOT_CHILD, null, child));
        continue;
      }
      if ((mod as () => unknown).length === 0) {
        // Probe once to confirm this is a text resolver. className-object
        // results (css()/cx()), nodes and nested builders are handled by the
        // normal path only.
        let v: unknown;
        try {
          v = (mod as () => unknown)();
        } catch {
          return null;
        }
        if (v == null || (typeof v !== "object" && typeof v !== "function")) {
          slots.push(slot(SLOT_REACTIVE_TEXT));
          continue;
        }
        // A css()/cx() result makes it a reactive className: the element's
        // only class source, or merged with the one static className before it.
        if (isClassNameOnlyObject(v)) {
          if (setsAttribute(slots, "className")) {
            classBase = staticClassSlot(slots);
            if (classBase < 0) return null;
          }
          slots.push(slot(SLOT_CLASS));
          continue;
        }
        return null;
      }
      if (isEventModifier(mod)) {
        slots.push(slot(SLOT_EVENT));
        continue;
      }
      // A when() block whose content only produces nodes.
      // Not in a <select>: its value waits for options a block may bring.
      if (tag !== "select" && isWhen(mod) && whenProducesNodes(mod)) {
        slots.push(slot(SLOT_WHEN));
        continue;
      }
      // on("mount"/"destroy"), list() blocks, arbitrary NodeModFns.
      return null;
    }

    if (t === "object") {
      if (isNode(mod)) return null;
      const attrs = mod as Record<string, unknown>;
      const keys = Object.keys(attrs);
      const specs: AttrSpec[] = [];
      for (let k = 0; k < keys.length; k++) {
        const key = keys[k];
        const v = attrs[key];
        if (v == null) {
          specs.push(attrSpec(key, ATTR_NULL));
          continue;
        }
        // The same key set by two attribute objects (className merging, or a
        // plain "last one wins" attribute): patching a clone slot by slot
        // can't replay that — a later slot whose value equals its first-row
        // value is skipped, leaving an earlier slot's row value in place.
        // Its other spelling in this same object (`class` beside `className`)
        // is that clash too.
        if (specsSet(specs, attributeOf(key))) return null;
        // Applied before the options exist, the normal build's has no effect.
        if (key === "selectedIndex" && tag === "select") return null;
        // Replaces the element itself, which a clone's patch cannot follow.
        if (key === "outerHTML" || key === "outerText") return null;
        if (replacesChildren(key, tag)) replaces = true;
        if (setsAttribute(slots, key)) {
          // The exception: a reactive className after the element's one
          // static className. Each row merges them from its own values.
          if (key !== "className" || typeof v !== "function" || (v as () => unknown).length !== 0) return null;
          classBase = staticClassSlot(slots);
          if (classBase < 0) return null;
        }
        const vt = typeof v;
        if (key === "style") {
          // A style resolver is a reactive attribute with its own applier;
          // a style object is assigned to each clone.
          if (vt === "function" && (v as () => unknown).length === 0) {
            specs.push(attrSpec(key, ATTR_REACTIVE));
            continue;
          }
          if (vt !== "object") return null;
          specs.push(attrSpec(key, ATTR_STYLE));
          continue;
        }
        if (vt === "function") {
          const eventProperty = eventAttributeToProperty(key);
          if (eventProperty) {
            specs.push(attrSpec(key, ATTR_EVENT, eventProperty));
            continue;
          }
          if (key === "className" && (v as () => unknown).length === 0) {
            specs.push(attrSpec(key, ATTR_REACTIVE_CLASSNAME));
            continue;
          }
          // A lowercase native handler (`onclick`, from untyped JavaScript) is
          // an event only when the element has that property — the same test
          // the normal build makes. There is no element yet: prepareSkeleton()
          // checks, and rejects the template when it does not (a custom
          // attribute such as `once`).
          if (key.charCodeAt(0) === 111 /* o */ && key.charCodeAt(1) === 110 /* n */) {
            // Camel-cased and not an event: onMount/onDestroy.
            const third = key.charCodeAt(2);
            if (third >= 65 /* A */ && third <= 90 /* Z */) return null;
            specs.push(attrSpec(key, ATTR_EVENT, key));
            continue;
          }
          // Any other zero-arity function is a reactive attribute. A
          // <select>'s value keeps the normal path, which applies it again
          // once the options are in place.
          if ((v as () => unknown).length === 0 && !(key === "value" && tag === "select")) {
            specs.push(attrSpec(key, ATTR_REACTIVE));
            continue;
          }
          return null;
        }
        if (vt === "object") return null;
        specs.push(attrSpec(key, key === "value" && tag === "select" ? ATTR_SELECT_VALUE : ATTR_STATIC, v));
      }
      slots.push(slot(SLOT_ATTRS, specs));
      continue;
    }

    // string | number | boolean → static text child
    slots.push(slot(SLOT_TEXT));
  }

  if (tag === "input" && !settleInput(slots)) return null;

  let events = false;
  let subtreeEvents = false;
  let blocks = false;
  let leafCount = 0;
  let lastNode = -1;
  let produced = 0;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    s.at = produced;
    s.leaf = leafCount;
    if (s.kind === SLOT_TEXT || s.kind === SLOT_REACTIVE_TEXT || s.kind === SLOT_CHILD) {
      lastNode = i;
      produced++;
    }
    if (s.kind === SLOT_EVENT) events = true;
    else if (s.kind === SLOT_REACTIVE_TEXT || s.kind === SLOT_CLASS) leafCount += LEAF_STRIDE;
    else if (s.kind === SLOT_WHEN) {
      produced++;
      blocks = true;
    } else if (s.kind === SLOT_CHILD) {
      subtreeEvents ||= s.child!.subtreeEvents;
      blocks ||= s.child!.blocks;
      leafCount += s.child!.leafCount;
    } else if (s.kind === SLOT_ATTRS) {
      for (const spec of s.keys!) {
        if (spec.kind === ATTR_EVENT) events = true;
        else if (spec.kind === ATTR_REACTIVE_CLASSNAME || spec.kind === ATTR_REACTIVE) {
          spec.at = leafCount;
          leafCount += LEAF_STRIDE;
        }
      }
    }
  }
  // A clone's children would be patched, then thrown away by the write (or
  // the other way around): only the normal build applies both in order.
  if (replaces && produced > 0) return null;
  // `tracked` starts conservative; prepareSkeleton() narrows it.
  const node: TemplateNode = { tag, slots, subtreeEvents: events || subtreeEvents, eventProps: null, tracked: events, held: null, lastNode, leafCount, blocks, classBase, inert: false, lastDom: -1 };
  planDom(node);
  return node;
}

/** Sets `inert` and `lastDom` from the node's slots and its children's `inert`. */
function planDom(node: TemplateNode) {
  let inert = !node.blocks && node.classBase < 0;
  let lastDom = -1;
  const slots = node.slots;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (s.kind === SLOT_CHILD) {
      if (!s.child!.inert) {
        inert = false;
        lastDom = i;
      }
    } else if (s.kind === SLOT_ATTRS) {
      for (const spec of s.keys!) {
        const k = spec.kind;
        if (k !== ATTR_STATIC && k !== ATTR_NULL && k !== ATTR_FIXED && (k !== ATTR_EVENT || spec.hold < 0)) inert = false;
      }
    } else if (s.kind !== SLOT_NULL) {
      inert = false;
      if (s.kind === SLOT_TEXT || s.kind === SLOT_REACTIVE_TEXT || s.kind === SLOT_WHEN) lastDom = i;
    }
  }
  node.inert = inert;
  // A block's content shifts the children after it: no reaching one by index.
  node.lastDom = node.blocks ? node.lastNode : lastDom;
}

/** planDom() over a whole subtree, children first. */
function planDomDeep(node: TemplateNode) {
  for (const slot of node.slots) if (slot.kind === SLOT_CHILD) planDomDeep(slot.child!);
  planDom(node);
}

/**
 * Builds the first row from its static slots only — no reactive value, no
 * handler, no when() block. The caller clones it into the skeleton, so the
 * skeleton holds exactly what cloneNode() copies.
 */
export function buildStaticRow(tmpl: TemplateNode, mods: readonly unknown[]): Element {
  const el = document.createElement(tmpl.tag);
  const slots = tmpl.slots;
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    switch (slot.kind) {
      case SLOT_ATTRS: {
        const attrs = mods[i] as ExpandedElementAttributes;
        const statics: ExpandedElementAttributes = {};
        for (const spec of slot.keys!) if (isStaticKind(spec.kind)) statics[spec.key] = attrs[spec.key];
        applyAttributes(el as unknown as ExpandedElement, statics);
        break;
      }
      // Every row writes its own text.
      case SLOT_TEXT:
      case SLOT_REACTIVE_TEXT:
        el.appendChild(document.createTextNode(""));
        break;
      case SLOT_CHILD:
        el.appendChild(buildStaticRow(slot.child!, getFactoryMods(mods[i])!));
        break;
      // SLOT_NULL / SLOT_EVENT: no node produced. SLOT_WHEN: left out, each
      // clone renders its own.
    }
  }
  return el;
}

const isWhenStart = (node: Node) => node.nodeType === 8 && (node as Comment).data.startsWith("when-start-");

/** The end marker of the when() block starting at `start`; blocks nested in its content are siblings too. */
function whenEnd(start: Node) {
  let depth = 0;
  for (let node = start.nextSibling; node !== null; node = node.nextSibling) {
    if (node.nodeType !== 8) continue;
    if ((node as Comment).data === "when-end") {
      if (depth === 0) return node;
      depth--;
    } else if (isWhenStart(node)) depth++;
  }
  return null;
}

/**
 * Releases a template row's event handlers before its DOM is dropped — the
 * only bookkeeping a template row holds outside its record. Its reactive
 * leaves are record-owned, and analysis bails on lifecycle hooks, list()
 * blocks and anything else cleanupNodeTree() would have to visit, so the
 * walk follows the slot program straight to the event-carrying elements and
 * skips every subtree without one — instead of a WeakMap probe per node.
 * A when() block's content is built normally and cleaned up the normal way.
 * Delegated handlers (TemplateNode.held) live in the row's leaves: nothing
 * to release.
 */
export function cleanupTemplateRow(tmpl: TemplateNode, el: Element) {
  if ((!tmpl.subtreeEvents && !tmpl.blocks) || tmpl.held !== null) return;
  const props = tmpl.eventProps;
  if (props !== null) {
    const target = el as unknown as Record<string, unknown>;
    // Every template row sets these (a non-function value fails the patch),
    // so there is nothing to probe first: one setter call per handler.
    for (let i = 0; i < props.length; i++) target[props[i]] = null;
  }
  if (tmpl.tracked) removeAllListeners(el as HTMLElement);
  const slots = tmpl.slots;
  let child: Node | null = el.firstChild;
  for (let i = 0; i < slots.length && child !== null; i++) {
    const slot = slots[i];
    switch (slot.kind) {
      case SLOT_TEXT:
      case SLOT_REACTIVE_TEXT:
        child = child.nextSibling;
        break;
      case SLOT_CHILD:
        cleanupTemplateRow(slot.child!, child as Element);
        child = child.nextSibling;
        break;
      case SLOT_WHEN: {
        // Everything from the start marker to the end marker, markers
        // included. The block was moved or removed by hand: stop here.
        const end = isWhenStart(child) ? whenEnd(child) : null;
        if (end === null) return;
        const after: Node | null = end.nextSibling;
        while (child !== after && child !== null) {
          // A destroy callback may detach the node it runs for.
          const next: Node | null = child.nextSibling;
          cleanupNodeTree(child);
          child = next;
        }
        break;
      }
      // SLOT_ATTRS / SLOT_NULL / SLOT_EVENT: no node produced
    }
  }
}

/**
 * One-time skeleton pass: fills each static attr's property-vs-attribute
 * flag and whether clones already carry its value.
 *
 * Returns false when the row cannot be templated after all: a lowercase
 * `on…` key the element has no property for is not an event handler.
 */
export function prepareSkeleton(tmpl: TemplateNode, skeleton: Element): boolean {
  const slots = tmpl.slots;
  let child: Node | null = skeleton.firstChild;
  let tracked = false;
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    switch (slot.kind) {
      case SLOT_EVENT:
        tracked = true;
        break;
      case SLOT_ATTRS: {
        const specs = slot.keys!;
        for (let k = 0; k < specs.length; k++) {
          const spec = specs[k];
          if (spec.kind === ATTR_EVENT) {
            spec.prop = (spec.value as string) in skeleton;
            if (spec.prop) (tmpl.eventProps ??= []).push(spec.value as string);
            // Only a lowercase key is its own property name (see analyzeFactory).
            else if (spec.key === spec.value) return false;
            else tracked = true;
          } else if (spec.kind === ATTR_STATIC) {
            spec.prop = spec.key in skeleton && isWritable(skeleton, spec.key);
            spec.cloned = spec.prop
              ? (skeleton as unknown as Record<string, unknown>)[spec.key] === spec.value
              : skeleton.getAttribute(spec.key) === String(spec.value);
          }
        }
        break;
      }
      // A setter in the row (a select's `length`) can leave the skeleton
      // other children than the slots produce: no template then.
      case SLOT_TEXT:
      case SLOT_REACTIVE_TEXT:
        if (child === null) return false;
        child = child.nextSibling;
        break;
      case SLOT_CHILD:
        if (child === null || child.nodeType !== 1 || !prepareSkeleton(slot.child!, child as Element)) return false;
        child = child.nextSibling;
        break;
      // SLOT_NULL: no node produced
    }
  }
  tmpl.tracked = tracked;
  return true;
}

/**
 * Collects the handler specs below `node` in patch order, each with the
 * element it is on as a HeldHandler (`at`: where `node` is); false when one
 * of its elements has tracked listeners.
 */
function handlerSpecs(node: TemplateNode, at: HeldHandler, specs: AttrSpec[], owners: TemplateNode[], places: HeldHandler[]): boolean {
  if (node.tracked) return false;
  const seen: string[] = [];
  for (const slot of node.slots) {
    if (slot.kind === SLOT_CHILD) {
      const tag = slot.child!.tag;
      const place = { type: "", tags: [...at.tags, tag], nth: [...at.nth, seen.filter((t) => t === tag).length] };
      seen.push(tag);
      if (!handlerSpecs(slot.child!, place, specs, owners, places)) return false;
    } else if (slot.kind === SLOT_ATTRS) {
      for (const spec of slot.keys!) {
        if (spec.kind !== ATTR_EVENT || !spec.prop) continue;
        specs.push(spec);
        owners.push(node);
        places.push(at);
      }
    }
  }
  return true;
}

/**
 * Events the host does not listen for in the rows' place: a wheel or touch
 * listener there would make scrolling anywhere over the list wait for script
 * (only the handler's own element did), and a webkit-prefixed property's
 * event type is not its name.
 */
const keepsOwnHandler = (property: string) => /^on(touch|wheel|mousewheel|webkit)/.test(property);

/**
 * After prepareSkeleton(): decides whether the list delegates its rows'
 * handlers (see TemplateNode.held). Call before the first openLeaves().
 */
export function holdHandlers(tmpl: TemplateNode) {
  const specs: AttrSpec[] = [];
  const owners: TemplateNode[] = [];
  const places: HeldHandler[] = [];
  if (tmpl.blocks || !handlerSpecs(tmpl, { type: "", tags: [], nth: [] }, specs, owners, places) || specs.length === 0) return;
  if (specs.some((spec) => keepsOwnHandler(spec.value as string))) return;
  const held: HeldHandler[] = [];
  for (let i = 0; i < specs.length; i++) {
    // `onclick` and `onClick` on one element are one property, the last
    // write wins: the later handler takes the earlier one's place.
    let j = 0;
    while (j < i && (owners[j] !== owners[i] || specs[j].value !== specs[i].value)) j++;
    if (j < i) {
      specs[i].hold = specs[j].hold;
      continue;
    }
    specs[i].hold = tmpl.leafCount + held.length;
    held.push({ type: (specs[i].value as string).slice(2), tags: places[i].tags, nth: places[i].nth });
  }
  tmpl.held = held;
  // Elements that only carry delegated handlers need no DOM access now.
  planDomDeep(tmpl);
}

/**
 * The row's static className — what its `classBase` slot was given — or null
 * when that names no class: the normal build then treats the reactive
 * className as the only source, so the row is built normally.
 */
function baseClassOf(tmpl: TemplateNode, mods: readonly unknown[]) {
  const base = (mods[tmpl.classBase] as Record<string, unknown>).className;
  return typeof base === "string" && hasClassTokens(base) ? base : null;
}

/**
 * Gives a clone its merged class and the leaf that keeps it current. The
 * clone carries the row's static className by now (its slot comes first).
 */
function putMergedClass(
  tmpl: TemplateNode,
  mods: readonly unknown[],
  el: Element,
  fn: () => unknown,
  reactive: string | null,
  leaves: RowLeaves,
  at: number,
) {
  const base = baseClassOf(tmpl, mods);
  if (base === null) return false;
  const merged = mergedClassName(base, reactive ?? "");
  if (merged !== base) (el as HTMLElement).className = merged;
  putLeaf(leaves, at, base, el, fn, reactive);
  return true;
}

/**
 * For an inert child: false when the row gives it the skeleton's values (its
 * clone needs no patching), true when one differs, null on a shape mismatch.
 * Its delegated handlers go to the row's leaves either way.
 */
function inertDiffers(tmpl: TemplateNode, mods: readonly unknown[], leaves: RowLeaves): boolean | null {
  const slots = tmpl.slots;
  if (mods.length !== slots.length) return null;
  let differs = false;
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const mod = mods[i];
    if (slot.kind === SLOT_NULL) {
      if (mod != null) return null;
    } else if (slot.kind === SLOT_CHILD) {
      const childMods = getFactoryMods(mod);
      if (childMods === undefined || getFactoryTag(mod) !== slot.child!.tag) return null;
      const child = inertDiffers(slot.child!, childMods, leaves);
      if (child === null) return null;
      differs ||= child;
    } else {
      if (mod == null || typeof mod !== "object") return null;
      const attrs = mod as Record<string, unknown>;
      const specs = slot.keys!;
      let attrCount = 0;
      for (const _k in attrs) attrCount++;
      if (attrCount !== specs.length) return null;
      for (let k = 0; k < specs.length; k++) {
        const spec = specs[k];
        const v = attrs[spec.key];
        if (spec.kind === ATTR_NULL) {
          if (v != null || !(spec.key in attrs)) return null;
        } else if (spec.kind === ATTR_FIXED) {
          if (v !== spec.value) return null;
        } else if (spec.kind === ATTR_EVENT) {
          if (typeof v !== "function") return null;
          leaves[spec.hold] = v;
        } else {
          if (v == null || typeof v === "object" || typeof v === "function") return null;
          if (v !== spec.value || !spec.cloned) differs = true;
        }
      }
    }
  }
  return differs;
}

/**
 * Patches a skeleton clone from a fresh factory tree. Returns false on any
 * shape mismatch — the caller then rebuilds the row through the normal path
 * (a partially patched clone is safe to abandon: it registered nothing).
 */
export function instantiateTemplate(
  tmpl: TemplateNode,
  mods: readonly unknown[],
  el: Element,
  leaves: RowLeaves,
  /** The index the normal build would call this element's factory with (the row's index, for the root). */
  index: number,
  /** Where this element's leaves start in `leaves`. */
  base: number,
) {
  const slots = tmpl.slots;
  if (mods.length !== slots.length) return false;
  const lastNode = tmpl.lastDom;
  let child: Node | null = lastNode < 0 ? null : el.firstChild;
  let selectValue: unknown;

  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const mod = mods[i];

    switch (slot.kind) {
      case SLOT_ATTRS: {
        if (mod == null || typeof mod !== "object") return false;
        const attrs = mod as Record<string, unknown>;
        const specs = slot.keys!;
        let attrCount = 0;
        for (const _k in attrs) attrCount++;
        if (attrCount !== specs.length) return false;
        for (let k = 0; k < specs.length; k++) {
          const spec = specs[k];
          const v = attrs[spec.key];
          switch (spec.kind) {
            case ATTR_STATIC: {
              // The common case first: the clone already holds this value
              // (spec.value is a primitive, so equality settles the type).
              if (v === spec.value && spec.cloned) break;
              if (v == null || typeof v === "object" || typeof v === "function") return false;
              // The normal build writes no class for an empty className.
              if (v === "" && spec.key === "className") {
                el.removeAttribute("class");
                break;
              }
              if (spec.prop) {
                const target = el as unknown as Record<string, unknown>;
                // A cloned value differs from v: no need to read it back.
                if (spec.cloned || target[spec.key] !== v) {
                  // A setter may refuse the value; the normal build then
                  // writes the attribute (setAttributeValue()).
                  try {
                    target[spec.key] = v;
                  } catch {
                    el.setAttribute(spec.key, String(v));
                  }
                }
              } else {
                const s = String(v);
                if (spec.cloned || el.getAttribute(spec.key) !== s) el.setAttribute(spec.key, s);
              }
              break;
            }
            case ATTR_INPUT_VALUE: {
              if (v == null || typeof v === "object" || typeof v === "function") return false;
              // A file input takes only "" as its value: the attribute, as the normal build.
              try {
                (el as HTMLInputElement).value = v as string;
              } catch {
                el.setAttribute("value", String(v));
              }
              break;
            }
            case ATTR_SELECT_VALUE: {
              if (v == null || typeof v === "object" || typeof v === "function") return false;
              selectValue = v;
              break;
            }
            case ATTR_FIXED: {
              // The clone has it; another value is another row shape.
              if (v !== spec.value) return false;
              break;
            }
            case ATTR_EVENT: {
              if (typeof v !== "function") return false;
              const eventProperty = spec.value as string;
              // Delegated: the list's host listener finds it in the leaves.
              if (spec.hold >= 0) leaves[spec.hold] = v;
              // Fresh clone, known property: a plain assignment, with no
              // listener record. Cleanup nulls it by walking the slot program.
              else if (spec.prop) (el as unknown as Record<string, unknown>)[eventProperty] = v;
              else setEventAttribute(el as HTMLElement, eventProperty, v as EventListener);
              break;
            }
            case ATTR_REACTIVE_CLASSNAME: {
              if (typeof v !== "function" || (v as () => unknown).length !== 0) return false;
              // The skeleton carries no class but the static one it merges
              // with (classBase), so a plain assignment is exact otherwise.
              const fn = v as () => unknown;
              // A resolver that throws writes nothing now; null never equals
              // a class, so the first flush writes it, as the normal build does.
              let s: string | null;
              try {
                const resolved = fn();
                s = resolved ? String(resolved) : "";
              } catch (e) {
                logError("Failed to update reactive attribute: className", e);
                s = null;
              }
              if (tmpl.classBase >= 0) {
                if (!putMergedClass(tmpl, mods, el, fn, s, leaves, base + spec.at)) return false;
                break;
              }
              if (s) (el as HTMLElement).className = s;
              putLeaf(leaves, base + spec.at, LEAF_CLASSNAME, el, fn, s);
              break;
            }
            case ATTR_REACTIVE: {
              if (typeof v !== "function" || (v as () => unknown).length !== 0) return false;
              // Same record and same apply as the normal build, owned by the
              // row instead of the global registry.
              const record = createAttributeRecord(spec.key, v as () => unknown, spec.key === "style" ? applyReactiveStyle : setAttributeValue);
              updateAttributeRecord(el, record);
              // An <input> value that wrote nothing (null, or its resolver threw).
              if (spec.key === "value" && tmpl.tag === "input" && (record.lastValue == null || typeof record.lastValue === "object") && !keepsSkeletonValue(slots, mods)) return false;
              putLeaf(leaves, base + spec.at, LEAF_ATTR, el, record, "");
              break;
            }
            case ATTR_STYLE: {
              if (v == null || typeof v !== "object") return false;
              assignInlineStyles(el as unknown as ExpandedElement, v as CSSStyleObject);
              break;
            }
            case ATTR_NULL: {
              // The key must be there and nullish: a row whose object has a
              // different key in its place also reads as undefined here, and
              // would otherwise lose that attribute.
              if (v != null || !(spec.key in attrs)) return false;
              break;
            }
          }
        }
        break;
      }

      case SLOT_TEXT: {
        // The DOM converts a number itself, which keeps the ids of a list out
        // of V8's number-to-string cache. Symbols and bigints build normally.
        const type = typeof mod;
        if (type !== "string" && type !== "number" && type !== "boolean") return false;
        (child as Text).nodeValue = mod as string;
        if (i < lastNode) child = child!.nextSibling;
        break;
      }

      case SLOT_REACTIVE_TEXT: {
        // A factory has length 1: this is a resolver.
        if (typeof mod !== "function" || (mod as () => unknown).length !== 0) return false;
        let v: unknown;
        try {
          v = (mod as () => unknown)();
        } catch {
          return false;
        }
        if (v != null && (typeof v === "object" || typeof v === "function")) return false;
        const s = v == null ? "" : String(v);
        const textNode = child as Text;
        textNode.nodeValue = s;
        putLeaf(leaves, base + slot.leaf, LEAF_TEXT, textNode, mod, s);
        if (i < lastNode) child = textNode.nextSibling;
        break;
      }

      case SLOT_CHILD: {
        const childMods = getFactoryMods(mod);
        if (childMods === undefined) return false;
        if (getFactoryTag(mod) !== slot.child!.tag) return false;
        if (slot.child!.inert) {
          const differs = inertDiffers(slot.child!, childMods, leaves);
          if (differs === null) return false;
          if (differs) {
            // Rare. Past the last slot the pass steps to, reached by index.
            let node = child;
            if (i > lastNode) {
              node = el.firstChild;
              for (let n = 0; n < slot.at && node !== null; n++) node = node.nextSibling;
            }
            if (node === null || !instantiateTemplate(slot.child!, childMods, node as Element, leaves, index + slot.at, base + slot.leaf)) return false;
          }
        } else if (!instantiateTemplate(slot.child!, childMods, child as Element, leaves, index + slot.at, base + slot.leaf)) return false;
        if (i < lastNode) child = child!.nextSibling;
        break;
      }

      case SLOT_WHEN: {
        // The row's own block, rendered ahead of the next templated child.
        // A throw leaves like the normal build's would.
        if (!isWhen(mod) || !whenProducesNodes(mod)) return false;
        renderWhen(mod, el as unknown as ExpandedElement, index + slot.at, i < lastNode ? child : null);
        break;
      }

      case SLOT_CLASS: {
        if (typeof mod !== "function" || (mod as () => unknown).length !== 0) return false;
        let v: unknown;
        try {
          v = (mod as () => unknown)();
        } catch {
          return false;
        }
        // Anything else here is another kind of row (reactive text, nothing).
        if (!isClassNameOnlyObject(v)) return false;
        const s = v.className;
        if (tmpl.classBase >= 0) {
          if (!putMergedClass(tmpl, mods, el, classNameOf(mod as () => unknown), s, leaves, base + slot.leaf)) return false;
          break;
        }
        if (s) (el as HTMLElement).className = s;
        putLeaf(leaves, base + slot.leaf, LEAF_CLASS_OBJECT, el, mod, s);
        break;
      }

      case SLOT_NULL: {
        if (mod != null) return false;
        break;
      }

      case SLOT_EVENT: {
        if (!isEventModifier(mod)) return false;
        // Same call the normal build makes (applyNodeModifier): attaches and
        // tracks this row's listener on the clone. Produces no node.
        (mod as (parent: Element, index: number) => void)(el, 0);
        break;
      }
    }
  }
  // The options are this row's own only now (see retrySelectValue()).
  if (selectValue !== undefined) setAttributeValue(el, "value", selectValue);
  return true;
}

/**
 * Flushes a template row's dynamic leaves: re-evaluates each resolver and
 * writes the DOM only on change. A throwing resolver is logged as the notify
 * passes log it, and its leaf keeps the previous value (a normally built text
 * node shows "" instead).
 */
export function flushRowLeaves(leaves: RowLeaves, count: number) {
  for (let i = 0; i < count; i += LEAF_STRIDE) {
    const kind = leaves[i];
    if (kind === LEAF_ATTR) {
      updateAttributeRecord(leaves[i + 1] as Element, leaves[i + 2] as AttributeResolverRecord);
      continue;
    }
    // Same mapping as the normal build's resolvers for each form, in the
    // same try: a value whose String() throws is a resolver failing too.
    let s: string;
    try {
      const v = (leaves[i + 2] as () => unknown)();
      s = kind === LEAF_TEXT ? toText(v) : kind === LEAF_CLASS_OBJECT ? (isClassNameOnlyObject(v) ? v.className : "") : v ? String(v) : "";
    } catch (error) {
      logError(kind === LEAF_TEXT ? "Failed to update reactive text node" : "Failed to update reactive attribute: className", error);
      continue;
    }
    if (s === leaves[i + 3]) continue;
    // A string kind is the row's static className, merged in on every write.
    if (kind === LEAF_TEXT) (leaves[i + 1] as Text).nodeValue = s;
    else (leaves[i + 1] as HTMLElement).className = typeof kind === "string" ? mergedClassName(kind, s) : s;
    leaves[i + 3] = s;
  }
}
