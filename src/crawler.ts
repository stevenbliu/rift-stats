// The background crawler. Each cron run (once a minute):
//   1. If fewer than MATCHES_PER_RUN match ids are queued, take the next tier in rotation,
//      pick its least-recently-crawled player, and queue their recent ranked match ids.
//      If that tier has no players due, seed some from Riot's ladder first.
//   2. Fetch up to MATCHES_PER_RUN queued matches and add them to the running totals.
// Everything stays within the free tier: few Riot calls per run, ~12 D1 row writes per match.

import type { Env } from "./env";
import { getMeta, setMeta } from "./db";
import {
  BudgetExhausted, PLATFORMS, RateLimitedError, RiotApiError, RiotClient, platformHost, regionHost,
} from "./riot";
import {
  TIERS, type MatchDto, type Tier, type Totals, applyRow, comparePatch, emptyTotals, extractMatch, parseDetail,
} from "./stats";

const RECRAWL_AFTER_MS = 12 * 60 * 60 * 1000; // revisit a player at most twice a day
const MATCH_WINDOW_SEC = 4 * 24 * 60 * 60; // only queue games from the last 4 days
const IDS_PER_PLAYER = 20;
const KEY_INVALID_BACKOFF_MS = 60 * 60 * 1000;
const REFILL_ATTEMPTS = 3;
const APEX_SLICE = 200; // Master can have thousands of players; seed a slice at a time
const DIVISIONS = ["I", "II", "III", "IV"];
const APEX: Partial<Record<Tier, string>> = {
  CHALLENGER: "challengerleagues",
  GRANDMASTER: "grandmasterleagues",
  MASTER: "masterleagues",
};

export interface CrawlResult {
  skipped?: string;
  seeded: number;
  queued: number;
  ingested: number;
  ignored: number;
  calls: number;
  stopped?: string;
}

export async function crawl(env: Env, now = Date.now()): Promise<CrawlResult> {
  const result: CrawlResult = { seeded: 0, queued: 0, ingested: 0, ignored: 0, calls: 0 };
  if (!env.RIOT_API_KEY) return { ...result, skipped: "no RIOT_API_KEY (sample mode)" };
  const routes = PLATFORMS[env.PLATFORM];
  if (!routes) return { ...result, skipped: `unknown PLATFORM ${env.PLATFORM}` };

  const backoff = Number((await getMeta(env.DB, "backoff_until")) ?? 0);
  if (now < backoff) return { ...result, skipped: "rate-limit backoff" };

  const riot = new RiotClient(env.RIOT_API_KEY, Number(env.MAX_RIOT_CALLS_PER_RUN) || 10);
  const perRun = Number(env.MATCHES_PER_RUN) || 3;

  try {
    let pending = await nextPending(env.DB, perRun);
    if (pending.length < perRun) {
      // Many ladder players haven't played recently, so try a few (each from the next tier) before giving up.
      for (let attempt = 0; attempt < REFILL_ATTEMPTS && result.queued === 0; attempt++) {
        await refill(env, riot, routes.match, now, result);
      }
      pending = await nextPending(env.DB, perRun);
    }
    for (const p of pending) {
      await ingest(env, riot, routes.match, p.match_id, p.tier, now, result);
    }
  } catch (e) {
    if (e instanceof RateLimitedError) {
      await setMeta(env.DB, "backoff_until", String(now + e.retryAfterSec * 1000));
      result.stopped = e.message;
    } else if (e instanceof BudgetExhausted) {
      result.stopped = e.message;
    } else if (e instanceof RiotApiError && (e.status === 401 || e.status === 403)) {
      // Dev keys expire every 24h. Pause for an hour instead of failing every minute.
      await setMeta(env.DB, "backoff_until", String(now + KEY_INVALID_BACKOFF_MS));
      result.stopped = `Riot API key rejected (${e.status}); paused for 1 hour. Update it with: npx wrangler secret put RIOT_API_KEY`;
    } else {
      throw e;
    }
  }
  result.calls = riot.calls;
  return result;
}

async function nextPending(db: D1Database, n: number) {
  const r = await db
    .prepare("SELECT match_id, tier FROM pending_matches ORDER BY added_at LIMIT ?")
    .bind(n)
    .all<{ match_id: string; tier: string }>();
  return r.results;
}

/** Queue match ids from the next tier's stalest player, rotating tiers so each gets equal coverage. */
async function refill(env: Env, riot: RiotClient, matchRegion: string, now: number, result: CrawlResult) {
  const idx = Number((await getMeta(env.DB, "tier_cursor")) ?? 0) % TIERS.length;
  const tier = TIERS[idx];
  await setMeta(env.DB, "tier_cursor", String((idx + 1) % TIERS.length));

  let player = await stalestPlayer(env.DB, tier, now);
  if (!player) {
    result.seeded += await seedTier(env, riot, tier, now);
    player = await stalestPlayer(env.DB, tier, now);
    if (!player) return;
  }

  const start = Math.floor(now / 1000) - MATCH_WINDOW_SEC;
  const ids = await riot.get<string[]>(
    `${regionHost(matchRegion)}/lol/match/v5/matches/by-puuid/${encodeURIComponent(player)}/ids` +
      `?queue=420&type=ranked&startTime=${start}&count=${IDS_PER_PLAYER}`,
  );
  if (ids === null) {
    await env.DB.prepare("DELETE FROM players WHERE puuid = ?").bind(player).run();
    return;
  }

  const stmts = [env.DB.prepare("UPDATE players SET last_crawled = ? WHERE puuid = ?").bind(now, player)];
  for (const id of ids) {
    stmts.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO pending_matches (match_id, tier, added_at)
         SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM matches WHERE match_id = ?)`,
      ).bind(id, tier, now, id),
    );
  }
  const res = await env.DB.batch(stmts);
  result.queued += res.slice(1).reduce((n, r) => n + (r.meta.changes ?? 0), 0);
}

async function stalestPlayer(db: D1Database, tier: string, now: number): Promise<string | null> {
  const row = await db
    .prepare("SELECT puuid FROM players WHERE tier = ? AND last_crawled < ? ORDER BY last_crawled LIMIT 1")
    .bind(tier, now - RECRAWL_AFTER_MS)
    .first<{ puuid: string }>();
  return row?.puuid ?? null;
}

interface LeagueEntry { puuid?: string }

/** Add a page of players from Riot's ladder for this tier. Returns how many were added. */
async function seedTier(env: Env, riot: RiotClient, tier: Tier, now: number): Promise<number> {
  const host = platformHost(env.PLATFORM);
  const key = `seed:${tier}`;
  const cursor = Number((await getMeta(env.DB, key)) ?? 0);

  let entries: LeagueEntry[] = [];
  const apex = APEX[tier];
  if (apex) {
    const league = await riot.get<{ entries: LeagueEntry[] }>(`${host}/lol/league/v4/${apex}/by-queue/RANKED_SOLO_5x5`);
    const all = league?.entries ?? [];
    const from = all.length ? (cursor * APEX_SLICE) % all.length : 0;
    entries = all.slice(from, from + APEX_SLICE);
  } else {
    const division = DIVISIONS[cursor % DIVISIONS.length];
    const page = (Math.floor(cursor / DIVISIONS.length) % 10) + 1;
    entries =
      (await riot.get<LeagueEntry[]>(`${host}/lol/league/v4/entries/RANKED_SOLO_5x5/${tier}/${division}?page=${page}`)) ?? [];
  }
  await setMeta(env.DB, key, String(cursor + 1));

  const stmts = entries
    .filter((e) => e.puuid)
    .map((e) =>
      env.DB.prepare(
        `INSERT INTO players (puuid, tier, last_crawled, added_at) VALUES (?, ?, 0, ?)
         ON CONFLICT(puuid) DO UPDATE SET tier = excluded.tier`,
      ).bind(e.puuid, tier, now),
    );
  if (stmts.length) await env.DB.batch(stmts);
  return stmts.length;
}

/** Fetch one match and fold it into champ_stats, all in one D1 transaction. */
async function ingest(
  env: Env, riot: RiotClient, matchRegion: string, matchId: string, tier: string, now: number, result: CrawlResult,
) {
  const db = env.DB;
  const match = await riot.get<MatchDto>(`${regionHost(matchRegion)}/lol/match/v5/matches/${encodeURIComponent(matchId)}`);
  const done = [
    db.prepare("DELETE FROM pending_matches WHERE match_id = ?").bind(matchId),
  ];
  const extracted = match ? extractMatch(match) : { skip: "missing" as const };

  if ("skip" in extracted) {
    done.push(
      db.prepare("INSERT OR IGNORE INTO matches (match_id, patch, tier, ingested_at) VALUES (?, NULL, ?, ?)")
        .bind(matchId, tier, now),
    );
    await db.batch(done);
    result.ignored++;
    return;
  }

  const { patch, rows } = extracted;
  const champs = [...new Set(rows.map((r) => r.champ))];
  const existing = await db
    .prepare(
      `SELECT champ, role, games, wins, detail FROM champ_stats
       WHERE patch = ? AND tier = ? AND champ IN (${champs.map(() => "?").join(",")})`,
    )
    .bind(patch, tier, ...champs)
    .all<{ champ: number; role: string; games: number; wins: number; detail: string }>();

  const totals = new Map<string, Totals>();
  for (const r of existing.results) {
    totals.set(`${r.champ}:${r.role}`, { games: r.games, wins: r.wins, detail: parseDetail(r.detail) });
  }

  const upserts = rows.map((row) => {
    const k = `${row.champ}:${row.role}`;
    const t = applyRow(totals.get(k) ?? emptyTotals(), row);
    totals.set(k, t);
    return db
      .prepare(
        `INSERT INTO champ_stats (patch, tier, champ, role, games, wins, detail) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(patch, tier, champ, role) DO UPDATE SET
           games = excluded.games, wins = excluded.wins, detail = excluded.detail`,
      )
      .bind(patch, tier, row.champ, row.role, t.games, t.wins, JSON.stringify(t.detail));
  });

  // INSERT OR IGNORE into matches first: if another run already ingested it, skip the rest.
  const claim = await db
    .prepare("INSERT OR IGNORE INTO matches (match_id, patch, tier, ingested_at) VALUES (?, ?, ?, ?)")
    .bind(matchId, patch, tier, now)
    .run();
  if (!claim.meta.changes) {
    await db.batch(done);
    result.ignored++;
    return;
  }

  await db.batch([
    ...done,
    ...upserts,
    db.prepare(
      `INSERT INTO patch_totals (patch, tier, matches) VALUES (?, ?, 1)
       ON CONFLICT(patch, tier) DO UPDATE SET matches = matches + 1`,
    ).bind(patch, tier),
  ]);

  const latest = await getMeta(db, "latest_patch");
  if (!latest || comparePatch(patch, latest) > 0) await setMeta(db, "latest_patch", patch);
  result.ingested++;
}

/** Hourly housekeeping: drop expired cache rows. */
export async function cleanup(env: Env, now = Date.now()) {
  await env.DB.prepare("DELETE FROM lookup_cache WHERE expires < ?").bind(now).run();
}
