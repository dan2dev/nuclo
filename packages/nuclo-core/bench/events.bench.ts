/**
 * Event bookkeeping cost — run with: bun bench/events.bench.ts
 *
 * Times the JS nuclo runs around DOM listeners (attach, replace, cleanup) and
 * the heap it retains per element. Elements are minimal fakes so the numbers
 * are nuclo's own overhead, not a DOM implementation's addEventListener.
 */
import { gc } from 'bun';

const g = globalThis as Record<string, unknown>;
g.window = g;
g.document = {};

const { on, removeAllListeners } = await import('../src/element/events');
const { setEventAttribute } = await import('../src/element/event-attributes');
const { cleanupNodeTree } = await import('../src/shared/dom');

class FakeElement {
  nodeType = 1;
  firstChild: FakeElement | null = null;
  nextSibling: FakeElement | null = null;
  onclick: unknown = null;
  listener: unknown = null;
  addEventListener(_type: string, listener: unknown) { this.listener = listener; }
  removeEventListener() { this.listener = null; }
}

const N = Number(process.env.NUCLO_BENCH_EVENTS ?? 100_000);
const ROUNDS = 7;

function elements(): HTMLElement[] {
  const all = new Array<FakeElement>(N);
  for (let i = 0; i < N; i++) all[i] = new FakeElement();
  return all as unknown as HTMLElement[];
}

/** One parent holding N children, like a list container. */
function tree(children: HTMLElement[]): Node {
  const root = new FakeElement();
  const kids = children as unknown as FakeElement[];
  root.firstChild = kids[0];
  for (let i = 0; i < N - 1; i++) kids[i].nextSibling = kids[i + 1];
  return root as unknown as Node;
}

const attachOn = (els: HTMLElement[]) => {
  for (let i = 0; i < N; i++) (on('click', () => i) as (el: HTMLElement) => void)(els[i]);
};
const attachAttr = (els: HTMLElement[]) => {
  for (let i = 0; i < N; i++) setEventAttribute(els[i], 'onclick', () => i);
};

function time(name: string, setup: () => HTMLElement[], run: (els: HTMLElement[]) => void) {
  let best = Infinity;
  for (let r = 0; r < ROUNDS; r++) {
    const els = setup();
    gc(true);
    const start = performance.now();
    run(els);
    best = Math.min(best, performance.now() - start);
  }
  console.log(`${name.padEnd(34)} ${((best * 1e6) / N).toFixed(1).padStart(7)} ns/element`);
}

function retained(name: string, attach: (els: HTMLElement[]) => void) {
  const els = elements();
  gc(true);
  const before = process.memoryUsage().heapUsed;
  attach(els);
  gc(true);
  const bytes = (process.memoryUsage().heapUsed - before) / N;
  console.log(`${name.padEnd(34)} ${bytes.toFixed(0).padStart(7)} bytes/element`);
  return els; // keep alive past the measurement
}

const withOn = () => { const els = elements(); attachOn(els); return els; };
const withAttr = () => { const els = elements(); attachAttr(els); return els; };

time('on() attach', elements, attachOn);
time('onClick attribute attach', elements, attachAttr);
time('onClick attribute replace', withAttr, attachAttr);
time('removeAllListeners (on)', withOn, (els) => { for (let i = 0; i < N; i++) removeAllListeners(els[i]); });
time('removeAllListeners (attribute)', withAttr, (els) => { for (let i = 0; i < N; i++) removeAllListeners(els[i]); });
time('cleanupNodeTree (no events)', elements, (els) => cleanupNodeTree(tree(els)));
time('cleanupNodeTree (on)', withOn, (els) => cleanupNodeTree(tree(els)));
const keep = [retained('retained: on()', attachOn), retained('retained: onClick attribute', attachAttr)];
void keep;
