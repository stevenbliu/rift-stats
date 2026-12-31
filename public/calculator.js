// The build and damage calculator page. Everything is worked out in the browser; the build lives in the address.

import { SHARDS, abilityBuffs, computeStats, cooldown, countersIn, appliesOnHit, effectiveResist, hasteFor, heldFor, mitigation, num, partAmount, partsOf, plainTarget, simulate } from "./engine.js";
import { controlsOf, gapsOf } from "./effects.js";
import { BUFFS, HELD, LABELS } from "./labels.js";
import { abilityFacts, abilityIcon, abilityText, gameData, keyed } from "./abilities.js";

const SHARD_ROWS = [[5008, 5005, 5007], [5008, 5010, 5001], [5011, 5013, 5001]];
const DUMMY = { hp: 2500, armor: 80, mr: 60 };
const TYPE_NAME = { physical: "Physical", magic: "Magic", true: "True" };
const CLS = { physical: "phys", magic: "magic", true: "true" };
/** Stats and reductions set by hand: [key, label, 1 when shown as a percentage, largest]. */
const EXTRA = [["ad", "AD"], ["ap", "AP"], ["as", "Attack speed (%)", 1, 1000], ["haste", "Ability haste", 0, 500], ["crit", "Crit chance (%)", 1, 100], ["hp", "Health"], ["armor", "Armor"], ["mr", "Magic resist"], ["lethality", "Lethality", 0, 500], ["armorPen", "Armor pen (%)", 1, 100], ["magicPen", "Magic pen", 0, 500], ["magicPenPct", "Magic pen (%)", 1, 100], ["omnivamp", "Omnivamp (%)", 1, 100], ["ms", "Move speed", 0, 1000]];
const REDUCE = [["armor", "Armor reduced (%)", 1, 100], ["armorFlat", "Armor reduced", 0, 500], ["mr", "Magic resist reduced (%)", 1, 100], ["mrFlat", "Magic resist reduced", 0, 500], ["dealt", "Damage changed (%)", 1, 500]];
/** Everything that belongs to one build when two are compared. Level, ranks, target and combo are shared. */
const OWN = ["i", "k", "s", "opt", "x"];
const FIGHT_SECONDS = 60;
/** Cooldowns under a second are mostly the gap between charges, not how often the ability can be cast. Not these. */
const REAL_SHORT = new Set(["Cassiopeia:E"]);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));

/** Ability ranks a champion of this level would have, taking R first and then the order given. */
export function ranksAt(level, order, abilities) {
  const max = Object.fromEntries(abilities.filter((a) => a.slot !== "P" && !a.alt).map((a) => [a.slot, a.ranks]));
  const ranks = { Q: 0, W: 0, E: 0, R: 0 };
  const cap = (s, l) => (s === "R" ? Math.min(max.R ?? 3, l >= 16 ? 3 : l >= 11 ? 2 : l >= 6 ? 1 : 0) : Math.min(max[s] ?? 5, Math.ceil(l / 2)));
  for (let l = 1; l <= Math.min(18, level); l++) {
    const first = l <= 3 ? [...order].find((s) => ranks[s] === 0 && s !== "R") : null;
    const pick = ranks.R < cap("R", l) ? "R" : first ?? [...order].find((s) => ranks[s] < cap(s, l));
    if (pick) ranks[pick]++;
  }
  return ranks;
}

const pack = (s) => btoa(unescape(encodeURIComponent(JSON.stringify(s)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unpack = (t) => { try { return JSON.parse(decodeURIComponent(escape(atob(t.replace(/-/g, "+").replace(/_/g, "/"))))); } catch { return null; } };
const ids = (t) => (t || "").split(/[,-]/).map(Number).filter(Boolean);

/** A part as the page's controls have it. "all" is every attack, without the part's own rule for which attacks count. */
export const changed = (part, set = {}) => {
  const rule = part.every || part.once || part.after ? part.on : null;
  const p = { ...part, ...set, base: part, rule, all: set.on === "all" };
  if (p.follow && (p.follow.term === undefined && set.times !== undefined || p.all || p.on !== part.on)) p.follow = null; // set by hand
  if (p.all) p.on = "attack";
  return p.on === part.on && !p.all ? p : { ...p, every: 0, once: 0, after: 0, spell: 0 };
};
/** Which attacks a part counts on, in words. */
export const attackRule = (p) => `${p.after ? `${p.after > 1 ? `${p.after} attacks after each` : "attack after a"} cast${p.every ? `, ${nth(p.every)} one` : ""}` : p.every ? `per ${nth(p.every)} attack` : "per attack"}${p.once ? ", once" : ""}`;
const nth = (n) => `${n}${n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;

/** A link with a build: { c, i, k, s, o } */
export const calculatorLink = (b) => `#/calculator?c=${b.c}${b.i?.length ? `&i=${b.i.join(",")}` : ""}${b.k?.length ? `&k=${b.k.join(",")}` : ""}${b.s?.length ? `&s=${b.s.join(",")}` : ""}${b.o ? `&o=${b.o}` : ""}${b.l ? `&l=${b.l}` : ""}`;

function fromParams(params) {
  const full = params.get("b") && unpack(params.get("b"));
  if (full && typeof full === "object" && !Array.isArray(full)) return full;
  return { c: params.get("c") || "Ahri", l: Number(params.get("l")) || 11, i: ids(params.get("i")), k: ids(params.get("k")), s: ids(params.get("s")), o: /^[QWE]{3}$/.test(params.get("o") || "") ? params.get("o") : "QEW" };
}

/** Values set by hand that can be used; only the damage change can be negative, down to -100. */
const byHand = (fields, raw) => Object.fromEntries(fields.flatMap(([k, , , max = 10000]) => { const v = Number(raw?.[k]); return Number.isFinite(v) && v ? [[k, clamp(v, k === "dealt" ? -100 : 0, max)]] : []; }));
const shares = (fields, set) => Object.fromEntries(fields.filter(([k]) => set[k]).map(([k, , share]) => [k, set[k] / (share ? 100 : 1)]));

/** A build from the address, with everything that's missing or wrong replaced by something usable. */
function sane(raw, data, champs) {
  const c = champs.includes(raw.c) ? raw.c : "Ahri";
  const items = (v) => (Array.isArray(v) ? v : []).map(Number).filter((id) => data.items[id]).slice(0, 6);
  const t = raw.t && typeof raw.t === "object" ? raw.t : {};
  const own = (r) => ({
    i: items(r.i), k: (Array.isArray(r.k) ? r.k : []).map(Number).filter((id) => data.runes[id]).slice(0, 6),
    s: [0, 1, 2].map((m) => (SHARD_ROWS[m].includes(Number(r.s?.[m])) ? Number(r.s[m]) : SHARD_ROWS[m][0])),
    opt: Object.fromEntries(Object.entries(r.opt ?? {}).filter(([, v]) => Number.isFinite(v))), x: byHand(EXTRA, r.x),
  });
  const n = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? clamp(Number(v), lo, hi) : d);
  return {
    c, l: Math.round(n(raw.l, 11, 1, 18)), ...own(raw),
    v: raw.v && typeof raw.v === "object" ? own(raw.v) : null, w: raw.v && raw.w === 1 ? 1 : 0, // the other build, and which one is shown
    o: raw.o || "QEW", r: raw.r && typeof raw.r === "object" ? raw.r : null,
    stacks: Object.fromEntries(Object.entries(raw.stacks ?? {}).filter(([, v]) => Number.isFinite(v))),
    m: n(raw.m, 20, 0, 60), hp: n(raw.hp, 100, 1, 100), crit: ["average", "never", "always"].includes(raw.crit) ? raw.crit : "average",
    t: { k: ["champion", "dummy", "monster", "ally"].includes(t.k) ? t.k : "champion", c: champs.includes(t.c) ? t.c : "Garen", l: Math.round(n(t.l, n(raw.l, 11, 1, 18), 1, 18)), i: items(t.i), id: String(t.id ?? "SRU_Baron"),
      hp: n(t.hp, DUMMY.hp, 1, 100000), armor: n(t.armor, DUMMY.armor, -200, 2000), mr: n(t.mr, DUMMY.mr, -200, 2000), p: n(t.p, 100, 1, 100), own: !!t.own },
    d: byHand(REDUCE, raw.d), u: Object.fromEntries(Object.entries(raw.u ?? {}).filter(([, v]) => Number.isFinite(v))), // the champion's own ability buffs
    f: Object.fromEntries(Object.entries(raw.f ?? {}).filter(([, v]) => Number.isFinite(v)).map(([k, v]) => [k, clamp(v, 0, 300)])), // seconds between casts in a fight
    a: Array.isArray(raw.a) ? raw.a.map(String).slice(0, 40) : null, parts: raw.parts && typeof raw.parts === "object" ? raw.parts : {}, hit: raw.hit && typeof raw.hit === "object" ? raw.hit : {},
  };
}

export async function viewCalculator({ view, params, dd, esc, version }) {
  document.title = "Calculator · Rift Stats";
  view.innerHTML = `<p class="empty">Loading…</p>`;
  const here = () => location.hash.startsWith("#/calculator");
  const [items, runeFile, monsters, ver] = await Promise.all(["items", "runes", "monsters", "version"].map(gameData));
  const runes = Object.fromEntries(runeFile.trees.flatMap((t) => t.slots.flat().map((r) => [r.id, r])));
  const data = { items, runes, shards: runeFile.shards };
  const champList = Object.values(dd.champs).filter((c) => ver.champions.includes(c.id)).map((c) => [c.id, c.name]).sort((a, b) => (a[1] < b[1] ? -1 : 1));
  const champIds = champList.map(([id]) => id);

  let S = sane(fromParams(params), data, champIds);
  let champ, foe, abilities, pick = null, search = "", open = "Q";
  const $ = (sel) => view.querySelector(sel);
  const img = (path, title, cls = "icon") => `<img class="${cls}" src="https://ddragon.leagueoflegends.com/cdn/${path}" alt="" title="${esc(title)}" loading="lazy" width="36" height="36">`;
  const itemIcon = (id, cls) => img(`${version}/img/item/${items[id].icon}`, items[id].name, cls);
  const runeIcon = (id, cls) => img(`img/${runes[id].icon}`, runes[id].name, cls);
  const champIcon = (id, cls = "icon") => img(`${version}/img/champion/${id}.png`, dd.champs[Object.keys(dd.champs).find((k) => dd.champs[k].id === id)]?.name ?? id, cls);
  const treeOf = (id) => runeFile.trees.find((t) => t.slots.flat().some((r) => r.id === id));

  async function loadChamps() {
    [champ, foe] = await Promise.all([gameData(`champions/${S.c}`), S.t.k === "champion" ? gameData(`champions/${S.t.c}`) : null]);
    abilities = keyed(champ);
    S.a ??= abilities.some((a) => a.slot === "R") ? ["Q", "A", "W", "A", "E", "A", "R"] : ["A"];
    S.a = S.a.filter((a) => a === "A" || abilities.some((x) => x.key === a));
  }

  const build = (o = S) => ({ champ, level: S.l, items: o.i, runes: o.k, shards: o.s, opt: o.opt, minute: S.m, hpPct: S.hp, extra: shares(EXTRA, o.x) });
  const baseRanks = () => ({ ...ranksAt(S.l, S.o, abilities), ...(S.r ?? {}) });
  function setup(own = S) {
    const base = baseRanks();
    const ranks = Object.fromEntries(abilities.map((a) => [a.key, a.slot === "P" ? 1 : base[a.slot] ?? 0]));
    const parts = Object.fromEntries(abilities.map((a) => [a.key, partsOf(a, LABELS[champ.id]).map((p, i) => changed(p, S.parts[a.key]?.[i]))]));
    const onHit = Object.fromEntries(abilities.map((a) => [a.key, S.hit[a.key] ?? appliesOnHit(a)]));
    const b = build(own);
    const bare = computeStats(b, data);
    const buffs = abilityBuffs(abilities, BUFFS[champ.id], ranks, S.u, { level: S.l, me: bare, target: {}, melee: bare.melee, stacks: S.stacks, epics: bare.epics });
    b.extra = { ...b.extra };
    for (const [k, v] of Object.entries(buffs.extra)) b.extra[k] = (b.extra[k] ?? 0) + v;
    const me = computeStats(b, data);
    let target;
    if (S.t.k === "champion") {
      target = { ...computeStats({ champ: foe, level: S.t.l, items: S.t.i, runes: [], shards: [], hpPct: S.t.p, opt: {} }, data), kind: "champion", name: foe.name };
    } else if (S.t.k === "monster") {
      const m = monsters.find((x) => x.id === S.t.id) ?? monsters[0];
      target = plainTarget({ ...(S.t.own ? S.t : m), kind: m.kind, name: m.name }, S.t.p);
    } else target = plainTarget({ ...S.t, kind: S.t.k === "ally" ? "ally" : "dummy", name: S.t.k === "ally" ? "Ally" : "Dummy" }, S.t.p);
    const aoe = Object.fromEntries(abilities.map((a) => [a.key, a.aoe]));
    const stacks = S.stacks;
    const { dealt = 0, ...reduce } = shares(REDUCE, S.d);
    for (const k of ["armor", "mr"]) {
      reduce[k] = 1 - (1 - (reduce[k] ?? 0)) * (1 - buffs.reduce[k]);
      reduce[`${k}Flat`] = (reduce[`${k}Flat`] ?? 0) + (buffs.reduce[`${k}Flat`] ?? 0);
    }
    const run = (actions, fight) => simulate({ build: b, data, target, actions, fight, ranks, crits: S.crit, parts, onHit, stacks, aoe, reduce, timed: buffs.timed, amps: [dealt] });
    /** Every ability in the combo and how often it's cast: its cooldown before haste, or the seconds set by hand; 0 is never. */
    const casts = [...new Set(S.a)].filter((k) => k !== "A" && ranks[k] > 0).map((key) => {
      const a = abilities.find((y) => y.key === key);
      const cd = a.cd?.length ? a.cd[Math.min(ranks[key], a.cd.length) - 1] : 0;
      const auto = a.slot === "P" || (cd < 1 && !REAL_SHORT.has(`${champ.id}:${key}`)) ? 0 : cd;
      return { key, name: a.name, held: heldFor(a, HELD[champ.id], ranks[key]), auto: auto && cooldown(auto, hasteFor(me, key)), cd: S.f[key] ?? auto, fixed: S.f[key] !== undefined };
    });
    const fight = () => {
      const r = run([], { seconds: FIGHT_SECONDS, attack: S.a.includes("A"), casts: casts.filter((c) => c.cd > 0) });
      return { died: r.died, left: r.left, perSecond: Math.min(r.total, target.currentHp) / Math.max(1, r.died ?? FIGHT_SECONDS) };
    };
    return { b, me, ranks, parts, onHit, target, run, fight, casts, stacks, reduce, dealt, buffs: buffs.list };
  }

  const save = () => history.replaceState(null, "", `#/calculator?b=${pack(S)}`);

  // ---------- sections ----------

  const champSelect = (id, value) => `<select id="${id}" aria-label="Champion">${champList.map(([k, n]) => `<option value="${k}" ${k === value ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>`;
  const slots = (who, list) => `<div class="slots">${[0, 1, 2, 3, 4, 5].map((n) => `<button class="islot" data-slot="${who}${n}" aria-pressed="${pick === `${who}${n}`}" aria-label="${list[n] ? esc(items[list[n]].name) : "Empty slot"}">${list[n] ? itemIcon(list[n]) : "+"}</button>`).join("")}<span class="muted">${num(list.reduce((n, id) => n + items[id].gold, 0)) || 0} gold</span></div>`;
  function picker() {
    if (!pick) return "";
    const list = pick[0] === "m" ? S.i : S.t.i;
    const q = search.trim().toLowerCase();
    const found = Object.entries(items).filter(([, it]) => (!q || it.name.toLowerCase().includes(q)) && (q || it.epic || it.boots)).sort((a, b) => b[1].gold - a[1].gold || (a[1].name < b[1].name ? -1 : 1));
    return `<div class="picker"><div class="prow2"><input id="isearch" type="search" placeholder="Search items" aria-label="Search items" value="${esc(search)}">${list[pick[1]] ? `<button class="link" data-take="0">Remove ${esc(items[list[pick[1]]].name)}</button>` : ""}<button class="link" data-close="1">Close</button></div>
      <div class="igrid">${found.map(([id, it]) => `<button data-take="${id}" data-tip="${esc(`${it.name} · ${it.gold} gold\n${statList(it.stats)}`)}" aria-label="${esc(it.name)}">${itemIcon(id)}</button>`).join("")}</div></div>`;
  }
  const STAT = { hp: "health", healsReceived: "healing received", mana: "mana", armor: "armor", mr: "magic resist", ad: "AD", ap: "AP", as: "attack speed", crit: "crit chance", critDamage: "crit damage", haste: "ability haste", lethality: "lethality", armorPen: "armor pen", magicPen: "magic pen", magicPenPct: "magic pen", lifesteal: "life steal", omnivamp: "omnivamp", abilityVamp: "of ability damage healed", ms: "move speed", msPct: "move speed", healPower: "heal and shield power", tenacity: "tenacity", slowResist: "slow resist", manaRegenPct: "mana regen", hpRegenPct: "health regen", hpRegen: "health regen", bonusArmorPen: "bonus armor pen" };
  const PERCENT = new Set(["as", "crit", "critDamage", "armorPen", "magicPenPct", "lifesteal", "omnivamp", "abilityVamp", "healsReceived", "msPct", "healPower", "tenacity", "slowResist", "manaRegenPct", "hpRegenPct", "bonusArmorPen"]);
  const statList = (stats) => Object.entries(stats).map(([k, v]) => `${PERCENT.has(k) ? `${num(v * 100)}%` : num(v)} ${STAT[k] ?? k}`).join(", ");

  function buildCard() {
    const ranks = baseRanks();
    const other = S.v ? `<div class="crow vs" role="group" aria-label="Build shown">${["A", "B"].map((l, n) => `<button data-build="${n}" aria-pressed="${S.w === n}">Build ${l}</button>`).join("")}<button class="link" data-build="drop">Stop comparing, keep this one</button></div>` : `<div class="crow"><button class="link" data-build="new">Compare with another build</button></div>`;
    return `<h2>Build</h2><div class="cbox">${other}
      <div class="crow">${champIcon(S.c, "icon lg")}${champSelect("champ", S.c)}
        <label class="rng">Level <b>${S.l}</b><input type="range" min="1" max="18" value="${S.l}" data-set="l" aria-label="Level"></label></div>
      <div class="crow ranks">${["Q", "W", "E", "R"].filter((s) => abilities.some((a) => a.key === s)).map((s) => { const a = abilities.find((x) => x.key === s); return `<label>${abilityIcon(champ, a, version, "icon sm")} ${s}<select data-rank="${s}" aria-label="${s} rank">${Array.from({ length: a.ranks + 1 }, (_, n) => `<option ${n === (ranks[s] ?? 0) ? "selected" : ""}>${n}</option>`).join("")}</select></label>`; }).join("")}
        ${S.r ? `<button class="link" data-autorank="1">Ranks by level</button>` : ""}</div>
      ${slots("m", S.i)}${pick?.[0] === "m" ? picker() : ""}
      <details class="fold" ${open === "runes" ? "open" : ""}><summary>Runes <span class="mini">${S.k.map((id) => runeIcon(id, "icon xs")).join("")}</span></summary>${runePicker()}</details>
      ${situation()}${extras()}</div>`;
  }
  function runePicker() {
    const t1 = S.k.length ? treeOf(S.k[0]) : null;
    const second = S.k.slice(1).map(treeOf).find((t) => t && t !== t1) ?? null;
    const row = (tree, slot, n) => `<div class="rrow">${slot.map((r) => `<button data-rune="${r.id}" data-tip="${esc(`${r.name}\n${r.text.replace(/<br>/g, "\n").replace(/<[^>]+>/g, "")}`)}" aria-pressed="${S.k.includes(r.id)}" aria-label="${esc(r.name)}">${runeIcon(r.id, n === 0 && tree === t1 ? "icon" : "icon sm")}</button>`).join("")}</div>`;
    const trees = (which, chosen, not) => `<div class="rrow">${runeFile.trees.filter((t) => t !== not).map((t) => `<button data-tree="${which}${t.id}" aria-pressed="${t === chosen}" title="${esc(t.name)}" aria-label="${esc(t.name)}">${img(`img/${t.icon}`, t.name, "icon sm")}</button>`).join("")}</div>`;
    return `<div class="rpick"><div>${trees("1", t1, null)}${t1 ? t1.slots.map((s, n) => row(t1, s, n)).join("") : `<p class="muted">Choose a tree.</p>`}</div>
      <div>${trees("2", second ?? runeFile.trees.find((t) => String(t.id) === S.tree2), t1)}${(() => { const t2 = second ?? runeFile.trees.find((t) => String(t.id) === S.tree2 && t !== t1); return t2 ? t2.slots.slice(1).map((s, n) => row(t2, s, n + 1)).join("") : ""; })()}
        ${SHARD_ROWS.map((r, n) => `<div class="rrow shards">${r.map((id) => `<button data-shard="${n}:${id}" aria-pressed="${S.s[n] === id}">${esc(SHARDS[id][0])}</button>`).join("")}</div>`).join("")}</div></div>`;
  }
  function situation() {
    const list = controlsOf(build(), data);
    const counters = new Map();
    for (const a of abilities) for (const n of Object.values(a.nums)) for (const c of countersIn(n.e)) (counters.get(c) ?? counters.set(c, new Set()).get(c)).add(a.slot);
    const field = (c) => {
      const v = S.opt[c.full];
      if (c.type === "toggle") return `<label class="chk"><input type="checkbox" data-opt="${c.full}" ${(v ?? c.default) ? "checked" : ""}> <span><b>${esc(c.name)}</b> ${esc(c.label)}</span></label>`;
      return `<label class="chk"><input type="number" min="0" max="${c.max}" data-opt="${c.full}" value="${v ?? (c.auto ? "" : c.default)}" placeholder="${c.auto ? "auto" : ""}"> <span><b>${esc(c.name)}</b> ${esc(c.label)}${c.auto ? ` <span class="muted">(empty: builds up during the combo)</span>` : ""}</span></label>`;
    };
    return `<details class="fold" ${open === "sit" ? "open" : ""}><summary>Situation</summary><div class="sit">
      <label class="chk"><input type="number" min="0" max="60" data-set="m" value="${S.m}"> <span>Minute of the game</span></label>
      <label class="chk"><input type="number" min="1" max="100" data-set="hp" value="${S.hp}"> <span>Your health (%)</span></label>
      <label class="chk"><select data-set="crit">${["average", "never", "always"].map((c) => `<option ${c === S.crit ? "selected" : ""}>${c}</option>`).join("")}</select> <span>Critical strikes</span></label>
      ${[...counters].map(([c, at]) => `<label class="chk"><input type="number" min="0" data-stack="${esc(c)}" value="${S.stacks[c] ?? 0}"> <span><b>${esc(champ.name)}</b> Stacks for ${[...at].join(", ")}</span></label>`).join("")}
      ${list.map(field).join("")}</div></details>`;
  }

  /** What this page can't work out by itself, set by hand. */
  function extras() {
    const own = setup().buffs, n = Object.keys(S.x).length + Object.keys(S.d).length;
    const field = (kind, set) => ([k, label, , max = 10000]) => `<label class="chk"><input type="number" min="${k === "dealt" ? -100 : 0}" max="${max}" step="any" data-${kind}="${k}" value="${set[k] ?? ""}" placeholder="0"> <span>${label}</span></label>`;
    return `<details class="fold" ${open === "extra" ? "open" : ""}><summary>Extra buffs and debuffs${n ? ` <span class="muted">${n} set</span>` : ""}</summary>
      <p class="muted">${own.length ? `Stat changes from ${esc(champ.name)}'s own abilities are set under the combo. ` : ""}Other abilities', allies', dragons' and Baron's stat changes aren't worked out. Add them here.</p><h3>On ${esc(champ.name)}</h3>
      <div class="sit two">${EXTRA.map(field("extra", S.x)).join("")}</div><h3>On the target</h3><div class="sit two">${REDUCE.map(field("reduce", S.d)).join("")}</div></details>`;
  }

  /** The champion's own ability effects, under the combo they change. */
  function effectsBox(own) {
    if (!own.length) return "";
    const says = (b) => [...Object.entries(b.give).map(([k, v]) => `+${k === "as" ? (v >= 3 ? "the most attack speed" : `${num(v * 100)}% attack speed`) : k === "asMult" ? `${num(v * 100)}% total attack speed` : k === "armorPen" ? `${num(v * 100)}% armor penetration` : PERCENT.has(k) ? `${num(v * 100)}% ${STAT[k]}` : `${num(v)} ${STAT[k]}`}`), ...Object.entries(b.take).map(([k, v]) => `−${k.endsWith("Flat") ? num(v) : `${num(v * 100)}%`} ${k.startsWith("armor") ? "armor" : "magic resist"} on the target`)].join(", ");
    const when = (b) => `<select data-buff="${b.key}" aria-label="When ${esc(b.name)} counts">${[["", `when ${b.slot} is cast`], ["1", "from the start"], ["0", "off"]].map(([v, t]) => `<option value="${v}" ${(b.onCast ? "" : String(b.n)) === v ? "selected" : ""}>${t}</option>`).join("")}</select>`;
    const input = (b) => (b.cast ? when(b) : `<input type="${b.max > 1 ? "number" : "checkbox"}" data-buff="${b.key}" ${b.max > 1 ? `min="0" max="${b.max}" value="${b.n}"` : b.n ? "checked" : ""}>`);
    // Stacks the ability's numbers count, such as Garen's resists from kills: set here too.
    const counted = (slot) => [...new Set(abilities.filter((a) => a.slot === slot).flatMap((a) => Object.values(a.nums).flatMap((n) => [...countersIn(n.e)])))];
    const stackInput = (b) => counted(b.slot).map((c) => `<label class="chk"><input type="number" min="0" data-stack="${esc(c)}" value="${S.stacks[c] ?? 0}"> <span>Stacks for ${b.slot}</span></label>`).join("");
    const buff = (b) => `<label class="chk">${input(b)} <span><b>${b.slot} ${esc(b.name)}</b> ${says(b) || "nothing yet"}${b.cast ? ` for ${num(b.cast)} s` : b.max > 1 ? " per stack" : b.always ? " (always on)" : ""}</span></label>`;
    return `<div class="effects"><h3>${esc(champ.name)}'s ability effects</h3><div class="sit">${own.map((b) => buff(b) + stackInput(b)).join("")}</div>
      <p class="muted">"When cast" starts once that ability is used in the combo; the rest count for the whole combo while on. Not every ability is covered, and they aren't checked in the game.</p></div>`;
  }

  function statsCard({ me }) {
    const row = (label, v, extra = "") => `<div><span>${label}</span><b>${v}</b>${extra ? `<small class="muted">${extra}</small>` : ""}</div>`;
    const split = (s, unit = "") => (s.bonus > 0.5 ? `${num(s.base)} + ${num(s.bonus)}${unit}` : "");
    const p = (v) => `${num(v * 100)}%`;
    const ehp = (r) => num(me.hp.total / mitigation(r));
    return `<h2>Stats</h2><div class="statlist">
      ${row("Health", num(Math.round(me.hp.total)), split(me.hp))}${me.mana.total ? row("Mana", num(Math.round(me.mana.total))) : ""}
      ${row("Attack damage", num(me.ad.total), split(me.ad))}${row("Ability power", num(me.ap.total))}
      ${row("Armor", num(me.armor.total), split(me.armor))}${row("Magic resist", num(me.mr.total), split(me.mr))}
      ${row("Attack speed", num(me.as.total), me.as.bonus ? `+${num(me.as.bonus * 100)}%` : "")}${row("Crit chance", p(me.crit.total), me.crit.total ? `${p(me.critDamage.total)} damage` : "")}
      ${row("Ability haste", num(me.haste.total), [me.basicHaste.total ? `+${num(me.basicHaste.total)} basic` : "", me.ultHaste.total ? `+${num(me.ultHaste.total)} ultimate` : ""].filter(Boolean).join(", "))}${row("Move speed", num(Math.round(me.ms.total)))}
      ${row("Armor pen", `${num(me.lethality.total)} · ${p(me.armorPen.total)}`)}${row("Magic pen", `${num(me.magicPen.total)} · ${p(me.magicPenPct.total)}`)}
      ${row("Life steal", p(me.lifesteal.total), me.omnivamp.total ? `${p(me.omnivamp.total)} omnivamp` : "")}${row("Heal and shield power", p(me.healPower.total))}
      ${row("Health vs physical", ehp(me.armor.total))}${row("Health vs magic", ehp(me.mr.total))}</div>`;
  }

  function targetCard({ target }) {
    const groups = [["camp", "Jungle camps"], ["dragon", "Dragons"], ["epic", "Epic monsters"], ["minion", "Minions"]];
    const own = S.t.k === "dummy" || S.t.k === "ally" || S.t.own;
    const m = S.t.k === "monster" ? monsters.find((x) => x.id === S.t.id) ?? monsters[0] : null;
    const value = (k) => (S.t.k === "monster" && !S.t.own ? m[k] : S.t[k]);
    return `<h2>Target</h2><div class="cbox"><div class="crow"><select data-target="k" aria-label="Kind of target">${[["champion", "Champion"], ["dummy", "Dummy"], ["monster", "Monster or minion"], ["ally", "Ally"]].map(([k, l]) => `<option value="${k}" ${k === S.t.k ? "selected" : ""}>${l}</option>`).join("")}</select>
      ${S.t.k === "champion" ? `${champIcon(S.t.c)}${champSelect("foe", S.t.c)}<label class="rng">Level <b>${S.t.l}</b><input type="range" min="1" max="18" value="${S.t.l}" data-target="l" aria-label="Target level"></label>` : ""}
      ${m ? `<select data-target="id" aria-label="Monster">${groups.map(([k, l]) => `<optgroup label="${l}">${monsters.filter((x) => x.kind === k).map((x) => `<option value="${x.id}" ${x.id === m.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</optgroup>`).join("")}</select>` : ""}</div>
      ${S.t.k === "champion" ? slots("t", S.t.i) + (pick?.[0] === "t" ? picker() : "") : `<div class="crow">${[["hp", "Health"], ["armor", "Armor"], ["mr", "Magic resist"]].map(([k, l]) => `<label class="nf">${l}<input type="number" data-target="${k}" value="${value(k)}"></label>`).join("")}${m && own ? `<button class="link" data-reset="1">Game's values</button>` : ""}</div>`}
      <label class="rng wide">Health left <b>${S.t.p}%</b><input type="range" min="1" max="100" value="${S.t.p}" data-target="p" aria-label="Target health left"></label>
      <p class="muted">${esc(target.name)}: ${num(Math.round(target.currentHp))} of ${num(Math.round(target.hp.total))} health, ${num(target.armor.total)} armor, ${num(target.mr.total)} magic resist.${m ? " Monster values are the game files' starting values. They grow during a game, and some haven't been checked: change them above." : ""}</p></div>`;
  }

  function comboCard(x) {
    const r = x.run(S.a);
    const share = r.total / x.target.currentHp;
    const groups = new Map();
    for (const h of r.hits) {
      const name = h.kind === "attack" ? "Attacks" : h.slot ? `${h.slot[0]}${h.slot[1] ?? ""} ${abilities.find((a) => a.key === h.slot)?.name ?? ""}` : h.label;
      const g = groups.get(name) ?? groups.set(name, { name, total: 0, physical: 0, magic: 0, true: 0, n: 0 }).get(name);
      g.total += h.dealt; g[h.type] += h.dealt; g.n++;
    }
    const rows = [...groups.values()].sort((a, b) => b.total - a.total);
    const max = Math.max(1, ...rows.map((g) => g.total));
    const btn = (key, label, icon) => `<button data-add="${key}" aria-label="Add ${esc(label)}" title="${esc(label)}">${icon}<b>${key}</b></button>`;
    const ally = S.t.k === "ally";
    const f = ally ? null : x.fight();
    const list = (title, l) => (l.length ? `<h3>${title} <b>${num(Math.round(l.reduce((n, h) => n + h.amount, 0)))}</b></h3><ul class="plain">${[...l.reduce((m, h) => m.set(nameOf(h.label), (m.get(nameOf(h.label)) ?? 0) + h.amount), new Map())].map(([k, v]) => `<li>${esc(k)} <b>${num(Math.round(v))}</b></li>`).join("")}</ul>` : "");
    const nameOf = (l) => { const a = abilities.find((y) => y.key === l); return a ? `${a.key} ${a.name}` : l; };
    return `<h2>Combo</h2><div class="cbox">
      <div class="adds">${btn("A", "Attack", `<span class="icon aa">⚔</span>`)}${abilities.filter((a) => x.parts[a.key].length).map((a) => btn(a.key, a.name, abilityIcon(champ, a, version))).join("")}</div>
      <div class="seq">${S.a.map((a, i) => `<button data-drop="${i}" aria-label="Remove ${a}">${a}</button>`).join("<i>›</i>") || `<span class="muted">Add attacks and abilities above.</span>`}${S.a.length ? `<button class="link" data-drop="all">Clear</button>` : ""}</div>
      ${effectsBox(x.buffs)}
      ${ally ? "" : `<div class="result"><div><b class="big">${num(Math.round(r.total))}</b><span>damage in ${num(r.time)} s</span></div><div><b class="big">${num(Math.round(share * 100))}%</b><span>${r.left <= 0 ? "kills" : `${num(Math.round(r.left))} health left`}</span></div><div><b class="big">${num(Math.round(r.total / Math.max(1, r.time)))}</b><span>per second</span></div></div>
      <div class="hpbar" role="img" aria-label="${num(Math.round(share * 100))}% of the target's health"><i style="width:${clamp((r.left / x.target.hp.total) * 100, 0, 100)}%"></i><em style="width:${clamp(((x.target.currentHp - r.left) / x.target.hp.total) * 100, 0, 100)}%"></em></div>
      <div class="legend2">${Object.keys(TYPE_NAME).filter((t) => r.byType[t] > 0).map((t) => `<span><i class="b-${CLS[t]}"></i>${TYPE_NAME[t]} <b>${num(Math.round(r.byType[t]))}</b></span>`).join("")}</div>
      <div class="src">${rows.map((g) => `<div data-tip="${esc(`${g.name}\n${Object.keys(TYPE_NAME).filter((t) => g[t] > 0).map((t) => `${TYPE_NAME[t]} ${num(Math.round(g[t]))}`).join(", ")}${g.n > 1 ? `\n${g.n} hits` : ""}`)}"><span>${esc(g.name)}${g.n > 1 ? ` <small class="muted">×${g.n}</small>` : ""}</span><span class="sbar">${["physical", "magic", "true"].map((t) => (g[t] > 0 ? `<i class="b-${CLS[t]}" style="width:${(g[t] / max) * 100}%"></i>` : "")).join("")}</span><b>${num(Math.round(g.total))}</b><small class="muted">${num(Math.round((g.total / Math.max(1, r.total)) * 100))}%</small></div>`).join("") || `<p class="muted">No damage.</p>`}</div>
      <p class="muted">At the end: ${num(r.resists.armor)} armor and ${num(r.resists.mr)} magic resist count.</p>`}
      ${ally ? "" : `<h3>Attacking until it dies</h3><p>${fightText(f)}</p>
      <details class="fold" ${open === "fight" ? "open" : ""}><summary>How often each ability is used</summary><p class="muted">${S.a.includes("A") ? "Attacks" : "Doesn't attack (add an attack to the combo)"}, and the abilities in the combo above whenever they're ready. Empty: its cooldown. 0: never.</p>
        <div class="sit">${x.casts.map((c) => `<label class="chk"><input type="number" min="0" max="300" step="any" data-fight="${c.key}" value="${c.fixed ? c.cd : ""}" placeholder="${c.auto ? num(c.auto) : 0}"> <span><b>${c.key}</b> ${esc(c.name)}, seconds between casts${c.held ? `, held for ${num(c.held.over ?? c.held.before)} s` : ""}${!c.auto && !c.fixed ? " (no cooldown to go by: set it to include it)" : ""}</span></label>`).join("")}</div>
        <p class="muted">Mana, the target's healing and travel times aren't counted. An attack's first fifth is spent standing still. While an ability marked "held for" lasts, you don't attack or cast; its damage comes evenly or at the end, and on-hits from it count once per cast. Other charged or repeated abilities, and an ability's damage over time, land at once; burns from items and runes tick. What happens once per combo (energized attacks, Electrocute, Press the Attack) happens once.</p></details>`}
      ${list("Healing", r.heals)}${list("Shields", r.shields)}${ally && !r.heals.length && !r.shields.length ? `<p class="muted">Nothing in this combo heals or shields.</p>` : ""}</div>`;
  }

  const fightText = (f) => `${f.died === undefined ? `Not dead after ${FIGHT_SECONDS} s: ${num(Math.round(f.left))} health left` : `Dead after <b>${num(Math.round(f.died * 10) / 10)} s</b>`}, <b>${num(Math.round(f.perSecond))}</b> damage per second`;

  /** Both builds against the same target with the same combo. */
  function compareCard(x) {
    if (!S.v) return "";
    const side = (s, o) => ({ gold: o.i.reduce((n, id) => n + items[id].gold, 0), combo: s.run(S.a), fight: S.t.k === "ally" ? null : s.fight(), me: s.me });
    const now = side(x, S), old = side(setup(S.v), S.v);
    const [a, b] = S.w ? [old, now] : [now, old];
    const [oa, ob] = S.w ? [S.v, S] : [S, S.v];
    const sum = (l) => l.reduce((n, h) => n + h.amount, 0);
    // [name, value, 1 when lower is better, decimals]; Infinity is a target that doesn't die.
    const rows = [
      ["Gold", (s) => s.gold, 1],
      ...(a.fight ? [["Combo damage", (s) => s.combo.total], ["Seconds to kill", (s) => s.fight.died ?? Infinity, 1, 1], ["Damage per second until then", (s) => s.fight.perSecond]] : []),
      ["Healing in the combo", (s) => sum(s.combo.heals)], ["Shields in the combo", (s) => sum(s.combo.shields)],
      ["Health vs physical", (s) => s.me.hp.total / mitigation(s.me.armor.total)], ["Health vs magic", (s) => s.me.hp.total / mitigation(s.me.mr.total)],
      ["Attack damage", (s) => s.me.ad.total], ["Ability power", (s) => s.me.ap.total], ["Attack speed", (s) => s.me.as.total, 0, 2], ["Ability haste", (s) => s.me.haste.total], ["Move speed", (s) => s.me.ms.total],
    ].map(([name, f, low, digits = 0]) => {
      const r = (v) => (v === Infinity ? v : Math.round(v * 10 ** digits) / 10 ** digits);
      return { name, low: !!low, a: r(f(a)), b: r(f(b)) };
    }).filter((r) => r.a || r.b);
    const show = (v) => (v === Infinity ? `over ${FIGHT_SECONDS}` : num(v));
    const cell = (r, v, o) => `<td>${v !== o && v < o === r.low ? `<b>${show(v)}</b>` : show(v)}</td>`;
    const diff = (r) => (r.a === r.b ? "same" : Number.isFinite(r.b - r.a) ? `${r.b > r.a ? "+" : "−"}${num(Math.abs(r.b - r.a))}` : "");
    const icons = (o) => `<span class="mini2">${o.i.map((id) => itemIcon(id, "icon xs")).join("")}${o.k[0] ? runeIcon(o.k[0], "icon xs") : ""}</span>`;
    return `<h2>Builds compared</h2><div class="cbox"><table class="cmp"><thead><tr><td></td><th scope="col">A ${icons(oa)}</th><th scope="col">B ${icons(ob)}</th><th scope="col">B vs A</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><th scope="row">${r.name}</th>${cell(r, r.a, r.b)}${cell(r, r.b, r.a)}<td class="muted">${diff(r)}</td></tr>`).join("")}</tbody></table>
      <p class="muted">Same champion, level, ranks, target and combo. Bold is better.</p></div>`;
  }

  function abilityCard(x) {
    const base = { level: S.l, me: x.me, target: x.target, melee: x.me.melee, stacks: S.stacks, epics: x.me.epics };
    const reduce = (type, v) => {
      if (type === "heal" || type === "shield") return v * (1 + x.me.healPower.total) * (1 + (type === "heal" ? x.me.healsReceived : x.me.shieldsReceived).total);
      const r = type === "true" ? 0 : type === "physical" ? effectiveResist(x.target.armor.total, { cut: x.reduce.armor, flatCut: x.reduce.armorFlat, pen: x.me.armorPen.total, flatPen: x.me.lethality.total }) : effectiveResist(x.target.mr.total, { cut: x.reduce.mr, flatCut: x.reduce.mrFlat, pen: x.me.magicPenPct.total, flatPen: x.me.magicPen.total });
      return v * mitigation(r) * (1 + x.dealt);
    };
    const name = { physical: "physical", magic: "magic", true: "true", heal: "healing", shield: "shield" };
    return `<h2>Abilities <span class="muted">against ${esc(x.target.name)}, before item and rune effects</span></h2><div class="alist">${abilities.map((a) => {
      const rank = x.ranks[a.key];
      const ev = { ...base, rank };
      const cd = a.cd?.length ? a.cd[Math.min(Math.max(rank, 1), a.cd.length) - 1] : 0;
      return `<div class="abil ${rank < 1 ? "off" : ""}"><div class="ah">${abilityIcon(champ, a, version)}<div><b>${a.key} · ${esc(a.name)}</b><small class="muted">${rank < 1 ? "Not learned" : `${a.slot === "P" ? "Passive" : `Rank ${rank}`}${cd ? ` · ${num(cooldown(cd, hasteFor(x.me, a.slot)))} s cooldown` : ""}${a.cost?.length ? ` · ${num(a.cost[Math.min(Math.max(rank, 1), a.cost.length) - 1])} ${esc((a.res ?? "").toLowerCase())}` : ""}`}</small></div></div>
        ${abilityText(a, ev, { melee: x.me.melee })}
        ${x.parts[a.key].length ? `<div class="parts">${x.parts[a.key].map((p, i) => { const raw = partAmount(p, ev); return `<div><i class="b-${CLS[p.type] ?? p.type}"></i><span>${num(Math.round(raw))} ${name[p.type]}${p.most ? " at most" : ""}${["heal", "shield"].includes(p.type) ? "" : ` → <b>${num(Math.round(reduce(p.type, raw)))}</b>`}</span><label>×<input type="number" min="0" max="100" step="any" ${p.follow && p.follow.term === undefined ? `value="" placeholder="auto" title="Counted from the combo: what's on the target when it lands. Type a number to set it yourself."` : `value="${p.times}"`} data-part="${a.key}:${i}" aria-label="Times counted"></label><select data-when="${a.key}:${i}" aria-label="When it counts"><option value="cast" ${p.on === "cast" ? "selected" : ""}>per cast</option>${p.rule === "attack" ? `<option value="attack" ${p.on === "attack" && !p.all ? "selected" : ""}>${attackRule(p.base)}</option>` : ""}<option value="${p.rule === "attack" ? "all" : "attack"}" ${p.on === "attack" && (p.rule !== "attack" || p.all) ? "selected" : ""}>per attack</option>${["heal", "shield"].includes(p.type) ? "" : `<option value="instead" ${p.on === "instead" ? "selected" : ""}>instead of attack damage${p.on === "instead" && p.rule ? ` (${p.once ? "once" : "after a cast"})` : ""}</option>`}</select></div>`; }).join("")}
        ${a.slot === "P" ? "" : `<label class="chk"><input type="checkbox" data-hit="${a.key}" ${x.onHit[a.key] ? "checked" : ""}> <span>Applies on-hit effects</span></label>`}</div>` : `<p class="muted nocount">No damage, healing or shield of its own is counted.</p>`}</div>`;
    }).join("")}</div>`;
  }

  function gapsCard(x) {
    const gaps = gapsOf(x.b, data);
    const foeGaps = S.t.k === "champion" && S.t.i.length ? ["The target's items count for their stats only."] : [];
    return `<h2>What's not included</h2><ul class="plain pad2">${[...gaps, ...foeGaps, "How abilities hit is read from their texts and can be wrong: check the counts above for your champion.", "Effects that only last part of a fight count for the whole combo unless they build up in it."].map((g) => `<li>${esc(g)}</li>`).join("")}</ul>
      <p class="muted note">Game data from patch ${esc(ver.patch)}, from the game's own files. Not checked against the practice tool yet.</p>`;
  }

  // ---------- drawing and events ----------

  function draw(what = "all") {
    const x = setup();
    const set = (id, html) => { const el = $(`#${id}`); if (el) el.innerHTML = html; };
    if (what !== "results") { set("c-build", buildCard()); set("c-target", targetCard(x)); }
    else set("c-target", targetCard(x));
    results(x, set);
    set("c-gaps", gapsCard(x));
    save();
  }
  function results(x, set) {
    set("c-stats", statsCard(x)); set("c-combo", comboCard(x)); set("c-abil", abilityCard(x)); set("c-cmp", compareCard(x));
    const el = $("#c-cmp");
    if (el) el.hidden = !S.v;
  }

  await loadChamps();
  if (!here()) return null;
  view.innerHTML = `<div class="chead"><h1>Calculator</h1><button class="link" id="share">Copy link to this build</button></div>
    <div class="calc"><div><div class="card" id="c-build"></div><div class="card" id="c-target"></div></div><div><div class="card" id="c-combo"></div><div class="card" id="c-cmp" hidden></div></div><div><div class="card" id="c-stats"></div></div></div>
    <div class="card gap" id="c-abil"></div><div class="card" id="c-gaps"></div>`;
  draw();

  const swap = async (f) => { f(); await loadChamps(); if (here()) draw(); };
  view.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.slot) { pick = pick === d.slot ? null : d.slot; search = ""; return draw(); }
    if (d.build) {
      const mine = () => Object.fromEntries(OWN.map((k) => [k, S[k]]));
      if (d.build === "new") { S.v = structuredClone(mine()); S.w = 1; } // the copy stays as A
      else if (d.build === "drop") { S.v = null; S.w = 0; }
      else if (Number(d.build) !== S.w) { const shown = mine(); Object.assign(S, S.v, { v: shown, w: Number(d.build) }); }
      pick = null;
      delete S.tree2;
      return draw();
    }
    if (d.close) { pick = null; return draw(); }
    if (d.take !== undefined) {
      const list = pick[0] === "m" ? S.i : S.t.i, n = Math.min(Number(pick[1]), list.length);
      if (d.take === "0") list.splice(n, 1); else list[n] = Number(d.take);
      const next = list.length;
      pick = d.take !== "0" && next < 6 ? `${pick[0]}${next}` : null;
      search = "";
      return draw();
    }
    if (d.tree) {
      open = "runes";
      const id = Number(d.tree.slice(1)), t1 = S.k.length ? treeOf(S.k[0]) : null;
      if (d.tree[0] === "1") { if (t1?.id !== id) { const t = runeFile.trees.find((t) => t.id === id); S.k = [t.slots[0][0].id, ...S.k.slice(1).filter((r) => treeOf(r) !== t1 && treeOf(r) !== t)]; } }
      else { S.k = S.k.filter((r, i) => i === 0 || treeOf(r) === t1); S.tree2 = String(id); }
      return draw();
    }
    if (d.rune) {
      open = "runes";
      const id = Number(d.rune), t = treeOf(id), t1 = treeOf(S.k[0]);
      const slotOf = (r) => t.slots.findIndex((s) => s.some((y) => y.id === r));
      if (t === t1) {
        if (slotOf(id) === 0) S.k[0] = id;
        else S.k = S.k.includes(id) ? S.k.filter((r) => r !== id) : [...S.k.filter((r, i) => i === 0 || treeOf(r) !== t || slotOf(r) !== slotOf(id)), id];
      } else if (S.k.includes(id)) S.k = S.k.filter((r) => r !== id);
      else {
        let mine = S.k.filter((r) => treeOf(r) === t && slotOf(r) !== slotOf(id));
        if (mine.length > 1) mine = mine.slice(1);
        S.k = [...S.k.filter((r) => treeOf(r) !== t), ...mine, id];
      }
      return draw();
    }
    if (d.shard) { open = "runes"; const [n, id] = d.shard.split(":").map(Number); S.s[n] = id; return draw(); }
    if (d.add) { S.a.push(d.add); return draw("results"); }
    if (d.drop) { if (d.drop === "all") S.a = []; else S.a.splice(Number(d.drop), 1); return draw("results"); }
    if (d.autorank) { S.r = null; return draw(); }
    if (d.reset) { S.t.own = false; return draw(); }
    if (b.id === "share") {
      const done = (t) => { b.textContent = t; };
      navigator.clipboard?.writeText(location.href).then(() => done("Link copied"), () => done("Copy it from the address bar")) ?? done("Copy it from the address bar");
    }
  };
  const change = (e, live) => {
    const el = e.target, d = el.dataset ?? {};
    if (el.id === "champ" && !live) return swap(() => { S.c = el.value; S.parts = {}; S.hit = {}; S.stacks = {}; S.r = null; S.a = null; S.f = {}; S.u = {}; });
    if (el.id === "foe" && !live) return swap(() => { S.t.c = el.value; });
    if (d.target) {
      if (d.target === "k") return live ? null : swap(() => { S.t.k = el.value; S.t.own = false; pick = null; });
      if (d.target === "id") { if (live) return null; S.t.id = el.value; S.t.own = false; return draw(); }
      const v = Number(el.value);
      if (el.value === "" || !Number.isFinite(v)) return null;
      if (["hp", "armor", "mr"].includes(d.target)) {
        if (live) return null;
        if (S.t.k === "monster" && !S.t.own) { const m = monsters.find((y) => y.id === S.t.id) ?? monsters[0]; Object.assign(S.t, { hp: m.hp, armor: m.armor, mr: m.mr, own: true }); }
        S.t[d.target] = d.target === "hp" ? clamp(v, 1, 100000) : clamp(v, -200, 2000);
        return draw();
      }
      S.t[d.target] = d.target === "l" ? clamp(v, 1, 18) : clamp(v, 1, 100);
      return live ? slide() : draw();
    }
    if (d.set) {
      if (d.set === "crit") S.crit = el.value;
      else { if (el.value === "") return null; S[d.set] = d.set === "l" ? clamp(Number(el.value), 1, 18) : d.set === "m" ? clamp(Number(el.value), 0, 60) : clamp(Number(el.value), 1, 100); }
      if (d.set !== "l") open = "sit";
      return live && d.set !== "l" ? null : live ? slide() : draw();
    }
    if (live) return null;
    if (d.rank) { S.r = { ...baseRanks(), [d.rank]: Number(el.value) }; return draw(); }
    for (const [key, kind, fields] of [["x", "extra", EXTRA], ["d", "reduce", REDUCE]]) if (d[kind]) { open = "extra"; S[key] = byHand(fields, { ...S[key], [d[kind]]: el.value }); return draw(); }
    if (d.buff) {
      if (el.tagName === "SELECT") { if (el.value === "") delete S.u[d.buff]; else S.u[d.buff] = Number(el.value); } else S.u[d.buff] = el.type === "checkbox" ? (el.checked ? 1 : 0) : clamp(Math.floor(Number(el.value)), 0, Number(el.max));
      return draw();
    }
    if (d.fight) { open = "fight"; if (el.value === "") delete S.f[d.fight]; else S.f[d.fight] = clamp(Number(el.value), 0, 300); return draw("results"); }
    if (d.opt) { open = "sit"; if (el.type === "checkbox") S.opt[d.opt] = el.checked ? 1 : 0; else if (el.value === "") delete S.opt[d.opt]; else S.opt[d.opt] = clamp(Number(el.value), 0, Number(el.max) || 1e6); return draw(); }
    if (d.stack !== undefined) { open = "sit"; S.stacks[d.stack] = Math.max(0, Number(el.value) || 0); return draw(); }
    if (d.part || d.when) {
      const [key, i] = (d.part ?? d.when).split(":");
      const own = (S.parts[key] ??= {})[i] ??= {};
      if (d.part && el.value === "") { delete own.times; return draw(); }
      own[d.part ? "times" : "on"] = d.part ? clamp(Number(el.value), 0, 100) : el.value;
      if (d.when && el.value !== "cast" && !Number(setup().parts[key]?.[i]?.times)) S.parts[key][i].times = 1;
      return draw("results");
    }
    if (d.hit) { S.hit[d.hit] = el.checked; return draw("results"); }
  };
  /** While a slider moves: keep it in place and update everything else. */
  function slide() {
    const x = setup();
    for (const el of view.querySelectorAll("input[type=range]")) {
      const v = el.dataset.set === "l" ? S.l : el.dataset.target === "l" ? S.t.l : `${S.t.p}%`;
      const b = el.parentElement?.querySelector("b");
      if (b) b.textContent = v;
    }
    const set = (id, html) => { const el = $(`#${id}`); if (el) el.innerHTML = html; };
    results(x, set);
  }
  view.onchange = (e) => change(e, false);
  view.oninput = (e) => {
    if (e.target.id === "isearch") {
      search = e.target.value;
      const at = e.target.selectionStart;
      draw();
      const el = $("#isearch");
      el?.focus();
      el?.setSelectionRange?.(at, at);
      return;
    }
    change(e, true);
  };
  return () => { view.onclick = view.onchange = view.oninput = null; };
}
