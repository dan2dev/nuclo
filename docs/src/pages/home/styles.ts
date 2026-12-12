import { css, colors } from "../../styles.ts";

export const hs = {
  paneHidden: css("pages-home-styles-paneHidden", { display: "none" }),
  preWrap: css("pages-home-styles-preWrap", { margin: "0", whiteSpace: "pre-wrap" }),
  demoTabBtnActive: css("pages-home-styles-demoTabBtnActive", { color: colors.primary, borderBottom: `2px solid ${colors.primary}` }),
  // One panel, three steps split by 1px dividers; a chevron on each divider shows the direction.
  pipe: css("pages-home-styles-pipe", { display: "grid", gridTemplateColumns: "1fr", marginTop: "46px", padding: "0", listStyle: "none", backgroundColor: colors.bgCard, border: `1px solid ${colors.border}`, borderRadius: "16px", "& > li + li": { raw: { "border-top": "1px solid var(--c-border)" } }, "@media (min-width: 901px)": { gridTemplateColumns: "repeat(3, minmax(0, 1fr))", "& > li + li": { raw: { "border-top": "none", "border-left": "1px solid var(--c-border)" } } } }),
  // The three steps of a DOM update.
  pipeNode: css("pages-home-styles-pipeNode", { position: "relative", display: "flex", flexDirection: "column", minWidth: "0", padding: "28px 24px", medium: { padding: "32px 28px" } }),
  pipeArrow: css("pages-home-styles-pipeArrow", { position: "absolute", top: "-13px", left: "24px", display: "flex", alignItems: "center", justifyContent: "center", width: "24px", height: "24px", borderRadius: "50%", backgroundColor: colors.bgCard, border: `1px solid ${colors.border}`, color: colors.textMuted, "& svg": { raw: { transform: "rotate(90deg)" } }, medium: { left: "28px" }, "@media (min-width: 901px)": { top: "34px", left: "-13px", "& svg": { raw: { transform: "none" } } } }),
  pipeStep: css("pages-home-styles-pipeStep", { display: "flex", alignItems: "baseline", gap: "10px", marginBottom: "14px", fontSize: "0.8125rem", fontWeight: "500", color: colors.textMuted }),
  pipeNum: css("pages-home-styles-pipeNum", { fontFamily: "ui-monospace, monospace", color: colors.primaryInk }),
  pipeTitle: css("pages-home-styles-pipeTitle", { fontFamily: "var(--display)", fontSize: "1.25rem", letterSpacing: "-.02em", fontWeight: "750", marginBottom: "8px" }),
  pipeDesc: css("pages-home-styles-pipeDesc", { fontSize: "0.9375rem", color: colors.textDim, lineHeight: "1.65", marginBottom: "20px" }),
  pipeCode: css("pages-home-styles-pipeCode", { marginTop: "auto", fontFamily: "ui-monospace, monospace", fontSize: "0.8rem", lineHeight: "1.6", backgroundColor: colors.bgCode, border: `1px solid ${colors.border}`, borderRadius: "10px", padding: "12px 14px", overflowX: "auto", whiteSpace: "pre" }),
  cmpGrid: css("pages-home-styles-cmpGrid", { display: "grid", gridTemplateColumns: "1fr", gap: "16px", marginTop: "46px", "@media (min-width: 901px)": { gridTemplateColumns: "1fr 1fr 1fr", gap: "18px" } }),
  cmpCol: css("pages-home-styles-cmpCol", { backgroundColor: colors.bgCard, borderRadius: "16px", padding: "28px 26px", transition: "transform 0.22s ease", hover: { transform: "translateY(-3px)" } }),
  cmpColFeatured: css("pages-home-styles-cmpColFeatured", { backgroundColor: colors.bgSecondary, boxShadow: "0 26px 64px -32px var(--c-primary-glow)", hover: { boxShadow: "0 30px 72px -30px var(--c-primary-glow)" } }),
  cmpHead: css("pages-home-styles-cmpHead", { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", marginBottom: "6px" }),
  cmpName: css("pages-home-styles-cmpName", { fontSize: "1.02rem", fontWeight: "700" }),
  cmpSub: css("pages-home-styles-cmpSub", { fontSize: "0.8rem", color: colors.textMuted, marginBottom: "20px", fontFamily: "ui-monospace, monospace" }),
  cmpLi: css("pages-home-styles-cmpLi", { display: "flex", gap: "10px", alignItems: "flex-start", fontSize: "0.875rem", color: colors.textDim, lineHeight: "1.6", padding: "7px 0", "& svg": { flexShrink: 0, marginTop: "4px" } }),
  cmpLiGood: css("pages-home-styles-cmpLiGood", { color: colors.text, "& svg": { color: colors.primary } }),
  cmpLiDim: css("pages-home-styles-cmpLiDim", { "& svg": { color: colors.textMuted } }),
  heroSection: css("pages-home-hero", { marginTop: "-20px", overflow: "hidden" }),
  heroInner: css("pages-home-hero-inner", {
    display: "grid", alignItems: "center", position: "relative", isolation: "isolate",
    gridTemplateColumns: "minmax(0, 1fr)", padding: "46px 0 20px", gap: "12px",
    "@media (min-width: 800px)": {
      gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: "0", padding: "clamp(50px, 5.2vw, 84px) 0",
    },
  }),
  heroCopy: css("pages-home-hero-copy", {
    position: "relative", zIndex: 1,
    "@media (max-width: 799px)": { textAlign: "center" },
  }),
  heroTitle: css("pages-home-title", {
    fontFamily: "var(--display)", fontSize: "clamp(2.5rem, 12.6vw, 4.8rem)", fontWeight: "790",
    letterSpacing: "-0.04em", lineHeight: "1.04", color: colors.text, raw: { "overflow-wrap": "anywhere" },
    "@media (min-width: 800px)": { fontSize: "clamp(3.2rem, 6.55vw, 5.75rem)" },
    "&:not(:lang(en))": { fontSize: "clamp(1.625rem, 9.3vw, 4.15rem)", lineHeight: "1.14" },
    "@media (min-width: 800px) and (max-width: 1350px)": {
      "&:not(:lang(en))": { fontSize: "4.65vw" },
    },
  }),
  heroEm: css("pages-home-emphasis", { color: "var(--display-accent)", "&:lang(en)": { marginRight: "-.08em" } }),
  heroDesc: css("pages-home-description", {
    fontSize: "clamp(1rem, 1.32vw, 1.16rem)", color: colors.textDim, lineHeight: "1.65", maxWidth: "495px",
    margin: "24px 0 30px", raw: { "text-wrap": "pretty" },
    "@media (max-width: 799px)": { margin: "18px auto 24px", raw: { "text-wrap": "balance" } },
  }),
  heroActions: css("pages-home-actions", {
    display: "flex", gap: "12px", flexWrap: "wrap",
    "@media (max-width: 799px)": { justifyContent: "center", gap: "10px" },
  }),
  heroBtn: css("pages-home-action", {
    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "10px",
    minHeight: "48px", padding: "0 22px", borderRadius: "10px", fontSize: "0.95rem", fontWeight: "650",
    transition: "background-color .18s, border-color .18s",
    "@media (max-width: 420px)": { padding: "0 12px", gap: "6px", fontSize: ".875rem" },
  }),
  heroPrimaryBtn: css("pages-home-start", {
    backgroundColor: "var(--action-fill)", color: "var(--action-ink)",
    "& svg": { transition: "transform .2s" },
    hover: { backgroundColor: "var(--action-hover)", "& svg": { transform: "translateX(3px)" } },
  }),
  heroSecondaryBtn: css("pages-home-examples", {
    border: `1px solid ${colors.borderLight}`, color: colors.text, backgroundColor: colors.bgCard,
    hover: { borderColor: colors.textMuted, backgroundColor: colors.bgLight },
  }),
  heroInstall: css("pages-home-install", { marginTop: "20px" }),
  heroInstallCmd: css("pages-home-install-cmd", {
    fontSize: ".875rem", padding: "0", gap: "10px", color: colors.text, backgroundColor: "transparent", boxShadow: "none",
    "& > span:first-child": { color: colors.primaryInk },
  }),
  heroCopyBtn: css("pages-home-copy", {
    display: "inline-flex", alignItems: "center", justifyContent: "center", width: "36px", height: "36px",
    borderRadius: "6px", color: colors.textMuted, flexShrink: 0,
    hover: { color: colors.text, backgroundColor: colors.bgLight },
  }),
  heroVisual: css("pages-home-visual", {
    position: "relative", width: "min(100%, 460px)", margin: "0 auto", isolation: "isolate",
    "@media (min-width: 800px)": { width: "108%", margin: "-4% -4%" },
    before: {
      content: '""', position: "absolute", inset: "-20% -30%", zIndex: -1, pointerEvents: "none",
      raw: {
        "background-image": "radial-gradient(circle, var(--grid-dot) 0.85px, transparent 1.15px), radial-gradient(ellipse, var(--plot-wash), transparent 59%)",
        "background-size": "20px 20px, 100% 100%", "background-position": "center",
        "mask-image": "radial-gradient(ellipse, black 32%, transparent 70%)",
      },
    },
  }),
  statsRow: css("pages-home-stats", {
    display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", padding: "30px 0",
    borderTop: `1px solid ${colors.borderLight}`, borderBottom: `1px solid ${colors.borderLight}`,
    "& > div + div": { raw: { "border-inline-start": "1px solid var(--c-border-light)" } },
    "@media (max-width: 600px)": { padding: "20px 0" },
  }),
  stat: css("pages-home-stat", {
    display: "flex", gap: "20px", padding: "4px 10px", justifyContent: "center", alignItems: "center",
    "& > svg": { color: colors.primaryInk, flexShrink: 0 },
    "@media (max-width: 799px)": { gap: "10px", textAlign: "center", flexDirection: "column", justifyContent: "start", "& > svg": { width: "24px", height: "24px" } },
  }),
  statCopy: css("pages-home-stat-copy", { display: "flex", flexDirection: "column", gap: "4px", alignItems: "start", "@media (max-width: 799px)": { alignItems: "center" } }),
  statNum: css("pages-home-stat-value", {
    fontFamily: "var(--display)", fontSize: "clamp(1.05rem, 2.1vw, 1.75rem)", fontWeight: "750", letterSpacing: "-.03em", lineHeight: "1.1", fontVariantNumeric: "tabular-nums",
  }),
  statLabel: css("pages-home-stat-label", { fontSize: "clamp(.75rem, 1.06vw, .9375rem)", color: colors.textDim, lineHeight: "1.45", raw: { "overflow-wrap": "anywhere", "text-wrap": "balance" } }),
  playground: css("pages-home-playground", { padding: "56px 0", medium: { padding: "88px 0" }, borderBottom: `1px solid ${colors.border}` }),
  playgroundInner: css("pages-home-playground-inner", {
    display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "28px", alignItems: "center",
    "@media (min-width: 960px)": { gridTemplateColumns: "minmax(0, .78fr) minmax(0, 1.22fr)", gap: "8%" },
  }),
  moreExamples: css("pages-home-more", { display: "inline-flex", alignItems: "center", gap: "8px", minHeight: "44px", marginTop: "14px", color: colors.primaryInk, fontWeight: "600", hover: { color: colors.text } }),
  heroDemoArea: css("pages-home-demo", { position: "relative", width: "100%", borderRadius: "16px", overflow: "hidden", border: `1px solid ${colors.borderLight}`, backgroundColor: colors.bgCard, color: colors.text }),

  // Demo card (macOS chrome overlay)
  demoChrome: css("pages-home-styles-demoChrome", { display: "flex", alignItems: "center", gap: "6px", padding: "13px 16px", backgroundColor: "var(--terminal-bar)", borderBottom: `1px solid ${colors.border}` }),

  heroDot: css("pages-home-styles-heroDot", { width: "10px", height: "10px", borderRadius: "50%", flexShrink: 0 }),

  heroDemoFilename: css("pages-home-styles-heroDemoFilename", { flex: "1", textAlign: "center", fontFamily: "ui-monospace, monospace", fontSize: "0.75rem", color: colors.textMuted }),

  demoTabBar: css("pages-home-styles-demoTabBar", { display: "flex", borderBottom: `1px solid ${colors.border}`, padding: "0 16px", backgroundColor: colors.bgCard }),

  demoTabBtn: css("pages-home-styles-demoTabBtn", { fontSize: "0.8rem", fontWeight: "700", color: colors.textMuted, padding: "10px 14px", borderBottom: "2px solid transparent", cursor: "pointer", backgroundColor: "transparent", border: "none", fontFamily: "system-ui, sans-serif", hover: { color: colors.textDim } }),



  demoCodePane: css("pages-home-styles-demoCodePane", { padding: "20px 22px", backgroundColor: "var(--terminal-bg)", color: "var(--terminal-text)", fontFamily: "ui-monospace, monospace", fontSize: "0.8rem", lineHeight: "1.7", overflowX: "auto", minHeight: "250px" }),

  // Philosophy section
  philosophySection: css("pages-home-styles-philosophySection", { position: "relative", overflow: "hidden", padding: "64px 0", borderBottom: `1px solid ${colors.border}`, backgroundColor: colors.bgFooter, medium: { padding: "96px 0" } }),

  philosophyInner: css("pages-home-styles-philosophyInner", { display: "grid", gridTemplateColumns: "1fr", gap: "36px", alignItems: "start", large: { gridTemplateColumns: "minmax(0, 0.9fr) minmax(0, 1.1fr)", gap: "72px" } }),

  philosophyQuote: css("pages-home-styles-philosophyQuote", { fontFamily: "var(--display)", fontSize: "1.625rem", fontWeight: "700", lineHeight: "1.28", letterSpacing: "-0.03em", raw: { "text-wrap": "balance" }, "& code": { raw: { "font-family": "ui-monospace, monospace", "font-size": "0.9em", color: "var(--c-primary-ink)" } }, medium: { fontSize: "2.375rem" } }),

  philosophyPoints: css("pages-home-philosophyPoints", { listStyle: "none", "& > li:first-child": { paddingTop: "0" }, "& > li:last-child": { paddingBottom: "0" }, "& > li + li": { borderTop: `1px solid ${colors.border}` } }),

  philosophyPoint: css("pages-home-philosophyPoint", { display: "flex", alignItems: "start", gap: "16px", padding: "22px 0", "& svg": { flexShrink: 0, color: colors.primaryInk, marginTop: "4px" } }),


  philosophyPointTitle: css("pages-home-styles-philosophyPointTitle", { fontSize: "1.0625rem", fontWeight: "600", marginBottom: "6px" }),

  philosophyPointDesc: css("pages-home-styles-philosophyPointDesc", { fontSize: "0.9375rem", color: colors.textDim, lineHeight: "1.65", "& code": { raw: { "font-family": "ui-monospace, monospace", "font-size": "0.875em", padding: "1px 5px", "border-radius": "4px", "background-color": "var(--c-bg-secondary)", color: "var(--c-text)" } } }),

  // Pipeline section. content-visibility skips layout/paint while off-screen;
  // contain-intrinsic-size is only a placeholder until it has rendered once.
  pipelineSection: css("pages-home-styles-pipelineSection", { padding: "56px 0 64px", borderBottom: `1px solid ${colors.border}`, medium: { padding: "96px 0" }, raw: { "content-visibility": "auto", "contain-intrinsic-size": "auto 560px" } }),

  featuresSection: css("pages-home-styles-featuresSection", { padding: "64px 0", borderBottom: `1px solid ${colors.border}`, medium: { padding: "96px 0" } }),

  features: css("pages-home-features", {
    display: "grid", gridTemplateColumns: "minmax(0, 1fr)", marginTop: "36px", gap: "26px 56px", listStyle: "none",
    medium: { gridTemplateColumns: "repeat(2, minmax(0, 1fr))" },
  }),

  feature: css("pages-home-feature", { paddingTop: "20px", borderTop: `1px solid ${colors.borderLight}` }),
  featureDesc: css("pages-home-styles-featureDesc", { fontSize: "0.9375rem", color: colors.textDim, lineHeight: "1.65", "& code": { raw: { "font-family": "ui-monospace, monospace", "font-size": "0.875em", padding: "1px 5px", "border-radius": "4px", "background-color": "var(--c-bg-secondary)", color: "var(--c-text)" } } }),

  featureKicker: css("pages-home-styles-featureKicker", { fontFamily: "ui-monospace, monospace", fontSize: "0.68rem", fontWeight: "800", letterSpacing: "0", textTransform: "uppercase", color: colors.textMuted, marginBottom: "6px" }),

  // Comparison section
  comparisonSection: css("pages-home-styles-comparisonSection", { position: "relative", overflow: "hidden", padding: "64px 0", borderBottom: `1px solid ${colors.border}`, backgroundColor: colors.bgFooter, medium: { padding: "96px 0" } }),

  cmpBadge: css("pages-home-styles-cmpBadge", { display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.64rem", fontWeight: "800", letterSpacing: "0", textTransform: "uppercase", color: colors.primary, padding: "3px 10px", borderRadius: "999px", backgroundColor: colors.primaryAlpha08 }),

  // Benchmark section: one panel (caption row, ranked bars, footnote) split by 1px dividers.
  benchSection: css("pages-home-styles-benchSection", { padding: "64px 0", borderBottom: `1px solid ${colors.border}`, backgroundColor: colors.bgFooter, medium: { padding: "96px 0" } }),

  benchLayout: css("pages-home-benchLayout", {
    display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "36px",
    large: { gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.7fr)", alignItems: "start", gap: "72px" },
  }),
  benchPanel: css("pages-home-benchmark", { backgroundColor: colors.bgCard, border: `1px solid ${colors.border}`, borderRadius: "16px" }),

  benchHead: css("pages-home-styles-benchHead", { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "4px 16px", flexWrap: "wrap", padding: "16px 20px", borderBottom: `1px solid ${colors.border}`, fontSize: "0.8125rem", color: colors.textDim, medium: { padding: "18px 28px" } }),

  benchCaption: css("pages-home-styles-benchCaption", { fontSize: "0.9375rem", fontWeight: "600", color: colors.text }),

  benchRows: css("pages-home-styles-benchRows", { display: "flex", flexDirection: "column", gap: "16px", padding: "24px 20px", listStyle: "none", medium: { gap: "14px", padding: "28px" } }),

  // Name + score on one line with the bar below; a single line from 601px.
  benchRow: css("pages-home-styles-benchRow", { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gridTemplateAreas: '"name value" "bar bar"', alignItems: "center", gap: "6px 12px", medium: { gridTemplateColumns: "168px minmax(0, 1fr) 40px", gridTemplateAreas: '"name bar value"', gap: "18px" } }),

  benchName: css("pages-home-styles-benchName", { gridArea: "name", fontSize: "0.875rem", fontWeight: "500", color: colors.textDim, whiteSpace: "nowrap" }),

  benchNameFeatured: css("pages-home-styles-benchNameFeatured", { color: colors.primaryInk, fontWeight: "600" }),

  benchVersion: css("pages-home-styles-benchVersion", { fontFamily: "ui-monospace, monospace", fontSize: "0.75rem", fontWeight: "400", color: colors.textMuted, marginLeft: "8px" }),

  benchBar: css("pages-home-styles-benchBar", { gridArea: "bar", height: "8px", borderRadius: "2px", backgroundColor: colors.borderLight }),

  benchBarFeatured: css("pages-home-styles-benchBarFeatured", { backgroundColor: colors.primary }),

  benchValue: css("pages-home-styles-benchValue", { gridArea: "value", textAlign: "right", fontFamily: "ui-monospace, monospace", fontSize: "0.8125rem", color: colors.textDim, fontVariantNumeric: "tabular-nums" }),

  benchValueFeatured: css("pages-home-styles-benchValueFeatured", { color: colors.primaryInk, fontWeight: "600" }),

  benchFoot: css("pages-home-styles-benchFoot", { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "8px 24px", flexWrap: "wrap", padding: "16px 20px", borderTop: `1px solid ${colors.border}`, fontSize: "0.8125rem", color: colors.textDim, lineHeight: "1.6", medium: { padding: "18px 28px" } }),

  benchSourceLink: css("pages-home-styles-benchSourceLink", { raw: { "overflow-wrap": "anywhere" }, color: colors.primaryInk, fontWeight: "500", borderBottom: `1px solid ${colors.borderLight}`, hover: { borderColor: colors.text } }),

  // Quick start section
  quickStartSection: css("pages-home-styles-quickStartSection", { padding: "64px 0", medium: { padding: "96px 0" } }),

  quickStartStep: css("pages-home-styles-quickStartStep", { display: "flex", flexDirection: "column", backgroundColor: colors.bgCard, borderRadius: "16px", overflow: "hidden", transition: "transform 0.22s ease", hover: { transform: "translateY(-3px)", boxShadow: "0 18px 44px -24px rgba(0,0,0,0.3)" } }),

  stepHeader: css("pages-home-styles-stepHeader", { padding: "24px 24px 16px", flex: "1" }),

  // Examples teaser section
  examplesTeaserSection: css("pages-home-styles-examplesTeaserSection", { padding: "64px 0", medium: { padding: "96px 0" } }),

  examplesTeaserGrid: css("pages-home-styles-examplesTeaserGrid", { display: "grid", gridTemplateColumns: "1fr", gap: "20px", marginTop: "32px", medium: { gridTemplateColumns: "1fr 1fr", marginTop: "48px" } }),

  teaserCard: css("pages-home-styles-teaserCard", { backgroundColor: colors.bgCard, borderRadius: "16px", overflow: "hidden", transition: "transform 0.22s ease", hover: { transform: "translateY(-3px)", boxShadow: "0 22px 52px -28px var(--c-primary-glow)" } }),

  teaserDemoPane: css("pages-home-styles-teaserDemoPane", { padding: "32px 24px", minHeight: "200px", display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: colors.bgCode }),

  teaserCodePane: css("pages-home-styles-teaserCodePane", { padding: "16px 20px", backgroundColor: colors.bgCode, fontFamily: "ui-monospace, monospace", fontSize: "0.78rem", lineHeight: "1.7", overflowX: "auto" }),

  // CTA section
  ctaSection: css("pages-home-styles-ctaSection", { padding: "64px 0 80px", medium: { padding: "96px 0 112px" } }),

  ctaPanel: css("pages-home-ctaPanel", {
    display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "28px",
    "@media (min-width: 901px)": { gridTemplateColumns: "minmax(0, 1fr) minmax(320px, auto)", alignItems: "center", gap: "48px" },
  }),


  ctaSub: css("pages-home-styles-ctaSub", { maxWidth: "480px", fontSize: "1rem", lineHeight: "1.65", color: colors.textDim }),

  ctaSide: css("pages-home-styles-ctaSide", { display: "flex", flexDirection: "column", gap: "12px" }),

  // Overrides the shared install bar (hero keeps its own look).
  ctaInstallCmd: css("pages-home-styles-ctaInstallCmd", { display: "flex", width: "100%", boxSizing: "border-box", whiteSpace: "nowrap", fontSize: "clamp(.7rem, 3.1vw, .8125rem)", boxShadow: "none", border: `1px solid ${colors.border}`, borderRadius: "10px", backgroundColor: colors.bgCode, "& > button": { marginLeft: "auto" }, "@media (max-width: 380px)": { padding: "8px 4px 8px 10px", gap: "6px" } }),

  ctaActions: css("pages-home-styles-ctaActions", { display: "flex", flexWrap: "wrap", gap: "10px", "& > a": { flex: "1 1 auto" } }),

  ctaBtn: css("pages-home-styles-ctaBtn", { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "8px", height: "44px", padding: "0 18px", borderRadius: "8px", fontSize: "0.9375rem", fontWeight: "600", whiteSpace: "nowrap" }),

  ctaBtnPrimary: css("pages-home-ctaBtnPrimary", { backgroundColor: "var(--action-fill)", color: "var(--action-ink)", hover: { backgroundColor: "var(--action-hover)" } }),

  ctaBtnSecondary: css("pages-home-styles-ctaBtnSecondary", { border: `1px solid ${colors.borderLight}`, color: colors.text, hover: { backgroundColor: colors.bgSecondary } }),
};
