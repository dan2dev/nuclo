/**
 * The HTML/SVG tag catalogue and the code that turns every tag into a global
 * builder function (`div(...)`, `span(...)`, `rectSvg(...)`, ...).
 */
import { createHtmlTagBuilder, createSvgTagBuilder } from "./factory";

export const HTML_TAGS = [
  "a", "abbr", "address", "area", "article", "aside", "audio", "b", "base",
  "bdi", "bdo", "blockquote", "body", "br", "button", "canvas", "caption",
  "cite", "code", "col", "colgroup", "data", "datalist", "dd", "del", "details",
  "dfn", "dialog", "div", "dl", "dt", "em", "embed", "fieldset", "figcaption",
  "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "head",
  "header", "hgroup", "hr", "html", "i", "iframe", "img", "input", "ins",
  "kbd", "label", "legend", "li", "link", "main", "map", "mark", "menu",
  "meta", "meter", "nav", "noscript", "object", "ol", "optgroup", "option",
  "output", "p", "picture", "pre", "progress", "q", "rp", "rt", "ruby", "s",
  "samp", "script", "search", "section", "select", "slot", "small", "source",
  "span", "strong", "style", "sub", "summary", "sup", "table", "tbody", "td",
  "template", "textarea", "tfoot", "th", "thead", "time", "title", "tr",
  "track", "u", "ul", "var", "video", "wbr",
] as const satisfies ReadonlyArray<ElementTagName>;

export const SVG_TAGS = [
  "a", "animate", "animateMotion", "animateTransform", "circle", "clipPath",
  "defs", "desc", "ellipse", "feBlend", "feColorMatrix", "feComponentTransfer",
  "feComposite", "feConvolveMatrix", "feDiffuseLighting", "feDisplacementMap",
  "feDistantLight", "feDropShadow", "feFlood", "feFuncA", "feFuncB", "feFuncG",
  "feFuncR", "feGaussianBlur", "feImage", "feMerge", "feMergeNode", "feMorphology",
  "feOffset", "fePointLight", "feSpecularLighting", "feSpotLight", "feTile",
  "feTurbulence", "filter", "foreignObject", "g", "image", "line", "linearGradient",
  "marker", "mask", "metadata", "mpath", "path", "pattern", "polygon", "polyline",
  "radialGradient", "rect", "script", "set", "stop", "style", "svg", "switch",
  "symbol", "text", "textPath", "title", "tspan", "use", "view",
] as const satisfies ReadonlyArray<keyof SVGElementTagNameMap>;


// Builders are created eagerly: an unused one (a closure) holds less memory
// than the self-replacing accessor a lazy global would need.
export function registerGlobalTagBuilders(target: Record<string, unknown> = globalThis) {
  const marker = "__nuclo_tags_registered";
  if (target[marker]) return;

  // Own properties only: `in` would also see window's named access (an
  // element whose id or name is a tag, like <div id="main">) and leave that
  // builder out. The builder shadows the named access instead. (Not
  // Object.hasOwn: this runs at load, and Safari only has it from 15.4.)
  const own = Object.prototype.hasOwnProperty;
  // All SVG tags use camelCase Svg suffix: aSvg, rectSvg, pathSvg, etc.
  for (const tag of SVG_TAGS) {
    const name = tag + "Svg";
    if (!own.call(target, name)) target[name] = createSvgTagBuilder(tag);
  }

  // Don't overwrite non-function properties (safety check)
  for (const tag of HTML_TAGS) {
    if (!own.call(target, tag) || typeof target[tag] === "function") target[tag] = createHtmlTagBuilder(tag);
  }

  // `var` is a reserved word, so the declared global is `var_`, the same
  // builder (the bare `var` key stays for globalThis["var"] access).
  if (typeof target.var === "function") target.var_ = target.var;

  target[marker] = true;
}
