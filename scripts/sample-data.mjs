// Generates believable fake champion stats for local development (no Riot key needed).
// Pulls the real champion/item/rune lists from Data Dragon, then writes sample-data.sql.
// Usage: npm run sample   (generates the SQL and loads it into the local D1 database)
// With --old it fills champ_data instead, to try the one-time move to champ_packed (README, "Run locally").

import { writeFileSync } from "node:fs";
import { isExperienced, tierKey } from "../src/players.ts";
import { addArrays, rankedOf } from "../src/stats.ts";
import { addToPacked, emptyPacked, encodePacked } from "../src/pack.ts";

const DD = "https://ddragon.leagueoflegends.com";
const PLATFORMS = ["kr", "euw1", "na1", "eun1", "br1", "vn2"];
const MATCHES_PER_TIER = { MASTER: 500, GRANDMASTER: 700, CHALLENGER: 900 };
const JUNGLERS = new Set([
  "LeeSin", "Graves", "Kayn", "Kindred", "Khazix", "Elise", "Evelynn", "Hecarim", "JarvanIV", "Nidalee", "Nocturne",
  "Rammus", "RekSai", "Sejuani", "Shaco", "Udyr", "Vi", "Viego", "Warwick", "XinZhao", "Zac", "Ivern", "Kayn", "Lillia",
  "MasterYi", "Amumu", "Belveth", "Briar", "Diana", "Ekko", "Fiddlesticks", "Karthus", "Nunu", "Shyvana", "Skarner", "Talon",
]);

const old = process.argv.includes("--old");
let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

const get = async (path) => {
  const res = await fetch(DD + path);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
};

const [version] = await get("/api/versions.json");
const latest = version.split(".").slice(0, 2).join(".");
const [major, minor] = latest.split(".").map(Number);
const previous = minor > 1 ? `${major}.${minor - 1}` : `${major - 1}.24`;
const champs = Object.values((await get(`/cdn/${version}/data/en_US/champion.json`)).data);
const items = (await get(`/cdn/${version}/data/en_US/item.json`)).data;

const trees = await get(`/cdn/${version}/data/en_US/runesReforged.json`);

const completed = Object.entries(items)
  .filter(([, it]) => !it.into?.length && it.gold?.purchasable && it.gold.total >= 2200 && it.maps?.["11"] && !it.tags?.includes("Consumable"))
  .map(([id, it]) => ({ id: Number(id), tags: it.tags ?? [] }));
const boots = Object.entries(items)
  .filter(([, it]) => it.tags?.includes("Boots") && it.gold?.total >= 900 && it.gold.total <= 1500 && it.maps?.["11"] && it.gold?.purchasable)
  .map(([id]) => Number(id));

function rolesFor(c) {
  const t = c.tags;
  const roles = [];
  if (JUNGLERS.has(c.id)) roles.push("JUNGLE");
  if (t[0] === "Marksman") roles.push("BOTTOM");
  if (t[0] === "Support" || (t.includes("Support") && t[0] === "Tank")) roles.push("UTILITY");
  if (t[0] === "Mage" || t[0] === "Assassin") roles.push("MIDDLE");
  if (t[0] === "Fighter" || t[0] === "Tank") roles.push("TOP");
  if (!roles.length) roles.push("MIDDLE");
  return roles.slice(0, 2);
}

function itemPoolFor(c) {
  const t = c.tags;
  const want = t.includes("Marksman") ? ["CriticalStrike", "AttackSpeed"]
    : t.includes("Mage") ? ["SpellDamage"]
    : t.includes("Support") ? ["ManaRegen", "Aura", "Health"]
    : t.includes("Tank") ? ["Health", "Armor", "SpellBlock"]
    : ["Damage", "Health", "ArmorPenetration"];
  const fits = completed.filter((i) => i.tags.some((x) => want.includes(x)));
  const pool = (fits.length >= 6 ? fits : completed).map((i) => i.id);
  return pool.sort(() => rand() - 0.5).slice(0, 9);
}

const byRole = {};
for (const c of champs) {
  c.roles = rolesFor(c);
  c.items = itemPoolFor(c);
  c.ks = trees[c.key % 5].slots[0].runes.map((x) => x.id).slice(0, 3);
  c.power = 0.47 + rand() * 0.07; // base win rate
  c.pop = rand() ** 2; // popularity
  c.ban = rand() ** 4 * 0.4;
  for (const r of c.roles) (byRole[r] ??= []).push(c);
}

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const lines = [
  `DELETE FROM ${old ? "champ_data" : "champ_packed"} WHERE patch IN (${q(latest)}, ${q(previous)});`,
  `DELETE FROM summaries WHERE patch IN (${q(latest)}, ${q(previous)});`,
  `DELETE FROM lookup_cache;`,
  old ? `DELETE FROM meta WHERE key = 'champ_layout';` : `INSERT INTO meta (key, value) VALUES ('champ_layout', 'packed') ON CONFLICT(key) DO NOTHING;`,
  `INSERT INTO meta (key, value) VALUES ('latest_patch', ${q(latest)}) ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
];

const insert = (table, where, cols, text) => {
  lines.push(`INSERT INTO ${table} (${cols.map((x) => x[0]).join(", ")}, data) VALUES (${cols.map((x) => x[1]).join(", ")}, '');`);
  // SQL statements are limited to 100 KB, so long text goes in by appending pieces.
  for (let i = 0; i < text.length; i += 50_000) lines.push(`UPDATE ${table} SET data = data || ${q(text.slice(i, i + 50_000))} WHERE ${where};`);
};

for (const patch of [latest, previous]) {
 const packed = {};
 for (const platform of PLATFORMS) {
 const champData = {}, summary = { cells: {}, totals: {} };
 for (const [rank, rankMatches] of Object.entries(MATCHES_PER_TIER)) for (const group of [0, 1, 2, 3, 4, 5, 6]) {
  const tier = tierKey(rank, group), matches = Math.round(rankMatches * [0.55, 0.15, 0.08, 0.08, 0.06, 0.04, 0.04][group]);
  const bans = Object.fromEntries(champs.map((c) => [c.key, Math.round(matches * c.ban * (0.9 + rand() * 0.2))]));
  summary.ranked ??= {};
  if (!group) summary.totals[rank] = { matches: rankMatches, banMatches: matches, bans };
  for (const [role, list] of Object.entries(byRole)) {
    const weight = list.reduce((s, c) => s + c.pop + 0.02, 0);
    for (const c of list) {
      const games = Math.round((matches * 2 * (c.pop + 0.02)) / weight);
      if (games < 1) continue;
      const wr = c.power + (rand() - 0.5) * 0.03 + (group && group % 2 === 0 ? 0.03 : 0);
      const wins = Math.min(games, Math.floor(games * wr + rand()));
      const ks = {}, it = {}, vs = {};
      c.ks.forEach((k, i) => {
        const g = Math.round(games * [0.62, 0.28, 0.1][i]);
        if (g) ks[k] = [g, Math.round(g * (wr + (rand() - 0.5) * 0.04))];
      });
      c.items.forEach((id, i) => {
        const g = Math.round(games * Math.max(0.05, 0.85 - i * 0.1) * (0.8 + rand() * 0.2));
        if (g) it[id] = [g, Math.round(g * (wr + 0.02 + (rand() - 0.5) * 0.06))];
      });
      const b = boots[Math.floor(rand() * boots.length)];
      if (b) it[b] = [Math.round(games * 0.8), Math.round(games * 0.8 * wr)];
      for (const o of list) {
        if (o === c) continue;
        const g = Math.round((games * (o.pop + 0.02)) / weight);
        if (g) vs[o.key] = [g, Math.min(g, Math.max(0, Math.round(g * (wr + (c.power - o.power) + (rand() - 0.5) * 0.08))))];
      }
      const split = (shares, rates) => Object.fromEntries(
        Object.entries(shares).map(([k, s]) => [k, [Math.round(games * s), Math.round(games * s * wr * (rates?.[k] ?? 1))]]).filter(([, [g]]) => g));
      const sp = split(role === "JUNGLE" ? { "4-11": 0.9, "6-11": 0.1 } : { "4-14": 0.6, "4-12": 0.3, "4-7": 0.1 });
      const sub = split({ 8000: 0.2, 8100: 0.3, 8200: 0.2, 8300: 0.2, 8400: 0.1 });
      const len = split({ 0: 0.25, 25: 0.3, 30: 0.27, 35: 0.18 }, { 0: 0.9 + c.power * 0.2, 35: 1.1 - c.power * 0.2 });
      const side = split({ 100: 0.5, 200: 0.5 }, { 100: 1.02, 200: 0.98 });
      const support = role === "UTILITY";
      const mage = c.tags.includes("Mage");
      const mins = 28 + rand() * 3;
      const per = (x) => Math.round(games * x);
      const dpm = (support ? 320 : 600) + rand() * 250;
      const kills = support ? 2 + rand() * 2 : 5 + rand() * 4;
      const m = {
        m_games: games, secs: per(mins * 60), kills: per(kills), deaths: per(4.5 + rand() * 2), assists: per(support ? 12 + rand() * 4 : 5 + rand() * 4),
        cs: per(mins * (support ? 1.2 : role === "JUNGLE" ? 5.8 : 6.5 + rand() * 1.2)), gold: per(mins * (support ? 290 : 390 + rand() * 50)),
        dmg: per(mins * dpm), taken: per(mins * (600 + rand() * 500)), vision: per(mins * (support ? 2.2 : 0.7 + rand() * 0.3)),
        team_kills: per(27 + rand() * 4), team_dmg: per(mins * 3200), first_blood: per(0.15 + rand() * 0.15),
        opp_games: games, gold_diff: per((wr - 0.5) * 12000 + (rand() - 0.5) * 300),
        phys: per(mins * dpm * (mage ? 0.1 : 0.8)), magic: per(mins * dpm * (mage ? 0.85 : 0.12)), true_dmg: per(mins * dpm * (mage ? 0.05 : 0.08)),
        objectives: per(mins * (support ? 60 : 300 + rand() * 200)), buildings: per(mins * (support ? 20 : 120)),
        mitigated: per(mins * (400 + rand() * 600)), ally_heal: per(mins * (support ? 150 + rand() * 200 : 5)), cc: per(mins * (0.3 + rand())),
        games10: games, cs10: per(support ? 12 : role === "JUNGLE" ? 62 : 74), jg10: per(role === "JUNGLE" ? 56 + rand() * 12 : 0.5),
        diff10_games: games, cs10_diff: per((rand() - 0.5) * 6),
        own_jg: per(role === "JUNGLE" ? mins * 4.6 : 2), enemy_jg: per(role === "JUNGLE" ? 8 + rand() * 10 : 1), scuttles: per(role === "JUNGLE" ? 2 + rand() * 2 : 0.2),
      };
      // Builds, skill orders and runes: random walks weighted towards each champion's favourites.
      const pg = {}, rn = {}, sh = {}, st = {}, path = {}, cmp = {}, bt = {}, mx = {}, lv = {}, tm = {}, tk = {}, bs = {}, bx = {}, bl = {};
      const add = (rec, k, win) => { const p = (rec[k] ??= [0, 0]); p[0]++; if (win) p[1]++; };
      const lean = (list) => list[Math.floor(rand() ** 2.2 * list.length)];
      for (let i = 0; i < Math.min(150, Math.ceil(games * 0.4)); i++) {
        const win = rand() < wr;
        const prefix = [];
        const len = 2 + Math.floor(rand() * 5);
        const picks = [];
        while (picks.length < len && picks.length < c.items.length) {
          const id = picks.length === 1 && rand() < 0.6 && b ? b : lean(c.items);
          if (!picks.includes(id)) picks.push(id);
        }
                add(st, role === "JUNGLE" ? "1101-2003" : rand() < 0.7 ? "1055-2003" : "1054-2003", win);
        // Each keystone leans towards its own secondary tree, spells and max order.
        const t1 = trees[c.key % 5], t2 = trees[(c.key % 5 + (rand() < 0.7 ? 2 : 3)) % 5];
        const primary = t1.slots.map((x) => lean(x.runes).id), build = `${primary[0]}-${t2.id}`;
        const orders = ["QEW", "QWE", "EQW"], order = lean(orders.map((_, x) => orders[(x + primary[0]) % 3]));
        add(mx, order, win);
        add(bx, `${build}|${order}`, win);
        const levels = (order + order[0] + order[0] + "R" + order[0] + order[1] + order[0] + order[1] + "R" + order[1] + order[1] + order[2] + order[2] + "R" + order[2] + order[2]).slice(0, 11 + Math.floor(rand() * 8));
        [...levels].forEach((x, l) => { add(lv, `${l + 1}${x}`, win); add(bl, `${build}|${l + 1}${x}`, win); });
        const pair = lean(Object.keys(sp).sort((x, y) => (Number(x.split("-")[1]) * primary[0]) % 7 - (Number(y.split("-")[1]) * primary[0]) % 7));
        if (pair) add(bs, `${build}|${pair}`, win);
        // Each keystone leans towards its own items.
        const shift = primary[0] % c.items.length;
        for (const id of picks) {
          prefix.push(c.items.includes(id) ? c.items[(c.items.indexOf(id) + shift) % c.items.length] : id);
          add(path, `${primary[0]}|${prefix.join(">")}`, win);
          const t = (tm[`${prefix.length}|${prefix[prefix.length - 1]}`] ??= [0, 0]);
          t[0] += Math.round((boots.includes(prefix[prefix.length - 1]) ? 7.5 : 10) * 60 + (prefix.length - 1) * 390 + (rand() - 0.5) * 240); t[1]++;
          const done = prefix[prefix.length - 1], parts = [...(items[done].from ?? [])], n = prefix.filter((x) => !boots.includes(x)).length;
          if (rand() < 0.3) parts.reverse();
          if (rand() < 0.2) parts.pop();
          if (!boots.includes(done) && n <= 3) add(cmp, `${n}|${done}|${parts.join(">")}`, win);
        }
        add(tk, "n", win);
        add(tk, "0|3340", win);
        const sw = rand();
        add(tk, sw < (role === "UTILITY" || role === "JUNGLE" ? 0.85 : 0.35) ? `3364|${role === "UTILITY" ? 4 + 2 * Math.floor(rand() * 2) : 6 + 2 * Math.floor(rand() * 4)}` : sw < 0.75 ? `3363|${10 + 2 * Math.floor(rand() * 5)}` : "no", win);
        add(bt, `${primary[0]}|n`, win);
        if (rand() < 0.9) add(bt, `${primary[0]}|1|0|${2 + 2 * Math.floor(rand() * 3)}`, win);
        const at = prefix.findIndex((x) => boots.includes(x));
        add(bt, at < 0 ? `${primary[0]}|no` : `${primary[0]}|2|${at}|${8 + at * 6 + 2 * Math.floor(rand() * 2)}`, win);
        const secondary = [t2.slots[1], t2.slots[3]].map((x) => lean(x.runes).id).sort((x, y) => x - y);
        add(pg, `${primary.join("-")}|${secondary.join("-")}`, win);
        for (const x of [...primary, ...secondary]) add(rn, x, win);
        [lean([5008, 5005, 5007]), lean([5008, 5010, 5001]), lean([5011, 5013, 5001])].forEach((x, k) => add(sh, `${k}:${x}`, win));
      }
      const jp = {};
      if (role === "JUNGLE") {
        for (let i = 0; i < Math.min(150, Math.ceil(games * 0.4)); i++) {
          const x = rand(), start = x < 0.62 ? "red" : x < 0.94 ? "blue" : x < 0.97 ? "enemy" : "other";
          const y = rand();
          add(jp, `${start}|${y < 0.55 ? "full" : y < 0.67 ? "recall3" : y < 0.74 ? "recall6" : y < 0.84 ? "fight3" : y < 0.93 ? "fight6" : y < 0.97 && start !== "enemy" ? "invade" : "other"}`, rand() < wr);
        }
      }
      // When each level is reached; few games last to the late ones.
      const lm = {};
      for (let l = 2; l <= 18; l++) {
        const n = Math.max(1, Math.round(games * 0.4 * Math.min(1, (19 - l) / 6)));
        lm[l] = [Math.round(n * (62 + 38 * (l - 1) ** 1.33) * (support ? 1.25 : 1)), n];
      }
      const clr = {};
      if (role === "JUNGLE") {
        const base = 170 + Math.round(c.power * 100 - 47);
        const measured = Math.min(120, Math.round(games * 0.2));
        for (let i = 0; i < measured; i++) {
          const start = rand() < 0.5 ? "red" : rand() < 0.95 ? "blue" : "other";
          const sec = base + Math.floor((rand() + rand()) * 14) + (start === "blue" ? 2 : 0);
          const k = `${sec}|${start}|${rand() < 0.5 ? 100 : 200}`;
          const p = (clr[k] ??= [0, 0]);
          p[0]++;
          if (rand() < wr) p[1]++;
          const t = ((summary.clears ??= {})[`${c.key}|${tier}`] ??= [0, 999, 0]);
          t[0]++; t[1] = Math.min(t[1], sec); t[2] += sec;
        }
      }
      // The same per-game numbers for each keystone, a little stronger or weaker.
      const km = {};
      for (const [k, [g]] of Object.entries(ks)) {
        const f = 0.85 + rand() * 0.3;
        for (const name of ["secs", "dmg", "taken", "mitigated", "gold", "cs", "kills", "deaths", "assists", "ally_heal"]) {
          const per = m[name] / Math.max(1, m.m_games);
          km[`${k}|${name}`] = [Math.round(per * g * (name === "secs" ? 1 : name === "deaths" ? 2 - f : f)), g];
        }
      }
      // What timelines add per 3-minute window: a slow start, then faster, a little noisy. Fewer games reach late windows.
      const rt = {};
      const timed = Math.max(1, Math.round(games * 0.3)), gameMin = m.secs / 60 || 1;
      for (let w = 0; w < 12; w++) {
        const n = Math.round(timed * Math.min(1, Math.max(0, (40 - 3 * w) / 20)));
        if (!n) continue;
        const shape = Math.min(1.35, 0.35 + w * 0.13) * (0.9 + rand() * 0.2);
        for (const [key, name] of [["g", "gold"], ["c", "cs"], ["d", "dmg"], ["t", "taken"], ["x", "cc"]]) {
          const per = m[name] / gameMin * (key === "g" ? 1 : key === "c" ? 1.05 : shape) * (key === "g" ? Math.max(0.55, Math.min(1.3, 0.6 + w * 0.08)) : 1);
          rt[`${key}|${w * 3}`] = [Math.round(per * 3 * n * (key === "x" ? 1000 : 1)), n];
        }
      }
      (champData[c.key] ??= {})[`${role}|${tier}`] = { g: games, w: wins, m: Object.values(m), d: { ks, it, vs, sp, sub, len, side, clr, pg, rn, sh, st, path, cmp, bt, mx, lv, jp, km, rt, tm, tk, lm, bs, bx, bl } };
      summary.cells[`${c.key}|${role}|${tier}`] = [games, wins, ...Object.values(m).slice(0, 15), m.cc, m.secs];
      const all = `${c.key}|${role}|${rank}`;
      for (const k of [all, ...(isExperienced(group) ? [`${all}:x`] : [])]) summary.ranked[k] = addArrays(summary.ranked[k] ?? [], rankedOf(role, { m }));
    }
  }
 }
 const at = `patch = ${q(patch)} AND platform = ${q(platform)}`;
 for (const [key, data] of Object.entries(champData)) {
   if (old) insert("champ_data", `${at} AND champ = ${key}`, [["patch", q(patch)], ["champ", key], ["platform", q(platform)]], JSON.stringify(data));
   else addToPacked((packed[key] ??= emptyPacked()), platform, data);
 }
 insert("summaries", at, [["patch", q(patch)], ["platform", q(platform)], ["matches", Object.values(MATCHES_PER_TIER).reduce((a, b) => a + b)]], JSON.stringify(summary));
 }
 for (const [key, p] of Object.entries(packed)) {
   insert("champ_packed", `patch = ${q(patch)} AND champ = ${key}`, [["patch", q(patch)], ["champ", key]], await encodePacked(p));
 }
}

writeFileSync("sample-data.sql", lines.join("\n") + "\n");
console.log(`Wrote sample-data.sql: patches ${latest} and ${previous}, ${champs.length} champions, ${lines.length} statements`);
