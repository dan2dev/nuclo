import { registerGlobalTagBuilders } from "./element/tags";
import { list } from "./list";
import { update } from "./update/update";
import { when } from "./when";
import { region, into } from "./region";
import { on } from "./element/events";
import { render, hydrate, forceUpdate } from "./render";
import { scope } from "./update/scope";
import { createCss, css, cx, variants, keyframes, globalStyle } from "./style";

// An app's bundler may define this as false (`--define:__NUCLO_STYLE__=false`)
// to skip the styling globals below, which lets the whole style engine
// tree-shake out of apps that never style. Named imports still work.
declare const __NUCLO_STYLE__: boolean | undefined;

// Exposes the tag builders and runtime helpers as globals.
registerGlobalTagBuilders();
Object.assign(globalThis, { list, update, when, region, into, on, scope, render, hydrate, forceUpdate });

if (typeof __NUCLO_STYLE__ === "undefined" || __NUCLO_STYLE__) {
  // Styling: a themeless default instance plus the factory for themed ones.
  // None of these names collide with window/globalThis properties.
  Object.assign(globalThis, { createCss, css, cx, variants, keyframes, globalStyle });
}
