// nns-runtime (TypeScript): prototype subset for the worked examples.
// Not the final library. Each function has the behavior that the NucloScript document requires.

// ---- traps -----------------------------------------------------------------
export class NNSTrap extends Error {}
let isStopped = false
export function stopped(): boolean { return isStopped }
export function trap(message: string): never {
  isStopped = true
  throw new NNSTrap(message)
}
export function assert(condition: boolean, message: string): void { if (!condition) trap(message) }
export function print(text: string): void { console.log(text) }

// ---- int: 32-bit signed, trap on overflow ------------------------------------
const MIN = -2147483648
const MAX = 2147483647
function int(r: number): number {
  if (r > MAX || r < MIN) trap("int overflow")
  return r === 0 ? 0 : r // removes negative zero
}
export function add(a: number, b: number): number { return int(a + b) }
export function sub(a: number, b: number): number { return int(a - b) }
export function mul(a: number, b: number): number { return int(a * b) }
export function neg(a: number): number { return int(-a) }
export function div(a: number, b: number): number {
  if (b === 0) trap("division by zero")
  return int(Math.trunc(a / b))
}
export function rem(a: number, b: number): number {
  if (b === 0) trap("division by zero")
  if (a === MIN && b === -1) trap("int overflow")
  return int(a % b)
}

// ---- long: 64-bit signed (bigint), trap on overflow ------------------------
const LMIN = -(2n ** 63n)
const LMAX = 2n ** 63n - 1n
function long(r: bigint): bigint {
  if (r > LMAX || r < LMIN) trap("long overflow")
  return r
}
export function addL(a: bigint, b: bigint): bigint { return long(a + b) }
export function subL(a: bigint, b: bigint): bigint { return long(a - b) }
export function mulL(a: bigint, b: bigint): bigint { return long(a * b) }
export function divL(a: bigint, b: bigint): bigint {
  if (b === 0n) trap("division by zero")
  return long(a / b)
}
export function remL(a: bigint, b: bigint): bigint {
  if (b === 0n) trap("division by zero")
  if (a === LMIN && b === -1n) trap("long overflow")
  return a % b
}
/** `toByte(n)`: an `int` from 0 to 255. A byte is a `number` here, and a `byte[]` an array of them. */
export function toByte(n: number): number {
  if (!(n >= 0 && n <= 255)) trap("toByte: value out of range")
  return n
}
export function toInt(x: number | bigint): number {
  const n = typeof x === "bigint" ? Number(x) : Math.trunc(x)
  if (!(n >= MIN && n <= MAX)) trap("toInt: value out of range")
  return n === 0 ? 0 : n
}

// ---- string: a sequence of Unicode scalar values ---------------------------
const SURROGATE = /[\uD800-\uDFFF]/
/** A UTF-16 unit of `s` at `i` that is half of a surrogate pair: one scalar value of two units. */
function paired(s: string, i: number, c: number): boolean {
  if (c >= 0xd800 && c <= 0xdbff) { const d = s.charCodeAt(i + 1); return d >= 0xdc00 && d <= 0xdfff }
  if (c >= 0xdc00 && c <= 0xdfff) { const d = s.charCodeAt(i - 1); return d >= 0xd800 && d <= 0xdbff }
  return false
}
/** The number of surrogate pairs in `s[0, end)`: each one is one scalar value of two units. */
function pairs(s: string, end: number): number {
  const first = s.search(SURROGATE) // native: the units before it are one scalar value each
  if (first < 0 || first >= end) return 0
  let n = 0
  for (let i = first + 1; i < end; i++) {
    const c = s.charCodeAt(i)
    if (c >= 0xdc00 && c <= 0xdfff) { const d = s.charCodeAt(i - 1); if (d >= 0xd800 && d <= 0xdbff) n++ }
  }
  return n
}
export function length(s: string): number {
  return s.length - pairs(s, s.length)
}
/** `s.split(separator)`. The empty separator gives the scalar values. */
export function split(s: string, separator: string): string[] {
  return separator === "" ? Array.from(s) : s.split(separator)
}
/** `s.slice(start, end)` of NucloScript: positions count scalar values; a position out of range is moved into the range. */
export function strSlice(s: string, start: number, end?: number): string {
  const from = Math.max(0, start)
  const to = Math.max(0, end ?? Infinity)
  const first = s.search(SURROGATE) // the units before it are one scalar value each
  if (first < 0 || to <= first) return s.slice(from, to)
  if (to <= from) return ""
  // The unit offsets of the scalar positions `from` and `to`, in one pass from the first surrogate.
  let a = s.length
  let k = Math.min(from, first)
  let i = k
  for (; i < s.length && k < to; k++) {
    if (k === from) a = i
    i += paired(s, i, s.charCodeAt(i)) && s.charCodeAt(i) <= 0xdbff ? 2 : 1
  }
  if (k === from) a = i
  return s.slice(a, i)
}
/** `s.indexOf(part)` of NucloScript: the scalar position of the first `part`, or -1; 0 for the empty part. */
export function strIndexOf(s: string, part: string): number {
  const i = s.indexOf(part)
  return i <= 0 ? i : i - pairs(s, i)
}
/** Order by scalar values. UTF-16 units have the same order, except a pair against a unit from 0xE000: a pair is above. */
function compareStrings(a: string, b: string): number {
  const n = Math.min(a.length, b.length)
  let i = 0
  while (i < n && a.charCodeAt(i) === b.charCodeAt(i)) i++
  if (i === n) return a.length === b.length ? 0 : a.length < b.length ? -1 : 1
  let x = a.charCodeAt(i)
  let y = b.charCodeAt(i)
  if (x >= 0xd800 && y >= 0xd800) {
    if (paired(a, i, x)) x += 0x10000
    if (paired(b, i, y)) y += 0x10000
  }
  return x < y ? -1 : 1
}
/** Order of two int, long, float, or string values: -1, 0, or 1. */
export function compare<T>(a: T, b: T): number {
  if (typeof a === "string") return compareStrings(a, b as string)
  return a < b ? -1 : a > b ? 1 : 0
}

// ---- the copy check -------------------------------------------------------------
const SHARED = Symbol("nns.shared")
const BORROWS = Symbol("nns.borrows")
type Marks = { [SHARED]?: boolean; [BORROWS]?: number }

/**
 * True for a value that can hold marks: a record, a list, a Map, or a Set.
 * A union value (`{ tag, v0, ... }`) has the same shape as a record, and a record can have a field `tag`,
 * so the two cannot be told apart by their keys. Thus a union value also holds marks. It never changes in place,
 * so its marks have no effect. (The marks are symbol keys: `eq`, `key`, and `Object.keys` do not see them.)
 */
function hasMarks(x: unknown): x is Marks {
  if (typeof x !== "object" || !x) return false
  return Array.isArray(x) || x instanceof Map || x instanceof Set || Object.getPrototypeOf(x) === Object.prototype
}
/** A second holder that stays gets the value. */
export function share<T>(x: T): T {
  if (hasMarks(x)) x[SHARED] = true
  return x
}
/** A local copy, a loop, or a call reads the value for a limited time. */
export function borrow<T>(x: T): T {
  if (hasMarks(x)) x[BORROWS] = (x[BORROWS] ?? 0) + 1
  return x
}
export function release(x: unknown): void {
  if (hasMarks(x)) x[BORROWS] = (x[BORROWS] ?? 1) - 1
}
/** A shallow copy with clear marks. Each child now has two holders. */
export function clone<T>(x: T): T {
  let c: any
  if (Array.isArray(x)) {
    c = x.slice()
    for (const v of c) share(v)
  } else if (x instanceof Map || x instanceof Set) {
    c = x.copy()
  } else {
    c = { ...x }
    c[SHARED] = false
    c[BORROWS] = 0
    for (const k of Object.keys(c)) share(c[k])
  }
  return c
}
/** Gives `x` when it has one holder. If not, gives a private copy. */
export function own<T>(x: T): T {
  const m = x as Marks
  return m[SHARED] || m[BORROWS] ? clone(x) : x
}

// ---- lists -------------------------------------------------------------------
export function at<T>(xs: T[], i: number): T {
  if (i < 0 || i >= xs.length) trap("index out of range")
  return xs[i] as T
}
export function get<T>(xs: T[], i: number): T | undefined {
  return xs[i] // undefined when `i` is out of range
}
export function setAt<T>(xs: T[], i: number, v: T): void {
  if (i < 0 || i >= xs.length) trap("index out of range")
  xs[i] = v
}
/** The element at `i`, after the copy check. `xs` must have one holder. */
export function ownAt<T>(xs: T[], i: number): T {
  const e = own(at(xs, i))
  xs[i] = e
  return e
}
/** `xs.insert(i, v)`. `xs` must have one holder. */
export function insert<T>(xs: T[], i: number, v: T): void {
  if (i < 0 || i > xs.length) trap("index out of range")
  xs.splice(i, 0, v)
}
/** `xs.removeAt(i)`: gives the element. `xs` must have one holder. */
export function removeAt<T>(xs: T[], i: number): T {
  if (i < 0 || i >= xs.length) trap("index out of range")
  return xs.splice(i, 1)[0] as T
}
export function sort<T>(xs: T[], less: (a: T, b: T) => boolean): void {
  xs.sort((a, b) => (less(a, b) ? -1 : less(b, a) ? 1 : 0)) // Array.prototype.sort is stable
}

// ---- `&` parameters ------------------------------------------------------------
/** Holds a value for the time of one call. After the call, the code writes `v` back to its path. */
export class Cell<T> {
  v: T
  constructor(v: T) { this.v = v }
}

// ---- equality and hash by value ----------------------------------------------
export function eq(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false
  if (Array.isArray(a)) {
    const y = b as unknown[]
    return a.length === y.length && a.every((v, i) => eq(v, y[i]))
  }
  if (a instanceof Map || a instanceof Set) return a.equals(b as never)
  const x = a as Record<string, unknown>
  const y = b as Record<string, unknown>
  // A field that is left out and a field that is `undefined` are the same value (an optional field with no value).
  return Object.keys(x).every((k) => eq(x[k], y[k])) && Object.keys(y).every((k) => k in x || y[k] === undefined)
}
/** A text that is equal for two values exactly when `eq` is true. A real runtime uses a hash number. */
function key(v: unknown): string {
  // A string in quotes, so that its text cannot look like the punctuation of a record or a list.
  if (typeof v === "string") return JSON.stringify(v)
  if (typeof v !== "object" || !v) return typeof v + String(v)
  if (Array.isArray(v)) return "[" + v.map(key).join(",") + "]"
  const o = v as Record<string, unknown>
  // The fields in one order: `{ x: 1, y: 2 }` and `{ y: 2, x: 1 }` are one value.
  return "{" + Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => k + ":" + key(o[k])).join(",") + "}"
}
/**
 * The id of a key in a native Map: the key itself when it is a primitive (the native Map compares primitives by value:
 * a bigint too, NaN with NaN, -0 with 0, as `eq` does), else a text of its value. A text id starts with \u0001; a string
 * that starts with it gets one more mark, so a string and a record never have the same id.
 */
function id(v: unknown): unknown {
  if (typeof v === "string") return v.charCodeAt(0) === 1 ? "\u0001s" + v : v
  return typeof v === "object" && v ? "\u0001" + key(v) : v
}

// ---- Map and Set: insertion order, keys compared by value ---------------------
const NativeMap = globalThis.Map
const NativeSet = globalThis.Set
export class Map<K, V> {
  /** The values by key id, in insertion order. */
  private items = new NativeMap<unknown, V>()
  /** The key of each id that is not the key itself (a record, a list, a marked string). None when there is no such key. */
  private originals?: globalThis.Map<unknown, K>
  get size(): number { return this.items.size }
  [SHARED]?: boolean;
  [BORROWS]?: number
  static of<K, V>(entries: [K, V][]): Map<K, V> {
    const m = new Map<K, V>()
    for (const [k, v] of entries) m.set(k, v)
    return m
  }
  get(k: K): V | undefined { return this.items.get(id(k)) }
  set(k: K, v: V): void {
    const i = id(k)
    if (i !== k && !this.items.has(i)) (this.originals ??= new NativeMap()).set(i, k)
    this.items.set(i, v)
  }
  delete(k: K): boolean {
    const i = id(k)
    this.originals?.delete(i)
    return this.items.delete(i)
  }
  has(k: K): boolean { return this.items.has(id(k)) }
  keys(): K[] {
    const o = this.originals
    const out: K[] = []
    for (const i of this.items.keys()) out.push(o?.has(i) ? o.get(i)! : (i as K))
    return out
  }
  copy(): Map<K, V> {
    const m = new Map<K, V>()
    for (const [i, v] of this.items) m.items.set(i, share(v))
    if (this.originals) m.originals = new NativeMap(this.originals)
    return m
  }
  equals(o: Map<K, V>): boolean {
    if (this.items.size !== o.items.size) return false
    for (const [i, v] of this.items) {
      if (!o.items.has(i) || !eq(v, o.items.get(i))) return false
    }
    return true
  }
  /** The form of `pack`: the native maps, which the structured clone keeps. */
  packed(): unknown {
    return [mapValues(this.items, pack), this.originals && mapValues(this.originals, pack)]
  }
  static unpacked<K, V>([items, originals]: [globalThis.Map<unknown, V>, globalThis.Map<unknown, K> | undefined]): Map<K, V> {
    const m = new Map<K, V>()
    for (const [i, v] of items) items.set(i, unpack(v))
    if (originals) for (const [i, k] of originals) originals.set(i, unpack(k))
    m.items = items
    m.originals = originals
    return m
  }
}
/** The value of `m[k]`, after the copy check. `m` must have one holder. Traps when `k` is missing. */
export function ownKey<K, V>(m: Map<K, V>, k: K): V {
  const v = m.get(k)
  if (v === undefined) trap("key not found")
  const e = own(v)
  if (e !== v) m.set(k, e)
  return e
}
export class Set<T> {
  /** The ids of the values, in insertion order. */
  private items = new NativeSet<unknown>()
  /** The value of each id that is not the value itself. */
  private originals?: globalThis.Map<unknown, T>
  get size(): number { return this.items.size }
  [SHARED]?: boolean;
  [BORROWS]?: number
  static of<T>(xs: T[]): Set<T> {
    const s = new Set<T>()
    for (const x of xs) s.add(x)
    return s
  }
  add(v: T): void {
    const i = id(v)
    if (this.items.has(i)) return
    if (i !== v) (this.originals ??= new NativeMap()).set(i, v)
    this.items.add(i)
  }
  has(v: T): boolean { return this.items.has(id(v)) }
  delete(v: T): boolean {
    const i = id(v)
    this.originals?.delete(i)
    return this.items.delete(i)
  }
  /** The values, in insertion order. */
  values(): T[] {
    const o = this.originals
    if (!o) return [...this.items] as T[]
    const out: T[] = []
    for (const i of this.items) out.push(o.has(i) ? o.get(i)! : (i as T))
    return out
  }
  copy(): Set<T> {
    const s = new Set<T>()
    s.items = new NativeSet(this.items)
    if (this.originals) s.originals = new NativeMap(this.originals)
    return s
  }
  equals(o: Set<T>): boolean {
    if (this.items.size !== o.items.size) return false
    for (const i of this.items) if (!o.items.has(i)) return false
    return true
  }
  /** The form of `pack`. The ids are primitives: only a value that is not its id can hold a `Map`. */
  packed(): unknown {
    return [this.items, this.originals && mapValues(this.originals, pack)]
  }
  static unpacked<T>([items, originals]: [globalThis.Set<unknown>, globalThis.Map<unknown, T> | undefined]): Set<T> {
    const s = new Set<T>()
    if (originals) for (const [i, v] of originals) originals.set(i, unpack(v))
    s.items = items
    s.originals = originals
    return s
  }
}

// ---- Result -----------------------------------------------------------------
export type Result<T, E> =
  | { readonly tag: "Ok"; readonly v0: T }
  | { readonly tag: "Err"; readonly v0: E }

// ---- top-level bindings: computed at first use ---------------------------------
export type LazyVar<T> = (() => T) & { set(v: T): void }
/** A top-level `let` that needs a call: `x()` reads it, `x.set(v)` changes it. A change first runs the initializer. */
export function lazyVar<T>(init: () => T): LazyVar<T> {
  let state = 0 // 0 = not started, 1 = running, 2 = done
  let value: T
  const read = (() => {
    if (state === 2) return value
    if (state === 1) trap("a top-level binding depends on itself")
    state = 1
    value = init()
    state = 2
    return value
  }) as LazyVar<T>
  read.set = (v) => { read(); value = v }
  return read
}
export function lazy<T>(init: () => T): () => T { return lazyVar(init) }

// ---- async: tasks are generators, and the runtime is the driver ----------------
/** An `async fn` is a generator. It yields a promise only when it must wait. */
export type Op<T> = Generator<Promise<unknown>, T, unknown>
export function* wait<T>(p: Promise<T>): Op<T> {
  return (yield p) as T
}
export class Task<T> {
  private state: "queued" | "running" | "done" | "cancelled" = "queued"
  private result: T | undefined
  private waiters: (() => void)[] = []
  private readonly gen: Op<T>
  constructor(gen: Op<T>) { this.gen = gen }
  /**
   * Runs the task until it must wait, or until its end. `failed`: `input` is the error of a rejected promise, which
   * the task gets at its `yield` (its open `defer` blocks run). A task that throws ends: the tasks that wait for it
   * are dropped, not woken, and the error goes on.
   */
  step(input: unknown, failed = false): void {
    if (this.state === "done" || this.state === "cancelled") return
    this.state = "running"
    let r: IteratorResult<Promise<unknown>, T>
    try {
      r = failed ? this.gen.throw(input) : this.gen.next(input)
    } catch (e) {
      this.state = "cancelled"
      this.waiters = []
      throw e
    }
    if (r.done) this.finish("done", r.value)
    else r.value.then((v) => this.step(v), (e) => this.step(e, true))
  }
  cancel(): void {
    if (this.state === "done" || this.state === "cancelled") return
    this.gen.return(undefined as never) // runs the open `defer` blocks
    this.finish("cancelled", undefined)
  }
  /** The result, or `undefined` (`null` in NucloScript) when the task was cancelled. */
  *join(): Op<T | undefined> {
    if (this.state !== "done" && this.state !== "cancelled") {
      yield new Promise<void>((done) => this.waiters.push(done))
    }
    return this.result
  }
  private finish(state: "done" | "cancelled", result: T | undefined): void {
    this.state = state
    this.result = result
    for (const w of this.waiters) w()
    this.waiters = []
  }
}
const queue: (Task<any> | undefined)[] = []
let head = 0
/** Starts the queued tasks. A task that throws does not stop the others: they start in the next microtask. */
function drain(): void {
  try {
    while (head < queue.length) {
      const t = queue[head]!
      queue[head++] = undefined
      t.step(undefined)
    }
  } finally {
    if (head < queue.length) queueMicrotask(drain)
    else queue.length = head = 0
  }
}
/** The task starts later, after the current code waits or returns. */
export function spawn<T>(task: () => Op<T>): Task<T> {
  const t = new Task(task())
  if (queue.length === 0) queueMicrotask(drain)
  queue.push(t)
  return t
}

// ---- workers: each one is a Web Worker (a worker thread on Node) that runs the module of the worker ------------
/**
 * The form of a `Map` or a `Set` of this runtime that crosses to another thread: a structured clone keeps lists,
 * records, strings, and numbers (and drops the marks of the copy check, which are symbol keys), but not these two
 * classes. They cross as `{ "#map": [items, originals] }` and `{ "#set": [items, originals] }`, their native maps (a
 * field name of NucloScript cannot start with `#`). The transpiler calls `pack` and `unpack` only for a type that holds
 * a `Map` or a `Set`.
 */
export function pack(x: unknown): unknown {
  if (typeof x !== "object" || !x) return x
  if (x instanceof Map) return { "#map": x.packed() }
  if (x instanceof Set) return { "#set": x.packed() }
  // A part with no `Map` and no `Set` is the value itself: the structured clone copies it, in native code.
  const o = x as Record<string, unknown>
  let out: Record<string, unknown> | undefined
  for (const k of Object.keys(o)) {
    const p = pack(o[k])
    if (p !== o[k]) (out ??= Array.isArray(o) ? (o.slice() as never) : { ...o })[k] = p
  }
  return out ?? x
}
/** The value of `pack`, after the structured clone. The clone belongs to the receiver: it changes in place. */
export function unpack(x: any): any {
  if (typeof x !== "object" || !x) return x
  if ("#map" in x) return Map.unpacked(x["#map"])
  if ("#set" in x) return Set.unpacked(x["#set"])
  for (const k of Object.keys(x)) x[k] = unpack(x[k])
  return x
}
/** The items of a `Map` or a `Set` with each value through `f`: the same native map when no value changes. */
function mapValues<K, V>(m: globalThis.Map<K, V>, f: (v: V) => V): globalThis.Map<K, V> {
  let out: globalThis.Map<K, V> | undefined
  for (const [k, v] of m) {
    const p = f(v)
    if (p !== v) (out ??= new NativeMap(m)).set(k, p)
  }
  return out ?? m
}
/**
 * A message between a worker and the thread that made it. To the worker: `{ a }` (its parameters), `{ i, f, a }`
 * (call `f`), `{ r, v }` or `{ r, t }` (the result or the trap of the call `r` that the worker made). From the
 * worker: `{ i, v }` or `{ i, t }` (the result or the trap of call `i`), `{ c, f, a }` (call the function `f` of the
 * main thread).
 */
type Msg = { i?: number; f?: string; a?: unknown[]; v?: unknown; t?: string; c?: number; r?: number }
type Fns = Record<string, (...args: any[]) => unknown>
interface ThreadPort { postMessage(m: unknown): void; on(event: string, f: (m: any) => void): void }
/** The class of a thread: a Web Worker, or the `Worker` of `node:worker_threads`. */
type WorkerClass = new (url: URL, options: { type: "module" }) => any
/**
 * Makes the thread of a worker with the class that it gets. The output writes it as
 * `(Worker) => new Worker(new URL("./m.ts", import.meta.url), { type: "module" })`, the form that a bundler (Vite)
 * finds and builds as a worker.
 */
type MakeWorker = (Worker: WorkerClass) => any
interface NodeThreads { Worker: WorkerClass; parentPort: ThreadPort }
/** `node:worker_threads` on Node, with no `import`: a browser has no such module. */
function nodeThreads(): NodeThreads | undefined {
  return (globalThis as any).process?.getBuiltinModule?.("node:worker_threads")
}
/** Runs `f(...args)` and gives its result to `done`: a plain function, an async one (a generator), or a native one (a promise). */
function runCall(f: (...args: any[]) => unknown, args: unknown[], done: (v: unknown, trap?: string) => void): void {
  const failed = (e: unknown) => {
    if (!(e instanceof NNSTrap)) throw e
    done(undefined, e.message)
  }
  try {
    const r = f(...args) as any
    if (r && typeof r.next === "function") {
      spawn(function* (): Op<void> {
        let v: unknown
        try { v = yield* (r as Op<unknown>) } catch (e) { return failed(e) }
        done(v)
      })
    } else if (r && typeof r.then === "function") r.then(done, failed)
    else done(r)
  } catch (e) { failed(e) }
}
/** What stays when the program drops the handle of a worker: the thread and the calls that wait for it. */
class WorkerCore {
  next = 0
  pending = new NativeMap<number, (m: Msg) => void>()
  stopped = false
  port: { postMessage(m: unknown): void; terminate(): void; ref?(): void; unref?(): void }
  private table: Fns
  constructor(make: MakeWorker, args: unknown[], table: Fns) {
    this.table = table
    const node = nodeThreads()
    if (node) {
      const w = make(node.Worker)
      w.on("message", (m: Msg) => this.receive(m))
      w.on("error", (e: unknown) => this.fail(e))
      w.unref() // an idle worker does not keep the program alive
      this.port = w
    } else {
      const w = make((globalThis as any).Worker)
      w.onmessage = (e: { data: Msg }) => this.receive(e.data)
      w.onerror = (e: { error?: unknown; message: string }) => this.fail(e.error ?? e.message)
      this.port = w
    }
    this.port.postMessage({ a: args })
  }
  /** The thread failed: it ends, and each call that waits for it traps. With no such call, the error goes on. */
  fail(e: unknown) {
    this.stopped = true
    this.port.terminate()
    const calls = [...this.pending.values()]
    this.pending.clear()
    if (!calls.length) throw e
    const message = `the worker failed: ${e instanceof Error ? e.message : String(e)}`
    for (const f of calls) f({ t: message })
  }
  receive(m: Msg) {
    if (m.c !== undefined) { // the worker calls a function of this thread
      const id = m.c
      return runCall(this.table[m.f!]!, m.a!, (v, t) => this.port.postMessage(t === undefined ? { r: id, v } : { r: id, t }))
    }
    const f = this.pending.get(m.i!)
    this.pending.delete(m.i!)
    if (!this.pending.size) this.idle()
    f?.(m)
  }
  /** No call waits: a worker that was stopped ends now. */
  idle() {
    if (this.stopped) this.port.terminate()
    else this.port.unref?.()
  }
}
/** A handle that the program dropped with no `stop()`: its thread ends when the collector frees the handle. */
const dropped = new FinalizationRegistry<WorkerCore>((core) => core.port.terminate())
/** The handle of a worker. A call runs on the thread of the worker, with a structured clone of each value. */
export class WorkerRef {
  private core: WorkerCore
  constructor(make: MakeWorker, args: unknown[], table: Fns) {
    this.core = new WorkerCore(make, args, table)
    dropped.register(this, this.core)
  }
  *call(name: string, args: unknown[]): Op<any> {
    const core = this.core
    if (core.stopped) trap("the worker is stopped")
    const id = core.next++
    const done = new Promise<Msg>((resolve) => core.pending.set(id, resolve))
    if (core.pending.size === 1) core.port.ref?.()
    core.port.postMessage({ i: id, f: name, a: args })
    const m = (yield done) as Msg
    if (m.t !== undefined) trap(m.t)
    return m.v
  }
  /** No new call. The worker ends when the calls that it has are done. */
  stop(): void {
    this.core.stopped = true
    if (!this.core.pending.size) this.core.idle()
  }
}
/** `table`: the functions of this thread that the worker calls, by name. */
export function spawnWorker(make: MakeWorker, args: unknown[], table: Fns = {}): WorkerRef { return new WorkerRef(make, args, table) }

let parent: { postMessage(m: unknown): void } | undefined
let nextMainCall = 0
const mainCalls = new NativeMap<number, (m: Msg) => void>()
/** In the module of a worker: runs the function `name` of the main thread, and gives its result. */
export function* callMain(name: string, args: unknown[]): Op<any> {
  const id = nextMainCall++
  const done = new Promise<Msg>((resolve) => mainCalls.set(id, resolve))
  parent!.postMessage({ c: id, f: name, a: args })
  const m = (yield done) as Msg
  if (m.t !== undefined) trap(m.t)
  return m.v
}
/**
 * The loop of a worker module: the first message has the parameters (`init` changes them to their types), each other
 * one is a call of a function, or the result of a call that the worker made. A call that waits lets the next one run.
 */
export function serveWorker(fns: Fns, init: (args: any[]) => unknown[] = (a) => a): void {
  const node = nodeThreads()
  const g = globalThis as any
  const port: { postMessage(m: unknown): void } = node ? node.parentPort : g
  parent = port
  const handle = (m: Msg) => {
    if (m.r !== undefined) {
      const f = mainCalls.get(m.r)
      mainCalls.delete(m.r)
      return f?.(m)
    }
    if (m.i === undefined) {
      g.nnsWorkerArgs = init(m.a!)
      return
    }
    const id = m.i
    runCall(fns[m.f!]!, m.a!, (v, t) => port.postMessage(t === undefined ? { i: id, v } : { i: id, t }))
  }
  if (node) node.parentPort.on("message", handle)
  else g.onmessage = (e: { data: Msg }) => handle(e.data)
}
