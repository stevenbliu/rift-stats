// Pure functions: turn Riot match JSON into stat rows and merge them into running totals.
// No I/O here, so it is easy to test.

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
}

export type Extracted = { patch: string; rows: Row[] } | { skip: string };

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
  visionScore: number;
  champLevel: number;
  summoner1Id: number;
  summoner2Id: number;
  item0: number; item1: number; item2: number; item3: number; item4: number; item5: number; item6: number;
  perks?: { styles?: { style: number; selections?: { perk: number }[] }[] };
}

export function itemsOf(p: ParticipantDto): number[] {
  const ids = [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5].filter((x) => x > 0);
  return [...new Set(ids)];
}

export function keystoneOf(p: ParticipantDto): number | null {
  return p.perks?.styles?.[0]?.selections?.[0]?.perk ?? null;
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
    });
  }
  return { patch, rows };
}

export type Pair = [games: number, wins: number];
export interface Detail {
  ks: Record<string, Pair>;
  it: Record<string, Pair>;
  vs: Record<string, Pair>;
}
export interface Totals {
  games: number;
  wins: number;
  detail: Detail;
}

export const emptyTotals = (): Totals => ({ games: 0, wins: 0, detail: { ks: {}, it: {}, vs: {} } });

export function parseDetail(json: string | null | undefined): Detail {
  try {
    const d = JSON.parse(json || "{}");
    return { ks: d.ks ?? {}, it: d.it ?? {}, vs: d.vs ?? {} };
  } catch {
    return { ks: {}, it: {}, vs: {} };
  }
}

function bump(rec: Record<string, Pair>, key: number, win: boolean) {
  const k = String(key);
  const cur = rec[k] ?? [0, 0];
  rec[k] = [cur[0] + 1, cur[1] + (win ? 1 : 0)];
}

/** Add one participant row to a champion+role running total (mutates and returns it). */
export function applyRow(t: Totals, row: Row): Totals {
  t.games += 1;
  if (row.win) t.wins += 1;
  if (row.keystone) bump(t.detail.ks, row.keystone, row.win);
  for (const item of row.items) bump(t.detail.it, item, row.win);
  if (row.opp) bump(t.detail.vs, row.opp, row.win);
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
  mergeRec(into.detail.ks, from.detail.ks);
  mergeRec(into.detail.it, from.detail.it);
  mergeRec(into.detail.vs, from.detail.vs);
  return into;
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
