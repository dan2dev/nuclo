import { css, colors, CAN_HOVER } from "../../styles.ts";

const line = `1px solid ${colors.border}`;
const mono = "ui-monospace, monospace";

const contentTypography = {
  // Only the intro's title is an h1 here.
  "& h1": { raw: { "font-size": "clamp(2.2rem, 3.45vw, 3rem)", "font-weight": "720", "margin-bottom": "14px", "line-height": "1.1", "letter-spacing": "-0.048em" } },
  "& h2": { raw: { "font-size": "1.8rem", "font-weight": "700", margin: "0", "line-height": "1.24", "letter-spacing": "-0.032em" } },
  "& h3": { raw: { "font-size": "1.2rem", "font-weight": "600", "margin-top": "32px", "margin-bottom": "10px", "scroll-margin-top": "calc(var(--header-h) + 16px)" } },
  "& p": { raw: { "font-size": "1rem", color: "var(--c-text-dim)", "line-height": "1.7", "margin-bottom": "14px" } },
  "& ul": { raw: { margin: "0 0 18px 0", "padding-inline-start": "20px", color: "var(--c-text-dim)", "font-size": "1rem" } },
  "& ol": { raw: { margin: "0 0 18px 0", "padding-inline-start": "20px", color: "var(--c-text-dim)", "font-size": "1rem" } },
  "& li": { raw: { "margin-bottom": "6px", "line-height": "1.7" } },
  "& li::marker": { raw: { color: "var(--c-text-muted)" } },
  // Prose links: accent ink plus an underline, so they don't rely on colour alone.
  "& p a, & li a": { raw: { color: "var(--c-primary-ink)", "text-decoration": "underline", "text-decoration-color": "var(--c-border-light)", "text-underline-offset": "3px" } },
  "& p a:hover, & li a:hover": { raw: { "text-decoration-color": "currentColor" } },
  "& code": { raw: { "font-family": mono, "font-size": "0.875em", "background-color": "var(--c-bg-secondary)", padding: "1px 5px", "border-radius": "4px", color: "var(--c-text)" } },
  "& h1 span": { color: colors.primary },
  "& :is(p, ol, ul) code": { border: line, borderRadius: "5px", whiteSpace: "normal" },
  "& pre": { raw: { "max-width": "100%", "overflow-x": "auto" } },
  "& .kw": { raw: { color: "var(--c-tok-keyword)" } },
  "& .st": { raw: { color: "var(--c-tok-string)" } },
  "& .fn": { raw: { color: "var(--c-tok-fn)" } },
  "& .cm": { raw: { color: "var(--c-tok-comment)", "font-style": "italic" } },
  "& .nm": { raw: { color: "var(--c-tok-number)" } },
  "& .ty": { raw: { color: "var(--c-tok-type)" } },
  "& .pt": { raw: { color: "var(--c-tok-punct)" } },
  "& .pr": { raw: { color: "var(--c-tok-prop)" } },
  "& .code-block-frame": { raw: { margin: "22px 0", "background-color": "var(--c-bg-code)", border: "1px solid var(--c-border)", "border-radius": "10px", overflow: "hidden", "max-width": "100%" } },
  "& .code-block-header": { raw: { display: "flex", "align-items": "center", "justify-content": "space-between", "min-height": "42px", padding: "4px 8px 4px 18px", "border-bottom": "1px solid var(--c-border)" } },
  "& .code-block-filename": { display: "flex", alignItems: "center", gap: "9px", fontFamily: mono, fontSize: "0.8125rem", color: colors.textDim },
  "& .code-block-filename::before": { content: "'</>'", color: colors.primaryInk, fontWeight: "600" },
  "& .code-block-copy": { display: "flex", alignItems: "center", gap: "7px", borderRadius: "6px", padding: "0 10px", height: "32px", color: colors.textDim, fontWeight: "500", fontSize: "0.8125rem" },
  "& .code-block-copy:hover": { backgroundColor: colors.bgLight, color: colors.text },

  "& .code-block-body": { raw: { padding: "18px 20px 20px", "overflow-x": "auto", color: "var(--c-text)", "font-family": mono, "font-size": "0.875rem", "line-height": "1.7" } },
  "& .code-block-body pre": { raw: { margin: "0", "white-space": "pre", "min-width": "max-content" } },
  "& .docs-callout": { backgroundColor: colors.primaryAlpha08, borderRadius: "0 8px 8px 0", padding: "14px 18px", margin: "20px 0", fontSize: "0.9375rem", lineHeight: "1.65", color: colors.textDim, raw: { "border-inline-start": "3px solid var(--c-primary)" } },
  "& table": { raw: { display: "block", "max-width": "100%", "overflow-x": "auto", "border-collapse": "collapse", margin: "0 0 20px", "font-size": "0.875rem", color: "var(--c-text-dim)" } },
  "& th": { raw: { "text-align": "left", "white-space": "nowrap", "font-weight": "700", color: "var(--c-text)", padding: "8px 14px 8px 0", "border-bottom": "1px solid var(--c-border)" } },
  "& td": { raw: { padding: "8px 14px 8px 0", "border-bottom": "1px solid var(--c-border)", "vertical-align": "top" } },
  "& .docs-callout strong": { raw: { color: "var(--c-text)" } },
} as const;

export const ds = {
  layout: css("docs-layout", {
    display: "grid", gridTemplateColumns: "236px minmax(0, 1fr) 200px", gap: "clamp(32px, 3.5vw, 52px)",
    alignItems: "start", minHeight: "100vh", paddingTop: "16px",
    "@media (max-width: 1180px)": { gridTemplateColumns: "220px minmax(0, 1fr)", gap: "36px" },
    "@media (max-width: 900px)": { display: "block", paddingTop: "0", marginTop: "-20px" },
  }),
  sidebar: css("docs-sidebar", {
    display: "flex", flexDirection: "column", gap: "18px", position: "sticky", top: "calc(var(--header-h) + 36px)",
    height: "calc(100dvh - var(--header-h) - 48px)", raw: { "padding-inline-end": "22px", "border-inline-end": line },
    "@media (max-width: 900px)": { display: "none" },
  }),
  filterWrap: css("docs-filter-wrap", { display: "block" }),
  filterBox: css("docs-filter-box", {
    display: "flex", alignItems: "center", gap: "9px", height: "40px", padding: "0 10px 0 12px", borderRadius: "9px",
    color: colors.textDim, backgroundColor: colors.bgCard, border: `1px solid ${colors.borderLight}`,
    "&:focus-within": { borderColor: colors.primary, boxShadow: "0 0 0 3px var(--c-primary-alpha-13)" },
    "&:has(input:not(:placeholder-shown)) span": { display: "none" },
    "@media (max-width: 900px)": { height: "46px", backgroundColor: colors.bg },
  }),
  filter: css("docs-filter", {
    flex: "1", minWidth: "0", height: "100%", fontFamily: "inherit", fontSize: "14px", border: "0", outline: "none",
    color: colors.text, backgroundColor: "transparent", raw: { appearance: "none" },
    "&::placeholder": { color: colors.textDim },
    "@media (max-width: 900px)": { fontSize: "16px" },
  }),
  shortcut: css("docs-shortcut", {
    fontFamily: mono, fontSize: "12px", textAlign: "center", width: "20px", lineHeight: "20px",
    border: `1px solid ${colors.borderLight}`, borderRadius: "4px", "@media (max-width: 900px)": { display: "none" },
  }),
  empty: css("docs-empty", { color: colors.textDim, fontSize: "14px", textAlign: "center", "&:not(:empty)": { padding: "20px 0" } }),
  navGroups: css("docs-nav-groups", { overflowY: "auto", paddingBottom: "24px", raw: { "overscroll-behavior": "contain" } }),
  navGroupButton: css("docs-group", {
    display: "flex", alignItems: "center", gap: "11px", width: "100%", minHeight: "42px", padding: "6px 8px",
    borderRadius: "7px", fontSize: "14px", fontWeight: "600", color: colors.text, textAlign: "start",
    [CAN_HOVER]: { hover: { backgroundColor: colors.bgSecondary } },
    "& span": { flex: "1" }, "& svg": { flexShrink: 0, color: colors.textDim },
    "& svg:last-child": { transition: "transform 0.15s ease" },
    '&[aria-expanded="false"] svg:last-child': { transform: "rotate(-90deg)" },
    '&[aria-expanded="true"] svg:first-child': { color: colors.primaryInk },
    "&:disabled": { cursor: "default", backgroundColor: "transparent" }, "&:disabled svg:last-child": { display: "none" },
    "@media (max-width: 900px)": { minHeight: "46px", padding: "0 12px" },
  }),
  navLinks: css("docs-links", {
    margin: "2px 0 12px", raw: { "margin-inline-start": "16px", "border-inline-start": line },
    "@media (max-width: 900px)": { raw: { "margin-inline-start": "20px" } },
  }),
  navLink: css("docs-link", {
    display: "block", padding: "8px 8px", fontSize: "14px", lineHeight: "20px", color: colors.textDim,
    raw: { "padding-inline-start": "17px", "margin-inline-start": "-1px", "border-inline-start": "2px solid transparent", "border-start-end-radius": "6px", "border-end-end-radius": "6px" },
    [CAN_HOVER]: { hover: { color: colors.text, backgroundColor: colors.bgSecondary } },
    "@media (max-width: 900px)": { paddingTop: "12px", paddingBottom: "12px", fontSize: "15px" },
  }),
  navLinkActive: css("docs-link-active", {
    color: colors.primaryInk, backgroundColor: colors.primaryAlpha08, fontWeight: "600", raw: { "border-inline-start-color": colors.primary },
    [CAN_HOVER]: { hover: { color: colors.primaryInk } },
  }),

  content: css("docs-content", {
    paddingBottom: "76px", minWidth: "0", overflowWrap: "anywhere", ...contentTypography,
    "@media (max-width: 900px)": { paddingBottom: "60px", "& h3": { raw: { "scroll-margin-top": "calc(var(--header-h) + 64px)" } } },
    "@media (max-width: 600px)": {
      "& h1": { fontSize: "clamp(1.6rem, 7.6vw, 2.25rem)" }, "& h2": { fontSize: "1.5rem" },
      "& .code-block-body": { fontSize: "0.8125rem", padding: "14px" },
    },
  }),
  hero: css("docs-hero", {
    display: "grid", gridTemplateColumns: "minmax(0, 1fr) clamp(140px, 13vw, 186px)", gap: "16px", alignItems: "center",
    padding: "6px 0 36px",
    "@media (max-width: 900px)": { padding: "30px 0" },
    "@media (max-width: 680px)": { display: "block" },
  }),
  heroCopy: css("docs-hero-copy", {
    "& p": { fontSize: "1.0625rem", lineHeight: "1.6", margin: "0", maxWidth: "32em", raw: { "text-wrap": "pretty" } },
    "@media (max-width: 600px)": { "& p": { fontSize: "1rem" } },
  }),
  heroMarkWrap: css("docs-mark-wrap", {
    position: "relative", color: colors.borderLight, "& > svg:first-child": { width: "100%" },
    "@media (max-width: 680px)": { display: "none" },
  }),
  heroMark: css("docs-mark", { position: "absolute", top: "19%", left: "19%", width: "62%", height: "62%" }),
  quickstart: css("docs-start", {
    display: "flex", alignItems: "center", flexWrap: "wrap", gap: "12px", marginTop: "22px",
    "& > div": {
      height: "44px", padding: "0 7px 0 14px", fontSize: "0.8125rem", borderRadius: "9px", border: line,
      backgroundColor: colors.bgCard, boxShadow: "none", raw: { direction: "ltr" },
    },
    "& > div > span:first-child": { color: colors.primaryInk },
    "& button": { width: "32px", height: "34px", color: colors.textDim },
    "@media (max-width: 480px)": {
      display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "10px", "& button": { marginLeft: "auto" },
    },
  }),
  quickstartLink: css("docs-start-link", {
    display: "inline-flex", alignItems: "center", justifyContent: "center", height: "44px", padding: "0 16px", gap: "12px",
    borderRadius: "9px", backgroundColor: colors.primaryDark, color: colors.primaryText, fontSize: "14px", fontWeight: "600",
    [CAN_HOVER]: { hover: { filter: "brightness(1.08)" } },
    "&:dir(rtl) svg": { transform: "rotate(180deg)" },
  }),

  // Mobile (<= 900px) section bar: full-bleed, sticks under the header, opens the navigator sheet.
  sectionBar: css("pages-docs-styles-sectionBar", { display: "none", "@media (max-width: 900px)": { display: "block", position: "sticky", top: "var(--header-h)", zIndex: 40, height: "48px", margin: "0 calc(-1 * var(--gutter))", padding: "0 var(--gutter)", backgroundColor: colors.bg, borderBottom: `1px solid ${colors.border}` } }),
  sectionBarButton: css("pages-docs-styles-sectionBarButton", { display: "flex", alignItems: "center", gap: "6px", width: "100%", height: "47px", fontSize: "14px", color: colors.textMuted, textAlign: "start", "& svg": { raw: { "margin-inline-start": "auto" }, flexShrink: 0 } }),
  sectionBarGroup: css("pages-docs-styles-sectionBarGroup", { flexShrink: 0, whiteSpace: "nowrap" }),
  sectionBarTitle: css("pages-docs-styles-sectionBarTitle", { minWidth: "0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: colors.text }),

  scrim: css("pages-docs-styles-scrim", { position: "fixed", top: "0", right: "0", bottom: "0", left: "0", zIndex: 240, backgroundColor: "rgba(0,0,0,0.45)", cursor: "default" }),
  sheet: css("pages-docs-styles-sheet", { position: "fixed", left: "0", right: "0", bottom: "0", zIndex: 241, height: "min(700px, 85vh)", display: "flex", flexDirection: "column", overflow: "hidden", borderRadius: "16px 16px 0 0", borderTop: `1px solid ${colors.border}`, backgroundColor: colors.bgCard }),
  sheetDrag: css("pages-docs-styles-sheetDrag", { flexShrink: 0, cursor: "grab", raw: { "touch-action": "none" } }),
  sheetGrabber: css("pages-docs-styles-sheetGrabber", { flexShrink: 0, width: "32px", height: "4px", margin: "8px auto 0", borderRadius: "2px", backgroundColor: colors.borderLight }),
  sheetHead: css("pages-docs-styles-sheetHead", { flexShrink: 0, display: "flex", alignItems: "center", height: "52px", padding: "0 6px 0 20px" }),
  sheetTitle: css("pages-docs-styles-sheetTitle", { flex: "1", fontSize: "17px", fontWeight: "600", color: colors.text }),
  sheetClose: css("pages-docs-styles-sheetClose", { display: "flex", alignItems: "center", justifyContent: "center", width: "44px", height: "44px", borderRadius: "8px", color: colors.textDim, [CAN_HOVER]: { hover: { color: colors.text, backgroundColor: colors.bgSecondary } } }),
  sheetFilterWrap: css("pages-docs-styles-sheetFilterWrap", { display: "block", flexShrink: 0, padding: "4px 16px 12px" }),
  sheetList: css("pages-docs-styles-sheetList", { flex: "1", minHeight: "0", overflowY: "auto", padding: "0 8px 24px", raw: { "overscroll-behavior": "contain" } }),

  section: css("docs-section", {
    paddingTop: "36px", marginTop: "44px", borderTop: line,
    "&:first-of-type": { marginTop: "0", paddingTop: "30px" },
    // Keep offscreen sections cheap and localize scrolling to code blocks and tables.
    raw: { "scroll-margin-top": "var(--header-h)", "content-visibility": "auto", "contain-intrinsic-size": "auto 1200px" },
    "@media (max-width: 900px)": { raw: { "scroll-margin-top": "calc(var(--header-h) + 48px)" } },
    "@media (max-width: 600px)": { paddingTop: "28px", marginTop: "30px" },
  }),
  sectionHead: css("docs-section-head", { marginBottom: "14px", hover: { "& .section-anchor": { opacity: "1" } } }),
  sectionTitleRow: css("pages-docs-styles-sectionTitleRow", { display: "flex", alignItems: "center", gap: "10px", "@media (max-width: 600px)": { alignItems: "flex-start" } }),
  sectionAnchor: css("pages-docs-styles-sectionAnchor", { display: "inline-flex", alignItems: "center", justifyContent: "center", width: "28px", height: "28px", borderRadius: "6px", color: colors.textMuted, opacity: "0", transition: "opacity 0.18s ease", fontFamily: mono, fontSize: "0.86rem", focusVisible: { opacity: "1" }, hover: { color: colors.primaryInk, backgroundColor: colors.bgSecondary }, "@media (max-width: 600px)": { opacity: "1", width: "26px", height: "26px", flexShrink: 0 } }),

  // Long lists of examples stay available without pushing the API signature below the fold.
  examples: css("docs-examples", { '& button[aria-expanded="false"] + div': { display: "none" } }),
  examplesToggle: css("docs-examples-toggle", {
    display: "inline-flex", alignItems: "center", gap: "8px", minHeight: "36px", marginTop: "8px",
    color: colors.primaryInk, fontSize: "0.875rem", fontWeight: "600",
    '&[aria-expanded="true"] svg:last-child': { transform: "rotate(180deg)" },
    "@media (max-width: 600px)": { minHeight: "44px" },
  }),
  exampleLinks: css("pages-docs-styles-exampleLinks", { display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "12px" }),
  exampleLink: css("pages-docs-styles-exampleLink", { display: "inline-flex", alignItems: "center", gap: "7px", minHeight: "32px", padding: "4px 13px 4px 11px", borderRadius: "999px", border: `1px solid ${colors.borderLight}`, fontSize: "0.8125rem", fontWeight: "500", color: colors.textDim, transition: "color 0.15s ease, border-color 0.15s ease, background-color 0.15s ease", hover: { color: colors.primaryInk, borderColor: colors.borderPrimary, backgroundColor: colors.bgSecondary }, "& svg": { color: colors.primaryInk }, "@media (max-width: 600px)": { minHeight: "40px" } }),

  apiHeadingRow: css("pages-docs-styles-apiHeadingRow", { display: "flex", alignItems: "baseline", gap: "8px", margin: "12px 0 10px", fontSize: "0.8125rem", color: colors.textMuted }),
  apiTag: css("pages-docs-styles-apiTag", { fontFamily: mono }),
  apiSig: css("pages-docs-styles-apiSig", { fontFamily: mono, fontSize: "0.8rem", backgroundColor: colors.bgCode, border: `1px solid ${colors.border}`, borderRadius: "10px", padding: "16px 20px", margin: "16px 0 20px", color: colors.text, overflowX: "auto", lineHeight: "1.7", whiteSpace: "pre-wrap", maxWidth: "100%", "& .kw": { color: "var(--c-tok-keyword)", fontStyle: "normal" }, "& .fn": { color: "var(--c-tok-fn)", fontStyle: "normal" }, "& .ty": { color: "var(--c-tok-type)", fontStyle: "normal" }, "& .pt": { color: "var(--c-tok-punct)", fontStyle: "normal" }, "& .pr": { color: "var(--c-tok-prop)", fontStyle: "normal" } }),

  rail: css("docs-rail", {
    position: "sticky", top: "calc(var(--header-h) + 36px)", maxHeight: "calc(100dvh - var(--header-h) - 56px)",
    display: "flex", flexDirection: "column", overflowWrap: "anywhere", "@media (max-width: 1180px)": { display: "none" },
  }),
  outlineList: css("docs-outline-list", { overflowY: "auto" }),
  tocTitle: css("docs-outline-title", {
    display: "flex", alignItems: "center", gap: "9px", fontSize: "14px", fontWeight: "600", color: colors.text, margin: "4px 0 16px",
  }),
  toc: css("docs-outline", {
    raw: { "border-inline-start": line },
    "& a": { display: "block", fontSize: "13px", lineHeight: "1.5", paddingTop: "6px", paddingBottom: "6px", color: colors.textDim },
    "& a[aria-current]": { fontWeight: "500", color: colors.text },
    "& a:hover": { color: colors.primaryInk },
    '& a[aria-current="location"]': { color: colors.primaryInk, fontWeight: "600", raw: { "border-inline-start-color": colors.primary } },
  }),
  tocLink: css("docs-outline-link", { raw: { "margin-inline-start": "-1px", "border-inline-start": "2px solid transparent", "padding-inline-start": "14px" } }),
  tocHeading: css("docs-outline-heading", { raw: { "padding-inline-start": "28px" } }),
  facts: css("docs-facts", {
    marginTop: "24px", paddingTop: "18px", borderTop: line, fontSize: "0.8125rem", color: colors.textMuted,
    "& > div": { display: "flex", justifyContent: "space-between", gap: "12px", padding: "5px 0" },
    "& strong": { color: colors.textDim, fontWeight: "500" },
    "@media (min-width: 601px) and (max-width: 1180px)": { display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: "36px" },
  }),
  inlineFacts: css("docs-inline-facts", { "@media (min-width: 1181px)": { display: "none" } }),

  srOnly: css("pages-docs-styles-srOnly", { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" }),
  // Last base rule so it wins over the display set above (none of the toggled elements set display in a media query).
  hidden: css("pages-docs-styles-hidden", { display: "none" }),
};
