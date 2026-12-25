import { expect, test } from "bun:test";

type Handler = typeof import("../functions/[[path]].ts").onRequest;

// Each query is a new module instance: a cold isolate, with nothing cached.
const coldHandler = async (id: string): Promise<Handler> => (await import(`../functions/[[path]].ts?${id}`)).onRequest;
const manifest = () => Response.json({ "src/main.ts": { file: "assets/main.js" } });
const request = (path: string) => new Request(`https://nuclo.dev${path}`);

test("a request that never finishes does not block the ones after it, in any language", async () => {
  const onRequest = await coldHandler("stuck");
  let started!: () => void;
  const ready = new Promise<void>((resolve) => { started = resolve; });
  let calls = 0;
  const env = {
    ASSETS: {
      fetch: () => {
        if (++calls > 1) return Promise.resolve(manifest());
        started();
        // What a cancelled request leaves behind on Workers: a promise that never settles.
        return new Promise<Response>(() => {});
      },
    },
  };

  void onRequest({ request: request("/en"), env });
  await ready;
  const pages = await Promise.all(["/en", "/pt-br", "/ja/docs"].map((path) => onRequest({ request: request(path), env })));
  expect(pages.map((page) => page.status)).toEqual([200, 200, 200]);

  // The finished manifest is cached: later requests do not fetch it again.
  const fetched = calls;
  expect((await onRequest({ request: request("/es"), env })).status).toBe(200);
  expect(calls).toBe(fetched);
}, 3000);

test("a failed manifest fetch is retried by the next request", async () => {
  const onRequest = await coldHandler("failed");
  let calls = 0;
  const env = { ASSETS: { fetch: () => (++calls === 1 ? Promise.reject(new Error("offline")) : Promise.resolve(manifest())) } };

  await expect(onRequest({ request: request("/en"), env })).rejects.toThrow("offline");
  expect((await onRequest({ request: request("/en"), env })).status).toBe(200);
}, 3000);
