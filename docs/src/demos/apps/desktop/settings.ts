// settings.ts: how the desktop looks, and the Settings window that changes it.
// The look is three plain strings — a theme, an accent and a wallpaper — that
// the desktop root turns into attributes; styles.ts does the rest with custom
// properties. Every change is saved in this browser and is global: one
// update() repaints every window, the taskbar and the wallpaper.
import "nuclo";
import type { Program } from "./programs.ts";
import { winScopeId } from "./windows.ts";
import { entries, fmtCount, fmtSize, resetDisk, sizeOf, storageStatus } from "./filesystem.ts";
import { s } from "./styles.ts";

const OPTIONS = { theme: ["auto", "light", "dark"], accent: ["blue", "green", "purple", "orange"], wallpaper: ["adwaita", "dusk", "slate"] } as const;
type Key = keyof typeof OPTIONS;
const KEY = "nuclo-desktop-appearance-v1";

export const appearance: Record<Key, string> = { theme: "auto", accent: "blue", wallpaper: "adwaita" };

/** Reads the saved look, once, in the browser. Anything unknown is ignored. */
export function loadAppearance() {
  try {
    const saved = { wallpaper: localStorage.getItem("nuclo-desktop-wallpaper"), ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
    for (const key of Object.keys(OPTIONS) as Key[]) if ((OPTIONS[key] as readonly string[]).includes(saved[key])) appearance[key] = saved[key];
  } catch {}
}

export function setAppearance(key: Key, value: string) {
  appearance[key] = value;
  try { localStorage.setItem(KEY, JSON.stringify(appearance)); } catch {}
  update(); // the attributes live on the desktop root, outside any window
}

/**
 * The theme in effect. "auto" follows the page when it has a theme of its own
 * (the docs set <html data-theme>), then the system. On the server it stays
 * "auto", and a prefers-color-scheme rule in styles.ts covers the first paint.
 */
export function theme(): string {
  if (appearance.theme !== "auto" || typeof matchMedia !== "function") return appearance.theme;
  const page = document.documentElement?.dataset?.theme;
  return page === "dark" || page === "light" ? page : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

const label = (value: string) => value[0].toUpperCase() + value.slice(1);

/** One choice of a setting: a button that is pressed while it is the current one. */
const choice = (key: Key, value: string, ...mods: NodeModLike<"button">[]) =>
  button({ "aria-pressed": () => String(appearance[key] === value), title: label(value), onClick: () => setAppearance(key, value) }, ...mods);

const usage = () => {
  const live = entries.filter((e) => !e.trashed);
  return `${fmtCount(live.length)} · ${fmtSize(live.reduce((sum, e) => sum + sizeOf(e), 0))}`;
};

export const settings: Program<{ confirming: boolean }> = {
  name: "Settings", icon: "settings", size: [440, 500], init: () => ({ confirming: false }),
  view: (win) => {
    const confirm = (on: boolean) => { win.state.confirming = on; update(winScopeId(win)); };
    return div(s.setPage,
      section(s.setGroup, h3("Appearance"),
        div(s.setCard,
          div(s.setRow,
            div(s.setLabel, strong("Theme"), span(() => appearance.theme === "auto" ? `Automatic · ${theme()} now` : `Always ${appearance.theme}`)),
            div(s.seg, { role: "group", "aria-label": "Theme" }, ...OPTIONS.theme.map((value) => choice("theme", value, s.segItem, label(value)))),
          ),
          div(s.setRow,
            div(s.setLabel, strong("Accent"), span("Buttons, selections and highlights")),
            div(s.setDots, { role: "group", "aria-label": "Accent" }, ...OPTIONS.accent.map((value) => choice("accent", value, s.setDot, { "data-accent": value, "aria-label": label(value) }))),
          ),
          div(s.setRow, s.setStack,
            div(s.setLabel, strong("Wallpaper"), span("The backdrop behind your windows")),
            div(s.setWalls, { role: "group", "aria-label": "Wallpaper" }, ...OPTIONS.wallpaper.map((value) => choice("wallpaper", value, s.setWall, { "data-wallpaper": value }, span(s.setWallArt, { "aria-hidden": "true" }), label(value)))),
          ),
        ),
      ),
      section(s.setGroup, h3("Storage"),
        div(s.setCard,
          div(s.setRow,
            div(s.setLabel, strong("Simulated disk"), span(() => storageStatus)),
            span(s.setValue, usage),
          ),
          div(s.setRow,
            div(s.setLabel, strong("Reset files"), span(() => win.state.confirming ? "Every file and folder will be erased. This cannot be undone." : "Erase everything and bring back the starter files")),
            when(() => win.state.confirming,
              div(s.row, button(s.btn, "Cancel", { onMount: (el) => el.focus(), onClick: () => confirm(false) }), button(s.btn, s.danger, "Erase", { onClick: () => { resetDisk(); win.state.confirming = false; update(); } })),
            ).else(button(s.btn, "Reset…", { onClick: () => confirm(true) })),
          ),
        ),
      ),
      p(s.setFoot, "Your settings and files stay in this browser. No real files on your device are changed."),
    );
  },
};
