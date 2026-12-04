/**
 * Internal factory metadata.
 *
 * Tag builders return opaque factory closures; the list() template engine
 * needs to see through them (tag name + modifier list) to decide whether a
 * row can be built by cloning a skeleton instead of running the factory.
 * The metadata is attached under symbols so nothing leaks into the public
 * API surface or enumerable properties.
 */

export const FACTORY_TAG = Symbol("nuclo.factory.tag");
export const FACTORY_MODS = Symbol("nuclo.factory.mods");
/**
 * Marks the modifier returned by on() for a native DOM event. Applying it only
 * attaches a listener to its parent (it produces no node and reads no row
 * state), so the list() template engine can replay it on a skeleton clone
 * exactly as the normal build path would.
 */
export const EVENT_MODIFIER = Symbol("nuclo.event.modifier");
const SVG_FACTORY = Symbol("nuclo.factory.svg");

/**
 * An SVG factory carries no tag or modifiers (rows containing SVG are never
 * cloned), only this: when() content has to tell it from a resolver.
 */
export function markSvgFactory(factory: object) {
  (factory as { [SVG_FACTORY]?: boolean })[SVG_FACTORY] = true;
}

export function isSvgFactory(fn: unknown) {
  return (fn as { [SVG_FACTORY]?: boolean })[SVG_FACTORY] === true;
}

interface TaggedFactory {
  [FACTORY_TAG]?: string;
  [FACTORY_MODS]?: readonly unknown[];
}

export function setFactoryMeta(
  factory: unknown,
  tag: string,
  mods: readonly unknown[],
) {
  (factory as TaggedFactory)[FACTORY_TAG] = tag;
  (factory as TaggedFactory)[FACTORY_MODS] = mods;
}

/** Returns the modifier list of a tag-builder factory, or undefined. */
export function getFactoryMods(fn: unknown): readonly unknown[] | undefined {
  return typeof fn === "function" ? (fn as TaggedFactory)[FACTORY_MODS] : undefined;
}

/** Returns the tag name of a tag-builder factory, or undefined. */
export function getFactoryTag(fn: unknown): string | undefined {
  return typeof fn === "function" ? (fn as TaggedFactory)[FACTORY_TAG] : undefined;
}

export function markEventModifier<T extends object>(fn: T): T {
  (fn as { [EVENT_MODIFIER]?: boolean })[EVENT_MODIFIER] = true;
  return fn;
}

/** True for a modifier returned by on() for a native DOM event. */
export function isEventModifier(fn: unknown) {
  return typeof fn === "function" && (fn as { [EVENT_MODIFIER]?: boolean })[EVENT_MODIFIER] === true;
}
