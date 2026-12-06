// Jungle first-clear times and first paths from match timelines. Pure functions, no I/O.
//
// Riot doesn't record when a camp dies. It does timestamp level-ups to the millisecond, and a full clear ends at
// level 4. Events have to show nothing else happened by then, and the once-a-minute snapshots have to confirm that the
// level came from camps.

export interface TimelineDto {
  info: {
    participants?: { participantId: number; puuid: string }[];
    frames: {
      timestamp: number;
      participantFrames: Record<string, {
        participantId: number;
        jungleMinionsKilled: number;
        minionsKilled: number;
        position?: { x: number; y: number };
        xp?: number;
        totalGold?: number;
        timeEnemySpentControlled?: number;
        damageStats?: { totalDamageDoneToChampions?: number; totalDamageTaken?: number };
      }>;
      events: {
        type: string;
        timestamp: number;
        participantId?: number;
        level?: number;
        killerId?: number;
        victimId?: number;
        assistingParticipantIds?: number[];
        itemId?: number;
        beforeId?: number;
        afterId?: number;
        skillSlot?: number;
        levelUpType?: string;
      }[];
    }[];
  };
}

export type Start = "red" | "blue" | "other";
export interface Clear { sec: number; start: Start }

const FULL_CLEAR_CS = 24; // six camps, 4 CS each
const SHOP_FROM_MS = 90_000; // earlier purchases are from before leaving base
const LATEST_MS = 240_000;
const EARLIEST_MS = 100_000; // sooner than any real clear
const MIN_LEVEL_GAP_MS = 15_000; // level 3 to 4 takes three camps
const MAX_CHAMP_DAMAGE = 150; // a stray hit while walking past is fine, a fight isn't
const MAX_XP_PER_CS = 65; // six camps are just enough for level 4: about 48 XP per CS. More came from somewhere else.
const NEAR = 2_200; // map units from a camp; the map is about 14,800 wide

// Approximate camp positions on Summoner's Rift: [team whose jungle it is, buff side, x, y].
const CAMPS: [number, "red" | "blue", number, number][] = [
  [100, "blue", 3820, 7900], [100, "blue", 2110, 8450], [100, "blue", 3780, 6440],
  [100, "red", 7770, 4020], [100, "red", 6940, 5420], [100, "red", 8480, 2700],
  [200, "blue", 11130, 6990], [200, "blue", 12700, 6440], [200, "blue", 11010, 8390],
  [200, "red", 7070, 10840], [200, "red", 7990, 9470], [200, "red", 6320, 12150],
];

/** The half of a jungle a position is in, or null when it isn't near a camp. */
function jungleAt(pos: { x: number; y: number } | undefined): { team: number; side: "red" | "blue" } | null {
  if (!pos) return null;
  let best: (typeof CAMPS)[number] | null = null;
  let bestDist = NEAR;
  for (const c of CAMPS) {
    const d = Math.hypot(pos.x - c[2], pos.y - c[3]);
    if (d < bestDist) { best = c; bestDist = d; }
  }
  return best && { team: best[0], side: best[1] };
}

/** Which half of their own jungle a player was in at the one-minute snapshot. */
export function startSide(pos: { x: number; y: number } | undefined, team: number): Start {
  const at = jungleAt(pos);
  return at?.team === team ? at.side : "other"; // in the enemy jungle, or not near a camp
}

/** A jungler's clean full clear, or null if they didn't do one. sec is whole seconds on the game clock. */
export function firstClear(t: TimelineDto, puuid: string, team: number): Clear | null {
  const id = t.info.participants?.find((p) => p.puuid === puuid)?.participantId;
  if (!id) return null;
  const events = t.info.frames.flatMap((f) => f.events ?? []);
  const at = events.find((e) => e.type === "LEVEL_UP" && e.participantId === id && e.level === 4)?.timestamp;
  if (at === undefined || at < EARLIEST_MS || at > LATEST_MS) return null;

  // A kill, assist or death means XP from elsewhere or an interrupted clear.
  const fought = (from: number, to: number) => events.some(
    (e) => e.type === "CHAMPION_KILL" && e.timestamp > from && e.timestamp <= to &&
      (e.killerId === id || e.victimId === id || e.assistingParticipantIds?.includes(id)),
  );
  if (fought(-1, at)) return null;
  // So does shopping after leaving base, or two levels in quick succession.
  if (events.some((e) => e.type === "ITEM_PURCHASED" && e.participantId === id && e.timestamp >= SHOP_FROM_MS && e.timestamp <= at)) return null;
  const level3 = events.find((e) => e.type === "LEVEL_UP" && e.participantId === id && e.level === 3)?.timestamp;
  if (level3 !== undefined && at - level3 < MIN_LEVEL_GAP_MS) return null;

  // On the way: among the camps at every minute mark, without hitting champions.
  for (const f of t.info.frames) {
    if (f.timestamp < SHOP_FROM_MS || f.timestamp >= at) continue;
    const me = f.participantFrames[String(id)];
    if (!me || (me.position && !jungleAt(me.position))) return null;
    if ((me.damageStats?.totalDamageDoneToChampions ?? 0) > MAX_CHAMP_DAMAGE) return null;
  }

  const frame = t.info.frames.find((f) => f.timestamp >= at);
  const next = frame?.participantFrames[String(id)];
  if (!next || next.jungleMinionsKilled < FULL_CLEAR_CS || next.minionsKilled > 0) return null;
  // Also catches experience from standing in a lane without taking minions.
  if (next.xp !== undefined && next.xp > next.jungleMinionsKilled * MAX_XP_PER_CS && !fought(at, frame!.timestamp)) return null;

  const minute = t.info.frames.find((f) => f.timestamp >= 59_000 && f.timestamp < 90_000)?.participantFrames[String(id)];
  return { sec: Math.floor(at / 1000), start: startSide(minute?.position, team) };
}

/** What ended the first clear, whichever came first. The number is camps cleared by then: up to 3 (one side), or more. */
export type PathEnd = "full" | "recall3" | "recall6" | "fight3" | "fight6" | "invade" | "other";
export type PathStart = Start | "enemy";

const PATH_MS = 270_000; // recalls and fights up to 4:30 count

/**
 * A jungler's first path as "start|end", or null when they can't be followed. Recalls (the first purchase) and fights
 * have exact times. Invades only show if the player is in the enemy jungle at a minute mark, so they are undercounted.
 * Camps come from the minute marks too, and can be off by one.
 */
export function firstPath(t: TimelineDto, puuid: string, team: number): `${PathStart}|${PathEnd}` | null {
  const id = t.info.participants?.find((p) => p.puuid === puuid)?.participantId;
  if (!id) return null;
  const frames = t.info.frames.map((f) => ({ at: f.timestamp, me: f.participantFrames[String(id)] })).filter((f) => f.me);
  const minute = frames.find((f) => f.at >= 59_000 && f.at < 90_000);
  if (!minute) return null;
  const begin = jungleAt(minute.me.position);
  const start: PathStart = !begin ? "other" : begin.team === team ? begin.side : "enemy";

  const camps = (at: number) => {
    const before = frames.filter((f) => f.at <= at).pop(), after = frames.find((f) => f.at >= at);
    // Shortly before a minute mark, the mark is right. Earlier than that, camps taken since would count too.
    const f = after && (after.at - at <= 30_000 || !before) ? after : before;
    return Math.floor((f?.me.jungleMinionsKilled ?? 0) / 4);
  };
  const size = (at: number) => (camps(at) <= 3 ? 3 : 6);

  const ends: [at: number, end: PathEnd][] = [];
  const clear = firstClear(t, puuid, team);
  const cleared = clear ? clear.sec * 1000 : frames.find((f) => f.at <= LATEST_MS + 1_000 && f.me.jungleMinionsKilled >= FULL_CLEAR_CS)?.at;
  if (cleared !== undefined) ends.push([cleared, "full"]);
  for (const e of t.info.frames.flatMap((f) => f.events ?? [])) {
    if (e.timestamp > PATH_MS) continue;
    if (e.type === "ITEM_PURCHASED" && e.participantId === id && e.timestamp >= SHOP_FROM_MS) {
      ends.push([e.timestamp, size(e.timestamp) === 3 ? "recall3" : "recall6"]);
    } else if (e.type === "CHAMPION_KILL" && (e.killerId === id || e.victimId === id || e.assistingParticipantIds?.includes(id))) {
      ends.push([e.timestamp, size(e.timestamp) === 3 ? "fight3" : "fight6"]);
    }
  }
  for (const f of frames) {
    if (f.at <= minute.at || f.at > 185_000) continue;
    const at = jungleAt(f.me.position);
    // For someone who started over there it says nothing new.
    if (at && at.team !== team && start !== "enemy") ends.push([f.at, "invade"]);
  }
  ends.sort((a, b) => a[0] - b[0]);
  return `${start}|${ends[0]?.[1] ?? "other"}`;
}

/** Window length and how many windows rateWindows records: 0-3, 3-6, ... 33-36 minutes. */
export const RATE_MINUTES = 3;
export const RATE_WINDOWS = 12;
/** What rateWindows records, by key: gold, CS, damage to champions, damage taken, enemy time controlled (raw). */
const RATES: Record<string, (f: TimelineDto["info"]["frames"][number]["participantFrames"][string]) => number | undefined> = {
  g: (f) => f.totalGold,
  c: (f) => f.minionsKilled + f.jungleMinionsKilled,
  d: (f) => f.damageStats?.totalDamageDoneToChampions,
  t: (f) => f.damageStats?.totalDamageTaken,
  x: (f) => f.timeEnemySpentControlled,
};

/**
 * How much of each RATES value a player gained in each 3-minute window of the game: ["key|start minute", gained].
 * A window counts only when the game reached its end (a frame at that minute). Empty when the player isn't in it.
 */
export function rateWindows(t: TimelineDto, puuid: string): [string, number][] {
  const id = t.info.participants?.find((p) => p.puuid === puuid)?.participantId;
  if (!id) return [];
  const at = new Map<number, TimelineDto["info"]["frames"][number]["participantFrames"][string]>();
  for (const f of t.info.frames) {
    const minute = Math.round(f.timestamp / 60_000), me = f.participantFrames[String(id)];
    if (me && !at.has(minute)) at.set(minute, me);
  }
  const out: [string, number][] = [];
  for (let w = 0; w < RATE_WINDOWS; w++) {
    const from = at.get(w * RATE_MINUTES), to = at.get((w + 1) * RATE_MINUTES);
    if (!from || !to) continue;
    for (const [key, get] of Object.entries(RATES)) {
      const a = get(from), b = get(to);
      if (a !== undefined && b !== undefined) out.push([`${key}|${w * RATE_MINUTES}`, b - a]);
    }
  }
  return out;
}

/** The last whole minute goldTimes records. */
export const GOLD_MINUTES = 35;

/**
 * A player's gold earned so far (the timeline's totalGold, starting 500 included) at each whole minute, 1 to
 * GOLD_MINUTES: [minute, gold]. Empty when the player isn't in the timeline.
 */
export function goldTimes(t: TimelineDto, puuid: string): [number, number][] {
  const id = t.info.participants?.find((p) => p.puuid === puuid)?.participantId;
  if (!id) return [];
  const seen = new Map<number, number>();
  for (const f of t.info.frames) {
    const minute = Math.round(f.timestamp / 60_000), gold = f.participantFrames[String(id)]?.totalGold;
    if (minute < 1 || minute > GOLD_MINUTES || gold === undefined || seen.has(minute)) continue;
    seen.set(minute, gold);
  }
  return [...seen].sort((a, b) => a[0] - b[0]);
}

/**
 * When a player reached each level, in whole seconds, from the timeline's LEVEL_UP events: [level, seconds] for levels
 * 2 to 18, first time each. Empty when the player isn't in the timeline.
 */
export function levelTimes(t: TimelineDto, puuid: string): [number, number][] {
  const id = t.info.participants?.find((p) => p.puuid === puuid)?.participantId;
  if (!id) return [];
  const seen = new Map<number, number>();
  for (const e of t.info.frames.flatMap((f) => f.events ?? [])) {
    if (e.type !== "LEVEL_UP" || e.participantId !== id || !e.level || e.level < 2 || e.level > 18 || seen.has(e.level)) continue;
    seen.set(e.level, Math.round(e.timestamp / 1000));
  }
  return [...seen].sort((a, b) => a[0] - b[0]);
}

/** How many shops recallTimes records. */
export const RECALL_COUNT = 10;
/** Purchases further apart than this are separate trips to the shop. */
const SHOP_GAP_MS = 45_000;

/**
 * When a player went back to shop, in whole seconds: [nth shop, seconds of its first purchase] for shops 1 to
 * RECALL_COUNT, from the timeline's ITEM_PURCHASED events after SHOP_FROM_MS (earlier ones are the starting items).
 * Purchases within SHOP_GAP_MS of the one before are the same trip; a shop after dying counts too. Empty when the
 * player isn't in the timeline.
 */
export function recallTimes(t: TimelineDto, puuid: string): [number, number][] {
  const id = t.info.participants?.find((p) => p.puuid === puuid)?.participantId;
  if (!id) return [];
  const bought = t.info.frames.flatMap((f) => f.events ?? [])
    .filter((e) => e.type === "ITEM_PURCHASED" && e.participantId === id && e.timestamp >= SHOP_FROM_MS)
    .map((e) => e.timestamp).sort((a, b) => a - b);
  const shops: [number, number][] = [];
  let last = -Infinity;
  for (const at of bought) {
    if (at - last > SHOP_GAP_MS) {
      if (shops.length === RECALL_COUNT) break;
      shops.push([shops.length + 1, Math.round(at / 1000)]);
    }
    last = at;
  }
  return shops;
}
