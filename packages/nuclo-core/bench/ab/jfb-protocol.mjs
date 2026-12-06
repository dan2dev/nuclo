// A/B of two app bundles under the JS Framework Benchmark's own protocol: a
// fresh page per sample, the benchmark's warm-up clicks, then one timed click
// (synchronous click() time, 5 us timers via cross-origin isolation). The JFB
// measures code that ran only a few times; run.mjs measures it fully warmed.
//   node bench/ab/jfb-protocol.mjs --a base=a.js --b perf=b.js [--n 15] [--ops create1k,...]
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire("/Users/duo/Repos/dan2dev/mono/nuclo-specs/js-framework-benchmark/webdriver-ts/package.json");
const { chromium } = require("playwright");
const args = Object.fromEntries(process.argv.slice(2).join(" ").split("--").filter(Boolean).map((s) => {
  const [k, ...v] = s.trim().split(" ");
  return [k, v.join(" ")];
}));
const [labelA, fileA] = args.a.split("=");
const [labelB, fileB] = args.b.split("=");
const N = Number(args.n ?? 15);

// Warm-up and measured clicks of each JFB CPU benchmark (webdriver-ts/src/benchmarksPlaywright.ts).
const row = (i, cell) => `tbody>tr:nth-of-type(${i})>td:nth-of-type(${cell})>a`;
const OPS = {
  create1k: { warm: [...rep(5, ["#run", "#clear"])], measure: "#run" },
  replace1k: { warm: [...rep(5, ["#run"])], measure: "#run" },
  update10th: { warm: ["#run", ...rep(3, ["#update"])], measure: "#update" },
  select1k: { warm: ["#run", ...Array.from({ length: 5 }, (_, i) => row(i + 5, 2))], measure: row(2, 2) },
  swap1k: { warm: ["#run", ...rep(6, ["#swaprows"])], measure: "#swaprows" },
  remove1k: { warm: ["#run", ...Array.from({ length: 5 }, (_, i) => `${row(5 - i + 4, 3)}>span`)], measure: `${row(4, 3)}>span` },
  create10k: { warm: [...rep(5, ["#run", "#clear"])], measure: "#runlots" },
  append1k: { warm: [...rep(5, ["#run", "#clear"]), "#run"], measure: "#add" },
  clear1k: { warm: [...rep(5, ["#run", "#clear"]), "#run"], measure: "#clear" },
};
function* rep(n, clicks) { for (let i = 0; i < n; i++) yield* clicks; }
const ops = (args.ops ? args.ops.split(",") : Object.keys(OPS));

const exe = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--enable-benchmarking", "--window-size=1000,800"] });
const bodies = { [labelA]: readFileSync(fileA, "utf8"), [labelB]: readFileSync(fileB, "utf8") };

async function sample(label, op) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const isolated = { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" };
  await page.route("http://localhost:9775/**", (route) => {
    const js = new URL(route.request().url()).pathname.endsWith("/app.js");
    return route.fulfill({
      status: 200,
      headers: isolated,
      contentType: js ? "text/javascript" : "text/html",
      body: js ? bodies[label] : `<!doctype html><body><div id="main"></div><script src="/app.js"></script></body>`,
    });
  });
  await page.goto("http://localhost:9775/index.html");
  await page.waitForSelector("#run");
  // The JFB waits for each click's DOM change and the next frame; a task boundary is enough here.
  const ms = await page.evaluate(async ({ warm, measure }) => {
    const settle = () => new Promise((r) => setTimeout(r, 16));
    for (const s of warm) { document.querySelector(s).click(); await settle(); }
    await settle();
    const el = document.querySelector(measure);
    const t = performance.now();
    el.click();
    return performance.now() - t;
  }, OPS[op]);
  await context.close();
  return ms;
}

// Mann-Whitney U, two-sided, normal approximation with tie correction.
function mannWhitney(a, b) {
  const all = [...a.map((v) => [v, 0]), ...b.map((v) => [v, 1])].sort((x, y) => x[0] - y[0]);
  const ranks = new Array(all.length);
  let tie = 0;
  for (let i = 0; i < all.length;) {
    let j = i;
    while (j + 1 < all.length && all[j + 1][0] === all[i][0]) j++;
    for (let k = i; k <= j; k++) ranks[k] = (i + j) / 2 + 1;
    const t = j - i + 1;
    tie += t * t * t - t;
    i = j + 1;
  }
  let ra = 0;
  all.forEach(([, side], i) => { if (side === 0) ra += ranks[i]; });
  const n1 = a.length, n2 = b.length, u = ra - n1 * (n1 + 1) / 2;
  const sd = Math.sqrt(n1 * n2 / 12 * ((n1 + n2 + 1) - tie / ((n1 + n2) * (n1 + n2 - 1))));
  if (sd === 0) return 1;
  const z = Math.abs((u - n1 * n2 / 2) / sd);
  // erfc via Abramowitz-Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * z / Math.SQRT2);
  const erfc = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-z * z / 2);
  return erfc;
}
const median = (xs) => { const s = [...xs].sort((x, y) => x - y); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2; };
const mean = (xs) => xs.reduce((x, y) => x + y, 0) / xs.length;

console.log(`JFB protocol: ${N} fresh pages per side and op, ${labelA} vs ${labelB}`);
console.log(`${"op".padEnd(12)} ${(labelA + " med").padStart(10)} ${(labelB + " med").padStart(10)}   Δmed%     p      mean A   mean B`);
for (const op of ops) {
  const out = { [labelA]: [], [labelB]: [] };
  for (let i = 0; i < N; i++) {
    for (const label of i % 2 ? [labelB, labelA] : [labelA, labelB]) out[label].push(await sample(label, op));
  }
  const a = out[labelA], b = out[labelB];
  const p = mannWhitney(a, b);
  const d = (median(b) / median(a) - 1) * 100;
  console.log(`${op.padEnd(12)} ${median(a).toFixed(3).padStart(10)} ${median(b).toFixed(3).padStart(10)} ${(d >= 0 ? "+" : "") + d.toFixed(1)}%`.padEnd(46) +
    `${p < 0.001 ? "<.001" : p.toFixed(3)}${p < 0.01 ? "*" : " "}  ${mean(a).toFixed(3).padStart(7)}  ${mean(b).toFixed(3).padStart(7)}`);
  // RAW=1: every sample, sorted.
  if (process.env.RAW) for (const [l, xs] of [[labelA, a], [labelB, b]]) console.log(`  ${l}: ${[...xs].sort((x, y) => x - y).map((x) => x.toFixed(2)).join(" ")}`);
}
await browser.close();
