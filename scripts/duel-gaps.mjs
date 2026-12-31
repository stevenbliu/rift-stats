// InvadeOrNot: the usual-opponents check on live data, headless, for several junglers at once. Read-only GETs to the live site.
// Games won can't grade the duels (docs/DUELS.md, 2026-12-31): always saying 50% beats the model. Use it to spot changes, not errors.
// Usage: node scripts/duel-gaps.mjs [ult setting 0-3] [Champion ...]   (default: Both ultimates; Lee Sin, Jarvan IV, Graves, Hecarim, Viego, Kha'Zix)
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url)), U = Number(process.argv[2] ?? 0);
const LIVE = "https://rift-stats.stevenbliu.workers.dev", Q = "tier=master_plus&patch=&server=all&players=all";
const realFetch = globalThis.fetch;
globalThis.fetch = async (u) => {
  u = String(u);
  if (u.startsWith("/data/")) { try { return new Response(readFileSync(`${root}/public${u}`)); } catch { return new Response("", { status: 404 }); } }
  return realFetch(u);
};
const imp = (f) => import(pathToFileURL(`${root}/public/${f}`).href);
const { gameData } = await imp("abilities.js");
const { bestOrders, duel, jungleBuild, levelMinutes, prepare } = await imp("duel.js");
const { COMBOS } = await imp("combos.js");
const { usualOpponents, modelShare } = await imp("invade.js");
const [items, runeFile] = await Promise.all(["items", "runes"].map(gameData));
const data = { items, runes: Object.fromEntries(runeFile.trees.flatMap((t) => t.slots.flat().map((r) => [r.id, r]))), shards: runeFile.shards };
const LEVELS = [2, 3, 4, 6, 8, 9, 11, 13, 16, 18], HEADS = [-5, -3, -1, 0, 1, 3, 5];
const ULTS = [[true, true], [true, false], [false, true], [false, false]];
const ids = Object.keys(COMBOS), keyToId = {}, sides = {};
for (const id of ids) { try { const c = await gameData(`champions/${id}`); keyToId[c.key] = id; } catch {} }
async function load(id) {
  if (sides[id]) return sides[id];
  const champ = await gameData(`champions/${id}`);
  const res = await (await realFetch(`${LIVE}/api/champion?id=${champ.key}&${Q}`)).json();
  return (sides[id] = { champ, row: res.roles?.find((r) => r.role === "JUNGLE") ?? null });
}
function compute(a, b) {
  const [ua, ub] = ULTS[U];
  return LEVELS.map((level) => {
    const ult = level >= 6;
    const [A, B] = bestOrders( // as the page does (invade.js compute): each side plays its best opening order
      prepare({ champ: a.champ, ...jungleBuild(a.row, level, data, a.champ), ult: ult && ua, conditions: COND }, data),
      prepare({ champ: b.champ, ...jungleBuild(b.row, level, data, b.champ), ult: ult && ub, conditions: COND }, data), data);
    return { level, cells: HEADS.map((head) => ({ head, ...duel(A, B, data, { head }) })) };
  });
}
// Proposed (not on the page): weight each table level by the minutes both sides spend at it, from reaching it to
// reaching the next table level (the last one runs to END), the two sides' level clocks averaged.
const COND = (process.env.COND ?? "").split(",").filter(Boolean); // conditions switched on for both sides (CONDITIONS in duel.js), e.g. COND=ferocity
const END = Number(process.env.END ?? 30); // minutes; END=15 counts only the jungle-duel phase
function timeWeighted(rows, a, b) {
  const ma = levelMinutes(a.row), mb = levelMinutes(b.row), at = (l) => (ma[l] + mb[l]) / 2;
  let s = 0, w = 0;
  rows.forEach((r, i) => {
    const t = Math.max(0, Math.min(END, i + 1 < rows.length ? at(rows[i + 1].level) : END) - at(r.level));
    s += t * modelShare([r]); w += t;
  });
  return w ? s / w : modelShare(rows);
}
const out = [];
const pick = process.argv.slice(3);
for (const self of pick.length ? pick : ["LeeSin", "JarvanIV", "Graves", "Hecarim", "Viego", "Khazix"]) {
  const a = await load(self);
  for (const o of usualOpponents(a.row, keyToId, self)) {
    const b = await load(o.id);
    if (!b.row) continue;
    const rows = compute(a, b), m = modelShare(rows), t = timeWeighted(rows, a, b), r = o.w / o.g;
    const even = rows.map((x) => { const c = x.cells.find((c) => c.head === 0); return `${x.level}${c.winner === 0 ? "A" : c.winner === 1 ? "B" : "="}`; }).join(" ");
    out.push({ a: self, b: o.id, g: o.g, real: r, model: m, gap: m - r, timed: t, tgap: t - r, even });
  }
}
out.sort((x, y) => Math.abs(y.gap) - Math.abs(x.gap));
const rms = (k) => Math.sqrt(out.reduce((s, x) => s + x[k] ** 2, 0) / out.length) * 100, toward = out.filter((x) => Math.abs(x.tgap) < Math.abs(x.gap)).length;
console.log(`pairs ${out.length}  rms gap equal ${rms("gap").toFixed(1)}  time-weighted ${rms("tgap").toFixed(1)}  closer with time ${toward}  always 50% ${(Math.sqrt(out.reduce((s, x) => s + (0.5 - x.real) ** 2, 0) / out.length) * 100).toFixed(1)}`);
for (const x of out) console.log(`${x.a.padEnd(9)} vs ${x.b.padEnd(10)} games ${String(x.g).padStart(5)} real ${(x.real * 100).toFixed(0).padStart(3)}% model ${(x.model * 100).toFixed(0).padStart(3)}% gap ${(x.gap * 100).toFixed(0).padStart(4)} timed ${(x.timed * 100).toFixed(0).padStart(3)}% gap ${(x.tgap * 100).toFixed(0).padStart(4)}  even: ${x.even}`);
