// Skill order and item builds from match timelines. Pure functions, no I/O.
import type { TimelineDto } from "./clear";

/** Which items count as finished, from Data Dragon's item.json. */
export interface ItemInfo { done: Set<number>; boots: Set<number> }

interface DDItem { gold?: { total: number; purchasable: boolean }; into?: string[]; tags?: string[]; maps?: Record<string, boolean>; inStore?: boolean }

export function itemInfo(data: Record<string, DDItem>): ItemInfo {
  const buyable = (it: DDItem | undefined) => !!it?.gold?.purchasable && it.maps?.["11"] !== false && it.inStore !== false;
  const done = new Set<number>(), boots = new Set<number>();
  for (const [id, it] of Object.entries(data)) {
    if (!buyable(it)) continue;
    if (it.tags?.includes("Boots")) {
      if (it.gold!.total >= 900) boots.add(Number(id));
    } else if (it.gold!.total >= 2000 && !it.into?.some((x) => buyable(data[x]))) {
      done.add(Number(id));
    }
  }
  return { done, boots };
}

export interface Build {
  path: number[]; // up to six finished items, in the order they were completed; boots count once
  start: number[]; // bought before 1:15
  levels: string; // "QWEQQR...", one letter per skill point, up to 18
  max: string | null; // "QEW": the order basic skills were maxed
}

const SKILLS = "QWER";
const START_MS = 75_000;

export function buildOf(t: TimelineDto, id: number, items: ItemInfo): Build {
  const bought: { item: number; at: number }[] = [];
  let levels = "";
  for (const e of t.info.frames.flatMap((f) => f.events ?? [])) {
    if (e.participantId !== id) continue;
    if (e.type === "ITEM_PURCHASED" && e.itemId) {
      bought.push({ item: e.itemId, at: e.timestamp });
    } else if (e.type === "ITEM_UNDO" && e.beforeId) {
      // Undoing a purchase: beforeId is the item that went back. (Undoing a sale has beforeId 0.)
      const i = bought.map((b) => b.item).lastIndexOf(e.beforeId);
      if (i >= 0) bought.splice(i, 1);
    } else if (e.type === "SKILL_LEVEL_UP" && e.levelUpType !== "EVOLVE" && e.skillSlot && e.skillSlot <= 4 && levels.length < 18) {
      levels += SKILLS[e.skillSlot - 1];
    }
  }
  const path: number[] = [];
  let hasBoots = false;
  for (const { item } of bought) {
    if (path.length === 6) break;
    if (items.boots.has(item)) {
      if (!hasBoots) path.push(item);
      hasBoots = true;
    } else if (items.done.has(item) && !path.includes(item)) {
      path.push(item);
    }
  }
  const start = bought.filter((b) => b.at <= START_MS).map((b) => b.item).sort((a, b) => a - b);
  return { path, start, levels, max: maxOrder(levels) };
}

/** The order Q, W and E were maxed. Unfinished ones are ranked by points; null if that's a tie or none was maxed. */
export function maxOrder(levels: string): string | null {
  const points: Record<string, number> = { Q: 0, W: 0, E: 0 };
  const done: string[] = [];
  for (const s of levels) {
    if (!(s in points)) continue;
    if (++points[s] === 5) done.push(s);
  }
  if (!done.length) return null;
  const rest = ["Q", "W", "E"].filter((s) => !done.includes(s)).sort((a, b) => points[b] - points[a]);
  if (rest.length === 2 && points[rest[0]] === points[rest[1]]) return null;
  return [...done, ...rest].join("");
}
