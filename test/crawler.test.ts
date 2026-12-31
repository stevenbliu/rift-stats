// Runs the real crawler against an in-memory SQLite database (same SQL as D1) and a fake Riot API.
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CrawlEngine, ladderText, missingGames } from "../src/crawler";
import { handleApi } from "../src/api";
import { Converter } from "../src/convert";
import type { Env } from "../src/env";
import { decodePacked, readPacked } from "../src/pack";
import type { ChampData, MatchDto, ParticipantDto } from "../src/stats";
import { d1 } from "./d1";

// ---- fake Riot data ----
const ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];
function match(id: string, opts: { queueId?: number; champOffset?: number; at?: number } = {}): MatchDto {
  const parts: ParticipantDto[] = Array.from({ length: 10 }, (_, i) => ({
    puuid: `x${i}`, championId: 100 + i + (opts.champOffset ?? 0), teamId: i < 5 ? 100 : 200,
    teamPosition: ROLES[i % 5], win: i < 5, kills: 1, deaths: 1, assists: 1, totalMinionsKilled: 100,
    neutralMinionsKilled: 0, goldEarned: 9000, totalDamageDealtToChampions: 10000, visionScore: 10, champLevel: 14,
    summoner1Id: 4, summoner2Id: 14, item0: 3031, item1: 0, item2: 0, item3: 0, item4: 0, item5: 0, item6: 3340,
    perks: { styles: [{ style: 8000, selections: [{ perk: 8010 }] }] },
  }));
  return {
    metadata: { matchId: id, participants: parts.map((p) => p.puuid) },
    info: { queueId: opts.queueId ?? 420, gameVersion: "16.22.1.1", gameCreation: opts.at, gameDuration: 1700, participants: parts, teams: [{ teamId: 100, bans: [{ championId: 7 }] }] },
  };
}

let calls: string[] = [];
let played: Record<string, number> = {}; // ranked games each ladder player has played, as the ladder says
const entry = (puuid: string, leaguePoints: number) => ({ puuid, leaguePoints, wins: played[puuid] ?? 0, losses: 0 });
function fakeRiot(url: string): Response {
  calls.push(url);
  const u = new URL(url);
  const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
  if (u.pathname.includes("/challengerleagues/")) return json({ entries: [entry("c2", 900), entry("c1", 1500)] });
  if (u.pathname.includes("/grandmasterleagues/")) return json({ entries: [entry("g1", 700)] });
  if (u.pathname.includes("/masterleagues/")) return json({ entries: [entry("m1", 50)] });
  if (u.pathname.endsWith("/ids")) return json(["NA1_1", "NA1_2", "NA1_3", "NA1_0"]);
  const m = u.pathname.match(/\/matches\/(NA1_\w+)$/);
  if (m) return json(m[1] === "NA1_0" ? match(m[1], { queueId: 450 }) : match(m[1], { champOffset: Number(m[1].slice(4)) }));
  return new Response("", { status: 404 });
}

let sqlite: DatabaseSync;
let env: Env;
beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) sqlite.exec(readFileSync(new URL(f, dir), "utf8"));
  env = {
    DB: d1(sqlite), ASSETS: {} as Fetcher, RIOT_API_KEY: "test", PLATFORM: "na1",
    CRAWLER: {} as Env["CRAWLER"], FLUSH_MINUTES: "30",
  };
  calls = [];
  played = {};
  vi.stubGlobal("fetch", async (url: string) => fakeRiot(url));
});
afterEach(() => vi.unstubAllGlobals());

const T = 1_000_000_020_000;
const MIN = 60_000;
const TICK = 8_000;
const HOUR = 60 * MIN;
const q = (sql: string) => sqlite.prepare(sql).all() as any[];
const meta = (key: string) => q(`SELECT value FROM meta WHERE key = '${key}'`)[0]?.value;
const state = (p = "na1") => ({
  ...JSON.parse(q(`SELECT data FROM crawl_state WHERE platform = '${p}'`)[0].data),
  ladder: JSON.parse(q(`SELECT data FROM crawl_ladder WHERE platform = '${p}'`)[0]?.data ?? "[]"),
});
const summary = (p = "na1") => JSON.parse(q(`SELECT data FROM summaries WHERE platform = '${p}'`)[0].data);
/** One champion's saved numbers by role, for one server and rank. */
const saved = async (champ: number, platform: string, tier: string, patch = "16.22") => {
  const row = q(`SELECT data FROM champ_packed WHERE patch = '${patch}' AND champ = ${champ}`)[0];
  return row ? readPacked(await decodePacked(row.data), (p, t) => p === platform && t === tier) : {};
};
const visited = () => calls.filter((c) => c.includes("/ids")).map((c) => c.match(/by-puuid\/(\w+)/)![1]);
const idle = (url: string) => (url.includes("/ids") ? (calls.push(url), new Response("[]")) : fakeRiot(url));

describe("crawler", () => {
  it("does nothing in sample mode", async () => {
    const r = await new CrawlEngine({ ...env, RIOT_API_KEY: undefined }).tick(T);
    expect(r.skipped).toMatch(/sample/);
    expect(calls).toHaveLength(0);
  });

  it("starts with the highest-LP Challenger, counts their matches and saves them", async () => {
    const r = await new CrawlEngine(env).tick(T);
    expect(r).toMatchObject({ queued: 4, ingested: 3, ignored: 1, saved: "na1" }); // the ignored one is an ARAM game
    expect(visited()).toEqual(["c1", "c2", "g1", "m1"]);
    expect(state().ladder.map((p: any) => p[0])).toEqual(["c1", "c2", "g1", "m1"]);
    expect(meta("latest_patch")).toBe("16.22");

    expect((await saved(101, "na1", "CHALLENGER")).TOP).toEqual({
      g: 1, w: 1,
      m: [1, 1700, 1, 1, 1, 100, 9000, 10000, 0, 10, 5, 50000, 0, 1, 0, ...Array(16).fill(0)],
      d: {
        ks: { 8010: [1, 1] }, it: { 3031: [1, 1] }, vs: { 106: [1, 1] },
        sp: { "4-14": [1, 1] }, sub: {}, len: { 25: [1, 1] }, side: { 100: [1, 1] }, clr: {},
        pg: {}, rn: { 8010: [1, 1] }, sh: {}, st: {}, path: {}, cmp: {}, bt: {}, jp: {}, mx: {}, lv: {}, lm: {}, gm: {}, rc: {}, rt: {}, tm: {}, tk: {}, bs: {}, bx: {}, bl: {},
        km: { // one game's numbers, by keystone
          "8010|secs": [1700, 1], "8010|dmg": [10000, 1], "8010|taken": [0, 1], "8010|mitigated": [0, 1], "8010|gold": [9000, 1],
          "8010|cs": [100, 1], "8010|kills": [1, 1], "8010|deaths": [1, 1], "8010|assists": [1, 1], "8010|ally_heal": [0, 1],
        },
      },
    });
    expect(summary().totals).toEqual({ CHALLENGER: { matches: 3, banMatches: 3, bans: { 7: 3 } } });
    expect(summary().cells["101|TOP|CHALLENGER"]).toHaveLength(2 + 15 + 2); // page-only metrics left out, but crowd control and its seconds
    expect(summary().ranked["101|TOP|CHALLENGER"].slice(0, 2)).toEqual([1, 1700]);
    expect(Object.entries(summary().ranked).map(([k, v]: any) => v.length === (k.includes("JUNGLE") ? 12 : 8))).not.toContain(false);
    expect(q("SELECT matches FROM summaries")).toEqual([{ matches: 3 }]);
  });

  it("visits whoever has played the most games we don't have, Diamond I players included", async () => {
    vi.stubGlobal("fetch", async (url: string) => (url.includes("/DIAMOND/I?page=1") ? (calls.push(url), new Response(JSON.stringify([entry("d1", 80)]))) : idle(url)));
    const e = new CrawlEngine(env);
    await e.tick(T);
    expect(visited()).toEqual(["c1", "c2", "g1", "m1", "d1"]); // never visited: a few games each, ties by rank
    expect(calls.filter((c) => c.includes("/DIAMOND/"))).toHaveLength(1); // a short page is the last one
    expect(state().ladder.at(-1)).toEqual(["d1", -1, 80, T, 0, 0, 0]); // asOf is when its ladder was read
    expect((await e.tick(T + TICK)).calls).toBe(0); // nobody has played since: no calls
    played = { d1: 5, c1: 1 };
    await e.tick(T + 2 * HOUR); // the ladders are read again every hour
    expect(visited().slice(5)).toEqual(["d1", "c1"]);
    expect(missingGames(["x", 0, 0, 0, 10, 7, 1])).toBe(2); // 3 played since the visit, 1 already saved
    expect(missingGames(["x", 0, 0, 0, 10])).toBe(3); // never visited: a guess
  });

  it("gives every tenth visit to a Diamond I player, however far behind the Masters are", async () => {
    const ladder = [...Array.from({ length: 30 }, (_, i) => [`m${i}`, 0, 100 - i, T, 90, 50, 0]), ["d1", -1, 80, T, 12, 10, 0], ["d2", -1, 70, T, 15, 10, 0]];
    sqlite.prepare("INSERT INTO crawl_state (platform, data) VALUES ('na1', ?)").run(JSON.stringify({ ladder, seen: {}, apexAt: T, masterAt: T, diamondAt: T }));
    vi.stubGlobal("fetch", async (url: string) => idle(url));
    const e = new CrawlEngine(env);
    for (let i = 1; i <= 3; i++) await e.tick(T + i * TICK);
    const order = visited();
    expect([order.indexOf("d2"), order.indexOf("d1")]).toEqual([9, 19]); // the one missing more first
    expect(order).toHaveLength(32); // and with no Diamond left to visit, their turn goes to the Masters
  });

  it("skips a player whose new games came in through someone else", async () => {
    let n = 0, together = false;
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      const ladder = (p: string) => new Response(JSON.stringify({ entries: [entry(p, 500)] }));
      if (url.includes("/challengerleagues/")) return ladder("x0");
      if (url.includes("/grandmasterleagues/")) return ladder("x1");
      if (url.includes("/ids")) return new Response(JSON.stringify(together && !n ? [`NA1_${++n}`] : []));
      const m = url.match(/\/matches\/(NA1_\d+)$/);
      return m ? new Response(JSON.stringify(match(m[1], { at: T + 90 * MIN }))) : new Response("", { status: 404 });
    });
    const e = new CrawlEngine(env);
    await e.tick(T);
    expect(visited()).toEqual(["x0", "x1"]);
    played = { x0: 1, x1: 1 }; // the same game, played together
    together = true;
    await e.tick(T + 2 * HOUR);
    expect(visited().slice(2)).toEqual(["x0"]); // x1's game came with x0's visit
    expect(state().ladder.map((p: any) => missingGames(p))).toEqual([0, 0]);
  });

  it("says what it's doing, without player ids", async () => {
    const engine = new CrawlEngine(env);
    expect(engine.progress(T)).toMatchObject({ state: "starting", servers: [], events: [] });
    await engine.tick(T);
    const p = engine.progress(T + 1000);
    expect(p).toMatchObject({ state: "running", latestPatch: "16.22", nextSaveAt: null }); // just saved, nothing new
    expect(p.servers).toEqual([{ platform: "na1", ladder: 4, due: 0, queued: 0, waiting: expect.any(Number), unsaved: 0, savedAt: T, lastMatchAt: T }]);
    expect(p.regions[0]).toMatchObject({ name: "americas", calls: expect.any(Number), perWindow: expect.any(Number) });
    const kinds = p.events.map((e) => e.kind);
    expect(kinds.filter((k) => k === "match")).toHaveLength(3);
    expect(kinds).toContain("visit");
    expect(p.events.find((e) => e.kind === "match")).toMatchObject({ platform: "na1", patch: "16.22", tier: "CHALLENGER", blue: [103, 104, 105, 106, 107], red: [108, 109, 110, 111, 112], blueWin: true }); // newest first
    expect(JSON.stringify(p)).not.toMatch(/"(c1|c2|g1|m1)"|puuid/);
  });

  it("serves what it saved", async () => {
    await new CrawlEngine(env).tick(T);
    const get = async (p: string) => (await handleApi(new Request(`http://x${p}`), env)).json() as any;
    const list = await get("/api/champions?tier=challenger&server=na1");
    expect(list).toMatchObject({ patch: "16.22", totalMatches: 3, banMatches: 3, bans: { 7: 3 } });
    expect(list.champions.find((c: any) => c.champ === 101 && c.role === "TOP")).toMatchObject({ games: 1, wins: 1, m_games: 1, gold: 9000 });
    expect((await get("/api/champions?tier=challenger&server=kr")).champions).toEqual([]);
    expect((await get("/api/champions?server=nope")).error).toMatch(/server/);
    const one = await get("/api/champion?id=101&tier=master_plus");
    expect(one).toMatchObject({ totalMatches: 3, roles: expect.arrayContaining([expect.objectContaining({ role: "TOP", games: 1 })]) });
    expect(await get("/api/status")).toMatchObject({ matches: 3, matchesByServer: { na1: 3 }, players: 4, crawler: { lastMatchAt: T } });
  });

  it("grades players on their record before each game", async () => {
    // Riot's ladder is x0, who always plays the same champion and wins.
    let n = 0;
    const riot = (perVisit: number) => async (url: string) => {
      if (url.includes("leagues/")) return new Response(JSON.stringify({ entries: url.includes("challenger") ? [{ puuid: "x0", leaguePoints: 900, wins: n, losses: 0 }] : [] }));
      if (url.includes("/ids")) return new Response(JSON.stringify(Array.from({ length: perVisit }, () => `NA1_${++n}`)));
      const m = url.match(/\/matches\/(NA1_\d+)$/);
      return m ? new Response(JSON.stringify(match(m[1]))) : fakeRiot(url);
    };
    vi.stubGlobal("fetch", riot(12));
    const e = new CrawlEngine(env);
    for (let i = 0; i < 3; i++) await e.tick(T + i * TICK);
    await e.tick(T + 31 * MIN);
    const games = async (champ: number, tier: string) => (await saved(champ, "na1", tier)).TOP?.g ?? 0;
    // The first five had no record, the next five 5+ games at 60%+ (group 13), the last two 10+ games at 60%+ (17).
    expect([await games(100, "CHALLENGER"), await games(100, "CHALLENGER:13"), await games(100, "CHALLENGER:17")]).toEqual([5, 5, 2]);
    expect(await saved(106, "na1", "CHALLENGER:17")).toEqual({}); // not on the ladder, so no record
    const get = async (p: string) => (await handleApi(new Request(`http://x/api/${p}`), env)).json() as any;
    expect((await get("champion?id=100")).roles[0].games).toBe(12);
    expect((await get("champion?id=100&players=g10w")).roles[0].games).toBe(2);
    expect((await get("champion?id=100&players=g5w60")).roles[0].games).toBe(7);
    expect((await get("champion?id=100&players=g25")).roles).toEqual([]);
    expect(await get("champions?players=g10")).toMatchObject({ totalMatches: 0.2, banMatches: 12, champions: [{ champ: 100, games: 2, more: { m_games: 2 } }] });
    expect((await get("champions?players=g5")).champions[0].more).toBeUndefined(); // kept for everyone and 10+ games only
    expect((await get("champions?players=nope")).error).toMatch(/player/);
    // Another start carries on from the saved record.
    vi.stubGlobal("fetch", riot(1));
    const again = new CrawlEngine(env);
    await again.tick(T + 3 * HOUR);
    await again.tick(T + 4 * HOUR);
    expect(await games(100, "CHALLENGER:17")).toBeGreaterThan(2);
    expect(await games(100, "CHALLENGER")).toBe(5);
  });

  it("batches many matches into few writes", async () => {
    // Every visit finds 20 new games; all ten champions are the same each time.
    let n = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("/ids")) return new Response(JSON.stringify(Array.from({ length: 20 }, () => `NA1_${++n}`)));
      const m = url.match(/\/matches\/(NA1_\d+)$/);
      return m ? new Response(JSON.stringify(match(m[1]))) : fakeRiot(url);
    });
    const e = new CrawlEngine(env);
    const firstSave = (await e.tick(T)).ingested;
    const writes = () => Number(q("SELECT total_changes() n")[0].n);
    const before = writes();
    let ingested = 0, t = T;
    while (t < T + 29 * MIN) ingested += (await e.tick((t += TICK))).ingested;
    expect(writes()).toBe(before); // nothing written between saves
    expect(ingested).toBeGreaterThan(50);
    ingested += (await e.tick(T + 31 * MIN)).ingested;
    expect(writes() - before).toBeLessThanOrEqual(14); // 10 champions, summary, progress, player records
    expect(q("SELECT matches FROM summaries")[0].matches).toBe(ingested + firstSave);
  });

  it("stays within the rate limit for a region", async () => {
    let n = 0, made = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      made++;
      if (url.includes("/ids")) return new Response(JSON.stringify(Array.from({ length: 20 }, () => `NA1_${++n}`)));
      const m = url.match(/\/matches\/(NA1_\d+)$/);
      return m ? new Response(JSON.stringify(match(m[1]))) : fakeRiot(url);
    });
    const e = new CrawlEngine({ ...env, RIOT_CALLS_PER_2MIN: "30" });
    for (let t = T; t < T + 2 * MIN; t += TICK) expect((await e.tick(t)).calls).toBeLessThanOrEqual(15);
    const first = made;
    expect(first).toBeLessThanOrEqual(30);
    await e.tick(T + 2 * MIN + TICK);
    expect(made).toBeGreaterThan(first);
  });

  it("never makes more calls per tick than the free plan allows", async () => {
    let n = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("/ids")) return new Response(JSON.stringify(Array.from({ length: 20 }, () => `NA1_${++n}`)));
      const m = url.match(/\/matches\/(NA1_\d+)$/);
      return m ? new Response(JSON.stringify(match(m[1]))) : fakeRiot(url);
    });
    const e = new CrawlEngine({ ...env, CRAWL_PLATFORMS: "kr,euw1,na1,vn2,eun1,br1" });
    for (let i = 0; i < 4; i++) expect((await e.tick(T + i * TICK)).calls).toBeLessThanOrEqual(48);
  });

  it("visits only players who have played since, most games first", async () => {
    vi.stubGlobal("fetch", async (url: string) => idle(url));
    const e = new CrawlEngine(env);
    await e.tick(T);
    expect(visited()).toEqual(["c1", "c2", "g1", "m1"]);
    played = { m1: 2, c2: 1 };
    await e.tick(T + 30 * MIN); // the ladder isn't read again yet
    expect(visited()).toHaveLength(4);
    await e.tick(T + 2 * HOUR);
    expect(visited().slice(4)).toEqual(["m1", "c2"]);
    expect(e.progress(T + 2 * HOUR).servers[0].due).toBe(0);
  });

  it("follows the top 6,000 Masters", async () => {
    const entries = Array.from({ length: 6500 }, (_, i) => ({ puuid: `m${i}`, leaguePoints: i }));
    vi.stubGlobal("fetch", async (url: string) => (url.includes("/masterleagues/") ? new Response(JSON.stringify({ entries })) : idle(url)));
    await new CrawlEngine(env).tick(T);
    const masters = state().ladder.filter((p: any) => p[1] === 0);
    expect(masters).toHaveLength(6000);
    expect(masters[0][2]).toBe(6499);
  });

  it("lets the lowest Masters go when the saved ladder would be too big for a row", () => {
    const puuid = (i: number) => `${i}`.padStart(78, "p");
    const ladder = [[puuid(0), 2, 900, 0], ...Array.from({ length: 2000 }, (_, i) => [puuid(i + 1), 0, 2000 - i, 0])] as any;
    const s = { ladder };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const text = ladderText(s, 100_000);
    expect(text.length).toBeLessThanOrEqual(100_000);
    expect(s.ladder.length).toBeGreaterThan(800); // only as many as needed went
    expect(JSON.parse(text)[0][1]).toBe(2); // the Challenger stays, the lowest Masters go
    expect(s.ladder.at(-1)[2]).toBe(2000 - (s.ladder.length - 2));
    expect(ladderText(s, 100_000)).toBe(text); // fits now: nothing more goes
    expect(ladderText({ ladder: [] }, 1)).toBe("[]"); // nothing left to drop: saved as it is
    warn.mockRestore();
  });

  it("keeps a full ladder with Diamond I through a save and a restart", async () => {
    // Real sizes: 78-character ids, game counts, about 9,000 players and a few days of match ids.
    const puuid = (i: number) => `${i}`.padStart(78, "p");
    const ladder = [
      ...Array.from({ length: 1000 }, (_, i) => [puuid(i), 1, 900 - i, T, 400, 400, 0]),
      ...Array.from({ length: 6000 }, (_, i) => [puuid(1000 + i), 0, 6000 - i, T, 300, 300, 0]),
      ...Array.from({ length: 2050 }, (_, i) => [puuid(7000 + i), -1, 100, T, i ? 200 : 205, 200, 0]), // one has played since
    ];
    const seen = { [Math.floor(T / 86_400_000)]: Array.from({ length: 30_000 }, (_, i) => `NA1_${5_000_000_000 + i}`) };
    sqlite.prepare("INSERT INTO crawl_state (platform, data) VALUES ('na1', ?)").run(JSON.stringify({ ladder, seen, apexAt: T, masterAt: T, diamondAt: T }));
    vi.stubGlobal("fetch", async (url: string) => idle(url));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const e = new CrawlEngine(env);
    await e.tick(T + 31 * MIN); // visits the one Diamond who played, then saves
    warn.mockRestore();
    expect(state().ladder.filter((p: any) => p[1] === -1)).toHaveLength(2050);
    expect(state().ladder).toHaveLength(9050);
    expect(q("SELECT length(data) AS n FROM crawl_state")[0].n).toBeLessThan(1_000_000); // the ladder isn't in it any more
    const again = new CrawlEngine(env);
    await again.tick(T + 40 * MIN); // a restart reads it back from crawl_ladder (ladders not due again yet)
    expect(again.progress(T + 40 * MIN).servers[0].ladder).toBe(9050);
  });

  it("only asks for games since the last visit", async () => {
    vi.stubGlobal("fetch", async (url: string) => idle(url));
    const e = new CrawlEngine(env);
    await e.tick(T);
    played = { c1: 1 };
    await e.tick(T + 5 * HOUR);
    const starts = calls.filter((c) => c.includes("/by-puuid/c1/")).map((c) => Number(new URL(c).searchParams.get("startTime")));
    expect(starts).toEqual([(T - 72 * HOUR) / 1000, (T - 2 * HOUR) / 1000]);
  });

  it("fetches the best player's matches first", async () => {
    const queue = [["NA1_1", 0, 50], ["NA1_2", 2, 201500], ["NA1_3", 1, 100700]].map(([id, rank, prio]) => ({ id, rank, prio, tries: 0 }));
    sqlite.prepare("INSERT INTO crawl_state (platform, data, saved_at) VALUES ('na1', ?, ?)").run(JSON.stringify({ queue, apexAt: T, masterAt: T }), T);
    await new CrawlEngine(env).tick(T);
    expect(calls.filter((c) => /matches\/NA1_\d+$/.test(c)).map((c) => c.split("/").pop())).toEqual(["NA1_2", "NA1_3", "NA1_1"]);
  });

  it("covers several servers and keeps their stats apart", async () => {
    const e = new CrawlEngine({ ...env, CRAWL_PLATFORMS: "kr, euw1,na1,bogus" });
    expect((await e.tick(T)).saved).toBe("kr,euw1,na1"); // all in one save
    expect(calls.some((c) => c.startsWith("https://kr.api"))).toBe(true);
    expect(calls.some((c) => c.startsWith("https://asia.api") && c.includes("/ids"))).toBe(true);
    expect(q("SELECT platform, matches FROM summaries ORDER BY platform")).toEqual(
      ["euw1", "kr", "na1"].map((platform) => ({ platform, matches: 3 })));
    for (const p of ["kr", "euw1", "na1"]) expect((await saved(101, p, "CHALLENGER")).TOP).toMatchObject({ g: 1, w: 1 });
    expect(await saved(101, "vn2", "CHALLENGER")).toEqual({});
    expect((await e.tick(T + 30 * MIN)).saved).toBeUndefined(); // nothing new to save
  });

  it("never counts a match twice, even after a restart", async () => {
    await new CrawlEngine(env).tick(T);
    const again = new CrawlEngine(env); // fresh memory, same database
    played = { c1: 1 };
    const r = await again.tick(T + 3 * HOUR); // c1 played again, but the same match ids come back
    expect(visited().filter((p) => p === "c1")).toHaveLength(2);
    expect(r).toMatchObject({ queued: 0, ingested: 0 });
    expect(summary().totals.CHALLENGER.matches).toBe(3);
  });

  it("refetches unsaved matches after a restart", async () => {
    sqlite.prepare("INSERT INTO crawl_state (platform, data, saved_at) VALUES ('na1', '{}', ?)").run(T - MIN);
    expect(await new CrawlEngine(env).tick(T)).toEqual(expect.not.objectContaining({ saved: expect.anything() })); // not due, then lost
    const e = new CrawlEngine(env);
    expect(await e.tick(T + MIN)).toMatchObject({ ingested: 3 });
    expect((await e.tick(T + 30 * MIN)).saved).toBe("na1");
    expect(summary().totals.CHALLENGER.matches).toBe(3);
  });

  it("never counts a match twice when a save goes through but its answer is lost", async () => {
    const e = new CrawlEngine({ ...env, CRAWL_PLATFORMS: "kr,na1" });
    const real = env.DB.batch;
    vi.spyOn(console, "error").mockImplementation(() => {});
    env.DB.batch = async (stmts: any) => { await real(stmts); throw new Error("connection lost"); };
    expect((await e.tick(T)).ingested).toBe(6);
    env.DB.batch = real;
    for (const engine of [e, new CrawlEngine({ ...env, CRAWL_PLATFORMS: "kr,na1" })]) {
      expect(await engine.tick(T + 3 * HOUR)).toMatchObject({ queued: 0, ingested: 0 });
    }
    for (const p of ["kr", "na1"]) expect((await saved(101, p, "CHALLENGER")).TOP.g).toBe(1);
  });

  it("never counts a match twice when reloading after that fails too", async () => {
    const e = new CrawlEngine({ ...env, CRAWL_PLATFORMS: "kr,na1" });
    const { batch, prepare } = env.DB;
    vi.spyOn(console, "error").mockImplementation(() => {});
    let down = false;
    env.DB.batch = async (stmts: any) => { await batch(stmts); down = true; throw new Error("connection lost"); };
    env.DB.prepare = (sql: string) => { if (down) throw new Error("D1 down"); return prepare.call(env.DB, sql); };
    await expect(e.tick(T)).rejects.toThrow("D1 down");
    down = false;
    env.DB.batch = batch;
    for (const at of [TICK, 3 * HOUR]) await e.tick(T + at);
    for (const p of ["kr", "na1"]) expect((await saved(101, p, "CHALLENGER")).TOP.g).toBe(1);
  });

  it("saves every server or none", async () => {
    const e = new CrawlEngine({ ...env, CRAWL_PLATFORMS: "kr,na1" });
    const real = env.DB.batch;
    vi.spyOn(console, "error").mockImplementation(() => {});
    (env.DB as any).batch = async (stmts: any[]) => real([...stmts.slice(0, -1), { _exec: () => { throw new Error("no such table"); } }] as any);
    await e.tick(T);
    env.DB.batch = real;
    expect(q("SELECT COUNT(*) n FROM champ_packed")[0].n + q("SELECT COUNT(*) n FROM summaries")[0].n + q("SELECT COUNT(*) n FROM crawl_state")[0].n).toBe(0);
    expect(await new CrawlEngine({ ...env, CRAWL_PLATFORMS: "kr,na1" }).tick(T + MIN)).toMatchObject({ ingested: 6, saved: "kr,na1" });
    for (const p of ["kr", "na1"]) expect((await saved(101, p, "CHALLENGER")).TOP.g).toBe(1);
  });

  it("goes back to the saved progress when a save fails", async () => {
    const e = new CrawlEngine(env);
    const real = env.DB.batch;
    vi.spyOn(console, "error").mockImplementation(() => {});
    env.DB.batch = async () => { throw new Error("D1 down"); };
    await e.tick(T);
    env.DB.batch = real;
    expect((await e.tick(T + MIN)).calls).toBe(0); // waits before trying again
    const r = await e.tick(T + 6 * MIN);
    expect(r).toMatchObject({ ingested: 3, saved: "na1" });
    expect(summary().totals.CHALLENGER.matches).toBe(3);
  });

  it("adds to what is already saved", async () => {
    sqlite.prepare("INSERT INTO champ_data VALUES ('16.22', 101, 'na1', ?)").run(JSON.stringify({ "TOP|CHALLENGER": { g: 4, w: 1, d: { ks: { 8010: [4, 1] } } } }));
    sqlite.prepare("INSERT INTO summaries VALUES ('16.22', 'na1', 9, ?)").run(JSON.stringify({ cells: { "101|TOP|CHALLENGER": [4, 1] }, totals: { CHALLENGER: { matches: 9 } } }));
    await new CrawlEngine(env).tick(T);
    const cell = (await saved(101, "na1", "CHALLENGER")).TOP;
    expect(cell).toMatchObject({ g: 5, w: 2, d: { ks: { 8010: [5, 2] }, sp: { "4-14": [1, 1] } } });
    expect(cell.m![0]).toBe(1); // metrics only for the new game
    expect(summary().cells["101|TOP|CHALLENGER"].slice(0, 3)).toEqual([5, 2, 1]);
    expect(summary().totals.CHALLENGER).toEqual({ matches: 12, banMatches: 3, bans: { 7: 3 } });
  });

  it("skips games from before the newest patch", async () => {
    sqlite.exec("INSERT INTO meta VALUES ('latest_patch', '16.23')");
    expect(await new CrawlEngine(env).tick(T)).toMatchObject({ ingested: 0, ignored: 4 });
    expect(meta("latest_patch")).toBe("16.23");
  });

  it("backs off one region after a 429 and carries on with the others", async () => {
    let limited = true;
    vi.stubGlobal("fetch", async (url: string) =>
      limited && url.includes("//na1.") ? new Response("", { status: 429, headers: { "Retry-After": "30" } }) : fakeRiot(url));
    const e = new CrawlEngine({ ...env, CRAWL_PLATFORMS: "na1,kr" });
    const r = await e.tick(T);
    expect(r.ingested).toBe(3); // kr
    expect(r.stopped).toEqual([expect.stringMatching(/americas: .*rate limit/)]);
    limited = false;
    calls = [];
    await e.tick(T + 10_000);
    expect(calls.some((c) => c.includes("//na1.") || c.includes("//americas."))).toBe(false);
    expect((await e.tick(T + 30_000)).ingested).toBe(3); // na1
  });

  it("pauses for an hour when the key is rejected, and keeps what it had", async () => {
    const e = new CrawlEngine(env);
    vi.stubGlobal("fetch", async () => new Response("", { status: 403 }));
    expect((await e.tick(T)).stopped[0]).toMatch(/key rejected/);
    expect(meta("backoff_until")).toBe(String(T + HOUR));
    expect(e.paused(T + MIN)).toBe(true);
    vi.stubGlobal("fetch", async (url: string) => fakeRiot(url));
    expect((await e.tick(T + MIN)).skipped).toMatch(/rejected/);
    expect((await new CrawlEngine(env).tick(T + MIN)).skipped).toMatch(/rejected/); // also after a restart
    expect(await e.tick(T + HOUR)).toMatchObject({ ingested: 3 });
    expect(meta("rejected_key")).toBe("");
  });

  it("resumes at once when a rejected key is replaced", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 403 }));
    await new CrawlEngine(env).tick(T);
    vi.stubGlobal("fetch", async (url: string) => fakeRiot(url));
    expect((await new CrawlEngine({ ...env, RIOT_API_KEY: "new" }).tick(T + MIN)).ingested).toBe(3);
    expect(meta("rejected_key")).toBe("");
  });

  it("ignores a pause left behind by the previous version", async () => {
    sqlite.exec(`INSERT INTO meta VALUES ('backoff_until', '${T + HOUR}')`);
    expect((await new CrawlEngine(env).tick(T)).ingested).toBe(3);
  });

  it("doesn't let a match that keeps failing block the queue", async () => {
    vi.stubGlobal("fetch", async (url: string) => (url.endsWith("/matches/NA1_3") ? new Response("", { status: 500 }) : fakeRiot(url)));
    const e = new CrawlEngine(env);
    expect(await e.tick(T)).toMatchObject({ ingested: 2, failed: 1 });
    expect(await e.tick(T + TICK)).toMatchObject({ failed: 0 }); // not hammered
    let failed = 1;
    for (let t = T + 5 * MIN; t < T + 90 * MIN; t += 5 * MIN) failed += (await e.tick(t)).failed;
    expect(failed).toBe(5);
    await e.tick(T + 3 * HOUR);
    expect(state().queue).toEqual([]);
    expect(Object.values(state().seen).flat()).toContain("NA1_3");
  });

  it("keeps a match queued through a network error", async () => {
    let down = true;
    vi.stubGlobal("fetch", async (url: string) => {
      if (down && /\/matches\/NA1_\d+$/.test(url)) throw new TypeError("connection reset");
      return fakeRiot(url);
    });
    const e = new CrawlEngine(env);
    expect((await e.tick(T)).stopped[0]).toMatch(/reach Riot/);
    down = false;
    expect((await e.tick(T + TICK)).ingested).toBe(3);
  });

  it("fetches the ladder again when player ids belong to another Riot app", async () => {
    const ladder = [["old1", 2, 999, 0], ["old2", 0, 10, 0]];
    sqlite.prepare("INSERT INTO crawl_state (platform, data) VALUES ('na1', ?)").run(JSON.stringify({ ladder, apexAt: T, masterAt: T }));
    vi.stubGlobal("fetch", async (url: string) => (url.includes("/by-puuid/old") ? new Response("", { status: 400 }) : fakeRiot(url)));
    const r = await new CrawlEngine(env).tick(T);
    expect(state().ladder.map((p: any) => p[0])).toEqual(["c1", "c2", "g1", "m1"]);
    expect(r.ingested).toBe(3);
  });
});

describe("patches", () => {
  it("adds up the selected ones", async () => {
    await new CrawlEngine(env).tick(T); // 16.22
    const row = q("SELECT data FROM summaries")[0].data, champ = q("SELECT data FROM champ_packed WHERE champ = 101")[0].data;
    sqlite.prepare("INSERT INTO summaries VALUES ('16.21', 'na1', 3, ?)").run(row);
    sqlite.prepare("INSERT INTO champ_packed VALUES ('16.21', 101, ?)").run(champ);
    const get = async (p: string) => (await handleApi(new Request(`http://x/api/${p}`), env)).json() as any;
    expect(await get("champions?patch=")).toMatchObject({ patch: "16.22", totalMatches: 3 });
    expect(await get("champions?patch=16.21")).toMatchObject({ patch: "16.21", totalMatches: 3 });
    expect(await get("champions?patch=16.21,16.22,bogus")).toMatchObject({ patch: "16.22, 16.21", totalMatches: 6, bans: { 7: 6 } });
    const one = await get("champion?id=101&patch=16.21,16.22");
    expect(one.roles.find((r: any) => r.role === "TOP").games).toBe(2);
    expect((await get("champion?id=101&patch=16.21,16.22&server=kr")).roles).toEqual([]);
  });
});

describe("clear times", () => {
  // Each match has two junglers: x1 (team 100, clears at 2:52 from red) and x6 (team 200, dies on the way).
  const timeline = {
    info: {
      participants: Array.from({ length: 10 }, (_, i) => ({ participantId: i + 1, puuid: `x${i}` })),
      frames: [0, 60_020, 120_040, 180_060, 240_080].map((timestamp, f) => ({
        timestamp,
        participantFrames: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, {
          participantId: i + 1, jungleMinionsKilled: f * 8, minionsKilled: 0, position: { x: 7800, y: 4000 }, totalGold: 500 + f * 300,
        }])),
        events: f === 3 ? [
          { type: "LEVEL_UP", timestamp: 172_431, participantId: 2, level: 4 },
          { type: "LEVEL_UP", timestamp: 175_000, participantId: 7, level: 4 },
          { type: "CHAMPION_KILL", timestamp: 150_000, killerId: 1, victimId: 7 },
        ] : f === 4 ? [{ type: "ITEM_PURCHASED", timestamp: 230_400, participantId: 2, itemId: 1001 }] : [],
      })),
    },
  };
  let n = 0;
  const serve = async (url: string) => {
    calls.push(url);
    if (url.endsWith("/timeline")) return new Response(JSON.stringify(timeline));
    if (url.includes("/ids")) return new Response(JSON.stringify(Array.from({ length: 20 }, () => `NA1_${++n}`)));
    const m = url.match(/\/matches\/(NA1_\d+)$/);
    return m ? new Response(JSON.stringify(match(m[1]))) : fakeRiot(url);
  };
  const timelines = () => calls.filter((c) => c.endsWith("/timeline")).length;
  const matches = () => calls.filter((c) => /\/matches\/NA1_\d+$/.test(c)).length;

  it("spends only its share of calls and saves what it measures", async () => {
    vi.stubGlobal("fetch", serve);
    const e = new CrawlEngine(env);
    let t = T, clears = 0;
    for (let i = 0; i < 12; i++) clears += (await e.tick((t += TICK))).clears;
    clears += (await e.tick(T + 40 * MIN)).clears;
    expect(timelines()).toBeGreaterThan(5);
    expect(timelines() / (timelines() + matches())).toBeLessThanOrEqual(0.36);
    expect(clears).toBe(timelines()); // one of the two junglers each time

    const cells = await Promise.all(["MASTER", "GRANDMASTER", "CHALLENGER"].map((t) => saved(101, "na1", t)));
    const clr = cells.flatMap((c) => Object.entries(c.JUNGLE?.d.clr ?? {}));
    expect([...new Set(clr.map(([k]) => k))]).toEqual(["172|red|100"]);
    const jp = cells.flatMap((c) => Object.entries(c.JUNGLE?.d.jp ?? {}));
    expect([...new Set(jp.map(([k]) => k))]).toEqual(["red|full"]);
    const other = (await Promise.all(["MASTER", "GRANDMASTER", "CHALLENGER"].map((t) => saved(106, "na1", t)))).flatMap((c) => Object.keys(c.JUNGLE?.d.jp ?? {}));
    expect([...new Set(other)]).toEqual(["enemy|fight6"]); // dies at 2:30, after four camps
    expect(clr.reduce((n, [, [g]]) => n + g, 0)).toBe(timelines());
    for (const t of ["MASTER", "GRANDMASTER", "CHALLENGER"]) expect((await saved(106, "na1", t)).JUNGLE?.d.clr ?? {}).toEqual({});
    const list = (await (await handleApi(new Request("http://x/api/champions?tier=master_plus"), env)).json()) as any;
    expect(list.clears).toEqual({ 101: [timelines(), 172, 172 * timelines()] });
  });

  it("records item order, skill order and starting items for everyone", async () => {
    const withBuilds = structuredClone(timeline) as any;
    withBuilds.info.frames[0].events = [
      { type: "ITEM_PURCHASED", timestamp: 5_000, participantId: 1, itemId: 1055 },
      ...[1, 2, 3, 1, 1, 4, 1, 2, 1].map((skillSlot, i) => ({ type: "SKILL_LEVEL_UP", timestamp: i, participantId: 1, skillSlot, levelUpType: "NORMAL" })),
      { type: "LEVEL_UP", timestamp: 370_000, participantId: 1, level: 6 },
      ...[3006, 1038, 3031, 3036].map((itemId, i) => ({ type: "ITEM_PURCHASED", timestamp: 600_000 + i, participantId: 1, itemId })),
    ];
    const item = (total: number, tags: string[] = []) => ({ gold: { total, purchasable: true }, tags, maps: { 11: true } });
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.endsWith("/versions.json")) return new Response('["16.23.1","16.22.1"]');
      if (url.endsWith("/16.22.1/data/en_US/item.json")) {
        return new Response(JSON.stringify({ data: { 1055: item(450), 3006: item(1100, ["Boots"]), 1038: item(1300), 3031: { ...item(3500), from: ["1038", "1037"] }, 3036: item(3100) } }));
      }
      if (url.endsWith("/timeline")) return new Response(JSON.stringify(withBuilds));
      return serve(url);
    });
    const e = new CrawlEngine(env);
    await e.tick(T);
    await e.tick(T + 31 * MIN);
    const res = await handleApi(new Request("http://x/api/champion?id=100&tier=master_plus"), env);
    const r = ((await res.json()) as any).roles[0];
    const g = r.path["8010|3006"][0];
    expect(g).toBeGreaterThan(1);
    expect(r.path).toEqual({ "8010|3006": [g, g], "8010|3006>3031": [g, g], "8010|3006>3031>3036": [g, g] });
    expect(r.cmp).toEqual({ "1|3031|1038": [g, g], "2|3036|": [g, g] });
    expect(r.bt).toEqual({ "8010|n": [g, g], "8010|2|0|10": [g, g] });
    expect(r.st).toEqual({ 1055: [g, g] });
    expect(r.mx).toEqual({ QWE: [g, g] });
    expect(r.lv["6R"]).toEqual([g, g]);
    expect(r.lm).toEqual({ 6: [370 * g, g] }); // laners too, from their level-ups
  });

  /** One player with the given matches, then nothing new. */
  const once = (ids: string[], champs: (id: string) => number = () => 0) => async (url: string) => {
    if (url.includes("/ids")) return new Response(JSON.stringify(ids));
    const m = url.match(/\/matches\/(NA1_\d+)$/);
    if (m) return calls.push(url), new Response(JSON.stringify(match(m[1], { champOffset: champs(m[1]) })));
    return serve(url);
  };
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `NA1_5${100 + i}`);

  it("fetches every timeline once there's nothing else to do, also of matches already saved", async () => {
    vi.stubGlobal("fetch", once(ids(40)));
    const e = new CrawlEngine(env);
    for (let i = 0; i < 3; i++) await e.tick(T + i * TICK);
    expect(timelines()).toBeLessThan(matches()); // busy: only their share
    for (let i = 0; i < 40; i++) await e.tick(T + i * 2 * MIN);
    expect([matches(), timelines()]).toEqual([40, 40]);
    const jungle = (await saved(101, "na1", "CHALLENGER")).JUNGLE!;
    expect(jungle.g).toBe(40); // timelines add no games
    expect(jungle.d.clr).toEqual({ "172|red|100": [40, 40] });
    expect(jungle.d.lm).toEqual({ 4: [172 * 40, 40] }); // level 4 at 2:52.431, rounded
    expect(jungle.d.rc).toEqual({ 1: [230 * 40, 40] }); // back to shop at 3:50.4, rounded
    expect(jungle.d.gm).toEqual({ 1: [800 * 40, 40], 2: [1100 * 40, 40], 3: [1400 * 40, 40], 4: [1700 * 40, 40] }); // gold each minute
    expect(summary().totals.CHALLENGER.matches).toBe(40);
    expect(summary().clears["101|CHALLENGER"]).toEqual([40, 172, 172 * 40, 172, 172]);
    expect(summary().cells["101|JUNGLE|CHALLENGER"][0]).toBe(40);
  });

  it("starts with the champions that have the least recorded", async () => {
    vi.stubGlobal("fetch", once(ids(12), (id) => (id === "NA1_5109" ? 50 : 0))); // one match with rare champions
    const n = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [100 + i, 200]));
    sqlite.prepare("INSERT INTO crawl_state (platform, data) VALUES ('na1', ?)").run(JSON.stringify({ clears: { patch: "16.22", n }, builds: { patch: "16.22", n } }));
    const e = new CrawlEngine(env);
    for (let i = 0; i < 6; i++) await e.tick(T + i * 2 * MIN);
    const order = calls.filter((c) => c.endsWith("/timeline")).map((c) => c.match(/NA1_\d+/)![0]);
    expect(order).toHaveLength(12);
    expect(order.indexOf("NA1_5109")).toBeLessThan(8);
  });

  it("keeps a timeline for later when Riot's limit is reached", async () => {
    let limited = true;
    const riot = once(ids(6));
    vi.stubGlobal("fetch", async (url: string) => (limited && url.endsWith("/timeline") ? new Response("", { status: 429, headers: { "Retry-After": "1" } }) : riot(url)));
    const e = new CrawlEngine(env);
    for (let i = 0; i < 4; i++) await e.tick(T + i * 2 * MIN);
    limited = false;
    for (let i = 4; i < 8; i++) await e.tick(T + i * 2 * MIN);
    expect([matches(), timelines()]).toEqual([6, 6]);
  });

  it("drops waiting timelines from before a new patch", async () => {
    let patch = "16.22", list = ids(12);
    const riot = once([]);
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("/ids")) return new Response(JSON.stringify(list));
      const m = url.match(/\/matches\/(NA1_\d+)$/);
      if (!m) return riot(url);
      const x = match(m[1]);
      x.info.gameVersion = `${patch}.1.1`;
      return calls.push(url), new Response(JSON.stringify(x));
    });
    const e = new CrawlEngine({ ...env, RIOT_CALLS_PER_2MIN: "22" });
    await e.tick(T);
    await e.tick(T + TICK);
    patch = "16.23"; list = ["NA1_7001"];
    const before = timelines();
    for (let i = 0; i < 4; i++) await e.tick(T + 5 * HOUR + i * 2 * MIN);
    const later = calls.filter((c) => c.endsWith("/timeline")).slice(before).map((c) => c.match(/NA1_\d+/)![0]);
    expect(later).toEqual(["NA1_7001"]);
    const cell = (await saved(101, "na1", "CHALLENGER", "16.23")).JUNGLE;
    expect(Object.values(cell?.d.clr ?? {}).reduce((a, [g]) => a + g, 0)).toBe(cell?.g);
  });

  it("can be turned off", async () => {
    vi.stubGlobal("fetch", serve);
    await new CrawlEngine({ ...env, TIMELINE_SHARE: "0" }).tick(T);
    expect(timelines()).toBe(0);
  });

  it("stops fetching timelines for champions with enough clears", async () => {
    vi.stubGlobal("fetch", serve);
    const n = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [100 + i, 300]));
    const clears = { patch: "16.22", n }, builds = { patch: "16.22", n };
    sqlite.prepare("INSERT INTO crawl_state (platform, data) VALUES ('na1', ?)").run(JSON.stringify({ clears, builds }));
    const e = new CrawlEngine(env);
    for (let i = 0; i < 5; i++) await e.tick(T + i * TICK);
    expect(matches()).toBeGreaterThan(10);
    expect(timelines()).toBe(0);
  });

  it("counts the match even when its timeline fails", async () => {
    vi.stubGlobal("fetch", async (url: string) => (url.endsWith("/timeline") ? (calls.push(url), new Response("", { status: 500 })) : serve(url)));
    const e = new CrawlEngine(env);
    let ingested = 0;
    for (let i = 0; i < 4; i++) ingested += (await e.tick(T + i * TICK)).ingested;
    expect(timelines()).toBeGreaterThan(0);
    expect(ingested).toBe(matches());
  });
});

describe("moving to champ_packed", () => {
  const one = (g: number): ChampData => ({ "TOP|MASTER": { g, w: 1, m: [g, 100], d: { ks: { 8010: [g, 1] }, path: { "8010|3031": [g, 1] } } } });
  const oldRow = (champ: number, platform: string, g: number, patch = "16.22") =>
    sqlite.prepare(`INSERT INTO champ_data VALUES (?, ?, ?, ?)
      ON CONFLICT(patch, champ, platform) DO UPDATE SET data = excluded.data`).run(patch, champ, platform, JSON.stringify(one(g)));
  /** What the previous version's save does, in short. */
  const oldSave = (champ: number, platform: string, g: number, at: number) => {
    sqlite.exec("BEGIN");
    try {
      oldRow(champ, platform, g);
      sqlite.prepare("INSERT INTO crawl_state (platform, data, saved_at) VALUES (?, '{}', ?) ON CONFLICT(platform) DO UPDATE SET saved_at = excluded.saved_at").run(platform, at);
      sqlite.exec("COMMIT");
    } catch (e) {
      sqlite.exec("ROLLBACK");
      throw e;
    }
  };
  const champion = async (id: number) => {
    sqlite.exec("DELETE FROM lookup_cache");
    return (await handleApi(new Request(`http://x/api/champion?id=${id}&patch=16.22,16.21`), env)).json() as any;
  };

  it("copies everything, keeps champ_data, and answers the same before, during and after", async () => {
    for (let c = 1; c <= 40; c++) for (const p of ["kr", "na1"]) oldRow(c, p, c);
    oldRow(1, "kr", 5, "16.21");
    const before = await champion(1);
    expect(before.roles[0]).toMatchObject({ games: 7, path: { "8010|3031": [7, 3] } });
    const old = q("SELECT * FROM champ_data");
    const c = new Converter(env.DB);
    let steps = 1;
    for (; !(await c.step()); steps++) expect(await champion(1)).toEqual(before);
    expect(steps).toBeGreaterThan(1);
    expect(await champion(1)).toEqual(before);
    expect(q("SELECT COUNT(*) n FROM champ_packed")[0].n).toBe(41);
    expect(q("SELECT * FROM champ_data")).toEqual(old);
    expect((await saved(40, "na1", "MASTER")).TOP).toMatchObject({ g: 40, d: { ks: { 8010: [40, 1] } } });
  });

  it("doesn't crawl until it's done, then adds to it", async () => {
    for (let c = 101; c <= 140; c++) oldRow(c, "na1", 4);
    const e = new CrawlEngine(env);
    expect(await e.tick(T)).toMatchObject({ converting: true, calls: 0 });
    expect(await e.tick(T + TICK)).toMatchObject({ ingested: 3, saved: "na1" });
    expect((await saved(101, "na1", "MASTER")).TOP.g).toBe(4);
    expect((await saved(101, "na1", "CHALLENGER")).TOP.g).toBe(1);
  });

  it("starts over when the previous version saves meanwhile", async () => {
    for (let c = 1; c <= 40; c++) oldSave(c, "na1", 1, T);
    const c = new Converter(env.DB);
    expect(await c.step()).toBe(false); // champion 1 is copied
    oldSave(1, "na1", 2, T + MIN);
    expect(await c.step()).toBe(false);
    expect(meta("champ_layout")).toBeUndefined();
    while (!(await c.step()));
    expect((await saved(1, "na1", "MASTER")).TOP.g).toBe(2);
  });

  it("starts over after a restart without counting anything twice", async () => {
    for (let c = 1; c <= 40; c++) oldRow(c, "na1", c);
    await new Converter(env.DB).step();
    const c = new Converter(env.DB);
    while (!(await c.step()));
    expect((await saved(1, "na1", "MASTER")).TOP.g).toBe(1);
  });

  it("refuses a late save by the previous version as a whole", async () => {
    oldSave(1, "na1", 1, T);
    const c = new Converter(env.DB);
    while (!(await c.step()));
    expect(() => oldSave(1, "na1", 2, T + MIN)).toThrow(/closed/);
    expect(q("SELECT saved_at FROM crawl_state")).toEqual([{ saved_at: T }]);
    expect(await new Converter(env.DB).step()).toBe(true); // and later starts change nothing
  });
});

describe("migration 0002", () => {
  it("carries over Master+ stats and leaves the old tables alone", () => {
    const db = new DatabaseSync(":memory:");
    const sql = (f: string) => readFileSync(new URL(`../migrations/${f}`, import.meta.url), "utf8");
    db.exec(sql("0001_init.sql"));
    db.exec(`INSERT INTO champ_stats VALUES ('16.22','GOLD',1,'TOP',5,2,'{}'), ('16.22','MASTER',1,'TOP',7,4,'{"ks":{"1":[7,4]}}'),
        ('16.22','CHALLENGER',1,'TOP',2,1,'{}');
      INSERT INTO patch_totals VALUES ('16.22','GOLD',9), ('16.22','MASTER',3), ('16.22','CHALLENGER',2);`);
    db.exec(sql("0002_metrics.sql"));
    const row = db.prepare("SELECT patch, champ, platform, data FROM champ_data").all() as any[];
    expect(row).toHaveLength(1);
    expect(JSON.parse(row[0].data)).toEqual({
      "TOP|MASTER": { g: 7, w: 4, d: { ks: { 1: [7, 4] } } }, "TOP|CHALLENGER": { g: 2, w: 1, d: {} },
    });
    const s = db.prepare("SELECT matches, data FROM summaries").get() as any;
    expect(s.matches).toBe(5);
    expect(JSON.parse(s.data)).toEqual({
      cells: { "1|TOP|MASTER": [7, 4], "1|TOP|CHALLENGER": [2, 1] },
      totals: { MASTER: { matches: 3 }, CHALLENGER: { matches: 2 } },
    });
    expect(db.prepare("SELECT COUNT(*) n FROM champ_stats").get()).toEqual({ n: 3 });
  });
});
