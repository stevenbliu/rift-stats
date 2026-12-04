// A local preview with LIVE_DATA copies champion stats from the live site; nothing else, and never with a Riot key.
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleApi } from "../src/api";

const LIVE = "https://rift-stats.example.workers.dev";
const asked: string[] = [];
const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; asked.length = 0; });
const stub = (body: unknown, status = 200) => {
  globalThis.fetch = vi.fn(async (u: any) => { asked.push(String(u)); return Response.json(body, { status }); }) as any;
};
const env = (o: object = {}) => ({ LIVE_DATA: LIVE, DB: null, PLATFORM: "na1", ...o }) as any;
const get = (path: string, e = env()) => handleApi(new Request(`http://localhost:8802${path}`), e);

describe("live data in a local preview", () => {
  it("copies champion stats with the same query", async () => {
    stub({ roles: [{ role: "JUNGLE", games: 9 }] });
    const res = await get("/api/champion?id=64&tier=master_plus&patch=&server=all&players=all");
    expect(await res.json()).toEqual({ roles: [{ role: "JUNGLE", games: 9 }] });
    expect(asked).toEqual([`${LIVE}/api/champion?id=64&tier=master_plus&patch=&server=all&players=all`]);
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
  });

  it("still says sample mode, and where the stats come from", async () => {
    stub({ sampleMode: false, patches: ["16.23"] });
    expect(await (await get("/api/status")).json()).toEqual({ sampleMode: true, patches: ["16.23"], liveData: LIVE });
  });

  it("leaves players local, and does nothing with a Riot key or a plain http address", async () => {
    stub({});
    await get("/api/player?platform=na1&name=a&tag=b");
    await get("/api/champions", env({ RIOT_API_KEY: "set" })).catch(() => null);
    expect(asked).toEqual([]);
    expect((await get("/api/champions", env({ LIVE_DATA: "http://example.com" }))).status).toBe(500);
  });

  it("says when the live site fails", async () => {
    stub({ error: "x" }, 503);
    const res = await get("/api/champions");
    expect([res.status, (await res.json()).error]).toEqual([502, "The live site answered 503"]);
  });
});
