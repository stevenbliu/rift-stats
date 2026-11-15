// Generates believable fake champion stats for local development (no Riot key needed).
// Pulls the real champion/item/rune lists from Data Dragon, then writes sample-data.sql.
// Usage: npm run sample   (generates the SQL and loads it into the local D1 database)

import { writeFileSync } from "node:fs";

const DD = "https://ddragon.leagueoflegends.com";
const TIERS = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"];
const MATCHES_PER_TIER = { MASTER: 1500, GRANDMASTER: 700, CHALLENGER: 400 };
const KEYSTONES = [8005, 8008, 8021, 8010, 8112, 9923, 8128, 8214, 8229, 8230, 8437, 8439, 8465, 8351, 8360, 8369];
const JUNGLERS = new Set([
  "LeeSin", "Graves", "Kayn", "Kindred", "Khazix", "Elise", "Evelynn", "Hecarim", "JarvanIV", "Nidalee", "Nocturne",
  "Rammus", "RekSai", "Sejuani", "Shaco", "Udyr", "Vi", "Viego", "Warwick", "XinZhao", "Zac", "Ivern", "Kayn", "Lillia",
  "MasterYi", "Amumu", "Belveth", "Briar", "Diana", "Ekko", "Fiddlesticks", "Karthus", "Nunu", "Shyvana", "Skarner", "Talon",
]);

let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

const get = async (path) => {
  const res = await fetch(DD + path);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
};

const [version] = await get("/api/versions.json");
const patch = version.split(".").slice(0, 2).join(".");
const champs = Object.values((await get(`/cdn/${version}/data/en_US/champion.json`)).data);
const items = (await get(`/cdn/${version}/data/en_US/item.json`)).data;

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
  c.ks = [...KEYSTONES].sort(() => rand() - 0.5).slice(0, 3);
  c.power = 0.47 + rand() * 0.07; // base win rate
  c.pop = rand() ** 2; // popularity
  for (const r of c.roles) (byRole[r] ??= []).push(c);
}

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const lines = [
  `DELETE FROM champ_stats WHERE patch = ${q(patch)};`,
  `DELETE FROM patch_totals WHERE patch = ${q(patch)};`,
  `DELETE FROM lookup_cache;`,
  `INSERT INTO meta (key, value) VALUES ('latest_patch', ${q(patch)}) ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
];

for (const tier of TIERS) {
  const matches = MATCHES_PER_TIER[tier] ?? 4000;
  lines.push(`INSERT INTO patch_totals (patch, tier, matches) VALUES (${q(patch)}, ${q(tier)}, ${matches});`);
  for (const [role, list] of Object.entries(byRole)) {
    const weight = list.reduce((s, c) => s + c.pop + 0.02, 0);
    for (const c of list) {
      const games = Math.round((matches * 2 * (c.pop + 0.02)) / weight);
      if (games < 1) continue;
      const wr = c.power + (rand() - 0.5) * 0.03;
      const wins = Math.round(games * wr);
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
      lines.push(
        `INSERT INTO champ_stats (patch, tier, champ, role, games, wins, detail) VALUES (${q(patch)}, ${q(tier)}, ${c.key}, ${q(role)}, ${games}, ${wins}, ${q(JSON.stringify({ ks, it, vs }))});`,
      );
    }
  }
}

writeFileSync("sample-data.sql", lines.join("\n") + "\n");
console.log(`Wrote sample-data.sql: patch ${patch}, ${champs.length} champions, ${lines.length} statements`);
