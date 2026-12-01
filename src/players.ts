// How well a player knows the champion they're on, so pages can show only what experienced or winning players do.
// Players are graded on their record before the game at hand. Grading them on the games being shown would pick
// the lucky ones and make everything they build look good.

/** Games on the champion before this one. */
export const EXPERIENCE = [10, 25, 50] as const;
/** Win rate over them that counts as winning. */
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

/** 0 = fewer than 10 known games; then 1, 2 = 10+; 3, 4 = 25+; 5, 6 = 50+, the even one of each pair winning. */
export function groupOf(records: Records, puuid: string, champ: number): number {
  const rec = records[idOf(puuid)];
  const i = rec ? find(rec, champ) : -1;
  if (i < 0) return 0;
  const [games, wins] = [rec[i + 1], rec[i + 2]];
  const level = EXPERIENCE.filter((n) => games >= n).length;
  return level && level * 2 - 1 + (wins / games >= WINNING ? 1 : 0);
}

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

/** The page's filter: "all", "g10", "g25", "g50", and with "w" only those winning. null if unknown. */
export function groupsFor(filter: string): number[] | null {
  if (filter === "all") return [0, 1, 2, 3, 4, 5, 6];
  const m = filter.match(/^g(\d+)(w?)$/);
  const level = m ? EXPERIENCE.findIndex((n) => n === Number(m[1])) + 1 : 0;
  if (!m || !level) return null;
  return [1, 2, 3, 4, 5, 6].filter((g) => Math.ceil(g / 2) >= level && (!m[2] || g % 2 === 0));
}
