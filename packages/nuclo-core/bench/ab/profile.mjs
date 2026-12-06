// Self-time profile of one op, repeated, in headless Chrome.
//   node bench/ab/profile.mjs <bundle.js> [--app jfb|stress] --op create1k [--reps 40] [--top 30]
// Build the bundle unminified for readable names:
//   ESBUILD_FLAGS=--no-minify (see build.mjs) — or bundle with esbuild by hand.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire("/Users/duo/Repos/dan2dev/mono/nuclo-specs/js-framework-benchmark/webdriver-ts/package.json");
const { chromium } = require("playwright");

const [file, ...rest] = process.argv.slice(2);
const args = Object.fromEntries(rest.reduce((acc, cur, i, all) => {
  if (cur.startsWith("--")) acc.push([cur.slice(2), all[i + 1]]);
  return acc;
}, []));
const REPS = Number(args.reps ?? 40);
const TOP = Number(args.top ?? 30);
// --lines <fn>: also print per-line self ticks of the functions with that name.
const LINES = args.lines;
const PRE = {
  create1k: ["#clear"], replace1k: ["#run"], update10th: ["#run"], select1k: ["#run"], swap1k: ["#run"],
  remove1k: ["#run"], create10k: ["#clear"], append1k: ["#run"], clear1k: ["#run"],
  "b-create": ["#b-clear"], "b-update": ["#b-run"], "b-select": ["#b-run"], "b-clear": ["#b-run"],
  force: [], when: [], scoped: [], "noop-update": ["#b-run"],
};
const OP = {
  create1k: "#run", replace1k: "#run", update10th: "#update", select1k: "tbody>tr:nth-of-type(2)>td:nth-of-type(2)>a",
  swap1k: "#swaprows", remove1k: "tbody>tr:nth-of-type(4)>td:nth-of-type(3)>a", create10k: "#runlots", append1k: "#add", clear1k: "#clear",
  "b-create": "#b-run", "b-update": "#b-update", "b-select": "#b-select", "b-clear": "#b-clear",
  force: "#f-force", when: "#w-toggle", scoped: "#s-update", "noop-update": "#p-update",
};
const op = args.op;

const browser = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--js-flags=--expose-gc", "--enable-benchmarking"],
});
const context = await browser.newContext();
const page = await context.newPage();
await page.route("http://localhost:9772/**", (route) => {
  const url = new URL(route.request().url());
  if (url.pathname.endsWith("/app.js")) return route.fulfill({ status: 200, contentType: "text/javascript", body: readFileSync(file, "utf8") });
  return route.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><body><div id="main"></div><script src="/app.js"></script>` });
});
await page.goto("http://localhost:9772/index.html");
await page.waitForSelector("#main *");
const cdp = await context.newCDPSession(page);
await page.evaluate(() => {
  window.__click = (sel) => document.querySelector(sel).click();
});
const cycle = async () => {
  for (const sel of PRE[op]) await page.evaluate((s) => window.__click(s), sel);
  await page.evaluate((s) => window.__click(s), OP[op]);
};
for (let i = 0; i < 5; i++) await cycle();
await cdp.send("Profiler.enable");
await cdp.send("Profiler.setSamplingInterval", { interval: 50 });
// Only the op itself is sampled: start/stop around each click.
const self = new Map();
const lines = new Map();
let total = 0;
for (let i = 0; i < REPS; i++) {
  for (const sel of PRE[op]) await page.evaluate((s) => window.__click(s), sel);
  await page.evaluate(() => gc());
  await cdp.send("Profiler.start");
  await page.evaluate((s) => window.__click(s), OP[op]);
  const { profile } = await cdp.send("Profiler.stop");
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const counts = new Map();
  for (const s of profile.samples) counts.set(s, (counts.get(s) ?? 0) + 1);
  for (const [id, c] of counts) {
    const n = byId.get(id);
    const name = n.callFrame.functionName || "(anon)";
    if (name === "(idle)" || name === "(program)") continue;
    const key = `${name} ${n.callFrame.url ? ":" + (n.callFrame.lineNumber + 1) : ""}`;
    self.set(key, (self.get(key) ?? 0) + c);
    total += c;
  }
  if (LINES) for (const n of profile.nodes) {
    if (n.callFrame.functionName !== LINES || !n.positionTicks) continue;
    for (const t of n.positionTicks) lines.set(t.line, (lines.get(t.line) ?? 0) + t.ticks);
  }
}
const rows = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, TOP);
console.log(`self-time profile of ${op} x${REPS} (${total} samples @50us)`);
for (const [k, c] of rows) console.log(`${(100 * c / total).toFixed(1).padStart(5)}%  ${k}`);
if (LINES) {
  const src = readFileSync(file, "utf8").split("\n");
  console.log(`\nper-line self ticks in ${LINES}:`);
  for (const [line, c] of [...lines.entries()].sort((a, b) => b[1] - a[1]).slice(0, TOP))
    console.log(`${(100 * c / total).toFixed(1).padStart(5)}%  :${line}  ${(src[line - 1] ?? "").trim().slice(0, 110)}`);
}
await browser.close();
