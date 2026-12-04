// InvadeOrNot: two junglers fight once, both playing their combo, on one clock. Each side's own fight comes from the
// calculator's simulate(); here they are merged in time order: damage against the other's health and shields, healing,
// and crowd control that holds the other side back (everything it would do next waits until it can act again).

import { abilityBuffs, appliesOnHit, computeStats, evaluate, heldFor, partsOf, simulate } from "./engine.js";
import { BUFFS, HELD, LABELS } from "./labels.js";
import { keyed } from "./abilities.js";
import { COMBOS, FORMS, comboSteps } from "./combos.js";

export const SECONDS = 30;

// ---------- crowd control ----------

/** Crowd control that stops attacks and casts. Roots, slows and silences don't: both sides start in range. */
const STOPS = /^(stun|knock|airborne|suppress|charm|fear|flee|taunt|asleep|sleep|polymorph|pull|drag|berserk)/i;
const MOVED = /^(knock|airborne|pull|drag|suppress)/i; // tenacity doesn't shorten these
const strip = (s) => s.replace(/<[^>]+>/g, "");

/** The longest crowd control an ability puts on its target: { seconds, word, moved } or null. */
export function ccOf(ability, rank, x) {
  if (!ability || rank < 1) return null;
  let best = null;
  for (const m of ability.text.matchAll(/<status>(.*?)<\/status>/gi)) {
    const word = m[1].toLowerCase();
    if (!STOPS.test(word)) continue;
    if (/immun|ignor|cleans|remov|reduc|resist/i.test(strip(ability.text.slice(Math.max(0, m.index - 50), m.index)))) continue;
    const after = strip(ability.text.slice(m.index + m[0].length, m.index + m[0].length + 140));
    const d = /^[^.]*?\bfor (?:up to )?(?:@([^@]+)@|([\d.]+)) seconds?/i.exec(after);
    const v = d?.[1] ? ability.nums[d[1].toLowerCase()] : null;
    const said = d ? (d[2] ? Number(d[2]) : v ? evaluate(v.e, { ...x, rank }) * (v.x ?? 1) : NaN) : NaN;
    const seconds = Math.min(2.5, Number.isFinite(said) && said > 0 ? said : MOVED.test(word) ? 0.5 : 1);
    if (!best || seconds > best.seconds) best = { seconds, word, moved: MOVED.test(word) };
  }
  return best;
}

// ---------- a side ----------

/**
 * A jungler ready to fight. side: { champ (game data), level, items, runes, shards, ranks: { Q, W, E, R }, ult (R ready) }.
 * data: { items, runes, shards } as for computeStats.
 */
export function prepare(side, data) {
  const { champ, level } = side;
  const abilities = keyed(champ);
  const form = FORMS.has(champ.id);
  const ranks = Object.fromEntries(abilities.map((a) => [a.key, a.slot === "P" ? 1 : side.ranks?.[a.slot] ?? 0]));
  for (const a of abilities) if (a.slot === "R") ranks[a.key] = form ? Math.max(1, ranks[a.key]) : side.ult === false ? 0 : ranks[a.key];
  const parts = Object.fromEntries(abilities.map((a) => [a.key, partsOf(a, LABELS[champ.id])]));
  const onHit = Object.fromEntries(abilities.map((a) => [a.key, appliesOnHit(a)]));
  const build = { champ, level, items: side.items ?? [], runes: side.runes ?? [], shards: side.shards ?? [], opt: {}, minute: side.minute ?? 10, hpPct: 100 };
  const bare = computeStats(build, data);
  const buffs = abilityBuffs(abilities, BUFFS[champ.id], ranks, {}, { level, me: bare, target: {}, melee: bare.melee, epics: bare.epics });
  build.extra = { ...buffs.extra };
  const me = computeStats(build, data);
  const casts = abilities.filter((a) => ["Q", "W", "E", "R"].includes(a.key) && ranks[a.key] > 0).flatMap((a) => {
    const cd = a.cd?.length ? a.cd[Math.min(ranks[a.key], a.cd.length) - 1] : 0;
    return cd >= 1 ? [{ key: a.key, cd, held: heldFor(a, HELD[champ.id], ranks[a.key]) }] : [];
  });
  const ult = ranks.R > 0 && !form;
  const [pre, post] = COMBOS[champ.id] ?? [];
  const text = ult || form ? post : pre;
  const opening = text ? comboSteps(text).map((s) => (s.key === "AA" ? "A" : s.key)).filter((k) => k === "A" || ranks[k] > 0) : [];
  return { id: champ.id, name: champ.name, champ, level, abilities, ranks, parts, onHit, build, me, casts, opening, combo: text ?? null, timed: buffs.timed, reduce: buffs.reduce, ult };
}

/** One side's fight against the other, as events on its own clock: hit, heal, shield, cc. */
function timeline(X, Y, data, seconds) {
  const kept = X.vs?.get(Y); // the same for every head start
  if (kept?.seconds === seconds) return kept.events;
  const target = { ...Y.me, kind: "champion", name: Y.name };
  const r = simulate({
    build: X.build, data, target, ranks: X.ranks, parts: X.parts, onHit: X.onHit, reduce: X.reduce, timed: X.timed,
    opening: X.opening, fight: { seconds, attack: true, casts: X.casts }, endless: true,
  });
  const me = r.me, events = [];
  const x = { level: X.level, me, target, melee: me.melee };
  for (const h of r.hits) {
    events.push({ t: h.t, kind: "hit", amount: h.dealt, key: h.action || "A", type: h.type });
    const vamp = h.dealt * (me.omnivamp.total + (["attack", "onhit"].includes(h.kind) ? me.lifesteal.total : 0)) * (1 + me.healsReceived.total);
    if (vamp > 0) events.push({ t: h.t, kind: "heal", amount: vamp, key: "vamp" });
  }
  for (const h of r.heals) if (h.t !== undefined) events.push({ t: h.t, kind: "heal", amount: h.amount, key: h.action });
  for (const s of r.shields) events.push({ t: s.t, kind: "shield", amount: s.amount, key: s.action });
  for (const c of r.casts) {
    const cc = ccOf(X.abilities.find((a) => a.key === c.key), X.ranks[c.key], x);
    if (cc) events.push({ t: c.t, kind: "cc", key: c.key, ...cc });
  }
  const sorted = events.map((e, i) => ({ ...e, i })).sort((a, b) => a.t - b.t || a.i - b.i);
  (X.vs ??= new Map()).set(Y, { seconds, events: sorted });
  return sorted;
}

/**
 * A and B fight. head: seconds A starts before B can act (negative: B starts first). Returns
 * { winner: 0 | 1 | null, finished, left: [hp, hp], max: [hp, hp], time, log: [{ t, who, kind, key, amount }] }.
 */
export function duel(A, B, data, { head = 0, seconds = SECONDS } = {}) {
  const sides = [A, B].map((X, n) => ({
    X, events: timeline(X, n ? A : B, data, seconds), i: 0, offset: 0,
    free: n ? Math.max(0, head) : Math.max(0, -head), hp: X.me.hp.total, shield: 0, dead: null,
  }));
  const log = [];
  for (let guard = 0; guard < 20000; guard++) {
    const next = sides.map((s) => (s.i < s.events.length ? Math.max(s.events[s.i].t + s.offset, s.free) : Infinity));
    const n = next[0] <= next[1] ? 0 : 1, t = next[n];
    if (!(t <= seconds)) break;
    const me = sides[n], foe = sides[1 - n], e = me.events[me.i++];
    me.offset = t - e.t;
    if (e.kind === "hit") {
      const soak = Math.min(foe.shield, e.amount);
      foe.shield -= soak;
      foe.hp -= e.amount - soak;
      log.push({ t, who: n, kind: "hit", key: e.key, amount: e.amount });
      if (foe.hp <= 0) { foe.dead = t; break; }
    } else if (e.kind === "heal") {
      const before = me.hp;
      me.hp = Math.min(me.X.me.hp.total, me.hp + e.amount);
      if (me.hp > before) log.push({ t, who: n, kind: "heal", key: e.key, amount: me.hp - before });
    } else if (e.kind === "shield") {
      me.shield += e.amount;
      log.push({ t, who: n, kind: "shield", key: e.key, amount: e.amount });
    } else if (e.kind === "cc") {
      const seconds = e.seconds * (e.moved ? 1 : 1 - Math.min(1, foe.X.me.tenacity.total));
      foe.free = Math.max(foe.free, t + seconds);
      log.push({ t, who: n, kind: "cc", key: e.key, amount: seconds, word: e.word });
    }
  }
  const left = sides.map((s) => Math.max(0, s.hp)), max = sides.map((s) => s.X.me.hp.total);
  const dead = sides.findIndex((s) => s.dead !== null);
  const time = dead >= 0 ? sides[dead].dead : seconds;
  // Not finished: whoever has the larger share of health left is ahead.
  const winner = dead >= 0 ? 1 - dead : left[0] / max[0] === left[1] / max[1] ? null : left[0] / max[0] > left[1] / max[1] ? 0 : 1;
  return { winner, finished: dead >= 0, left, max, time, log };
}

// ---------- a jungler at a level, from the champion's stats ----------

/** When a jungler usually reaches each level, in minutes: a fixed estimate until timelines measure it. */
export const LEVEL_MINUTE = [0, 0, 1.75, 2.3, 3.3, 4.5, 5.8, 7, 8.2, 9.5, 11, 12.5, 14, 15.5, 17, 18.5, 20.5, 22.5, 25];
const PETS = new Set([1101, 1102, 1103]);

const top = (o, keep = () => true) => Object.entries(o ?? {}).filter(([k]) => keep(k)).sort((a, b) => b[1][0] - a[1][0])[0]?.[0];

/** The most common item order for a keystone, finished items only. */
function mainPath(path, keystone) {
  const merged = {};
  for (const [full, [g]] of Object.entries(path ?? {})) {
    const [ks, key] = full.split("|");
    if (keystone && Number(ks) !== keystone) continue;
    merged[key] = (merged[key] ?? 0) + g;
  }
  const steps = [];
  for (let at = ""; ;) {
    const next = Object.entries(merged).filter(([k]) => k.split(">").length === steps.length + 1 && (!at || k.startsWith(`${at}>`))).sort((a, b) => b[1] - a[1])[0];
    if (!next) return steps;
    steps.push(Number(next[0].split(">").at(-1)));
    at = next[0];
  }
}

/**
 * What a jungler has at a level, from its role row (/api/champion): skill points, the most common rune page and shards,
 * and the items its gold per minute buys by then, in the most common order, components first.
 * Returns { level, minute, gold, items, runes, shards, ranks }.
 */
export function jungleBuild(row, level, data) {
  const minute = LEVEL_MINUTE[level];
  const ranks = { Q: 0, W: 0, E: 0, R: 0 };
  const order = [...(top(row.mx) ?? "QWE")];
  const cap = (s, l) => (s === "R" ? (l >= 16 ? 3 : l >= 11 ? 2 : l >= 6 ? 1 : 0) : Math.min(5, Math.ceil(l / 2)));
  for (let l = 1; l <= level; l++) {
    const k = top(row.lv, (key) => parseInt(key) === l);
    let slot = k ? k.replace(/^\d+/, "") : null;
    if (!(slot in ranks) || ranks[slot] >= cap(slot, l)) { // not recorded: the usual R levels, then the most common max order
      slot = ranks.R < cap("R", l) ? "R" : (l <= 3 && order.find((s) => !ranks[s])) || order.find((s) => ranks[s] < cap(s, l));
    }
    if (slot) ranks[slot]++;
  }
  const page = top(row.pg);
  const runes = page ? page.replace("|", "-").split("-").map(Number).filter((id) => data.runes[id]) : [];
  const shards = [0, 1, 2].map((slot) => Number(top(row.sh, (k) => k.startsWith(`${slot}:`))?.split(":")[1])).filter(Boolean);
  const m = row.m ?? {};
  const gpm = m.secs ? m.gold / (m.secs / 60) : 400;
  const gold = Math.round(500 + Math.max(0, gpm - 120) * minute); // 500 to start; the average includes passive gold from 1:05
  const start = (top(row.st) ?? "").split("-").map(Number).find((id) => PETS.has(id));
  const items = start ? [start] : [];
  let left = gold - (start ? data.items[start]?.gold ?? 450 : 0);
  for (const [n, id] of mainPath(row.path, runes[0]).entries()) {
    const item = data.items[id];
    if (!item) continue;
    const cmp = top(row.cmp, (k) => k.startsWith(`${n + 1}|${id}|`));
    const parts = cmp ? cmp.split("|")[2].split(">").map(Number).filter((p) => data.items[p]) : [];
    const bought = [];
    for (const p of parts) {
      if (left < data.items[p].gold) break;
      left -= data.items[p].gold;
      bought.push(p);
    }
    const rest = item.gold - bought.reduce((s, p) => s + data.items[p].gold, 0);
    if (bought.length === parts.length && left >= rest) { left -= rest; items.push(id); continue; }
    items.push(...bought);
    break;
  }
  return { level, minute, gold, items, runes, shards, ranks };
}

/** Both junglers at one level, every head start, with and without ultimates: what the page shows for one pair. */
export function matchup(a, b, level, data, heads = [-5, -3, -1, 0, 1, 3, 5]) {
  const ultStates = level >= 6 ? [[true, true], [true, false], [false, true], [false, false]] : [[false, false]];
  return ultStates.map(([ua, ub]) => {
    const A = prepare({ champ: a.champ, ...jungleBuild(a.row, level, data), ult: ua }, data);
    const B = prepare({ champ: b.champ, ...jungleBuild(b.row, level, data), ult: ub }, data);
    return { ult: [ua, ub], A, B, cells: heads.map((head) => ({ head, ...duel(A, B, data, { head }) })) };
  });
}

/** The smallest head start each side needs to win, from a row of cells: [for A, for B], null if none listed wins. */
export function needed(cells) {
  const a = cells.filter((c) => c.winner === 0 && c.finished).map((c) => c.head);
  const b = cells.filter((c) => c.winner === 1 && c.finished).map((c) => 0 - c.head); // 0 - 0 is 0, not -0
  return [a.length ? Math.min(...a) : null, b.length ? Math.min(...b) : null];
}

