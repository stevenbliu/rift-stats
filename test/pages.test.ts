// Renders the pages with public/app.js against the real API code, and fails on any error or broken HTML.
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { handleApi } from "../src/api";
import type { Env } from "../src/env";
import { addToPacked, emptyPacked, encodePacked } from "../src/pack";
import { type ChampData, type Pair, METRICS, SUMMARY_METRICS, rankedOf, totalsOf } from "../src/stats";
import { type El, Page } from "./dom";
import { d1 } from "./d1";

const INDEX = readFileSync("public/index.html", "utf8");
const APP = readFileSync("public/app.js", "utf8");
const PATCH = "16.23";
const GAME_DATA = new Set(["", "champions/"].flatMap((d) => readdirSync(`public/data/${d}`).map((f) => `/data/${d}${f}`))); // the exact names, as on the live site

// ---- Data Dragon ----
const NAMES: Record<string, string> = { 64: "Lee Sin", 103: "Ahri", 222: "Jinx", 412: "Thresh", 266: "Aatrox", 238: "Zed", 5: "Xin Zhao", 145: "Kai'Sa", 429: "Kalista", 86: "Garen" };
const slug = (id: number | string) => NAMES[id].replace(/[^a-zA-Z]/g, "");
const item = (name: string, o: object = {}) => ({ name, gold: { total: 3000, purchasable: true }, maps: { 11: true }, ...o });
const rune = (id: number) => ({ id, name: `Rune ${id}`, icon: `r/${id}.png` });
const tree = (id: number, name: string) => ({
  id, name, icon: `t/${id}.png`, slots: [0, 1, 2, 3].map((s) => ({ runes: [1, 2, 3].map((n) => rune(id + s * 10 + n)) })),
});
const DDRAGON: Record<string, unknown> = {
  "versions.json": ["16.23.1"],
  "champion.json": { data: Object.fromEntries(Object.entries(NAMES).map(([key, name]) => [slug(key), { key, id: slug(key), name, tags: ["Mage"] }])) },
  "item.json": { data: { 3031: item('Edge & "Blade" <1>'), 3006: item("Boots", { gold: { total: 1100, purchasable: true }, tags: ["Boots"] }), 3072: item("Thirster"), 1055: item("Doran", { gold: { total: 450, purchasable: true } }) } },
  "runesReforged.json": [tree(8000, "Precision"), tree(8100, "Domination"), tree(8200, "Sorcery")],
  "summoner.json": { data: { SummonerFlash: { key: "4", id: "SummonerFlash" }, SummonerSmite: { key: "11", id: "SummonerSmite" } } },
};

const RUNES = DDRAGON["runesReforged.json"];

// ---- stored data ----
const m = (games: number, per = 7) => METRICS.map((k) => (k === "m_games" || /games/.test(k) ? games : k === "secs" ? games * 1800 : games * per));
const pair = (g: number): Pair => [g, Math.round(g * 0.53)];
/** A champion with everything recorded. */
const full = (games: number, clears: boolean, per = 7) => ({
  g: games, w: Math.round(games * 0.53), m: m(games, per),
  d: {
    ks: { 8001: pair(games - 10), 8102: pair(10) }, it: { 3031: pair(games), 3006: pair(games), 1055: pair(games) },
    vs: { 103: pair(30), 238: [40, 10] as Pair, 64: pair(2), 9999: pair(20) }, sp: { "4-11": pair(games) }, sub: { 8100: pair(games) },
    len: { 0: pair(20), 25: pair(40), 30: pair(30), 35: pair(1) }, side: { 100: pair(games / 2), 200: pair(games / 2) },
    pg: { "8001-8011-8021-8031|8111-8121": pair(40), "8102-8111-8121-8131|8011-8021": pair(5) },
    rn: { 8001: pair(games), 8011: pair(50), 8111: pair(40), 8121: pair(40) }, sh: { "0:5008": pair(games), "1:5008": pair(50), "2:5011": pair(50) },
    st: { "1055-2003": pair(40) },
    // Gold, CS, damage, taken and crowd control (ms) gained per 3-minute window; the last window has only 4 games.
    rt: Object.fromEntries([0, 3, 6, 9].flatMap((w) => [["g", 900 + w * 100], ["c", 18 + w], ["d", 600 + w * 200], ["t", 900], ["x", 3000]]
      .map(([k, v]) => [`${k}|${w}`, [Number(v) * (w === 9 ? 4 : 40), w === 9 ? 4 : 40] as Pair]))),
    km: Object.fromEntries(["secs:1800", "dmg:20000", "taken:25000", "mitigated:9000", "gold:12000", "cs:200", "kills:5", "deaths:4", "assists:6", "ally_heal:1500"]
      .map((x) => x.split(":")).flatMap(([k, v]) => [[`8001|${k}`, [Number(v) * 40, 40] as Pair], [`8102|${k}`, [Number(v) * 5, 5] as Pair]])), mx: { QWE: pair(30), QEW: pair(9) }, lv: { "1Q": pair(30), "1E": pair(9), "2W": pair(39) },
    path: { "8001|3006": pair(30), "8001|3006>3031": pair(20), "8001|3006>3031>3072": pair(9), "8102|3031": pair(8) },
    cmp: { "1|3031|1038>1037": pair(20), "1|3031|1037>1038": pair(6), "1|3031|": pair(4), "2|3072|": pair(3), "2|3031|1037": pair(9) },
    bt: { "8001|n": pair(40), "8001|1|0|2": pair(20), "8001|1|0|4": pair(20), "8001|2|0|8": pair(10), "8001|2|1|14": pair(20), "8001|no": pair(10), "8102|n": pair(5) },
    ...(clears && { clr: { "172|red|100": pair(20), "181|blue|200": pair(20), "195|red|200": pair(3) } as Record<string, Pair>, jp: { "red|full": pair(60), "blue|full": pair(25), "red|recall3": pair(10), "red|invade": pair(4), "enemy|other": pair(1) } as Record<string, Pair>,
      lm: { 2: [100 * 5, 5], 6: [370 * 30, 30] } as Record<string, Pair> }), // level 6 at 6:10; level 2 too few games
  },
});
/** Like games collected before metrics, runes, item orders and clears were recorded. */
const old = (games: number) => ({ g: games, w: Math.round(games * 0.49), d: { ks: { 8001: pair(games) }, it: { 3031: pair(games) }, vs: { 64: pair(30) } } });

type Stored = Record<number, ChampData>;
async function store(db: DatabaseSync, data: Stored, platform = "kr") {
  const cells: Record<string, number[]> = {}, clears: Record<string, number[]> = {}, ranked: Record<string, number[]> = {};
  for (const [id, champ] of Object.entries(data)) {
    db.prepare("INSERT INTO champ_packed VALUES (?, ?, ?)").run(PATCH, Number(id), await encodePacked(addToPacked(emptyPacked(), platform, champ)));
    for (const [key, c] of Object.entries(champ)) {
      const mm = c.m ?? [];
      cells[`${id}|${key}`] = [c.g, c.w, ...mm.slice(0, SUMMARY_METRICS), ...(mm.length ? [mm[METRICS.indexOf("cc")], mm[METRICS.indexOf("secs")]] : [])];
      const [role, tier] = key.split("|");
      const [rank, group] = tier.split(":");
      if (c.m) for (const k of [rank, ...(Number(group) ? [`${rank}:x`] : [])]) ranked[`${id}|${role}|${k}`] = rankedOf(role, totalsOf(c)); // test groups all have 10+ games
      if (c.d.clr) clears[`${id}|${key.split("|")[1]}`] = [43, 172, 43 * 180];
    }
  }
  const totals = { MASTER: { matches: 400, banMatches: 400, bans: { 64: 90, 103: 12 } } };
  db.prepare("INSERT INTO summaries VALUES (?, ?, 400, ?)").run(PATCH, platform, JSON.stringify({ cells, totals, clears, ranked }));
  db.exec(`INSERT OR REPLACE INTO meta VALUES ('latest_patch', '${PATCH}'), ('champ_layout', 'packed')`);
}
const DATA: Stored = {
  64: { "JUNGLE|MASTER": full(120, true), "TOP|MASTER": full(60, false) },
  5: { "JUNGLE|MASTER": full(90, true, 5) },
  238: { "JUNGLE|MASTER": full(80, false, 9) },
  103: { "MIDDLE|MASTER": full(100, false) },
  222: { "BOTTOM|MASTER": old(100) },
  145: { "JUNGLE|MASTER": old(50) },
  412: { "UTILITY|MASTER": full(12, false) },
  266: { "TOP|MASTER": { g: 1, w: 1, m: m(1), d: {} } }, // a rare pick
  9999: { "TOP|MASTER": full(50, false) }, // newer than Data Dragon
};

// ---- opening pages ----
let db: DatabaseSync;
let env: Env;
let override: (url: string) => Response | undefined;

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  for (const f of readdirSync("migrations").sort()) db.exec(readFileSync(`migrations/${f}`, "utf8"));
  db.exec("INSERT INTO meta VALUES ('champ_layout', 'packed')");
  env = { DB: d1(db), PLATFORM: "na1", CRAWL_PLATFORMS: "kr,euw1,na1" } as unknown as Env;
  override = () => undefined;
});

async function open(hash: string, o: { layout?: string; width?: number; players?: string | null } = {}) {
  const page = new Page(INDEX, async (url) => {
    const mine = override(url);
    if (mine) return mine;
    if (url.startsWith("/api/")) return handleApi(new Request(`http://x${url}`), env);
    if (/^\/data\/[\w/]+\.json$/.test(url)) return GAME_DATA.has(url) ? new Response(readFileSync(`public${url}`)) : new Response("", { status: 404 });
    const data = DDRAGON[url.split("/").pop()!];
    if (!url.startsWith("https://ddragon.leagueoflegends.com/") || !data) throw new Error(`Unexpected request: ${url}`);
    return Response.json(data);
  });
  page.location.hash = hash;
  page.innerWidth = o.width ?? 1280;
  if (o.layout) page.storage.set("layout", o.layout);
  if (o.players !== null) page.storage.set("players", o.players ?? "all"); // stored games mostly have no player group

  await page.run(APP);
  return page;
}
const $ = (page: Page, sel: string): El => {
  const el = page.querySelector(sel);
  if (!el) throw new Error(`No ${sel} on the page:\n${text(page).slice(0, 500)}`);
  return el;
};
const text = (page: Page) => $(page, "#view").textContent.replace(/\s+/g, " ").trim();
const tabs = (page: Page) => page.querySelectorAll("#sections button").map((b) => b.textContent);
const heads = (page: Page) => page.querySelectorAll("h2").map((h) => h.textContent);

/** Nothing failed, nothing is still loading, and no missing value leaked into the page. */
function ok(page: Page) {
  expect(page.querySelectorAll(".error").map((e) => e.textContent)).toEqual([]);
  expect(text(page)).not.toMatch(/Loading…/);
  expect(text(page).length).toBeGreaterThan(20);
  const bad = /\b(NaN|undefined|null|Infinity(?! Edge))\b|\[object|function ?\(|\$\{/;
  const ids: string[] = [];
  for (const el of page.root.all()) {
    for (const [k, v] of Object.entries(el.attrs)) if (bad.test(v)) throw new Error(`<${el.tag} ${k}="${v}">`);
    for (const n of el.nodes) if (typeof n === "string" && el.tag !== "script" && bad.test(n)) throw new Error(`<${el.tag}> says ${JSON.stringify(n)}`);
    for (const n of el.nodes) if (typeof n === "string" && /\d\.\d{4}/.test(n)) throw new Error(`<${el.tag}> has an unrounded number: ${JSON.stringify(n)}`);
    if (el.id) ids.push(el.id);
  }
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
}

describe("home", () => {
  beforeEach(() => store(db, DATA));

  for (const width of [1280, 375]) for (const layout of ["table", "map"]) {
    it(`shows the ${layout} at ${width} px, for every role`, async () => {
      const page = await open("", { layout, width });
      ok(page);
      expect(page.querySelectorAll(".poster").length).toBe(5);
      expect($(page, "#layout").children.map((b) => b.getAttribute("aria-pressed"))).toEqual([String(layout === "table"), String(layout === "map")]);
      for (const b of $(page, "#roles").children) {
        b.click();
        ok(page);
        expect(page.querySelectorAll(layout === "table" ? "#tl tbody tr" : "#tl a.dot").length).toBeGreaterThan(0);
      }
    });
  }

  it("switches layout, sorts every column, and shows rare picks", async () => {
    const page = await open("");
    $(page, "#layout").children[1].click();
    ok(page);
    expect(page.querySelectorAll("#tl svg").length).toBe(1);
    $(page, "#layout").children[0].click();
    for (const role of [0, 2]) {
      $(page, "#roles").children[role].click();
      for (const key of page.querySelectorAll("th[data-sort]").map((th) => th.dataset.sort)) for (let i = 0; i < 2; i++) {
        $(page, `th[data-sort="${key}"]`).click();
        ok(page);
        expect($(page, "th.sorted").dataset.sort).toBe(key);
      }
    }
    $(page, "#roles").children[0].click();
    const before = page.querySelectorAll("#tl tbody tr").length;
    $(page, "#rare").click();
    ok(page);
    expect(page.querySelectorAll("#tl tbody tr").length).toBe(before + 1);
    expect(text(page)).toContain("Aatrox");
  });

  it("pins the header row, has no grades or damage per gold, and shows damage taken and crowd control", async () => {
    const page = await open("");
    const heads = page.querySelectorAll("#tl thead th").map((th) => th.textContent.replace(/ [↓↑]$/, ""));
    expect(heads).not.toContain("Grade");
    expect(heads).not.toContain("Dmg/gold");
    expect(heads).toEqual(expect.arrayContaining(["Taken/m", "CC/m"]));
    expect(page.querySelectorAll("#tl .grade").length).toBe(0);
    expect(readFileSync("public/style.css", "utf8")).toMatch(/#tl table\.main thead th \{ position: sticky; top: 0;/);
    // Lee Sin: 7 crowd control a game over 1,800 s is 0.23 s a minute.
    expect($(page, '#tl [data-rate="64|JUNGLE|x"]').textContent).toBe("0.23s");
    ok(page);
  });

  it("charts a per-minute number in 3-minute windows on hover", async () => {
    const page = await open("");
    const cell = $(page, '#tl [data-rate="64|JUNGLE|g"]');
    cell.fire("pointermove", { clientX: 50, clientY: 50 });
    await page.settle();
    const tip = $(page, "#tip");
    expect(tip.hidden).toBe(false);
    expect(tip.querySelectorAll(".ratechart rect").length).toBe(4); // 0-3, 3-6, 6-9, 9-12
    expect(tip.querySelectorAll(".ratechart rect.few").length).toBe(1); // 4 games
    // 900 gold in the first 3 minutes is 300 a minute; 1,800 in 9-12 is 600.
    expect(tip.textContent).toMatch(/0–3 min 300.*9–12 min 600/);
    expect(tip.textContent).not.toContain("peak"); // the peak is the last window
    // Crowd control is scaled to the whole-game number: every window 0.23 s a minute here.
    $(page, '#tl [data-rate="64|JUNGLE|x"]').fire("pointermove", { clientX: 50, clientY: 50 });
    await page.settle();
    expect(tip.textContent).toMatch(/0–3 min 0\.23/);
    // No timelines: says so.
    $(page, '#tl [data-rate="222|BOTTOM|g"]').fire("pointermove", { clientX: 50, clientY: 50 });
    await page.settle();
    expect(tip.textContent).toContain("No timelines recorded");
  });

  it("shows clear times only for junglers", async () => {
    const page = await open("");
    expect(text(page)).not.toContain("Fastest clear");
    $(page, "#roles").children[2].click();
    expect(text(page)).toContain("Fastest clear");
    expect(text(page)).toContain("2:52");
  });

  it("reloads for another rank, server and patch", async () => {
    const page = await open("");
    for (const [sel, value] of [["#tier", "challenger"], ["#server", "euw1"]]) {
      const el = $(page, sel);
      el.value = value;
      el.fire("change");
      await page.settle();
      ok(page);
      expect(text(page)).toContain("No games collected");
      el.value = sel === "#tier" ? "master_plus" : "all";
      el.fire("change");
      await page.settle();
      expect(text(page)).toContain("Lee Sin");
    }
    $(page, "#patch input").checked = false; // the only one, so it stays on
    $(page, "#patch").fire("change");
    await page.settle();
    ok(page);
    expect($(page, "#patch input").checked).toBe(true);
  });
});

describe("home without data", () => {
  it("says so", async () => {
    const page = await open("");
    ok(page);
    expect(text(page)).toContain("No games collected");
  });

  for (const layout of ["table", "map"]) it(`shows a single champion in the ${layout}`, async () => {
    await store(db, { 103: { "MIDDLE|MASTER": full(20, false) } });
    const page = await open("", { layout });
    for (const b of $(page, "#roles").children) {
      b.click();
      ok(page);
      expect(text(page).includes("No champions to plot")).toBe(layout === "map" && !["ALL", "MIDDLE"].includes(b.dataset.role));
    }
  });

  it("shows the API's error", async () => {
    override = (url) => (url.startsWith("/api/champions") ? Response.json({ error: "Busy right now" }, { status: 503 }) : undefined);
    expect($(await open(""), ".error").textContent).toBe("Busy right now");
  });
});

describe("champion page", () => {
  beforeEach(() => store(db, DATA));

  for (const width of [1280, 375]) it(`shows a jungler at ${width} px`, async () => {
    const page = await open("#/champion/LeeSin?role=JUNGLE", { width });
    ok(page);
    expect(page.title).toBe("Lee Sin · Rift Stats");
    expect(heads(page)).toEqual(expect.arrayContaining(["Builds", "Skill order ? all builds", "Spells all builds", "Item builds ?", "Per game ?", "First clear times", "Fighting", "Damage"]));
    expect(tabs(page)).toEqual(["Build", "Matchups", "Jungle", "Combos", "Stats"]);
    expect(text(page)).toContain("2:52"); // fastest clear
    for (const sel of [".bcard", ".rpage .rn.on", ".lanes .mk", ".lane .over", ".shardgrid .rn.on", ".lanes .step.start", ".sk .skc", ".maxes .seq", ".hrow", ".mrow .line", "#headline .grade", ".key-legend"]) $(page, sel);
    expect(text(page)).not.toMatch(/recorded yet|Not enough games yet|measured yet/);
    for (const sel of [".stat .v", ".mrow .v"]) expect(page.querySelectorAll(sel).map((v) => v.textContent)).not.toContain("–");
  });

  it("shows a laner without the jungle part, and switches role", async () => {
    const page = await open("#/champion/leesin?role=TOP");
    ok(page);
    expect(tabs(page)).not.toContain("Jungle");
    $(page, 'button[data-r="JUNGLE"]').click();
    ok(page);
    expect(tabs(page)).toContain("Jungle");
    expect(page.location.hash).toBe("#/champion/LeeSin?role=JUNGLE");
  });

  it("ranks the numbers the champion list leaves out, for everyone and for 10+ games", async () => {
    db.exec("DELETE FROM champ_packed; DELETE FROM summaries");
    await store(db, { 64: { "JUNGLE|MASTER:3": full(120, true) }, 5: { "JUNGLE|MASTER:3": full(90, true, 5) }, 238: { "JUNGLE|MASTER:3": full(80, false, 9) } });
    const page = await open("#/champion/LeeSin?role=JUNGLE&tab=stats");
    const rank = (label: string) => page.querySelectorAll(".mrow").find((x) => x.querySelector(".k")!.textContent.startsWith(label))!.querySelector(".v small")?.textContent;
    const tile = (label: string) => page.querySelectorAll(".stat").find((x) => x.textContent.startsWith(label))!.textContent;
    ok(page);
    for (const label of ["Objective damage", "Mitigated", "Crowd control", "Ally heal", "CS at 10"]) expect([label, rank(label)]).toEqual([label, "#2 of 3"]); // between Zed and Xin Zhao
    expect(tile("Scuttles")).toContain("per game · #2 of 3");
    expect(tile("Jungle CS by 10 min")).toContain("#2 of 3");
    const games = $(page, "#pgames");
    games.value = "10";
    games.fire("change");
    await page.settle();
    ok(page);
    expect(rank("Objective damage")).toBe("#2 of 3");
    expect(text(page)).not.toContain("only compared for");
    games.value = "25";
    games.fire("change");
    await page.settle();
    ok(page);
    expect(text(page)).toContain("only compared for"); // the note says why these have no rank
    expect(rank("Damage per minute")).toBe("#2 of 3");
    expect(rank("Objective damage")).toBeUndefined();
    expect(tile("Scuttles")).not.toContain("#");
  });

  it("shows players with 10+ games on the champion until another choice is made", async () => {
    const page = await open("#/champion/LeeSin?role=JUNGLE", { players: null });
    expect([$(page, "#pgames").value, $(page, "#pwins").value]).toEqual(["10", "0"]);
  });

  it("shows one section at a time, and keeps it in the link", async () => {
    const page = await open("#/champion/LeeSin?role=JUNGLE");
    const shown = () => page.querySelectorAll("[data-panel]").filter((x) => !x.hidden).map((x) => x.dataset.panel);
    expect(shown()).toEqual(["build"]);
    for (const tab of ["matchups", "jungle", "combos", "stats"]) {
      $(page, `button[data-tab="${tab}"]`).click();
      ok(page);
      expect(shown()).toEqual([tab]);
      expect(page.querySelectorAll("#sections button").filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.tab)).toEqual([tab]);
      expect(page.location.hash).toBe(`#/champion/LeeSin?role=JUNGLE&tab=${tab}`);
    }
    await page.go("#/champion/LeeSin?role=JUNGLE&tab=jungle");
    expect(shown()).toEqual(["jungle"]);
    $(page, 'button[data-r="TOP"]').click(); // has no jungle section
    expect(shown()).toEqual(["build"]);
    expect(page.location.hash).toBe("#/champion/LeeSin?role=TOP");
    await page.go("#/champion/LeeSin?role=TOP&tab=nonsense");
    ok(page);
    expect(shown()).toEqual(["build"]);
  });

  it("shows each build's rune page in its places, with the picked runes ringed", async () => {
    const page = await open("#/champion/Ahri");
    const tips = (els: El[]) => els.map((x) => x.dataset.tip.split("\n")[0]).join(", ");
    const picked = () => tips(page.querySelectorAll(".rpage .rn.on"));
    expect(page.querySelectorAll(".bcard").map((b) => `${b.querySelector(".pk")!.textContent} ${b.querySelector(".wrp")!.textContent}`)).toEqual(["89% 53%", "11% 60%"]); // 40 and 5 pages
    expect(picked()).toBe("Rune 8001, Rune 8011, Rune 8021, Rune 8031, Rune 8111, Rune 8121, Adaptive force, Adaptive force, Health");
    expect(page.querySelectorAll(".rpage .rn").length).toBe(12 + 9 + 9); // every choice, not only the picked
    const rune = page.querySelectorAll(".rpage .rn").find((x) => x.dataset.tip.startsWith("Rune 8011"))!;
    expect(rune.querySelector("small")!.textContent).toBe("100%"); // of the 40, not of every game
    $(page, 'button[data-combo="8102-8000"]').click();
    ok(page);
    expect($(page, 'button[data-combo="8102-8000"]').getAttribute("aria-pressed")).toBe("true");
    expect(picked()).toContain("Rune 8102, Rune 8111, Rune 8121, Rune 8131, Rune 8011, Rune 8021");
    $(page, "button[data-orders]").click();
    expect(page.querySelectorAll("#tree .tree .node").length).toBeGreaterThan(0); // the keystone's full item tree
    $(page, "button[data-orders]").click();
    expect(page.querySelectorAll("#tree").length).toBe(0);
  });

  it("rings each row's most picked rune, and the secondary tree's two most picked rows", async () => {
    const c = full(100, false);
    c.d.pg = { "8001-8012-8021-8031|8111-8121": pair(30), "8001-8011-8021-8031|8111-8131": pair(25), "8001-8011-8022-8031|8112-8131": pair(24) };
    db.exec("DELETE FROM champ_packed; DELETE FROM summaries");
    await store(db, { 103: { "MIDDLE|MASTER": c } });
    const page = await open("#/champion/Ahri");
    expect(page.querySelectorAll(".rpage .rn.on").slice(0, 6).map((x) => x.dataset.tip.split("\n")[0].slice(5)).join(" ")).toBe("8001 8011 8021 8031 8111 8131");
  });

  it("shows a build's own spells and skill order, or the role's when it has too few games", async () => {
    const c = full(100, false);
    Object.assign(c.d, {
      bs: { "8001-8100|4-14": pair(30), "8001-8100|4-11": pair(10), "8102-8000|4-12": pair(5) },
      bx: { "8001-8100|EQW": pair(30), "8102-8000|WQE": pair(5) }, bl: { "8001-8100|1E": pair(30), "8102-8000|1W": pair(5) },
    });
    db.exec("DELETE FROM champ_packed; DELETE FROM summaries");
    await store(db, { 103: { "MIDDLE|MASTER": c } });
    const page = await open("#/champion/Ahri");
    const foot = () => page.querySelectorAll(".b-foot .card").slice(0, 2).map((x) => x.textContent.replace(/\s+/g, " "));
    expect(foot()[0]).toMatch(/1E100.*E›Q›W/);
    expect(foot()[1]).toContain("75%");
    expect(foot().join()).not.toContain("all builds");
    $(page, 'button[data-combo="8102-8000"]').click();
    ok(page);
    expect(foot()[0]).toMatch(/all builds.*1Q77.*Q›W›E/);
    expect(foot()[1]).toMatch(/all builds.*100%/);
  });

  it("keeps the same keystone with other secondary runes apart", async () => {
    const c = full(100, false);
    c.d.pg = { "8001-8011-8021-8031|8111-8121": pair(40), "8001-8012-8021-8031|8111-8121": pair(30), "8001-8011-8021-8031|8211-8221": pair(20), "8001-8011-8021-8031|9991-9992": pair(5) };
    db.exec("DELETE FROM champ_packed; DELETE FROM summaries");
    await store(db, { 103: { "MIDDLE|MASTER": c } });
    const page = await open("#/champion/Ahri");
    const rows = page.querySelectorAll(".bcard");
    expect(rows.map((b) => b.dataset.combo)).toEqual(["8001-8100", "8001-8200"]); // trees newer than Data Dragon are left out
    expect(rows.map((b) => b.querySelector(".pk")!.textContent)).toEqual(["78%", "22%"]);
  });

  it("lists rarer rows on request", async () => {
    const c = full(100, false);
    c.d.pg = Object.fromEntries([8001, 8002, 8003].flatMap((k) => [8111, 8211].map((s, i): [string, Pair] => [`${k}-8011-8021-8031|${s}-${s + 10}`, pair(40 - i)])));
    db.exec("DELETE FROM champ_packed; DELETE FROM summaries");
    await store(db, { 103: { "MIDDLE|MASTER": c } });
    const page = await open("#/champion/Ahri");
    expect(page.querySelectorAll(".bcard").length).toBe(3); // so the Build tab fits one screen
    $(page, "button[data-more]").click();
    ok(page);
    expect(page.querySelectorAll(".bcard").length).toBe(6);
    $(page, "button[data-more]").click();
    expect(page.querySelectorAll(".bcard").length).toBe(3);
  });

  it("shows each build's item order with components and boots", async () => {
    const page = await open("#/champion/Ahri");
    // The lane keeps the order on the clock; the item orders under it have the components and boots.
    $(page, "button[data-orders]").click();
    const steps = (combo: string) => { $(page, `button[data-combo="${combo}"]`).click(); return page.querySelectorAll("#tree .step").map((x) =>
      `${x.querySelectorAll("img").map((i) => i.getAttribute("src")!.match(/(\d+)\.png/)![1]).join(" ")} ${x.textContent.replace(/\s+/g, " ").trim()}`.trim()); };
    const lane = () => page.querySelectorAll(".items .mk").map((x) => x.textContent);
    // Plain boots at 2-3 or 4-5 minutes; finished boots at 8-9 or 14-15.
    // Per game for the keystone, and rows with too few games recorded say so.
    expect($(page, "#kst").querySelectorAll("b").map((b) => b.textContent)).toEqual(["667", "833", "2.75", "400", "6.7", "30:00"]);
    expect(lane()).toEqual(["4 min", "13 min53%", "–55%", "–56%"]); // no item times recorded: in order, with a dash
    // Pick rate, games, win rate.
    expect(steps("8001-8100")).toEqual(["1001 4 min", "3006 100%, 30 games53% 13 min", "3031 1038 1037 67%, 20 games55%", "3072 45%, 9 games56% at once"]);
    expect(steps("8102-8000")).toEqual(["3031 1038 1037 100%, 8 games50%"]);
    expect($(page, "#kst").textContent).toContain("Only 5 games"); // follows the chosen build
    $(page, 'button[data-combo="8001-8100"]').click();
    expect(page.querySelectorAll(".items .mk").find((x) => x.dataset.tip.startsWith("Boots"))!.dataset.tip).toMatch(/Plain boots at 4 min: 100%\nFinished before the 1st item, at 9 min: 25%.*\nFinished after the 1st item, at 15 min: 50%.*\nNever finished: 25%/);
  });

  it("follows another item branch, counting any order from the fourth item", async () => {
    const c = full(100, false);
    c.d.path = { "8001|1": pair(60), "8001|2": pair(40), "8001|1>2": pair(50), "8001|2>1": pair(40), "8001|1>2>3": pair(40), "8001|2>1>3": pair(30),
      "8001|1>2>3>4": pair(9), "8001|1>2>3>5": pair(8), "8001|2>1>3>5": pair(10) };
    db.exec("DELETE FROM champ_packed; DELETE FROM summaries");
    await store(db, { 103: { "MIDDLE|MASTER": c } });
    const page = await open("#/champion/Ahri");
    const lane = () => page.querySelectorAll(".items .mk").map((x) => x.dataset.tip.split("\n")[0]).slice(1).join(">"); // after plain boots
    const others = () => page.querySelectorAll(".ors button").map((b) => `${b.dataset.follow} ${b.textContent}`);
    expect(lane()).toBe("1>2>3>5"); // 18 of 70 games with 1, 2 and 3 in either order, against 9 for item 4
    expect(others()).toEqual(["2 40%", "1>2>3>4 13%"]);
    page.querySelectorAll(".ors button")[0].click();
    ok(page);
    expect(lane()).toBe("2>1>3>5");
    expect(page.querySelectorAll(".ibuilds button[data-follow]").map((b) => `${b.dataset.follow} ${b.getAttribute("aria-pressed")}`)).toEqual(["1>2>3 false", "2>1>3 true"]);
    page.querySelectorAll(".ibuilds button[data-follow]")[0].click();
    expect(lane()).toBe("1>2>3>5");
  });

  it("shows Magical Footwear", async () => {
    DDRAGON["runesReforged.json"] = [...(RUNES as any[]), { ...tree(8300, "Inspiration"), slots: [[8351], [8306, 8304], [8321], [8347]].map((x) => ({ runes: x.map(rune) })) }];
    const c = full(100, false);
    c.d.pg = { "8001-8011-8021-8031|8304-8347": pair(30), "8001-8011-8021-8031|8321-8347": pair(10) };
    db.exec("DELETE FROM champ_packed; DELETE FROM summaries");
    await store(db, { 103: { "MIDDLE|MASTER": c } });
    const page = await open("#/champion/Ahri");
    DDRAGON["runesReforged.json"] = RUNES;
    ok(page);
    expect(page.querySelectorAll(".untimed .step").map((x) => x.textContent).join(" ")).toContain("free 75%");
  });

  it("shows builds from before component orders and boots", async () => {
    const c = full(100, false);
    delete (c.d as any).cmp;
    delete (c.d as any).bt;
    db.exec("DELETE FROM champ_packed; DELETE FROM summaries");
    await store(db, { 103: { "MIDDLE|MASTER": c } });
    const page = await open("#/champion/Ahri");
    ok(page);
    expect(page.querySelectorAll(".items .mk").length).toBeGreaterThan(0);
  });

  it("shows jungle paths", async () => {
    const page = await open("#/champion/LeeSin?role=JUNGLE&tab=jungle");
    ok(page);
    const rows = page.querySelectorAll(".jrow").slice(1).map((x) => x.textContent.replace(/\s+/g, " ").trim());
    expect(rows).toEqual(["Red buffFull clear 60%53%", "Blue buffFull clear 25%52%", "Red buffOne side, then recall 10%50%", "Red buffInvade 4%50%", "Enemy jungleSomething else 1%100%"]);
    expect($(page, ".starts").textContent).toContain("Red buff start 74%");
  });

  it("lists videos under real champions only", async () => {
    const { CLEARS, COMBO_VIDEOS } = await import("../public/clips.js");
    const { readdirSync } = await import("node:fs");
    const known = readdirSync("public/data/champions").map((f) => f.replace(".json", ""));
    expect([...Object.keys(CLEARS), ...Object.keys(COMBO_VIDEOS)].filter((id) => !known.includes(id))).toEqual([]);
    const all = Object.values(CLEARS).flat() as string[][];
    expect(all.filter(([, id, time]) => !/^[\w-]{11}$/.test(id) || !/^\d:\d\d$/.test(time))).toEqual([]);
    expect(new Set(all.map(([, id]) => id)).size).toBe(all.length);
  });

  it("shows stat shards with icons", async () => {
    const page = await open("#/champion/Ahri");
    const icons = page.querySelectorAll(".shardgrid img").map((i) => i.getAttribute("src")!);
    expect(icons.length).toBe(9);
    expect(icons).toContain("https://ddragon.leagueoflegends.com/cdn/img/perk-images/StatMods/StatModsAdaptiveForceIcon.png");
  });

  it("sends every stored rune page", async () => {
    const c = full(200, false);
    c.d.pg = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`8001-8011-8021-8031|8111-8${200 + i}`, pair(2)]));
    const other = full(200, false);
    other.d.pg = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`8001-8011-8021-8031|8111-8${300 + i}`, pair(2)]));
    db.exec("DELETE FROM champ_packed; DELETE FROM summaries");
    await store(db, { 103: { "MIDDLE|MASTER": c, "MIDDLE|CHALLENGER": other } });
    const r = (await (await handleApi(new Request("http://x/api/champion?id=103"), env)).json()) as any;
    expect(Object.keys(r.roles[0].pg).length).toBe(80);
  });

  it("escapes names from Data Dragon", async () => {
    const page = await open("#/champion/Ahri");
    expect(page.querySelectorAll(".items .mk").some((x) => x.dataset.tip.includes('Edge & "Blade" <1>'))).toBe(true);
    expect(page.querySelectorAll("img").some((i) => i.getAttribute("alt") === 'Edge & "Blade" <1>')).toBe(true);
  });

  for (const [name, hash] of [["laner", "Jinx"], ["jungler", "KaiSa"]]) it(`shows a ${name} whose games are from before runes, item orders and clears`, async () => {
    const page = await open(`#/champion/${hash}`);
    ok(page);
    expect(text(page)).toContain("No runes recorded yet.");
    expect(text(page)).toContain("No skill orders recorded yet.");
    expect(text(page)).toContain("No damage recorded yet.");
    expect(page.querySelectorAll(".card").find((c) => c.textContent.includes("Win rate by game length"))!.textContent).toContain("Not enough games yet.");
    if (name === "jungler") expect(text(page)).toMatch(/No jungle paths recorded yet.*No clears measured yet./);
  });

  it("shows a champion with a single game and nothing recorded for it", async () => {
    ok(await open("#/champion/Aatrox"));
  });

  it("says when there is no data", async () => {
    db.exec("DELETE FROM champ_packed; DELETE FROM summaries");
    const page = await open("#/champion/Ahri");
    ok(page);
    expect(text(page)).toContain("No games for Ahri");
    expect(text(page)).not.toContain("Win rate");
  });

  it("works without the champion list", async () => {
    override = (url) => (url.startsWith("/api/champions") ? Response.json({}, { status: 500 }) : undefined);
    const page = await open("#/champion/Ahri");
    ok(page);
    expect(heads(page)).toContain("Fighting");
  });

  it("reloads for another rank", async () => {
    const page = await open("#/champion/Ahri");
    const tier = $(page, "#tier");
    tier.value = "challenger";
    tier.fire("change");
    await page.settle();
    ok(page);
    expect(text(page)).toContain("No games for Ahri");
  });

  it("says when the champion or page doesn't exist", async () => {
    const page = await open("#/champion/%3Cb%3Enobody");
    ok(page);
    expect(text(page)).toContain("No champion called “<b>nobody”");
    await page.go("#/nowhere");
    expect(text(page)).toContain("Page not found.");
    await page.go("");
    ok(page);
    expect(page.querySelectorAll("#tl tbody tr").length).toBeGreaterThan(0);
  });
});

describe("player page", () => {
  const profile = async () => (await (await handleApi(new Request("http://x/api/player?platform=na1&name=Some One&tag=NA1"), env)).json()) as any;
  const answer = (p: unknown) => { override = (url) => (url.startsWith("/api/player") ? Response.json(p) : undefined); };
  const HASH = "#/player/na1/Some%20One/NA1";

  for (const width of [1280, 375]) it(`shows a player at ${width} px, and opens and closes a match`, async () => {
    const page = await open(HASH, { width });
    ok(page);
    expect(page.title).toBe("Some One#NA1 · Rift Stats");
    expect(page.querySelectorAll(".match").length).toBe(10);
    expect(page.querySelectorAll(".form i").length).toBe(10);
    for (const row of page.querySelectorAll(".match")) {
      row.click();
      ok(page);
      expect(page.querySelectorAll(".details tr").length).toBe(10);
      row.click();
      expect(page.querySelectorAll(".details").length).toBe(0);
    }
  });

  it("shows an unranked player with no matches", async () => {
    answer({ ...(await profile()), ranks: [], matches: [] });
    const page = await open(HASH);
    ok(page);
    expect(text(page)).toContain("Unranked");
    expect(text(page)).toContain("No recent matches.");
  });

  it("shows remakes, unknown queues, missing roles and champions, and players without names", async () => {
    const p = await profile();
    for (const x of p.matches[0].parts) Object.assign(x, { k: 0, d: 0, a: 0, cs: 0, gold: 500, dmg: 0, vision: 0, items: [0, 0, 0, 0, 0, 0, 0] });
    p.matches[0].duration = 100;
    p.matches[1].queue = 12345;
    for (const x of p.matches[1].parts) Object.assign(x, { role: "", champ: 99999, name: "", keystone: null, sub: null, spells: [0, 0] });
    const page = await open(HASH);
    answer(p);
    await page.go(`${HASH}?again`);
    ok(page);
    expect(text(page)).toContain("Other");
    for (const row of page.querySelectorAll(".match").slice(0, 2)) row.click();
    ok(page);
    expect(page.querySelectorAll("a").map((a) => a.getAttribute("href")!).filter((h) => h.includes("//"))).toEqual([]);
    expect(page.querySelectorAll(".details .team").length).toBe(4);
  });

  it("shows averages, also for a player who never died", async () => {
    const p = await profile();
    for (const x of p.matches) for (const y of x.parts) if (y.puuid === p.account.puuid) Object.assign(y, { k: 2, d: 0, a: 1 });
    answer(p);
    const page = await open(HASH);
    ok(page);
    const tile = (label: string) => page.querySelectorAll(".stat").find((t) => t.textContent.startsWith(label))!.querySelector(".v")!.textContent;
    expect(tile("KDA")).toBe("30.00");
    for (const label of ["Kill participation", "CS per minute", "Gold per minute", "Damage per minute", "Vision per minute"]) expect(tile(label)).toMatch(/\d/);
  });

  it("shows only remakes", async () => {
    const p = await profile();
    for (const x of p.matches) x.duration = 100;
    answer(p);
    ok(await open(HASH));
  });

  it("escapes names", async () => {
    const p = await profile();
    const name = `<img src=x onerror="1">`;
    p.account.name = name;
    for (const x of p.matches) for (const y of x.parts) y.name = name;
    answer(p);
    const page = await open(HASH);
    $(page, ".match").click();
    ok(page);
    expect($(page, "h1").textContent).toContain(name);
    expect(page.querySelectorAll(`img[src="x"]`).length).toBe(0);
  });

  it("shows the API's error", async () => {
    override = (url) => (url.startsWith("/api/player") ? Response.json({ error: "No player with that Riot ID" }, { status: 404 }) : undefined);
    expect($(await open(HASH), ".error").textContent).toBe("No player with that Riot ID");
  });
});

describe("abilities", () => {
  beforeEach(() => store(db, DATA));

  it("shows each ability with its formulas, and hides it again", async () => {
    const page = await open("#/champion/Ahri");
    ok(page);
    const button = (k: string) => $(page, `button[data-ability="${k}"]`);
    for (const k of ["P", "W", "E", "R"]) {
      button(k).click();
      ok(page);
      expect($(page, "#acard .atext").textContent).not.toMatch(/@|\?\s|[<>]/);
    }
    expect($(page, "#acard .atext").textContent).toMatch(/% AP/);
    button("R").click();
    expect(page.querySelector("#acard .atext")).toBe(null);
  });

  it("links the most common build to the calculator", async () => {
    const href = $(await open("#/champion/Jinx"), "#opencalc").getAttribute("href")!;
    expect(href).toMatch(/^#\/calculator\?c=Jinx/);
    const page = await open($(await open("#/champion/Zed"), "#opencalc").getAttribute("href")!);
    ok(page);
    expect($(page, "#champ").value).toBe("Zed");
  });

  it("does without game data", async () => {
    const page = await open("#/champion/KaiSa"); // the real one is called Kaisa
    ok(page);
    expect(page.querySelector(".abar")).toBe(null);
  });
});

describe("calculator", () => {
  beforeEach(() => store(db, DATA));
  const total = (page: Page) => Number($(page, "#c-combo .big").textContent);
  const set = (page: Page, sel: string, value: string | number) => { const el = $(page, sel); el.value = String(value); el.fire("change"); };
  const HASH = "#/calculator?c=Jinx&l=11&i=3031,3153,3006&k=8008,9111,9104,8014,8304,8345";

  it("opens with nothing, with a build, and with nonsense in the address", async () => {
    for (const hash of ["#/calculator", HASH, "#/calculator?b=xx", "#/calculator?c=Nobody&i=1,2,x&l=99&k=abc", `#/calculator?b=${btoa(JSON.stringify({ c: "Zed", l: -4, i: 3, t: { k: "no" }, opt: null, a: ["X"], s: 1 }))}`, `#/calculator?b=${btoa("null")}`]) {
      const page = await open(hash);
      ok(page);
      expect(page.querySelectorAll("#c-stats .statlist b").length).toBeGreaterThan(8);
    }
  });

  it("does more damage with more levels, items and attacks, and less against armor", async () => {
    const page = await open(HASH);
    let before = total(page);
    expect(before).toBeGreaterThan(100);
    const more = (f: () => void, sign = 1) => { f(); ok(page); const now = total(page); expect((now - before) * sign).toBeGreaterThan(0); before = now; };
    more(() => $(page, '[data-add="A"]').click());
    more(() => set(page, '[data-set="l"]', 16));
    more(() => { $(page, '[data-slot="m3"]').click(); ok(page); $(page, '[data-take="3036"]').click(); });
    set(page, '[data-target="k"]', "dummy");
    await page.settle();
    before = total(page);
    more(() => set(page, '[data-target="armor"]', 200), -1);
    more(() => set(page, '[data-target="hp"]', 5000));
    more(() => $(page, '[data-drop="all"]').click(), -1);
    expect(before).toBe(0);
  });

  it("keeps the whole build in the address", async () => {
    const page = await open(HASH);
    set(page, '[data-set="l"]', 7);
    set(page, '[data-target="k"]', "monster");
    await page.settle();
    $(page, '[data-add="W"]').click();
    ok(page);
    const again = await open(page.location.hash);
    ok(again);
    expect(text(again)).toBe(text(page));
  });

  it("changes champion, target, runes, shards, parts and situation", async () => {
    const page = await open(HASH);
    set(page, "#champ", "Ahri"); await page.settle(); ok(page);
    set(page, "#foe", "Zed"); await page.settle(); ok(page);
    for (const t of ["dummy", "monster", "ally", "champion"]) { set(page, '[data-target="k"]', t); await page.settle(); ok(page); }
    for (let i = 0; i < page.querySelectorAll("button[data-rune]").length; i += 3) { page.querySelectorAll("button[data-rune]")[i].click(); ok(page); }
    for (const sel of ["button[data-tree]", "button[data-shard]"]) for (let i = 0; i < page.querySelectorAll(sel).length; i++) { page.querySelectorAll(sel)[i].click(); ok(page); }
    expect(page.querySelectorAll('button[data-rune][aria-pressed="true"]').length).toBeLessThan(7);
    for (const sel of ["[data-part]", "[data-opt]", "[data-stack]", "[data-hit]", "[data-rank]"]) for (let i = 0; i < page.querySelectorAll(sel).length; i++) { const el = page.querySelectorAll(sel)[i]; el.value = "2"; el.checked = !el.checked; el.fire("change"); ok(page); }
    const search = () => $(page, "#isearch");
    $(page, '[data-slot="m0"]').click();
    search().value = "zzzz"; search().fire("input"); ok(page);
    expect(page.querySelectorAll(".igrid button").length).toBe(0);
    search().value = "blade"; search().fire("input");
    expect(page.querySelectorAll(".igrid button").length).toBeGreaterThan(0);
    $(page, '[data-take="0"]').click(); ok(page);
  });

  it("offers a part's own rule for which attacks count, and every attack", async () => {
    const page = await open("#/calculator?c=XinZhao&l=11"); // Q: the next 3 attacks
    const rules = () => $(page, '[data-when="Q:0"]').querySelectorAll("option").map((o: any) => o.textContent);
    expect(rules()).toEqual(["per cast", "3 attacks after each cast", "per attack", "instead of attack damage"]);
    for (let i = 0; i < 3; i++) $(page, '[data-add="A"]').click();
    const before = total(page);
    set(page, '[data-when="Q:0"]', "all"); ok(page);
    expect(total(page)).toBeGreaterThan(before);
    set(page, '[data-when="Q:0"]', "attack"); ok(page);
    expect(total(page)).toBe(before);
  });

  it("turns the champion's own ability buffs on and off, and keeps them in the address", async () => {
    const page = await open("#/calculator?c=Aatrox&l=11");
    const tick = (on: boolean) => { set(page, '[data-buff="R0"]', on ? "1" : "0"); ok(page); }; // from the start, or off
    tick(false);
    const before = total(page);
    expect(text(page)).toContain("Aatrox's ability effects");
    expect(text(page)).toMatch(/E Umbral Dash \+[\d.]+% omnivamp/);
    tick(true);
    const more = total(page);
    expect(more).toBeGreaterThan(before);
    const again = await open(page.location.hash);
    ok(again);
    expect(total(again)).toBe(more);
    tick(false);
    expect(total(page)).toBe(before);
    ok(await open(`#/calculator?b=${btoa(JSON.stringify({ c: "Aatrox", u: { R0: 1e9, P9: "x", zz: -4 } }))}`));
  });

  it("shreds armor from when E is cast, from the start, or not at all", async () => {
    const page = await open("#/calculator?c=Garen&l=13");
    const when = (v: string) => { set(page, '[data-buff="E0"]', v); ok(page); return total(page); };
    const onCast = total(page);
    expect(text(page)).toContain("E Judgment −25% armor on the target for 6 s");
    const off = when("0"), start = when("1");
    // Q, attacks and W come before E in the combo, so they only gain when it counts from the start.
    expect(off).toBeLessThan(onCast);
    expect(onCast).toBeLessThan(start);
    expect(when("")).toBe(onCast);
    expect(page.location.hash).not.toContain("E0");
  });

  it("counts stacks from the combo until they're set by hand", async () => {
    const page = await open("#/calculator?c=Kalista&l=11");
    const box = () => $(page, '[data-part="E:1"]');
    expect([box().getAttribute("value"), box().getAttribute("placeholder")]).toEqual(["", "auto"]);
    const auto = total(page);
    set(page, '[data-part="E:1"]', 20); ok(page);
    expect(total(page)).toBeGreaterThan(auto);
    set(page, '[data-part="E:1"]', ""); ok(page);
    expect(total(page)).toBe(auto);
  });

  it("adds stats and reductions by hand, and keeps them in the address", async () => {
    const page = await open(HASH);
    let before = total(page);
    for (const [sel, v] of [['[data-extra="ad"]', 50], ['[data-reduce="armor"]', 40], ['[data-reduce="dealt"]', 10]] as [string, number][]) {
      set(page, sel, v); ok(page);
      expect(total(page)).toBeGreaterThan(before);
      before = total(page);
    }
    const again = await open(page.location.hash);
    ok(again);
    expect(total(again)).toBe(before);
    set(page, '[data-extra="ad"]', ""); ok(page);
    expect(total(page)).toBeLessThan(before);
    ok(await open(`#/calculator?b=${btoa(JSON.stringify({ c: "Jinx", x: { ad: "zz", nope: 5, hp: 1e12 }, d: [1] }))}`));
  });

  it("compares two builds, and keeps both in the address", async () => {
    const page = await open(HASH);
    expect($(page, "#c-cmp").hidden).toBe(true);
    $(page, '[data-build="new"]').click(); ok(page);
    expect($(page, "#c-cmp").hidden).toBe(false);
    const cells = (name: string) => { const r = page.querySelectorAll(".cmp tbody tr").find((x: any) => x.querySelector("th").textContent === name)!; return r.querySelectorAll("td").map((td: any) => td.textContent); };
    expect(cells("Combo damage")[2]).toBe("same");
    const before = total(page);
    $(page, '[data-slot="m3"]').click(); $(page, '[data-take="3036"]').click(); ok(page); // build B gets another item
    expect(total(page)).toBeGreaterThan(before);
    expect(cells("Combo damage").slice(0, 2)).toEqual([String(before), String(total(page))]);
    expect(cells("Combo damage")[2]).toBe(`+${total(page) - before}`);
    expect(Number(cells("Seconds to kill")[1])).toBeLessThan(Number(cells("Seconds to kill")[0]));
    const b = total(page);
    $(page, '[data-build="0"]').click(); ok(page);
    expect(total(page)).toBe(before);
    expect(cells("Combo damage").slice(0, 2)).toEqual([String(before), String(b)]);
    const again = await open(page.location.hash);
    ok(again);
    expect(text(again)).toBe(text(page));
    $(page, '[data-build="1"]').click();
    $(page, '[data-build="drop"]').click(); ok(page);
    expect(total(page)).toBe(b);
    expect($(page, "#c-cmp").hidden).toBe(true);
    for (const v of [5, "x", [], {}, { i: 3, k: "a", opt: null, x: 4 }]) ok(await open(`#/calculator?b=${btoa(JSON.stringify({ c: "Jinx", v, w: 7, f: 3 }))}`));
  });

  it("says when the target dies, and lets ability use be set by hand", async () => {
    const page = await open(HASH);
    const line = () => text(page).match(/Dead after ([0-9.]+) s|Not dead after 60 s/)![0];
    expect(line()).toMatch(/Dead after/);
    const auto = line();
    set(page, '[data-fight="W"]', 1); ok(page);
    expect(Number(line().split(" ")[2])).toBeLessThan(Number(auto.split(" ")[2]));
    expect(text(await open(page.location.hash))).toContain(line());
    set(page, '[data-fight="W"]', ""); ok(page);
    expect(line()).toBe(auto);
    set(page, '[data-target="k"]', "ally"); await page.settle(); ok(page);
    expect(text(page)).not.toMatch(/Dead after/);
    $(page, '[data-build="new"]').click(); ok(page);
  });

  it("lets go of the page when leaving", async () => {
    const page = await open(HASH);
    await page.go("#/champion/Ahri");
    ok(page);
    expect((($(page, "#view")) as any).onclick).toBe(null);
  });
});

describe("InvadeOrNot", () => {
  it("prints minutes as m:ss, carrying 60 seconds into the minute", async () => {
    const { clock } = await import("../public/invade.js");
    expect([clock(1.75), clock(5.999), clock(100 / 60), clock(25)]).toEqual(["1:45", "6:00", "1:40", "25:00"]);
  });

  it("finds the real record, the model's share and the usual opponents", async () => {
    const { realRecord, modelShare, usualOpponents } = await import("../public/invade.js");
    expect(realRecord({ vs: { 5: [10, 6] } }, null, "64", "5")).toEqual({ g: 10, w: 6 });
    expect(realRecord({ vs: { 5: [0, 0] } }, { vs: { 64: [10, 6] } }, "64", "5")).toEqual({ g: 10, w: 4 }); // B's row turned around
    expect(realRecord(null, { vs: {} }, "64", "5")).toBe(null);
    expect(modelShare([{ cells: [{ winner: 0 }, { winner: 1 }] }, { cells: [{ winner: null }, { winner: 0 }] }])).toBe(0.625); // 2.5 of 4
    expect(modelShare([])).toBe(0.5);
    // 1,000 games: at least 10 against an opponent; unknown keys and the champion itself are left out.
    const row = { games: 1000, vs: { 1: [9, 5], 2: [10, 3], 3: [50, 20], 4: [100, 50], 7: [80, 40] } };
    expect(usualOpponents(row, { 1: "A", 2: "B", 3: "C", 4: "Self" }, "Self")).toEqual([{ id: "C", g: 50, w: 20 }, { id: "B", g: 10, w: 3 }]);
    expect(usualOpponents(row, { 2: "B", 3: "C" }, "Self", 1)).toEqual([{ id: "C", g: 50, w: 20 }]);
    expect(usualOpponents(null, {}, "Self")).toEqual([]);
  });

  beforeEach(() => store(db, DATA));

  it("fights one pair of junglers at every level and head start", async () => {
    const page = await open("#/invade?a=LeeSin&b=XinZhao&u=0&c=6:0");
    ok(page);
    expect(page.querySelectorAll(".iv-table tbody tr").length).toBe(10);
    expect(page.querySelectorAll(".iv-cell").length).toBe(70);
    const when = (level: number) => page.querySelectorAll(".iv-table tbody tr").find((r) => r.querySelector("th b")?.textContent === String(level))!.querySelector(".iv-when")!;
    expect(when(6).textContent).toBe("6:10"); // measured from timelines for both
    expect(when(6).getAttribute("data-tip")).toBe("Lee Sin 6:10 · Xin Zhao 6:10");
    expect(when(2).textContent).toBe("~1:45"); // 5 games: the fixed estimate
    expect(when(2).getAttribute("data-tip")).toMatch(/Lee Sin 1:45 \(estimate\)/);
    expect(page.querySelectorAll(".iv-cell").filter((c) => / [ab] /.test(` ${c.getAttribute("class")} `)).length, page.querySelectorAll(".iv-cell").map((c) => c.getAttribute("class")).join("|")).toBeGreaterThan(60);
    expect($(page, ".iv-head").textContent).toMatch(/Lee Sin wins an even fight at .*Xin Zhao wins an even fight at/s);
    expect($(page, ".iv-detail h2").textContent).toMatch(/^Level 6 Even start · /);
    expect(page.querySelectorAll(".iv-card").length).toBe(2);
    // Lee Sin's combo from level 6, "Q W R Q W AA E AA E AA", in the order that does best against Xin Zhao's
    expect($(page, ".iv-card .iv-combo").textContent).toBe("EWREWAAQAAQAA↻");
    expect($(page, ".iv-card .iv-reorder").getAttribute("data-tip")).toBe("Reordered; usual: Q W R Q W AA E AA E AA");
    expect(page.querySelectorAll(".iv-chart path").length).toBe(2);
    // What the fight leaves out, on the side's card: nothing listed for Lee Sin or Xin Zhao.
    for (const card of page.querySelectorAll(".iv-card")) expect(card.querySelector(".iv-gaps")).toBe(null);

    $(page, 'button[data-cell="2:-3"]').click();
    expect(page.location.hash).toBe("#/invade?a=LeeSin&b=XinZhao&u=0&c=2:-3");
    expect($(page, ".iv-detail h2").textContent).toMatch(/^Level 2 Xin Zhao starts 3 s early/);
    expect($(page, ".iv-card .iv-combo").textContent).toBe("QAAAAQAAEAAEAAWW↻"); // before level 6, Q and W traded
    ok(page);

    $(page, 'button[data-ult="3"]').click();
    await page.settle();
    expect(page.location.hash).toBe("#/invade?a=LeeSin&b=XinZhao&u=3&c=2:-3");
    ok(page);

    $(page, "#iv-swap").click();
    await page.settle();
    expect(page.location.hash).toBe("#/invade?a=XinZhao&b=LeeSin&u=3&c=2:3");
    expect($(page, ".iv-detail h2").textContent).toMatch(/^Level 2 Xin Zhao starts 3 s early/);
    ok(page);
  });

  it("puts the fights next to real games, and checks the usual opponents on request", async () => {
    const page = await open("#/invade?a=LeeSin&b=XinZhao&u=0&c=6:0");
    ok(page);
    const real = $(page, ".iv-real").textContent!;
    expect(real).toMatch(/Fights won\s*\d+%/);
    expect(real).toMatch(/Real games won\s*50%\s*2 games, too few to tell/); // from Xin Zhao's row: 1 win in 2
    expect($(page, ".iv-trust .iv-check").textContent).toMatch(/Check Lee Sin against usual opponents/);
    $(page, "#iv-check").click();
    await page.settle();
    ok(page);
    const rows = page.querySelectorAll("button.iv-trow");
    expect(rows.map((r) => r.getAttribute("data-opp"))).toEqual(["Zed"]); // Ahri isn't a jungler, Lee Sin is himself
    expect(rows[0].textContent).toMatch(/Zed\s*(\d+%|No jungle games)\s*25%/); // 10 wins in 40 games
    rows[0].click();
    await page.settle();
    expect(page.location.hash).toBe("#/invade?a=LeeSin&b=Zed&u=0&c=6:0");
    expect(page.querySelectorAll("button.iv-trow").length).toBe(1); // still there for the same jungler
    ok(page);
    $(page, "#iv-swap").click();
    await page.settle();
    expect($(page, "#iv-check")).toBeTruthy(); // another jungler: ask again
    ok(page);
  });

  it("switches the conditions a jungler can arrive with, per side, kept in the address", async () => {
    // Lee Sin's own toggle: Q1 landed from range before the fight.
    const { CONDITIONS } = await import("../public/duel.js");
    const page = await open("#/invade?a=LeeSin&b=XinZhao&u=0&c=6:0");
    ok(page);
    const button = () => $(page, 'button[data-cond="a:q1"]');
    expect(button().getAttribute("aria-pressed")).toBe("false");
    expect(button().getAttribute("data-tip")).toBe(CONDITIONS.LeeSin[0].tip);
    expect(page.querySelectorAll("button[data-cond]").length).toBe(2); // and Xin Zhao's Determination
    expect($(page, 'button[data-cond="b:determination"]').getAttribute("aria-pressed")).toBe("false");
    const before = page.querySelectorAll(".iv-cell").map((c) => c.textContent).join("|");
    button().click();
    await page.settle();
    expect(page.location.hash).toBe("#/invade?a=LeeSin&b=XinZhao&u=0&c=6:0&xa=q1");
    expect(button().getAttribute("aria-pressed")).toBe("true");
    expect(page.querySelectorAll(".iv-cell").map((c) => c.textContent).join("|")).not.toBe(before); // Q1 landed changes fights
    ok(page);
    $(page, "#iv-swap").click();
    await page.settle();
    expect(page.location.hash).toBe("#/invade?a=XinZhao&b=LeeSin&u=0&c=6:0&xb=q1");
    expect($(page, 'button[data-cond="b:q1"]').getAttribute("aria-pressed")).toBe("true");
    $(page, 'button[data-cond="a:determination"]').click();
    await page.settle();
    expect(page.location.hash).toBe("#/invade?a=XinZhao&b=LeeSin&u=0&c=6:0&xa=determination&xb=q1");
    ok(await open("#/invade?a=LeeSin&b=XinZhao&xa=q1,bogus&xb=q1")); // unknown or not theirs: dropped
  });

  it("falls back to a listed jungler when the address and the default aren't listed (no Graves or Jarvan IV here)", async () => {
    const page = await open("#/invade?a=XinZhao&b=Graves&u=0&c=6:0");
    ok(page);
    expect($(page, "#iv-b option[selected]").getAttribute("value")).toBe("Aatrox"); // the first listed by name
  });

  it("switches off a condition the new one excludes (Kayn's two forms)", async () => {
    const { CONDITIONS } = await import("../public/duel.js");
    const own = CONDITIONS.LeeSin;
    CONDITIONS.LeeSin = [{ key: "one", label: "One", tip: "", excludes: ["two"], cast: ["Q"], ago: 2 }, { key: "two", label: "Two", tip: "", excludes: ["one"], cast: ["W"], ago: 2 }];
    try {
      const page = await open("#/invade?a=LeeSin&b=XinZhao&u=0&c=6:0&xa=one");
      $(page, 'button[data-cond="a:two"]').click();
      await page.settle();
      expect(page.location.hash).toBe("#/invade?a=LeeSin&b=XinZhao&u=0&c=6:0&xa=two");
      expect($(page, 'button[data-cond="a:one"]').getAttribute("aria-pressed")).toBe("false");
      ok(page);
    } finally { CONDITIONS.LeeSin = own; }
  });

  it("says when a jungler has no jungle games, and survives a bad address", async () => {
    ok(await open("#/invade?a=Nobody&b=LeeSin&u=x&c=zz"));
    const page = await open("#/invade?a=LeeSin&b=Zed");
    ok(page);
  });
});

describe("crawler page", () => {
  it("shows what the crawler is doing and stops asking once left", async () => {
    let asked = 0;
    const now = Date.now();
    override = (url) => {
      if (!url.startsWith("/api/crawler")) return undefined;
      asked++;
      return Response.json({
        now, state: "running", latestPatch: "16.23", since: now - 3_600_000, nextSaveAt: now + 600_000, sample: false,
        servers: [{ platform: "na1", ladder: 3600, due: 12, queued: 40, waiting: 500, unsaved: 321, savedAt: now - 60_000, lastMatchAt: now - 5000 }],
        regions: [{ name: "americas", calls: 64, perWindow: 80, windowSec: 120, backoffSec: 0 }],
        events: [
          { at: now - 2000, kind: "match", platform: "na1", patch: "16.23", tier: "CHALLENGER", secs: 1745, blue: [103, 222, 412, 266, 238], red: [64, 5, 145, 429, 86], blueWin: false },
          { at: now - 4000, kind: "timeline", platform: "na1", builds: 10, clears: 2 },
          { at: now - 9000, kind: "visit", platform: "na1", tier: "GRANDMASTER", queued: 3 },
        ],
        totals: { ticks: 450, calls: 18000, ingested: 2400, ignored: 30, failed: 1, clears: 200 },
      });
    };
    const page = await open("#/crawler");
    ok(page);
    expect(text(page)).toMatch(/CrawlerRunning Updates every 10 s 2,400matches counted 200jungle clears timed 18,000Riot calls 10:00until the next save 16.23patch/);
    expect(page.querySelectorAll(".cr-ev").map((e) => e.textContent.replace(/\s+/g, " ").trim())).toEqual([
      "2s agoNAMatch Challenger · 16.23 · 29:05 vs",
      "4s agoNATimeline 10 builds, 2 jungle clears",
      "9s agoNALadder visit a Grandmaster player: 3 new games queued",
    ]);
    // The winners are marked; the losers dimmed.
    expect(page.querySelectorAll(".cr-team").map((t) => t.getAttribute("class"))).toEqual(["cr-team ", "cr-team won"]);
    expect($(page, "tbody tr").textContent.replace(/\s+/g, " ").trim()).toBe("NAlast match 5s ago3,6001240500321");
    expect($(page, ".cr-rates").textContent.replace(/\s+/g, " ").trim()).toBe("Americas64 / 80");
    expect(asked).toBe(1);
    await page.go("#/calculator");
    expect(page.listeners.visibilitychange).toEqual([]); // stopped polling
  });
});

describe("header", () => {
  beforeEach(() => store(db, DATA));

  it("suggests champions and players", async () => {
    const page = await open("");
    const q = $(page, "#q"), list = $(page, "#suggest");
    const type = (s: string) => { q.value = s; q.fire("input"); };
    type("sin");
    expect(list.hidden).toBe(false);
    expect(list.children.map((li) => li.textContent)).toEqual(["Lee Sin"]);
    type("A<b>#EU");
    expect(list.textContent).toContain("A<b>#EU");
    ok(page);
    q.fire("keydown", { key: "Enter" });
    expect(page.location.hash).toBe("#/player/na1/A%3Cb%3E/EU");
    expect(list.hidden).toBe(true);
  });

  it("shows tooltips", async () => {
    const page = await open("#/champion/Ahri");
    $(page, "[data-tip]").fire("pointermove", { clientX: 5, clientY: 5 });
    expect($(page, "#tip").hidden).toBe(false);
    ok(page);
  });

  it("shows the banner that fits", async () => {
    expect($(await open(""), "#banner").textContent).toContain("Sample mode");
    (env as any).RIOT_API_KEY = "test";
    expect($(await open(""), "#banner").hidden).toBe(true);
    db.exec("INSERT INTO meta VALUES ('rejected_key', 'x')");
    const page = await open("");
    expect($(page, "#banner").textContent).toContain("Riot rejected the API key");
    ok(page);
  });

  it("warns when nothing was collected for 2 hours, whatever the cause", async () => {
    (env as any).RIOT_API_KEY = "test";
    const HOUR = 3600_000;
    const at = async (kr: number | null, euw: number | null) => {
      db.exec("DELETE FROM crawl_state");
      for (const [p, t] of [["kr", kr], ["euw1", euw]]) db.prepare("INSERT INTO crawl_state (platform, data, players, queued, saved_at, last_match_at) VALUES (?, '{}', 0, 0, ?, ?)").run(p, Date.now(), t);
      const page = await open("");
      ok(page);
      return $(page, "#banner");
    };
    expect((await at(Date.now() - 1.9 * HOUR, Date.now() - 9 * HOUR)).hidden).toBe(true); // one server is enough
    const banner = await at(Date.now() - 5 * HOUR, null);
    expect(banner.hidden).toBe(false);
    expect(banner.textContent).toMatch(/No new games.*Last match collected 5 ?h/i);
    db.exec("INSERT INTO meta VALUES ('rejected_key', 'x')");
    expect((await at(Date.now() - 5 * HOUR, null)).textContent).toContain("Riot rejected the API key"); // the known cause first
  });

  it("keeps the Riot disclaimer", async () => {
    expect($(await open(""), "footer").textContent).toContain("isn't endorsed by Riot Games");
  });
});

describe("the test page itself", () => {
  const page = () => new Page(INDEX, async () => new Response(""));
  for (const html of ["<div>", "<b></i>", "a < b", "<p><div></div></p>", "<a><a></a></a>", '<i class="a" class="b"></i>']) it(`rejects ${html}`, () => {
    expect(() => { page().querySelector("#view")!.innerHTML = html; }).toThrow(/Broken HTML/);
  });
  it("accepts normal HTML", () => {
    const v = page().querySelector("#view")!;
    v.innerHTML = '<ul class="a b"><li data-i="1">x &amp; y</li><li><img src="z"></li></ul><svg><line x1="0"/></svg>';
    expect(v.querySelector("ul.a li[data-i]")!.textContent).toBe("x & y");
    expect(v.querySelectorAll("svg line").length).toBe(1);
  });
});
