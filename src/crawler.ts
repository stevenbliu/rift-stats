// The background crawler. It runs inside one Durable Object (see index.ts) that ticks every few seconds:
//   1. For each Riot region, spend that region's share of the rate limit: fetch queued matches (best player's
//      first), or when none are queued, visit the ladder player with the most games we don't have and queue them.
//   2. Add fetched matches to totals in memory.
//   3. Every FLUSH_MINUTES, save all servers' totals and progress to D1 in one transaction.
// Saving in batches is what keeps thousands of matches an hour inside D1's free write limit.

import type { Env } from "./env";
import { type ItemInfo, buildOf, itemInfo } from "./build";
import { type TimelineDto, firstClear, firstPath, goldTimes, levelTimes, rateWindows, recallTimes } from "./clear";
import { Converter, savePacked } from "./convert";
import { getMeta, setMeta } from "./db";
import { addToPacked, decodePacked, emptyPacked, encodePacked, trimPacked, unzip, zip } from "./pack";
import { type Records, addGame, forget, groupOf, isExperienced, tierKey } from "./players";
import {
  PLATFORMS, RateLimitedError, RiotApiError, RiotClient, RiotNetworkError, platformHost, regionHost,
} from "./riot";
import {
  type Cell, type ChampData, type MatchDto, type Summary, addBuild, addClear, addGold, addLevels, addPath, addRates, addRecalls, addToSummary, applyRow, cellOf, comparePatch, emptyTotals,
  RANKED_SOLO, extractMatch, keystoneOf, mergeTotals, parseSummary, rankedOf, toCell, totalsOf,
} from "./stats";

export const TICK_MS = 8_000; // under 10s, so the Durable Object isn't put to sleep (which would clear its memory)
const CALLS_PER_TICK = 43; // the free plan allows 50 outgoing requests per invocation; leaves room for Data Dragon
const CALLS_PER_REGION_TICK = 15; // Riot allows 20 per second per region
const RATE_WINDOW_MS = 120_000;
// Ladders carry each player's ranked games played (wins + losses), so fetching them often is what tells who is worth
// a visit: one call covers a whole apex league, one per 205 Diamond players.
const LADDER_TTL_MS = 3_600_000;
const NEW_GUESS = 3; // games assumed missing for a player never visited (their last 3 days are unknown)
const MATCH_WINDOW_MS = 3 * 86_400_000; // only queue games from the last 3 days
const SEEN_DAYS = 5; // remember counted matches a little longer than that
const VISIT_OVERLAP_MS = 2 * 3_600_000; // a game in progress at the last visit started before it
const IDS_PER_PLAYER = 20;
const KEY_INVALID_BACKOFF_MS = 3_600_000;
const FLUSH_RETRY_MS = 5 * 60_000;
const MAX_MATCH_ATTEMPTS = 5; // give up on a match Riot keeps failing to return
const MATCH_RETRY_MS = 5 * 60_000; // times the number of tries so far
const MAX_FAILURES_PER_TICK = 3; // per region; more than this and Riot is probably having trouble
const MAX_MASTERS = 6000; // per server, highest LP first (about 120 bytes each in crawl_ladder)
const MAX_LADDER_BYTES = 1_800_000; // a crawl_ladder row; D1 refuses values over 2 MB
const CLEARS_PER_CHAMP = 300; // per server and patch; champions with enough don't need more timelines
const BUILDS_PER_CHAMP = 300; // and as many again from experienced players
const MAX_WAITING = 1000; // matches per server remembered for their timeline, about 2 KB each
const ITEMS_RETRY_MS = 10 * 60_000;
const DDRAGON = "https://ddragon.leagueoflegends.com";
const READ_CHAMPS = 60; // champions read at once when saving
const APEX = ["MASTER", "GRANDMASTER", "CHALLENGER"] as const; // index = tier rank
const LEAGUES = ["masterleagues", "grandmasterleagues", "challengerleagues"];
// Diamond is tier rank -1, so it sorts and queues below Master. Only Diamond I is fetched, a page (205 players) at a time.
const DIAMOND = -1;
const DIAMOND_PAGES = 10;
// Every so many visits go to Diamond. By missing games alone it never gets one: Masters keep a backlog of thousands of
// players missing 20+, and Diamond I changes so fast that most of its players start over before they get there.
const DIAMOND_EVERY = 10;
const tierName = (rank: number) => (rank === DIAMOND ? "DIAMOND" : APEX[rank]);
const DAY = 86_400_000;

/**
 * One ladder player; an array to keep the saved JSON small. played is ranked solo wins + losses from the newest ladder;
 * atVisit is played as the last visit saw it, and seen counts their games saved since then that ended after asOf
 * (when that ladder was read). The last three are missing from rows saved before 2026-12-19.
 */
type Ranked = [puuid: string, tierRank: number, lp: number, asOf: number, played?: number, atVisit?: number, seen?: number];

/** Games a player has probably played that we don't have: played since the last visit, less those saved since. */
export function missingGames(p: Ranked): number {
  const played = p[4] ?? 0;
  return played - (p[5] ?? played - NEW_GUESS) - (p[6] ?? 0);
}
interface Queued { id: string; rank: number; prio: number; tries: number; after?: number }

/** A counted match whose timeline hasn't been fetched. Kept in memory only: a restart just loses the chance. */
interface Waiting {
  id: string;
  patch: string;
  parts: { puuid: string; champ: number; team: number; role: string; win: boolean; keystone: number | null; sub: number | null; tier: string; experienced: boolean }[];
}

interface PerChamp { patch: string; n: Record<string, number> }

interface Saved {
  ladder: Ranked[];
  apexAt: number; // Challenger and Grandmaster last fetched
  masterAt: number;
  diamondAt?: number;
  queue: Queued[];
  seen: Record<string, string[]>; // day number -> ids of matches already handled
  clears: PerChamp; // clear times measured
  builds: PerChamp; // builds recorded; "x" + champion: those of experienced players
}

/** A server's progress plus everything not saved yet. */
interface Server extends Saved {
  platform: string;
  region: string;
  seenSet: Set<string>;
  records: Records;
  waiting: Waiting[];
  savedAt: number;
  lastMatchAt: number | null;
  dirty: boolean;
  retryAt: number;
  visits?: number; // since the start
  byPuuid?: { of: Ranked[]; map: Map<string, Ranked> }; // index of ladder, rebuilt when it's replaced
  buffer: Map<string, { champs: Map<number, ChampData>; summary: Summary }>; // by patch
}

interface Region { calls: number[]; backoffUntil: number; turn: number; timelineCredit: number }
type Outcome = "worked" | "idle" | "failed";

/** Something the crawler just did, for the progress page. No player ids: only what any match page shows. */
export type CrawlEvent =
  | { at: number; kind: "match"; platform: string; patch: string; tier: string; secs: number; blue: number[]; red: number[]; blueWin: boolean }
  | { at: number; kind: "timeline"; platform: string; builds: number; clears: number }
  | { at: number; kind: "visit"; platform: string; tier: string; queued: number };
const MAX_EVENTS = 40;

/** What the progress page shows. */
export interface Progress {
  now: number;
  state: "off" | "starting" | "converting" | "paused" | "running";
  latestPatch: string | null;
  servers: { platform: string; ladder: number; due: number; queued: number; waiting: number; unsaved: number; savedAt: number; lastMatchAt: number | null }[];
  regions: { name: string; calls: number; perWindow: number; windowSec: number; backoffSec: number }[];
  events: CrawlEvent[];
  nextSaveAt: number | null;
}

export interface TickResult {
  skipped?: string;
  converting?: boolean; // still moving to champ_packed; nothing is crawled meanwhile
  calls: number;
  queued: number;
  ingested: number;
  ignored: number;
  failed: number;
  clears: number;
  saved?: string; // the servers saved
  stopped: string[];
}

/** The servers to crawl: CRAWL_PLATFORMS ("kr,euw1,na1"), or just PLATFORM. */
export function crawlPlatforms(env: Env): string[] {
  return (env.CRAWL_PLATFORMS || env.PLATFORM).split(",").map((p) => p.trim().toLowerCase()).filter((p) => PLATFORMS[p]);
}

/** Thrown to end the whole tick when Riot rejects the key. */
class KeyRejected extends Error {}

export class CrawlEngine {
  private servers: Server[] = [];
  private regions = new Map<string, Region>();
  private latestPatch: string | null = null;
  private keyId = "";
  private rejected = "";
  private backoffUntil = 0;
  private loaded = false;
  private converter: Converter;
  private tickCalls = 0;
  private regionTurn = 0;
  private items: { patch: string; info: ItemInfo | null; at: number } = { patch: "", info: null, at: 0 };
  private events: CrawlEvent[] = [];
  private converting = false;

  private note(e: CrawlEvent) {
    this.events.push(e);
    if (this.events.length > MAX_EVENTS) this.events.shift();
  }

  /** Where each server stands, from memory: nothing is read from the database. */
  progress(now = Date.now()): Progress {
    const flushMs = (Number(this.env.FLUSH_MINUTES) || 30) * 60_000;
    const perWindow = Number(this.env.RIOT_CALLS_PER_2MIN) || 80;
    const dirty = this.servers.some((s) => s.dirty);
    return {
      now,
      state: !this.env.RIOT_API_KEY ? "off" : this.converting ? "converting" : !this.loaded ? "starting" : this.paused(now) ? "paused" : "running",
      latestPatch: this.latestPatch,
      servers: this.servers.map((s) => ({
        platform: s.platform,
        ladder: s.ladder.length,
        due: s.ladder.filter((p) => missingGames(p) >= 1).length,
        queued: s.queue.length,
        waiting: s.waiting.length,
        unsaved: [...s.buffer.values()].reduce((n, b) => n + Object.values(b.summary.totals).reduce((m, t) => m + (t.matches ?? 0), 0), 0),
        savedAt: s.savedAt,
        lastMatchAt: s.lastMatchAt,
      })),
      regions: [...this.regions].map(([name, r]) => ({
        name, perWindow, windowSec: RATE_WINDOW_MS / 1000,
        calls: r.calls.filter((t) => now - t < RATE_WINDOW_MS).length,
        backoffSec: Math.max(0, Math.ceil((r.backoffUntil - now) / 1000)),
      })),
      events: [...this.events].reverse(),
      nextSaveAt: dirty && this.servers.length ? Math.max(...this.servers.map((s) => s.savedAt)) + flushMs : null,
    };
  }

  constructor(private env: Env) {
    this.converter = new Converter(env.DB);
  }

  /** A rejected key pauses the crawler, but only for that key: replacing the secret resumes it at once. */
  paused(now: number) {
    return this.loaded && this.rejected === this.keyId && now < this.backoffUntil;
  }

  async tick(now = Date.now()): Promise<TickResult> {
    const result: TickResult = { calls: 0, queued: 0, ingested: 0, ignored: 0, failed: 0, clears: 0, stopped: [] };
    if (!this.env.RIOT_API_KEY) return { ...result, skipped: "no RIOT_API_KEY (sample mode)" };
    if (!this.loaded) {
      // Before reading any progress, so progress and totals belong together.
      this.converting = true;
      if (!(await this.converter.step())) return { ...result, converting: true };
      this.converting = false;
      await this.load();
    }
    if (!this.servers.length) return { ...result, skipped: "no known server in CRAWL_PLATFORMS" };

    if (this.paused(now)) {
      result.skipped = "Riot API key rejected";
    } else {
      this.tickCalls = 0;
      const riot = new RiotClient(this.env.RIOT_API_KEY);
      // Regions have separate rate limits, so they run side by side. The starting region rotates because
      // CALLS_PER_TICK may run out before every region has had its share.
      const all = [...this.regions.keys()];
      const first = this.regionTurn++ % all.length;
      const order = [...all.slice(first), ...all.slice(0, first)];
      const done = await Promise.allSettled(order.map((r) => this.crawlRegion(riot, r, now, result)));
      result.calls = this.tickCalls;
      const errors = done.flatMap((d) => (d.status === "rejected" ? [d.reason] : []));
      if (errors.some((e) => e instanceof KeyRejected)) {
        // Dev keys expire every 24h. Pause instead of failing every few seconds.
        this.rejected = this.keyId;
        this.backoffUntil = now + KEY_INVALID_BACKOFF_MS;
        await setMeta(this.env.DB, "backoff_until", String(this.backoffUntil));
        await setMeta(this.env.DB, "rejected_key", this.keyId);
        result.stopped.push("Riot API key rejected; paused for 1 hour. Update it with: npx wrangler secret put RIOT_API_KEY");
      } else if (this.rejected && riot.accepted) {
        this.rejected = "";
        await setMeta(this.env.DB, "rejected_key", "");
      }
      const bug = errors.find((e) => !(e instanceof KeyRejected));
      if (bug) throw bug;
    }

    // All servers together: a champion's row holds every server, so a save costs the same for one as for all.
    const flushMs = (Number(this.env.FLUSH_MINUTES) || 30) * 60_000;
    const dirty = this.servers.filter((s) => s.dirty);
    if (dirty.length && now - Math.max(...this.servers.map((s) => s.savedAt)) >= flushMs && (await this.flush(dirty, now))) {
      result.saved = dirty.map((s) => s.platform).join(",");
    }
    return result;
  }

  // ---------- loading and saving ----------

  private async load() {
    const db = this.env.DB;
    this.keyId = await keyFingerprint(this.env.RIOT_API_KEY!);
    this.rejected = (await getMeta(db, "rejected_key")) ?? "";
    this.backoffUntil = Number((await getMeta(db, "backoff_until")) ?? 0);
    this.latestPatch = await getMeta(db, "latest_patch");
    this.servers = [];
    for (const platform of crawlPlatforms(this.env)) {
      this.servers.push(await this.loadServer(platform));
      const region = PLATFORMS[platform].match;
      if (!this.regions.has(region)) this.regions.set(region, { calls: [], backoffUntil: 0, turn: 0, timelineCredit: 0 });
    }
    this.loaded = true;
  }

  private async loadServer(platform: string): Promise<Server> {
    const row = await this.env.DB
      .prepare("SELECT data, saved_at, last_match_at FROM crawl_state WHERE platform = ?")
      .bind(platform)
      .first<{ data: string; saved_at: number; last_match_at: number | null }>();
    const records = await this.env.DB.prepare("SELECT data FROM player_records WHERE platform = ?").bind(platform).first<{ data: string }>();
    const ladder = await this.env.DB.prepare("SELECT data FROM crawl_ladder WHERE platform = ?").bind(platform).first<{ data: string }>();
    const saved: Saved = { ladder: [], apexAt: 0, masterAt: 0, queue: [], seen: {}, clears: { patch: "", n: {} }, builds: { patch: "", n: {} }, ...JSON.parse(row?.data ?? "{}") };
    if (ladder) saved.ladder = JSON.parse(ladder.data); // saves from before 2026-12-20 kept it in crawl_state
    return {
      ...saved, platform, region: PLATFORMS[platform].match,
      seenSet: new Set(Object.values(saved.seen).flat()),
      records: records ? await unzip<Records>(records.data) : {},
      savedAt: row?.saved_at ?? 0, lastMatchAt: row?.last_match_at ?? null,
      waiting: [], dirty: false, retryAt: 0, buffer: new Map(),
    };
  }

  /** Save the servers' totals and progress in a single D1 transaction. */
  private async flush(servers: Server[], now: number): Promise<boolean> {
    try {
      await this.save(servers, now);
      return true;
    } catch (e) {
      // We can't tell whether the transaction went through, so go back to what D1 says.
      // Progress is part of the transaction: anything not saved will simply be fetched again.
      console.error("save failed", e);
      this.loaded = false; // if reloading fails too, the next tick starts by loading everything
      for (const s of servers) Object.assign(s, await this.loadServer(s.platform), { retryAt: now + FLUSH_RETRY_MS });
      this.loaded = true;
      return false;
    }
  }

  private async save(servers: Server[], now: number) {
    const db = this.env.DB;
    const stmts: D1PreparedStatement[] = [];
    for (const patch of new Set(servers.flatMap((s) => [...s.buffer.keys()]))) {
      const fresh = servers.flatMap((s) => (s.buffer.has(patch) ? [{ platform: s.platform, ...s.buffer.get(patch)! }] : []));
      stmts.push(...savePacked(db, patch, await this.mergeChamps(patch, fresh)));

      const old = await db
        .prepare("SELECT platform, data FROM summaries WHERE patch = ? AND platform IN (SELECT value FROM json_each(?))")
        .bind(patch, JSON.stringify(fresh.map((f) => f.platform)))
        .all<{ platform: string; data: string }>();
      for (const f of fresh) {
        const summary = addToSummary(parseSummary(old.results.find((r) => r.platform === f.platform)?.data), f.summary);
        const matches = Object.values(summary.totals).reduce((n, t) => n + t.matches, 0);
        stmts.push(
          db.prepare(
            `INSERT INTO summaries (patch, platform, matches, data) VALUES (?, ?, ?, ?)
             ON CONFLICT(patch, platform) DO UPDATE SET matches = excluded.matches, data = excluded.data`,
          ).bind(patch, f.platform, matches, JSON.stringify(summary)),
        );
      }
    }

    const oldest = Math.floor(now / DAY) - SEEN_DAYS;
    for (const s of servers) {
      forget(s.records, Math.floor(now / DAY));
      stmts.push(
        db.prepare("INSERT INTO player_records (platform, data) VALUES (?, ?) ON CONFLICT(platform) DO UPDATE SET data = excluded.data")
          .bind(s.platform, await zip(JSON.stringify(s.records))),
      );
      for (const day of Object.keys(s.seen)) {
        if (Number(day) >= oldest) continue;
        for (const id of s.seen[day]) s.seenSet.delete(id);
        delete s.seen[day];
      }
      const data = stateText(s);
      stmts.push(
        db.prepare("INSERT INTO crawl_ladder (platform, data) VALUES (?, ?) ON CONFLICT(platform) DO UPDATE SET data = excluded.data")
          .bind(s.platform, ladderText(s)),
      );
      stmts.push(
        db.prepare(
          `INSERT INTO crawl_state (platform, data, players, queued, saved_at, last_match_at) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(platform) DO UPDATE SET data = excluded.data, players = excluded.players,
             queued = excluded.queued, saved_at = excluded.saved_at, last_match_at = excluded.last_match_at`,
        ).bind(s.platform, data, s.ladder.length, s.queue.length, now, s.lastMatchAt),
      );
    }
    if (this.latestPatch && servers.some((s) => s.buffer.has(this.latestPatch!))) {
      stmts.push(
        db.prepare(
          `INSERT INTO meta (key, value) VALUES ('latest_patch', ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value WHERE value <> excluded.value`,
        ).bind(this.latestPatch),
      );
    }
    await db.batch(stmts);
    for (const s of servers) {
      s.buffer = new Map();
      s.savedAt = now;
      s.dirty = false;
    }
  }

  /** Saved rows with every server's new games added, one champion at a time to keep memory low. */
  private async mergeChamps(patch: string, fresh: { platform: string; champs: Map<number, ChampData> }[]) {
    const champs = [...new Set(fresh.flatMap((f) => [...f.champs.keys()]))];
    const rows: [champ: number, data: string][] = [];
    for (let i = 0; i < champs.length; i += READ_CHAMPS) {
      const some = champs.slice(i, i + READ_CHAMPS);
      const { results } = await this.env.DB
        .prepare("SELECT champ, data FROM champ_packed WHERE patch = ? AND champ IN (SELECT value FROM json_each(?))")
        .bind(patch, JSON.stringify(some))
        .all<{ champ: number; data: string }>();
      const old = new Map(results.map((r) => [r.champ, r.data]));
      for (const champ of some) {
        const text = old.get(champ);
        const packed = text ? await decodePacked(text) : emptyPacked();
        for (const f of fresh) addToPacked(packed, f.platform, f.champs.get(champ) ?? {});
        rows.push([champ, await encodePacked(trimPacked(packed))]);
      }
    }
    return rows;
  }

  // ---------- crawling ----------

  private async crawlRegion(riot: RiotClient, name: string, now: number, result: TickResult) {
    const region = this.regions.get(name)!;
    const servers = this.servers.filter((s) => s.region === name && now >= s.retryAt);
    if (now < region.backoffUntil || !servers.length) return;

    region.calls = region.calls.filter((t) => now - t < RATE_WINDOW_MS);
    const perWindow = Number(this.env.RIOT_CALLS_PER_2MIN) || 80;
    let budget = Math.min(CALLS_PER_REGION_TICK, perWindow - region.calls.length);

    const get = <T>(url: string) => {
      budget--;
      this.tickCalls++;
      region.calls.push(now);
      return riot.get<T>(url);
    };

    const room = () => budget > 0 && this.tickCalls < CALLS_PER_TICK;

    let idle = 0; // servers in a row with nothing to do
    let failures = 0;
    while (room() && failures < MAX_FAILURES_PER_TICK) {
      try {
        // New matches first: timelines get their share, and whatever is left once every server here has run out.
        if (idle >= servers.length) {
          const t = [...servers].sort((a, b) => b.waiting.length - a.waiting.length)[0];
          if (!t.waiting.length) return;
          if ((await this.fetchTimeline(get, t, now, result)) === "failed") failures++;
          continue;
        }
        const s = servers[region.turn++ % servers.length];
        const next = nextMatch(s, now);
        const outcome = next ? await this.fetchMatch(get, s, next, now, result, room) : await this.visitPlayer(get, s, now, result);
        idle = outcome === "idle" ? idle + 1 : 0;
        if (outcome === "failed") failures++;
      } catch (e) {
        if (e instanceof RateLimitedError) {
          region.backoffUntil = now + e.retryAfterSec * 1000;
        } else if (e instanceof RiotApiError && (e.status === 401 || e.status === 403)) {
          throw new KeyRejected(e.message);
        } else if (!(e instanceof RiotApiError || e instanceof RiotNetworkError)) {
          throw e;
        }
        result.stopped.push(`${name}: ${(e as Error).message}`); // try again next tick
        return;
      }
    }
  }

  private async fetchMatch(get: Getter, s: Server, item: Queued, now: number, result: TickResult, room: () => boolean): Promise<Outcome> {
    s.queue.splice(s.queue.indexOf(item), 1);
    s.dirty = true;

    let match: MatchDto | null;
    try {
      match = await get<MatchDto>(`${regionHost(s.region)}/lol/match/v5/matches/${encodeURIComponent(item.id)}`);
    } catch (e) {
      if (!(e instanceof RiotApiError) || e.status === 401 || e.status === 403) {
        // Not this match's fault: keep it. After a network error others go first, in case it's the cause.
        s.queue.push(e instanceof RiotNetworkError ? { ...item, prio: -1 } : item);
        throw e;
      }
      // Riot failed on this match: try again later, and drop it after too many tries.
      result.failed++;
      const tries = item.tries + 1;
      if (tries < MAX_MATCH_ATTEMPTS) s.queue.push({ ...item, tries, after: now + tries * MATCH_RETRY_MS });
      else markSeen(s, item.id, now);
      return "failed";
    }

    markSeen(s, item.id, now);
    if (match) countSeen(s, match);
    const extracted = match ? extractMatch(match) : { skip: "missing" };
    // Games from before the newest patch arrive for a few days after it; they'd only delay current ones.
    if ("skip" in extracted || (this.latestPatch && comparePatch(extracted.patch, this.latestPatch) < 0)) {
      result.ignored++;
      return "worked";
    }

    const { patch, rows, bans } = extracted;
    this.latestPatch = patch;
    const tier = tierName(item.rank);
    const buf = bufferOf(s, patch);
    // Everyone is graded on their record before this game, so the record is only updated afterwards.
    const ladder = new Set(s.ladder.map((p) => p[0]));
    const groups = new Map(rows.map((r) => [r.puuid, groupOf(s.records, r.puuid, r.champ)]));
    for (const r of rows) if (ladder.has(r.puuid)) addGame(s.records, r.puuid, r.champ, r.win, Math.floor(now / DAY));
    for (const row of rows) {
      let data = buf.champs.get(row.champ);
      if (!data) buf.champs.set(row.champ, (data = {}));
      const key = `${row.role}|${tierKey(tier, groups.get(row.puuid)!)}`;
      const one = applyRow(emptyTotals(), row), more = rankedOf(row.role, one), rank = `${row.champ}|${row.role}|${tier}`;
      data[key] = addCells(data[key], toCell(one));
      addToSummary(buf.summary, { cells: { [`${row.champ}|${key}`]: cellOf(one) }, totals: {}, ranked: { [rank]: more, ...(isExperienced(groups.get(row.puuid)!) && { [`${rank}:x`]: more }) } });
    }
    addToSummary(buf.summary, {
      cells: {},
      totals: { [tier]: { matches: 1, banMatches: 1, bans: Object.fromEntries(bans.map((c) => [c, 1])) } },
    });
    s.lastMatchAt = now;
    result.ingested++;
    const side = (n: number) => rows.filter((r) => r.side === n).map((r) => r.champ);
    this.note({
      at: now, kind: "match", platform: s.platform, patch, tier, secs: rows[0]?.m.secs ?? 0,
      blue: side(100), red: side(200), blueWin: rows.some((r) => r.side === 100 && r.win),
    });
    this.wantTimeline(s, match!, patch, tier, groups);
    const region = this.regions.get(s.region)!;
    if (region.timelineCredit >= 1 && room()) {
      region.timelineCredit--;
      await this.fetchTimeline(get, s, now, result);
    }
    return "worked";
  }

  private timelineShare() {
    return Math.min(0.9, Math.max(0, Number(this.env.TIMELINE_SHARE ?? 0.35) || 0));
  }

  /** Remember a counted match, so its timeline can be fetched now or when there are calls to spare. */
  private wantTimeline(s: Server, match: MatchDto, patch: string, tier: string, groups: Map<string, number>) {
    const share = this.timelineShare();
    if (!share) return;
    const region = this.regions.get(s.region)!;
    region.timelineCredit = Math.min(5, region.timelineCredit + share / (1 - share));
    if (s.clears.patch !== patch) s.clears = { patch, n: {} };
    if (s.builds.patch !== patch) s.builds = { patch, n: {} };
    const waiting: Waiting = {
      id: match.metadata.matchId, patch,
      parts: match.info.participants.map((p) => ({
        puuid: p.puuid, champ: p.championId, team: p.teamId, role: p.teamPosition, win: p.win, keystone: keystoneOf(p), sub: p.perks?.styles?.[1]?.style ?? null,
        tier: tierKey(tier, groups.get(p.puuid) ?? 0), experienced: isExperienced(groups.get(p.puuid) ?? 0),
      })),
    };
    if (!need(s, waiting)) return;
    s.waiting.push(waiting);
    if (s.waiting.length > MAX_WAITING) s.waiting.shift();
  }

  /** Fetch the timeline whose champions have the least recorded, for builds, skill orders and jungle clears. */
  private async fetchTimeline(get: Getter, s: Server, now: number, result: TickResult): Promise<Outcome> {
    let item: Waiting | undefined, most = 0;
    s.waiting = s.waiting.filter((w) => {
      const n = w.patch === s.builds.patch ? need(s, w) : 0;
      if (n > 0 && n >= most) { item = w; most = n; } // newest of equals
      return n > 0; // the others have enough meanwhile, or are from before a new patch
    });
    if (!item) return "idle";
    s.waiting.splice(s.waiting.indexOf(item), 1);

    let timeline: TimelineDto | null;
    try {
      timeline = await get<TimelineDto>(`${regionHost(s.region)}/lol/match/v5/matches/${encodeURIComponent(item.id)}/timeline`);
    } catch (e) {
      // The match itself is already counted; a missing timeline only costs its builds and clears.
      if (e instanceof RiotApiError && e.status !== 401 && e.status !== 403) return "failed";
      s.waiting.push(item);
      throw e;
    }
    if (!timeline) return "worked";
    const { patch, parts } = item;
    const items = await this.itemsFor(patch, now);
    // The match may have been saved already: then this makes cells without games, which add to the saved ones.
    const buf = bufferOf(s, patch);
    const cellFor = (p: Waiting["parts"][number]) => {
      const champ = getOrAdd(buf.champs, p.champ, (): ChampData => ({}));
      return (champ[`${p.role}|${p.tier}`] ??= toCell(emptyTotals()));
    };
    s.dirty = true;
    const event = { at: now, kind: "timeline" as const, platform: s.platform, builds: 0, clears: 0 };
    this.note(event);
    for (const p of items ? parts : []) {
      const id = timeline.info.participants?.find((x) => x.puuid === p.puuid)?.participantId;
      if (!id) continue;
      addBuild(cellFor(p), buildOf(timeline, id, items!), p.keystone, p.win, p.sub);
      event.builds++;
      for (const k of [p.champ, ...(p.experienced ? [`x${p.champ}`] : [])]) s.builds.n[k] = (s.builds.n[k] ?? 0) + 1;
    }
    for (const p of parts) {
      addRates(cellFor(p), rateWindows(timeline, p.puuid));
      addLevels(cellFor(p), levelTimes(timeline, p.puuid));
    }
    for (const p of parts) {
      if (p.role !== "JUNGLE") continue;
      const path = firstPath(timeline, p.puuid, p.team);
      if (path) addPath(cellFor(p), path, p.win);
      addGold(cellFor(p), goldTimes(timeline, p.puuid));
      addRecalls(cellFor(p), recallTimes(timeline, p.puuid));
      const clear = firstClear(timeline, p.puuid, p.team);
      if (!clear) continue;
      addClear(cellFor(p), buf.summary, p.champ, p.tier, p.team, p.win, clear);
      s.clears.n[p.champ] = (s.clears.n[p.champ] ?? 0) + 1;
      result.clears++;
      event.clears++;
    }
    return "worked";
  }

  /** Which items are finished ones, from Data Dragon. null if it can't be reached; builds are skipped until it can. */
  private async itemsFor(patch: string, now: number): Promise<ItemInfo | null> {
    if (this.items.info && this.items.patch === patch) return this.items.info;
    if (now - this.items.at < ITEMS_RETRY_MS) return this.items.info;
    this.items.at = now;
    try {
      const versions = (await (await fetch(`${DDRAGON}/api/versions.json`)).json()) as string[];
      // Data Dragon can lag a day behind a patch, so fall back to the newest it has.
      const v = versions.find((x) => x.startsWith(`${patch}.`)) ?? versions[0];
      const res = await fetch(`${DDRAGON}/cdn/${v}/data/en_US/item.json`);
      const info = itemInfo(((await res.json()) as { data: Parameters<typeof itemInfo>[0] }).data);
      this.items = { patch: v.startsWith(`${patch}.`) ? patch : "", info, at: now };
    } catch (e) {
      console.error("Data Dragon items unavailable", (e as Error).message);
    }
    return this.items.info;
  }

  /** Queue recent games from the server's best player due a visit. */
  private async visitPlayer(get: Getter, s: Server, now: number, result: TickResult): Promise<Outcome> {
    if (now - s.apexAt >= LADDER_TTL_MS) {
      await this.refreshLadder(get, s, [2, 1], now);
      s.apexAt = now;
    }
    if (now - s.masterAt >= LADDER_TTL_MS) {
      await this.refreshLadder(get, s, [0], now);
      s.masterAt = now;
    }
    if (now - (s.diamondAt ?? 0) >= LADDER_TTL_MS) {
      await this.refreshLadder(get, s, [DIAMOND], now);
      s.diamondAt = now;
    }
    // Whoever has the most games we don't have, whatever their rank, except for Diamond's share; the ladder is sorted best first, so ties go up.
    // A player whose games all came in through others, or who hasn't played, isn't worth a call.
    const missingMost = (among: Ranked[]) => {
      let player: Ranked | undefined, most = 0;
      for (const p of among) {
        const n = missingGames(p);
        if (n >= 1 && n > most) [player, most] = [p, n];
      }
      return player;
    };
    const diamond = ((s.visits ?? 0) + 1) % DIAMOND_EVERY === 0 ? missingMost(s.ladder.filter((p) => p[1] === DIAMOND)) : undefined;
    const player = diamond ?? missingMost(s.ladder);
    if (!player) return "idle";
    s.visits = (s.visits ?? 0) + 1;

    const [puuid, rank, lp, last] = player;
    const start = Math.floor(Math.max(now - MATCH_WINDOW_MS, last - VISIT_OVERLAP_MS) / 1000);
    let ids: string[] | null;
    try {
      ids = await get<string[]>(
        `${regionHost(s.region)}/lol/match/v5/matches/by-puuid/${encodeURIComponent(puuid)}/ids` +
          `?queue=420&type=ranked&startTime=${start}&count=${IDS_PER_PLAYER}`,
      );
    } catch (e) {
      // Player ids are encrypted per Riot app, so after switching to another app's key every old one returns 400.
      // Fetch the ladder again for new ids. This player counts as visited so one bad id can't block the server.
      if (!(e instanceof RiotApiError && e.status === 400)) throw e;
      s.apexAt = s.masterAt = s.diamondAt = 0;
      s.ladder = s.ladder.filter((p) => p[1] > 0);
      ids = null;
    }
    // The games counted in played are now ours; ones ending after that ladder was read count as seen when saved.
    player[3] = ladderTime(s, rank);
    player[5] = player[4] ?? 0;
    player[6] = 0;
    s.dirty = true;
    const waiting = new Set(s.queue.map((x) => x.id));
    let queued = 0;
    for (const id of ids ?? []) {
      if (s.seenSet.has(id) || waiting.has(id)) continue;
      s.queue.push({ id, rank, prio: rank * 100_000 + Math.min(lp, 99_999), tries: 0 });
      result.queued++;
      queued++;
    }
    this.note({ at: now, kind: "visit", platform: s.platform, tier: tierName(rank), queued });
    return "worked";
  }

  /** Replace the given tiers with Riot's current ladder, keeping what each player's last visit saw. */
  private async refreshLadder(get: Getter, s: Server, ranks: number[], now: number) {
    const old = ladderIndex(s);
    const fresh: Ranked[] = [];
    for (const rank of ranks) {
      type Entry = { puuid?: string; leaguePoints?: number; wins?: number; losses?: number };
      let list: Entry[] = [];
      if (rank === DIAMOND) {
        for (let page = 1; page <= DIAMOND_PAGES; page++) {
          const got = await get<Entry[]>(
            `${platformHost(s.platform)}/lol/league/v4/entries/RANKED_SOLO_5x5/DIAMOND/I?page=${page}`,
          );
          list.push(...(got ?? []));
          if ((got?.length ?? 0) < 205) break; // the last page
        }
      } else {
        const league = await get<{ entries?: Entry[] }>(
          `${platformHost(s.platform)}/lol/league/v4/${LEAGUES[rank]}/by-queue/RANKED_SOLO_5x5`,
        );
        list = league?.entries ?? [];
      }
      const entries = list
        .flatMap((e): Ranked[] => {
          if (!e.puuid) return [];
          const was = old.get(e.puuid), played = (e.wins ?? 0) + (e.losses ?? 0);
          return [[e.puuid, rank, e.leaguePoints ?? 0, was?.[3] ?? 0, played, was?.[5] ?? played - NEW_GUESS, was?.[6] ?? 0]];
        })
        .sort((a, b) => b[2] - a[2]);
      fresh.push(...(rank === 0 ? entries.slice(0, MAX_MASTERS) : entries));
    }
    const ids = new Set(fresh.map((p) => p[0]));
    const kept = s.ladder.filter((p) => !ranks.includes(p[1]) && !ids.has(p[0]));
    s.ladder = [...fresh, ...kept].sort((a, b) => b[1] - a[1] || b[2] - a[2]);
    s.dirty = true;
  }
}

type Getter = <T>(url: string) => Promise<T | null>;

function getOrAdd<K, V>(map: Map<K, V>, key: K, make: () => V): V {
  let v = map.get(key);
  if (v === undefined) map.set(key, (v = make()));
  return v;
}

const bufferOf = (s: Server, patch: string) =>
  getOrAdd(s.buffer, patch, () => ({ champs: new Map<number, ChampData>(), summary: { cells: {}, totals: {} } as Summary }));

/** A server's progress as saved in crawl_state, without the ladder (crawl_ladder, see ladderText). */
export function stateText(s: Saved): string {
  const saved: Omit<Saved, "ladder"> = { apexAt: s.apexAt, masterAt: s.masterAt, diamondAt: s.diamondAt, queue: s.queue, seen: s.seen, clears: s.clears, builds: s.builds };
  return JSON.stringify(saved);
}

/**
 * A server's ladder as saved in crawl_ladder. If it would be too big for a row, Diamond players and then the lowest Masters are
 * let go (the ladder is sorted best first) until it fits: the next ladder refresh brings back as many as there's room for.
 */
export function ladderText(s: Pick<Saved, "ladder">, limit = MAX_LADDER_BYTES): string {
  for (;;) {
    const text = JSON.stringify(s.ladder);
    const masters = s.ladder.filter((p) => p[1] <= 0).length; // Diamonds sort last, so they go first
    if (text.length <= limit || !masters) return text;
    const over = Math.ceil((text.length - limit) / 110) + 50; // ladder entries are about 120 bytes
    s.ladder = s.ladder.slice(0, s.ladder.length - Math.min(masters, over));
    console.warn(`crawl ladder too big: ${text.length} bytes; following ${s.ladder.length} players`);
  }
}

/** How much a match's timeline would add: more for champions with little recorded, 0 when all have enough. */
function need(s: Server, w: Waiting): number {
  const worth = (have: number | undefined, enough: number) => ((have ?? 0) < enough ? 1 / (1 + (have ?? 0)) : 0);
  return w.parts.reduce((n, p) => n + worth(s.builds.n[p.champ], BUILDS_PER_CHAMP) +
    (p.role === "JUNGLE" ? worth(s.clears.n[p.champ], CLEARS_PER_CHAMP) : 0) +
    (p.experienced ? worth(s.builds.n[`x${p.champ}`], BUILDS_PER_CHAMP) : 0), 0);
}

/** The highest-priority queued match that isn't waiting for a retry. */
function nextMatch(s: Server, now: number): Queued | undefined {
  let best: Queued | undefined;
  for (const x of s.queue) if ((x.after ?? 0) <= now && (!best || x.prio > best.prio)) best = x;
  return best;
}

/** The ladder by player id, built again only when the ladder was replaced. */
function ladderIndex(s: Server): Map<string, Ranked> {
  if (s.byPuuid?.of !== s.ladder) s.byPuuid = { of: s.ladder, map: new Map(s.ladder.map((p) => [p[0], p])) };
  return s.byPuuid.map;
}

/** When the ladder a player of this rank came from was read. */
function ladderTime(s: Server, rank: number): number {
  return rank === DIAMOND ? s.diamondAt ?? 0 : rank === 0 ? s.masterAt : s.apexAt;
}

/** A ranked solo game just fetched: each ladder player in it whose game ended after their visit's ladder has one fewer missing. */
function countSeen(s: Server, match: MatchDto) {
  if (match.info?.queueId !== RANKED_SOLO) return;
  const start = match.info.gameStartTimestamp ?? match.info.gameCreation ?? 0;
  const end = start + (match.info.gameDuration ?? 0) * 1000;
  const index = ladderIndex(s);
  for (const id of match.metadata?.participants ?? []) {
    const p = index.get(id);
    if (p && end >= p[3]) p[6] = (p[6] ?? 0) + 1;
  }
}

function markSeen(s: Server, id: string, now: number) {
  s.seenSet.add(id);
  (s.seen[Math.floor(now / DAY)] ??= []).push(id);
}

function addCells(into: Cell | undefined, from: Cell): Cell {
  return into ? toCell(mergeTotals(totalsOf(into), totalsOf(from))) : from;
}

/** Short one-way id for an API key, so we can tell whether it changed without storing it. */
async function keyFingerprint(key: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return [...new Uint8Array(hash).slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Hourly housekeeping: drop expired cache rows. */
export async function cleanup(env: Env, now = Date.now()) {
  await env.DB.prepare("DELETE FROM lookup_cache WHERE expires < ?").bind(now).run();
}
