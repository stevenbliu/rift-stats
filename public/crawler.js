// The crawler's progress, live: what each server has queued and the matches coming in. Polls /api/crawler while visible.

const POLL_MS = 10_000;
const TIERS = { CHALLENGER: "Challenger", GRANDMASTER: "Grandmaster", MASTER: "Master", DIAMOND: "Diamond" };

/** Draws the page into view and returns what stops it. */
export async function viewCrawler({ view, esc, api, champImg, champName, platforms }) {
  document.title = "Crawler · Rift Stats";
  view.innerHTML = `<div class="crawler"><h1>Crawler</h1><p class="empty">Loading…</p></div>`;
  const num = (n) => Number(n || 0).toLocaleString();
  const server = (p) => esc(platforms[p] || p);
  const since = (ms, now) => {
    const s = Math.max(0, Math.round((now - ms) / 1000));
    return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.floor(s / 60)}m ago` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m ago`;
  };
  const clock = (s) => { const r = Math.round(s); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, "0")}`; };
  const STATE = { running: "Running", starting: "Starting up", converting: "Moving saved data", paused: "Paused: Riot rejected the key", off: "Off: no Riot key" };

  let data = null, skew = 0, seen = null, timer = 0, ticker = 0, gone = false;
  const now = () => Date.now() + skew; // the server's clock

  const team = (ids, won) => `<span class="cr-team ${won ? "won" : ""}">${ids.map((id) => `<span data-tip="${esc(champName(id))}">${champImg(id, "icon sm").replace(' loading="lazy"', "")}</span>`).join("")}</span>`; // redrawn every poll: lazy images would blink
  const event = (e, fresh) => {
    const head = `<span class="cr-when" data-at="${e.at}">${since(e.at, now())}</span><span class="cr-srv">${server(e.platform)}</span>`;
    if (e.kind === "match") {
      return `<li class="cr-ev match ${fresh ? "fresh" : ""}">${head}<span class="cr-what"><b>Match</b> <span class="muted">${TIERS[e.tier] ?? esc(e.tier)} · ${esc(e.patch)} · ${clock(e.secs)}</span></span>
        <span class="cr-teams">${team(e.blue, e.blueWin)}<span class="vs">vs</span>${team(e.red, !e.blueWin)}</span></li>`;
    }
    const what = e.kind === "timeline"
      ? `<b>Timeline</b> <span class="muted">${e.builds} builds${e.clears ? `, ${e.clears} jungle clear${e.clears > 1 ? "s" : ""}` : ""}</span>`
      : `<b>Ladder visit</b> <span class="muted">a ${TIERS[e.tier] ?? esc(e.tier)} player: ${e.queued ? `${e.queued} new game${e.queued > 1 ? "s" : ""} queued` : "nothing new"}</span>`;
    return `<li class="cr-ev ${e.kind} ${fresh ? "fresh" : ""}">${head}<span class="cr-what">${what}</span></li>`;
  };

  function draw() {
    const d = data, t = now();
    const first = seen === null;
    const fresh = (e) => !first && !seen.has(`${e.kind}${e.at}${e.platform}`);
    const saveIn = d.nextSaveAt ? Math.max(0, (d.nextSaveAt - t) / 1000) : null;
    const tile = (v, label, tip = "") => `<div class="cr-tile" ${tip ? `data-tip="${esc(tip)}"` : ""}><b>${v}</b><span>${label}</span></div>`;
    const totals = d.totals ?? {};
    view.innerHTML = `<div class="crawler">
      <div class="cr-head"><h1>Crawler</h1><span class="cr-state ${d.state}"><i></i>${STATE[d.state] ?? esc(d.state)}</span>
        <span class="muted">Updates every ${POLL_MS / 1000} s${d.sample ? " · sample mode: made-up activity, no Riot key is set" : ""}</span></div>
      <div class="cr-tiles">
        ${tile(num(totals.ingested), "matches counted", `Since the crawler last started, ${since(d.since, t)}. Also skipped ${num(totals.ignored)} (other queues, remakes, old patches) and ${num(totals.failed)} Riot couldn't return.`)}
        ${tile(num(totals.clears), "jungle clears timed")}
        ${tile(num(totals.calls), "Riot calls", `${num(totals.ticks)} rounds, one every 8 s`)}
        ${tile(`<span id="cr-save">${saveIn === null ? "–" : clock(saveIn)}</span>`, "until the next save", "New matches are kept in memory and saved together every 30 minutes, which keeps database writes inside the free plan. Stats pages show them after that.")}
        ${tile(esc(d.latestPatch ?? "–"), "patch")}
      </div>
      <div class="cr-grid">
        <div class="card"><h2>Live <span class="muted">newest first</span></h2>
          <ul class="cr-feed">${d.events.map((e) => event(e, fresh(e))).join("") || `<li class="empty">Nothing yet.</li>`}</ul></div>
        <div class="cr-side">
          <div class="card"><h2>Servers</h2><div class="tscroll"><table><thead><tr><th>Server</th><th data-tip="Diamond I, Master, Grandmaster and Challenger players followed">Ladder</th><th data-tip="Players who have played ranked games since their last visit that we don't have yet">Due</th><th data-tip="Matches found and waiting to be fetched">Queued</th><th data-tip="Counted matches whose timeline (builds, clears) could still be read">Timelines</th><th data-tip="Matches counted since the last save">Unsaved</th></tr></thead>
            <tbody>${d.servers.map((s) => `<tr><td>${server(s.platform)}<small class="muted cr-last">${s.lastMatchAt ? `last match <span data-at="${s.lastMatchAt}">${since(s.lastMatchAt, t)}</span>` : "no match yet"}</small></td><td>${num(s.ladder)}</td><td>${num(s.due)}</td><td>${num(s.queued)}</td><td>${num(s.waiting)}</td><td>${num(s.unsaved)}</td></tr>`).join("")}</tbody></table></div></div>
          <div class="card"><h2>Riot rate limit <span class="muted">calls in the last ${d.regions[0]?.windowSec ?? 120} s</span></h2><div class="body cr-rates">
            ${d.regions.map((r) => `<div><span>${esc(r.name[0].toUpperCase() + r.name.slice(1))}</span><span class="cr-bar"><i style="width:${Math.min(100, (r.calls / r.perWindow) * 100)}%"></i></span><b>${num(r.calls)} / ${num(r.perWindow)}</b>${r.backoffSec ? `<small class="muted">waiting ${r.backoffSec} s</small>` : ""}</div>`).join("")}
          </div></div>
        </div>
      </div></div>`;
    seen = new Set(d.events.map((e) => `${e.kind}${e.at}${e.platform}`));
  }

  /** Between polls, only the times move. */
  function tick() {
    if (!data) return;
    const t = now();
    for (const el of view.querySelectorAll("[data-at]")) el.textContent = since(Number(el.dataset.at), t);
    const save = view.querySelector("#cr-save");
    if (save && data.nextSaveAt) save.textContent = clock(Math.max(0, (data.nextSaveAt - t) / 1000));
  }

  async function poll() {
    clearTimeout(timer);
    if (!location.hash.startsWith("#/crawler")) stop(); // left before this page could say how to stop it
    if (gone) return;
    if (!document.hidden) {
      try {
        data = await api("/api/crawler");
        skew = data.now - Date.now();
        if (!gone && location.hash.startsWith("#/crawler")) draw();
      } catch (e) {
        if (!data) view.innerHTML = `<div class="crawler"><h1>Crawler</h1><p class="empty error">${esc(e.message || e)}</p></div>`;
      }
    }
    if (!gone) timer = setTimeout(poll, POLL_MS);
  }
  const visible = () => { if (!document.hidden) poll(); };
  document.addEventListener("visibilitychange", visible);
  ticker = setInterval(tick, 1000);
  function stop() {
    gone = true;
    clearTimeout(timer);
    clearInterval(ticker);
    document.removeEventListener("visibilitychange", visible);
  }
  await poll();
  return stop;
}
