// Leak check by heap snapshot: warm up W cycles, snapshot, run M more cycles,
// snapshot again, and diff by node type/name. Growth that is only `code`
// (JIT) is not a leak; anything else that grows with M is retained per cycle.
//   node bench/ab/leakdiff.mjs <app.js> <jfb|stress> [W=10] [M=30] [TOP=20]
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire("/Users/duo/Repos/dan2dev/mono/nuclo-specs/js-framework-benchmark/webdriver-ts/package.json");
const { chromium } = require("playwright");
const [file, app = "jfb", W = "10", M = "30", TOP = "20"] = process.argv.slice(2);
const cycle = app === "jfb"
  ? ["#run", "#update", "#swaprows", "#clear", "#runlots", "#add", "#clear"]
  : ["#b-run", "#b-update", "#b-clear", "#f-force", "#w-toggle"];
const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true, args: ["--js-flags=--expose-gc", "--enable-benchmarking"] });
const context = await browser.newContext();
const page = await context.newPage();
await page.route("http://localhost:9775/**", (route) => {
  const url = new URL(route.request().url());
  if (url.pathname.endsWith("/app.js")) return route.fulfill({ status: 200, contentType: "text/javascript", body: readFileSync(file, "utf8") });
  return route.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><body><div id="main"></div><script src="/app.js"></script></body>` });
});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto("http://localhost:9775/index.html");
await page.waitForSelector("#main *");
const cdp = await context.newCDPSession(page);
const run = async (n) => {
  for (let i = 0; i < n; i++) {
    await page.evaluate((sels) => { for (const s of sels) document.querySelector(s).click(); }, cycle);
    // Let WeakRef targets and microtasks settle between cycles, as a real page would.
    await page.evaluate(() => new Promise((r) => setTimeout(r, 0)));
  }
};
async function snapshot() {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.evaluate(() => new Promise((r) => setTimeout(r, 0)));
  await cdp.send("HeapProfiler.collectGarbage");
  await page.evaluate(() => gc({ type: "major", execution: "sync", flavor: "last-resort" }));
  const chunks = [];
  const onChunk = (e) => chunks.push(e.chunk);
  cdp.on("HeapProfiler.addHeapSnapshotChunk", onChunk);
  await cdp.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false, captureNumericValue: false });
  cdp.off("HeapProfiler.addHeapSnapshotChunk", onChunk);
  const snap = JSON.parse(chunks.join(""));
  const f = snap.snapshot.meta.node_fields;
  const types = snap.snapshot.meta.node_types[0];
  const nf = f.length, ti = f.indexOf("type"), ni = f.indexOf("name"), si = f.indexOf("self_size");
  const groups = new Map();
  for (let i = 0; i < snap.nodes.length; i += nf) {
    const type = types[snap.nodes[i + ti]];
    let name = snap.strings[snap.nodes[i + ni]];
    if (type === "string" || type === "concatenated string" || type === "sliced string") name = "(string)";
    if (type === "closure") name = "closure " + name;
    if (type === "code" || type === "hidden") name = name.slice(0, 40);
    const key = `${type}: ${name.slice(0, 60)}`;
    const g = groups.get(key) ?? { count: 0, size: 0 };
    g.count++; g.size += snap.nodes[i + si];
    groups.set(key, g);
  }
  return groups;
}
await run(Number(W));
const before = await snapshot();
await run(Number(M));
const after = await snapshot();
const rows = [];
const byType = new Map();
for (const key of new Set([...before.keys(), ...after.keys()])) {
  const a = after.get(key) ?? { count: 0, size: 0 };
  const b = before.get(key) ?? { count: 0, size: 0 };
  const dc = a.count - b.count, ds = a.size - b.size;
  if (dc === 0 && ds === 0) continue;
  rows.push([key, dc, ds]);
  const type = key.slice(0, key.indexOf(":"));
  const t = byType.get(type) ?? { count: 0, size: 0 };
  t.count += dc; t.size += ds;
  byType.set(type, t);
}
rows.sort((x, y) => Math.abs(y[2]) - Math.abs(x[2]));
let total = 0;
for (const r of rows) total += r[2];
console.log(`${file.split("/").pop()} ${app}: after ${W} warm-up cycles, ${M} more cycles: Δ ${(total / 1024).toFixed(1)} KB (${(total / Number(M)).toFixed(0)} B/cycle)`);
console.log("by node type:", [...byType].sort((x, y) => Math.abs(y[1].size) - Math.abs(x[1].size)).map(([t, v]) => `${t} ${(v.size / 1024).toFixed(1)} KB/${v.count}`).join(", "));
for (const [k, c, s] of rows.slice(0, Number(TOP))) console.log(`${(s / 1024).toFixed(1).padStart(8)} KB ${String(c).padStart(7)}  ${k}`);
if (errors.length) console.log("page errors:", errors.slice(0, 5));
await browser.close();
