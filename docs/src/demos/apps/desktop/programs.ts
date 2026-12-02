// programs.ts: what runs in the windows. A program is a plain object: a name,
// an icon, a default size, init() for the state of a new window, and a view
// of that state. The state is kept on the window, so leaving the example and
// coming back builds the views again around the same note, sum, shell
// history and board. The Timer reaches outside its window: while it runs, it
// puts its countdown in the top bar's tray with into().
import "nuclo";
import { focus, open, windows, winScopeId, type Win } from "./windows.ts";
import { contextMenuKey, showContextMenu } from "./context-menu.ts";
import { icon } from "./icons.ts";
import { available, children, createEntry, emptyTrash, entries, fmtCount, fmtSize, getEntry, moveEntry, pathOf, renameEntry, resolvePath, restoreEntry, sizeOf, trashEntry, writeEntry, type Entry } from "./filesystem.ts";
import { kanban } from "./kanban.ts";
import { calendar } from "./calendar.ts";
import { finance } from "./finance.ts";
import { appearance, setAppearance, settings } from "./settings.ts";
import { s } from "./styles.ts";
export { kanban, calendar, finance, settings };

export interface Program<S = unknown> {
  name: string;
  icon: string;
  size: [w: number, h: number];
  init(): S;
  view(win: Win<S>): NodeModLike<"div">;
  unsaved?(win: Win<S>): boolean; // while true, closing the window asks first
}

interface Note { text: string; saved: string; file: string; name: string; error: string }
const unsaved = (win: Win<Note>) => win.state.text !== win.state.saved;
function saveNote(win: Win<Note>, copy = false) {
  const note = win.state;
  try {
    if (!note.file || copy) {
      const file = createEntry(available("documents") ? "documents" : "root", note.name, "file");
      note.file = file.id;
      writeEntry(file.id, note.text);
    } else writeEntry(note.file, note.text, note.saved);
    note.saved = note.text; note.error = "";
    win.title = getEntry(note.file)!.name;
  } catch (error) { note.error = (error as Error).message; }
  update(); // rare, and cross-window: the new file shows in Files, the new title in the taskbar
}
export function openFile(entry: Entry) {
  if (entry.kind !== "file" || !available(entry.id)) return;
  const existing = windows.find((w) => w.program === notes && (w.state as Note).file === entry.id);
  if (existing) { focus(existing); return; }
  const win = open(notes);
  Object.assign(win.state, { file: entry.id, name: entry.name, text: entry.content, saved: entry.content });
  win.title = entry.name;
}
export const notes: Program<Note> = {
  name: "Notes", icon: "notes", size: [380, 360],
  init: () => ({ text: "", saved: "", file: "", name: "Untitled.txt", error: "" }), unsaved,
  view: (win) => div(s.notes,
    div(s.toolbar,
      input(s.input, { "aria-label": "File name for new note or copy", title: "Name for a new note or Save copy", value: win.state.name, onInput: (e) => { win.state.name = e.currentTarget.value; } }),
      button(s.btn, s.primary, "Save", { onClick: () => saveNote(win) }),
      button(s.btn, "Save copy", { onClick: () => saveNote(win, true) }),
    ),
    textarea(s.textarea, { "aria-label": "Note", placeholder: "A little room for your thoughts…", value: () => win.state.text, onInput: (e) => { win.state.text = e.currentTarget.value; update(winScopeId(win)); }, onKeyDown: (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); saveNote(win); } } }),
    when(() => !!win.state.error, p(s.error, { role: "alert" }, () => win.state.error)),
    div(s.foot, span(() => unsaved(win) ? "Unsaved changes" : win.state.file ? "All changes saved" : "New note · save to Documents"), span(() => `${win.state.text.length} characters`)),
  ),
};

interface Explorer { folder: string; selected: string; search: string; action: string; name: string; destination: string; error: string; layout: string; sort: "name" | "modified" | "size"; desc: boolean; trail: string[]; at: number }
const HOME = { id: "root", name: "Home" };
const TRASH = { id: "trash", name: "Trash" };
const fmtWhen = (t: number) => !t ? "—" : new Date(t).toDateString() === new Date().toDateString() ? new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : new Date(t).toLocaleDateString([], { month: "short", day: "numeric" });
const fmtEntrySize = (entry: Entry) => entry.kind === "folder" ? fmtCount(children(entry.id).length) : fmtSize(sizeOf(entry));
export const files: Program<Explorer> = {
  name: "Files", icon: "files", size: [660, 420],
  init: () => ({ folder: "documents", selected: "", search: "", action: "", name: "", destination: "root", error: "", layout: "list", sort: "name", desc: false, trail: ["documents"], at: 0 }),
  view: (win) => {
    const state = win.state;
    const refresh = () => update(winScopeId(win)); // files updates stay in this window
    // The folders visited are a trail with a cursor, like a browser's history: Back and Forward move the cursor.
    const navigate = (folder: string, record = true) => {
      if (record && folder !== state.folder) { state.trail.splice(state.at + 1, Infinity, folder); state.at = state.trail.length - 1; }
      Object.assign(state, { folder, selected: "", search: "", action: "", error: "" }); refresh();
    };
    const travel = (step: number) => { const to = state.trail[state.at + step]; if (to === undefined) return; state.at += step; navigate(to, false); };
    const isTrash = () => state.folder === "trash";
    const trashed = () => entries.filter((e) => e.trashed);
    const weight = (e: Entry) => state.sort === "modified" ? e.modified : e.kind === "folder" ? children(e.id).length : sizeOf(e);
    const rows = () => (isTrash() ? trashed() : available(state.folder) ? children(state.folder) : [])
      .filter((e) => e.name.toLowerCase().includes(state.search.toLowerCase()))
      .sort((a, b) => Number(b.kind === "folder") - Number(a.kind === "folder") || (state.sort === "name" ? a.name.localeCompare(b.name) : weight(a) - weight(b)) * (state.desc ? -1 : 1) || a.name.localeCompare(b.name));
    const selected = () => rows().find((entry) => entry.id === state.selected);
    // The path as buttons: Home, then each folder down to this one.
    const crumbs = () => { if (isTrash()) return [TRASH]; const path: { id: string; name: string }[] = []; for (let e = getEntry(state.folder); e; e = getEntry(e.parent)) path.unshift(e); return [HOME, ...path]; };
    const perform = (fn: () => void) => { try { fn(); state.error = ""; state.action = ""; } catch (e) { state.error = (e as Error).message; } refresh(); };
    const start = (action: string) => { state.action = action; state.name = action === "rename" ? selected()?.name ?? "" : action === "file" ? "Untitled.txt" : "New folder"; state.error = ""; refresh(); };
    const trash = () => perform(() => { trashEntry(state.selected); state.selected = ""; });
    const sortBy = (key: Explorer["sort"]) => { state.desc = state.sort === key ? !state.desc : false; state.sort = key; refresh(); };
    // Opening a note (or another window) changes the window list: one global update.
    const activate = (entry: Entry) => { if (isTrash()) return; if (entry.kind === "folder") navigate(entry.id); else { openFile(entry); update(); } };
    const folderActions = () => isTrash() ? [
      { label: "Empty Trash", icon: "trash", danger: true, disabled: !trashed().length, run: () => start("empty") },
    ] : [
      { label: "New folder", icon: "files", disabled: !available(state.folder), run: () => start("folder") },
      { label: "New note", icon: "notes", disabled: !available(state.folder), run: () => start("file") },
      { label: state.layout === "list" ? "View as grid" : "View as list", icon: "grid", run: () => { state.layout = state.layout === "list" ? "grid" : "list"; refresh(); } },
      { label: "Open in Terminal", icon: "terminal", disabled: !available(state.folder), run: () => { open(terminal).state.cwd = state.folder; update(); } },
    ];
    const entryActions = (entry: Entry) => {
      state.selected = entry.id;
      return isTrash() ? [
        { label: "Restore", icon: "restore", run: () => perform(() => { restoreEntry(entry.id); state.selected = ""; }) },
      ] : [
        { label: "Open", icon: entry.kind === "folder" ? "files" : "notes", run: () => activate(entry) },
        { label: "Rename", icon: "notes", run: () => start("rename") },
        { label: "Move to folder", icon: "files", run: () => start("move") },
        { label: "Move to Trash", icon: "trash", danger: true, run: trash },
      ];
    };
    const column = (key: Explorer["sort"], text: string, ...mods: NodeModLike<"button">[]) =>
      button(s.fileHeadCell, ...mods, { title: `Sort by ${text.toLowerCase()}`, "aria-pressed": () => String(state.sort === key), onClick: () => sortBy(key) }, text, span(() => state.sort === key ? (state.desc ? " ↓" : " ↑") : ""));
    return div(s.explorer,
      aside(s.sidebar,
        span(s.sidebarTitle, "Workspace"),
        ...[["root", "Home", "grid"], ["documents", "Documents", "notes"], ["projects", "Projects", "files"], ["trash", "Trash", "trash"]].map(([id, label, glyph]) => button(s.sideItem, { "aria-label": label, title: label, "aria-current": () => state.folder === id ? "page" : "false", onClick: () => navigate(id) }, icon(glyph, 17), span(label), id === "trash" ? span(s.sideCount, () => String(trashed().length || "")) : null)),
        p(s.diskHint, "Simulated disk", br(), "Private to this browser"),
      ),
      div(s.fileMain,
        div(s.toolbar,
          button(s.btn, s.iconBtn, { "aria-label": "Back", title: "Back", disabled: () => state.at === 0, onClick: () => travel(-1) }, icon("back", 16)),
          button(s.btn, s.iconBtn, { "aria-label": "Forward", title: "Forward", disabled: () => state.at >= state.trail.length - 1, onClick: () => travel(1) }, icon("forward", 16)),
          button(s.btn, s.iconBtn, { "aria-label": "Parent folder", title: "Parent folder", disabled: () => state.folder === "root" || isTrash(), onClick: () => navigate(getEntry(state.folder)?.parent ?? "root") }, icon("up", 16)),
          nav(s.crumbs, { "aria-label": "Path" }, list(crumbs, (crumb) => button(s.crumb, { "aria-current": () => crumb.id === state.folder ? "page" : "false", onClick: () => navigate(crumb.id) }, () => crumb.name))),
          button(s.btn, s.iconBtn, { "aria-label": "Toggle file layout", title: () => state.layout === "list" ? "View as grid" : "View as list", onClick: () => { state.layout = state.layout === "list" ? "grid" : "list"; refresh(); } }, icon("grid", 16)),
        ),
        div(s.toolbar,
          input(s.input, { type: "search", "aria-label": "Search files", placeholder: () => isTrash() ? "Search Trash" : "Search this folder", value: () => state.search, onInput: (e) => { state.search = e.currentTarget.value; refresh(); } }),
          when(isTrash, button(s.btn, s.danger, { disabled: () => !trashed().length, onClick: () => start("empty") }, "Empty Trash"))
            .else(button(s.btn, { onClick: () => start("folder") }, "New folder"), button(s.btn, s.primary, { onClick: () => start("file") }, "New note")),
        ),
        when(() => !!state.action, form(s.inlineForm, { onSubmit: (e) => { e.preventDefault(); perform(() => {
          if (state.action === "rename") renameEntry(state.selected, state.name);
          else if (state.action === "move") moveEntry(state.selected, state.destination);
          else if (state.action === "empty") { emptyTrash(); state.selected = ""; }
          else { const entry = createEntry(state.folder, state.name, state.action === "folder" ? "folder" : "file"); state.selected = entry.id; }
        }); } },
          when(() => state.action === "move", select(s.input, { "aria-label": "Destination folder", value: () => state.destination, onChange: (e) => { state.destination = e.currentTarget.value; } }, option({ value: "root" }, "Home"), list(() => entries.filter((e) => e.kind === "folder" && available(e.id)), (e) => option({ value: e.id }, () => pathOf(e.id))))),
          when(() => state.action === "empty", span(s.inlineText, () => `Delete ${fmtCount(trashed().length)} for good? This cannot be undone.`)),
          when(() => state.action !== "move" && state.action !== "empty", input(s.input, { "aria-label": "Item name", value: () => state.name, onMount: (el) => { el.focus(); el.select(); }, onInput: (e) => { state.name = e.currentTarget.value; } })),
          button(s.btn, { type: "submit", class: () => cx(s.btn, state.action === "empty" ? s.danger : s.primary).className }, () => state.action === "rename" ? "Rename" : state.action === "move" ? "Move" : state.action === "empty" ? "Delete" : "Create"),
          button(s.btn, { type: "button", onClick: () => { state.action = ""; state.error = ""; refresh(); } }, "Cancel"),
        )),
        when(() => !!state.error, p(s.error, { role: "alert" }, () => state.error)),
        // Click a column to sort by it; click it again to turn the order around.
        div(s.fileHead, { class: () => cx(s.fileHead, state.layout === "grid" ? s.hidden : null).className }, column("name", "Name", s.fileHeadName), column("modified", "Modified", s.fileWhen), column("size", "Size", s.fileSize)),
        div(s.fileList, { tabIndex: 0, "aria-haspopup": "menu", "aria-label": "Folder contents", onContextMenu: (e) => showContextMenu(e, isTrash() ? "Trash" : pathOf(state.folder), folderActions()), class: () => cx(s.fileList, state.layout === "grid" ? s.fileGrid : null).className,
          // Arrows walk the selection, Enter opens it (on the row), F2 renames, Delete moves it to Trash.
          onKeyDown: (e) => {
            if (e.target === e.currentTarget && contextMenuKey(e, isTrash() ? "Trash" : pathOf(state.folder), folderActions())) return;
            const all = rows();
            const index = all.findIndex((entry) => entry.id === state.selected);
            const step = ({ ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 } as Record<string, number>)[e.key];
            if (step) {
              const next = Math.max(0, Math.min(all.length - 1, index + step));
              if (!all[next]) return;
              e.preventDefault(); state.selected = all[next].id; refresh();
              e.currentTarget.querySelectorAll<HTMLElement>(".os-file-row")[next]?.focus();
            } else if (index >= 0 && !isTrash() && (e.key === "Delete" || e.key === "F2")) { e.preventDefault(); if (e.key === "F2") start("rename"); else trash(); }
          } },
          list(rows, (entry) => button(s.fileRow, { "aria-haspopup": "menu", onContextMenu: (e) => showContextMenu(e, entry.name, entryActions(entry)), "aria-pressed": () => String(state.selected === entry.id),
            // A finger has no double-click: tapping the selected item again opens it.
            onClick: () => { if (state.selected === entry.id && matchMedia("(pointer: coarse)").matches) activate(entry); else { state.selected = entry.id; refresh(); } },
            onDblClick: () => activate(entry), onKeyDown: (e) => { if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) { contextMenuKey(e, entry.name, entryActions(entry)); return; } if (e.key === "Enter") { e.preventDefault(); activate(entry); } } },
            span(s.fileIcon, icon(entry.kind === "folder" ? "files" : "notes", 25)),
            span(s.fileName, () => entry.name), span(s.fileMeta, s.fileWhen, () => fmtWhen(entry.modified)), span(s.fileMeta, s.fileSize, () => fmtEntrySize(entry)),
          )),
          when(() => !rows().length, div(s.empty, icon(isTrash() ? "trash" : "files", 32), strong(() => state.search ? "No matching files" : isTrash() ? "Trash is empty" : "This folder is empty"), p(() => state.search ? "Try another name." : isTrash() ? "Items you remove can be restored here." : "Create a folder or your first note."))),
          when(() => !isTrash() && !available(state.folder), button(s.btn, "Return home", { onClick: () => navigate("root") })),
        ),
        div(s.fileActions,
          span(s.selection, () => { const entry = selected(); return entry ? `${entry.name} · ${fmtEntrySize(entry)}${entry.modified ? ` · ${fmtWhen(entry.modified)}` : ""}` : fmtCount(rows().length); }),
          when(() => !!selected() && !isTrash(),
            button(s.btn, "Open", { onClick: () => activate(selected()!) }),
            button(s.btn, "Rename", { onClick: () => start("rename") }),
            button(s.btn, "Move", { onClick: () => start("move") }),
            button(s.btn, s.iconBtn, { "aria-label": "Move to Trash", title: "Move to Trash", onClick: trash }, icon("trash", 16)),
          ),
          when(() => !!selected() && isTrash(), button(s.btn, s.primary, "Restore", { onClick: () => perform(() => { restoreEntry(state.selected); state.selected = ""; }) })),
        ),
      ),
    );
  },
};

interface Calc { shown: string; acc: number; op: string; fresh: boolean } // fresh: the next digit starts a new number
const OPS: Record<string, (a: number, b: number) => number> = { "+": (a, b) => a + b, "−": (a, b) => a - b, "×": (a, b) => a * b, "÷": (a, b) => a / b };
const KEYS = [..."789÷456×123−C0.+="];
const cleared = (): Calc => ({ shown: "0", acc: 0, op: "", fresh: true });

// The keyboard reaches the same press() as the buttons: digits and "." type,
// + - * / are the operators, Enter (or =) equals, Escape (or Delete, c) clears.
function calcKey(key: string): string | null {
  if (/^[0-9.]$/.test(key)) return key;
  if (key === "+" || key === "-" || key === "*" || key === "/") return { "+": "+", "-": "−", "*": "×", "/": "÷" }[key]!;
  if (key === "Enter" || key === "=") return "=";
  if (key === "Escape" || key === "Delete" || key === "Backspace" || key === "c" || key === "C") return "C";
  return null;
}

function press(c: Calc, key: string) {
  if (key === "C") Object.assign(c, cleared());
  else if (key === "=" || key in OPS) {
    // Left to right, like a pocket calculator: 2 + 3 × 4 = 20.
    if (c.op && !c.fresh) c.shown = String(+OPS[c.op](c.acc, +c.shown).toPrecision(12));
    c.acc = +c.shown;
    c.op = key === "=" ? "" : key;
    c.fresh = true;
  } else if (key !== "." || c.fresh || !c.shown.includes(".")) {
    c.shown = c.fresh || c.shown === "0" ? (key === "." ? "0." : key) : c.shown + key;
    c.fresh = false;
  }
}

export const calculator: Program<Calc> = {
  name: "Calculator",
  icon: "calculator",
  size: [250, 330],
  init: cleared,
  view: (win) =>
    div(s.calc,
      { tabIndex: 0, "aria-label": "Calculator. Type on your keyboard.", onKeyDown: (e) => {
        const key = calcKey(e.key);
        if (!key) return;
        e.preventDefault();
        press(win.state, key);
        update(winScopeId(win));
      }, onMount: (el) => el.focus() },
      output(s.display, () => win.state.shown),
      div(s.keys, ...KEYS.map((key) => button(cx(s.key, key === "=" ? s.primary : null), key, { onClick: () => { press(win.state, key); update(winScopeId(win)); } }))),
      p(s.calcHint, "Type with the keyboard · Enter = · Esc clears"),
    ),
};

const mmss = (t: number) => `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;

export const timer: Program<{ left: number; running: boolean }> = {
  name: "Timer",
  icon: "timer",
  size: [280, 210],
  init: () => ({ left: 60, running: false }),
  view: (win) => {
    const t = win.state;
    // The countdown is drawn twice: in the window and, while it runs, in the
    // top bar's tray — so a tick refreshes this window and the top bar scope.
    const tick = () => update(winScopeId(win), "os-topbar");
    return div(
      s.timer,
      // The window owns the interval: closing it, or leaving the example, stops it.
      on("mount", () => {
        const id = setInterval(() => {
          if (!t.running) return;
          t.running = --t.left > 0; // stops at zero
          tick();
        }, 1000);
        return () => clearInterval(id);
      }),
      output(s.countdown, () => mmss(t.left)),
      div(
        s.row,
        button(s.btn, s.primary, () => (t.running ? "Pause" : "Start"), { disabled: () => t.left === 0, onClick: () => { t.running = !t.running; tick(); } }),
        button(s.btn, "+1 min", { onClick: () => { t.left += 60; tick(); } }),
        button(s.btn, "Reset", { onClick: () => { Object.assign(t, timer.init()); tick(); } }),
      ),
      // Written here, drawn in the top bar. It goes when the timer stops or this window closes.
      when(() => t.running, into("os-tray", button(s.trayItem, { title: "Show the timer", onClick: () => { focus(win); update(winScopeId(win), "os-taskbar"); } }, icon("timer", 13), () => mmss(t.left)))),
    );
  },
};

interface Line { kind: "in" | "out" | "err"; text: string; cwd?: string }
interface Shell { lines: Line[]; cwd: string; history: string[]; cursor: number }
const print = (shell: Shell, text: string, kind: Line["kind"] = "out") => {
  shell.lines.push({ kind, text });
  if (shell.lines.length > 500) shell.lines.splice(0, shell.lines.length - 500); // a scrollback, not an archive
};
const HELP = [
  ["ls [path]", "list a folder"], ["cd <folder>", "go to a folder"], ["pwd", "where you are"], ["cat <file>", "print a file"],
  ["mkdir <name>", "new folder"], ["touch <name>", "new empty file"], ["echo <text> > <file>", "write a file"], ["mv <path> <to>", "move or rename"], ["rm <path>", "move to Trash"],
  ["open <app or file>", "open in a window"], ["apps", "list the apps"], ["windows", "list open windows"], ["theme [mode]", "auto, light or dark"],
  ["history", "past commands"], ["date", "the time"], ["clear", "empty the screen"],
];
const COMMANDS: Record<string, (args: string[], shell: Shell) => string | void> = {
  help: () => `${HELP.map(([usage, what]) => `${usage.padEnd(22)}${what}`).join("\n")}\n\nTab completes · ↑ ↓ recall · Ctrl+L clears · Ctrl+C cancels\nQuote names with spaces. rm moves items to Trash.`,
  pwd: (_, shell) => pathOf(shell.cwd),
  ls: ([path = "."], shell) => {
    const id = resolvePath(path, shell.cwd);
    if (!id) throw new Error("Folder not found.");
    if (getEntry(id)?.kind === "file") return getEntry(id)!.name;
    return children(id).map((e) => e.name + (e.kind === "folder" ? "/" : "")).join("  ") || "(empty folder)";
  },
  cd: ([path = "/"], shell) => {
    const id = resolvePath(path, shell.cwd);
    if (!id || (id !== "root" && getEntry(id)?.kind !== "folder")) throw new Error("Folder not found.");
    shell.cwd = id;
  },
  cat: ([path = ""], shell) => {
    const file = getEntry(resolvePath(path, shell.cwd) ?? "");
    if (!file || file.kind !== "file") throw new Error("File not found.");
    return file.content || "(empty file)";
  },
  mkdir: ([name = ""], shell) => { createAtPath(name, shell.cwd, "folder"); },
  touch: ([name = ""], shell) => { if (!resolvePath(name, shell.cwd)) createAtPath(name, shell.cwd, "file"); },
  rm: ([path = ""], shell) => { const id = resolvePath(path, shell.cwd); if (!path || !id || id === "root") throw new Error("Choose a file or folder to move to Trash."); trashEntry(id); return "Moved to Trash. Restore it in Files."; },
  // Into a folder when the target is one; otherwise the last part of the target is the new name.
  mv: ([from = "", to = ""], shell) => {
    const id = resolvePath(from, shell.cwd);
    if (!to || !id || id === "root") throw new Error("Use mv <path> <folder or new name>.");
    const target = resolvePath(to, shell.cwd);
    if (target && (target === "root" || getEntry(target)?.kind === "folder")) { moveEntry(id, target); return; }
    if (target) throw new Error("An item with that name already exists.");
    const slash = to.lastIndexOf("/");
    const parent = slash < 0 ? shell.cwd : resolvePath(to.slice(0, slash) || "/", shell.cwd);
    if (!parent) throw new Error("Folder not found.");
    if (parent !== getEntry(id)!.parent) moveEntry(id, parent);
    renameEntry(id, to.slice(slash + 1));
  },
  echo: (args, shell) => {
    const redirect = args.indexOf(">");
    if (redirect < 0) return args.join(" ");
    const path = args[redirect + 1];
    if (!path || args.length !== redirect + 2) throw new Error("Use echo <text> > <file>.");
    const id = resolvePath(path, shell.cwd) ?? createAtPath(path, shell.cwd, "file").id;
    writeEntry(id, args.slice(0, redirect).join(" ") + "\n");
  },
  apps: () => Object.keys(PROGRAMS).join("  "),
  date: () => new Date().toString(),
  clear: (_, shell) => { shell.lines.length = 0; },
  history: (_, shell) => shell.history.map((line, i) => `${String(i + 1).padStart(3)}  ${line}`).join("\n"),
  theme: ([mode]) => {
    if (!mode) return `theme: ${appearance.theme}`;
    if (!["auto", "light", "dark"].includes(mode)) throw new Error("Use theme auto, light or dark.");
    setAppearance("theme", mode);
  },
  open: ([name = ""], shell) => {
    if (PROGRAMS[name.toLowerCase()]) { open(PROGRAMS[name.toLowerCase()]); return; }
    const entry = getEntry(resolvePath(name, shell.cwd) ?? "");
    if (!entry) throw new Error('App or file not found. Try "apps" or "ls".');
    if (entry.kind === "file") openFile(entry);
    else Object.assign(open(files).state, { folder: entry.id, trail: [entry.id] });
  },
  windows: () => windows.map((w) => `#${w.id}  ${w.title}${w.minimized ? "  minimized" : ""}`).join("\n"),
};
function createAtPath(path: string, cwd: string, kind: Entry["kind"]) {
  const slash = path.lastIndexOf("/");
  const parent = slash < 0 ? cwd : resolvePath(path.slice(0, slash) || "/", cwd);
  if (!parent) throw new Error("Parent folder not found.");
  return createEntry(parent, path.slice(slash + 1), kind);
}
/** Runs one command line: the line is echoed with its prompt, then what it printed or the error. */
function run(shell: Shell, line: string) {
  if (!available(shell.cwd)) shell.cwd = "root";
  shell.lines.push({ kind: "in", text: line, cwd: pathOf(shell.cwd) });
  if (!line.trim()) return;
  shell.history.push(line); shell.cursor = shell.history.length;
  try {
    const tokens = line.match(/"[^"\n]*"|'[^'\n]*'|[^\s]+/g) ?? [];
    const [name, ...args] = tokens.map((token) => token.replace(/^(["'])(.*)\1$/, "$2"));
    if (!COMMANDS[name]) throw new Error(`${name}: command not found. Try help.`);
    const out = COMMANDS[name](args, shell);
    if (out) print(shell, out);
  } catch (e) { print(shell, (e as Error).message, "err"); }
}
/**
 * Tab: finishes the word being typed — a command first, then a path (or an
 * app, after "open"). With several matches it goes as far as they agree and
 * prints them.
 */
function complete(shell: Shell, value: string) {
  const start = value.lastIndexOf(" ") + 1;
  const head = value.slice(0, start);
  const word = value.slice(start);
  const base = head.trim() ? word.slice(0, word.lastIndexOf("/") + 1) : "";
  let options = Object.keys(COMMANDS).map((name) => name + " ");
  if (head.trim()) {
    const folder = resolvePath(base || ".", shell.cwd);
    // ponytail: names with spaces are skipped, since a word ends at a space here. Quote-aware completion if it matters.
    options = (folder ? children(folder) : []).filter((e) => !e.name.includes(" ")).map((e) => e.name + (e.kind === "folder" ? "/" : " "));
    if (head.trim() === "open" && !base) options.push(...Object.keys(PROGRAMS).map((name) => name + " "));
  }
  const typed = word.slice(base.length).toLowerCase();
  const hits = options.filter((option) => option.toLowerCase().startsWith(typed));
  if (!hits.length) return value;
  let common = hits[0];
  for (const hit of hits) while (!hit.toLowerCase().startsWith(common.toLowerCase())) common = common.slice(0, -1);
  if (hits.length > 1) print(shell, hits.map((hit) => hit.trim()).join("  "));
  return head + base + common;
}
export const terminal: Program<Shell> = {
  name: "Terminal", icon: "terminal", size: [560, 360],
  init: () => ({ lines: [{ kind: "out", text: 'Nuclo shell · your local workspace\nType "help" for commands. Tab completes.' }], cwd: "documents", history: [], cursor: 0 }),
  view: (win) => {
    const shell = win.state;
    const refresh = () => update(winScopeId(win));
    const set = (field: HTMLInputElement, value: string) => { field.value = value; field.setSelectionRange(value.length, value.length); };
    // What the keys do, by name: the keyboard and the touch keys under the screen both come here.
    const act = (field: HTMLInputElement, action: string) => {
      if (action === "tab") set(field, complete(shell, field.value));
      else if (action === "up" || action === "down") { shell.cursor = Math.max(0, Math.min(shell.history.length, shell.cursor + (action === "up" ? -1 : 1))); set(field, shell.history[shell.cursor] ?? ""); }
      else if (action === "clear") shell.lines.length = 0;
      else if (action === "cancel") { shell.lines.push({ kind: "in", text: `${field.value}^C`, cwd: pathOf(shell.cwd) }); shell.cursor = shell.history.length; set(field, ""); }
      else if (action === "enter") { run(shell, field.value); set(field, ""); update(); return; } // a command may touch files, windows or the theme: everything updates
      refresh();
    };
    const field = (from: HTMLElement) => from.closest(".os-term-wrap")!.querySelector<HTMLInputElement>("input")!;
    return div(s.termWrap,
      // Click anywhere — on the output, the prompt, the blank space — and the
      // input line takes the keystrokes. Only a click on the input itself keeps
      // the caret where it is.
      div(s.term, { title: "Click anywhere to type", onClick: (e) => {
        const input = field(e.currentTarget);
        if (e.target === input) return;
        input.focus();
        set(input, input.value);
      } },
        div(
          list(() => shell.lines, (line) => line.kind === "in" ? div(s.termIn, span(s.termPath, line.cwd), span(s.termSigil, " $ "), line.text) : pre(line.kind === "err" ? s.termErr : null, line.text)),
          div(s.prompt, span(s.termPath, () => pathOf(shell.cwd)), span(s.termSigil, "$"), input({ "aria-label": "Command", autocomplete: "off", autocapitalize: "off", spellcheck: false, onMount: (el) => el.focus(), onKeyDown: (e) => {
            const ctrl = e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey;
            // Tab completes only once something is typed, so an empty prompt still lets the keyboard tab away.
            const action = e.key === "Enter" ? "enter" : e.key === "Tab" && !e.shiftKey && e.currentTarget.value ? "tab" : e.key === "ArrowUp" ? "up" : e.key === "ArrowDown" ? "down" : ctrl && e.key === "l" ? "clear" : ctrl && e.key === "c" ? "cancel" : "";
            if (!action) return;
            e.preventDefault();
            act(e.currentTarget, action);
          } })),
        ),
      ),
      // A phone keyboard has no Tab or arrows: these stand in for them. They keep the focus on the input.
      div(s.termKeys, { onMouseDown: (e) => e.preventDefault() }, ...[["tab", "tab"], ["up", "↑"], ["down", "↓"], ["cancel", "^C"], ["clear", "clear"]].map(([action, text]) => button({ type: "button", "aria-label": action, onClick: (e) => { const input = field(e.currentTarget); act(input, action); input.focus(); } }, text))),
    );
  },
};
export const about: Program<null> = {
  name: "About", icon: "about", size: [360, 310], init: () => null,
  view: () => div(s.about,
    h3("Welcome to Nuclo OS"), p("A small desktop with room to work. Files, Notes and Terminal share one simulated disk; the Kanban board and the Calendar keep their own notes, and Finance keeps a ledger in IndexedDB."),
    p("Open an app from the dock, or from Activities in the top bar. Drag a title to move its window, drop it on an edge to snap it, or double-click to maximize. Settings has a light and a dark theme."),
    button(s.btn, "Explore your files", { onClick: () => { open(files); update(); } }),
    h3("Running apps"), ol(list(() => [...windows].sort((a, b) => b.z - a.z), (w) => li(button(s.runningApp, { onClick: () => { focus(w); update(); } }, icon(w.program.icon, 16), () => w.title, span(() => w.minimized ? "Minimized" : "Open"))))),
  ),
};
export const PROGRAMS: Record<string, Program> = { files, notes, terminal, calculator, timer, kanban, finance, calendar, settings, about };
