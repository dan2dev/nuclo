// app.ts: the desktop. The windows are a list() over one array of plain
// objects, placed by a dynamic style. Raising a window only changes its
// z-index, so its element never moves and whatever is typed in it stays.
// The layout leaves two regions: the tray in the taskbar and a modal layer
// over everything. A window fills them with into() from inside itself, and
// what it puts there lives as long as the window does: close a running Timer
// and its tray icon goes with it. Close an unsaved note and the dialog that
// asks first is written in the window but drawn above the whole desktop.
//
// Updates are scoped: every window carries scope(winScopeId(win)), and the
// taskbar, the clock and the context menu carry their own scopes, so a
// keystroke in one window (or a chart hover) re-evaluates that window alone.
// A plain update() is left for the rare structural changes — opening or
// closing a window, which rebuilds the windows list everywhere.
import "nuclo";
import { appearance, calendar, files, finance, kanban, notes, openFile, PROGRAMS, settings, terminal, type Program } from "./programs.ts";
import { active, close, compact, focus, minimize, move, open, remove, requestClose, resize, setDesk, snap, toggleMaximize, unsnap, windows, winScopeId, type Frame, type Win, type Zone } from "./windows.ts";
import { icon } from "./icons.ts";
import { getEntry, loadDisk } from "./filesystem.ts";
import { ContextMenu, contextMenuKey, contextMenuLifecycle, dismissContextMenu, showContextMenu } from "./context-menu.ts";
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
      div(s.title, { onDblClick: () => { toggleMaximize(win); winUpdate(win); } }, drag(win, () => [win.x, win.y], (x, y) => move(win, x, y), true), icon(win.program.icon, 17), span(() => win.title), span(s.dirty, () => win.program.unsaved?.(win) ? "•" : "")),
      button(s.ctl, { title: "Minimize", "aria-label": "Minimize", onClick: () => { minimize(win); winUpdate(win, "os-taskbar"); } }, icon("minimize", 15)),
      button(s.ctl, s.ctlMax, { title: () => (win.maximized ? "Restore" : "Maximize"), "aria-label": "Maximize", "aria-pressed": () => String(win.maximized), onClick: () => { toggleMaximize(win); winUpdate(win); } }, icon("maximize", 14)),
      // Closing is structural: the windows list rebuilds, so one global update.
      button(s.ctl, s.close, { title: "Close", "aria-label": "Close", onClick: () => { requestClose(win); update(); } }, icon("close", 15)),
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

function TaskButton(win: Win) {
  return button(
    s.task,
    {
      class: () => cx(s.task, win === active() ? s.current : null, win.minimized ? s.faded : null).className,
      "aria-haspopup": "menu",
      onContextMenu: (e) => showContextMenu(e, win.title, windowActions(win)),
      onKeyDown: (e) => { contextMenuKey(e, win.title, windowActions(win)); },
      title: () => win.title,
      "aria-pressed": () => String(win === active()),
      onClick: () => {
        const prev = active();
        if (win === prev) minimize(win);
        else focus(win);
        update(winScopeId(win), ...(prev && prev !== win ? [winScopeId(prev)] : []), "os-taskbar");
      },
    },
    icon(win.program.icon, 18),
    span(s.label, () => win.title),
  );
}

function Icon(program: Program) {
  return button(
    s.icon,
    {
      "aria-haspopup": "menu",
      onContextMenu: (e) => showContextMenu(e, program.name, [{ label: `Open ${program.name}`, icon: program.icon, run: () => { open(program); } }]),
      onKeyDown: (e) => { contextMenuKey(e, program.name, [{ label: `Open ${program.name}`, icon: program.icon, run: () => { open(program); } }]); },
      title: `Open ${program.name}`,
      onClick: () => { open(program); update(); },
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
    span(() => clock), span(s.clockDate, () => date),
  );
}

export function Desktop() {
  return div(
    s.app,
    contextMenuLifecycle(),
    {
      tabIndex: -1,
      "data-wallpaper": () => appearance.wallpaper,
      "data-booted": () => String(booted), // false in the server's HTML: a phone keeps the windows hidden until it has put them away
      onContextMenu: (e) => {
        if (e.defaultPrevented) return;
        if ((e.target as Element).closest(".os-backdrop")) { e.preventDefault(); return; }
        const id = (e.target as Element).closest("[data-os-window]")?.getAttribute("data-os-window");
        const win = windows.find((win) => String(win.id) === id);
        menuOpen = false;
        showContextMenu(e, win?.title ?? "Desktop", win ? windowActions(win) : desktopActions());
      },
      onKeyDown: (e) => {
        if (e.key === "Escape" && menuOpen) { e.stopPropagation(); menuOpen = false; update("os-taskbar"); }
        if (e.key !== "ContextMenu" && !(e.shiftKey && e.key === "F10")) return;
        if ((e.target as Element).closest(".os-backdrop")) { e.preventDefault(); return; }
        const id = (e.target as Element).closest("[data-os-window]")?.getAttribute("data-os-window");
        const win = windows.find((win) => String(win.id) === id);
        contextMenuKey(e, win?.title ?? "Desktop", win ? windowActions(win) : desktopActions());
      },
    },
    on("mount", () => {
      if (!diskLoaded) { loadDisk(); diskLoaded = true; }
      try { const saved = localStorage.getItem("nuclo-desktop-wallpaper"); if (saved && ["grove", "dusk", "slate"].includes(saved)) appearance.wallpaper = saved; } catch {}
      update();
    }),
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
            // A phone starts on its home screen: the apps wait in the taskbar.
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
        menuOpen = false; showContextMenu(e, "Desktop", desktopActions());
      }, onKeyDown: (e) => { if (e.target === e.currentTarget) contextMenuKey(e, "Desktop", desktopActions()); }, onPointerDown: () => { if (menuOpen) { menuOpen = false; update("os-taskbar"); } } },
      div(s.wallpaper, { "aria-hidden": "true" }, div(s.orbit), div(s.orbit, s.orbitTwo)),
      div(s.desktopHeading, strong("A little room to work."), span("Your files. Your ideas. Your pace.")),
      div(s.icons, ...Object.values(PROGRAMS).map(Icon)),
      list(() => windows, WindowView),
      // After the windows, one layer under the one being dragged.
      div(s.snap, scope("os-snap"), { "aria-hidden": "true", "data-zone": () => snapZone, style: () => ({ zIndex: String((active()?.z ?? 1) - 1) }) }),
    ),
    footer(
      s.taskbar,
      scope("os-taskbar"),
      button(s.start, { "aria-expanded": () => String(menuOpen), onClick: () => { dismissContextMenu(); menuOpen = !menuOpen; update("os-taskbar"); } }, icon("grid", 18), span("Apps")),
      when(() => menuOpen, nav(s.menu, { "aria-label": "Applications" },
        div(s.launcherHeading, strong("Your workspace"), span("Find something to open")),
        input(s.input, { type: "search", "aria-label": "Search apps", placeholder: "Search apps…", value: () => search, onMount: (el) => el.focus(), onInput: (e) => { search = e.currentTarget.value; update("os-taskbar"); }, onKeyDown: (e) => { if (e.key === "Enter") { const program = Object.values(PROGRAMS).find((p) => p.name.toLowerCase().includes(search.toLowerCase())); if (program) { open(program); menuOpen = false; update(); } } } }),
        list(() => Object.values(PROGRAMS).filter((p) => p.name.toLowerCase().includes(search.toLowerCase())), (p) => button(s.item, { onClick: () => { menuOpen = false; open(p); update(); } }, icon(p.icon), p.name)),
        when(() => !Object.values(PROGRAMS).some((p) => p.name.toLowerCase().includes(search.toLowerCase())), p(s.empty, "No matching apps")),
      )),
      div(s.tasks, list(() => windows, TaskButton)),
      button(s.showDesktop, { title: "Show desktop", "aria-label": "Show desktop", onClick: () => { for (const win of windows) minimize(win); update(...windows.map((win) => winScopeId(win)), "os-taskbar"); } }, icon("minimize", 18)),
      // The tray: programs put their own icons here with into("os-tray", ...).
      div(s.tray, region({ id: "os-tray", type: "stack" }), Clock()),
    ),
    // The modal layer, over the desktop and the taskbar. The context menu
    // list runs inside its own wrapper, so its scope stays out of the windows.
    div(scope("os-context-menu"), ContextMenu()),
    region({ id: "os-modal", type: "stack" }),
  );
}
