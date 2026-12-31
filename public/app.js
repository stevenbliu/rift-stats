// Rift Stats frontend. No framework, no build step: one module, hash routing, Data Dragon for names/icons.

const DD = "https://ddragon.leagueoflegends.com";
const ROLES = [
  ["ALL", "All"], ["TOP", "Top"], ["JUNGLE", "Jungle"], ["MIDDLE", "Mid"], ["BOTTOM", "Bot"], ["UTILITY", "Support"],
];
const ROLE_NAME = Object.fromEntries(ROLES);
const TIER_GROUPS = [
  ["diamond_plus", "Diamond+"], ["master_plus", "Master+"], ["grandmaster_plus", "Grandmaster+"], ["challenger", "Challenger"], ["diamond", "Diamond"],
];
/** The players filter, as two menus: games on the champion before the game, and win rate over them (src/players.ts). */
const PLAYER_GAMES = [0, 5, 10, 25, 50, 100], PLAYER_WINS = [0, 50, 55, 60];
/** "all", "g25" or "g25w60" into [games, win %]; older saved values like "g25w" are 55%. Unknown ones are all players. */
function playersParts(v) {
  const m = /^g(\d+)(?:w(\d*))?$/.exec(v || "");
  const games = m ? Number(m[1]) : 0, wins = !m || m[2] === undefined ? 0 : m[2] === "" ? 55 : Number(m[2]);
  return PLAYER_GAMES.includes(games) && PLAYER_WINS.includes(wins) ? [games, wins] : [0, 0];
}
const DEFAULT_PLAYERS = "g10";
/** Win rate needs games to go on, so a win rate with "any games" means 5+. */
const playersValue = (games, wins) => (!games && !wins ? "all" : `g${games || 5}${wins ? `w${wins}` : ""}`);
const playersLabel = (v) => {
  const [games, wins] = playersParts(v);
  return v === "all" ? "All players" : `${games}+ games${wins ? `, ${wins}%+ wins` : ""}`;
};
const QUEUES = { 420: "Ranked Solo", 440: "Ranked Flex", 400: "Normal Draft", 430: "Normal Blind", 490: "Quickplay", 450: "ARAM", 1700: "Arena", 1900: "URF" };

const MAX_PATCHES = 6;
const $ = (sel, el = document) => el.querySelector(sel);
const view = $("#view");

/**
 * Scale the whole page with the window on wide screens (1600 x 900 = 100%, from 80% to 135%, by whichever side is
 * shorter), so layouts sized for one screen, like the Build tab, fit others without scrolling. --app-h is the window
 * height in zoomed pixels, for the fixed app shell.
 */
const ZOOM_AT = 1600, ZOOM_AT_H = 900, ZOOM_MIN = 0.8, ZOOM_MAX = 1.35;
let zoom = 1;
function fitWindow() {
  const root = document.documentElement;
  if (!root?.style) return; // the test page has no root element
  zoom = innerWidth > 900 ? Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.min(innerWidth / ZOOM_AT, innerHeight / ZOOM_AT_H))) : 1;
  root.style.zoom = zoom === 1 ? "" : String(zoom);
  root.style.setProperty("--app-h", `${innerHeight / zoom}px`);
}
fitWindow();
let redrawBuilds = () => {}; // the timeline's spacing depends on the window; set by the champion page
let resized;
window.addEventListener?.("resize", () => { fitWindow(); clearTimeout(resized); resized = setTimeout(() => redrawBuilds(), 150); });

// localStorage is a convenience only; every access may throw (private mode, blocked storage).
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};

const state = {
  tier: TIER_GROUPS.some(([k]) => k === store.get("tier")) ? store.get("tier") : "master_plus",
  server: store.get("server") || "all",
  // 10+ games on the champion unless chosen otherwise (decided 2026-12-21: builds from players who know the champion).
  players: store.get("players") == null ? DEFAULT_PLAYERS : playersValue(...playersParts(store.get("players"))),
  patches: [], // none = latest
  platform: store.get("platform") || "",
  role: "ALL",
  sort: { key: "wr", dir: -1 },
  showRare: false,
  layout: store.get("layout") === "map" ? "map" : "table",
};

let dd; // Data Dragon lookups
let status = { patches: [], platforms: {}, servers: [] };

// ---------- helpers ----------

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const pct = (x, d = 1) => (Number.isFinite(x) ? (x * 100).toFixed(d) + "%" : "–");
const num = (n) => Number(n || 0).toLocaleString();

/** 95% Wilson interval half-width, so small samples visibly look uncertain. */
function margin(wins, games) {
  if (!games) return 0;
  const z = 1.96, p = wins / games, d = 1 + (z * z) / games;
  return (z * Math.sqrt((p * (1 - p)) / games + (z * z) / (4 * games * games))) / d;
}

function wrCell(wins, games) {
  const wr = games ? wins / games : NaN;
  const cls = wr >= 0.52 ? "win" : wr <= 0.48 ? "loss" : "";
  return `<span class="${cls}">${pct(wr)}</span><span class="ci">±${(margin(wins, games) * 100).toFixed(1)}</span>`;
}

async function api(path) {
  const res = await fetch(path);
  let body = null;
  try { body = await res.json(); } catch {}
  if (!res.ok) throw new Error(body?.error || `Request failed (${res.status})`);
  return body;
}

// Averages from summed metrics. null when no game with metrics has been collected yet.
const ratio = (a, b) => (b ? a / b : null);
const kdaOf = (k, d, a) => (k + a) / Math.max(1, d);
function derive(m) {
  const g = m.m_games, min = m.secs / 60;
  return {
    kda: g ? kdaOf(m.kills, m.deaths, m.assists) : null,
    k: ratio(m.kills, g), d: ratio(m.deaths, g), a: ratio(m.assists, g),
    kp: ratio(m.kills + m.assists, m.team_kills),
    csm: ratio(m.cs, min), gpm: ratio(m.gold, min), dpm: ratio(m.dmg, min), tpm: ratio(m.taken, min), vpm: ratio(m.vision, min),
    share: ratio(m.dmg, m.team_dmg),
    cs10: ratio(m.cs10, m.games10), jg10: ratio(m.jg10, m.games10), diff10: ratio(m.cs10_diff, m.diff10_games),
    ownJg: ratio(m.own_jg, min), enemyJg: ratio(m.enemy_jg, g), scuttles: ratio(m.scuttles, g),
    dpg: ratio(m.dmg, m.gold), dpgame: ratio(m.dmg, g), dpd: g ? m.dmg / Math.max(1, m.deaths) : null,
    phys: ratio(m.phys, m.phys + m.magic + m.true_dmg), magic: ratio(m.magic, m.phys + m.magic + m.true_dmg), tru: ratio(m.true_dmg, m.phys + m.magic + m.true_dmg),
    opm: ratio(m.objectives, min), bpm: ratio(m.buildings, min), mpm: ratio(m.mitigated, min), hpm: ratio(m.ally_heal, min), ccm: ratio(m.cc, min),
    fb: ratio(m.first_blood, g), gd: ratio(m.gold_diff, m.opp_games), len: ratio(m.secs, g),
  };
}
/** Averages the champion list keeps apart, over fewer games: only those saved since it has them. */
const RANKED = ["opm", "mpm", "hpm", "ccm", "cs10", "jg10", "ownJg", "enemyJg", "scuttles"];
const ranked = (x) => {
  const d = x.more?.m_games >= MANY ? derive(x.more) : {};
  return Object.fromEntries(RANKED.map((k) => [k, d[k] ?? null]));
};
const fix = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : "–");
const int = (x) => (Number.isFinite(x) ? num(Math.round(x)) : "–");
const perc = (x, d = 1) => (Number.isFinite(x) ? pct(x, d) : "–");
const mmss = (s) => (Number.isFinite(s) ? `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}` : "–");
/** A signed number as text, without color (signed() colors by win and loss). */
const plainSigned = (x, d = 0) => {
  if (!Number.isFinite(x)) return "–";
  const mag = d ? fix(Math.abs(x), d) : int(Math.abs(x));
  return `${zeroish(mag) ? "±" : x >= 0 ? "+" : "−"}${mag}`;
};
/** True when a formatted number shows as zero ("0", "0.0", "0:00", "0%"). */
const zeroish = (t) => !/[1-9]/.test(t);
const stripTags = (h) => String(h).replace(/<[^>]*>/g, "");
const signed = (x, d = 0) => (Number.isFinite(x) ? `<span class="${x >= 0 ? "win" : "loss"}">${x >= 0 ? "+" : "−"}${d ? fix(Math.abs(x), d) : int(Math.abs(x))}</span>` : "–");
/** Seconds on the game clock, as the game shows them. */
const clock = (s) => (Number.isFinite(s) ? mmss(Math.floor(s)) : "–");
// Clears are saved as whole seconds rounded down, so an average is half a second low.
const avgClear = (n, sum) => (n ? sum / n + 0.5 : null);

/** Fastest, average and count from { "seconds|start|team": [games, wins] }, for the keys that match. */
function clearStats(rec, match = () => true) {
  const c = { n: 0, w: 0, sum: 0 }, times = {};
  for (const [key, [g, w]] of Object.entries(rec || {})) {
    const [sec, start, team] = key.split("|");
    if (!match(start, team)) continue;
    c.n += g; c.w += w; c.sum += g * sec;
    times[sec] = (times[sec] || 0) + g;
  }
  // The fastest someone else came within 4 seconds of, as in stats.ts: one far ahead is more likely mismeasured.
  const best = Object.entries(times).flatMap(([sec, g]) => Array(Math.min(3, g)).fill(Number(sec))).sort((a, b) => a - b).slice(0, 3);
  return { ...c, fastest: best.find((x, i) => i + 1 === best.length || best[i + 1] - x <= 4) ?? null, avg: avgClear(c.n, c.sum) };
}

const statTile = (k, v, sub = "", place = "") => `<div class="stat"><div class="k">${k}</div><div class="v">${v}</div>${sub ? `<div class="s">${sub}</div>` : ""}${place}</div>`;

// ---------- marks ----------

/** Bar growing out of 50%: blue above, red below. 10 points either way fills it. */
function wrBar(wins, games) {
  if (!games) return `<span class="dv"></span>`;
  const d = wins / games - 0.5, w = Math.min(50, (Math.abs(d) / 0.1) * 50);
  return `<span class="dv" data-tip="${pct(wins / games)} win rate, ±${(margin(wins, games) * 100).toFixed(1)}\n${num(wins)} wins in ${num(games)} games"><i class="${d >= 0 ? "up" : "dn"}" style="width:${w}%"></i></span>`;
}
const wrFull = (wins, games) => `<span class="wr"><span>${wrCell(wins, games)}</span>${wrBar(wins, games)}</span>`;
const shareBar = (x, max, text) => `<span class="mb"><span>${text}</span><span><i style="width:${max ? Math.min(100, (x / max) * 100) : 0}%"></i></span></span>`;
const splash = (id, cls = "art") => `<img class="${cls}" src="${DD}/cdn/img/champion/splash/${champ(id).id}_0.jpg" alt="" loading="lazy" onerror="this.remove()">`;
const poster = (id) => `<img src="${DD}/cdn/img/champion/loading/${champ(id).id}_0.jpg" alt="" onerror="this.remove()">`;

// ---------- grades ----------

const MIN_PICK = 0.005; // rarer picks aren't graded
const GRADES = [["S", 0.1], ["A", 0.3], ["B", 0.7], ["C", 0.9], ["D", 1]]; // share of the role at or above each grade
const PULL = 100; // games at 50% mixed in, so a small sample can't top the list on luck

/** Adds .grade to each row: its place in its role by win rate, with small samples pulled toward 50%. */
function addGrades(rows, total) {
  for (const r of rows) r.grade = r.score = null;
  const score = (r) => (r.wins + PULL / 2) / (r.games + PULL);
  for (const [role] of ROLES) {
    const list = rows.filter((r) => r.role === role && r.games / total >= MIN_PICK).sort((a, b) => score(b) - score(a));
    list.forEach((r, i) => { r.grade = GRADES.find(([, top]) => (i + 0.5) / list.length <= top)[0]; r.score = score(r); });
  }
  return rows;
}
const gradeBadge = (g, cls = "") => (g ? `<span class="grade ${g} ${cls}" title="Grade ${g}">${g}</span>` : `<span class="grade ${cls}" title="Too few games to grade">–</span>`);

const champ = (id) => dd.champs[id] || { id: "Unknown", name: `#${id}`, tags: [] };
const champImg = (id, cls = "") => `<img class="${cls}" src="${DD}/cdn/${dd.v}/img/champion/${champ(id).id}.png" alt="" loading="lazy" width="28" height="28">`;
const itemImg = (id, cls = "icon") =>
  id ? `<img class="${cls}" src="${DD}/cdn/${dd.v}/img/item/${id}.png" alt="${esc(dd.items[id]?.name || "")}" title="${esc(dd.items[id]?.name || "")}" loading="lazy" onerror="this.style.visibility='hidden'">`
     : `<span class="${cls}"></span>`;
const runeImg = (id, cls = "icon") =>
  dd.runes[id] ? `<img class="${cls}" src="${DD}/cdn/img/${dd.runes[id].icon}" alt="" title="${esc(dd.runes[id].name)}" loading="lazy">` : `<span class="${cls}"></span>`;
const spellImg = (key) =>
  dd.spells[key] ? `<img class="icon sm" src="${DD}/cdn/${dd.v}/img/spell/${dd.spells[key]}.png" alt="" loading="lazy">` : `<span class="icon sm"></span>`;
const champLink = (id, role) => `#/champion/${champ(id).id}${role && role !== "ALL" ? `?role=${role}` : ""}`;

function ago(ms) {
  const s = (Date.now() - ms) / 1000;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

// ---------- Data Dragon ----------

async function loadDD() {
  let v = null;
  try { v = (await (await fetch(`${DD}/api/versions.json`)).json())[0]; } catch {}
  try {
    const c = JSON.parse(store.get("dd") || "null");
    if (c && c.f === 3 && (c.v === v || !v)) return c;
  } catch {}
  const base = `${DD}/cdn/${v}/data/en_US`;
  const [c, i, r, s] = await Promise.all(
    ["champion", "item", "runesReforged", "summoner"].map((f) => fetch(`${base}/${f}.json`).then((x) => x.json())),
  );
  const out = { f: 3, v, champs: {}, items: {}, runes: {}, spells: {} };
  for (const ch of Object.values(c.data)) out.champs[ch.key] = { id: ch.id, name: ch.name, tags: ch.tags };
  for (const [id, it] of Object.entries(i.data)) {
    const done = !it.into?.length && it.gold?.purchasable && it.maps?.["11"] !== false &&
      (it.gold.total >= 2000 || (it.tags?.includes("Boots") && it.gold.total >= 900));
    out.items[id] = { name: it.name, done: !!done, ...(it.tags?.includes("Boots") && { boots: true }) };
  }
  out.trees = r.map((tree) => ({ id: tree.id, slots: tree.slots.map((slot) => slot.runes.map((x) => x.id)) }));
  for (const tree of r) {
    out.runes[tree.id] = { name: tree.name, icon: tree.icon };
    for (const slot of tree.slots) for (const rune of slot.runes) out.runes[rune.id] = { name: rune.name, icon: rune.icon };
  }
  for (const sp of Object.values(s.data)) out.spells[sp.key] = sp.id;
  store.set("dd", JSON.stringify(out));
  return out;
}

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
function findChampBySlug(slug) {
  const n = norm(slug);
  return Object.entries(dd.champs).find(([, c]) => norm(c.id) === n || norm(c.name) === n)?.[0];
}

// ---------- shared controls ----------

function controls({ roles = true } = {}) {
  return `
    ${roles ? `<div class="tabs" id="roles">${ROLES.map(([k, l]) => `<button data-role="${k}" aria-pressed="${state.role === k}">${l}</button>`).join("")}</div>` : ""}
    <select id="server" aria-label="Server for stats"><option value="all">All servers</option>${status.servers.map((p) => `<option value="${p}" ${p === state.server ? "selected" : ""}>${esc(status.platforms[p] || p)}</option>`).join("")}</select>
    <select id="tier" aria-label="Rank">${TIER_GROUPS.map(([k, l]) => `<option value="${k}" ${k === state.tier ? "selected" : ""}>${l}</option>`).join("")}</select>
    ${(() => {
      const [games, wins] = playersParts(state.players);
      return `<select id="pgames" aria-label="Players' games on the champion" title="Players' games on the champion before the game">${PLAYER_GAMES.map((n) => `<option value="${n}" ${n === games ? "selected" : ""}>${n ? `${n}+ games` : "Any games"}</option>`).join("")}</select>
    <select id="pwins" aria-label="Players' win rate on the champion" title="Players' win rate on the champion before the game">${PLAYER_WINS.map((n) => `<option value="${n}" ${n === wins ? "selected" : ""}>${n ? `${n}%+ wins` : "Any win rate"}</option>`).join("")}</select>`;
    })()}
    <details id="patch" class="multi"><summary>${patchLabel()}</summary><div>${status.patches.map((p, i) => `
      <label><input type="checkbox" value="${p}" ${(state.patches.length ? state.patches.includes(p) : i === 0) ? "checked" : ""}> ${p}${i === 0 ? " (latest)" : ""}</label>`).join("")}
    </div></details>`;
}

function bindControls(onChange) {
  $("#tier")?.addEventListener("change", (e) => { state.tier = e.target.value; store.set("tier", state.tier); onChange("tier"); });
  const setPlayers = () => {
    state.players = playersValue(Number($("#pgames").value), Number($("#pwins").value));
    $("#pgames").value = String(playersParts(state.players)[0]); // a win rate with any games shows as 5+
    store.set("players", state.players);
    onChange("players");
  };
  $("#pgames")?.addEventListener("change", setPlayers);
  $("#pwins")?.addEventListener("change", setPlayers);
  $("#server")?.addEventListener("change", (e) => { state.server = e.target.value; store.set("server", state.server); onChange("server"); });
  $("#patch")?.addEventListener("change", (e) => {
    const boxes = [...$("#patch").querySelectorAll("input")];
    const on = boxes.filter((b) => b.checked);
    if (!on.length) { boxes[0].checked = true; on.push(boxes[0]); }
    if (on.length > MAX_PATCHES) { e.target.checked = false; return; }
    state.patches = on.length === 1 && on[0] === boxes[0] ? [] : on.map((b) => b.value);
    store.set("patches", state.patches.join(","));
    $("#patch summary").textContent = patchLabel();
    onChange("patch");
  });
  $("#roles")?.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-role]");
    if (!b) return;
    state.role = b.dataset.role;
    for (const x of $("#roles").children) x.setAttribute("aria-pressed", x === b);
    onChange("role");
  });
}

const patchParam = () => state.patches.join(",");
const patchLabel = () => {
  const p = state.patches.length ? state.patches : status.patches.slice(0, 1);
  return !p.length ? "No data yet" : p.length === 1 ? `Patch ${p[0]}` : p.length <= 3 ? `Patches ${p.join(", ")}` : `${p.length} patches`;
};

/** What the player filter means, when it's on. */
const playersNote = () => (state.players === "all" ? "" : " Players are graded by their record on the champion before each game, counting the games seen from each server's top players since the filter was added.");

const freshness = () => (status.crawler?.lastMatchAt ? ` Last match collected ${ago(status.crawler.lastMatchAt)}.` : "");

// ---------- tier list ----------

async function viewTierList() {
  view.innerHTML = `<div id="picks"></div>
    <div class="bar">${controls()}
      <div class="tabs push" id="layout" aria-label="Layout">${[["table", "Table"], ["map", "Map"]].map(([k, l]) => `<button data-layout="${k}" aria-pressed="${state.layout === k}">${l}</button>`).join("")}</div>
    </div><div class="card" id="tl"><p class="empty">Loading…</p></div>`;
  let data, all;
  const load = async () => {
    $("#tl").innerHTML = `<p class="empty">Loading…</p>`;
    data = await api(`/api/champions?tier=${state.tier}&patch=${patchParam()}&server=${state.server}&players=${state.players}`);
    const total = data.totalMatches || 1;
    all = addGrades(data.champions.map((c) => ({
      ...c, ...derive(c), wr: c.wins / c.games, pr: c.games / total, br: ratio(data.bans[c.champ] || 0, data.banMatches),
      name: champ(c.champ).name,
      cfast: c.role === "JUNGLE" ? data.clears[c.champ]?.[1] ?? null : null,
      cavg: c.role === "JUNGLE" && data.clears[c.champ] ? avgClear(data.clears[c.champ][0], data.clears[c.champ][2]) : null,
      cn: data.clears[c.champ]?.[0] ?? 0,
      ccm: ratio(c.cc, c.cc_secs / 60), // crowd control has its own seconds: games from before it was in the list don't count
    })), total);
    drawPicks();
    draw();
  };
  const drawPicks = () => {
    const best = ROLES.slice(1).map(([role, label]) => [label, all.filter((r) => r.role === role && r.grade).sort((a, b) => b.score - a.score)[0]]);
    $("#picks").innerHTML = best.some(([, r]) => r) ? `<div class="picks">${best.filter(([, r]) => r).map(([label, r]) => `
      <a class="poster" href="${champLink(r.champ, r.role)}">${poster(r.champ)}
        <div class="cap"><small>Best ${label.toLowerCase()} pick</small><b>${esc(r.name)}</b>
          <div class="nums"><span><strong>${pct(r.wr)}</strong> win</span><span><strong>${pct(r.pr)}</strong> pick</span></div></div></a>`).join("")}</div>` : "";
  };
  const draw = () => {
    const el = $("#tl");
    if (!data.champions.length) {
      el.innerHTML = `<p class="empty">No games collected for this server, patch${state.players === "all" ? " and rank" : ", rank and players"} yet.${playersNote()}</p>`;
      return;
    }
    let rows = state.role === "ALL" ? [...all] : all.filter((r) => r.role === state.role);
    const jungle = state.role === "JUNGLE";
    if ((!jungle && ["cfast", "cavg"].includes(state.sort.key)) || ["score", "dpg"].includes(state.sort.key)) state.sort = { key: "wr", dir: -1 }; // column not shown
    const rare = rows.filter((r) => r.pr < MIN_PICK).length;
    if (!state.showRare || state.layout !== "table") rows = rows.filter((r) => r.pr >= MIN_PICK);
    const body = { table: drawTable, map: drawMap }[state.layout](rows, jungle);
    el.innerHTML = `${body}
      <p class="muted note">
        ${state.players === "all" ? `${num(data.totalMatches)} matches` : `${num(Math.round(data.totalMatches * 10))} games`} · patch ${esc(data.patch)}.${freshness()}${playersNote()}
        Hover a per-minute number to see it in 3-minute steps through the game.
        ${state.layout === "table" ? `± is the 95% margin of error. ${rare ? `<a href="#" id="rare" class="link">${state.showRare ? "Hide" : `Show ${rare}`} rare picks (under 0.5%)</a>` : ""}` : ""}
      </p>`;
  };
  const drawTable = (rows, jungle) => {
    const { key, dir } = state.sort;
    rows.sort((a, b) => {
      if (a[key] === null || b[key] === null) return (a[key] === null) - (b[key] === null); // no data last
      return (typeof a[key] === "string" ? a[key].localeCompare(b[key]) : a[key] - b[key]) * dir;
    });
    const maxPr = Math.max(...rows.map((r) => r.pr)), maxBr = Math.max(...rows.map((r) => r.br || 0));
    const th = (k, label, cls = "", title = "") =>
      `<th data-sort="${k}" title="${title}" class="${cls} ${key === k ? "sorted" : ""}">${label}${key === k ? (dir < 0 ? " ↓" : " ↑") : ""}</th>`;
    return `
      <div class="scroll"><table class="main">
        <thead><tr>${th("name", "Champion", "l stick")}${th("wr", "Win rate")}${th("pr", "Pick rate")}${th("br", "Ban rate", "", "Share of matches the champion is banned in, any role")}${jungle ? th("cfast", "Fastest clear", "", "Fastest clean first clear: level 4 with 24+ jungle CS, no fights before it") + th("cavg", "Avg clear", "", "Average clean first clear") : ""}${th("kda", "KDA", "", "(Kills + assists) / deaths")}${th("kp", "KP", "", "Kill participation")}${th("csm", "CS/m", "", "CS per minute")}${th("gpm", "Gold/m", "", "Gold per minute")}${th("dpm", "Dmg/m", "", "Damage to champions per minute")}${th("tpm", "Taken/m", "", "Damage taken per minute")}${th("ccm", "CC/m", "", "Seconds of crowd control on enemies per minute")}${th("share", "Dmg %", "", "Share of team damage to champions")}${th("gd", "Gold diff", "", "Average end-of-game gold compared with lane opponent")}${th("vpm", "Vis/m", "", "Vision score per minute")}${th("games", "Games")}</tr></thead>
        <tbody>${rows.map((r) => {
          const rate = (k) => `data-rate="${r.champ}|${r.role}|${k}" tabindex="0"`;
          return `
          <tr class="${r.games < 200 ? "low" : ""}">
            <td class="l stick"><a class="who" href="${champLink(r.champ, r.role)}">${champImg(r.champ)}<span><b>${esc(r.name)}</b><small>${ROLE_NAME[r.role] || r.role}</small></span></a></td>
            <td>${wrFull(r.wins, r.games)}</td>
            <td>${shareBar(r.pr, maxPr, pct(r.pr))}</td>
            <td>${shareBar(r.br, maxBr, perc(r.br))}</td>
            ${jungle ? `<td title="${num(r.cn)} clears measured">${clock(r.cfast)}</td><td class="${r.cn < 30 ? "muted" : ""}" title="${num(r.cn)} clears measured">${clock(r.cavg)}</td>` : ""}
            <td>${fix(r.kda, 2)}</td>
            <td>${perc(r.kp, 0)}</td>
            <td class="rate" ${rate("c")}>${fix(r.csm)}</td>
            <td class="rate" ${rate("g")}>${int(r.gpm)}</td>
            <td class="rate" ${rate("d")}>${int(r.dpm)}</td>
            <td class="rate" ${rate("t")}>${int(r.tpm)}</td>
            <td class="rate" ${rate("x")}>${Number.isFinite(r.ccm) ? `${fix(r.ccm, 2)}s` : "–"}</td>
            <td>${perc(r.share)}</td>
            <td>${signed(r.gd)}</td>
            <td>${fix(r.vpm, 2)}</td>
            <td class="muted">${num(r.games)}</td>
          </tr>`;
        }).join("")}
        </tbody>
      </table></div>`;
  };
  /** Win rate against pick rate, one portrait per champion. Pick rate is on a log scale: most champions are under 5%. */
  const drawMap = (rows) => {
    if (!rows.length) return `<p class="empty">No champions to plot.</p>`;
    const narrow = innerWidth < 700;
    const W = narrow ? chartWidth() : 1240, H = narrow ? 520 : 620, L = 52, R = 24, T = 20, B = 46, size = narrow ? 18 : 30;
    const xs = rows.map((r) => r.pr), ys = rows.map((r) => r.wr);
    const x0 = Math.log(Math.min(...xs) * 0.92), x1 = Math.log(Math.max(...xs) * 1.08);
    const y0 = Math.floor(Math.min(0.49, ...ys) * 100 - 0.5) / 100, y1 = Math.ceil(Math.max(0.51, ...ys) * 100 + 0.5) / 100;
    const X = (v) => L + ((Math.log(v) - x0) / (x1 - x0)) * (W - L - R), Y = (v) => H - B - ((v - y0) / (y1 - y0)) * (H - T - B);
    const step = y1 - y0 > 0.12 ? 0.04 : 0.02;
    const yt = []; for (let n = Math.ceil((y0 - 0.5) / step); 0.5 + n * step <= y1 + 1e-9; n++) yt.push(0.5 + n * step);
    const xt = [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5].filter((v) => Math.log(v) >= x0 && Math.log(v) <= x1);
    return `<div class="map"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Win rate against pick rate for ${rows.length} champions">
      ${yt.map((v) => `<line class="${Math.abs(v - 0.5) < 1e-9 ? "mid" : "ax"}" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${pct(v, 0)}</text>`).join("")}
      ${xt.map((v) => `<text x="${X(v)}" y="${H - B + 20}" text-anchor="middle">${pct(v, v < 0.01 ? 1 : 0)}</text>`).join("")}
      <text x="${L}" y="${T - 8}">Win rate</text><text x="${W - R}" y="${H - 6}" text-anchor="end">Pick rate →</text>
      ${[...rows].sort((a, b) => a.pr - b.pr).map((r) => {
        const x = X(r.pr) - size / 2, y = Y(r.wr) - size / 2;
        return `<a href="${champLink(r.champ, r.role)}" class="dot" data-tip="${esc(r.name)}, ${ROLE_NAME[r.role]}\n${pct(r.wr)} win · ${pct(r.pr)} pick\n${num(r.games)} games">
          <rect x="${x - 2}" y="${y - 2}" width="${size + 4}" height="${size + 4}" rx="8" fill="var(--panel)"/>
          <image href="${DD}/cdn/${dd.v}/img/champion/${champ(r.champ).id}.png" x="${x}" y="${y}" width="${size}" height="${size}" style="clip-path: inset(0 round 6px)"/></a>`;
      }).join("")}</svg></div>`;
  };
  $("#tl").addEventListener("click", (e) => {
    const k = e.target.closest("th[data-sort]")?.dataset.sort;
    if (k) {
      state.sort = { key: k, dir: state.sort.key === k ? -state.sort.dir : ["name", "cfast", "cavg"].includes(k) ? 1 : -1 };
      draw();
    } else if (e.target.closest("#rare")) {
      e.preventDefault();
      state.showRare = !state.showRare;
      draw();
    }
  });
  $("#layout").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-layout]");
    if (!b) return;
    state.layout = b.dataset.layout;
    store.set("layout", state.layout);
    for (const x of $("#layout").children) x.setAttribute("aria-pressed", x === b);
    if (all) draw();
  });
  bindControls((what) => (what === "role" ? all && draw() : load()));
  await load();
}

// ---------- builds ----------

// Data Dragon has the icons of stat shards but doesn't list them. Rows as in the game.
const SHARDS = {
  5001: ["Scaling health", "HealthScaling"], 5005: ["Attack speed", "AttackSpeed"], 5007: ["Ability haste", "CDRScaling"],
  5008: ["Adaptive force", "AdaptiveForce"], 5010: ["Move speed", "MovementSpeed"], 5011: ["Health", "HealthPlus"], 5013: ["Tenacity and slow resist", "Tenacity"],
};
const SHARD_ROWS = [["Offense", [5008, 5005, 5007]], ["Flex", [5008, 5010, 5001]], ["Defense", [5011, 5013, 5001]]];
const shardImg = (id) => (SHARDS[id] ? `<img class="icon" src="${DD}/cdn/img/perk-images/StatMods/StatMods${SHARDS[id][1]}Icon.png" alt="" loading="lazy">` : `<span class="icon"></span>`);
const MANY = 20; // games needed before a win rate is colored
const sumGames = (rec) => Object.values(rec || {}).reduce((n, [g]) => n + g, 0);
const byGames = (rec) => Object.entries(rec || {}).map(([k, [g, w]]) => ({ k, g, w })).sort((a, b) => b.g - a.g);
/** Win rate, always in a pill, so it can't be mistaken for a pick rate. */
/** Further from 50% is a stronger fill: s1 from 2 points, s2 from 4, s3 from 7. */
const wrStrength = (wr) => { const d = Math.abs(wr - 0.5); return d >= 0.07 ? "s3" : d >= 0.04 ? "s2" : "s1"; };
const wrPill = (w, g) => `<span class="wrp ${g < MANY ? "few" : w / g >= 0.52 ? `win ${wrStrength(w / g)}` : w / g <= 0.48 ? `loss ${wrStrength(w / g)}` : ""}">${g ? pct(w / g, 0) : "–"}</span>`;
/** A pick rate. Rare is not never. */
const share = (g, games) => (g && g / games < 0.005 ? "&lt;1%" : pct(g / games, 0));
const common = (list, games) => list.filter((x, i) => i < 2 || x.g / games >= 0.01);
const legend = () => `<div class="key-legend" role="note" aria-label="Legend">
  <span><b>48%</b> Pick rate</span><span><span class="wrp win s3">58%</span><span class="wrp win s1">53%</span><span class="wrp">50%</span><span class="wrp loss s1">47%</span><span class="wrp loss s3">42%</span> Win rate: stronger color, further from even</span>
  <span><span class="wrp few">60%</span> Win rate from under ${MANY} games</span><span><i class="ring"></i> Most picked</span></div>`;

const ANY_ORDER = 3; // finished items after which their order no longer matters for what comes next
/**
 * The most common path as steps with their games and wins: the biggest first item, then the biggest after it, and so on.
 * Few games share the exact order of many items, so from the fourth on a step counts every game with the same items before
 * it in any order. follow ("a>b") goes down that branch first. from: games that got this far. others: what else is finished
 * at each step, most picked first.
 */
function mainPath(path, keystone, follow = "") {
  const nodes = [], want = follow ? follow.split(">") : [], setOf = (ids) => [...ids].sort().join(">");
  for (const [full, [g, w]] of Object.entries(path || {})) {
    const [ks, key] = full.split("|");
    if (!keystone || Number(ks) === keystone) nodes.push({ items: key.split(">"), g, w });
  }
  const steps = [], ids = [];
  for (;;) {
    const n = ids.length, same = n < ANY_ORDER ? (x) => x.join(">") : setOf, now = same(ids);
    const next = {};
    let from = 0;
    for (const x of nodes) {
      if (x.items.length === n && same(x.items) === now) from += x.g;
      if (x.items.length !== n + 1 || same(x.items.slice(0, n)) !== now) continue;
      const id = x.items[n], c = (next[id] ??= { id, key: [...ids, id].join(">"), g: 0, w: 0 });
      c.g += x.g; c.w += x.w;
    }
    const list = Object.values(next).sort((a, b) => b.g - a.g), best = next[want[n]] || list[0];
    if (!best) return steps;
    steps.push({ ...best, from: n ? from : list.reduce((t, c) => t + c.g, 0), others: list.filter((c) => c !== best && !SUPPORT_ITEMS.has(Number(c.id))) });
    ids.push(best.id);
  }
}

/**
 * The most common builds for a keystone, told apart by their first three finished items that aren't boots, in order.
 * A game counts once, at the path node where its third such item was finished. games: all games that got that far.
 * key: the most common path to it, boots and support item included.
 */
function topBuilds(path, keystone, n) {
  const builds = {};
  let games = 0;
  for (const [full, [g, w]] of Object.entries(path || {})) {
    const [ks, key] = full.split("|");
    if (keystone && Number(ks) !== keystone) continue;
    const ids = key.split(">"), core = ids.filter((id) => !dd.items[id]?.boots && !SUPPORT_ITEMS.has(Number(id)));
    if (core.length !== 3 || core[2] !== ids.at(-1)) continue;
    const b = (builds[core.join(">")] ??= { ids: core, g: 0, w: 0, top: 0 });
    if (g > b.top) { b.top = g; b.key = key; }
    b.g += g; b.w += w; games += g;
  }
  return { games, list: Object.values(builds).sort((a, b) => b.g - a.g).slice(0, n) };
}

/** The most common component order of an item finished nth; from every position when that one has few games. */
function mainParts(r, nth, item) {
  const orders = (match) => {
    const by = {};
    for (const [key, [g, w]] of Object.entries(r.cmp || {})) {
      const [at, id, parts] = key.split("|");
      if (id !== String(item) || !match(Number(at))) continue;
      const o = (by[parts] ??= [0, 0]);
      o[0] += g; o[1] += w;
    }
    return byGames(by);
  };
  const count = (l) => l.reduce((n, x) => n + x.g, 0);
  let list = orders((at) => at === nth);
  const any = count(list) < 5; // only recorded for the first three items
  if (any) list = orders(() => true);
  return list[0] && { parts: list[0].k.split(">").filter(Boolean), g: list[0].g, w: list[0].w, games: count(list), any };
}

/** When boots are bought with a keystone (0 = any). Minutes are saved in steps of two, so the middle is added back. */
function bootsOf(r, keystone) {
  const out = { n: 0, no: [0, 0], plain: { g: 0, w: 0, min: 0 }, done: { g: 0, w: 0, min: 0, by: {} } };
  for (const [key, [g, w]] of Object.entries(r.bt || {})) {
    const [ks, kind, items, min] = key.split("|");
    if (keystone && Number(ks) !== keystone) continue;
    if (kind === "n") out.n += g;
    else if (kind === "no") { out.no[0] += g; out.no[1] += w; }
    else {
      const x = kind === "1" ? out.plain : out.done;
      x.g += g; x.w += w; x.min += g * (Number(min) + 1);
      if (kind === "2") {
        const b = (out.done.by[Math.min(3, items)] ??= { g: 0, w: 0, min: 0 });
        b.g += g; b.w += w; b.min += g * (Number(min) + 1);
      }
    }
  }
  return out;
}
const FOOTWEAR = 8304;
const avgMin = (x) => (x.g ? `${Math.round(x.min / x.g)} min` : "–");

/** When an item was finished as the nth item, on average (tm: [sum of seconds, games]); null without games. */
const itemTime = (r, nth, id) => { const t = r.tm?.[`${nth}|${id}`]; return t?.[1] ? t[0] / t[1] : null; };
/** An item icon with its average finish time on the game clock along its bottom edge. */
const timedImg = (id, secs) => (secs == null ? itemImg(id) : `<span class="ic">${itemImg(id)}<i class="at">${mmss(secs)}</i></span>`);

/** Trinkets: the first swap per trinket with its average minute, and games that never swapped. */
function trinketsOf(r) {
  const out = { n: 0, start: {}, swaps: {} };
  for (const [key, [g, w]] of Object.entries(r.tk || {})) {
    const [item, min] = key.split("|"); // "0|item" is the starting trinket
    if (key === "n") out.n += g;
    else if (key === "no") { const x = (out.swaps.no ??= { k: "no", g: 0, w: 0, min: 0 }); x.g += g; x.w += w; }
    else if (item === "0") out.start[min] = (out.start[min] || 0) + g; // min holds the item here
    else { const x = (out.swaps[item] ??= { k: item, g: 0, w: 0, min: 0 }); x.g += g; x.w += w; x.min += g * (Number(min) + 1); }
  }
  out.list = Object.values(out.swaps).sort((a, b) => b.g - a.g);
  return out;
}

// ---- the Builds timeline: one lane per row, then skills and trinkets, all on one game clock ----

/** A row's items on the clock. Without a recorded time, finished boots use their own average and other items only keep their order (guess). */
function laneMarks(r, x) {
  const boots = bootsOf(r, x.keystone), marks = [];
  if (boots.plain.g) marks.push({ id: 1001, min: boots.plain.min / boots.plain.g, label: avgMin(boots.plain), small: true, tip: bootsTip(boots) });
  let last = 4, core = 0;
  mainPath(r.path, x.keystone, x.follow).forEach((s, i) => {
    if (SUPPORT_ITEMS.has(s.id)) return; // no time is logged for it; it sits before the lane
    const secs = itemTime(r, i + 1, s.id), isBoots = dd.items[s.id]?.boots && boots.done.g;
    const min = secs != null ? secs / 60 : isBoots ? boots.done.min / boots.done.g : last + 6;
    const guess = secs == null && !isBoots;
    const parts = dd.items[s.id]?.boots ? null : mainParts(r, ++core, s.id);
    last = Math.max(last, min);
    marks.push({ id: s.id, others: s.others.filter((o) => o.g >= 2 && o.g / s.from >= 0.05).slice(0, 2), from: s.from, nth: i + 1, parts, min, guess, g: s.g, w: s.w, label: secs != null ? mmss(secs) : isBoots ? avgMin(boots.done) : "–",
      tip: `${dd.items[s.id]?.name || s.id}\n${guess ? "No finish time recorded yet: shown in order" : `Finished at ${secs != null ? mmss(secs) : avgMin(boots.done)} on average, as item ${i + 1}`}\n${share(s.g, s.from).replace("&lt;", "<")} of games ${i < ANY_ORDER ? "that got this far" : "with the same items before it, in any order"}, ${num(s.g)} games, ${pct(s.w / s.g, 0)} win${isBoots ? `\n\n${bootsTip(boots)}` : ""}` });
  });
  return marks.sort((a, b) => a.min - b.min);
}

/** The lanes' shared clock: 5-minute ticks to the last item, and where the average game ends. */
function clockOf(r, lanes) {
  const over = derive(r.m).len / 60;
  const end = Math.max(30, Math.min(45, Math.ceil(Math.max(over + 1 || 0, ...lanes.flat().map((m) => m.min)) / 5) * 5));
  // About the lane's width in px (the columns before it are fixed), to turn an icon's size into a share of it.
  const width = innerWidth > 900 ? Math.min(1720, innerWidth / zoom - 48) - 650 : innerWidth - 90;
  return { end, over, at: (min) => (Math.max(0, Math.min(min, end)) / end) * 100, room: (px) => (px / Math.max(200, width)) * 100 };
}

/** Places for marks at least room apart: nudged right where they'd overlap, then back inside the lane. */
function spread(clock, marks, room) {
  const at = marks.map((m) => clock.at(m.min));
  for (let i = 1; i < at.length; i++) at[i] = Math.max(at[i], at[i - 1] + room);
  for (let i = at.length - 1, max = 100; i >= 0; i--, max -= room) at[i] = Math.max(0, Math.min(at[i], max));
  return at;
}

const lane = (clock, html, cls = "") => `<span class="lane ${cls}" style="--five:${(5 / clock.end) * 100}%">${clock.over > 0 && clock.over < clock.end ? `<i class="over" style="left:${clock.at(clock.over)}%"></i>` : ""}${html}</span>`;

/** Items on their lane. Under each, its components in the order bought, then the other items finished at that point (5% or more); choosing one follows that branch. */
const itemLane = (clock, marks) => {
  const at = spread(clock, marks, clock.room(innerWidth > 900 ? 100 : 37));
  const made = (m) => (!m.parts ? "" : `<span class="made" data-tip="${esc(m.parts.parts.length ? `Components in the order bought:\n${itemNames(m.parts.parts).join(" › ")}` : "Bought at once")}\n${share(m.parts.g, m.parts.games)} of ${num(m.parts.games)} games${m.parts.any ? " that finish it among the first three items" : ""}">${m.parts.parts.length ? m.parts.parts.map((p) => itemImg(p, "icon xs")).join("") : `<small>at once</small>`}</span>`);
  const others = (m, i) => (m.parts || m.others?.length ? `<span class="ors" style="left:${at[i].toFixed(2)}%">${made(m)}<span>${m.others.map((o) => {
    const name = dd.items[o.id]?.name || o.id, picked = share(o.g, m.from);
    return `<button data-follow="${o.key}" aria-label="${esc(name)} instead, ${picked}" data-tip="${esc(name)} instead, as item ${m.nth}\n${picked} of games ${m.nth > ANY_ORDER ? "with the same items before it, in any order" : "that got this far"}, ${num(o.g)} games, ${pct(o.w / o.g, 0)} win\nChoose it to see what follows">${itemImg(o.id)}<small>${picked}</small></button>`;
  }).join("")}</span></span>` : "");
  return lane(clock, marks.map((m, i) => `<span class="mk${m.small ? " small" : ""}${m.guess ? " guess" : ""}${m.min > clock.over ? " late" : ""}" style="left:${at[i].toFixed(2)}%" data-tip="${esc(m.tip)}">${itemImg(m.id)}<span class="tx"><b>${m.label}</b>${m.g ? wrPill(m.w, m.g) : ""}</span></span>${others(m, i)}`).join(""), "branches");
};

/** Minutes over the lanes, and the average game's end. */
const clockHead = (clock) => {
  const ticks = [];
  for (let m = 0; m <= clock.end; m += 5) ticks.push(`<small style="left:${clock.at(m)}%">${m}</small>`);
  return `<span class="lane axis">${clock.over > 0 && clock.over < clock.end ? `<em style="left:${clock.at(clock.over)}%">avg game ends ${mmss(clock.over * 60)}</em>` : ""}${ticks.join("")}</span>`;
};

/** The most common skill at each level, at the average time of reaching it. Laners' level times are recorded since 2026-12-23; without enough of them there's no lane. */
function skillLane(r, clock) {
  const most = Math.max(0, ...Object.values(r.lm || {}).map(([, g]) => g));
  const marks = [];
  for (let l = 1; l <= 18; l++) {
    const best = [..."QWER"].map((k) => ({ k, g: r.lv?.[l + k]?.[0] || 0 })).sort((a, b) => b.g - a.g)[0];
    const [sum, g] = r.lm?.[l] || [0, 0];
    if (best.g && (l === 1 || (g && g >= most * 0.05))) marks.push({ l, k: best.k, min: l === 1 ? 0 : sum / g / 60 });
  }
  if (marks.length < 6) return "";
  const at = spread(clock, marks, clock.room(innerWidth > 900 ? 26 : 17));
  return `<div class="lrow"><span class="what">Skills <small>${r.shared?.lv ? "all builds, " : ""}at each level</small></span>${lane(clock, marks.map((m, i) =>
    `<span class="lv k${m.k}" style="left:${at[i].toFixed(2)}%" data-tip="Level ${m.l} at ${mmss(m.min * 60)} on average: ${m.k}"><i>${m.l}</i>${m.k}</span>`).join(""), "sklane")}</div>`;
}

/** Trinkets: the starting one at 0, each first swap at its average minute, over bars of when the swaps happen. */
function trinketLane(r, clock) {
  const t = trinketsOf(r);
  if (!t.n) return "";
  const steps = {}; // minute step -> { item: games }
  for (const [key, [g]] of Object.entries(r.tk || {})) {
    const [item, min] = key.split("|");
    if (min === undefined || item === "0") continue;
    (steps[min] ??= {})[item] = g;
  }
  const name = (id) => dd.items[id]?.name || String(id);
  const start = Object.entries(t.start).sort((a, b) => b[1] - a[1])[0]?.[0] || 3340, kept = t.swaps.no;
  const swaps = t.list.filter((x) => x.k !== "no" && x.g / t.n >= 0.05).slice(0, 3);
  const SHADE = { 3364: "a", 3363: "b" }, shade = (id) => SHADE[id] || "c";
  const sum = (by) => Object.values(by).reduce((n, g) => n + g, 0);
  const top = Math.max(1, ...Object.values(steps).map(sum));
  const bars = Object.entries(steps).map(([min, by]) => {
    const parts = Object.entries(by).sort((a, b) => shade(a[0]).localeCompare(shade(b[0])));
    const tip = `First swap at ${min}–${Number(min) + 2} min:\n${parts.map(([id, g]) => `${name(id)}: ${pct(g / t.n, 0)} of games`).join("\n")}`;
    return `<span class="tb" style="left:${clock.at(Number(min))}%;width:${clock.at(2)}%;height:${(sum(by) / top) * 100}%" data-tip="${esc(tip)}">${parts.map(([id, g]) => `<i class="${shade(id)}" style="flex:${g}"></i>`).join("")}</span>`;
  }).join("");
  const marks = [{ id: start, min: 0, label: "start", tip: `${name(start)}, the starting trinket${kept ? `\nKept all game: ${pct(kept.g / t.n, 0)}, ${pct(kept.w / kept.g, 0)} win` : ""}` },
    ...swaps.map((x) => ({ id: x.k, min: x.min / x.g, g: x.g, w: x.w, label: avgMin(x), tip: `${name(x.k)}: ${pct(x.g / t.n, 0)} of games swap to it first, at ${avgMin(x)} on average\n${num(x.g)} games, ${pct(x.w / x.g, 0)} win` }))].sort((a, b) => a.min - b.min);
  const at = spread(clock, marks, clock.room(innerWidth > 900 ? 160 : 60));
  return `<div class="lrow"><span class="what">Trinket <small class="tkey">${swaps.map((x) => `<span><i class="${shade(x.k)}"></i>${esc(name(x.k).split(" ")[0])}</span>`).join("")}${kept ? `<span>${pct(kept.g / t.n, 0)} never swap</span>` : ""}</small></span>${lane(clock, `<span class="tswap">${bars}</span>${marks.map((m, i) =>
    `<span class="mk" style="left:${at[i].toFixed(2)}%" data-tip="${esc(m.tip)}">${itemImg(m.id)}<span class="tx"><b>${m.label}</b>${m.g ? `<span><small>${share(m.g, t.n)}</small> ${wrPill(m.w, m.g)}</span>` : ""}</span></span>`).join("")}`, "trinkets")}</div>`;
}

/** Boots in detail, for a tip: plain, finished by how many items came first, none. */
function bootsTip(b) {
  if (!b.n) return "";
  const AFTER = ["before the 1st item", "after the 1st item", "after the 2nd item", "later"];
  return [`Boots, ${num(b.n)} games:`, b.plain.g ? `Plain boots at ${avgMin(b.plain)}: ${share(b.plain.g, b.n)}` : "",
    ...AFTER.map((label, i) => (b.done.by[i] ? `Finished ${label}, at ${avgMin(b.done.by[i])}: ${share(b.done.by[i].g, b.n)}, ${pct(b.done.by[i].w / b.done.by[i].g, 0)} win` : "")),
    b.no[0] ? `Never finished: ${share(b.no[0], b.n)}, ${pct(b.no[1] / b.no[0], 0)} win` : ""].filter(Boolean).join("\n");
}

/** The support item's last step (Bounty of Worlds' choices). Match timelines don't log it, so it comes from end-of-game items. */
const SUPPORT_ITEMS = new Set([3869, 3870, 3871, 3876, 3877]);

/** A game count in little space: 840, 1.2k, 12k. */
const gameCount = (n) => `<span class="sr-only">, </span>${n < 1000 ? num(n) : n < 10000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : `${Math.round(n / 1000)}k`}<span class="sr-only"> games</span>`;

/** Nested item tree from path prefixes for one keystone: each column is the next finished item. Opens under a chosen build row. */
function itemTree(path, keystone) {
  const WIDTH = [3, 2, 1, 1, 1, 1]; // branches shown after each step
  const merged = {};
  for (const [full, [g, w]] of Object.entries(path || {})) {
    const [ks, key] = full.split("|");
    if (keystone && Number(ks) !== keystone) continue;
    const p = (merged[key] ??= [0, 0]);
    p[0] += g; p[1] += w;
  }
  const kids = {};
  for (const [key, [g, w]] of Object.entries(merged)) {
    const cut = key.lastIndexOf(">");
    (kids[cut < 0 ? "" : key.slice(0, cut)] ??= []).push({ key, id: key.slice(cut + 1), g, w });
  }
  for (const list of Object.values(kids)) list.sort((a, b) => b.g - a.g);
  const total = (kids[""] || []).reduce((n, x) => n + x.g, 0);
  if (!total) return `<p class="empty">No item orders recorded yet.</p>`;
  const branch = (parent, parentGames, depth, main) => { // main: still on the most common path
    const list = (kids[parent] || []).slice(0, WIDTH[depth]).filter((x, i) => i === 0 || x.g >= 2);
    return list.length ? `<ul>${list.map((x, i) => `<li><div class="node ${main && i === 0 ? "first" : ""}" data-tip="${esc(dd.items[x.id]?.name || x.id)}\n${num(x.g)} games, ${pct(x.w / x.g, 0)} win">
      ${itemImg(x.id)}<span><span class="pg"><b>${share(x.g, parentGames)}</b><small>${gameCount(x.g)}</small></span>${wrPill(x.w, x.g)}</span></div>${depth < 5 ? branch(x.key, x.g, depth + 1, main && i === 0) : ""}</li>`).join("")}</ul>` : "";
  };
  return `<div class="scroll"><div class="tree-head">${[1, 2, 3, 4, 5, 6].map((n) => `<span>Item ${n}</span>`).join("")}</div><div class="tree">${branch("", total, 0, true)}</div></div>
    <p class="muted note">${num(total)} games with item order${keystone ? ", with any secondary runes" : ""}. Each item shows how often it follows the one before it, its games, and its win rate.</p>`;
}

/** onLane: the timeline already shows the levels, so only the max orders. Which skill is taken at each level, compactly: the most common one per level in two rows of nine, then max orders. */
function skillGrid(r, onLane) {
  const n = sumGames(Object.fromEntries(Object.entries(r.lv || {}).filter(([k]) => parseInt(k) === 1)));
  if (!n) return `<p class="empty">No skill orders recorded yet.</p>`;
  const at = (lvl, s) => r.lv[lvl + s]?.[0] || 0;
  const levels = Array.from({ length: 18 }, (_, i) => i + 1);
  const cell = (l) => {
    const seen = [..."QWER"].reduce((t, x) => t + at(l, x), 0);
    if (!seen) return `<span class="skc none"><i>${l}</i></span>`;
    const best = [..."QWER"].reduce((a, b) => (at(l, b) > at(l, a) ? b : a));
    const tip = `Level ${l}\n${[..."QWER"].filter((x) => at(l, x)).map((x) => `${x}: ${pct(at(l, x) / seen, 0)}`).join("\n")}`;
    return `<span class="skc k${best}" data-tip="${tip}"><i>${l}</i><b>${best}</b><small>${pct(at(l, best) / seen, 0).replace("%", "")}</small></span>`;
  };
  const orders = byGames(r.mx).slice(0, 2), mxTotal = sumGames(r.mx);
  return `<div class="skwrap${onLane ? " only" : ""}">${onLane ? "" : `<div class="sk">${[levels.slice(0, 9), levels.slice(9)].map((row) => `<div class="skrow">${row.map(cell).join("")}</div>`).join("")}</div>`}
    ${orders.length ? `<div class="maxes"><div class="colhead"><span>Max order</span><span></span><span>Pick</span><span>Win</span></div>${orders.map((x) => `<div data-tip="${num(x.g)} games">${seqKeys(x.k)}
      <span class="track"><i style="width:${(x.g / mxTotal) * 100}%"></i></span><span class="pg"><b>${share(x.g, mxTotal)}</b><small>${gameCount(x.g)}</small></span>${wrPill(x.w, x.g)}</div>`).join("")}</div>` : ""}</div>`;
}

const treeOf = (id) => (dd.trees || []).find((t) => t.slots.flat().includes(id));

/** Full rune pages grouped by keystone and secondary tree, most picked first. rn and the totals only count those games. */
function runeCombos(r) {
  const combos = {};
  for (const [key, [g, w]] of Object.entries(r.pg || {})) {
    const ids = key.split("|").map((x) => x.split("-").map(Number));
    const trees = ids.map(([first]) => treeOf(first));
    if (!trees[0] || !trees[1]) continue;
    const k = `${ids[0][0]}-${trees[1].id}`;
    const x = (combos[k] ??= { k, keystone: ids[0][0], trees, g: 0, w: 0, rn: {} });
    x.g += g; x.w += w;
    for (const id of ids.flat()) { const n = (x.rn[id] ??= [0, 0]); n[0] += g; n[1] += w; }
  }
  // The page to copy: the most picked rune of each row, and of the secondary tree's rows the two most picked.
  for (const x of Object.values(combos)) {
    const best = (slot) => slot.reduce((a, b) => ((x.rn[b]?.[0] || 0) > (x.rn[a]?.[0] || 0) ? b : a));
    const second = x.trees[1].slots.slice(1).map(best), top = [...second].sort((a, b) => (x.rn[b]?.[0] || 0) - (x.rn[a]?.[0] || 0)).slice(0, 2);
    x.page = [[x.keystone, ...x.trees[0].slots.slice(1).map(best)], second.filter((id) => top.includes(id))];
  }
  return Object.values(combos).sort((a, b) => b.g - a.g);
}

/** The builds shown to begin with: the three most picked, so the Build tab fits one screen; the rest on request. */
const listed = (combos) => combos.slice(0, 3);

const OWN_MIN = 10; // games before a build's own spells and skills are shown instead of the role's
/**
 * The role as seen by one build (keystone and secondary tree): spells, max orders and skill levels come from its own games.
 * They're recorded per build since 2026-12-28; a split without enough of them stays the role's and is named in shared.
 */
function forBuild(r, x) {
  const out = { ...r, shared: {} };
  for (const [to, from] of [["sp", "bs"], ["mx", "bx"], ["lv", "bl"]]) {
    const own = {};
    for (const [k, v] of Object.entries(r[from] || {})) if (x && k.startsWith(`${x.k}|`)) own[k.slice(x.k.length + 1)] = v;
    const games = to === "lv" ? [..."QWER"].reduce((n, q) => n + (own[1 + q]?.[0] || 0), 0) : sumGames(own);
    if (games >= OWN_MIN) out[to] = own; else out.shared[to] = true;
  }
  return out;
}

/**
 * The build's rune page laid out as in the game: every rune in its place, the most picked of each row ringed.
 * Shares are of the build's games, shown for the picked runes and any other with 10% or more; the rest are in the tip.
 * Shards are recorded for the role only.
 */
function runePage(r, x) {
  const picked = new Set(x.page.flat());
  const cell = (img, on, name, g, w, n, note = "") => `<span class="rn${on ? " on" : ""}" data-tip="${esc(name)}\n${share(g, n)}${g ? `, ${pct(w / g, 0)} win` : ""}${note}">${img}<small>${on || g / n >= 0.1 ? share(g, n) : ""}</small></span>`;
  const slots = (tree, from) => tree.slots.slice(from).map((slot, i) => `<div class="rslot${from + i === 0 ? " keys" : ""}">${slot.map((id) => {
    const [g, w] = x.rn[id] || [0, 0];
    return cell(runeImg(id), picked.has(id), dd.runes[id]?.name || id, g, w, x.g);
  }).join("")}</div>`).join("");
  const head = (tree) => `<h3>${runeImg(tree.id)}${esc(dd.runes[tree.id]?.name || "")}</h3>`;
  const shards = !Object.keys(r.sh || {}).length ? "" : `<div class="shardgrid">${SHARD_ROWS.map(([label, ids], slot) => {
    const n = sumGames(Object.fromEntries(Object.entries(r.sh).filter(([k]) => k.startsWith(`${slot}:`)))) || 1;
    const list = ids.map((id) => [id, r.sh[`${slot}:${id}`] || [0, 0]]), top = Math.max(...list.map(([, [g]]) => g));
    return `<div class="rslot">${list.map(([id, [g, w]]) => cell(shardImg(id), g && g === top, SHARDS[id][0], g, w, n, `\n${label} shard, every build in the role`)).join("")}</div>`;
  }).join("")}</div>`;
  return `<div class="rpage" role="group" aria-label="Rune page"><div>${head(x.trees[0])}${slots(x.trees[0], 0)}</div><div>${head(x.trees[1])}${slots(x.trees[1], 1)}${shards}</div></div>`;
}

/** Per-game numbers of everyone with the chosen row's keystone, next to the role's own. */
function keystoneStats(r, x) {
  const avg = derive(r.m), support = r.role === "UTILITY", ks = x?.keystone;
  const STATS = [
    support ? ["Heal / min", (s, min) => s("ally_heal") / min, avg.hpm, int] : ["Damage / min", (s, min) => s("dmg") / min, avg.dpm, int],
    ["Taken / min", (s, min) => s("taken") / min, avg.tpm, int],
    ["KDA", (s) => kdaOf(s("kills"), s("deaths"), s("assists")), avg.kda, (v) => fix(v, 2)],
    ["Gold / min", (s, min) => s("gold") / min, avg.gpm, int],
    ["CS / min", (s, min) => s("cs") / min, avg.csm, (v) => fix(v, 1)],
    ["Game time", (s, min, n) => s("secs") / n, avg.len, mmss],
  ];
  const sum = (k) => r.km?.[`${ks}|${k}`]?.[0] ?? 0, n = r.km?.[`${ks}|secs`]?.[1] ?? 0;
  if (n < 10) return `<p class="kstats few muted">Only ${num(n)} games recorded with this keystone; shown from 10.</p>`;
  const min = sum("secs") / 60;
  const tip = `${num(n)} games with ${dd.runes[ks]?.name || "this keystone"}\nKills, deaths, assists: ${fix(sum("kills") / n)} / ${fix(sum("deaths") / n)} / ${fix(sum("assists") / n)}\n` +
    `Damage mitigated: ${int(sum("mitigated") / min)} a minute${support ? `\nDamage to champions: ${int(sum("dmg") / min)} a minute` : ""}\n▲▼ 5% above or below the champion's average in the role`;
  return `<div class="kstats" data-tip="${esc(tip)}">${STATS.map(([label, get, base, f]) => {
    const v = get(sum, min, n);
    const dir = Number.isFinite(base) && base > 0 ? (v >= base * 1.05 ? "up" : v <= base * 0.95 ? "down" : "") : "";
    return `<span><b class="${dir}">${f(v)}</b><small>${label}</small></span>`;
  }).join("")}</div>`;
}

const seqKeys = (order) => `<span class="seq">${[...order].map((y) => `<span class="key k${y}">${y}</span>`).join("›")}</span>`;
const itemNames = (ids) => ids.map((id) => dd.items[id]?.name || id);

/** One build to choose from: its runes, pick and win rate, then its spells, max order and first three items. */
function buildCard(r, x, games, on) {
  const b = forBuild(r, x), name = (id) => esc(dd.runes[id]?.name || id);
  const spells = byGames(b.sp)[0], order = byGames(b.mx)[0], core = topBuilds(r.path, x.keystone, 1).list[0];
  const part = (html, tip, shared) => `<span class="${shared ? "shared" : ""}" data-tip="${esc(tip)}${shared ? "\nEvery build in the role: this one has too few games recorded" : ""}">${html}</span>`;
  return `<button class="bcard" data-combo="${x.k}" aria-pressed="${on}">
    <span class="bk">${runeImg(x.keystone)}${runeImg(x.trees[1].id)}</span>
    <span class="bn">${name(x.keystone)} <small>+ ${name(x.trees[1].id)}</small></span>
    <span class="br"><b class="pk" style="--p:${(x.g / games).toFixed(3)}" data-tip="${num(x.g)} games">${share(x.g, games)}</b>${wrPill(x.w, x.g)}</span>
    <span class="bp">${spells ? part(spells.k.split("-").map(spellImg).join(""), "Most common spells", b.shared.sp) : ""}${order ? part(seqKeys(order.k), "Most common max order", b.shared.mx) : ""}${core ? part(core.ids.map((id) => itemImg(id)).join(""), itemNames(core.ids).join(" › ")) : ""}</span></button>`;
}

/** What has no time on the clock: starting items, the support item and free boots. Junglers' pet is among the starting items. */
function untimed(r, x) {
  const starts = byGames(r.st), startGames = sumGames(r.st), foot = x.rn[FOOTWEAR];
  const quests = Object.entries(r.it || {}).filter(([id, [g]]) => SUPPORT_ITEMS.has(Number(id)) && g / (r.games || 1) >= 0.1).sort((a, b) => b[1][0] - a[1][0]);
  return `${starts.length ? `<span class="step start" data-tip="${esc(`Starting items, every game in the role:\n${starts.slice(0, 4).map((s) => `${itemNames(s.k.split("-")).join(" + ")}: ${share(s.g, startGames)}, ${pct(s.w / s.g, 0)} win`).join("\n")}`)}"><span class="made">${starts[0].k.split("-").map((id) => itemImg(id, "icon xs")).join("")}</span><span class="t">start ${share(starts[0].g, startGames)}</span></span>` : ""}${
    quests.length ? `<span class="step" data-tip="${esc(`Support item finished by the end, share of games:\n${quests.map(([id, [g]]) => `${dd.items[id]?.name || id}: ${share(g, r.games)}`).join("\n")}`)}">${itemImg(quests[0][0])}<span class="t">quest</span></span>` : ""}${
    foot && foot[0] / x.g >= 0.1 ? `<span class="step" data-tip="Magical Footwear in ${share(foot[0], x.g)} of these pages">${itemImg(2422)}<span class="t">free ${share(foot[0], x.g)}</span></span>` : ""}`;
}

/** The most common item order with components, pick and win rates. */
function itemSteps(r, x) {
  const steps = mainPath(r.path, x.keystone, x.follow).map((s, i) => ({ ...s, nth: i + 1 })).filter((s) => !SUPPORT_ITEMS.has(s.id)), boots = bootsOf(r, x.keystone);
  let nth = 0;
  return `${steps.length && boots.plain.g ? `<span class="step" data-tip="${esc(bootsTip(boots))}">${itemImg(1001)}<span class="t">${avgMin(boots.plain)}</span></span>` : ""}${steps.map((s) => {
    const isBoots = dd.items[s.id]?.boots;
    if (!isBoots) nth++;
    const parts = !isBoots ? mainParts(r, nth, s.id) : null;
    const secs = itemTime(r, s.nth, s.id);
    return `<span class="step it" data-tip="${esc(dd.items[s.id]?.name || s.id)}\n${num(s.g)} games, ${pct(s.w / s.g, 0)} win${secs == null ? "" : `\nFinished at ${mmss(secs)} on average, as item ${s.nth}`}${isBoots && boots.done.g ? `\n\n${bootsTip(boots)}` : ""}">${timedImg(s.id, secs)}<span class="pg"><b>${share(s.g, s.from)}</b><small>${gameCount(s.g)}</small></span>${wrPill(s.w, s.g)}
      ${isBoots && boots.done.g ? `<span class="t">${avgMin(boots.done)}</span>` : parts ? `<span class="made" data-tip="Components, in the order bought: ${share(parts.g, parts.games)} of ${num(parts.games)} games">${parts.parts.length ? parts.parts.map((p) => itemImg(p, "icon xs")).join("") : `<span class="t">at once</span>`}</span>` : ""}</span>`;
  }).join("")}` || `<span class="muted">No item orders recorded yet.</span>`;
}

/**
 * Item builds of the keystone, told apart by their first three finished items in order, each going on with what most often
 * follows. Choosing one puts it on the timeline.
 */
function itemBuilds(r, x, more) {
  const { games, list } = topBuilds(r.path, x.keystone, 12), all = list.filter((b, i) => !i || b.g >= 2), shown = more ? all : all.slice(0, 3);
  if (!shown.length) return `<p class="empty">No games with three finished items yet.</p>`;
  const finished = (follow) => mainPath(r.path, x.keystone, follow).filter((s) => !SUPPORT_ITEMS.has(Number(s.id)) && !dd.items[s.id]?.boots);
  const now = finished(x.follow).slice(0, 3).map((s) => s.id).join(">");
  return `<div class="mini ibuilds"><div class="colhead"><span>First three, then most common</span><span>Pick</span><span>Win</span></div>${shown.map((b) => {
    const rest = finished(b.key).slice(3);
    const then = rest.length ? `\nThen, whatever the order before:\n${rest.map((s) => `${itemNames([s.id])[0]}: ${share(s.g, s.from).replace("&lt;", "<")} of ${num(s.from)} games`).join("\n")}` : "";
    return `<button data-follow="${b.key}" aria-pressed="${b.ids.join(">") === now}" data-tip="${esc(itemNames(b.ids).join(" › "))}\n${num(b.g)} of ${num(games)} games with three items${esc(then)}\nChoose it to see it on the timeline"><span class="icons">${b.ids.map((id) => itemImg(id)).join("<i>›</i>")}${rest.length ? `<span class="then"><i>›</i>${rest.map((s) => itemImg(s.id)).join("")}</span>` : ""}</span><b class="val">${share(b.g, games)}</b>${wrPill(b.w, b.g)}</button>`;
  }).join("")}${all.length > 3 ? `<button class="link back more" data-variants="${more ? "" : 1}">${more ? "Show fewer" : `Show ${all.length - 3} more`}</button>` : ""}</div>`;
}

/**
 * The Build tab: builds to choose from (keystone and secondary tree), then everything about the chosen one: its rune page
 * as in the game beside its items, skills and trinket on one game clock, and its skills, spells and item builds below.
 */
function buildPanel(r, pick) {
  const combos = runeCombos(r), games = combos.reduce((n, x) => n + x.g, 0);
  const x = combos.find((y) => y.k === pick.combo) || combos[0], b = forBuild(r, x);
  x.follow = pick.path;
  const shown = pick.all ? combos : listed(combos), rest = combos.length - shown.length;
  const marks = laneMarks(r, x), clock = clockOf(r, [marks]), skills = skillLane(b, clock);
  const from = (split) => (b.shared[split] ? ` <span class="muted" data-tip="This build has under ${OWN_MIN} games with these recorded, so they're from every build in the role.">all builds</span>` : "");
  const spells = byGames(b.sp), spellGames = sumGames(b.sp), started = sumGames(Object.fromEntries(Object.entries(b.lv || {}).filter(([k]) => parseInt(k) === 1)));
  return `<div class="card"><div class="cardhead"><h2>Builds</h2>${legend()}</div>
      <div class="bcards">${shown.map((y) => buildCard(r, y, games, y === x)).join("")}</div>
      <div class="bmain">${runePage(r, x)}
        <div class="lanes"><div class="lrow"><span></span>${clockHead(clock)}</div>
          <div class="lrow items"><span class="what"><span class="steps untimed">${untimed(r, x)}</span></span>${itemLane(clock, marks)}</div>
          ${skills}${trinketLane(r, clock)}</div></div>
      ${pick.open ? `<div class="ctree" id="tree"><div class="steps">${itemSteps(r, x)}</div><h3>Every item order ${runeImg(x.keystone, "icon sm")} <span class="muted">${esc(dd.runes[x.keystone]?.name || x.keystone)}</span></h3>${itemTree(r.path, x.keystone)}</div>` : ""}
      <p class="muted note"><button class="link back" data-orders="1" aria-expanded="${!!pick.open}">${pick.open ? "Hide item orders" : "Components and every item order"}</button>${pick.path ? ` · <button class="link back" data-follow="">Back to most common</button>` : ""} · <span data-tip="A build is a keystone with a secondary tree; the rings mark the most picked rune of each row. Runes, spells and skills count its own games. Items and boots count every game with its keystone. Shards, starting items, trinkets and level times are the role's. Items sit at their average finish time, with the other items finished at that point under them, faded when that is after the average game ends.">${num(games)} games with full rune pages <span class="qmark">?</span></span>${marks.some((m) => m.guess) ? " · Dashed items have no finish time yet: shown in order." : ""}
        ${rest ? `<button class="link back" data-more="1">Show ${rest} rarer</button>` : pick.all ? `<button class="link back" data-more="0">Show fewer</button>` : ""}</p></div>
    <div class="b-foot${skills ? "" : " levels"}">
      <div class="card b-skill"><h2>Skill order <span class="qmark" data-tip="From ${num(started)} games. The most common skill at each level, with its share; hover a level for the rest.">?</span>${from("mx")}</h2>${skillGrid(b, !!skills)}</div>
      <div class="card"><h2>Spells${from("sp")}</h2>${spellGames ? `<div class="mini"><div class="colhead"><span></span><span>Pick</span><span>Win</span></div>${common(spells, spellGames).slice(0, 3).map((s) =>
        `<div data-tip="${num(s.g)} games"><span class="icons">${s.k.split("-").map(spellImg).join("")}</span><b class="val">${share(s.g, spellGames)}</b>${wrPill(s.w, s.g)}</div>`).join("")}</div>` : `<p class="empty">Not enough games yet.</p>`}</div>
      <div class="card"><h2>Item builds <span class="qmark" data-tip="Told apart by the first three finished items in order, so the same items in another order are their own row; the rates are for those three. Smaller items after them are the most common next ones, counted over games with the same items before in any order. Boots are left out. Every game with this keystone.">?</span></h2>${itemBuilds(r, x, pick.variants)}</div>
      <div class="card"><h2>Per game <span class="qmark" data-tip="Averages of every game with this keystone.">?</span></h2><div id="kst">${keystoneStats(r, x)}</div></div>
    </div>`;
}

// ---------- champion page ----------

// Drawn at about the size shown, so chart text stays readable on a phone.
const chartWidth = () => Math.max(260, Math.min(560, innerWidth - 66));

/** Win rate by game length: dots with their 95% range, on one axis. */
function lengthChart(rec) {
  const LEN = [["0", "Under 25"], ["25", "25–30"], ["30", "30–35"], ["35", "Over 35"]];
  const pts = LEN.map(([k, label]) => { const [g, w] = rec[k] || [0, 0]; return { label, g, w, wr: g ? w / g : null, m: margin(w, g) }; });
  const has = pts.filter((p) => p.g);
  if (!has.length) return `<p class="empty">Not enough games yet.</p>`;
  const reach = Math.min(0.5, Math.max(0.04, ...has.map((p) => Math.abs(p.wr - 0.5) + p.m)) * 1.05);
  const W = Math.min(400, chartWidth()), H = 230, L = 48, R = 20, T = 26, B = 44;
  const X = (i) => L + ((i + 0.5) / 4) * (W - L - R), Y = (v) => T + ((0.5 + reach - v) / (2 * reach)) * (H - T - B);
  const step = reach > 0.25 ? 0.2 : reach > 0.12 ? 0.1 : reach > 0.06 ? 0.05 : 0.02;
  const ticks = []; for (let n = -Math.floor(reach / step); n <= reach / step; n++) ticks.push(0.5 + n * step);
  return `<div class="body"><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Win rate by game length: ${has.map((p) => `${p.label} minutes ${pct(p.wr)}`).join(", ")}">
    ${ticks.map((v) => `<line class="${Math.abs(v - 0.5) < 1e-9 ? "mid" : "ax"}" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${pct(v, 0)}</text>`).join("")}
    <polyline fill="none" stroke="var(--even)" stroke-width="2" stroke-linejoin="round" points="${pts.map((p, i) => (p.g ? `${X(i)},${Y(p.wr)}` : "")).join(" ")}"/>
    ${pts.map((p, i) => p.g ? `<g data-tip="${p.label} minutes\n${pct(p.wr)} win rate, ±${(p.m * 100).toFixed(1)}\n${num(p.g)} games">
      <rect x="${X(i) - 36}" y="${T}" width="72" height="${H - T - B}" fill="transparent"/>
      <line x1="${X(i)}" x2="${X(i)}" y1="${Y(p.wr + p.m)}" y2="${Y(p.wr - p.m)}" stroke="var(--even)" stroke-width="2"/>
      <circle cx="${X(i)}" cy="${Y(p.wr)}" r="7" fill="var(--${p.wr >= 0.5 ? "win" : "loss"}-fill)" stroke="var(--panel)" stroke-width="2"/>
      <text class="v" x="${X(i) + 11}" y="${Y(p.wr) - 8}">${pct(p.wr, W < 400 ? 0 : 1)}</text></g>` : "").join("")}
    ${pts.map((p, i) => `<text x="${X(i)}" y="${H - 22}" text-anchor="middle">${p.label}</text><text x="${X(i)}" y="${H - 6}" text-anchor="middle">${num(p.g)} games</text>`).join("")}
  </svg></div>`;
}

const PATH_START = { red: "Red buff", blue: "Blue buff", enemy: "Enemy jungle", other: "Unclear" };
const PATH_END = {
  full: ["Full clear", "Six camps before any recall or fight"],
  recall3: ["One side, then recall", "Back at the shop after up to 3 camps"],
  recall6: ["4+ camps, then recall", "Back at the shop after 4 or more camps, before finishing a full clear"],
  fight3: ["One side, then fight", "A kill, assist or death after up to 3 camps"],
  fight6: ["4+ camps, then fight", "A kill, assist or death after 4 or more camps"],
  invade: ["Invade", "In the enemy jungle at 2:00 or 3:00"],
  other: ["Something else", "No full clear by 4:00, and no recall, fight or invade seen"],
};

/** The buff most junglers on this champion start at: "red" or "blue". */
function usualStart(r) {
  const n = { red: 0, blue: 0 };
  for (const x of byGames(r.jp)) { const k = x.k.split("|")[0]; if (k in n) n[k] += x.g; }
  return n.blue > n.red ? "blue" : "red";
}

/** How junglers begin: the start, then what came first. */
function pathCard(r) {
  const all = byGames(r.jp).map((x) => ({ ...x, start: x.k.split("|")[0], end: x.k.split("|")[1] }));
  const games = all.reduce((n, x) => n + x.g, 0);
  if (!games) return `<h2>First path</h2><p class="empty">No jungle paths recorded yet.</p>`;
  const starts = Object.keys(PATH_START).map((k) => {
    const list = all.filter((x) => x.start === k);
    return { k, g: list.reduce((n, x) => n + x.g, 0), w: list.reduce((n, x) => n + x.w, 0) };
  }).filter((x) => x.g);
  const rows = common(all, games).slice(0, 10), rest = all.slice(rows.length).reduce((n, x) => n + x.g, 0);
  return `<h2>First path <span class="muted">${num(games)} games</span></h2>
    <div class="starts">${starts.map((x) => `<span data-tip="${num(x.g)} games">${PATH_START[x.k]} start <b>${share(x.g, games)}</b>${wrPill(x.w, x.g)}</span>`).join("")}</div>
    <div class="hlist"><div class="hrow jrow colhead"><span>Start</span><span>Then</span><span></span><span>Pick</span><span>Win</span></div>${rows.map((x) => `
      <div class="hrow jrow" data-tip="${PATH_END[x.end]?.[1] ?? ""}\n${num(x.g)} games"><span>${PATH_START[x.start] ?? esc(x.start)}</span><b>${PATH_END[x.end]?.[0] ?? esc(x.end)}</b>
        <span class="track"><i style="width:${(x.g / games) * 100}%"></i></span><b class="val">${share(x.g, games)}</b>${wrPill(x.w, x.g)}</div>`).join("")}</div>
    <p class="muted note">What came first after the start.${rest ? ` Rarer paths: ${num(rest)} games.` : ""} Recalls and fights have exact times. Camps and invades come from once-a-minute positions, so camps can be off by one and short invades are missed.</p>`;
}

/** How long first clears take, in columns of 2 to 5 seconds. */
function clearChart(clr, stats) {
  const secs = Object.keys(clr || {}).map((k) => parseInt(k));
  if (!secs.length) return "";
  const size = Math.max(...secs) - Math.min(...secs) < 50 ? 2 : 5;
  const bins = {};
  for (const [key, [g]] of Object.entries(clr)) { const b = Math.floor(parseInt(key) / size) * size; bins[b] = (bins[b] || 0) + g; }
  const keys = Object.keys(bins).map(Number);
  const lo = Math.min(...keys), hi = Math.max(...keys) + size, n = (hi - lo) / size, max = Math.max(...Object.values(bins));
  const W = chartWidth(), H = 200, L = 16, R = 16, T = 34, B = 28;
  const X = (v) => L + ((v - lo) / (hi - lo)) * (W - L - R), bw = Math.min(24, (W - L - R) / n - 2);
  const h = (c) => (c / max) * (H - T - B);
  return `<div class="body"><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="First clears by time, fastest ${clock(stats.fastest)}, average ${clock(stats.avg)}">
    <line class="ax" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/>
    ${keys.map((k) => { const x = X(k + size / 2) - bw / 2, y = H - B - h(bins[k]), r = Math.min(4, h(bins[k]), bw / 2);
      return `<g data-tip="${clock(k)} to ${clock(k + size - 1)}\n${num(bins[k])} clears"><rect x="${X(k)}" y="${T}" width="${(W - L - R) / n}" height="${H - T - B}" fill="transparent"/>
        <path fill="var(--win-fill)" d="M${x} ${H - B}V${y + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${H - B}z"/></g>`; }).join("")}
    <line x1="${X(stats.avg)}" x2="${X(stats.avg)}" y1="${T - 6}" y2="${H - B}" stroke="var(--text)" stroke-width="2"/>
    <text class="v" x="${X(stats.avg)}" y="${T - 14}" text-anchor="${stats.avg > (lo + hi) / 2 ? "end" : "start"}">Average ${clock(stats.avg)}</text>
    ${[lo, ...Array.from({ length: 20 }, (_, i) => Math.ceil((lo + 1) / (size * 5)) * size * 5 + i * size * 5).filter((v) => v < hi && v - lo >= size * 3)].map((v) => `<text x="${X(v)}" y="${H - 8}" text-anchor="middle">${clock(v)}</text>`).join("")}
  </svg></div>`;
}

/** Physical, magic and true damage as one bar. */
function damageBar(d) {
  const parts = [["Physical", d.phys, "phys"], ["Magic", d.magic, "magic"], ["True", d.tru, "true"]].filter(([, x]) => x > 0);
  if (!parts.length) return `<p class="empty">No damage recorded yet.</p>`;
  return `<div class="body"><div class="seg" role="img" aria-label="${parts.map(([l, x]) => `${l} ${pct(x, 0)}`).join(", ")}">${parts.map(([l, x, c]) =>
    `<span style="flex:${x} 1 0;background:var(--${c});${x < 0.12 ? "padding:0" : ""}" data-tip="${l} damage: ${pct(x)}">${x >= 0.12 ? pct(x, 0) : ""}</span>`).join("")}</div>
    <div class="legend">${parts.map(([l, x, c]) => `<span><i style="background:var(--${c})"></i>${l}${x < 0.12 ? ` ${pct(x, 0)}` : ""}</span>`).join("")}</div></div>`;
}

/** A link to the calculator with a champion's most common build, once it's known. */
let calcBuild = "";
const calcHref = (c) => `#/calculator?c=${c.id}${calcBuild}`;
function rememberBuild(c, r, x) {
  const items = mainPath(r.path, x?.keystone ?? 0, x?.follow).map((s) => s.id);
  const shards = [0, 1, 2].map((slot) => byGames(Object.fromEntries(Object.entries(r.sh || {}).filter(([k]) => k.startsWith(`${slot}:`))))[0]?.k.split(":")[1]);
  const order = byGames(r.mx)[0]?.k;
  calcBuild = `&l=13${items.length ? `&i=${items.join(",")}` : ""}${x ? `&k=${x.page.flat().join(",")}` : ""}${shards.every(Boolean) ? `&s=${shards.join(",")}` : ""}${order ? `&o=${order}` : ""}`;
  $("#opencalc")?.setAttribute("href", calcHref(c));
}

/** The abilities under the banner: five icons and the chosen one's text with its formulas. */
async function showAbilities(c) {
  let m, data;
  try {
    m = await import("/abilities.js");
    data = await m.gameData(`champions/${c.id}`);
  } catch {
    return; // a champion newer than the game data; the page works without
  }
  const el = $("#abilities");
  if (!el || document.title !== `${c.name} · Rift Stats`) return; // moved on meanwhile
  const list = m.keyed(data);
  let key = ""; // the text opens on a click, so the Build tab fits one screen
  const draw = () => {
    const a = list.find((x) => x.key === key);
    el.innerHTML = `<div class="abar">${list.map((x) => `<button data-ability="${x.key}" aria-pressed="${x.key === key}" aria-label="${esc(`${x.key} ${x.name}`)}" title="${esc(x.name)}">${m.abilityIcon(data, x, dd.v)}<b>${x.key}</b></button>`).join("")}
        <a class="link" id="opencalc" href="${calcHref(c)}">Open in calculator</a></div>`;
    const card = $("#acard");
    if (card) card.innerHTML = a ? `<div class="card acard"><h2>${esc(a.name)} <span class="muted">${m.abilityFacts(a)}</span></h2>${m.abilityText(a, null, { melee: data.stats.range < 300 })}</div>` : "";
  };
  el.onclick = (e) => {
    const b = e.target.closest("button[data-ability]");
    if (!b) return;
    key = key === b.dataset.ability ? "" : b.dataset.ability; // again to hide it
    draw();
    $(`button[data-ability="${b.dataset.ability}"]`, el)?.focus();
  };
  draw();
}

async function viewChampion(slug, params) {
  const id = findChampBySlug(slug);
  if (!id) return notFound(`No champion called “${esc(slug)}”.`);
  const c = champ(id);
  document.title = `${c.name} · Rift Stats`;
  view.innerHTML = `
    <div class="splash slim">${splash(id)}<div class="in"><div><h1>${esc(c.name)}</h1><div class="sub" id="sub">Loading…</div><div id="abilities"></div></div><div class="headline" id="headline"></div></div></div>
    <div id="acard"></div>
    <div class="bar"><div class="tabs" id="sections" aria-label="Section"></div><div class="tabs push" id="croles" aria-label="Role"></div>${controls({ roles: false })}</div>
    <div id="cbody"></div>`;

  calcBuild = "";
  showAbilities(c);
  let data, peers;
  let role = params.get("role");
  let tab = params.get("tab") || "build";
  let pick = {}; // chosen tree pair and keystone
  let vsSort = "games", vsFind = ""; // how lane matchups are sorted, and the name searched for
  let clips = []; // the cards with videos, stopped when their section is hidden
  let drawVs = () => {}; // redraws the matchup list after a new sort, set by draw
  const remember = () => history.replaceState(null, "", `#/champion/${c.id}?role=${role}${tab === "build" ? "" : `&tab=${tab}`}`);
  const showTab = () => {
    for (const x of $("#sections").children) x.setAttribute("aria-pressed", x.dataset.tab === tab);
    for (const x of $("#cbody").children) x.hidden = x.dataset.panel !== tab;
    for (const x of clips) if (x.closest("[data-panel]")?.hidden) x.stop?.(); // no sound from a hidden section
  };
  const load = async () => {
    $("#cbody").innerHTML = `<p class="empty">Loading…</p>`;
    const q = `tier=${state.tier}&patch=${patchParam()}&server=${state.server}&players=${state.players}`;
    // The champion list only adds grades and comparisons, so the page works without it.
    let list;
    [data, list] = await Promise.all([api(`/api/champion?id=${id}&${q}`), api(`/api/champions?${q}`).catch(() => null)]);
    peers = list ? addGrades(list.champions.map((x) => ({ ...x, ...derive(x), ...ranked(x) })), list.totalMatches || 1) : [];
    draw();
  };
  /** The Build tab's contents, or null without rune pages. Also sets the build the calculator opens with. */
  const builds = (r) => {
    const combos = runeCombos(r), x = combos.find((y) => y.k === pick.combo) || combos[0];
    if (x) x.follow = pick.path;
    rememberBuild(c, forBuild(r, x), x);
    return x ? buildPanel(r, pick) : null;
  };
  const draw = () => {
    const roles = data.roles;
    if (!roles.length) {
      $("#sub").textContent = `Patch ${data.patch ?? "–"}`;
      $("#croles").innerHTML = $("#headline").innerHTML = $("#sections").innerHTML = "";
      $("#cbody").innerHTML = `<p class="empty">No games for ${esc(c.name)} on this server, patch${state.players === "all" ? " and rank" : ", rank and players"} yet.${playersNote()}</p>`;
      return;
    }
    if (!roles.some((r) => r.role === role)) role = roles[0].role;
    const r = roles.find((x) => x.role === role);
    const all = roles.reduce((n, x) => n + x.games, 0);
    const roleName = ROLE_NAME[role] || role;
    const tabs = [["build", "Build"], ["matchups", "Matchups"], ...(role === "JUNGLE" ? [["jungle", "Jungle"]] : []), ["combos", "Combos"], ["stats", "Stats"]];
    if (!tabs.some(([k]) => k === tab)) tab = "build";
    $("#sections").innerHTML = tabs.map(([k, l]) => `<button data-tab="${k}">${l}</button>`).join("");
    $("#croles").innerHTML = roles
      .map((x) => `<button data-r="${x.role}" aria-pressed="${x.role === role}">${ROLE_NAME[x.role] || x.role} <span class="muted">${pct(x.games / all, 0)}</span></button>`)
      .join("");
    $("#sub").textContent = `${roleName} · Patch ${data.patch} · ${TIER_GROUPS.find(([k]) => k === state.tier)?.[1]} · ${state.server === "all" ? "All servers" : status.platforms[state.server] || state.server}${state.players === "all" ? "" : ` · ${playersLabel(state.players)}`}`;

    const total = data.totalMatches || 1;
    const d = derive(r.m);
    const graded = peers.filter((x) => x.role === role && x.grade);
    const self = graded.find((x) => String(x.champ) === String(id));
    const head = (v, label) => `<div class="h"><b>${v}</b><span>${label}</span></div>`;
    $("#headline").innerHTML = `${gradeBadge(self?.grade, "big")}
      ${head(`${pct(r.wins / r.games)}<span class="ci">±${(margin(r.wins, r.games) * 100).toFixed(1)}</span>`, "Win rate")}
      ${head(pct(r.games / total), "Pick rate")}${head(perc(ratio(data.bans, data.banMatches)), "Ban rate")}${head(num(r.games), "Games")}`;

    /** Where this champion's number falls among everyone graded in the role, and the role's average weighted by games. */
    const place = (key) => {
      const pts = graded.filter((x) => Number.isFinite(x[key])), vals = pts.map((x) => x[key]);
      const lo = Math.min(...vals), hi = Math.max(...vals), v = RANKED.includes(key) ? self?.[key] : d[key];
      const placed = self && vals.length >= 3 && hi !== lo && Number.isFinite(v);
      const weight = pts.reduce((n, x) => n + (x.games || 1), 0);
      const avg = weight ? pts.reduce((n, x) => n + x[key] * (x.games || 1), 0) / weight : NaN;
      return { placed, rank: placed ? vals.filter((x) => x > v).length + 1 : 0, vals, lo, hi, v, avg };
    };
    /** A tile that also says where its number falls. */
    const rankTile = (label, value, key, sub) => {
      const { placed, rank, vals } = place(key);
      return statTile(label, value, [sub, placed && `#${rank} of ${vals.length}`].filter(Boolean).join(" · "));
    };
    /** "Top 12%" from the highest, or "bottom 30%" for the lower half; a plain rank among fewer than 10. */
    const standing = (rank, n) => (n < 10 ? `#${rank} of ${n}` : rank <= n / 2 ? `top ${Math.max(1, Math.round((rank / n) * 100))}%` : `bottom ${Math.max(1, Math.round(((n - rank + 1) / n) * 100))}%`);
    /**
     * One number, compared with the role: the difference from the role's average leads (as a share, in points for
     * rates, or as is for numbers that can be negative), then its standing; the value itself sits under the name.
     * The bar runs from the role's lowest to its highest, the tick is the average and the fill reaches the champion.
     * Neutral on purpose: more is not always better (damage taken, game length).
     */
    const metric = (label, value, key, sub = "", how = {}) => {
      const { placed, rank, vals, lo, hi, v, avg } = place(key);
      const show = how.fmt || ((x) => x);
      if (!placed || !Number.isFinite(avg)) return `<div class="mrow"><span class="k">${label}${sub ? `<small>${sub}</small>` : ""}</span><span></span><span class="v"><b>${value}</b></span></div>`;
      const at = (x) => Math.max(0, Math.min(1, (x - lo) / (hi - lo))) * 100;
      const diff = v - avg, kind = how.diff || (avg > 0 ? "rel" : "abs");
      const mag = kind === "rel" ? `${Math.abs(Math.round((diff / avg) * 100))}%` : kind === "pts" ? `${fix(Math.abs(diff) * 100, 1)} pts` : stripTags(show(Math.abs(diff)));
      const delta = `${zeroish(mag) ? "±" : diff >= 0 ? "+" : "−"}${mag}`.replace(" pts", `<span class="u">pts</span>`);
      const [a, b] = [at(avg), at(v)].sort((x, y) => x - y);
      const tip = `${c.name}: ${stripTags(value)}\n${roleName} average: ${stripTags(show(avg))}, weighted by games\nNumber ${rank} of ${vals.length} ${roleName.toLowerCase()} picks, from the highest\nThe bar runs from the lowest to the highest; the tick is the average.`;
      return `<div class="mrow" data-tip="${esc(tip)}">
        <span class="k">${label}<small><span class="raw">${value}</span><span class="avg"> · avg ${show(avg)}</span>${sub ? ` · ${sub}` : ""}</small></span>
        <span class="line"><em style="left:${a}%;width:${b - a}%"></em><u style="left:${at(avg)}%"></u><i style="left:${at(v)}%"></i></span>
        <span class="v"><b>${delta}</b><small>${standing(rank, vals.length)}</small></span></div>`;
    };
    const metrics = (title, rows) => `<div class="card"><h2>${title}</h2><div class="mlist">${rows.join("")}</div></div>`;

    const minVs = Math.max(5, Math.round(r.games * 0.01));
    const vs = Object.entries(r.vs).map(([cid, [g, w]]) => ({ cid, g, w, wr: w / g })).filter((x) => x.g > 0);
    pick = {};
    const clears = [
      ["All clears", clearStats(r.clr)],
      ["Red buff start", clearStats(r.clr, (start) => start === "red")],
      ["Blue buff start", clearStats(r.clr, (start) => start === "blue")],
      ["Blue team", clearStats(r.clr, (_, team) => team === "100")],
      ["Red team", clearStats(r.clr, (_, team) => team === "200")],
    ];
    const clearAll = clears[0][1];

    // Splits were added later than win rates, so divide by the games that have them.
    const pickRows = (list, games, label, cell, wide) => list.length
      ? `<div class="hlist"><div class="hrow irow colhead ${wide ? "wide" : ""}">${wide ? "" : "<span></span>"}<span>${label}</span><span></span><span>Pick</span><span>Win</span></div>${common(list, games).map((x) => `<div class="hrow irow ${wide ? "wide" : ""}" data-tip="${num(x.g)} games">${cell(x.k)}
          <span class="track"><i style="width:${(x.g / games) * 100}%"></i></span><b class="val">${share(x.g, games)}</b>${wrPill(x.w, x.g)}</div>`).join("")}</div>`
      : `<p class="empty">Not enough games yet.</p>`;
    /** Every lane opponent seen, most played first or by win rate; the ones under minVs games are dimmed and go last when sorting by win rate. */
    const matchups = () => {
      if (!vs.length) return `<p class="empty">No lane opponents recorded yet.</p>`;
      const sure = (x) => x.g >= minVs;
      const want = norm(vsFind);
      const list = vs.filter((x) => norm(champ(x.cid).name).includes(want)).sort(vsSort === "games" ? (a, b) => b.g - a.g
        : (a, b) => sure(b) - sure(a) || (vsSort === "best" ? b.wr - a.wr : a.wr - b.wr) || b.g - a.g);
      if (!list.length) return `<p class="empty">No opponent by that name.</p>`;
      return `<div class="hlist vslist">${list.map((x) => `<a class="hrow ${sure(x) ? "" : "low"}" href="${champLink(x.cid, role)}">${champImg(x.cid)}<span class="n">${esc(champ(x.cid).name)}<small>${num(x.g)} games</small></span>${wrBar(x.w, x.g)}<span class="val">${pct(x.wr)}</span></a>`).join("")}</div>`;
    };
    const vsTabs = () => [["games", "Most played"], ["best", "Best"], ["worst", "Worst"]]
      .map(([k, l]) => `<button data-vs="${k}" aria-pressed="${k === vsSort}">${l}</button>`).join("");
    const sides = [["100", "Blue side"], ["200", "Red side"]].map(([k, label]) => {
      const [g, w] = r.side[k] || [0, 0];
      return `<div class="hrow" style="grid-template-columns: 1fr 1.6fr 112px"><span class="n">${label}<small>${num(g)} games</small></span>${wrBar(w, g)}<span class="val">${g ? wrCell(w, g) : "–"}</span></div>`;
    }).join("");

    $("#cbody").innerHTML = `
      <div data-panel="build" class="buildtab">${builds(r) ?? `<div class="card"><h2>Builds</h2><p class="empty">No runes recorded yet.</p>${pickRows(byGames(r.ks).slice(0, 6), sumGames(r.ks) || 1, "Keystone", (k) => `${runeImg(k)}<span class="n">${esc(dd.runes[k]?.name || k)}</span>`)}</div>
        <div class="card"><h2>Skill order</h2>${skillGrid(r)}</div>`}</div>

      <div data-panel="matchups">
        <div class="grid-vs">
          <div class="card"><div class="cardhead"><h2>Lane matchups <span class="muted">${num(vs.length)} opponents</span></h2><div class="vstools"><input id="vsfind" type="search" placeholder="Search opponents" aria-label="Search opponents" autocomplete="off" spellcheck="false" value="${esc(vsFind)}"><div class="tabs" id="vssort" aria-label="Sort matchups">${vsTabs()}</div></div></div><div id="vs">${matchups()}</div></div>
          <div class="stack"><div class="card"><h2>Win rate by game length <span class="muted">minutes</span></h2>${lengthChart(r.len)}</div>
            <div class="card"><h2>Win rate by side</h2><div class="hlist">${sides}</div></div></div>
        </div>
        <p class="muted note">Dimmed matchups have under ${minVs} games, too few to trust their win rate. ± is the 95% margin of error.</p>
      </div>

      ${role === "JUNGLE" ? `<div data-panel="jungle">
        ${legend()}
        <div class="grid2"><div class="stack"><div class="card" id="clearvid" hidden></div><div class="card">${pathCard(r)}</div></div>
        <div class="card"><h2>First clear times</h2>${clearAll.n ? `<div>${clearChart(r.clr, clearAll)}<div class="scroll"><table>
          <thead><tr><th class="l">Start</th><th>Fastest</th><th>Average</th><th>Clears</th><th>Win rate</th></tr></thead>
          <tbody>${clears.map(([label, x]) => `<tr class="${x.n < 30 ? "low" : ""}"><td class="l">${label}</td><td>${clock(x.fastest)}</td><td>${clock(x.avg)}</td><td class="muted">${num(x.n)}</td><td>${x.n ? wrFull(x.w, x.n) : "–"}</td></tr>`).join("")}</tbody></table></div></div>`
          : `<p class="empty">No clears measured yet.</p>`}
        <p class="muted note">A clear is the moment of reaching level 4 by 4:00, with 24+ jungle CS and no lane CS at the next minute mark, and no kill, assist or death before it. Start is where the jungler stood at 1:00. Dimmed rows have under 30 clears.</p></div></div>
        <div class="stats">
          ${rankTile("Jungle CS by 10 min", fix(d.jg10), "jg10", Number.isFinite(d.jg10) ? `≈${fix(d.jg10 / 4)} camps` : "")}
          ${rankTile("Own jungle CS", fix(d.ownJg), "ownJg", "per minute")}
          ${rankTile("Enemy jungle CS", fix(d.enemyJg), "enemyJg", "per game")}
          ${rankTile("Scuttles", fix(d.scuttles), "scuttles", "per game")}
        </div>
      </div>` : ""}

      <div data-panel="combos">
        <div class="grid2"><div class="card" id="combovid" hidden></div><div class="card" id="abilityclips" hidden></div></div>
      </div>

      <div data-panel="stats">
        <div class="card gap"><h2>Over the game <span class="muted">what ${esc(c.name)} gains each minute, in 3-minute steps</span></h2>
          <div class="rategrid">${Object.keys(RATE_KINDS).map((k) => `<div class="ratecell">${rateChart(rateWindows({ rt: r.rt, cc: r.m.cc, secs: r.m.secs }, k), k, RATE_KINDS[k][0], true)}</div>`).join("")}</div>
          <p class="muted note">Minutes on the axis. From ${num(rateWindows(r, "g")[0].n)} games with timelines; faded bars have under ${RATE_MIN_GAMES}. Late bars count only the games still going.</p></div>
        <div class="grid3">
          ${metrics("Fighting", [
            metric("KDA", fix(d.kda, 2), "kda", `${fix(d.k)} / ${fix(d.d)} / ${fix(d.a)}`, { fmt: (x) => fix(x, 2) }),
            metric("Kill participation", perc(d.kp), "kp", "", { diff: "pts", fmt: perc }),
            metric("First blood", perc(d.fb), "fb", "kill or assist", { diff: "pts", fmt: perc }),
            metric("Damage taken per minute", int(d.tpm), "tpm", "", { fmt: int }),
            metric("Mitigated per minute", int(d.mpm), "mpm", "", { fmt: int }),
            metric("Crowd control per minute", `${fix(d.ccm)}s`, "ccm", "", { fmt: (x) => `${fix(x)}s` }),
            metric("Ally heal + shield per minute", int(d.hpm), "hpm", "", { fmt: int }),
          ])}
          ${metrics("Economy and vision", [
            metric("Gold per minute", int(d.gpm), "gpm", "", { fmt: int }),
            metric("Gold vs lane opponent", plainSigned(d.gd), "gd", "end of game", { diff: "abs", fmt: int }),
            metric("CS per minute", fix(d.csm), "csm", "", { fmt: fix }),
            metric("CS at 10 min", fix(d.cs10), "cs10", `${plainSigned(d.diff10, 1)} vs opponent`, { fmt: fix }),
            metric("Vision per minute", fix(d.vpm, 2), "vpm", "", { fmt: (x) => fix(x, 2) }),
            metric("Average game", mmss(d.len), "len", "", { diff: "abs", fmt: mmss }),
          ])}
          ${metrics("Damage", [
            metric("Damage per minute", int(d.dpm), "dpm", `${perc(d.share)} of team`, { fmt: int }),
            metric("Damage per game", int(d.dpgame), "dpgame", "", { fmt: int }),
            metric("Damage per gold", fix(d.dpg, 2), "dpg", "", { fmt: (x) => fix(x, 2) }),
            metric("Damage per death", int(d.dpd), "dpd", "", { fmt: int }),
            metric("Objective damage per minute", int(d.opm), "opm", `${int(d.bpm)} to buildings`, { fmt: int }),
            `<div class="dtype"><span class="k">Damage type</span>${damageBar(d)}</div>`,
          ])}
        </div>
        ${self ? `<p class="muted note">Each number is compared with the ${roleName.toLowerCase()} average, weighted by games: the difference first, then where ${esc(c.name)} stands among ${roleName.toLowerCase()} picks. The bar runs from the lowest to the highest, the tick is the average. Higher isn't always better.${["all", "g10"].includes(state.players) ? "" : " Mitigation, healing, crowd control, CS at 10, objectives and jungle numbers are only compared for any or 10+ games, without a win rate filter."}${freshness()}</p>` : ""}
      </div>`;
    const clear = $("#clearvid"), guide = $("#combovid"), steps = $("#abilityclips");
    clips = [clear, guide, steps].filter(Boolean);
    // The videos load apart; without them their cards stay hidden.
    import("/clips.js").then(async (m) => {
      if (clear) m.showClears(clear, c.id, esc(c.name), usualStart(r));
      m.showComboVideo(guide, c.id, esc(c.name));
      await m.showAbilityClips(steps, c.id, esc(c.name), dd.v);
      steps.hidden = false;
    }).catch(() => {});
    drawVs = () => {
      $("#vs").innerHTML = matchups();
      $("#vssort").innerHTML = vsTabs();
    };
    showTab();
  };

  redrawBuilds = () => {
    const r = data?.roles?.find((x) => x.role === role);
    if (r && $(".bcard")) $(".buildtab").innerHTML = builds(r);
  };
  $("#cbody").addEventListener("input", (e) => {
    if (e.target.id !== "vsfind") return;
    vsFind = e.target.value;
    drawVs(); // the list and sort buttons only, so the search box keeps focus
  });
  $("#cbody").addEventListener("click", (e) => {
    const sort = e.target.closest("button[data-vs]");
    if (sort) {
      vsSort = sort.dataset.vs;
      drawVs();
      $(`button[data-vs="${vsSort}"]`)?.focus();
      return;
    }
    const b = e.target.closest("button[data-combo]") || e.target.closest("button[data-more]") || e.target.closest("button[data-orders]") || e.target.closest("button[data-follow]") || e.target.closest("button[data-variants]");
    const r = b && data.roles.find((x) => x.role === role);
    if (!r) return;
    const { combo, more, follow, variants } = b.dataset;
    if (combo) { pick.combo = combo; pick.path = ""; } else if (follow !== undefined) pick.path = follow; else if (variants !== undefined) pick.variants = !!variants; else if (more) pick.all = more === "1"; else pick.open = !pick.open;
    $(".buildtab").innerHTML = builds(r);
    $(combo ? `button[data-combo="${combo}"]` : more ? "button[data-more]" : variants !== undefined ? "button[data-variants]" : follow ? `.ibuilds button[data-follow="${follow}"]` : "button[data-orders]")?.focus(); // the clicked button was drawn again
  });
  $("#sections").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tab]");
    if (!b) return;
    tab = b.dataset.tab;
    remember();
    showTab();
  });
  $("#croles").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-r]");
    if (!b) return;
    role = b.dataset.r;
    draw();
    remember();
  });
  bindControls(load);
  await load();
}

// ---------- player page ----------

async function viewPlayer(platform, name, tag) {
  document.title = `${name}#${tag} · Rift Stats`;
  view.innerHTML = `<div class="splash"><div class="in"><h1>${esc(name)}<span class="muted">#${esc(tag)}</span></h1><div class="sub">${esc(status.platforms[platform] || platform)}</div></div></div><p class="empty">Loading…</p>`;
  let p;
  try {
    p = await api(`/api/player?platform=${encodeURIComponent(platform)}&name=${encodeURIComponent(name)}&tag=${encodeURIComponent(tag)}`);
  } catch (e) {
    view.querySelector(".empty").innerHTML = `<span class="error">${esc(e.message)}</span>`;
    return;
  }

  const me = (m) => m.parts.find((x) => x.puuid === p.account.puuid) || m.parts[0];
  const solo = p.ranks.find((r) => r.queue === "RANKED_SOLO_5x5");
  const games = p.matches.map((m) => ({ m, me: me(m) }));
  const w = games.filter((g) => g.me.win).length;
  // Remakes have almost no stats and would drag the averages down.
  const real = games.filter((g) => g.m.duration >= 300);
  const s = playerTotals(real);
  const pool = new Map();
  for (const g of real) pool.set(g.me.champ, [...(pool.get(g.me.champ) || []), g]);
  const champRows = [...pool].map(([id, gs]) => ({ id, n: gs.length, w: gs.filter((g) => g.me.win).length, s: playerTotals(gs) }))
    .sort((a, b) => b.n - a.n || b.w - a.w);
  const roles = [...real.reduce((m, g) => (g.me.role ? m.set(g.me.role, (m.get(g.me.role) || 0) + 1) : m), new Map())].sort((a, b) => b[1] - a[1]);
  let streak = 0;
  while (streak < real.length && real[streak].me.win === real[0].me.win) streak++;

  const rankCard = (r, label) => r
    ? statTile(label, `${esc(r.tier[0] + r.tier.slice(1).toLowerCase())} ${["MASTER", "GRANDMASTER", "CHALLENGER"].includes(r.tier) ? "" : esc(r.rank)}`,
        `${num(r.lp)} LP · ${r.wins}W ${r.losses}L · ${pct(r.wins / (r.wins + r.losses), 0)}`, `<div class="pos">${wrBar(r.wins, r.wins + r.losses)}</div>`)
    : statTile(label, `<span class="muted">Unranked</span>`);
  const maxPlayed = Math.max(1, ...champRows.map((x) => x.n));

  view.innerHTML = `
    <div class="splash">${champRows.length ? splash(champRows[0].id) : ""}<div class="in">
      <h1>${esc(p.account.name)}<span class="muted">#${esc(p.account.tag)}</span></h1>
      <div class="sub">${esc(status.platforms[platform] || platform)}${solo ? ` · ${esc(solo.tier[0] + solo.tier.slice(1).toLowerCase())} ${num(solo.lp)} LP` : ""}${p.sample ? " · sample data" : ""}</div>
      ${games.length ? `<div class="headline"><div class="h"><b>${w}W ${games.length - w}L</b><span>Last ${games.length} games${streak > 1 ? `, ${streak}-game ${real[0].me.win ? "win" : "loss"} streak` : ""}</span>
        <div class="form" role="img" aria-label="Newest first: ${games.map((g) => (g.me.win ? "win" : "loss")).join(", ")}">${games.map((g) => `<i class="${g.me.win ? "w" : "l"}" data-tip="${esc(champ(g.me.champ).name)}\n${g.me.k}/${g.me.d}/${g.me.a} · ${ago(g.m.start)}">${g.me.win ? "W" : "L"}</i>`).join("")}</div></div></div>` : ""}
    </div></div>
    <h2 class="sec">Overview</h2>
    <div class="stats">
      ${rankCard(solo, "Ranked Solo")}
      ${rankCard(p.ranks.find((r) => r.queue === "RANKED_FLEX_SR"), "Ranked Flex")}
      ${real.length ? `
      ${statTile("KDA", fix(s.kda, 2), `${fix(s.k)} / ${fix(s.d)} / ${fix(s.a)}`)}
      ${statTile("Kill participation", perc(s.kp, 0))}
      ${statTile("CS per minute", fix(s.csm))}
      ${statTile("Gold per minute", int(s.gpm))}
      ${statTile("Damage per minute", int(s.dpm), `${perc(s.share, 0)} of team`)}
      ${statTile("Vision per minute", fix(s.vpm, 2))}
      ${statTile("Gold vs lane opponent", signed(s.gd), "end of game")}
      ${roles.length ? statTile("Main role", esc(ROLE_NAME[roles[0][0]] || roles[0][0]), `${roles[0][1]} of ${real.length} games`) : ""}` : ""}
    </div>
    ${champRows.length ? `<h2 class="sec">Champions</h2><div class="card gap"><div class="scroll"><table>
      <thead><tr><th class="l">Champion</th><th>Games</th><th>Record</th><th>KDA</th><th>KP</th><th>CS/m</th><th>Dmg/m</th><th>Gold diff</th></tr></thead>
      <tbody>${champRows.map((x) => `<tr><td class="l"><a class="who" href="${champLink(x.id)}">${champImg(x.id)}<b>${esc(champ(x.id).name)}</b></a></td>
        <td>${shareBar(x.n, maxPlayed, x.n)}</td><td>${x.w}W ${x.n - x.w}L</td><td>${fix(x.s.kda, 2)}</td><td>${perc(x.s.kp, 0)}</td>
        <td>${fix(x.s.csm)}</td><td>${int(x.s.dpm)}</td><td>${signed(x.s.gd)}</td></tr>`).join("")}</tbody></table></div></div>` : ""}
    <h2 class="sec">Matches</h2>
    <div class="card" id="matches">${games.length ? games.map(({ m, me }, i) => matchRow(m, me, i)).join("") : `<p class="empty">No recent matches.</p>`}</div>`;

  $("#matches").addEventListener("click", (e) => {
    const row = e.target.closest(".match");
    if (!row || e.target.closest("a")) return;
    const next = row.nextElementSibling;
    if (next?.classList.contains("details")) return next.remove();
    const m = p.matches[Number(row.dataset.i)];
    row.insertAdjacentHTML("afterend", matchDetails(m, p.account.puuid));
  });
}

/** Same averages as the champion pages, from compact matches. */
function playerTotals(games) {
  const m = {
    m_games: games.length, secs: 0, kills: 0, deaths: 0, assists: 0, cs: 0, gold: 0, dmg: 0, taken: 0, vision: 0,
    team_kills: 0, team_dmg: 0, first_blood: 0, opp_games: 0, gold_diff: 0,
  };
  for (const { m: match, me } of games) {
    const team = match.parts.filter((x) => x.team === me.team);
    const opp = me.role && match.parts.find((x) => x.team !== me.team && x.role === me.role);
    m.secs += match.duration;
    m.kills += me.k; m.deaths += me.d; m.assists += me.a;
    m.cs += me.cs; m.gold += me.gold; m.dmg += me.dmg; m.vision += me.vision;
    m.team_kills += team.reduce((n, x) => n + x.k, 0);
    m.team_dmg += team.reduce((n, x) => n + x.dmg, 0);
    if (opp) { m.opp_games++; m.gold_diff += me.gold - opp.gold; }
  }
  return derive(m);
}

function matchRow(m, me, i) {
  const mins = m.duration / 60;
  const one = playerTotals([{ m, me }]);
  return `
    <div class="match ${me.win ? "w" : "l"}" data-i="${i}">
      ${splash(me.champ, "ghost")}
      <div class="meta"><b class="${me.win ? "win" : "loss"}">${me.win ? "Victory" : "Defeat"}</b>${esc(QUEUES[m.queue] || "Other")}<br> ${Math.floor(mins)}m ${Math.round(m.duration % 60)}s · ${ago(m.start)}</div>
      <a href="${champLink(me.champ, me.role)}">${champImg(me.champ, "champ")}</a>
      <div class="line">
        <span><span class="kda">${me.k} / ${me.d} / ${me.a}</span>
          <span class="muted">${((me.k + me.a) / Math.max(1, me.d)).toFixed(2)} KDA</span></span>
        <span class="muted">${me.cs} CS (${(me.cs / Math.max(1, mins)).toFixed(1)}/m) · ${num(me.dmg)} dmg (${int(one.dpm)}/m, ${perc(one.share, 0)}) · ${perc(one.kp, 0)} KP · ${me.vision} vision</span>
        <span class="items">${me.items.map((x) => itemImg(x)).join("")}</span>
      </div>
      <div class="right">${runeImg(me.keystone)}${spellImg(me.spells[0])}${spellImg(me.spells[1])}</div>
    </div>`;
}

function matchDetails(m, puuid) {
  const top = Math.max(...m.parts.map((x) => x.dmg));
  const team = (id) => {
    const ps = m.parts.filter((x) => x.team === id);
    const won = ps[0]?.win;
    return `<div class="team"><h3 class="${won ? "win" : "loss"}">${id === 100 ? "Blue" : "Red"} side, ${won ? "victory" : "defeat"}</h3><table><tbody>${ps.map((x) => `
      <tr class="${x.puuid === puuid ? "me" : ""}">
        <td class="l"><span class="who">${champImg(x.champ, "icon sm")}
          ${x.name ? `<a href="#/player/${encodeURIComponent(currentPlatform())}/${encodeURIComponent(x.name)}/${encodeURIComponent(x.tag)}">${esc(x.name)}</a>` : esc(champ(x.champ).name)}</span></td>
        <td>${x.k}/${x.d}/${x.a}</td><td title="Damage to champions, ${int(ratio(x.dmg, m.duration / 60))} per minute">${shareBar(x.dmg, top, num(x.dmg))}</td><td class="muted">${x.cs} cs</td><td class="muted">${num(x.gold)} g</td><td class="muted">${x.vision} vis</td>
      </tr>`).join("")}</tbody></table></div>`;
  };
  return `<div class="details">${team(100)}${team(200)}</div>`;
}

function notFound(msg = "Page not found.") {
  view.innerHTML = `<p class="empty">${msg} <a href="#/" style="color:var(--accent)">Back to champions</a></p>`;
}

// ---------- search ----------

const q = $("#q");
const sug = $("#suggest");
let sel = 0;
let items = [];

function currentPlatform() { return state.platform || status.platform || "na1"; }

function updateSuggest() {
  const text = q.value.trim();
  items = [];
  if (text.includes("#")) {
    const [name, tag] = text.split("#");
    if (name && tag) items.push({ type: "player", name: name.trim(), tag: tag.trim() });
  }
  const n = norm(text);
  if (n) {
    const champs = Object.entries(dd.champs)
      .map(([id, c]) => ({ id, c, i: norm(c.name).indexOf(n) }))
      .filter((x) => x.i >= 0)
      .sort((a, b) => a.i - b.i || a.c.name.localeCompare(b.c.name))
      .slice(0, 7);
    items.push(...champs.map((x) => ({ type: "champ", id: x.id })));
  }
  sel = 0;
  if (!items.length) { sug.hidden = true; return; }
  sug.innerHTML = items.map((it, i) => it.type === "player"
    ? `<li role="option" data-i="${i}" aria-selected="${i === sel}">👤 Look up <b>${esc(it.name)}#${esc(it.tag)}</b> <span class="muted">${esc(status.platforms[currentPlatform()] || "")}</span></li>`
    : `<li role="option" data-i="${i}" aria-selected="${i === sel}">${champImg(it.id)}${esc(champ(it.id).name)}</li>`).join("");
  sug.hidden = false;
}

function choose(i) {
  const it = items[i];
  if (!it) return;
  location.hash = it.type === "player"
    ? `#/player/${encodeURIComponent(currentPlatform())}/${encodeURIComponent(it.name)}/${encodeURIComponent(it.tag)}`
    : `#/champion/${champ(it.id).id}`;
  q.value = "";
  sug.hidden = true;
  q.blur();
}

q.addEventListener("input", updateSuggest);
q.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    if (!items.length) return;
    sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    [...sug.children].forEach((li, i) => li.setAttribute("aria-selected", i === sel));
  } else if (e.key === "Enter") {
    e.preventDefault();
    choose(sel);
  } else if (e.key === "Escape") {
    q.value = ""; sug.hidden = true; q.blur();
  }
});
q.addEventListener("blur", () => setTimeout(() => (sug.hidden = true), 150));
sug.addEventListener("mousedown", (e) => {
  const li = e.target.closest("li[data-i]");
  if (li) { e.preventDefault(); choose(Number(li.dataset.i)); }
});
document.addEventListener("click", (e) => {
  const open = $("details.multi[open]");
  if (open && !open.contains(e.target)) open.open = false;
});
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || "")) {
    e.preventDefault();
    q.focus();
  }
});

// ---------- tooltip ----------

const tip = document.createElement("div");
tip.id = "tip";
tip.hidden = true;
document.body.append(tip);
// ---------- 3-minute charts for per-minute numbers ----------

/** What each data-rate key charts: name, unit, how to show a value, and the list row's whole-game number. */
const RATE_KINDS = {
  g: ["Gold", "per minute", (v) => int(v)],
  c: ["CS", "per minute", (v) => fix(v)],
  d: ["Damage to champions", "per minute", (v) => int(v)],
  t: ["Damage taken", "per minute", (v) => int(v)],
  x: ["Crowd control", "seconds per minute", (v) => fix(v, 2)],
};
const RATE_STEP = 3, RATE_WINDOWS = 12, RATE_MIN_GAMES = 10;
const rateData = new Map(); // champion list scope + champion -> promise of /api/champion?rates=1

function ratesFor(champ) {
  const q = `tier=${state.tier}&patch=${patchParam()}&server=${state.server}&players=${state.players}`;
  const key = `${q}|${champ}`;
  if (!rateData.has(key)) rateData.set(key, api(`/api/champion?id=${champ}&rates=1&${q}`).catch(() => null));
  return rateData.get(key);
}

/**
 * Per-minute rate in each 3-minute window from a role's rt ("key|start": [sum gained, games]). Crowd control comes from
 * timelines in another unit and measure, so its windows are scaled to match the whole-game number the table shows.
 */
function rateWindows(role, key) {
  const rt = role?.rt ?? {};
  const win = Array.from({ length: RATE_WINDOWS }, (_, i) => {
    const [sum, n] = rt[`${key}|${i * RATE_STEP}`] ?? [0, 0];
    return { from: i * RATE_STEP, n, v: n ? sum / n / RATE_STEP : null };
  });
  if (key === "x") {
    const raw = win.reduce((a, w) => a + (w.v ?? 0) * w.n, 0) / Math.max(1, win.reduce((a, w) => a + (w.v === null ? 0 : w.n), 0));
    const whole = role?.secs ? role.cc / (role.secs / 60) : null;
    const k = raw > 0 && whole ? whole / raw : null;
    for (const w of win) w.v = w.v === null || k === null ? null : w.v * k;
  }
  return win;
}

/** A small bar chart of the windows: one bar per 3 minutes, faded under RATE_MIN_GAMES games. plain leaves out the lines that say what it shows, for a card that says it once. */
function rateChart(win, key, title, plain = false) {
  const [name, unit, show] = RATE_KINDS[key];
  const shown = win.filter((w) => w.v !== null && w.n > 0);
  if (!shown.length) return `<b>${esc(title)}</b><br><span class="muted">No timelines recorded for this yet.</span>`;
  const W = 252, H = 96, left = 6, base = H - 16, bw = (W - left * 2) / RATE_WINDOWS;
  const max = Math.max(...shown.map((w) => w.v)) || 1;
  const bars = win.map((w, i) => {
    if (w.v === null || !w.n) return "";
    const h = Math.max(2, (w.v / max) * (base - 14)), x = left + i * bw + 2;
    return `<rect class="${w.n < RATE_MIN_GAMES ? "few" : ""}" x="${x.toFixed(1)}" y="${(base - h).toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${h.toFixed(1)}" rx="3"/>`;
  }).join("");
  const ticks = [0, 4, 8, 12].map((i) => `<text x="${(left + i * bw).toFixed(1)}" y="${H - 3}" text-anchor="${i === 0 ? "start" : i === 12 ? "end" : "middle"}">${i * RATE_STEP}</text>`).join("");
  const peak = shown.reduce((a, b) => (b.v > a.v ? b : a));
  const first = shown[0], last = shown.at(-1);
  return `<b>${esc(title)}</b>${plain ? ` <span class="muted">${unit}</span>` : `<div class="muted">${name}, ${unit}, every 3 minutes</div>`}
    <svg class="ratechart" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${name} ${unit} by 3-minute window">
      <line x1="${left}" x2="${W - left}" y1="${base}" y2="${base}"/>${bars}
      <text x="${W - left}" y="10" text-anchor="end">${show(max)}</text>${ticks}</svg>
    <div class="ratenums"><span>${first.from}–${first.from + RATE_STEP} min <b>${show(first.v)}</b></span>${peak !== first && peak !== last ? `<span>peak ${peak.from}–${peak.from + RATE_STEP} <b>${show(peak.v)}</b></span>` : ""}${last !== first ? `<span>${last.from}–${last.from + RATE_STEP} min <b>${show(last.v)}</b></span>` : ""}</div>
    ${plain ? "" : `<div class="muted small">${num(first.n)} games with timelines${shown.some((w) => w.n < RATE_MIN_GAMES) ? "; faded: under 10" : ""}. Minutes on the axis.</div>`}`;
}

let tipFor = null; // the element the tip shows, so a late answer doesn't land on another one
function showTip(el, x, y) {
  if (el === tipFor && el.dataset.rate && !tip.hidden) return place(x, y); // already drawn or loading: just follow
  tipFor = el;
  tip.className = el.dataset.rate ? "chart" : "";
  if (el.dataset.rate) {
    const [champId, role, key] = el.dataset.rate.split("|");
    const title = `${champ(champId).name}, ${ROLE_NAME[role] || role}`;
    tip.innerHTML = `<b>${esc(title)}</b><br><span class="muted">Loading…</span>`;
    ratesFor(champId).then((d) => {
      if (tipFor !== el || tip.hidden) return;
      tip.innerHTML = rateChart(rateWindows(d?.roles?.find((r) => r.role === role), key), key, title);
      place(x, y);
    });
  } else tip.textContent = el.dataset.tip;
  tip.hidden = false;
  place(x, y);
}
function place(x, y) {
  // The tip is fixed inside the zoomed page, so its left and top are in zoomed pixels; the pointer and boxes aren't.
  const r = tip.getBoundingClientRect(), width = r.width / zoom, height = r.height / zoom;
  x /= zoom; y /= zoom;
  tip.style.left = `${Math.max(8, Math.min(innerWidth / zoom - width - 8, x - width / 2))}px`;
  tip.style.top = `${y - height - 14 < 8 ? y + 20 : y - height - 14}px`;
}
document.addEventListener("pointermove", (e) => {
  const el = e.target.closest?.("[data-tip]") ?? e.target.closest?.("[data-rate]");
  if (el) showTip(el, e.clientX, e.clientY); else tip.hidden = true;
});
document.addEventListener("focusin", (e) => {
  const el = e.target.closest?.("[data-tip]") ?? e.target.closest?.("[data-rate]");
  // Charts also open on a tap, which focuses the cell without :focus-visible.
  if (!el || (!el.matches(":focus-visible") && !el.dataset.rate)) { tip.hidden = true; return; }
  const b = el.getBoundingClientRect();
  showTip(el, b.left + b.width / 2, b.top);
});
document.addEventListener("scroll", () => { tip.hidden = true; }, true);

// ---------- routing ----------

let leave = null; // what the page before this one needs undone

async function route() {
  leave?.();
  leave = null;
  const [path, query = ""] = location.hash.replace(/^#\/?/, "").split("?");
  const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
  document.title = "Rift Stats";
  window.scrollTo(0, 0);
  view.scrollTop = 0; // on wide screens the page area scrolls, not the window
  tip.hidden = true;
  try {
    if (!parts.length) return await viewTierList();
    if (parts[0] === "champion" && parts[1]) return await viewChampion(parts[1], new URLSearchParams(query));
    if (parts[0] === "calculator") {
      const m = await import("/calculator.js");
      leave = await m.viewCalculator({ view, params: new URLSearchParams(query), dd, esc, version: dd.v });
      return;
    }
    if (parts[0] === "invade") {
      const m = await import("/invade.js");
      await m.viewInvade({ view, params: new URLSearchParams(query), dd, esc, api, query: `tier=${state.tier}&patch=${patchParam()}&server=${state.server}&players=${state.players}` });
      return;
    }
    if (parts[0] === "crawler") {
      const m = await import("/crawler.js");
      leave = await m.viewCrawler({ view, esc, api, champImg, champName: (id) => champ(id).name, platforms: status.platforms || {} });
      return;
    }
    if (parts[0] === "player" && parts.length >= 4) return await viewPlayer(parts[1], parts[2], parts[3]);
    notFound();
  } catch (e) {
    view.innerHTML = `<p class="empty error">${esc(e.message || e)}</p>`;
  }
}

async function start() {
  const [d, s] = await Promise.all([loadDD(), api("/api/status").catch(() => status)]);
  dd = d;
  status = { ...status, ...s };
  state.patches = (store.get("patches") || "").split(",").filter((p) => status.patches.includes(p));
  if (!status.servers.includes(state.server)) state.server = "all";

  const plat = $("#platform");
  plat.innerHTML = Object.entries(status.platforms || {})
    .map(([k, l]) => `<option value="${k}" ${k === currentPlatform() ? "selected" : ""}>${l}</option>`).join("");
  plat.addEventListener("change", () => { state.platform = plat.value; store.set("platform", plat.value); });

  const banner = $("#banner");
  if (status.sampleMode) {
    banner.textContent = `Sample mode: no Riot API key is set, so player lookups show made-up data and the crawler is off.${status.liveData ? ` Champion stats are copied from ${status.liveData}.` : ""}`;
    banner.hidden = false;
  } else if (status.crawler?.state === "key_rejected") {
    const last = status.crawler.lastMatchAt;
    banner.textContent = `New games aren't being collected right now: Riot rejected the API key.${last ? ` Last match collected ${ago(last)}.` : ""}`;
    banner.hidden = false;
  } else if (status.crawler?.state === "stalled") {
    banner.textContent = `No new games have been collected for a while. Last match collected ${ago(status.crawler.lastMatchAt)}. The numbers below may be out of date.`;
    banner.hidden = false;
  } else if (!status.matches) {
    banner.textContent = "The crawler is warming up. Champion stats appear as matches come in.";
    banner.hidden = false;
  }

  window.addEventListener("hashchange", route);
  await route();
}

start().catch((e) => { view.innerHTML = `<p class="empty error">Couldn't start: ${esc(e.message || e)}</p>`; });
