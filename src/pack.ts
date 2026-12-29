// How a champion's numbers are stored: one row per patch and champion, covering every server and rank.
// Each role lists its detail keys (items, runes, matchups...) once, with games and wins per cell, where a cell is
// one server, rank and player group (players.ts). So pages can still be filtered by either, and no key is stored 18 times.
// Only imports that run without a build, so scripts/sample-data.mjs can run this file as it is.

import { isExperienced, isWinning, tierParts } from "./players.ts";
import type { Cell, ChampData, Detail, Pair } from "./stats";

/** [cell, games, wins, cell, games, wins, ...] */
type Flat = number[];
interface Role {
  cells: number[][]; // [cell, games, wins, METRICS...]; games from before metrics existed stop after wins
  d: Record<string, Record<string, Flat>>; // by split, then key
}
export interface Packed {
  cells: string[]; // "platform|TIER" or "platform|TIER:group"; a cell is its position in this list
  roles: Record<string, Role>;
}

export const emptyPacked = (): Packed => ({ cells: [], roles: {} });

function cellIndex(p: Packed, platform: string, tier: string): number {
  const name = `${platform}|${tier}`;
  const i = p.cells.indexOf(name);
  return i >= 0 ? i : p.cells.push(name) - 1;
}

/** Add one server's numbers for the champion (mutates and returns p). */
export function addToPacked(p: Packed, platform: string, data: ChampData): Packed {
  for (const [key, cell] of Object.entries(data)) {
    const [roleName, tier] = key.split("|");
    const c = cellIndex(p, platform, tier);
    const role = (p.roles[roleName] ??= { cells: [], d: {} });
    const numbers = [cell.g, cell.w, ...(cell.m ?? [])];
    const line = role.cells.find((l) => l[0] === c);
    if (line) numbers.forEach((n, i) => (line[i + 1] = (line[i + 1] ?? 0) + n));
    else role.cells.push([c, ...numbers]);
    for (const [split, rec] of Object.entries(cell.d)) {
      const into = (role.d[split] ??= {});
      for (const [k, [g, w]] of Object.entries(rec)) addPair((into[k] ??= []), c, g, w);
    }
  }
  return p;
}

function addPair(flat: Flat, cell: number, games: number, wins: number) {
  for (let i = 0; i < flat.length; i += 3) {
    if (flat[i] !== cell) continue;
    flat[i + 1] += games;
    flat[i + 2] += wins;
    return;
  }
  flat.push(cell, games, wins);
}

/** Each role's numbers added up over the chosen cells. Roles with none of them are left out. */
export function readPacked(p: Packed, wanted: (platform: string, tier: string) => boolean): Record<string, Cell> {
  const on = p.cells.map((name) => wanted(...(name.split("|") as [string, string])));
  const out: Record<string, Cell> = {};
  for (const [name, role] of Object.entries(p.roles)) {
    const lines = role.cells.filter((l) => on[l[0]]);
    if (!lines.length) continue;
    const sum: number[] = [];
    for (const line of lines) for (let i = 1; i < line.length; i++) sum[i - 1] = (sum[i - 1] ?? 0) + line[i];
    const [g, w, ...m] = sum;
    const d: Record<string, Record<string, Pair>> = {};
    for (const [split, rec] of Object.entries(role.d)) {
      const to: Record<string, Pair> = (d[split] = {});
      for (const [k, flat] of Object.entries(rec)) {
        for (let i = 0; i < flat.length; i += 3) {
          if (!on[flat[i]]) continue;
          const pair = (to[k] ??= [0, 0]);
          pair[0] += flat[i + 1];
          pair[1] += flat[i + 2];
        }
      }
    }
    out[name] = { g, w, m, d: d as Partial<Detail> };
  }
  return out;
}

/** Splits that would otherwise grow with every game, and how many entries each cell may hold on to. */
const KEEP = { path: 400, cmp: 120, bt: 120, pg: 40, st: 20, tm: 150, bs: 40, bx: 40, bl: 300 };
/** Splits saved as [sum, games] rather than [games, wins]. */
const SUMS = new Set(["tm"]);

/**
 * Drop the rarest entries. An entry stays while it is among the most common in any one server and rank, among
 * experienced players, or among winning ones, and then keeps its numbers for all of them. So a small server's builds
 * are never crowded out by a big server's, nor good players' builds by everyone else's.
 * A path is never more common than its beginning, and ties go to the shorter one, so a kept path's beginning is kept too.
 */
export function trimPacked(p: Packed): Packed {
  const lists: string[] = [];
  const listsOf = p.cells.map((name) => {
    const [platform, tier] = name.split("|"), [rank, group] = tierParts(tier);
    return [`${platform}|${rank}`, ...(isExperienced(group) ? ["experienced"] : []), ...(isWinning(group) ? ["winning"] : [])].map((x) => {
      const i = lists.indexOf(x);
      return i >= 0 ? i : lists.push(x) - 1;
    });
  });
  for (const role of Object.values(p.roles)) {
    for (const [split, max] of Object.entries(KEEP)) {
      const rec = role.d[split];
      if (!rec || Object.keys(rec).length <= max) continue;
      const byList: { key: string; games: number; depth: number }[][] = lists.map(() => []);
      for (const [key, flat] of Object.entries(rec)) {
        const depth = key.split(">").length;
        const games: number[] = [];
        const n = SUMS.has(split) ? 2 : 1;
        for (let i = 0; i < flat.length; i += 3) for (const l of listsOf[flat[i]]) games[l] = (games[l] ?? 0) + flat[i + n];
        games.forEach((g, l) => byList[l].push({ key, games: g, depth }));
      }
      const kept = new Set<string>();
      for (const list of byList) {
        if (list.length > max) list.sort((a, b) => b.games - a.games || a.depth - b.depth);
        for (const x of list.slice(0, max)) kept.add(x.key);
      }
      role.d[split] = Object.fromEntries(Object.entries(rec).filter(([key]) => kept.has(key)));
    }
  }
  return p;
}

// ---------- saved form: gzip-compressed JSON as base64 text ----------
// D1 sends a BLOB parameter as a JSON list of numbers, about 3.6 characters a byte; base64 takes 1.33.

/** Item paths as a tree, so shared beginnings are stored once: [numbers, item, node, item, node, ...]. */
type Tree = (Flat | number | Tree)[];

function toTrees(paths: Record<string, Flat>): Record<string, Tree> {
  const roots: Record<string, Tree> = {};
  const nodes = new Map<string, Tree>();
  for (const [key, flat] of Object.entries(paths)) {
    const [keystone, items] = key.split("|");
    let node = (roots[keystone] ??= [[]]);
    let at = `${keystone}|`;
    for (const item of items.split(">")) {
      at += `${item}>`;
      let next = nodes.get(at);
      if (!next) {
        nodes.set(at, (next = [[]]));
        node.push(Number(item), next);
      }
      node = next;
    }
    node[0] = flat;
  }
  return roots;
}

function fromTrees(roots: Record<string, Tree>): Record<string, Flat> {
  const out: Record<string, Flat> = {};
  const walk = (node: Tree, key: string, join: string) => {
    for (let i = 1; i < node.length; i += 2) {
      const child = node[i + 1] as Tree;
      const name = `${key}${join}${node[i]}`;
      if ((child[0] as Flat).length) out[name] = child[0] as Flat;
      walk(child, name, ">");
    }
  };
  for (const [keystone, root] of Object.entries(roots)) walk(root, keystone, "|");
  return out;
}

export async function zip(json: string): Promise<string> {
  const gz = new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(gz).arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

export async function unzip<T>(text: string): Promise<T> {
  const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
}

export function encodePacked(p: Packed): Promise<string> {
  const roles = Object.fromEntries(Object.entries(p.roles).map(([name, r]) =>
    [name, { c: r.cells, d: { ...r.d, ...(r.d.path && { path: toTrees(r.d.path) }) } }]));
  return zip(JSON.stringify({ cells: p.cells, roles }));
}

export async function decodePacked(text: string): Promise<Packed> {
  const saved = await unzip<{ cells: string[]; roles: Record<string, { c: number[][]; d: Record<string, unknown> }> }>(text);
  return {
    cells: saved.cells,
    roles: Object.fromEntries(Object.entries(saved.roles).map(([name, r]) => {
      const d = (r.d.path ? { ...r.d, path: fromTrees(r.d.path as Record<string, Tree>) } : r.d) as Role["d"];
      return [name, { cells: r.c, d }];
    })),
  };
}
