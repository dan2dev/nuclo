/**
 * Cloudflare Pages Function - SSR catch-all.
 *
 * Cloudflare only invokes this for requests that don't match a static file
 * already present in the deployed output (`build/dist`), so every real
 * asset (JS bundles, favicons, ...) is served directly by Pages and never
 * reaches this handler. Everything else (page routes, unknown paths for the
 * 404 SSR fallback) is rendered here with the same `appFetch` used by the
 * Bun server in src/server.ts - see src/app-handler.ts for the shared logic.
 *
 * Deploy with: bun run build && wrangler pages deploy build/dist
 * (run from nuclo/docs - Wrangler picks up this functions/ directory from
 * the project root, separately from the --project-dir output path).
 */
import 'nuclo/polyfill';
import 'nuclo';
import { appFetch, buildProdTransform, type ViteManifest } from '../src/app-handler.ts';
import { pageLoaders } from '../src/route-definitions.ts';
import { registerGlobalStyles } from '../src/styles.ts';

interface Env {
  ASSETS: { fetch(input: Request | string): Promise<Response> };
}

registerGlobalStyles();

// Warm up once per isolate: eagerly import all page modules so their
// module-level css() calls populate the style registry before the first
// request is served (mirrors the Bun server's startup warm-up).
// Cache only completed work; in-flight promises are request-scoped on Workers.
let warmed = false;
async function ensureWarm(): Promise<void> {
  if (warmed) return;
  for (const load of pageLoaders) {
    try { await load(); } catch { /* skip broken routes */ }
  }
  warmed = true;
}

// Cache the manifest (and derived transform) for the lifetime of the
// isolate - it's static per deployment.
let cachedTransform: ReturnType<typeof buildProdTransform> | null = null;
async function getTransform(env: Env, origin: string) {
  if (cachedTransform) return cachedTransform;
  const res = await env.ASSETS.fetch(`${origin}/.vite/manifest.json`);
  const manifest = await res.json() as ViteManifest;
  cachedTransform = buildProdTransform(manifest);
  return cachedTransform;
}

export const onRequest = async (context: { request: Request; env: Env }): Promise<Response> => {
  await ensureWarm();
  const { request, env } = context;
  const origin = new URL(request.url).origin;
  const transform = await getTransform(env, origin);
  // The routing demo app: its built page from the static assets, for every path under its prefix.
  const demoHtml = () => env.ASSETS.fetch(`${origin}/demos/router/index.html`).then((res) => (res.ok ? res.text() : null));
  return appFetch(request, transform, demoHtml);
};
