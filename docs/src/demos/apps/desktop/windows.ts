// windows.ts: the window manager. A window is a plain object in one array,
// and every operation is a few assignments on it. Focus raises a window by
// handing it the next z-index, not by moving it to the end of the array: the
// list() that draws the windows never moves an element, so a textarea keeps
// its text, its caret and its focus. Nothing here knows about the UI.
import type { Program } from "./programs.ts";

export interface Win<S = unknown> {
  id: number;
  program: Program<S>;
  title: string;
  x: number; y: number; w: number; h: number; // px, inside the desktop
  z: number; // the highest is on top
  minimized: boolean;
  maximized: boolean;
  confirming: boolean; // asking whether to throw away unsaved work
  closing: boolean; // on its way out: the desktop lets it fade, then calls remove()
  restore: [w: number, h: number] | null; // its own size, kept while it is snapped to half the desktop
  state: S; // the program's state lives on its window, so it outlives the view
}

const MIN = { w: 300, h: 220 };

export const windows: Win[] = [];
const desk = { w: 960, h: 520 }; // the desktop's size: a guess on the server, measured in the browser
let topZ = 0; // the highest z-index handed out so far
let nextId = 1;

const clamp = (v: number, max: number) => Math.round(Math.max(0, Math.min(v, max))); // whole pixels keep text sharp

/** A phone-sized desktop: every window fills it, like an app on a phone (see the 600px container queries in styles.ts). */
export const compact = () => desk.w <= 600;

/** The topmost window that is not minimized. */
export const active = () => windows.reduce<Win | null>((a, w) => (!w.minimized && !w.closing && (!a || w.z > a.z) ? w : a), null);

export function open<S>(program: Program<S>): Win<S> {
  const step = (windows.length % 6) * 28; // cascade: each new window a little lower and to the right
  const [w, h] = program.size;
  const win: Win<S> = {
    id: nextId++, program, title: program.name, x: 0, y: 0, w: Math.max(1, Math.min(w, desk.w - 16)), h: Math.max(1, Math.min(h, desk.h - 16)),
    z: ++topZ, minimized: false, maximized: false, confirming: false, closing: false, restore: null, state: program.init(),
  };
  move(win, 104 + step, 16 + step); // right of the desktop icons
  windows.push(win);
  return win;
}

/** Starts closing it. It stays in the array while it fades out; remove() takes it away. */
export function close(win: Win) {
  win.confirming = false;
  win.closing = true;
}

export function remove(win: Win) {
  const index = windows.indexOf(win);
  if (index !== -1) windows.splice(index, 1);
}

/** Closes it, unless its program has unsaved work: then it asks first. */
export function requestClose(win: Win) {
  if (win.program.unsaved?.(win)) win.confirming = true;
  else close(win);
}

/** Raises it, restoring it if it was minimized. The array order never changes. */
export function focus(win: Win) {
  win.minimized = false;
  if (win.z !== topZ) win.z = ++topZ;
}

/**
 * The update scope id of a window's element. The desktop tags each window
 * with scope(winScopeId(win)), so update(winScopeId(win)) re-evaluates that
 * window and nothing else — other windows, the taskbar and the desktop stay
 * untouched. Programs use it for their own keystrokes, ticks and drags, and
 * the window manager adds "os-taskbar" when the task buttons need it too.
 */
export const winScopeId = (win: Win) => `os-win-${win.id}`;

/** The scope ids of every window running `program`, for data its windows share. */
export const scopesOf = (program: Program) => windows.filter((w) => w.program === program).map(winScopeId);

export function minimize(win: Win) {
  win.minimized = true;
}

export function toggleMaximize(win: Win) {
  win.maximized = !win.maximized;
}

export function move(win: Win, x: number, y: number) {
  win.x = clamp(x, desk.w - win.w);
  win.y = clamp(y, desk.h - win.h);
}

export type Zone = "" | "max" | "left" | "right";

/** Drop a window on an edge: the top maximizes it, a side gives it that half of the desktop. */
export function snap(win: Win, zone: Zone) {
  if (!zone) return;
  if (zone === "max") { win.maximized = true; return; }
  win.restore ??= [win.w, win.h];
  win.maximized = false;
  win.w = Math.round(desk.w / 2);
  win.h = desk.h;
  win.x = zone === "left" ? 0 : desk.w - win.w;
  win.y = 0;
}

/** Pulled off its edge: its own size again. The caller places it. */
export function unsnap(win: Win) {
  win.maximized = false;
  if (win.restore) [win.w, win.h] = win.restore;
  win.restore = null;
}

export type Frame = Pick<Win, "x" | "y" | "w" | "h">;

/**
 * Resizes from any side. `dir` names the edges that follow the pointer ("n",
 * "se", ...), `from` is the frame when the drag began and dx/dy how far the
 * pointer has gone since. The opposite edges stay where they were.
 */
export function resize(win: Win, dir: string, from: Frame, dx: number, dy: number) {
  win.restore = null; // sized by hand: this is its own size now
  const right = from.x + from.w;
  const bottom = from.y + from.h;
  if (dir.includes("e")) win.w = Math.round(Math.min(desk.w - from.x, Math.max(MIN.w, from.w + dx)));
  if (dir.includes("s")) win.h = Math.round(Math.min(desk.h - from.y, Math.max(MIN.h, from.h + dy)));
  if (dir.includes("w")) { win.x = Math.round(Math.max(0, Math.min(from.x + dx, right - MIN.w))); win.w = right - win.x; }
  if (dir.includes("n")) { win.y = Math.round(Math.max(0, Math.min(from.y + dy, bottom - MIN.h))); win.h = bottom - win.y; }
}

/** The desktop changed size: every window shrinks and moves back inside it. */
export function setDesk(w: number, h: number) {
  desk.w = w;
  desk.h = h;
  for (const win of windows) {
    win.w = Math.min(win.w, w);
    win.h = Math.min(win.h, h);
    move(win, win.x, win.y);
  }
}
