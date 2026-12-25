import { expect, test } from "bun:test";
import { onRequest } from "../functions/[[path]].ts";

test("does not share an in-flight manifest fetch across requests", async () => {
    let started!: () => void;
    let release!: (response: Response) => void;
    const ready = new Promise<void>((resolve) => { started = resolve; });
    const blocked = new Promise<Response>((resolve) => { release = resolve; });
    const manifest = () => Response.json({ "src/main.ts": { file: "assets/main.js" } });
    let calls = 0;
    const env = { ASSETS: { fetch: (_input: Request | string) => { calls++; if (calls === 1) { started(); return blocked; } return Promise.resolve(manifest()); } } };
    const request = () => new Request("https://nuclo.dev/en/");
    const first = onRequest({ request: request(), env });
    await ready;
    const second = onRequest({ request: request(), env });
    const result = await Promise.race([second, new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000))]);
    release(manifest());
    await first;
    expect(result).not.toBeNull();
    expect(result?.status).toBe(200);
    expect(calls).toBe(2);
    });
