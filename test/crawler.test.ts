// Runs the real crawler against an in-memory SQLite database (same SQL as D1) and a fake Riot API.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crawl } from "../src/crawler";
import type { Env } from "../src/env";
import type { MatchDto, ParticipantDto } from "../src/stats";

// ---- minimal D1 shim over node:sqlite ----
function d1(db: DatabaseSync): D1Database {
  const stmt = (sql: string, params: unknown[] = []): any => ({
    bind: (...p: unknown[]) => stmt(sql, p),
    all: async () => ({ results: db.prepare(sql).all(...(params as any[])) }),
    first: async () => db.prepare(sql).get(...(params as any[])) ?? null,
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(params as any[])).changes) } }),
    _exec: () => {
      const s = db.prepare(sql);
      return /^\s*select/i.test(sql)
        ? { results: s.all(...(params as any[])), meta: { changes: 0 } }
        : { results: [], meta: { changes: Number(s.run(...(params as any[])).changes) } };
    },
  });
  return {
    prepare: (sql: string) => stmt(sql),
    batch: async (stmts: any[]) => {
      db.exec("BEGIN");
      try {
        const out = stmts.map((s) => s._exec());
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  } as unknown as D1Database;
}

// ---- fake Riot data ----
const ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];
function match(id: string, opts: { queueId?: number; champOffset?: number } = {}): MatchDto {
  const parts: ParticipantDto[] = Array.from({ length: 10 }, (_, i) => ({
    puuid: `x${i}`, championId: 100 + i + (opts.champOffset ?? 0), teamId: i < 5 ? 100 : 200,
    teamPosition: ROLES[i % 5], win: i < 5, kills: 1, deaths: 1, assists: 1, totalMinionsKilled: 100,
    neutralMinionsKilled: 0, goldEarned: 9000, totalDamageDealtToChampions: 10000, visionScore: 10, champLevel: 14,
    summoner1Id: 4, summoner2Id: 14, item0: 3031, item1: 0, item2: 0, item3: 0, item4: 0, item5: 0, item6: 3340,
    perks: { styles: [{ style: 8000, selections: [{ perk: 8010 }] }] },
  }));
  return {
    metadata: { matchId: id, participants: parts.map((p) => p.puuid) },
    info: { queueId: opts.queueId ?? 420, gameVersion: "16.22.1.1", gameDuration: 1700, participants: parts },
  };
}

let calls: string[] = [];
let rateLimitNext = false;
function fakeRiot(url: string): Response {
  calls.push(url);
  if (rateLimitNext) {
    rateLimitNext = false;
    return new Response("", { status: 429, headers: { "Retry-After": "30" } });
  }
  const u = new URL(url);
  const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
  if (u.pathname.includes("/challengerleagues/")) return json({ entries: [{ puuid: "c1" }, { puuid: "c2" }] });
  if (u.pathname.includes("/league/v4/entries/RANKED_SOLO_5x5/")) return json([{ puuid: `${u.pathname.split("/")[6]}-a` }]);
  if (u.pathname.endsWith("/ids")) return json(["NA1_1", "NA1_2", "NA1_3", "NA1_ARAM"]);
  const m = u.pathname.match(/\/matches\/(NA1_\w+)$/);
  if (m) return json(m[1] === "NA1_ARAM" ? match(m[1], { queueId: 450 }) : match(m[1], { champOffset: Number(m[1].slice(4)) }));
  return new Response("", { status: 404 });
}

let sqlite: DatabaseSync;
let env: Env;
beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../migrations/0001_init.sql", import.meta.url), "utf8"));
  env = {
    DB: d1(sqlite), ASSETS: {} as Fetcher, RIOT_API_KEY: "test", PLATFORM: "na1",
    MATCHES_PER_RUN: "3", MAX_RIOT_CALLS_PER_RUN: "10",
  };
  calls = [];
  rateLimitNext = false;
  vi.stubGlobal("fetch", async (url: string) => fakeRiot(url));
});
afterEach(() => vi.unstubAllGlobals());

const q = (sql: string) => sqlite.prepare(sql).all() as any[];

describe("crawler", () => {
  it("does nothing in sample mode", async () => {
    const r = await crawl({ ...env, RIOT_API_KEY: undefined });
    expect(r.skipped).toMatch(/sample/);
    expect(calls).toHaveLength(0);
  });

  it("seeds a tier, queues matches and ingests them", async () => {
    const r = await crawl(env, 1_000_000_000_000);
    expect(r).toMatchObject({ seeded: 1, queued: 4, ingested: 3 });
    expect(q("SELECT puuid, tier FROM players")).toEqual([{ puuid: "IRON-a", tier: "IRON" }]);
    expect(q("SELECT matches FROM patch_totals")).toEqual([{ matches: 3 }]);
    expect(q("SELECT SUM(games) g FROM champ_stats")[0].g).toBe(30);
    expect(q("SELECT value FROM meta WHERE key = 'latest_patch'")[0].value).toBe("16.22");

    const top = q("SELECT * FROM champ_stats WHERE champ = 101 AND role = 'TOP'")[0]; // NA1_1: TOP is champ 101
    expect(top).toMatchObject({ games: 1, wins: 1, tier: "IRON", patch: "16.22" });
    expect(JSON.parse(top.detail)).toEqual({ ks: { 8010: [1, 1] }, it: { 3031: [1, 1] }, vs: { 106: [1, 1] } });
  });

  it("skips other queues and never counts a match twice", async () => {
    await crawl(env, 1_000_000_000_000);
    const r2 = await crawl(env, 1_000_000_060_000);
    expect(r2).toMatchObject({ ignored: 1 }); // the ARAM game
    expect(q("SELECT COUNT(*) n FROM pending_matches")[0].n).toBe(0);

    // Next tier's player returns the same match ids: nothing new should be queued or counted.
    const r3 = await crawl(env, 1_000_000_120_000);
    expect(r3.queued).toBe(0);
    expect(q("SELECT matches FROM patch_totals")).toEqual([{ matches: 3 }]);
    expect(q("SELECT COUNT(*) n FROM matches")[0].n).toBe(4);
  });

  it("backs off after a 429", async () => {
    rateLimitNext = true;
    const r = await crawl(env, 1_000_000_000_000);
    expect(r.stopped).toMatch(/rate limit/);
    expect(q("SELECT value FROM meta WHERE key = 'backoff_until'")[0].value).toBe(String(1_000_000_000_000 + 30_000));
    const r2 = await crawl(env, 1_000_000_010_000);
    expect(r2.skipped).toMatch(/backoff/);
  });

  it("tries another player when the first has no recent games", async () => {
    let idCalls = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("/ids")) {
        idCalls++;
        if (idCalls === 1) return new Response("[]", { status: 200 });
      }
      return fakeRiot(url);
    });
    const r = await crawl(env, 1_000_000_000_000);
    expect(idCalls).toBe(2);
    expect(r).toMatchObject({ seeded: 2, queued: 4, ingested: 3 }); // IRON player was idle, BRONZE player had games
  });

  it("pauses for an hour when the key is rejected", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 403 }));
    const r = await crawl(env, 1_000_000_000_000);
    expect(r.stopped).toMatch(/key rejected/);
    expect(q("SELECT value FROM meta WHERE key = 'backoff_until'")[0].value).toBe(String(1_000_000_000_000 + 3_600_000));
  });

  it("respects the per-run call budget", async () => {
    const r = await crawl({ ...env, MAX_RIOT_CALLS_PER_RUN: "2" }, 1_000_000_000_000);
    expect(r.calls).toBe(2);
    expect(r.stopped).toMatch(/budget/);
  });
});
