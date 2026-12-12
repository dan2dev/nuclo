import 'nuclo';
import { animations } from './animations.ts';

let registered = false;

export function registerGlobalStyles() {
  if (registered) return;
  registered = true;
  globalStyle("@font-face", { raw: {
    "font-family": "Manrope", src: "url('/fonts/manrope.woff2') format('woff2')",
    "font-style": "normal", "font-weight": "200 800", "font-display": "swap",
  } });
  globalStyle(":root", { raw: { "--display": "Manrope, system-ui, sans-serif" } });
  globalStyle(":focus-visible", { raw: { outline: "2px solid var(--c-primary-ink)", "outline-offset": "3px" } });
  globalStyle("[data-theme=\"dark\"]", { raw: {"--display-accent": "#ff602d", "--action-fill": "#ff602d", "--action-hover": "#ff794b", "--action-ink": "#190c07", "--plot-wash": "rgba(255,74,14,0.15)", "--c-primary": "#ff4a17", "--c-primary-hover": "#ff6b2b", "--c-primary-text": "#ffffff", "--c-primary-dark": "#cf2500", "--c-primary-ink": "#ff6a3d", "--c-primary-glow": "rgba(255,74,23,0.30)", "--c-primary-alpha-08": "rgba(255,74,23,0.10)", "--c-primary-alpha-13": "rgba(255,74,23,0.16)", "--c-primary-alpha-19": "rgba(255,74,23,0.24)", "--c-bg": "#0b0c0e", "--c-bg-card": "#141518", "--c-bg-secondary": "#1b1d21", "--c-bg-light": "#27292e", "--c-bg-code": "#101114", "--c-bg-icon": "#1d1d1d", "--c-bg-nav": "#0b0c0e", "--c-bg-nav-track": "#101114", "--c-nav-scan": "rgba(0,0,0,0.35)", "--c-bg-footer": "#101114", "--c-text": "#f6f7f9", "--c-text-dim": "#b2b5be", "--c-text-muted": "#969aa5", "--c-text-subtitle": "#b2b5be", "--c-border": "rgba(237,242,255,0.10)", "--c-border-light": "rgba(237,242,255,0.18)", "--c-border-glow": "rgba(255,74,23,0.38)", "--c-border-primary": "rgba(255,74,23,0.38)", "--c-accent-secondary": "#ff9a00", "--c-accent-warm": "#ff2300", "--c-accent-cool": "#79c7ff", "--c-shadow": "0 22px 70px rgba(0,0,0,0.46)", "--c-selection-bg": "rgba(255,74,23,0.30)", "--c-tok-keyword": "#79c7ff", "--c-tok-string": "#a7f3d0", "--c-tok-fn": "#ffb545", "--c-tok-comment": "#9ca3af", "--c-tok-number": "#ff8a63", "--c-tok-type": "#ffd166", "--c-tok-punct": "#a3a7b0", "--c-tok-prop": "#f0a7ff", "--c-header-bg": "#101114", "--c-mobile-menu-bg": "#0a0a0a", "--docs-progress": "0%", "--grid-dot": "rgba(255,255,255,0.14)", "--card-glow": "0 24px 70px -30px rgba(0,0,0,0.75), 0 0 70px -34px rgba(255,74,23,0.72)", "--terminal-bg": "#0b0e14", "--terminal-bar": "#f8f6f2", "--terminal-text": "#f4f4f5", "--terminal-tok-keyword": "#93c5fd", "--terminal-tok-string": "#a7f3d0", "--terminal-tok-fn": "#fbbf24", "--terminal-tok-comment": "#9ca3af", "--terminal-tok-number": "#fb7185", "--terminal-tok-type": "#fde68a", "--terminal-tok-punct": "#cbd5e1", "--terminal-tok-prop": "#f0abfc"} });
  globalStyle("[data-theme=\"light\"]", { raw: {"--display-accent": "#df3c08", "--action-fill": "#cb3305", "--action-hover": "#b32800", "--action-ink": "#fff", "--plot-wash": "rgba(255,100,14,0.16)", "--c-primary": "#ff3f00", "--c-primary-hover": "#ff5f00", "--c-primary-text": "#ffffff", "--c-primary-dark": "#d92d00", "--c-primary-ink": "#c42800", "--c-primary-glow": "rgba(255,63,0,0.18)", "--c-primary-alpha-08": "rgba(255,63,0,0.08)", "--c-primary-alpha-13": "rgba(255,63,0,0.13)", "--c-primary-alpha-19": "rgba(255,63,0,0.19)", "--c-bg": "#ffffff", "--c-bg-card": "#fafafb", "--c-bg-secondary": "#f7f7f8", "--c-bg-light": "#eceef1", "--c-bg-code": "#f4f5f7", "--c-bg-icon": "#fff0e8", "--c-bg-nav": "#ffffff", "--c-bg-nav-track": "#f4f5f7", "--c-nav-scan": "rgba(16,18,24,0.035)", "--c-bg-footer": "#f6f7f8", "--c-text": "#0b0d12", "--c-text-dim": "#5e6673", "--c-text-muted": "#626976", "--c-text-subtitle": "#5e6673", "--c-border": "rgba(16,18,24,0.10)", "--c-border-light": "rgba(16,18,24,0.16)", "--c-border-glow": "rgba(255,63,0,0.24)", "--c-border-primary": "rgba(255,63,0,0.30)", "--c-accent-secondary": "#ff8a00", "--c-accent-warm": "#ff2300", "--c-accent-cool": "#2563eb", "--c-shadow": "0 22px 64px rgba(15,23,42,0.10)", "--c-selection-bg": "rgba(255,63,0,0.18)", "--c-tok-keyword": "#2563eb", "--c-tok-string": "#15803d", "--c-tok-fn": "#c2410c", "--c-tok-comment": "#4b5563", "--c-tok-number": "#be123c", "--c-tok-type": "#b45309", "--c-tok-punct": "#4b5563", "--c-tok-prop": "#7e22ce", "--c-header-bg": "#ffffff", "--c-mobile-menu-bg": "#ffffff", "--docs-progress": "0%", "--grid-dot": "rgba(26,28,40,0.15)", "--card-glow": "0 28px 70px -34px rgba(15,23,42,0.28), 0 0 64px -34px rgba(255,63,0,0.34)", "--terminal-bg": "#f4f5f7", "--terminal-bar": "#ffffff", "--terminal-text": "#0b0d12", "--terminal-tok-keyword": "#2563eb", "--terminal-tok-string": "#15803d", "--terminal-tok-fn": "#c2410c", "--terminal-tok-comment": "#4b5563", "--terminal-tok-number": "#be123c", "--terminal-tok-type": "#b45309", "--terminal-tok-punct": "#4b5563", "--terminal-tok-prop": "#7e22ce"} });
  globalStyle("*", { raw: {"box-sizing": "border-box", "margin": "0", "padding": "0"} });
  globalStyle("*::before", { raw: {"box-sizing": "border-box", "margin": "0", "padding": "0"} });
  globalStyle("*::after", { raw: {"box-sizing": "border-box", "margin": "0", "padding": "0"} });
  // manipulation: no double-tap zoom, which iOS Safari still does despite user-scalable=no
  globalStyle("html", { raw: { "font-size": "16px", "scrollbar-gutter": "stable", "touch-action": "manipulation" } });
  // Thin, theme-aware scrollbars everywhere.
  globalStyle("*", { raw: { "scrollbar-width": "thin", "scrollbar-color": "var(--c-border-light) transparent" } });
  globalStyle("::-webkit-scrollbar", { raw: { width: "8px", height: "8px" } });
  globalStyle("::-webkit-scrollbar-track", { raw: { background: "transparent" } });
  globalStyle("::-webkit-scrollbar-thumb", { raw: { "background-color": "var(--c-border-light)", "border-radius": "8px", border: "2px solid transparent", "background-clip": "padding-box" } });
  globalStyle("::-webkit-scrollbar-thumb:hover", { raw: { "background-color": "var(--c-text-muted)" } });
  globalStyle("::-webkit-scrollbar-corner", { raw: { background: "transparent" } });
  globalStyle("body", { raw: {"font-family": "system-ui, sans-serif", "background-color": "var(--c-bg)", "color": "var(--c-text)", "line-height": "1.65", "-webkit-font-smoothing": "antialiased"} });
  // Keep API punctuation and source indentation intact within right-to-left prose.
  globalStyle('html[dir="rtl"] code, html[dir="rtl"] pre', { raw: { direction: "ltr", "unicode-bidi": "isolate" } });
  globalStyle('html[dir="rtl"] pre', { raw: { "text-align": "left" } });
  globalStyle("a", { raw: {"color": "inherit", "text-decoration": "none"} });
  // Controls and navigation chrome aren't meant to be selected (also stops highlights while dragging the sheet).
  globalStyle("button, a, nav, [role=\"dialog\"], [role=\"dialog\"] :not(input)", { raw: {"-webkit-user-select": "none", "user-select": "none"} });
  globalStyle("input, textarea", { raw: {"-webkit-user-select": "text", "user-select": "text"} });
  globalStyle("button", { raw: {"font-family": "inherit", "cursor": "pointer", "border": "none", "background": "none"} });
  globalStyle('a, button, input, select, textarea, summary, [role="button"], [role="tab"]', { raw: {"-webkit-tap-highlight-color": "transparent"} });
  globalStyle("img", { raw: {"display": "block"} });
  globalStyle("svg", { raw: {"display": "block"} });
  // An animated logo stays hidden until hydration starts its drawing, so the finished logo never flashes first.
  globalStyle("html[data-anim] .nuclo-draw:not([data-draw=\"on\"])", { raw: {"visibility": "hidden"} });
  // The docs crumb beside the logo fades in once the word is gone and the logo has closed on its icon.
  globalStyle("html[data-anim] .components-header-brand > :not(a)", { raw: {"transition": "opacity 0.3s ease"} });
  globalStyle("html[data-anim] .components-header-brand:not(:has(svg[data-word=\"off\"])) > :not(a)", { raw: {"opacity": "0"} });
  globalStyle("::selection", { raw: {"background": "var(--c-selection-bg)", "color": "var(--c-text)"} });
  globalStyle("html[data-anim] .rv", { raw: {"opacity": "0"} });
  globalStyle("html[data-anim] .rv.rv-in", { raw: {"animation": `${animations.riseIn} 0.7s cubic-bezier(0.22, 1, 0.36, 1) both`} });
  globalStyle("html[data-anim] .rv-in.rv-d1", { raw: {"animation-delay": "0.08s"} });
  globalStyle("html[data-anim] .rv-in.rv-d2", { raw: {"animation-delay": "0.16s"} });
  globalStyle("html[data-anim] .rv-in.rv-d3", { raw: {"animation-delay": "0.24s"} });
  globalStyle("html[data-anim] .rv-in.rv-d4", { raw: {"animation-delay": "0.32s"} });
  // Hero entrance: each block (each title line on its own) fades and rises
  // in, staggered top-left to bottom-right. Pure CSS,
  // so it plays from the SSR paint with no flash at hydrate; `backwards`
  // leaves no transform behind once it ends.
  [".he-1", ".he-2 > div:nth-child(1)", ".he-2 > div:nth-child(2)", ".he-2 > div:nth-child(3)", ".he-7", ".he-3", ".he-4", ".he-5", ".he-6"].forEach((selector, i) =>
    globalStyle(`html[data-anim] ${selector}`, { raw: {"animation": `${animations.heroIn} 0.6s cubic-bezier(0.22, 1, 0.36, 1) ${(0.05 + i * 0.045).toFixed(3)}s backwards`} }));
}
