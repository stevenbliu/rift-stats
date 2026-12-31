// Pure functions: turn Riot match JSON into stat rows and merge them into running totals.
// No I/O here, so it is easy to test.

import type { Build, When } from "./build";
import type { Clear } from "./clear";

export const TIERS = [
  "IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER",
] as const;
export type Tier = (typeof TIERS)[number];

export const ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const;

export const RANKED_SOLO = 420;
const MIN_DURATION_SEC = 300; // below this it's a remake

/** "iron", "emerald_plus", "all" ... -> list of tiers. Unknown -> null. */
export function tiersFor(group: string): Tier[] | null {
  const g = group.toLowerCase();
  if (g === "all") return [...TIERS];
  const plus = g.endsWith("_plus");
  const name = (plus ? g.slice(0, -5) : g).toUpperCase();
  const i = TIERS.indexOf(name as Tier);
  if (i < 0) return null;
  return plus ? TIERS.slice(i) : [TIERS[i]];
}

/** "15.22.712.1234" -> "15.22" */
export function patchOf(gameVersion: string | undefined): string | null {
  if (!gameVersion) return null;
  const [a, b] = gameVersion.split(".");
  if (!a || !b || !/^\d+$/.test(a) || !/^\d+$/.test(b)) return null;
  return `${a}.${b}`;
}

/** Numeric patch comparison: "15.10" > "15.9". */
export function comparePatch(a: string, b: string): number {
  const [a1, a2] = a.split(".").map(Number);
  const [b1, b2] = b.split(".").map(Number);
  return a1 - b1 || a2 - b2;
}

export interface Row {
  champ: number;
  role: string;
  win: boolean;
  keystone: number | null;
  items: number[];
  opp: number | null; // lane opponent's champion
  sub: number | null; // secondary rune tree
  runes?: { primary: number[]; secondary: number[]; shards: number[] };
  spells: [number, number]; // sorted, so Flash+Ignite and Ignite+Flash are one pair
  side: number; // 100 blue, 200 red
  puuid: string;
  m: Metrics;
}

/** Summed per-game numbers, in the order they are saved. Only ever add to the end. */
export const METRICS = [
  "m_games", "secs", "kills", "deaths", "assists", "cs", "gold", "dmg", "taken", "vision",
  "team_kills", "team_dmg", "first_blood", "opp_games", "gold_diff",
  // Champion pages only:
  "phys", "magic", "true_dmg", "objectives", "buildings", "mitigated", "ally_heal", "cc",
  // Early game and jungle. Riot doesn't publish clear times; jungle CS before 10 minutes is the closest thing.
  "games10", "cs10", "jg10", "diff10_games", "cs10_diff", "own_jg", "enemy_jg", "scuttles",
] as const;
/** How many of METRICS the champion list needs. The rest stay out of summaries to keep them small to read. */
export const SUMMARY_METRICS = 15;
/** What the champion page ranks beyond those, with the games and seconds they were added up over: summaries keep them
 *  apart from the rest, so games saved before they existed don't pull the averages down. The last four are for junglers only. */
export const RANKED_METRICS = ["m_games", "secs", "objectives", "mitigated", "ally_heal", "cc", "games10", "cs10",
  "jg10", "own_jg", "enemy_jg", "scuttles"] as const;
export type Metrics = Record<(typeof METRICS)[number], number>;
export const emptyMetrics = () => Object.fromEntries(METRICS.map((k) => [k, 0])) as Metrics;

/** Game length bucket, keyed by its starting minute: 0 (under 25), 25, 30, 35+. */
export const lengthBucket = (secs: number) => (secs < 1500 ? 0 : secs < 1800 ? 25 : secs < 2100 ? 30 : 35);

export type Extracted = { patch: string; rows: Row[]; bans: number[] } | { skip: string };

// Minimal shape of the match-v5 fields we read.
export interface MatchDto {
  metadata: { matchId: string; participants: string[] };
  info: {
    queueId: number;
    gameVersion: string;
    gameDuration: number;
    gameCreation?: number;
    gameStartTimestamp?: number;
    participants: ParticipantDto[];
    teams?: { teamId: number; bans?: { championId: number }[] }[];
  };
}

export interface ParticipantDto {
  puuid: string;
  riotIdGameName?: string;
  riotIdTagline?: string;
  championId: number;
  teamId: number;
  teamPosition: string;
  win: boolean;
  gameEndedInEarlySurrender?: boolean;
  kills: number;
  deaths: number;
  assists: number;
  totalMinionsKilled: number;
  neutralMinionsKilled: number;
  goldEarned: number;
  totalDamageDealtToChampions: number;
  totalDamageTaken?: number;
  physicalDamageDealtToChampions?: number;
  magicDamageDealtToChampions?: number;
  trueDamageDealtToChampions?: number;
  damageDealtToObjectives?: number; // includes buildings
  damageDealtToBuildings?: number;
  damageSelfMitigated?: number;
  totalHealsOnTeammates?: number;
  totalDamageShieldedOnTeammates?: number;
  timeCCingOthers?: number; // seconds
  totalAllyJungleMinionsKilled?: number;
  totalEnemyJungleMinionsKilled?: number;
  challenges?: { laneMinionsFirst10Minutes?: number; jungleCsBefore10Minutes?: number; scuttleCrabKills?: number };
  firstBloodKill?: boolean;
  firstBloodAssist?: boolean;
  visionScore: number;
  champLevel: number;
  summoner1Id: number;
  summoner2Id: number;
  item0: number; item1: number; item2: number; item3: number; item4: number; item5: number; item6: number;
  perks?: {
    styles?: { style: number; selections?: { perk: number }[] }[];
    statPerks?: { offense: number; flex: number; defense: number };
  };
}

export function itemsOf(p: ParticipantDto): number[] {
  const ids = [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5].filter((x) => x > 0);
  return [...new Set(ids)];
}

export function keystoneOf(p: ParticipantDto): number | null {
  return p.perks?.styles?.[0]?.selections?.[0]?.perk ?? null;
}

function runesOf(p: ParticipantDto) {
  const perks = (i: number) => (p.perks?.styles?.[i]?.selections ?? []).map((s) => s.perk);
  const s = p.perks?.statPerks;
  return { primary: perks(0), secondary: perks(1).sort((a, b) => a - b), shards: s ? [s.offense, s.flex, s.defense] : [] };
}

/** Lane plus jungle CS in the first 10 minutes, or null when Riot left it out. Riot sends these as decimals. */
function cs10(p: ParticipantDto): number | null {
  const c = p.challenges;
  if (c?.laneMinionsFirst10Minutes === undefined && c?.jungleCsBefore10Minutes === undefined) return null;
  return Math.round((c.laneMinionsFirst10Minutes ?? 0) + (c.jungleCsBefore10Minutes ?? 0));
}

function diff10(p: ParticipantDto, opp: ParticipantDto | undefined) {
  const a = cs10(p), b = opp ? cs10(opp) : null;
  return a === null || b === null ? { diff10_games: 0, cs10_diff: 0 } : { diff10_games: 1, cs10_diff: a - b };
}

/** Pull one stats row per participant out of a ranked solo match, or say why it's skipped. */
export function extractMatch(m: MatchDto): Extracted {
  const info = m.info;
  if (info.queueId !== RANKED_SOLO) return { skip: "queue" };
  if (info.gameDuration < MIN_DURATION_SEC || info.participants.some((p) => p.gameEndedInEarlySurrender)) {
    return { skip: "remake" };
  }
  const patch = patchOf(info.gameVersion);
  if (!patch) return { skip: "version" };

  const teamSum = (team: number, f: (p: ParticipantDto) => number) =>
    info.participants.reduce((n, p) => (p.teamId === team ? n + f(p) : n), 0);

  const rows: Row[] = [];
  for (const p of info.participants) {
    if (!(ROLES as readonly string[]).includes(p.teamPosition)) continue;
    const opp = info.participants.find((o) => o.teamId !== p.teamId && o.teamPosition === p.teamPosition);
    rows.push({
      champ: p.championId,
      role: p.teamPosition,
      win: p.win,
      keystone: keystoneOf(p),
      items: itemsOf(p),
      opp: opp?.championId ?? null,
      sub: p.perks?.styles?.[1]?.style ?? null,
      runes: runesOf(p),
      spells: [p.summoner1Id, p.summoner2Id].sort((a, b) => a - b) as [number, number],
      side: p.teamId,
      puuid: p.puuid,
      m: {
        m_games: 1,
        secs: info.gameDuration,
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        cs: p.totalMinionsKilled + p.neutralMinionsKilled,
        gold: p.goldEarned,
        dmg: p.totalDamageDealtToChampions,
        taken: p.totalDamageTaken ?? 0,
        vision: p.visionScore,
        team_kills: teamSum(p.teamId, (x) => x.kills),
        team_dmg: teamSum(p.teamId, (x) => x.totalDamageDealtToChampions),
        first_blood: p.firstBloodKill || p.firstBloodAssist ? 1 : 0,
        opp_games: opp ? 1 : 0,
        gold_diff: opp ? p.goldEarned - opp.goldEarned : 0,
        phys: p.physicalDamageDealtToChampions ?? 0,
        magic: p.magicDamageDealtToChampions ?? 0,
        true_dmg: p.trueDamageDealtToChampions ?? 0,
        objectives: p.damageDealtToObjectives ?? 0,
        buildings: p.damageDealtToBuildings ?? 0,
        mitigated: p.damageSelfMitigated ?? 0,
        ally_heal: (p.totalHealsOnTeammates ?? 0) + (p.totalDamageShieldedOnTeammates ?? 0),
        cc: p.timeCCingOthers ?? 0,
        games10: cs10(p) === null ? 0 : 1,
        cs10: cs10(p) ?? 0,
        jg10: Math.round(p.challenges?.jungleCsBefore10Minutes ?? 0),
        ...diff10(p, opp),
        own_jg: p.totalAllyJungleMinionsKilled ?? 0,
        enemy_jg: p.totalEnemyJungleMinionsKilled ?? 0,
        scuttles: p.challenges?.scuttleCrabKills ?? 0,
      },
    });
  }
  // Both teams can ban the same champion; it still counts once per match. -1 means no ban.
  const bans = [...new Set((info.teams ?? []).flatMap((t) => (t.bans ?? []).map((b) => b.championId)))].filter((c) => c > 0);
  return { patch, rows, bans };
}

export type Pair = [games: number, wins: number];

/** Cell.d: games and wins split by keystone, item, lane opponent, summoner spells ("4-14"),
 *  secondary rune tree, game length bucket and side. clr is first clears by "seconds|starting buff|team", see clear.ts.
 *  jp is a jungler's first path as "start|end", see clear.ts.
 *  Runes: pg whole pages ("primary runes|secondary runes"), rn single runes, sh stat shards ("slot:shard").
 *  From timelines, see build.ts: st starting items, path item order prefixes per keystone ("ks|a", "ks|a>b", ... up to six),
 *  cmp components held when one of the first three items was finished, in the order bought ("1|item|part>part", "1|item|" when bought at once),
 *  bt boots per keystone: "ks|1|items|minute" plain, "ks|2|items|minute" finished (items = other items done by then, minutes in steps of 2),
 *  "ks|no" no finished boots by the end, "ks|n" games,
 *  mx skill max order ("QEW"), lv skill taken at each level ("1Q").
 *  The same by build, which is "keystone-secondary tree" (buildKey): bs spells ("8010-8400|4-14"), bx max order ("8010-8400|QEW"),
 *  bl skill at each level ("8010-8400|1Q"). Games from before 2026-12-28 are only in the role's own sp, mx and lv.
 *  tm when each finished item of path was done, as "nth|item": [sum of seconds, games].
 *  tk trinkets: "n" games, "0|item" the starting one, "item|minute" the first swap (minutes in steps of 2, up to 40), "no" none.
 *  lm when the player reached each level, as level: [sum of seconds, games], see levelTimes in clear.ts.
 *  gm a jungler's gold earned by each whole minute, as minute: [sum of gold, games], see goldTimes in clear.ts.
 *  rc when a jungler went back to shop, as nth shop: [sum of seconds, games], see recallTimes in clear.ts.
 *  rt what a player gained in each 3-minute window, as "key|start minute": [sum, games], see rateWindows in clear.ts. */
export const DETAIL_KEYS = ["ks", "it", "vs", "sp", "sub", "len", "side", "clr", "jp",
  "pg", "rn", "sh", "st", "path", "cmp", "bt", "mx", "lv", "km", "lm", "gm", "rc", "rt", "tm", "tk", "bs", "bx", "bl"] as const;
/**
 * km: a few metrics by keystone, as "keystone|metric": [sum, games]. Stored like the other splits, so each server and
 * rank keeps its own, and games from before it was recorded simply aren't in it.
 */
export const KEYSTONE_METRICS = ["secs", "dmg", "taken", "mitigated", "gold", "cs", "kills", "deaths", "assists", "ally_heal"] as const;
export type Detail = Record<(typeof DETAIL_KEYS)[number], Record<string, Pair>>;
export interface Totals {
  games: number;
  wins: number;
  m: Metrics;
  detail: Detail;
}

export const emptyTotals = (): Totals => ({ games: 0, wins: 0, m: emptyMetrics(), detail: parseDetail(null) });

export function parseDetail(json: string | null | undefined): Detail {
  let d: Partial<Detail> = {};
  try {
    d = JSON.parse(json || "{}");
  } catch {}
  return Object.fromEntries(DETAIL_KEYS.map((k) => [k, d[k] ?? {}])) as Detail;
}

/** A build on the champion page: its keystone and secondary tree. null when either is missing. */
export const buildKey = (keystone: number | null | undefined, sub: number | null | undefined) => (keystone && sub ? `${keystone}-${sub}` : null);

function bump(rec: Record<string, Pair>, key: number | string, win: boolean) {
  const k = String(key);
  const cur = rec[k] ?? [0, 0];
  rec[k] = [cur[0] + 1, cur[1] + (win ? 1 : 0)];
}

/** Add one participant row to a champion+role running total (mutates and returns it). */
export function applyRow(t: Totals, row: Row): Totals {
  t.games += 1;
  if (row.win) t.wins += 1;
  if (row.keystone) {
    bump(t.detail.ks, row.keystone, row.win);
    for (const k of KEYSTONE_METRICS) {
      const cur = (t.detail.km[`${row.keystone}|${k}`] ??= [0, 0]);
      cur[0] += row.m[k];
      cur[1] += 1;
    }
  }
  for (const item of row.items) bump(t.detail.it, item, row.win);
  if (row.opp) bump(t.detail.vs, row.opp, row.win);
  if (row.sub) bump(t.detail.sub, row.sub, row.win);
  bump(t.detail.sp, row.spells.join("-"), row.win);
  const build = buildKey(row.keystone, row.sub);
  if (build) bump(t.detail.bs, `${build}|${row.spells.join("-")}`, row.win);
  if (row.runes) {
    const { primary, secondary, shards } = row.runes;
    if (primary.length === 4 && secondary.length === 2) bump(t.detail.pg, `${primary.join("-")}|${secondary.join("-")}`, row.win);
    for (const r of [...primary, ...secondary]) bump(t.detail.rn, r, row.win);
    shards.forEach((id, slot) => bump(t.detail.sh, `${slot}:${id}`, row.win));
  }
  bump(t.detail.len, lengthBucket(row.m.secs), row.win);
  bump(t.detail.side, row.side, row.win);
  for (const k of METRICS) t.m[k] += row.m[k];
  return t;
}

function mergeRec(into: Record<string, Pair>, from: Record<string, Pair>) {
  for (const [k, [g, w]] of Object.entries(from)) {
    const cur = into[k] ?? [0, 0];
    into[k] = [cur[0] + g, cur[1] + w];
  }
}

/** Combine totals (e.g. across tiers for "Emerald+"). */
export function mergeTotals(into: Totals, from: Totals): Totals {
  into.games += from.games;
  into.wins += from.wins;
  for (const k of METRICS) into.m[k] += from.m[k];
  for (const k of DETAIL_KEYS) mergeRec(into.detail[k], from.detail[k]);
  return into;
}

// ---------- totals by role and tier, as collected; champ_packed stores them as in pack.ts ----------

/** One champion + role + tier. m is METRICS in order; missing for games collected before metrics existed. */
export interface Cell { g: number; w: number; m?: number[]; d: Partial<Detail> }
export type ChampData = Record<string, Cell>; // by "ROLE|TIER"

export const toCell = (t: Totals): Cell => ({ g: t.games, w: t.wins, m: METRICS.map((k) => t.m[k]), d: t.detail });
export const metricsFrom = (a: number[] | undefined, names: readonly (keyof Metrics)[] = METRICS) =>
  Object.fromEntries(names.map((k, i) => [k, a?.[i] ?? 0])) as Metrics;
export const totalsOf = (c: Cell): Totals => ({
  games: c.g, wins: c.w, m: metricsFrom(c.m),
  detail: Object.fromEntries(DETAIL_KEYS.map((k) => [k, c.d[k] ?? {}])) as Detail,
});

/**
 * One line of a summary: [games, wins, first SUMMARY_METRICS of METRICS..., cc, secs again]. Older ones stop after wins
 * or after the metrics. cc comes with its own seconds, so crowd control per minute only counts games that recorded it.
 */
export const cellOf = (t: Totals): number[] => [t.games, t.wins, ...METRICS.slice(0, SUMMARY_METRICS).map((k) => t.m[k]), t.m.cc, t.m.secs];
/** A summary line's numbers after wins: the metrics it carries, and crowd control with its own seconds. */
export function summaryMetrics(m: number[]) {
  return { ...metricsFrom(m.slice(0, SUMMARY_METRICS)), cc: m[SUMMARY_METRICS] ?? 0, cc_secs: m[SUMMARY_METRICS + 1] ?? 0 };
}

/** One line of a summary's ranked metrics. */
export const rankedOf = (role: string, t: Pick<Totals, "m">): number[] =>
  RANKED_METRICS.slice(0, role === "JUNGLE" ? undefined : -4).map((k) => t.m[k]);

export interface TierTotals { matches: number; banMatches: number; bans: Record<string, number> }
export interface Summary {
  cells: Record<string, number[]>; // by "champ|ROLE|TIER"
  totals: Record<string, TierTotals>; // by tier
  clears?: Record<string, Clears>; // by "champ|TIER"
  ranked?: Record<string, number[]>; // RANKED_METRICS by "champ|ROLE|TIER": everyone; "...TIER:x": 10+ games on the champion
}
/** First jungle clears in whole seconds. The runners-up are missing for clears from before they were kept. */
export type Clears = [n: number, fastest: number, sum: number, second?: number, third?: number];

export function addClears(a: Clears | undefined, b: Clears): Clears {
  if (!a) return b;
  const best = [a[1], a[3], a[4], b[1], b[3], b[4]].filter((x) => x !== undefined).sort((x, y) => x - y);
  return [a[0] + b[0], best[0], a[2] + b[2], ...best.slice(1, 3)] as Clears;
}

const LONE_CLEAR_SEC = 4;
/** The fastest clear someone else came close to: one far ahead of the rest is more likely mismeasured than a record. */
export function fastestClear(c: Clears): number {
  const times = [c[1], c[3], c[4]].filter((x) => x !== undefined);
  const i = times.findIndex((x, n) => n + 1 === times.length || times[n + 1] - x <= LONE_CLEAR_SEC);
  return times[i];
}

/** Add one game's build and skill order to a saved cell. */
export function addBuild(cell: Cell, b: Build, keystone: number | null, win: boolean, sub?: number | null) {
  const d = cell.d, build = buildKey(keystone, sub);
  if (b.start.length) bump((d.st ??= {}), b.start.join("-"), win);
  for (let i = 1; i <= b.path.length; i++) bump((d.path ??= {}), `${keystone ?? 0}|${b.path.slice(0, i).join(">")}`, win);
  b.parts.forEach((x, i) => bump((d.cmp ??= {}), `${i + 1}|${x.item}|${x.parts.join(">")}`, win));
  const boots = (kind: string) => bump((d.bt ??= {}), `${keystone ?? 0}|${kind}`, win);
  const at = (w: When) => `${w.items}|${Math.min(40, w.min - (w.min % 2))}`;
  boots("n");
  if (b.basicBoots) boots(`1|${at(b.basicBoots)}`);
  boots(b.boots ? `2|${at(b.boots)}` : "no");
  b.times.forEach((secs, i) => {
    const cur = ((d.tm ??= {})[`${i + 1}|${b.path[i]}`] ??= [0, 0]);
    cur[0] += secs;
    cur[1] += 1;
  });
  const tk = (key: string) => bump((d.tk ??= {}), key, win);
  tk("n");
  if (b.trinket.start) tk(`0|${b.trinket.start}`);
  tk(b.trinket.swap ? `${b.trinket.swap}|${Math.min(40, Math.floor(b.trinket.at / 60) - (Math.floor(b.trinket.at / 60) % 2))}` : "no");
  if (b.max) bump((d.mx ??= {}), b.max, win);
  [...b.levels].forEach((s, i) => bump((d.lv ??= {}), `${i + 1}${s}`, win));
  if (!build) return;
  if (b.max) bump((d.bx ??= {}), `${build}|${b.max}`, win);
  [...b.levels].forEach((s, i) => bump((d.bl ??= {}), `${build}|${i + 1}${s}`, win));
}

/** The most common entries. A path is never more common than its beginning, so ties go to the shorter one, then by name. */
export function topEntries(rec: Record<string, Pair>, max: number): Record<string, Pair> {
  const depth = (key: string) => key.split(">").length;
  return Object.fromEntries(Object.entries(rec).sort((a, b) => b[1][0] - a[1][0] || depth(a[0]) - depth(b[0]) || (a[0] < b[0] ? -1 : 1)).slice(0, max));
}

/** Count one jungler's first path. */
export function addPath(cell: Cell, path: string, win: boolean) {
  bump((cell.d.jp ??= {}), path, win);
}

/** Add [key, value] pairs to a detail as key: [sum, games]. */
function addSums(cell: Cell, name: "lm" | "gm" | "rc" | "rt", pairs: [number | string, number][]) {
  const into = (cell.d[name] ??= {});
  for (const [key, value] of pairs) {
    const cur = (into[key] ??= [0, 0]);
    cur[0] += value;
    cur[1] += 1;
  }
}

/** Add when a player reached each level: lm[level] = [sum of seconds, games]. */
export const addLevels = (cell: Cell, times: [number, number][]) => addSums(cell, "lm", times);
/** Add a jungler's gold by each minute: gm[minute] = [sum of gold, games]. */
export const addGold = (cell: Cell, golds: [number, number][]) => addSums(cell, "gm", golds);
/** Add when a jungler went back to shop: rc[nth shop] = [sum of seconds, games]. */
export const addRecalls = (cell: Cell, times: [number, number][]) => addSums(cell, "rc", times);
/** Add what a player gained in each 3-minute window: rt["key|start minute"] = [sum, games]. */
export const addRates = (cell: Cell, windows: [string, number][]) => addSums(cell, "rt", windows);

/** Count one clear for a champion in both saved forms. */
export function addClear(cell: Cell, summary: Summary, champ: number, tier: string, team: number, win: boolean, c: Clear) {
  bump((cell.d.clr ??= {}), `${c.sec}|${c.start}|${team}`, win);
  const key = `${champ}|${tier}`;
  (summary.clears ??= {})[key] = addClears(summary.clears[key], [1, c.sec, c.sec]);
}

export function parseSummary(json: string | null | undefined): Summary {
  const s = JSON.parse(json || "{}") as Partial<Summary>;
  return { cells: s.cells ?? {}, totals: s.totals ?? {}, clears: s.clears ?? {}, ranked: s.ranked ?? {} };
}

export function addToSummary(into: Summary, from: Summary): Summary {
  for (const [k, v] of Object.entries(from.cells)) into.cells[k] = addArrays(into.cells[k] ?? [], v);
  for (const [k, v] of Object.entries(from.ranked ?? {})) (into.ranked ??= {})[k] = addArrays(into.ranked[k] ?? [], v);
  for (const [k, c] of Object.entries(from.clears ?? {})) (into.clears ??= {})[k] = addClears(into.clears[k], c);
  for (const [tier, t] of Object.entries(from.totals)) into.totals[tier] = addTierTotals(into.totals[tier], t);
  return into;
}

export function addArrays(a: number[], b: number[]): number[] {
  return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] ?? 0) + (b[i] ?? 0));
}

export function addTierTotals(a: Partial<TierTotals> | undefined, b: Partial<TierTotals>): TierTotals {
  const bans = { ...a?.bans };
  for (const [c, n] of Object.entries(b.bans ?? {})) bans[c] = (bans[c] ?? 0) + n;
  return { matches: (a?.matches ?? 0) + (b.matches ?? 0), banMatches: (a?.banMatches ?? 0) + (b.banMatches ?? 0), bans };
}

/** Compact per-match summary for the player page (all 10 players, a few KB). */
export interface CompactMatch {
  id: string;
  queue: number;
  start: number;
  duration: number;
  patch: string | null;
  parts: {
    puuid: string;
    name: string;
    tag: string;
    champ: number;
    role: string;
    team: number;
    win: boolean;
    k: number; d: number; a: number;
    cs: number;
    gold: number;
    dmg: number;
    vision: number;
    level: number;
    items: number[]; // 7 slots incl. trinket, 0 = empty
    keystone: number | null;
    sub: number | null; // secondary rune tree
    spells: [number, number];
  }[];
}

export function compactMatch(m: MatchDto): CompactMatch {
  const i = m.info;
  return {
    id: m.metadata.matchId,
    queue: i.queueId,
    start: i.gameStartTimestamp ?? i.gameCreation ?? 0,
    duration: i.gameDuration,
    patch: patchOf(i.gameVersion),
    parts: i.participants.map((p) => ({
      puuid: p.puuid,
      name: p.riotIdGameName ?? "",
      tag: p.riotIdTagline ?? "",
      champ: p.championId,
      role: p.teamPosition,
      team: p.teamId,
      win: p.win,
      k: p.kills, d: p.deaths, a: p.assists,
      cs: p.totalMinionsKilled + p.neutralMinionsKilled,
      gold: p.goldEarned,
      dmg: p.totalDamageDealtToChampions,
      vision: p.visionScore,
      level: p.champLevel,
      items: [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.item6],
      keystone: keystoneOf(p),
      sub: p.perks?.styles?.[1]?.style ?? null,
      spells: [p.summoner1Id, p.summoner2Id],
    })),
  };
}
