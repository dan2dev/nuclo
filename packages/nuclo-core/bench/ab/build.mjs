// Builds a benchmark app bundle against one nuclo-core checkout.
//   node bench/ab/build.mjs <core-dir> <out.js> [app=jfb|stress] [entry=src|dist]
// <core-dir> is a packages/nuclo-core folder (this branch, main, any worktree).
// "src" bundles its TypeScript source with esbuild (same minifier for both
// sides of an A/B); "dist" uses its built dist/nuclo.mjs (run its build first).
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const [coreArg, outArg, app = "jfb", entry = "src"] = process.argv.slice(2);
if (!coreArg || !outArg) {
  console.error("usage: node bench/ab/build.mjs <core-dir> <out.js> [jfb|stress] [src|dist]");
  process.exit(1);
}
const core = resolve(coreArg);
const nuclo = entry === "dist" ? join(core, "dist/nuclo.mjs") : join(core, "src/index.ts");
const esbuild = process.env.ESBUILD
  ?? resolve(here, "../../../../../js-framework-benchmark/frameworks/keyed/nuclo-main/node_modules/.bin/esbuild");
const fallback = "/Users/duo/Repos/dan2dev/mono/nuclo-specs/js-framework-benchmark/frameworks/keyed/nuclo-main/node_modules/.bin/esbuild";

function run(bin) {
  execFileSync(bin, [
    join(here, `app-${app}.ts`),
    // KEEP_NAMES=1: minify but keep identifiers, for V8 traces and profiles.
    "--bundle", ...(process.env.KEEP_NAMES ? ["--minify-whitespace", "--minify-syntax"] : ["--minify"]), "--format=iife", "--target=es2022",
    `--alias:nuclo=${nuclo}`,
    `--outfile=${resolve(outArg)}`,
    "--log-level=warning",
    // NO_STYLE=1: build as an app that never uses the style API (see bootstrap.ts).
    ...(process.env.NO_STYLE ? ["--define:__NUCLO_STYLE__=false"] : []),
  ], { stdio: "inherit" });
}
try { run(esbuild); } catch { run(fallback); }
