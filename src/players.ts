// How well a player knows the champion they're on, so pages can show only what experienced or winning players do.
// Players are graded on their record before the game at hand. Grading them on the games being shown would pick
// the lucky ones and make everything they build look good.

/** Games on the champion before this one: the steps a page can ask for. */
export const EXPERIENCE = [5, 10, 25, 50, 100] as const;
/** Win rates over them a page can ask for (the band a player is in is how many they reach). */
export const WIN_STEPS = [0.5, 0.55, 0.6] as const;
/** Win rate that counts as winning when trimming rare builds, and the old "w" filter. */
export const WINNING = 0.55;
const FORGET_DAYS = 60; // players not seen for this long are dropped
const ID_CHARS = 14; // of 78; plenty to tell a few thousand players apart

/** By player: [day last seen, champion, games, wins, champion, games, wins, ...] */
export type Records = Record<string, number[]>;

const idOf = (puuid: string) => puuid.slice(0, ID_CHARS);

function find(rec: number[], champ: number) {
  for (let i = 1; i < rec.length; i += 3) if (rec[i] === champ) return i;
  return -1;
}

/**
 * A player's group: 0 under 5 known games, else 10 + 4 * (experience step - 1) + win band, so 10 to 29.
 * Groups 1 to 6 are the older grading (from before 2026-12-20), still stored: 1, 2 = 10+ games; 3, 4 = 25+; 5, 6 = 50+,
 * the even one of each pair 55%+ wins.
 */
export function groupOf(records: Records, puuid: string, champ: number): number {
  const rec = records[idOf(puuid)];
  const i = rec ? find(rec, champ) : -1;
  if (i < 0) return 0;
  const [games, wins] = [rec[i + 1], rec[i + 2]];
  const level = EXPERIENCE.filter((n) => games >= n).length;
  if (!level) return 0;
  const band = WIN_STEPS.filter((w) => wins / games >= w - 1e-9).length;
  return 10 + (level - 1) * 4 + band;
}

/** What every player in a group is sure to have: at least these games and this win rate. */
function floorOf(group: number): [games: number, winRate: number] {
  if (group >= 10) return [EXPERIENCE[(group - 10) >> 2], [0, ...WIN_STEPS][(group - 10) & 3]];
  if (group >= 1) return [[10, 25, 50][Math.ceil(group / 2) - 1], group % 2 === 0 ? WINNING : 0];
  return [0, 0];
}
const GROUPS = [0, 1, 2, 3, 4, 5, 6, ...Array.from({ length: 20 }, (_, i) => 10 + i)];
export const isExperienced = (group: number) => floorOf(group)[0] >= 10;
export const isWinning = (group: number) => floorOf(group)[1] >= WINNING;

export function addGame(records: Records, puuid: string, champ: number, win: boolean, day: number) {
  const rec = (records[idOf(puuid)] ??= [day]);
  rec[0] = Math.max(rec[0], day);
  const i = find(rec, champ);
  if (i < 0) rec.push(champ, 1, win ? 1 : 0);
  else {
    rec[i + 1]++;
    if (win) rec[i + 2]++;
  }
}

export function forget(records: Records, today: number) {
  for (const [id, rec] of Object.entries(records)) if (today - rec[0] > FORGET_DAYS) delete records[id];
}

/** Rank and group together, as stored: "MASTER" or "MASTER:3". */
export const tierKey = (tier: string, group: number) => (group ? `${tier}:${group}` : tier);
export function tierParts(key: string): [tier: string, group: number] {
  const [tier, group] = key.split(":");
  return [tier, Number(group ?? 0)];
}

/**
 * The page's filter: "all", or "g" + games ("g25"), optionally with "w" + win rate ("g25w60"); a bare "w" is 55%.
 * A group counts only if all its players qualify, so the older groups are used where they fit and left out where they
 * don't (100+ games, 50% or 60% wins). null if unknown.
 */
export function groupsFor(filter: string): number[] | null {
  if (filter === "all") return GROUPS;
  const m = filter.match(/^g(\d+)(?:w(\d*))?$/);
  if (!m) return null;
  const games = Number(m[1]), win = m[2] === undefined ? 0 : m[2] === "" ? WINNING : Number(m[2]) / 100;
  if (!(EXPERIENCE as readonly number[]).includes(games) || (win && !WIN_STEPS.some((w) => Math.abs(w - win) < 1e-9))) return null;
  return GROUPS.filter((g) => { const [n, w] = floorOf(g); return n >= games && w >= win - 1e-9; });
}
