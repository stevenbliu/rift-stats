// Skill order and item builds from match timelines. Pure functions, no I/O.
import type { TimelineDto } from "./clear";

/** Which items count as finished, and what items are made from, from Data Dragon's item.json. */
export interface ItemInfo { done: Set<number>; boots: Set<number>; from: Map<number, number[]> }

interface DDItem { gold?: { total: number; purchasable: boolean }; into?: string[]; from?: string[]; tags?: string[]; maps?: Record<string, boolean>; inStore?: boolean }

export function itemInfo(data: Record<string, DDItem>): ItemInfo {
  const buyable = (it: DDItem | undefined) => !!it?.gold?.purchasable && it.maps?.["11"] !== false && it.inStore !== false;
  const done = new Set<number>(), boots = new Set<number>(), from = new Map<number, number[]>();
  for (const [id, it] of Object.entries(data)) {
    if (it.from?.length) from.set(Number(id), it.from.map(Number));
    if (!buyable(it)) continue;
    if (it.tags?.includes("Boots")) {
      if (it.gold!.total >= 900) boots.add(Number(id));
    } else if (it.gold!.total >= 2000 && !it.into?.some((x) => buyable(data[x]))) {
      done.add(Number(id));
    }
  }
  return { done, boots, from };
}

export interface Build {
  path: number[]; // up to six finished items, in the order they were completed; boots count once
  parts: number[][]; // for each item of the path, the components held for it, in the order they were bought
  start: number[]; // bought before 1:15
  levels: string; // "QWEQQR...", one letter per skill point, up to 18
  max: string | null; // "QEW": the order basic skills were maxed
}

const SKILLS = "QWER";
const START_MS = 75_000;

export function buildOf(t: TimelineDto, id: number, items: ItemInfo): Build {
  const bought: { item: number; at: number; sold?: true }[] = [];
  let levels = "";
  const undo = (match: (b: (typeof bought)[number]) => boolean) => {
    let i = bought.length - 1;
    while (i >= 0 && !match(bought[i])) i--;
    if (i >= 0) bought.splice(i, 1);
  };
  for (const e of t.info.frames.flatMap((f) => f.events ?? [])) {
    if (e.participantId !== id) continue;
    if (e.type === "ITEM_PURCHASED" && e.itemId) {
      bought.push({ item: e.itemId, at: e.timestamp });
    } else if (e.type === "ITEM_UNDO" && e.beforeId) {
      // Undoing a purchase: beforeId is the item that went back.
      undo((b) => b.item === e.beforeId && !b.sold);
    } else if (e.type === "ITEM_UNDO" && e.afterId) {
      // Undoing a sale: beforeId is 0 and afterId is the item that came back.
      undo((b) => b.item === e.afterId && !!b.sold);
    } else if (e.type === "ITEM_SOLD" && e.itemId) {
      bought.push({ item: e.itemId, at: e.timestamp, sold: true });
    } else if (e.type === "SKILL_LEVEL_UP" && e.levelUpType !== "EVOLVE" && e.skillSlot && e.skillSlot <= 4 && levels.length < 18) {
      levels += SKILLS[e.skillSlot - 1];
    }
  }
  const path: number[] = [], parts: number[][] = [];
  const held: number[] = []; // in the order bought
  let hasBoots = false;
  for (const { item, sold } of bought) {
    if (path.length === 6) break;
    if (sold) {
      const i = held.indexOf(item);
      if (i >= 0) held.splice(i, 1);
      continue;
    }
    const used = useParts(item, held, items.from);
    held.push(item);
    if (items.boots.has(item) ? hasBoots : !items.done.has(item) || path.includes(item)) continue;
    if (items.boots.has(item)) hasBoots = true;
    path.push(item);
    parts.push(used);
  }
  const start = bought.filter((b) => !b.sold && b.at <= START_MS).map((b) => b.item).sort((a, b) => a - b);
  return { path, parts, start, levels, max: maxOrder(levels) };
}

/** Take what an item is made from out of held, and return it in the order it was bought. */
function useParts(item: number, held: number[], from: ItemInfo["from"]): number[] {
  const at: number[] = [];
  const take = (id: number) => {
    for (const part of from.get(id) ?? []) {
      const i = held.findIndex((h, n) => h === part && !at.includes(n));
      if (i >= 0) at.push(i);
      else take(part); // not held whole; maybe some of its own parts are
    }
  };
  take(item);
  at.sort((a, b) => a - b);
  const used = at.map((i) => held[i]);
  for (const i of at.reverse()) held.splice(i, 1);
  return used;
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
