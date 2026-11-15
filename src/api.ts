import type { Env } from "./env";
import { cached, getMeta } from "./db";
import { PLATFORMS, RateLimitedError, RiotApiError, RiotClient, platformHost, regionHost } from "./riot";
import { type CompactMatch, type MatchDto, compactMatch, emptyTotals, mergeTotals, parseDetail, tiersFor } from "./stats";
import { sampleProfile } from "./sample";

const STATS_TTL = 10 * 60; // champion stats change slowly
const PLAYER_TTL = 3 * 60;
const MATCH_TTL = 7 * 24 * 60 * 60; // finished matches never change

function json(data: unknown, status = 200, maxAge = 0): Response {
  return new Response(JSON.stringify(data), {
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
    switch (url.pathname) {
      case "/api/status": return await status(env);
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
    console.error(e);
    return fail(500, "Something went wrong");
  }
}

async function status(env: Env) {
  const db = env.DB;
  const [latest, counts, patches] = await Promise.all([
    getMeta(db, "latest_patch"),
    db.prepare(
      `SELECT (SELECT COUNT(*) FROM players) AS players,
              (SELECT COUNT(*) FROM pending_matches) AS pending,
              (SELECT COALESCE(SUM(matches), 0) FROM patch_totals) AS matches`,
    ).first<{ players: number; pending: number; matches: number }>(),
    db.prepare("SELECT DISTINCT patch FROM patch_totals").all<{ patch: string }>(),
  ]);
  return json({
    sampleMode: !env.RIOT_API_KEY,
    platform: env.PLATFORM,
    platforms: Object.fromEntries(Object.entries(PLATFORMS).map(([k, v]) => [k, v.label])),
    latestPatch: latest ?? newestPatch(patches.results.map((r) => r.patch)),
    patches: sortPatches(patches.results.map((r) => r.patch)),
    ...counts,
  });
}

function sortPatches(p: string[]) {
  return [...p].sort((a, b) => {
    const [a1, a2] = a.split(".").map(Number);
    const [b1, b2] = b.split(".").map(Number);
    return b1 - a1 || b2 - a2;
  });
}
const newestPatch = (p: string[]) => sortPatches(p)[0] ?? null;

/** Shared query params: ?patch=15.22&tier=emerald_plus */
async function scope(env: Env, url: URL) {
  const tierParam = url.searchParams.get("tier") ?? "emerald_plus";
  const tiers = tiersFor(tierParam);
  if (!tiers) return { error: "Unknown tier" } as const;
  let patch = url.searchParams.get("patch");
  if (!patch || !/^\d+\.\d+$/.test(patch)) {
    patch = await getMeta(env.DB, "latest_patch");
    if (!patch) {
      const r = await env.DB.prepare("SELECT DISTINCT patch FROM patch_totals").all<{ patch: string }>();
      patch = newestPatch(r.results.map((x) => x.patch));
    }
  }
  return { patch, tiers, tierParam: tierParam.toLowerCase() } as const;
}

async function totalMatches(db: D1Database, patch: string, tiers: string[]) {
  const r = await db
    .prepare(`SELECT COALESCE(SUM(matches), 0) AS n FROM patch_totals WHERE patch = ? AND tier IN (${tiers.map(() => "?").join(",")})`)
    .bind(patch, ...tiers)
    .first<{ n: number }>();
  return r?.n ?? 0;
}

/** Tier list: every champion+role with games and wins. */
async function champions(env: Env, url: URL) {
  const s = await scope(env, url);
  if ("error" in s) return fail(400, s.error!);
  const { patch, tiers, tierParam } = s;
  if (!patch) return json({ patch: null, tier: tierParam, totalMatches: 0, champions: [] });

  const data = await cached(env.DB, `champs:${patch}:${tierParam}`, STATS_TTL, async () => {
    const rows = await env.DB
      .prepare(`SELECT champ, role, games, wins FROM champ_stats WHERE patch = ? AND tier IN (${tiers.map(() => "?").join(",")})`)
      .bind(patch, ...tiers)
      .all<{ champ: number; role: string; games: number; wins: number }>();
    const merged = new Map<string, { champ: number; role: string; games: number; wins: number }>();
    for (const r of rows.results) {
      const k = `${r.champ}:${r.role}`;
      const m = merged.get(k) ?? { champ: r.champ, role: r.role, games: 0, wins: 0 };
      m.games += r.games;
      m.wins += r.wins;
      merged.set(k, m);
    }
    return {
      patch,
      tier: tierParam,
      totalMatches: await totalMatches(env.DB, patch, tiers),
      champions: [...merged.values()],
    };
  });
  return json(data, 200, 300);
}

/** One champion: every role it's played in, with keystones, items and lane matchups. */
async function champion(env: Env, url: URL) {
  const id = Number(url.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return fail(400, "Missing champion id");
  const s = await scope(env, url);
  if ("error" in s) return fail(400, s.error!);
  const { patch, tiers, tierParam } = s;
  if (!patch) return json({ patch: null, tier: tierParam, totalMatches: 0, roles: [] });

  const data = await cached(env.DB, `champ:${id}:${patch}:${tierParam}`, STATS_TTL, async () => {
    const rows = await env.DB
      .prepare(
        `SELECT role, games, wins, detail FROM champ_stats
         WHERE patch = ? AND champ = ? AND tier IN (${tiers.map(() => "?").join(",")})`,
      )
      .bind(patch, id, ...tiers)
      .all<{ role: string; games: number; wins: number; detail: string }>();
    const byRole = new Map<string, ReturnType<typeof emptyTotals>>();
    for (const r of rows.results) {
      const t = byRole.get(r.role) ?? emptyTotals();
      mergeTotals(t, { games: r.games, wins: r.wins, detail: parseDetail(r.detail) });
      byRole.set(r.role, t);
    }
    return {
      patch,
      tier: tierParam,
      totalMatches: await totalMatches(env.DB, patch, tiers),
      roles: [...byRole.entries()]
        .map(([role, t]) => ({ role, games: t.games, wins: t.wins, ...t.detail }))
        .sort((a, b) => b.games - a.games),
    };
  });
  return json(data, 200, 300);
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
  const riot = new RiotClient(env.RIOT_API_KEY, 20);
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
