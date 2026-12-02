// app.ts: the desktop. The windows are a list() over one array of plain
// objects, placed by a dynamic style. Raising a window only changes its
// z-index, so its element never moves and whatever is typed in it stays.
// The layout leaves two regions: the tray in the top bar and a modal layer
// over everything. A window fills them with into() from inside itself, and
// what it puts there lives as long as the window does: close a running Timer
// and its tray icon goes with it. Close an unsaved note and the dialog that
// asks first is written in the window but drawn above the whole desktop.
//
// The shell follows GNOME: a top bar with Activities, the clock and the tray,
// a dock of programs under the workspace, and an overview with a search, the
// open windows and the app grid.
//
// Updates are scoped: every window carries scope(winScopeId(win)), and the
// top bar, the dock, the overview, the clock and the context menu carry their own, so a
// keystroke in one window (or a chart hover) re-evaluates that window alone.
// A plain update() is left for the rare structural changes — opening or
// closing a window, which rebuilds the windows list everywhere.
import "nuclo";
import { calendar, files, finance, kanban, notes, openFile, PROGRAMS, settings, terminal, type Program } from "./programs.ts";
import { active, close, compact, focus, minimize, move, open, remove, requestClose, resize, setDesk, snap, toggleMaximize, unsnap, windows, winScopeId, type Frame, type Win, type Zone } from "./windows.ts";
import { icon } from "./icons.ts";
import { getEntry, loadDisk } from "./filesystem.ts";
import { ContextMenu, contextMenuKey, contextMenuLifecycle, dismissContextMenu, showContextMenu } from "./context-menu.ts";
import { appearance, loadAppearance, theme } from "./settings.ts";
import { s } from "./styles.ts";

let menuOpen = false;
let search = "";
let clock = "--:--";
let date = "";
let booted = false;
let diskLoaded = false;
let snapZone: Zone = ""; // where the window being dragged would snap: drawn as a preview
open(files);

type Press = PointerEvent & { currentTarget: HTMLElement };

/** Re-evaluates one window — and, for manager changes, the task buttons too. */
const winUpdate = (win: Win, ...extra: string[]) => update(winScopeId(win), ...extra);

/** Raises a window: its frame and the previously active frame, plus the taskbar. */
function raise(win: Win) {
  const prev = active();
  focus(win);
  update(winScopeId(win), ...(prev && prev !== win ? [winScopeId(prev)] : []), "os-taskbar");
}

/** Where a window sits. Its style binding returns this, and a drag writes the same thing straight to the element. */
const frame = (win: Win) => win.maximized
  ? { translate: "none", width: "100%", height: "100%" }
  : { translate: `${win.x}px ${win.y}px`, width: `${win.w}px`, height: `${win.h}px` };

// A drag handle. Pointer capture keeps the moves coming to the handle even
// outside the window, for a mouse, a pen or a finger (touch-action: none).
// A drag is the hot path: the moves are folded into one write per frame, and
// that write goes to the frame's own style (a composited translate), so the
// window's contents are not re-evaluated until the drag ends.
// A title drag also snaps: let go at the top edge to maximize, at a side for
// that half of the desktop, and pull a snapped window away to get it back.
function drag(win: Win, from: () => [number, number], to: (a: number, b: number) => void, title = false) {
  let dx = 0, dy = 0, a = 0, b = 0, raf = 0, startX = 0, startY = 0, armed = false;
  let el: HTMLElement | null = null;
  let desk: DOMRect;
  const place = () => { raf = 0; if (!el) return; to(a, b); Object.assign(el.style, frame(win)); };
  const preview = (zone: Zone) => { if (zone !== snapZone) { snapZone = zone; update("os-snap"); } };
  return {
    onPointerDown: (e: Press) => {
      if (e.button !== 0 || compact() || (win.maximized && !title)) return; // on a phone-sized desktop windows fill the screen and stay put
      e.currentTarget.setPointerCapture(e.pointerId);
      el = e.currentTarget.closest<HTMLElement>("[data-os-window]")!;
      desk = el.parentElement!.getBoundingClientRect();
      [a, b] = from();
      dx = a - e.clientX;
      dy = b - e.clientY;
      startX = e.clientX;
      startY = e.clientY;
      armed = !title; // a title drag starts after a few pixels, so a click or a double-click never moves the window
      if (armed) el.dataset.moving = "";
    },
    onPointerMove: (e: Press) => {
      if (!el || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
      if (!armed) {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) < 5) return;
        armed = true;
        el.dataset.moving = "";
        if (win.maximized || win.restore) {
          // Pulled off its snap: its own size again, still under the pointer.
          const rect = el.getBoundingClientRect();
          const ratio = (e.clientX - rect.left) / rect.width;
          unsnap(win);
          dx = -desk.left - ratio * win.w;
          dy = rect.top - desk.top - e.clientY;
          el.classList.remove(...s.maximized.className.split(" ")); // its binding catches up when the drag ends
        }
      }
      a = e.clientX + dx;
      b = e.clientY + dy;
      raf ||= requestAnimationFrame(place);
      if (title) {
        const x = e.clientX - desk.left;
        const halves = desk.width >= 600; // two windows side by side need the room
        preview(e.clientY - desk.top <= 6 ? "max" : halves && x <= 6 ? "left" : halves && x >= desk.width - 6 ? "right" : "");
      }
    },
    // Released or cancelled: land the last move, then let the bindings catch up once.
    onLostPointerCapture: () => {
      if (!el) return;
      if (raf) { cancelAnimationFrame(raf); place(); }
      delete el.dataset.moving;
      el = null;
      snap(win, snapZone);
      preview("");
      winUpdate(win);
    },
  };
}

/** A resize handle: the frame as the drag begins, then how far the pointer has gone. */
function edge(win: Win, dir: string) {
  let from: Frame = win;
  return drag(win, () => { from = { x: win.x, y: win.y, w: win.w, h: win.h }; return [0, 0]; }, (dx, dy) => resize(win, dir, from, dx, dy));
}

function ConfirmDialog(win: Win) {
  return div(
    s.backdrop,
    div(
      s.dialog,
      { role: "alertdialog", "aria-modal": "true", "aria-label": "Discard changes?" },
      { onKeyDown: (e) => {
        if (e.key === "Escape") { e.stopPropagation(); win.confirming = false; winUpdate(win); }
        if (e.key === "Tab") {
          const controls = e.currentTarget.querySelectorAll<HTMLButtonElement>("button");
          if (e.shiftKey && document.activeElement === controls[0]) { e.preventDefault(); controls[1].focus(); }
          else if (!e.shiftKey && document.activeElement === controls[1]) { e.preventDefault(); controls[0].focus(); }
        }
      } },
      h3("Discard changes?"),
      p(`${win.title} has text that is not saved.`),
      div(
        s.actions,
        button(s.btn, "Keep editing", { onMount: (el) => el.focus(), onClick: () => { win.confirming = false; winUpdate(win); } }),
        // Closing the window removes its list() row, and this dialog with it.
        button(s.btn, s.danger, "Discard", { onClick: () => { close(win); update(); } }),
      ),
    ),
  );
}

function windowActions(win: Win) {
  return [
    { label: "Bring to front", icon: win.program.icon, run: () => focus(win) },
    { label: "Minimize", icon: "minimize", disabled: win.minimized, run: () => minimize(win) },
    { label: win.maximized ? "Restore size" : "Maximize", icon: win.maximized ? "restore" : "maximize", run: () => { focus(win); toggleMaximize(win); } },
    { label: "Close window", icon: "close", danger: true, run: () => requestClose(win) },
  ];
}
function desktopActions() {
  return [
    { label: "Open Files", icon: "files", run: () => { open(files); } },
    { label: "New note", icon: "notes", run: () => { open(notes); } },
    { label: "Open Terminal", icon: "terminal", run: () => { open(terminal); } },
    { label: "Open Kanban", icon: "kanban", run: () => { open(kanban); } },
    { label: "Open Finance", icon: "finance", run: () => { open(finance); } },
    { label: "Open Calendar", icon: "calendar", run: () => { open(calendar); } },
    { label: "Change wallpaper", icon: "settings", run: () => { open(settings); } },
    { label: "Show desktop", icon: "minimize", disabled: !windows.some((win) => !win.minimized), run: () => { for (const win of windows) minimize(win); } },
  ];
}

function WindowView(win: Win) {
  return section(
    s.win,
    scope(winScopeId(win)),
    {
      "data-os-window": String(win.id),
      "aria-label": () => win.title,
      class: () => cx(s.win, win === active() ? s.active : null, win.minimized ? s.minimized : null, win.maximized ? s.maximized : null, win.closing ? s.closing : null).className,
      style: () => ({ ...frame(win), zIndex: String(win.z) }),
      onPointerDown: () => raise(win),
    },
    header(
      s.bar,
      { tabIndex: 0, "aria-haspopup": "menu", "aria-label": () => `${win.title} window controls`, onContextMenu: (e) => { focus(win); winUpdate(win, "os-taskbar"); showContextMenu(e, win.title, windowActions(win)); }, onKeyDown: (e) => { contextMenuKey(e, win.title, windowActions(win)); } },
      div(s.title, { onDblClick: () => { toggleMaximize(win); winUpdate(win); } }, drag(win, () => [win.x, win.y], (x, y) => move(win, x, y), true), span(() => win.title), span(s.dirty, () => win.program.unsaved?.(win) ? "•" : "")),
      button(s.ctl, { title: "Minimize", "aria-label": "Minimize", onClick: () => { minimize(win); winUpdate(win, "os-taskbar"); } }, icon("minimize", 13)),
      button(s.ctl, s.ctlMax, { title: () => (win.maximized ? "Restore" : "Maximize"), "aria-label": "Maximize", "aria-pressed": () => String(win.maximized), onClick: () => { toggleMaximize(win); winUpdate(win); } }, icon("maximize", 11)),
      // Closing is structural: the windows list rebuilds, so one global update.
      button(s.ctl, { title: "Close", "aria-label": "Close", onClick: () => { requestClose(win); update(); } }, icon("close", 13)),
    ),
    div(s.body, win.program.view(win)),
    // Every side and corner resizes. The corners come last, so they sit over the sides.
    ...["n", "s", "e", "w", "nw", "ne", "sw"].map((dir) => div(s.edge, { "data-dir": dir }, edge(win, dir))),
    div(s.grip, edge(win, "se")),
    when(() => win.confirming, into("os-modal", ConfirmDialog(win))),
    // Closing: the frame fades out (see s.closing), then the window leaves the list.
    when(() => win.closing, span({ hidden: true }, on("mount", () => { const id = setTimeout(() => { remove(win); update(); }, 140); return () => clearTimeout(id); }))),
  );
}

const running = (program: Program) => windows.filter((win) => win.program === program && !win.closing);
const matches = () => Object.values(PROGRAMS).filter((program) => program.name.toLowerCase().includes(search.toLowerCase()));

/** Opens or closes the Activities overview: the top bar's button and the overview itself. */
function overview(on: boolean) {
  if (on === menuOpen) return;
  menuOpen = on;
  search = "";
  update("os-topbar", "os-overview");
}

/** Opens a program in a new window. Structural: one global update. */
function launch(program: Program) {
  menuOpen = false;
  open(program);
  update();
}

// One dock icon per program, with a dot under it while it runs. A click opens
// the program, or brings its window forward; on the window already in front
// it minimizes it, and with several windows it goes round them.
function DockItem(program: Program) {
  const press = () => {
    const mine = running(program);
    if (!mine.length) return launch(program);
    const front = active();
    const next = front && mine.includes(front) ? mine.filter((win) => win !== front).sort((a, b) => a.z - b.z)[0] : mine.sort((a, b) => b.z - a.z)[0];
    if (next) focus(next); else minimize(front!);
    update(...[front, next].filter((win) => !!win).map((win) => winScopeId(win!)), "os-taskbar");
  };
  const actions = () => {
    const top = running(program).sort((a, b) => b.z - a.z)[0];
    return [{ label: top ? "New window" : `Open ${program.name}`, icon: program.icon, run: () => { open(program); } }, ...(top ? windowActions(top) : [])];
  };
  return button(
    s.dockItem,
    {
      title: program.name,
      "aria-label": () => `${program.name}${running(program).length ? " · running" : ""}`,
      "aria-haspopup": "menu",
      "data-running": () => String(running(program).length > 0),
      "data-active": () => String(active()?.program === program),
      onClick: press,
      onContextMenu: (e) => showContextMenu(e, program.name, actions()),
      onKeyDown: (e) => { contextMenuKey(e, program.name, actions()); },
    },
    span(s.glyph, { "data-app": program.icon }, icon(program.icon, 22)),
    span(s.dockDot, { "aria-hidden": "true" }),
  );
}

/** An app icon with its name: the phone's home screen and the grid in the overview. */
function Icon(program: Program) {
  const actions = () => [{ label: `Open ${program.name}`, icon: program.icon, run: () => { open(program); } }];
  return button(
    s.icon,
    {
      "aria-haspopup": "menu",
      onContextMenu: (e) => showContextMenu(e, program.name, actions()),
      onKeyDown: (e) => { contextMenuKey(e, program.name, actions()); },
      title: `Open ${program.name}`,
      // On a phone an app is one screen: tapping its icon goes back to it. Elsewhere it opens another window.
      onClick: () => {
        const top = compact() ? running(program).sort((a, b) => b.z - a.z)[0] : undefined;
        if (!top) return launch(program);
        menuOpen = false; focus(top); update();
      },
    },
    span(s.glyph, { "data-app": program.icon }, icon(program.icon, 25)),
    program.name,
  );
}

function Clock() {
  return time(
    s.clock,
    scope("os-clock"),
    on("mount", () => {
      const tick = () => { const now = new Date(); clock = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); date = now.toLocaleDateString([], { month: "short", day: "numeric" }); update("os-clock"); };
      tick();
      const id = setInterval(tick, 30000);
      return () => clearInterval(id);
    }),
    span(() => date), span(() => clock),
  );
}

// The Activities overview, over the workspace: a search, the open windows and
// the app grid. Typing filters the apps, and Enter opens the first match.
function Overview() {
  return div(
    s.overview,
    { role: "dialog", "aria-label": "Activities", onClick: (e) => { if (e.target === e.currentTarget) overview(false); } },
    input(s.overviewSearch, { type: "search", "aria-label": "Search apps", placeholder: "Type to search", value: () => search, onMount: (el) => el.focus(), onInput: (e) => { search = e.currentTarget.value; update("os-overview"); }, onKeyDown: (e) => { if (e.key === "Enter" && matches()[0]) launch(matches()[0]); } }),
    when(() => !search && windows.some((win) => !win.closing),
      div(s.overviewWindows, list(() => windows.filter((win) => !win.closing), (win) => button(s.overviewWindow, { title: () => win.title, onClick: () => { menuOpen = false; focus(win); update(); } }, span(s.glyph, { "data-app": win.program.icon }, icon(win.program.icon, 18)), span(() => win.title)))),
    ),
    div(s.overviewApps, list(matches, Icon)),
    when(() => !matches().length, p(s.overviewEmpty, "No matching apps")),
  );
}

export function Desktop() {
  return div(
    s.app,
    contextMenuLifecycle(),
    {
      tabIndex: -1,
      "data-wallpaper": () => appearance.wallpaper,
      "data-accent": () => appearance.accent,
      "data-os-theme": theme,
      "data-booted": () => String(booted), // false in the server's HTML: a phone keeps the windows hidden until it has put them away
      onContextMenu: (e) => {
        if (e.defaultPrevented) return;
        if ((e.target as Element).closest(".os-backdrop")) { e.preventDefault(); return; }
        const id = (e.target as Element).closest("[data-os-window]")?.getAttribute("data-os-window");
        const win = windows.find((win) => String(win.id) === id);
        showContextMenu(e, win?.title ?? "Desktop", win ? windowActions(win) : desktopActions());
      },
      onKeyDown: (e) => {
        if (e.key === "Escape" && menuOpen) { e.stopPropagation(); overview(false); }
        if (e.key !== "ContextMenu" && !(e.shiftKey && e.key === "F10")) return;
        if ((e.target as Element).closest(".os-backdrop")) { e.preventDefault(); return; }
        const id = (e.target as Element).closest("[data-os-window]")?.getAttribute("data-os-window");
        const win = windows.find((win) => String(win.id) === id);
        contextMenuKey(e, win?.title ?? "Desktop", win ? windowActions(win) : desktopActions());
      },
    },
    on("mount", () => {
      if (!diskLoaded) { loadDisk(); diskLoaded = true; }
      loadAppearance();
      // With the "auto" theme the desktop follows the page, then the system: watch both.
      const system = matchMedia("(prefers-color-scheme: dark)");
      const repaint = () => update();
      const page = new MutationObserver(repaint);
      system.addEventListener("change", repaint);
      page.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      update();
      return () => { system.removeEventListener("change", repaint); page.disconnect(); };
    }),
    // The top bar: Activities, the clock, and the tray, where programs put
    // their own icons with into("os-tray", ...).
    header(
      s.topbar,
      scope("os-topbar"),
      button(s.topButton, { "aria-expanded": () => String(menuOpen), onClick: () => { dismissContextMenu(); overview(!menuOpen); } }, "Activities"),
      Clock(),
      div(s.tray, region({ id: "os-tray", type: "stack" }), button(s.topButton, { title: "Settings", "aria-label": "Settings", onClick: () => launch(settings) }, icon("settings", 15))),
    ),
    div(
      s.desk,
      on("mount", (el) => {
        const sizes = new ResizeObserver(() => {
          if (!el.clientWidth) return; // hidden while a source tab is showing: keep the windows as they are
          setDesk(el.clientWidth, el.clientHeight);
          if (!booted) {
            const welcome = getEntry("welcome");
            if (welcome) {
              openFile(welcome);
              const win = windows.at(-1)!;
              move(win, el.clientWidth - win.w - 24, 36);
            }
            // A phone starts on its home screen: the apps wait in the dock.
            if (compact()) for (const win of windows) minimize(win);
            booted = true;
          }
          update();
        });
        sizes.observe(el);
        return () => sizes.disconnect();
      }),
      { tabIndex: 0, "aria-haspopup": "menu", "aria-label": "Desktop workspace", onContextMenu: (e) => {
        if ((e.target as Element).closest("[data-os-window], .os-icon")) return;
        showContextMenu(e, "Desktop", desktopActions());
      }, onKeyDown: (e) => { if (e.target === e.currentTarget) contextMenuKey(e, "Desktop", desktopActions()); } },
      div(s.wallpaper, { "aria-hidden": "true" }, div(s.orbit), div(s.orbit, s.orbitTwo)),
      div(s.desktopHeading, strong("A little room to work."), span("Your files. Your ideas. Your pace.")),
      // The home screen of a phone-sized desktop; a wider one keeps its apps in the dock.
      div(s.icons, ...Object.values(PROGRAMS).map(Icon)),
      list(() => windows, WindowView),
      // After the windows, one layer under the one being dragged.
      div(s.snap, scope("os-snap"), { "aria-hidden": "true", "data-zone": () => snapZone, style: () => ({ zIndex: String((active()?.z ?? 1) - 1) }) }),
      div(scope("os-overview"), when(() => menuOpen, Overview())),
    ),
    // The dock: every program, and the grid that opens the overview.
    footer(
      s.taskbar,
      scope("os-taskbar"),
      nav(s.dock, { "aria-label": "Dock" },
        ...Object.values(PROGRAMS).map(DockItem),
        span(s.dockSeparator, { "aria-hidden": "true" }),
        button(s.dockItem, { title: "Show apps", "aria-label": "Show apps", onClick: () => { dismissContextMenu(); overview(!menuOpen); } }, span(s.dockGrid, icon("grid", 20))),
      ),
    ),
    // The modal layer, over the desktop and the dock. The context menu
    // list runs inside its own wrapper, so its scope stays out of the windows.
    div(scope("os-context-menu"), ContextMenu()),
    region({ id: "os-modal", type: "stack" }),
  );
}
