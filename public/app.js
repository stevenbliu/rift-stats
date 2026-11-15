// Rift Stats frontend. No framework, no build step: one module, hash routing, Data Dragon for names/icons.

const DD = "https://ddragon.leagueoflegends.com";
const ROLES = [
  ["ALL", "All"], ["TOP", "Top"], ["JUNGLE", "Jungle"], ["MIDDLE", "Mid"], ["BOTTOM", "Bot"], ["UTILITY", "Support"],
];
const ROLE_NAME = Object.fromEntries(ROLES);
const TIER_GROUPS = [
  ["all", "All ranks"], ["iron", "Iron"], ["bronze", "Bronze"], ["silver", "Silver"], ["gold", "Gold"],
  ["gold_plus", "Gold+"], ["platinum", "Platinum"], ["platinum_plus", "Platinum+"], ["emerald", "Emerald"],
  ["emerald_plus", "Emerald+"], ["diamond", "Diamond"], ["diamond_plus", "Diamond+"], ["master_plus", "Master+"],
];
const QUEUES = { 420: "Ranked Solo", 440: "Ranked Flex", 400: "Normal Draft", 430: "Normal Blind", 490: "Quickplay", 450: "ARAM", 1700: "Arena", 1900: "URF" };

const $ = (sel, el = document) => el.querySelector(sel);
const view = $("#view");

// localStorage is a convenience only; every access may throw (private mode, blocked storage).
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};

const state = {
  tier: store.get("tier") || "emerald_plus",
  patch: "",
  platform: store.get("platform") || "",
  role: "ALL",
  sort: { key: "wr", dir: -1 },
  showRare: false,
};

let dd; // Data Dragon lookups
let status = { patches: [], platforms: {} };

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
    if (c && (c.v === v || !v)) return c;
  } catch {}
  const base = `${DD}/cdn/${v}/data/en_US`;
  const [c, i, r, s] = await Promise.all(
    ["champion", "item", "runesReforged", "summoner"].map((f) => fetch(`${base}/${f}.json`).then((x) => x.json())),
  );
  const out = { v, champs: {}, items: {}, runes: {}, spells: {} };
  for (const ch of Object.values(c.data)) out.champs[ch.key] = { id: ch.id, name: ch.name, tags: ch.tags };
  for (const [id, it] of Object.entries(i.data)) {
    const done = !it.into?.length && it.gold?.purchasable && it.maps?.["11"] !== false &&
      (it.gold.total >= 2000 || (it.tags?.includes("Boots") && it.gold.total >= 900));
    out.items[id] = { name: it.name, done: !!done };
  }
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
  const patches = status.patches.length ? status.patches : [];
  return `
    ${roles ? `<div class="tabs" id="roles">${ROLES.map(([k, l]) => `<button data-role="${k}" aria-pressed="${state.role === k}">${l}</button>`).join("")}</div>` : ""}
    <select id="tier" aria-label="Rank">${TIER_GROUPS.map(([k, l]) => `<option value="${k}" ${k === state.tier ? "selected" : ""}>${l}</option>`).join("")}</select>
    <select id="patch" aria-label="Patch">${
      patches.length
        ? patches.map((p, i) => `<option value="${p}" ${(state.patch || patches[0]) === p ? "selected" : ""}>Patch ${p}${i === 0 ? " (latest)" : ""}</option>`).join("")
        : `<option value="">No data yet</option>`
    }</select>`;
}

function bindControls(onChange) {
  $("#tier")?.addEventListener("change", (e) => { state.tier = e.target.value; store.set("tier", state.tier); onChange("tier"); });
  $("#patch")?.addEventListener("change", (e) => { state.patch = e.target.value; onChange("patch"); });
  $("#roles")?.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-role]");
    if (!b) return;
    state.role = b.dataset.role;
    for (const x of $("#roles").children) x.setAttribute("aria-pressed", x === b);
    onChange("role");
  });
}

// ---------- tier list ----------

async function viewTierList() {
  view.innerHTML = `<div class="bar"><h1>Champions</h1>${controls()}</div><div class="card" id="tl"><p class="empty">Loading…</p></div>`;
  let data;
  const load = async () => {
    $("#tl").innerHTML = `<p class="empty">Loading…</p>`;
    data = await api(`/api/champions?tier=${state.tier}&patch=${state.patch}`);
    draw();
  };
  const draw = () => {
    const el = $("#tl");
    if (!data.champions.length) {
      el.innerHTML = `<p class="empty">No games collected for this patch and rank yet.</p>`;
      return;
    }
    const total = data.totalMatches || 1;
    let rows = data.champions.map((c) => ({ ...c, wr: c.wins / c.games, pr: c.games / total, name: champ(c.champ).name }));
    if (state.role !== "ALL") rows = rows.filter((r) => r.role === state.role);
    const hidden = state.showRare ? 0 : rows.filter((r) => r.pr < 0.005).length;
    if (!state.showRare) rows = rows.filter((r) => r.pr >= 0.005);
    const { key, dir } = state.sort;
    rows.sort((a, b) => (typeof a[key] === "string" ? a[key].localeCompare(b[key]) : a[key] - b[key]) * dir);

    const th = (k, label, cls = "") =>
      `<th data-sort="${k}" class="${cls} ${key === k ? "sorted" : ""}">${label}${key === k ? (dir < 0 ? " ↓" : " ↑") : ""}</th>`;
    el.innerHTML = `
      <div class="scroll"><table>
        <thead><tr><th class="rank">#</th>${th("name", "Champion", "l")}${th("role", "Role", "l")}${th("wr", "Win rate")}${th("pr", "Pick rate")}${th("games", "Games")}</tr></thead>
        <tbody>${rows.map((r, i) => `
          <tr class="${r.games < 200 ? "low" : ""}">
            <td class="rank">${i + 1}</td>
            <td class="l"><a class="who" href="${champLink(r.champ, r.role)}">${champImg(r.champ)}${esc(r.name)}</a></td>
            <td class="l muted">${ROLE_NAME[r.role] || r.role}</td>
            <td>${wrCell(r.wins, r.games)}</td>
            <td>${pct(r.pr)}</td>
            <td class="muted">${num(r.games)}</td>
          </tr>`).join("")}
        </tbody>
      </table></div>
      <p class="muted" style="padding:8px 12px;margin:0;font-size:12px">
        ${num(data.totalMatches)} matches · patch ${esc(data.patch)} · ± is the 95% margin of error.
        ${hidden ? `<a href="#" id="rare" style="color:var(--accent)">Show ${hidden} rare picks (under 0.5%)</a>` : state.showRare ? `<a href="#" id="rare" style="color:var(--accent)">Hide rare picks</a>` : ""}
      </p>`;
    el.querySelector("thead").addEventListener("click", (e) => {
      const k = e.target.closest("th[data-sort]")?.dataset.sort;
      if (!k) return;
      state.sort = { key: k, dir: state.sort.key === k ? -state.sort.dir : k === "name" || k === "role" ? 1 : -1 };
      draw();
    });
    $("#rare")?.addEventListener("click", (e) => { e.preventDefault(); state.showRare = !state.showRare; draw(); });
  };
  bindControls((what) => (what === "role" ? draw() : load()));
  await load();
}

// ---------- champion page ----------

async function viewChampion(slug, params) {
  const id = findChampBySlug(slug);
  if (!id) return notFound(`No champion called “${esc(slug)}”.`);
  const c = champ(id);
  document.title = `${c.name} · Rift Stats`;
  view.innerHTML = `
    <div class="hero">${champImg(id)}<div><h1>${esc(c.name)}</h1><div class="sub" id="sub">Loading…</div></div></div>
    <div class="bar"><div class="tabs" id="croles"></div>${controls({ roles: false })}</div>
    <div id="cbody"></div>`;

  let data;
  let role = params.get("role");
  const load = async () => {
    $("#cbody").innerHTML = `<p class="empty">Loading…</p>`;
    data = await api(`/api/champion?id=${id}&tier=${state.tier}&patch=${state.patch}`);
    draw();
  };
  const draw = () => {
    const roles = data.roles;
    if (!roles.length) {
      $("#sub").textContent = `Patch ${data.patch ?? "–"}`;
      $("#croles").innerHTML = "";
      $("#cbody").innerHTML = `<p class="empty">No games for ${esc(c.name)} at this rank and patch yet.</p>`;
      return;
    }
    if (!roles.some((r) => r.role === role)) role = roles[0].role;
    const r = roles.find((x) => x.role === role);
    const all = roles.reduce((n, x) => n + x.games, 0);
    $("#croles").innerHTML = roles
      .map((x) => `<button data-r="${x.role}" aria-pressed="${x.role === role}">${ROLE_NAME[x.role] || x.role} <span class="muted">${pct(x.games / all, 0)}</span></button>`)
      .join("");
    $("#sub").textContent = `${ROLE_NAME[role] || role} · Patch ${data.patch} · ${TIER_GROUPS.find(([k]) => k === state.tier)?.[1]}`;

    const total = data.totalMatches || 1;
    const minVs = Math.max(5, Math.round(r.games * 0.01));
    const vs = Object.entries(r.vs)
      .map(([cid, [g, w]]) => ({ cid, g, w, wr: w / g }))
      .filter((x) => x.g >= minVs);
    const best = [...vs].sort((a, b) => b.wr - a.wr).slice(0, 8);
    const worst = [...vs].sort((a, b) => a.wr - b.wr).slice(0, 8);
    const ks = Object.entries(r.ks).map(([k, [g, w]]) => ({ k, g, w })).sort((a, b) => b.g - a.g).slice(0, 6);
    const items = Object.entries(r.it)
      .filter(([iid]) => dd.items[iid]?.done)
      .map(([iid, [g, w]]) => ({ iid, g, w }))
      .sort((a, b) => b.g - a.g)
      .slice(0, 12);

    const matchupTable = (list) => list.length
      ? `<table><thead><tr><th class="l">Against</th><th>Win rate</th><th>Games</th></tr></thead><tbody>${list.map((x) => `
          <tr><td class="l"><a class="who" href="${champLink(x.cid, role)}">${champImg(x.cid)}${esc(champ(x.cid).name)}</a></td>
          <td>${wrCell(x.w, x.g)}</td><td class="muted">${num(x.g)}</td></tr>`).join("")}</tbody></table>`
      : `<p class="empty">Not enough games yet.</p>`;

    $("#cbody").innerHTML = `
      <div class="stats">
        <div class="stat"><div class="k">Win rate</div><div class="v">${wrCell(r.wins, r.games)}</div></div>
        <div class="stat"><div class="k">Pick rate</div><div class="v">${pct(r.games / total)}</div></div>
        <div class="stat"><div class="k">Games</div><div class="v">${num(r.games)}</div></div>
      </div>
      <div class="grid2">
        <div class="card"><h2>Keystones</h2><table><thead><tr><th class="l">Rune</th><th>Pick</th><th>Win rate</th></tr></thead><tbody>
          ${ks.map((x) => `<tr><td class="l"><span class="who">${runeImg(x.k)}${esc(dd.runes[x.k]?.name || x.k)}</span></td>
            <td>${pct(x.g / r.games)}</td><td>${wrCell(x.w, x.g)}</td></tr>`).join("")}
        </tbody></table></div>
        <div class="card"><h2>Items <span class="muted" style="font-weight:400">(in final build)</span></h2><table><thead><tr><th class="l">Item</th><th>Built in</th><th>Win rate</th></tr></thead><tbody>
          ${items.map((x) => `<tr><td class="l"><span class="who">${itemImg(x.iid)}${esc(dd.items[x.iid]?.name || x.iid)}</span></td>
            <td>${pct(x.g / r.games)}</td><td>${wrCell(x.w, x.g)}</td></tr>`).join("")}
        </tbody></table></div>
      </div>
      <div class="grid2">
        <div class="card"><h2>Best lane matchups</h2>${matchupTable(best)}</div>
        <div class="card"><h2>Worst lane matchups</h2>${matchupTable(worst)}</div>
      </div>
      <p class="muted" style="font-size:12px">Matchups need at least ${minVs} games. ± is the 95% margin of error.</p>`;
  };

  $("#croles").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-r]");
    if (!b) return;
    role = b.dataset.r;
    history.replaceState(null, "", `#/champion/${c.id}?role=${role}`);
    draw();
  });
  bindControls(load);
  await load();
}

// ---------- player page ----------

async function viewPlayer(platform, name, tag) {
  document.title = `${name}#${tag} · Rift Stats`;
  view.innerHTML = `<div class="hero"><div><h1>${esc(name)}<span class="muted">#${esc(tag)}</span></h1><div class="sub">${esc(status.platforms[platform] || platform)}</div></div></div><p class="empty">Loading…</p>`;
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
  const kda = games.reduce((a, g) => [a[0] + g.me.k, a[1] + g.me.d, a[2] + g.me.a], [0, 0, 0]);

  const rankCard = (r, label) => r
    ? `<div class="stat"><div class="k">${label}</div><div class="v">${esc(r.tier[0] + r.tier.slice(1).toLowerCase())} ${["MASTER", "GRANDMASTER", "CHALLENGER"].includes(r.tier) ? "" : esc(r.rank)} <span class="muted" style="font-size:14px">${r.lp} LP</span></div>
       <div class="muted">${r.wins}W ${r.losses}L · ${pct(r.wins / (r.wins + r.losses), 0)}</div></div>`
    : `<div class="stat"><div class="k">${label}</div><div class="v muted">Unranked</div></div>`;

  view.innerHTML = `
    <div class="hero"><div><h1>${esc(p.account.name)}<span class="muted">#${esc(p.account.tag)}</span></h1>
      <div class="sub">${esc(status.platforms[platform] || platform)}${p.sample ? " · sample data" : ""}</div></div></div>
    <div class="stats">
      ${rankCard(solo, "Ranked Solo")}
      ${rankCard(p.ranks.find((r) => r.queue === "RANKED_FLEX_SR"), "Ranked Flex")}
      <div class="stat"><div class="k">Last ${games.length} games</div><div class="v">${w}W ${games.length - w}L</div>
        <div class="muted">${games.length ? ((kda[0] + kda[2]) / Math.max(1, kda[1])).toFixed(2) : "–"} KDA</div></div>
    </div>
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

function matchRow(m, me, i) {
  const mins = m.duration / 60;
  return `
    <div class="match ${me.win ? "w" : "l"}" data-i="${i}">
      <div class="bar-c"></div>
      <div class="meta"><b class="${me.win ? "win" : "loss"}">${me.win ? "Victory" : "Defeat"}</b>${esc(QUEUES[m.queue] || "Other")}<br>${Math.floor(mins)}m ${Math.round(m.duration % 60)}s · ${ago(m.start)}</div>
      <a href="${champLink(me.champ, me.role)}">${champImg(me.champ, "champ")}</a>
      <div class="line">
        <span><span class="kda">${me.k} / <span class="loss">${me.d}</span> / ${me.a}</span>
          <span class="muted">· ${((me.k + me.a) / Math.max(1, me.d)).toFixed(2)} KDA</span></span>
        <span class="muted">${me.cs} CS (${(me.cs / Math.max(1, mins)).toFixed(1)}/m) · ${num(me.dmg)} dmg · ${me.vision} vision</span>
        <span class="items">${me.items.map((x) => itemImg(x)).join("")}</span>
      </div>
      <div class="right" style="display:flex;gap:4px">${runeImg(me.keystone)}${spellImg(me.spells[0])}${spellImg(me.spells[1])}</div>
    </div>`;
}

function matchDetails(m, puuid) {
  const team = (id) => {
    const ps = m.parts.filter((x) => x.team === id);
    const won = ps[0]?.win;
    return `<div class="team ${won ? "w" : "l"}"><table><tbody>${ps.map((x) => `
      <tr class="${x.puuid === puuid ? "me" : ""}">
        <td class="l"><span class="who">${champImg(x.champ, "icon sm")}
          ${x.name ? `<a href="#/player/${encodeURIComponent(currentPlatform())}/${encodeURIComponent(x.name)}/${encodeURIComponent(x.tag)}">${esc(x.name)}</a>` : esc(champ(x.champ).name)}</span></td>
        <td>${x.k}/${x.d}/${x.a}</td><td class="muted">${x.cs} cs</td><td class="muted">${num(x.dmg)}</td>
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
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || "")) {
    e.preventDefault();
    q.focus();
  }
});

// ---------- routing ----------

async function route() {
  const [path, query = ""] = location.hash.replace(/^#\/?/, "").split("?");
  const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
  document.title = "Rift Stats";
  window.scrollTo(0, 0);
  try {
    if (!parts.length) return await viewTierList();
    if (parts[0] === "champion" && parts[1]) return await viewChampion(parts[1], new URLSearchParams(query));
    if (parts[0] === "player" && parts.length >= 4) return await viewPlayer(parts[1], parts[2], parts[3]);
    notFound();
  } catch (e) {
    view.innerHTML = `<p class="empty error">${esc(e.message || e)}</p>`;
  }
}

async function start() {
  const [d, s] = await Promise.all([loadDD(), api("/api/status").catch(() => status)]);
  dd = d;
  status = s;

  const plat = $("#platform");
  plat.innerHTML = Object.entries(status.platforms || {})
    .map(([k, l]) => `<option value="${k}" ${k === currentPlatform() ? "selected" : ""}>${l}</option>`).join("");
  plat.addEventListener("change", () => { state.platform = plat.value; store.set("platform", plat.value); });

  const banner = $("#banner");
  if (status.sampleMode) {
    banner.textContent = "Sample mode: no Riot API key is set, so player lookups show made-up data and the crawler is off.";
    banner.hidden = false;
  } else if (!status.matches) {
    banner.textContent = "The crawler is warming up. Champion stats appear as matches come in.";
    banner.hidden = false;
  }

  window.addEventListener("hashchange", route);
  await route();
}

start().catch((e) => { view.innerHTML = `<p class="empty error">Couldn't start: ${esc(e.message || e)}</p>`; });
