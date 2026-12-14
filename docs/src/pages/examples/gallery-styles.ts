import { CAN_HOVER, colors as c, css } from "../../styles.ts";

const line = `1px solid ${c.border}`;
const focus = { outline: `2px solid ${c.primary}`, outlineOffset: "3px" };
const mono = "ui-monospace, monospace";

export const gallery = {
  hero: css("gallery-hero", {
    display: "flex", flexDirection: "column", justifyContent: "center", position: "relative", isolation: "isolate",
    padding: "24px 0 28px", medium: { minHeight: "188px", padding: "34px 0" },
    large: { minHeight: "213px" },
  }),
  titleRow: css("gallery-title-row", { display: "flex", alignItems: "center", gap: "16px" }),
  title: css("gallery-title", {
    fontSize: "clamp(2.8rem, 5vw, 4.25rem)", lineHeight: "1.06", fontWeight: "700",
    letterSpacing: "-0.055em", "& span": { color: c.primary },
  }),
  subtitle: css("gallery-subtitle", {
    maxWidth: "32em", fontSize: "1rem", color: c.textDim, lineHeight: "1.55", marginTop: "14px",
    raw: { "text-wrap": "balance" }, medium: { fontSize: "1.125rem", maxWidth: "48%" },
  }),
  wave: css("gallery-wave", {
    position: "absolute", width: "52%", top: "0", bottom: "0", zIndex: -1, color: c.primary,
    raw: { "inset-inline-end": "0", "mask-image": "linear-gradient(to right, transparent, black 22%, black 80%, transparent)" },
    "& svg": { width: "100%", height: "100%" },
    "@media (max-width: 600px)": { position: "static", flex: "1", minWidth: "0", height: "60px" },
    "@media (max-width: 350px)": { display: "none" },
  }),

  catalog: css("gallery-catalog", { paddingBottom: "80px", raw: { "scroll-margin-top": "var(--header-h)" } }),
  toolbar: css("gallery-toolbar", {
    display: "flex", gap: "24px", alignItems: "center", justifyContent: "space-between",
    position: "sticky", top: "var(--header-h)", zIndex: 2, backgroundColor: c.bg, borderBottom: line,
    "@media (max-width: 1050px)": { flexDirection: "column-reverse", alignItems: "stretch", gap: "4px", paddingTop: "8px" },
  }),
  categories: css("gallery-categories", {
    display: "flex", gap: "clamp(18px, 1.85vw, 30px)", minWidth: "0", overflowX: "auto",
    "@media (max-width: 740px)": { gap: "24px" },
    raw: { "scrollbar-width": "none" },
  }),
  tab: css("gallery-tab", {
    display: "flex", alignItems: "center", gap: "8px", minHeight: "60px", whiteSpace: "nowrap",
    color: c.textDim, fontWeight: "500", fontSize: "0.9375rem", borderBottom: "2px solid transparent",
    transition: "color .15s, border-color .15s", hover: { color: c.text },
    "&[aria-pressed=true]": { color: c.text, borderBottomColor: c.primary },
    "&[aria-pressed=true] span": { backgroundColor: c.primaryAlpha13, color: c.primaryInk },
    focusVisible: { ...focus, outlineOffset: "-2px" },
    "@media (max-width: 1050px)": { minHeight: "50px" },
  }),
  search: css("gallery-search", {
    display: "flex", gap: "10px", alignItems: "center", color: c.textMuted, backgroundColor: c.bgCard,
    border: `1px solid ${c.borderLight}`, borderRadius: "9px", padding: "0 12px", height: "42px",
    "@media (min-width: 1051px)": { width: "clamp(240px, 22vw, 300px)", flexShrink: 0, marginBottom: "6px" },
    "&:focus-within": { borderColor: c.primary, boxShadow: `0 0 0 3px ${c.primaryAlpha08}` },
    "& input": { flex: "1", minWidth: "0", height: "100%", outline: "none", backgroundColor: "transparent", border: "0", color: c.text, fontFamily: "inherit", fontSize: "1rem", large: { fontSize: "0.90625rem" } },
    "& input::placeholder": { color: c.textDim, opacity: "0.8" },
    "& kbd": { width: "21px", lineHeight: "20px", fontFamily: mono, fontSize: "0.75rem", border: `1px solid ${c.borderLight}`, borderRadius: "5px", textAlign: "center" },
    "&:focus-within kbd": { display: "none" }, "@media (hover: none)": { "& kbd": { display: "none" } },
  }),
  group: css("gallery-group", { marginTop: "32px", "&:not([hidden]) ~ section": { marginTop: "44px" } }),
  groupTitle: css("gallery-group-title", {
    display: "flex", alignItems: "center", gap: "10px", fontSize: "1.5rem", letterSpacing: "-0.035em",
    fontWeight: "650", lineHeight: "1.25", marginBottom: "18px",
  }),
  count: css("gallery-count", {
    fontFamily: mono, fontSize: "0.75rem", fontWeight: "500", letterSpacing: "0", color: c.textDim,
    borderRadius: "6px", backgroundColor: c.bgLight, minWidth: "23px", padding: "0 6px", lineHeight: "22px", textAlign: "center",
  }),
  groupSub: css("gallery-group-sub", { margin: "-8px 0 20px", color: c.textDim, fontSize: "0.9375rem" }),
  grid: css("gallery-grid", {
    display: "grid", gap: "18px", gridTemplateColumns: "minmax(0,1fr)",
    medium: { gridTemplateColumns: "repeat(2,minmax(0,1fr))" },
    "@media (min-width: 880px)": { gridTemplateColumns: "repeat(3,minmax(0,1fr))" },
    "@media (min-width: 880px) and (max-width: 1149px)": {
      "&:has(> a:nth-child(4):last-child)": { gridTemplateColumns: "repeat(2,minmax(0,1fr))" },
    },
    "@media (min-width: 1150px)": { gridTemplateColumns: "repeat(4,minmax(0,1fr))" },
  }),
  card: css("gallery-card", {
    border: line, borderRadius: "14px", backgroundColor: c.bgCard, overflow: "hidden", color: c.text,
    transition: "border-color .2s, box-shadow .2s", focusVisible: focus,
    [CAN_HOVER]: {
      hover: { borderColor: c.borderPrimary, boxShadow: "0 12px 26px -20px var(--c-primary-glow)" },
      "&:hover h3 svg": { color: c.primaryInk },
      "&:hover > div:first-child svg": { transform: "scale(1.06)" },
    },
    "@media (prefers-reduced-motion: reduce)": { "& svg": { raw: { transition: "none !important" } } },
  }),
  art: css("gallery-art", {
    height: "146px", display: "grid", placeItems: "center", borderBottom: line, overflow: "hidden",
    backgroundColor: `color-mix(in srgb, ${c.bgSecondary} 65%, ${c.bgCard})`,
    backgroundImage: `radial-gradient(circle, ${c.border} 0.85px, transparent 1px)`, backgroundSize: "14px 14px", backgroundPosition: "center",
    "& svg": { width: "min(84%, 224px)", height: "118px", transition: "transform .32s ease" },
  }),
  copy: css("gallery-copy", { padding: "17px 19px 20px" }),
  cardTitle: css("gallery-card-title", {
    display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px",
    fontSize: "1.125rem", fontWeight: "650", letterSpacing: "-0.025em", lineHeight: "1.35", overflowWrap: "anywhere",
    "& svg": { flexShrink: 0, color: c.textMuted, transition: "color .15s" },
  }),
  description: css("gallery-description", {
    marginTop: "7px", fontSize: "0.90625rem", color: c.textDim, lineHeight: "1.55",
    display: "-webkit-box", overflow: "hidden", overflowWrap: "anywhere",
    raw: { "-webkit-line-clamp": "3", "-webkit-box-orient": "vertical" },
    "& code": { fontFamily: mono, fontSize: "0.875em", backgroundColor: c.bgLight, padding: "1px 4px", borderRadius: "4px", color: c.text },
  }),
  package: css("gallery-package", { display: "inline-block", marginTop: "12px", fontFamily: mono, fontSize: "0.75rem", color: c.primaryInk }),
  status: css("gallery-status", {
    position: "absolute", width: "1px", height: "1px", overflow: "hidden", raw: { "clip-path": "inset(50%)" },
  }),
  empty: css("gallery-empty", {
    textAlign: "center", padding: "72px 0", "& h2": { fontSize: "1.25rem" },
    "& button": { color: c.primaryInk, padding: "12px", fontSize: "1rem", hover: { textDecoration: "underline" } },
  }),
};
