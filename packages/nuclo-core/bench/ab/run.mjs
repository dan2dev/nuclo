// Quick interleaved A/B of two app bundles in headless Chrome.
//
//   node bench/ab/run.mjs --a base=/tmp/a.js --b cand=/tmp/b.js [--app jfb|stress]
//        [--ops create1k,clear1k] [--n 25] [--mem 3] [--leak 0] [--throttle 1]
//
// Script time: each sample prepares the page, settles it (layout + two frames
// + a full GC), then times the button's click() synchronously — the JS and DOM
// work of the handler, without style/layout/paint. A and B alternate every
// sample (ABBA…) so background load hits both sides alike. Reported: median,
// mean, the median delta of B against A and a Mann-Whitney p (two-sided).
// --mem N: N fresh pages per side; JS heap + DOM (embedder) heap after a
// forced GC, at the js-framework-benchmark memory checkpoints.
// --leak K: K create/update/clear cycles, heap after each block of cycles.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";

const require = createRequire("/Users/duo/Repos/dan2dev/mono/nuclo-specs/js-framework-benchmark/webdriver-ts/package.json");
const { chromium } = require("playwright");

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, cur, i, all) => {
  if (cur.startsWith("--")) acc.push([cur.slice(2), all[i + 1]?.startsWith("--") || all[i + 1] === undefined ? "1" : all[i + 1]]);
  return acc;
}, []));
const variants = ["a", "b"].filter((k) => args[k]).map((k) => {
  const [label, file] = args[k].split("=");
  return { label, file };
});
const app = args.app ?? "jfb";
const N = Number(args.n ?? 25);
const MEM = Number(args.mem ?? 0);
const LEAK = Number(args.leak ?? 0);
const THROTTLE = Number(args.throttle ?? 1);
const REPS = Number(args.reps ?? 1);

const OPS = {
  jfb: {
    create1k: { pre: ["#clear"], op: "#run" },
    replace1k: { pre: ["#run"], op: "#run" },
    update10th: { pre: ["#run"], op: "#update" },
    select1k: { pre: ["#run"], op: "tbody>tr:nth-of-type(2)>td:nth-of-type(2)>a" },
    swap1k: { pre: ["#run"], op: "#swaprows" },
    remove1k: { pre: ["#run"], op: "tbody>tr:nth-of-type(4)>td:nth-of-type(3)>a" },
    create10k: { pre: ["#clear"], op: "#runlots" },
    append1k: { pre: ["#run"], op: "#add" },
    clear1k: { pre: ["#run"], op: "#clear" },
  },
  stress: {
    "b-create": { pre: ["#b-clear"], op: "#b-run" },
    "b-update": { pre: ["#b-run"], op: "#b-update" },
    "b-select": { pre: ["#b-run"], op: "#b-select" },
    "b-clear": { pre: ["#b-run"], op: "#b-clear" },
    force: { pre: [], op: "#f-force" },
    when: { pre: [], op: "#w-toggle" },
    scoped: { pre: [], op: "#s-update" },
    "noop-update": { pre: ["#b-run"], op: "#p-update" },
  },
}[app];
const opNames = args.ops ? args.ops.split(",") : Object.keys(OPS);

const html = (label) => `<!doctype html><html><head><meta charset="utf-8"><title>${label}</title></head>
<body><div id="main"></div><script src="/${label}/app.js"></script></body></html>`;

const exe = args.chrome === "shell"
  ? `${homedir()}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`
  : "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await chromium.launch({
  executablePath: exe,
  headless: true,
  args: ["--js-flags=--expose-gc", "--enable-benchmarking", "--enable-precise-memory-info", "--window-size=1000,800"],
});

async function openPage(v) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const headers = {
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "require-corp",
    "Cache-Control": "no-store",
  };
  await page.route("http://localhost:9771/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/app.js")) {
      return route.fulfill({ status: 200, headers: { ...headers, "Content-Type": "text/javascript" }, body: readFileSync(v.file, "utf8") });
    }
    return route.fulfill({ status: 200, headers: { ...headers, "Content-Type": "text/html" }, body: html(v.label) });
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`http://localhost:9771/${v.label}/index.html`);
  await page.waitForSelector("#main *");
  const cdp = await context.newCDPSession(page);
  if (THROTTLE > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: THROTTLE });
  await page.evaluate(() => {
    const settle = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    window.__click = (sel) => {
      const el = document.querySelector(sel);
      if (!el) throw new Error(`no element ${sel}`);
      el.click();
    };
    window.__prep = async (pre) => {
      for (const sel of pre) window.__click(sel);
      document.body.offsetHeight;
      await settle();
      gc();
    };
    window.__time = (sel) => {
      const el = document.querySelector(sel);
      if (!el) throw new Error(`no element ${sel}`);
      const t0 = performance.now();
      el.click();
      const t1 = performance.now();
      return t1 - t0;
    };
    // `reps` prepared+timed ops in one task: fewer round trips, more samples.
    window.__batch = (pre, op, reps) => {
      const out = [];
      for (let r = 0; r < reps; r++) {
        for (const sel of pre) window.__click(sel);
        document.body.offsetHeight;
        gc();
        out.push(window.__time(op));
      }
      return out;
    };
  });
  return { page, cdp, context, errors, v };
}

function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Two-sided Mann-Whitney U, normal approximation with tie correction. */
function mannWhitney(a, b) {
  const all = [...a.map((v) => [v, 0]), ...b.map((v) => [v, 1])].sort((x, y) => x[0] - y[0]);
  const ranks = new Array(all.length);
  let tieSum = 0;
  for (let i = 0; i < all.length;) {
    let j = i;
    while (j + 1 < all.length && all[j + 1][0] === all[i][0]) j++;
    const r = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[k] = r;
    const t = j - i + 1;
    tieSum += t * t * t - t;
    i = j + 1;
  }
  let ra = 0;
  for (let i = 0; i < all.length; i++) if (all[i][1] === 0) ra += ranks[i];
  const n1 = a.length, n2 = b.length, n = n1 + n2;
  const u = ra - (n1 * (n1 + 1)) / 2;
  const mu = (n1 * n2) / 2;
  const sigma = Math.sqrt(((n1 * n2) / 12) * (n + 1 - tieSum / (n * (n - 1))));
  const z = sigma === 0 ? 0 : (u - mu) / sigma;
  // erfc via Abramowitz-Stegun 7.1.26
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erfc = t * Math.exp(-x * x) * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  return erfc;
}

const fmt = (x) => x.toFixed(3).padStart(8);

async function cpu() {
  const pages = [];
  for (const v of variants) pages.push(await openPage(v));
  console.log(`app=${app} n=${N}x${REPS} throttle=${THROTTLE}x  ${variants.map((v) => v.label).join(" vs ")}`);
  console.log(`${"op".padEnd(12)}${variants.map((v) => `${v.label.slice(0, 7).padStart(8)} med`).join("")}${variants.length > 1 ? "   Δmed%     p      mean A   mean B" : ""}`);
  for (const name of opNames) {
    const { pre, op } = OPS[name];
    const samples = pages.map(() => []);
    // Warm up both sides the way the benchmark does (5 rounds) before sampling.
    for (let w = 0; w < 5; w++) {
      for (const p of pages) {
        await p.page.evaluate((pre) => window.__prep(pre), pre);
        await p.page.evaluate((op) => window.__time(op), op);
      }
    }
    for (let i = 0; i < N; i++) {
      const order = i % 2 === 0 ? pages.map((_, k) => k) : pages.map((_, k) => pages.length - 1 - k);
      for (const k of order) {
        const p = pages[k];
        if (REPS > 1) {
          samples[k].push(...await p.page.evaluate(([pre, op, reps]) => window.__batch(pre, op, reps), [pre, op, REPS]));
        } else {
          await p.page.evaluate((pre) => window.__prep(pre), pre);
          samples[k].push(await p.page.evaluate((op) => window.__time(op), op));
        }
      }
    }
    const meds = samples.map(median);
    let line = name.padEnd(12) + meds.map(fmt).map((s) => s + "    ").join("");
    if (pages.length === 2) {
      const d = ((meds[1] - meds[0]) / meds[0]) * 100;
      const pv = mannWhitney(samples[0], samples[1]);
      line += `${(d >= 0 ? "+" : "") + d.toFixed(1)}%`.padStart(8) + `  ${pv < 0.001 ? "<.001" : pv.toFixed(3)}${pv < 0.01 ? "*" : " "}` + fmt(mean(samples[0])) + fmt(mean(samples[1]));
    }
    console.log(line);
  }
  for (const p of pages) {
    if (p.errors.length) console.log(`errors in ${p.v.label}:`, p.errors.slice(0, 5));
    await p.context.close();
  }
}

async function heap(p) {
  await p.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await p.cdp.send("HeapProfiler.collectGarbage");
  await p.page.evaluate(() => gc({ type: "major", execution: "sync", flavor: "last-resort" }));
  const u = await p.cdp.send("Runtime.getHeapUsage");
  // What js-framework-benchmark reports as a memory result.
  const uasm = await p.page.evaluate(() => performance.measureUserAgentSpecificMemory().then((m) => m.bytes));
  return { js: u.usedSize, dom: u.embedderHeapUsedSize ?? 0, uasm };
}

async function memory() {
  const checkpoints = app === "jfb"
    ? [
        ["ready", []],
        ["run1k", ["#run"]],
        ["update5", ["#update", "#update", "#update", "#update", "#update"]],
        ["runclear5", ["#run", "#clear", "#run", "#clear", "#run", "#clear", "#run", "#clear", "#run", "#clear"]],
        ["run10k", ["#runlots"]],
      ]
    : [
        ["ready", []],
        ["b-run", ["#b-run"]],
        ["b-update5", ["#b-update", "#b-update", "#b-update", "#b-update", "#b-update"]],
        ["b-clear", ["#b-clear"]],
        ["force5", ["#f-force", "#f-force", "#f-force", "#f-force", "#f-force"]],
      ];
  const results = variants.map(() => checkpoints.map(() => []));
  for (let r = 0; r < MEM; r++) {
    for (let k = 0; k < variants.length; k++) {
      const p = await openPage(variants[k]);
      for (let c = 0; c < checkpoints.length; c++) {
        for (const sel of checkpoints[c][1]) await p.page.evaluate((s) => window.__click(s), sel);
        results[k][c].push(await heap(p));
      }
      if (p.errors.length) console.log(`errors in ${p.v.label}:`, p.errors.slice(0, 5));
      await p.context.close();
    }
  }
  console.log(`\nmemory (KB, median of ${MEM} fresh pages): JS heap + DOM heap = total | JFB = measureUserAgentSpecificMemory()`);
  console.log(`${"checkpoint".padEnd(12)}${variants.map((v) => `${v.label.slice(0, 22).padStart(36)}`).join("")}${variants.length > 1 ? "   Δtotal  ΔJFB KB" : ""}`);
  for (let c = 0; c < checkpoints.length; c++) {
    const cells = results.map((rs) => {
      const js = median(rs[c].map((x) => x.js)) / 1024;
      const dom = median(rs[c].map((x) => x.dom)) / 1024;
      const jfb = median(rs[c].map((x) => x.uasm)) / 1024;
      return { js, dom, total: js + dom, jfb };
    });
    let line = checkpoints[c][0].padEnd(12) + cells.map((x) => `${x.js.toFixed(0).padStart(8)} +${x.dom.toFixed(0).padStart(7)} =${x.total.toFixed(0).padStart(7)} |${x.jfb.toFixed(0).padStart(6)}  `).join("");
    const delta = (k) => `${(cells[1][k] - cells[0][k] >= 0 ? "+" : "") + (cells[1][k] - cells[0][k]).toFixed(1)}`;
    if (cells.length === 2) line += delta("total").padStart(9) + delta("jfb").padStart(9);
    console.log(line);
  }
}

async function leak() {
  const cycle = app === "jfb" ? ["#run", "#update", "#swaprows", "#clear", "#runlots", "#add", "#clear"] : ["#b-run", "#b-update", "#b-clear", "#f-force", "#w-toggle"];
  for (const v of variants) {
    const p = await openPage(v);
    const line = [];
    for (let block = 0; block <= 4; block++) {
      if (block > 0) for (let i = 0; i < LEAK; i++) for (const sel of cycle) await p.page.evaluate((s) => window.__click(s), sel);
      const h = await heap(p);
      line.push(((h.js + h.dom) / 1024).toFixed(0));
    }
    console.log(`leak ${v.label}: total KB after 0,${LEAK},${2 * LEAK},${3 * LEAK},${4 * LEAK} cycles: ${line.join(" ")}`);
    if (p.errors.length) console.log(`errors in ${p.v.label}:`, p.errors.slice(0, 5));
    await p.context.close();
  }
}

try {
  if (N > 0) await cpu();
  if (MEM > 0) await memory();
  if (LEAK > 0) await leak();
} finally {
  await browser.close();
}
