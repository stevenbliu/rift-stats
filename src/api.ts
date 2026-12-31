import type { Env } from "./env";
import { converted } from "./convert";
import { crawlPlatforms } from "./crawler";
import { cached, cachedText, getMeta } from "./db";
import { decodePacked, readPacked } from "./pack";
import { groupsFor, tierParts } from "./players";
import { PLATFORMS, RateLimitedError, RiotApiError, RiotClient, RiotNetworkError, platformHost, regionHost } from "./riot";
import {
  type Cell, type ChampData, type CompactMatch, type MatchDto, type Clears, type TierTotals, addArrays, addClears, addTierTotals, RANKED_METRICS, compactMatch, emptyTotals, fastestClear,
  mergeTotals, metricsFrom, parseSummary, summaryMetrics, tiersFor, topEntries, totalsOf,
} from "./stats";
import { sampleProfile, sampleProgress } from "./sample";

const STATS_TTL = 10 * 60; // champion stats change slowly
const PLAYER_TTL = 3 * 60;
const MATCH_TTL = 7 * 24 * 60 * 60; // finished matches never change

const MAX_PATCHES = 6;

const json = (data: unknown, status = 200, maxAge = 0) => text(JSON.stringify(data), status, maxAge);

function text(body: string, status = 200, maxAge = 0): Response {
  return new Response(body, {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": maxAge ? `public, max-age=${maxAge}` : "no-store",
    },
  });
}

const fail = (status: number, error: string) => json({ error }, status);

export async function handleApi(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  if (req.method !== "GET") return fail(405, "GET only");
  try {
    if (env.LIVE_DATA && !env.RIOT_API_KEY && LIVE_PATHS.has(url.pathname)) return await liveCopy(env.LIVE_DATA, url);
    switch (url.pathname) {
      case "/api/status": return await status(env);
      case "/api/crawler": return await crawler(env);
      case "/api/champions": return await champions(env, url);
      case "/api/champion": return await champion(env, url);
      case "/api/player": return await player(env, url);
      default: return fail(404, "Unknown endpoint");
    }
  } catch (e) {
    if (e instanceof RateLimitedError) return fail(503, `Busy right now, try again in ${e.retryAfterSec}s`);
    if (e instanceof RiotApiError) {
      if (e.status === 401 || e.status === 403) return fail(502, "Riot API key is missing, expired or invalid");
      return fail(502, `Riot API error (${e.status})`);
    }
    if (e instanceof RiotNetworkError) return fail(502, "Couldn't reach Riot, try again shortly");
    console.error(e);
    return fail(500, "Something went wrong");
  }
}

/** What a local preview copies from the live site with LIVE_DATA: champion stats, so pages show real builds. */
const LIVE_PATHS = new Set(["/api/status", "/api/champions", "/api/champion"]);
async function liveCopy(base: string, url: URL) {
  const from = new URL(url.pathname + url.search, base);
  if (from.protocol !== "https:") return fail(500, "LIVE_DATA must be an https address");
  const res = await fetch(from, { headers: { accept: "application/json" } });
  if (!res.ok) return fail(502, `The live site answered ${res.status}`);
  const body = (await res.json()) as Record<string, unknown>;
  // Player lookups and the crawler stay local and made up, so the page still says sample mode.
  return json(url.pathname === "/api/status" ? { ...body, sampleMode: true, liveData: from.origin } : body, 200, 300);
}

async function status(env: Env) {
  const db = env.DB;
  const [latest, rejectedKey, state, totals] = await Promise.all([
    getMeta(db, "latest_patch"),
    getMeta(db, "rejected_key"),
    db.prepare("SELECT SUM(players) AS players, SUM(queued) AS pending, MAX(last_match_at) AS lastMatchAt FROM crawl_state")
      .first<{ players: number | null; pending: number | null; lastMatchAt: number | null }>(),
    db.prepare("SELECT patch, platform, matches FROM summaries").all<{ patch: string; platform: string; matches: number }>(),
  ]);
  const patches = sortPatches([...new Set(totals.results.map((r) => r.patch))]);
  const byServer: Record<string, number> = {};
  for (const r of totals.results) byServer[r.platform] = (byServer[r.platform] ?? 0) + r.matches;
  const stalled = !!state?.lastMatchAt && Date.now() - state.lastMatchAt > STALL_MS;
  return json({
    sampleMode: !env.RIOT_API_KEY,
    platform: env.PLATFORM,
    platforms: Object.fromEntries(Object.entries(PLATFORMS).map(([k, v]) => [k, v.label])),
    servers: crawlPlatforms(env),
    latestPatch: latest ?? patches[0] ?? null,
    patches,
    players: state?.players ?? 0,
    pending: state?.pending ?? 0,
    matches: totals.results.reduce((n, r) => n + r.matches, 0),
    matchesByServer: byServer,
    crawler: {
      state: !env.RIOT_API_KEY ? "off" : rejectedKey ? "key_rejected" : stalled ? "stalled" : "running",
      lastMatchAt: state?.lastMatchAt ?? null,
    },
  });
}

/** The crawler's progress, shared by every request this Worker serves for a few seconds so watching it costs little. */
let progressCache: { at: number; body: string } | null = null;
const PROGRESS_TTL_MS = 10_000;
async function crawler(env: Env) {
  const now = Date.now();
  if (!progressCache || now - progressCache.at >= PROGRESS_TTL_MS) {
    const data = !env.RIOT_API_KEY ? sampleProgress(crawlPlatforms(env), now) : await env.CRAWLER.get(env.CRAWLER.idFromName("main")).progress();
    progressCache = { at: now, body: JSON.stringify({ ...data, sample: !env.RIOT_API_KEY }) };
  }
  return text(progressCache.body, 200, 5);
}

function sortPatches(p: string[]) {
  return [...p].sort((a, b) => {
    const [a1, a2] = a.split(".").map(Number);
    const [b1, b2] = b.split(".").map(Number);
    return b1 - a1 || b2 - a2;
  });
}
const newestPatch = (p: string[]) => sortPatches(p)[0] ?? null;

/** Saves happen every 30 minutes, so this long without a match means collecting has stopped. */
const STALL_MS = 2 * 60 * 60_000;

/** What to compute. Plain data, so it can be sent to the Durable Object. */
export interface StatsQuery { champ?: number; rates?: boolean; patches: string[]; tiers: string[]; tier: string; server: string; players: string }

/** Shared query params: ?patch=15.22,15.21&tier=master_plus&server=kr&players=g25w. No patch means the latest. */
async function scope(env: Env, url: URL): Promise<{ error: string } | { q: StatsQuery }> {
  const tier = (url.searchParams.get("tier") ?? "master_plus").toLowerCase();
  const tiers = tiersFor(tier);
  if (!tiers) return { error: "Unknown tier" };
  const server = (url.searchParams.get("server") || "all").toLowerCase();
  if (server !== "all" && !PLATFORMS[server]) return { error: "Unknown server" };
  const players = (url.searchParams.get("players") || "all").toLowerCase();
  if (!groupsFor(players)) return { error: "Unknown player filter" };
  const asked = (url.searchParams.get("patch") ?? "").split(",").map((p) => p.trim()).filter((p) => /^\d+\.\d+$/.test(p));
  let patches = sortPatches([...new Set(asked)]).slice(0, MAX_PATCHES);
  if (!patches.length) {
    let latest = await getMeta(env.DB, "latest_patch");
    if (!latest) {
      const r = await env.DB.prepare("SELECT DISTINCT patch FROM summaries").all<{ patch: string }>();
      latest = newestPatch(r.results.map((x) => x.patch));
    }
    patches = latest ? [latest] : [];
  }
  return { q: { patches, tiers, tier, server, players } };
}

/** Adding up many servers and patches can take longer than a free-plan request may, so a Durable Object does it. */
async function stats(env: Env, key: string, q: StatsQuery): Promise<Response> {
  const scopeKey = `${q.patches.join(",")}:${q.tier}:${q.server}:${q.players}`;
  const body = await cachedText(env.DB, `${key}:${scopeKey}`, STATS_TTL, () =>
    env.CRAWLER?.get ? env.CRAWLER.get(env.CRAWLER.idFromName("reader")).compute(q) : computeStats(env, q),
  );
  return text(body, 200, 300);
}

/** Tier list: every champion+role with games, wins and metrics. */
async function champions(env: Env, url: URL) {
  const s = await scope(env, url);
  if ("error" in s) return fail(400, s.error);
  return stats(env, "champs6", s.q);
}

/** One champion: every role it's played in, with metrics, runes, builds, splits and lane matchups. */
async function champion(env: Env, url: URL) {
  const id = Number(url.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return fail(400, "Missing champion id");
  const s = await scope(env, url);
  if ("error" in s) return fail(400, s.error);
  // ?rates=1: only what each role gained per 3-minute window, for the champion list's hover charts.
  if (url.searchParams.get("rates") === "1") return stats(env, `rates1:${id}`, { ...s.q, champ: id, rates: true });
  return stats(env, `champ7:${id}`, { ...s.q, champ: id });
}

export async function computeStats(env: Env, q: StatsQuery): Promise<string> {
  if (q.champ && q.rates) return JSON.stringify(await championRates(env.DB, q, q.champ));
  return JSON.stringify(q.champ ? await championData(env.DB, q, q.champ) : await championsData(env.DB, q));
}

/** SQL condition and parameters for the chosen patches and server. */
function where(q: StatsQuery) {
  const one = q.server !== "all";
  return {
    sql: `patch IN (${q.patches.map(() => "?").join(",") || "NULL"})${one ? " AND platform = ?" : ""}`,
    params: one ? [...q.patches, q.server] : q.patches,
  };
}

/** Whether games stored under this rank and player group are asked for. */
function wantedTier(q: StatsQuery) {
  const groups = groupsFor(q.players)!;
  return (key: string) => {
    const [tier, group] = tierParts(key);
    return q.tiers.includes(tier) && groups.includes(group);
  };
}

/** Summaries added up over patches, servers and tiers. banMatches can be lower than matches: bans weren't recorded at first. */
async function loadSummaries(db: D1Database, q: StatsQuery) {
  const w = where(q);
  const rows = await db.prepare(`SELECT data FROM summaries WHERE ${w.sql}`).bind(...w.params).all<{ data: string }>();
  const wanted = wantedTier(q);
  const cells = new Map<string, number[]>(); // by "champ|ROLE"
  const clears: Record<string, Clears> = {}; // by champ
  const ranked = new Map<string, number[]>(); // by "champ|ROLE"; kept for everyone and for 10+ games, so empty with other player filters
  const kept = q.players === "all" ? "" : q.players === "g10" ? ":x" : null;
  let totals: TierTotals = { matches: 0, banMatches: 0, bans: {} };
  for (const row of rows.results) {
    const s = parseSummary(row.data);
    for (const [key, v] of Object.entries(s.cells)) {
      const cut = key.lastIndexOf("|");
      if (!wanted(key.slice(cut + 1))) continue;
      const k = key.slice(0, cut);
      cells.set(k, addArrays(cells.get(k) ?? [], v));
    }
    for (const [key, v] of Object.entries(kept === null ? {} : s.ranked ?? {})) {
      const [champ, role, tier] = key.split("|");
      const k = `${champ}|${role}`;
      if (q.tiers.some((t) => tier === t + kept)) ranked.set(k, addArrays(ranked.get(k) ?? [], v));
    }
    for (const [key, c] of Object.entries(s.clears ?? {})) {
      const [champ, tier] = key.split("|");
      if (wanted(tier)) clears[champ] = addClears(clears[champ], c);
    }
    for (const t of q.tiers) if (s.totals[t]) totals = addTierTotals(totals, s.totals[t]);
  }
  // With a player filter, pick rates are shares of those players' games: 10 to a match.
  const games = [...cells.values()].reduce((n, c) => n + c[0], 0);
  return { cells, totals, clears, ranked, matches: q.players === "all" ? totals.matches : games / 10 };
}

async function championsData(db: D1Database, q: StatsQuery) {
  const { cells, totals, clears, ranked, matches } = await loadSummaries(db, q);
  return {
    patch: q.patches.join(", ") || null,
    tier: q.tier,
    totalMatches: matches,
    banMatches: totals.banMatches,
    bans: totals.bans,
    clears: Object.fromEntries(Object.entries(clears).map(([champ, c]) => [champ, [c[0], fastestClear(c), c[2]]])),
    champions: [...cells].map(([key, [games, wins, ...m]]) => {
      const [champ, role] = key.split("|");
      const more = ranked.get(key);
      return {
        champ: Number(champ), role, games, wins, ...summaryMetrics(m),
        ...(more && { more: metricsFrom(more, RANKED_METRICS.slice(0, more.length)) }),
      };
    }),
  };
}

/** One champion's totals by role over the chosen patches, servers and tiers. */
async function loadChampion(db: D1Database, q: StatsQuery, id: number) {
  const byRole = new Map<string, ReturnType<typeof emptyTotals>>();
  const add = (role: string, cell: Cell) => byRole.set(role, mergeTotals(byRole.get(role) ?? emptyTotals(), totalsOf(cell)));
  const w = where(q);
  const tierWanted = wantedTier(q);
  if (await converted(db)) {
    const wanted = (platform: string, tier: string) => (q.server === "all" || q.server === platform) && tierWanted(tier);
    const rows = await db
      .prepare("SELECT data FROM champ_packed WHERE champ = ? AND patch IN (SELECT value FROM json_each(?))")
      .bind(id, JSON.stringify(q.patches))
      .all<{ data: string }>();
    for (const r of rows.results) {
      for (const [role, cell] of Object.entries(readPacked(await decodePacked(r.data), wanted))) add(role, cell);
    }
    return byRole;
  }
  // Not moved to champ_packed yet, see convert.ts.
  const rows = await db.prepare(`SELECT data FROM champ_data WHERE champ = ? AND ${w.sql}`).bind(id, ...w.params).all<{ data: string }>();
  for (const r of rows.results) {
    for (const [key, cell] of Object.entries(JSON.parse(r.data) as ChampData)) {
      const [role, tier] = key.split("|");
      if (tierWanted(tier)) add(role, cell);
    }
  }
  return byRole;
}

async function championData(db: D1Database, q: StatsQuery, id: number) {
  const [byRole, { totals, matches }] = await Promise.all([loadChampion(db, q, id), loadSummaries(db, q)]);
  return {
    patch: q.patches.join(", ") || null,
    tier: q.tier,
    totalMatches: matches,
    banMatches: totals.banMatches,
    bans: totals.bans[id] ?? 0,
    roles: [...byRole.entries()]
      .map(([role, t]) => ({
        role, games: t.games, wins: t.wins, m: t.m, ...t.detail,
        path: topEntries(t.detail.path, 1000), cmp: topEntries(t.detail.cmp, 500), pg: topEntries(t.detail.pg, 400), st: topEntries(t.detail.st, 10),
      }))
      .sort((a, b) => b.games - a.games),
  };
}

/** What one champion gained per 3-minute window in each role (rt, see rateWindows), with the whole-game totals. */
async function championRates(db: D1Database, q: StatsQuery, id: number) {
  const byRole = await loadChampion(db, q, id);
  return {
    patch: q.patches.join(", ") || null,
    roles: [...byRole.entries()].map(([role, t]) => ({ role, games: t.games, secs: t.m.secs, cc: t.m.cc, rt: t.detail.rt })),
  };
}

interface AccountDto { puuid: string; gameName: string; tagLine: string }
interface LeagueEntryDto { queueType: string; tier: string; rank: string; leaguePoints: number; wins: number; losses: number }

/** Player lookup: ?platform=na1&name=Faker&tag=KR1 */
async function player(env: Env, url: URL) {
  const platform = (url.searchParams.get("platform") ?? env.PLATFORM).toLowerCase();
  const name = (url.searchParams.get("name") ?? "").trim();
  const tag = (url.searchParams.get("tag") ?? "").trim().replace(/^#/, "");
  const routes = PLATFORMS[platform];
  if (!routes) return fail(400, "Unknown region");
  if (!name || name.length > 32 || !tag || tag.length > 10) return fail(400, "Enter a Riot ID like Name#TAG");

  if (!env.RIOT_API_KEY) return json(sampleProfile(name, tag, platform));

  const key = `player:${platform}:${name.toLowerCase()}#${tag.toLowerCase()}`;
  const riot = new RiotClient(env.RIOT_API_KEY);
  let notFound = false;

  const data = await cached(env.DB, key, PLAYER_TTL, async () => {
    const account = await riot.get<AccountDto>(
      `${regionHost(routes.account)}/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`,
    );
    if (!account) {
      notFound = true;
      return null;
    }
    const puuid = encodeURIComponent(account.puuid);
    const [ranks, ids] = await Promise.all([
      riot.get<LeagueEntryDto[]>(`${platformHost(platform)}/lol/league/v4/entries/by-puuid/${puuid}`),
      riot.get<string[]>(`${regionHost(routes.match)}/lol/match/v5/matches/by-puuid/${puuid}/ids?count=10`),
    ]);
    const matches = await Promise.all(
      (ids ?? []).map((id) =>
        cached<CompactMatch | null>(env.DB, `match:${id}`, MATCH_TTL, async () => {
          const m = await riot.get<MatchDto>(`${regionHost(routes.match)}/lol/match/v5/matches/${encodeURIComponent(id)}`);
          return m ? compactMatch(m) : null;
        }),
      ),
    );
    return {
      sample: false,
      platform,
      account: { puuid: account.puuid, name: account.gameName, tag: account.tagLine },
      ranks: (ranks ?? []).map((r) => ({
        queue: r.queueType, tier: r.tier, rank: r.rank, lp: r.leaguePoints, wins: r.wins, losses: r.losses,
      })),
      matches: matches.filter((m): m is CompactMatch => m !== null),
    };
  });

  if (notFound || data === null) {
    // Don't keep a "not found" around for 3 minutes; the player may have just been mistyped.
    await env.DB.prepare("DELETE FROM lookup_cache WHERE key = ?").bind(key).run();
    return fail(404, "No player with that Riot ID in this region");
  }
  return json(data, 200, 60);
}
