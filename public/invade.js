// InvadeOrNot: one pair of junglers, every level, every head start. Computed here in the browser from both champions'
// most common jungle builds; nothing is stored.

import { gameData } from "./abilities.js";
import { COMBOS } from "./combos.js";
import { CONDITIONS, bestOrders, duel, jungleBuild, levelMinutes, needed, prepare } from "./duel.js";
import { SHARDS } from "./engine.js";

const LEVELS = [2, 3, 4, 6, 8, 9, 11, 13, 16, 18];
const HEADS = [-5, -3, -1, 0, 1, 3, 5]; // B first ... A first
const ULTS = [[true, true, "Both"], [true, false, "Only A"], [false, true, "Only B"], [false, false, "Neither"]];
const JUNGLERS = Object.keys(COMBOS);

/** A's real jungle record against B: A's row first, else B's row turned around. { g, w } with w A's wins, or null. */
export function realRecord(rowA, rowB, keyA, keyB) {
  const own = rowA?.vs?.[keyB];
  if (own?.[0]) return { g: own[0], w: own[1] };
  const theirs = rowB?.vs?.[keyA];
  return theirs?.[0] ? { g: theirs[0], w: theirs[0] - theirs[1] } : null;
}

/** Share of the table's fights A wins, a draw counting half. */
export function modelShare(rows) {
  const cells = rows.flatMap((r) => r.cells);
  return cells.length ? cells.reduce((s, c) => s + (c.winner === 0 ? 1 : c.winner === null ? 0.5 : 0), 0) / cells.length : 0.5;
}

/** A's usual jungle opponents among the listed junglers: [{ id, g, w }], most games first. keyToId: champion key -> id. */
export function usualOpponents(row, keyToId, self, max = 8) {
  const least = Math.max(5, Math.round((row?.games ?? 0) * 0.01));
  return Object.entries(row?.vs ?? {}).map(([k, [g, w]]) => ({ id: keyToId[k], g, w }))
    .filter((x) => x.id && x.id !== self && x.g >= least).sort((a, b) => b.g - a.g).slice(0, max);
}

const pill = (share, few = false) => `<span class="wrp ${few ? "few" : share >= 0.52 ? "win" : share <= 0.48 ? "loss" : ""}">${Math.round(share * 100)}%</span>`;
const FEW = 30; // games: fewer than this and a real win rate is mostly noise

export const clock = (min) => { const s = Math.round(min * 60); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

/** Draws the page into view. query: the site's filters (tier, patch, server, players) for the builds. */
export async function viewInvade({ view, params, dd, esc, api, query }) {
  document.title = "InvadeOrNot · Rift Stats";
  view.innerHTML = `<div class="invade"><h1>InvadeOrNot</h1><p class="empty">Loading…</p></div>`;
  const root = view.querySelector(".invade"); // listeners go here, so they leave with the page
  const [items, runeFile, ver] = await Promise.all(["items", "runes", "version"].map(gameData));
  const data = { items, runes: Object.fromEntries(runeFile.trees.flatMap((t) => t.slots.flat().map((r) => [r.id, r]))), shards: runeFile.shards };
  const byId = Object.fromEntries(Object.entries(dd.champs).map(([key, c]) => [c.id, { ...c, key }]));
  const list = JUNGLERS.filter((id) => byId[id] && ver.champions.includes(id)).sort((a, b) => (byId[a].name < byId[b].name ? -1 : 1));
  const keyToId = Object.fromEntries(list.map((id) => [byId[id].key, id]));
  const pickOr = (v, d) => (list.includes(v) ? v : list.includes(d) ? d : list[0]); // the default may be missing too
  const S = { a: pickOr(params.get("a"), "LeeSin"), b: pickOr(params.get("b"), "JarvanIV"), u: Math.min(3, Math.max(0, Number(params.get("u")) || 0)), cell: params.get("c") || "6:0" };
  // Conditions each side arrives with (CONDITIONS in duel.js), off unless switched on.
  const conds = (id, v) => (v ?? "").split(",").filter((k) => (CONDITIONS[id] ?? []).some((c) => c.key === k));
  S.xa = conds(S.a, params.get("xa")); S.xb = conds(S.b, params.get("xb"));
  if (S.b === S.a) S.b = list.find((id) => id !== S.a);

  const icon = (id, cls = "icon") => `<img class="${cls}" src="https://ddragon.leagueoflegends.com/cdn/${dd.v}/img/champion/${id}.png" alt="" width="36" height="36">`;
  const itemIcon = (id) => (items[id] ? `<img class="icon xs" src="https://ddragon.leagueoflegends.com/cdn/${dd.v}/img/item/${items[id].icon}" alt="" data-tip="${esc(items[id].name)}" width="22" height="22">` : "");
  const runeIcon = (id) => (data.runes[id] ? `<img class="icon xs" src="https://ddragon.leagueoflegends.com/cdn/img/${data.runes[id].icon}" alt="" data-tip="${esc(data.runes[id].name)}" width="22" height="22">` : "");
  const name = (id) => esc(byId[id]?.name ?? id);
  const save = () => history.replaceState(null, "", `#/invade?a=${S.a}&b=${S.b}&u=${S.u}&c=${S.cell}${S.xa.length ? `&xa=${S.xa.join(",")}` : ""}${S.xb.length ? `&xb=${S.xb.join(",")}` : ""}`);

  const sides = {}; // id -> { champ, row }
  async function load(id) {
    if (sides[id]) return sides[id];
    const [champ, res] = await Promise.all([gameData(`champions/${id}`), api(`/api/champion?id=${byId[id].key}&${query}`)]);
    return (sides[id] = { champ, row: res.roles?.find((r) => r.role === "JUNGLE") ?? null });
  }

  let table = null, trust = null; // trust: the usual opponents' rows, once asked for
  const record = (x, y) => realRecord(sides[x]?.row, sides[y]?.row, byId[x].key, byId[y].key);
  function compute(a, b, xa = S.xa, xb = S.xb) {
    const [ua, ub] = ULTS[S.u];
    return LEVELS.map((level) => {
      const ult = level >= 6;
      const [A, B] = bestOrders(
        prepare({ champ: a.champ, ...jungleBuild(a.row, level, data, a.champ), ult: ult && ua, conditions: xa }, data),
        prepare({ champ: b.champ, ...jungleBuild(b.row, level, data, b.champ), ult: ult && ub, conditions: xb }, data), data);
      const cells = HEADS.map((head) => ({ head, ...duel(A, B, data, { head }) }));
      return { level, A, B, cells, need: needed(cells), when: [levelMinutes(a.row), levelMinutes(b.row)] };
    });
  }

  const pickers = () => `<div class="iv-pick">
      <label class="iv-side a">${icon(S.a, "icon lg")}<select id="iv-a" aria-label="Your jungler">${list.map((id) => `<option value="${id}" ${id === S.a ? "selected" : ""}>${name(id)}</option>`).join("")}</select></label>
      <button class="iv-swap" id="iv-swap" aria-label="Swap sides" data-tip="Swap sides">⇄</button>
      <label class="iv-side b"><select id="iv-b" aria-label="Enemy jungler">${list.map((id) => `<option value="${id}" ${id === S.b ? "selected" : ""}>${name(id)}</option>`).join("")}</select>${icon(S.b, "icon lg")}</label>
    </div>
    <div class="bar"><span class="muted">Ultimates ready</span><div class="tabs" role="group" aria-label="Ultimates ready">${ULTS.map(([, , l], n) => `<button data-ult="${n}" aria-pressed="${S.u === n}">${l === "Only A" ? `Only ${name(S.a)}` : l === "Only B" ? `Only ${name(S.b)}` : l}</button>`).join("")}</div>${conditionBar()}</div>`;

  /** A pressed-or-not button per condition the two junglers can arrive with. */
  function conditionBar() {
    const buttons = [["a", S.a, S.xa], ["b", S.b, S.xb]].flatMap(([side, id, on]) => (CONDITIONS[id] ?? []).map((c) =>
      `<button data-cond="${side}:${c.key}" aria-pressed="${on.includes(c.key)}" data-tip="${esc(c.tip)}">${icon(id, "icon xs")} ${esc(c.label)}</button>`));
    return buttons.length ? `<div class="tabs iv-conds" role="group" aria-label="Arrives with">${buttons.join("")}</div>` : "";
  }

  /** "Lee Sin by 230": the winner's color, stronger the more health is left. */
  function cell(r, c) {
    const key = `${r.level}:${c.head}`;
    if (c.winner === null) return `<td><button class="iv-cell even" data-cell="${key}" aria-pressed="${S.cell === key}" data-tip="Even">=</button></td>`;
    const share = c.left[c.winner] / c.max[c.winner];
    const tip = `${c.winner ? name(S.b) : name(S.a)} wins with ${Math.round(c.left[c.winner])} of ${Math.round(c.max[c.winner])} health${c.finished ? ` after ${c.time.toFixed(1)} s` : ", not over in 30 s (ahead on health)"}`;
    return `<td><button class="iv-cell ${c.winner ? "b" : "a"} ${c.finished ? "" : "open"}" style="--s:${(0.15 + 0.85 * Math.min(1, share * 1.6)).toFixed(2)}" data-cell="${key}" aria-pressed="${S.cell === key}" data-tip="${esc(tip)}">${icon(c.winner ? S.b : S.a, "icon xs")}<b>${Math.round(c.left[c.winner])}</b></button></td>`;
  }

  const headLabel = (h) => (h === 0 ? `<span class="iv-even">Even</span>` : `${icon(h > 0 ? S.a : S.b, "icon xs")}<span>${Math.abs(h)} s</span>`);
  function headline(rows) {
    const even = (w) => rows.filter((r) => r.cells.find((c) => c.head === 0).winner === w).map((r) => r.level);
    const span = (ls) => (!ls.length ? "no level" : ls.length === rows.length ? "every level" : `level${ls.length > 1 ? "s" : ""} ${ls.join(", ")}`);
    const r = rows.find((x) => x.level === Number(S.cell.split(":")[0])) ?? rows[3];
    const [na, nb] = r.need;
    const line = (n, who, other) => (n === null ? `${who} can't win at level ${r.level}, even starting ${HEADS.at(-1)} s early`
      : n < 0 ? `${who} wins at level ${r.level} even when ${other} starts ${-n} s early`
      : n === 0 ? `${who} wins at level ${r.level} from an even start` : `${who} needs ${other} held back ${n} s at level ${r.level}`);
    return `<div class="iv-head">
      <div class="iv-verdict a"><b>${name(S.a)}</b> wins an even fight at ${span(even(0))}</div>
      <div class="iv-verdict b"><b>${name(S.b)}</b> wins an even fight at ${span(even(1))}</div>
      <p class="muted">${line(na, name(S.a), name(S.b))}. ${line(nb, name(S.b), name(S.a))}.</p>${real(rows)}</div>`;
  }

  /** The model's share of fights next to the real jungle games between the two. */
  function real(rows) {
    const m = modelShare(rows), r = record(S.a, S.b);
    const games = r ? `${pill(r.w / r.g, r.g < FEW)}<small class="muted">${r.g.toLocaleString()} games${r.g < FEW ? ", too few to tell" : ""}</small>` : `<small class="muted">No games between them yet</small>`;
    return `<div class="iv-real" data-tip="${esc(`${name(S.a)}'s share of the ${rows.length * HEADS.length} fights in the table, and ${name(S.a)}'s win rate in real games where both jungled`)}">
      <span>${icon(S.a, "icon xs")}<span class="muted">Fights won</span>${pill(m)}</span><span><span class="muted">Real games won</span>${games}</span></div>`;
  }

  /** A against its usual opponents: fights won in the model, games won for real, biggest gap first. */
  function trustCard() {
    if (!trust) return `<div class="card iv-trust"><button class="iv-check" id="iv-check">${icon(S.a, "icon xs")} Check ${name(S.a)} against usual opponents</button></div>`;
    if (!trust.length) return `<div class="card iv-trust"><p class="empty">${name(S.a)} has no usual jungle opponents with enough games.</p></div>`;
    return `<div class="card iv-trust"><h2>${icon(S.a, "icon xs")} ${name(S.a)}: model vs real <span class="muted">biggest gap first</span></h2>
      <div class="iv-tlist"><div class="iv-trow colhead"><span></span><span>Fights won</span><span>Games won</span><span>Gap</span></div>
      ${trust.map((x) => `<button class="iv-trow" data-opp="${x.id}" data-tip="${esc(`${x.g.toLocaleString()} games against ${name(x.id)}`)}">
        <span class="n">${icon(x.id, "icon xs")}${name(x.id)}</span>${x.model === null ? `<span class="muted">No jungle games</span>` : pill(x.model)}${pill(x.w / x.g, x.g < FEW)}
        <b class="gap">${x.model === null ? "–" : `${x.model >= x.w / x.g ? "+" : "−"}${Math.round(Math.abs(x.model - x.w / x.g) * 100)}`}</b></button>`).join("")}</div>
      <p class="muted note">Fights won: ${name(S.a)}'s share of the table's fights (this ultimate setting). Games won: real games where both jungled. Real matchups almost all sit near 50%, so a gap doesn't mean the fight is wrong.</p></div>`;
  }

  async function check() {
    const a = sides[S.a], opps = usualOpponents(a.row, keyToId, S.a);
    const out = [];
    for (const o of opps) {
      const b = await load(o.id).catch(() => null);
      out.push({ ...o, model: b?.row ? modelShare(compute(a, b, S.xa, [])) : null });
      await new Promise((r) => setTimeout(r, 0)); // let the page breathe between pairs
    }
    if (!location.hash.startsWith("#/invade") || sides[S.a] !== a) return;
    const gap = (x) => (x.model === null ? -1 : Math.abs(x.model - x.w / x.g));
    trust = out.sort((x, y) => gap(y) - gap(x));
    paint();
  }

  /** When each side reaches the level: one clock (the earlier), both on hover, "~" when either is the fixed estimate. */
  function when(r) {
    const [wa, wb] = r.when, l = r.level;
    const guess = !wa.measured[l] || !wb.measured[l];
    const tip = [[S.a, wa], [S.b, wb]].map(([id, w]) => `${name(id)} ${clock(w[l])}${w.measured[l] ? "" : " (estimate)"}`).join(" · ");
    return `<small class="muted iv-when" data-tip="${esc(tip)}">${guess ? "~" : ""}${clock(Math.min(wa[l], wb[l]))}</small>`;
  }

  function grid(rows) {
    return `<div class="card"><div class="tscroll"><table class="iv-table">
      <thead><tr><th>Level</th>${HEADS.map((h) => `<th class="iv-h">${headLabel(h)}</th>`).join("")}</tr>
        <tr class="iv-sub"><th></th><th colspan="3">${name(S.b)} starts first</th><th></th><th colspan="3">${name(S.a)} starts first</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><th><b>${r.level}</b>${when(r)}</th>${r.cells.map((c) => cell(r, c)).join("")}</tr>`).join("")}</tbody>
    </table></div><p class="muted note">Cells: who wins and the health they have left. Head start: how long one side hits before the other can act. Both play the order of their usual combo that does best (↻ marks a reordered one), then use whatever is ready. Every ability hits. Smite, the jungle pet and Ignite (when the pair is usual) count; Flash changes nothing. Builds are each champion's most common jungle runes and item order, bought through the recipes at their last recall; stacking runes grow with the minute.</p></div>`;
  }

  function sideCard(X, c, n, id) {
    const keys = X.combo ? X.combo.split(" ") : [];
    return `<div class="iv-card ${n ? "b" : "a"}">
      <div class="iv-who">${icon(id)}<b>${name(id)}</b><span class="muted">${["Q", "W", "E", "R"].map((s) => `${s}${X.ranks[s] ?? 0}`).join(" ")}</span></div>
      <div class="iv-hp" role="img" aria-label="${Math.round(c.left[n])} of ${Math.round(c.max[n])} health left"><i style="width:${(100 * c.left[n]) / c.max[n]}%"></i><span>${Math.round(c.left[n])} / ${Math.round(c.max[n])}</span></div>
      <div class="iv-items">${X.build.items.map(itemIcon).join("") || `<span class="muted">Only the starting items</span>`}</div>
      <small class="muted">${X.recall === null ? "Before the first recall" : `Bought at ${clock(X.recall)} with ${Math.round(X.budget).toLocaleString()} gold`}</small>
      <div class="iv-runes">${X.build.runes.map(runeIcon).join("")}<span class="iv-shards" data-tip="${esc(X.build.shards.map((id) => SHARDS[id]?.[0] ?? id).join(" · "))}">${X.build.shards.length} shards</span></div>
      <div class="iv-combo">${keys.length ? keys.map((k) => `<span class="key ${k === "AA" || k === "EAA" ? "aa" : ""}">${k === "EAA" ? "AA+" : k}</span>`).join("") : `<span class="muted">Best ready ability first</span>`}${X.written ? `<span class="iv-reorder" data-tip="${esc(`Reordered; usual: ${X.written.replace(/EAA/g, "AA+")}`)}" aria-label="Reordered combo">↻</span>` : ""}</div>
      ${X.gaps?.length ? `<ul class="iv-gaps" aria-label="Not modeled">${X.gaps.map(([k, t]) => `<li data-tip="Not modeled: the fight leaves this out"><span class="key">${k}</span>${esc(t)}</li>`).join("")}</ul>` : ""}
    </div>`;
  }

  /** Both health lines over the fight. */
  function chart(r, c) {
    const W = 560, H = 150, pad = 28;
    const end = Math.max(1, c.time);
    const pts = [0, 1].map((n) => {
      // c.max is the health cap at the end: take back what a form gave (grow) or took away (shrink) on the way.
      let hp = c.log.reduce((v, e) => (e.who !== n ? v : e.kind === "grow" ? v - e.amount : e.kind === "shrink" ? v + e.amount : v), c.max[n]), shield = 0, cap = hp;
      const out = [[0, hp]];
      for (const e of c.log) {
        if (e.who === n && e.kind === "grow") { cap += e.amount; hp += e.amount; out.push([e.t, hp]); continue; }
        if (e.who === n && e.kind === "shrink") { cap -= e.amount; hp = Math.min(hp, cap); out.push([e.t, hp]); continue; }
        if (e.kind === "hit" && e.who !== n) { const soak = Math.min(shield, e.amount); shield -= soak; hp -= e.amount - soak; out.push([e.t, Math.max(0, hp)]); }
        else if (e.who === n && e.kind === "heal") { hp += e.amount; out.push([e.t, hp]); }
        else if (e.who === n && e.kind === "shield") shield += e.amount;
      }
      out.push([end, Math.max(0, hp)]);
      return out;
    });
    const top = Math.max(...pts.flat().map(([, v]) => v));
    const X = (t) => pad + (t / end) * (W - pad - 8), Y = (v) => 8 + (1 - v / top) * (H - 28);
    const line = (p) => p.map(([t, v], i) => `${i ? "L" : "M"}${X(t).toFixed(1)},${Y(v).toFixed(1)}`).join("");
    const ccs = c.log.filter((e) => e.kind === "cc").map((e) => `<rect class="iv-cc ${e.who ? "b" : "a"}${e.silence ? " silence" : ""}" x="${X(e.t)}" y="${H - 18}" width="${Math.max(2, X(e.t + e.amount) - X(e.t))}" height="5" rx="2"><title>${esc(`${e.who ? name(S.b) : name(S.a)} ${e.key}: ${e.word} ${e.amount.toFixed(2)} s`)}</title></rect>`).join("");
    const ticks = Array.from({ length: Math.floor(end) + 1 }, (_, i) => i).filter((i) => i % (end > 12 ? 5 : 2) === 0);
    return `<svg class="iv-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Health over the fight">
      <line class="axis" x1="${pad}" x2="${W - 8}" y1="${Y(0)}" y2="${Y(0)}"/>
      ${ticks.map((i) => `<text x="${X(i)}" y="${H - 2}" text-anchor="middle">${i}s</text>`).join("")}
      <path class="a" d="${line(pts[0])}"/><path class="b" d="${line(pts[1])}"/>${ccs}</svg>
      <div class="legend"><span><i class="a"></i>${name(S.a)}</span><span><i class="b"></i>${name(S.b)}</span><span><i class="cc"></i>Stunned, knocked up and the like</span>${c.log.some((e) => e.silence) ? `<span><i class="cc silence"></i>Silenced: no spells</span>` : ""}</div>`;
  }

  function detail(rows) {
    const [l, h] = S.cell.split(":").map(Number);
    const r = rows.find((x) => x.level === l) ?? rows[3];
    const c = r.cells.find((x) => x.head === h) ?? r.cells[3];
    const start = c.head === 0 ? "Even start" : `${c.head > 0 ? name(S.a) : name(S.b)} starts ${Math.abs(c.head)} s early`;
    return `<div class="card iv-detail"><h2>Level ${r.level} <span class="muted">${start} · ${c.finished ? `over in ${c.time.toFixed(1)} s` : "not over in 30 s"}</span></h2>
      <div class="iv-cards">${sideCard(r.A, c, 0, S.a)}${sideCard(r.B, c, 1, S.b)}</div>${chart(r, c)}</div>`;
  }

  async function draw() {
    let a, b;
    try {
      [a, b] = await Promise.all([load(S.a), load(S.b)]);
    } catch (e) {
      root.innerHTML = `<h1>InvadeOrNot</h1>${pickers()}<p class="empty error">${esc(e.message || e)}</p>`;
      return;
    }
    if (!location.hash.startsWith("#/invade")) return;
    const missing = [[S.a, a], [S.b, b]].filter(([, s]) => !s.row).map(([id]) => name(id));
    if (missing.length) {
      root.innerHTML = `<h1>InvadeOrNot</h1>${pickers()}<p class="empty">No jungle games recorded for ${missing.join(" or ")} with these filters.</p>`;
      return;
    }
    table = compute(a, b);
    paint();
  }
  function paint() {
    root.innerHTML = `<h1>InvadeOrNot</h1>${pickers()}${headline(table)}<div class="iv-grid">${grid(table)}${detail(table)}</div>${trustCard()}`;
  }

  root.addEventListener("change", (e) => {
    if (e.target.id === "iv-a" || e.target.id === "iv-b") {
      const was = S.a;
      S[e.target.id === "iv-a" ? "a" : "b"] = e.target.value;
      if (S.a === S.b) S[e.target.id === "iv-a" ? "b" : "a"] = list.find((id) => id !== S.a);
      if (S.a !== was) trust = null;
      S.xa = conds(S.a, S.xa.join(",")); S.xb = conds(S.b, S.xb.join(","));
      save(); draw();
    }
  });
  root.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.id === "iv-check") { t.disabled = true; t.textContent = "Checking…"; check(); }
    else if (t.dataset.opp) { S.b = t.dataset.opp; save(); draw(); }
    else if (t.id === "iv-swap") { trust = null; [S.a, S.b] = [S.b, S.a]; [S.xa, S.xb] = [S.xb, S.xa]; S.u = [0, 2, 1, 3][S.u]; const [l, h] = S.cell.split(":"); S.cell = `${l}:${-Number(h)}`; save(); draw(); }
    else if (t.dataset.cond) {
      const [side, key] = t.dataset.cond.split(":"), k = side === "a" ? "xa" : "xb";
      const off = (CONDITIONS[side === "a" ? S.a : S.b] ?? []).find((c) => c.key === key)?.excludes ?? [];
      S[k] = S[k].includes(key) ? S[k].filter((x) => x !== key) : [...S[k].filter((x) => !off.includes(x)), key];
      if (side === "a") trust = null;
      save(); draw();
    }
    else if (t.dataset.ult) { trust = null; S.u = Number(t.dataset.ult); save(); draw(); }
    else if (t.dataset.cell && table) {
      S.cell = t.dataset.cell; save();
      paint();
    }
  });
  await draw();
}
