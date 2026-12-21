// Skill order and item builds from match timelines. Pure functions, no I/O.
import type { TimelineDto } from "./clear";

/** Which items count as finished, and what items are made from, from Data Dragon's item.json. */
export interface ItemInfo { done: Set<number>; boots: Set<number>; basic: Set<number>; from: Map<number, number[]> }

interface DDItem { gold?: { total: number; purchasable: boolean }; into?: string[]; from?: string[]; tags?: string[]; maps?: Record<string, boolean>; inStore?: boolean }

export function itemInfo(data: Record<string, DDItem>): ItemInfo {
  const buyable = (it: DDItem | undefined) => !!it?.gold?.purchasable && it.maps?.["11"] !== false && it.inStore !== false;
  // An item made only from ones the shop doesn't sell is a quest's reward, like the support item's last step
  // (Bounty of Worlds into Celestial Opposition and the others): finished, though it shows a 400 gold total.
  const upgrade = (it: DDItem) => !!it.from?.length && it.from.every((x) => data[x] && !buyable(data[x]));
  const done = new Set<number>(), boots = new Set<number>(), basic = new Set<number>(), from = new Map<number, number[]>();
  for (const [id, it] of Object.entries(data)) {
    if (it.from?.length) from.set(Number(id), it.from.map(Number));
    // Also the boots Magical Footwear gives, which can't be bought.
    if (it.tags?.includes("Boots") && (it.gold?.total ?? 0) < 900 && it.maps?.["11"] !== false) basic.add(Number(id));
    if (!buyable(it)) continue;
    if (it.tags?.includes("Boots")) {
      if (it.gold!.total >= 900) boots.add(Number(id));
    } else if ((it.gold!.total >= 2000 || upgrade(it)) && !it.into?.some((x) => buyable(data[x]))) {
      done.add(Number(id));
    }
  }
  return { done, boots, basic, from };
}

export interface Build {
  path: number[]; // up to six finished items, in the order they were completed; boots count once
  times: number[]; // seconds into the game each item of path was finished
  parts: { item: number; parts: number[] }[]; // the first three items that aren't boots, with the components held for each, in the order bought
  basicBoots: When | null; // plain boots, bought or from Magical Footwear
  boots: When | null; // finished boots
  start: number[]; // bought before 1:15
  levels: string; // "QWEQQR...", one letter per skill point, up to 18
  trinket: Trinket;
  max: string | null; // "QEW": the order basic skills were maxed
}

/** The trinket held at the start, and the first other one taken and when (seconds), if any. */
export interface Trinket { start: number | null; swap: number | null; at: number }

/** Stealth Ward, Farsight Alteration, Oracle Lens, and Fiddlesticks' Scarecrow Effigy. Swapping is logged as a purchase. */
const STEALTH_WARD = 3340, EFFIGY = 3330;
export const TRINKETS = new Set([STEALTH_WARD, 3363, 3364, EFFIGY]);

/** Minutes into the game, and how many items that aren't boots were finished by then. */
export interface When { min: number; items: number }

const PARTS_OF = 3; // later items are mostly bought at once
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
  const path: number[] = [], times: number[] = [], parts: Build["parts"] = [];
  const trinket: Trinket = { start: null, swap: null, at: 0 };
  const held: number[] = []; // in the order bought
  let basicBoots: When | null = null, boots: When | null = null;
  for (const { item, sold, at } of bought) {
    if (sold) {
      const i = held.indexOf(item);
      if (i >= 0) held.splice(i, 1);
      continue;
    }
    if (TRINKETS.has(item)) {
      // The starting ward isn't always logged; Fiddlesticks' effigy replaces it on its own.
      if (at <= START_MS) trinket.start = item;
      else if (trinket.swap === null && item !== (trinket.start ?? STEALTH_WARD) && item !== EFFIGY) [trinket.swap, trinket.at] = [item, Math.round(at / 1000)];
      continue;
    }
    const when = { min: Math.floor(at / 60_000), items: path.filter((x) => !items.boots.has(x)).length };
    const used = useParts(item, held, items.from);
    held.push(item);
    if (items.basic.has(item)) basicBoots ??= when;
    if (items.boots.has(item)) {
      if (boots) continue;
      boots = when;
    } else if (!items.done.has(item) || path.includes(item)) {
      continue;
    } else if (parts.length < PARTS_OF) {
      parts.push({ item, parts: used });
    }
    if (path.length < 6) {
      path.push(item);
      times.push(Math.round(at / 1000));
    }
  }
  const start = bought.filter((b) => !b.sold && b.at <= START_MS).map((b) => b.item).sort((a, b) => a - b);
  return { path, times, parts, basicBoots, boots, start, levels, trinket, max: maxOrder(levels) };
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
