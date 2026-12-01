// What changed in public/data/ since the last commit, as Markdown: the text of the daily update's pull request.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { formulaText } from "../public/engine.js";
import { ITEM_RULES, RUNE_RULES } from "../public/effects.js";
import { LABELS } from "../public/labels.js";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64e6, stdio: ["ignore", "pipe", "ignore"] });
const now = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null);
const before = (f) => { try { return JSON.parse(git("show", `HEAD:${f}`)); } catch { return null; } };
const show = (v) => (v === undefined || v === null ? "nothing" : typeof v === "object" && "e" in v ? formulaText(v.e, { scale: v.pct ? 100 : v.x ?? 1, percent: !!v.pct }) : Array.isArray(v) && typeof v[0] === "string" ? formulaText(v) : typeof v === "object" ? JSON.stringify(v) : String(v));
const cell = (s) => s.replace(/\|/g, "\\|").replace(/@/g, "").slice(0, 160); // a bare @name would notify someone on GitHub

/** Values that differ between two objects, one level deep. */
function differences(a = {}, b = {}) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => [k, a[k], b[k]]);
}

const rows = [], words = [];
const add = (what, name, a, b) => rows.push(`| ${cell(what)} | ${cell(name)} | ${cell(show(a))} | ${cell(show(b))} |`);
const gone = (what, a, b) => (a && b ? false : rows.push(`| ${cell(what)} | | ${a ? "existed" : "new"} | ${b ? "" : "removed"} |`) > 0);

const files = git("diff", "--name-only", "HEAD", "--", "public/data").split("\n").concat(git("ls-files", "--others", "--exclude-standard", "public/data").split("\n")).filter(Boolean);
for (const f of files.filter((x) => x.includes("/champions/"))) {
  const a = before(f), b = now(f), name = (b ?? a).name;
  if (gone(name, a, b)) continue;
  for (const [k, x, y] of differences(a.stats, b.stats)) add(name, `base ${k}`, x, y);
  const key = (list) => Object.fromEntries(list.map((s, i) => [`${s.slot}${list.slice(0, i).filter((t) => t.slot === s.slot).length || ""}`, s]));
  const A = key(a.abilities), B = key(b.abilities);
  for (const slot of new Set([...Object.keys(A), ...Object.keys(B)])) {
    const what = `${name} ${slot}`;
    if (gone(what, A[slot], B[slot])) continue;
    for (const [k, x, y] of differences(A[slot].nums, B[slot].nums)) add(what, k, x, y);
    for (const k of ["cd", "cost"]) if (JSON.stringify(A[slot][k]) !== JSON.stringify(B[slot][k])) add(what, k, A[slot][k]?.join("/"), B[slot][k]?.join("/"));
    if (A[slot].text !== B[slot].text) words.push(`${what}: ability text${LABELS[b.id]?.[slot[0]] ? " (**check `public/labels.js`**)" : ""}`);
  }
}
const runesOf = (d) => Object.fromEntries((d?.trees ?? []).flatMap((t) => t.slots.flat()).map((r) => [r.id, r]));
for (const [f, rules, pick] of [["items", ITEM_RULES, (d) => d ?? {}], ["runes", RUNE_RULES, runesOf]]) {
  const A = pick(before(`public/data/${f}.json`)), B = pick(now(`public/data/${f}.json`));
  for (const id of new Set([...Object.keys(A), ...Object.keys(B)])) {
    const a = A[id], b = B[id], name = (b ?? a).name;
    if (gone(`${name} (${id})`, a, b)) { if (b) words.push(`${name}: new, decide whether it needs a rule`); continue; }
    if (a.gold !== b.gold) add(name, "gold", a.gold, b.gold);
    for (const part of ["stats", "vals", "calc"]) for (const [k, x, y] of differences(a[part], b[part])) add(name, k, x, y);
    if (a.text !== b.text) words.push(`${name}: text${rules[id] ? " (**has a rule: check `public/effects.js`**)" : ""}`);
  }
}
const M = (d) => Object.fromEntries((d ?? []).map((m) => [m.id, m]));
const MA = M(before("public/data/monsters.json")), MB = M(now("public/data/monsters.json"));
for (const id of new Set([...Object.keys(MA), ...Object.keys(MB)])) if (!gone(id, MA[id], MB[id])) for (const [k, x, y] of differences(MA[id], MB[id])) add(MB[id].name, k, x, y);

const was = before("public/data/version.json"), is = now("public/data/version.json");
console.log(`Game version ${was?.game ?? "none"} → ${is.game}. Merging this publishes it.\n`);
if (words.length) console.log(`### Wording that changed\nThe checks fail until \`test/rule-texts.txt\` is updated (\`npx vitest run test/engine.test.ts -u\`). Check each first.\n${words.slice(0, 100).map((w) => `- ${w}`).join("\n")}\n`);
console.log(rows.length ? `### Numbers\n| What | Number | Before | After |\n| --- | --- | --- | --- |\n${rows.slice(0, 250).join("\n")}` : "No numbers changed.");
if (rows.length > 250) console.log(`\n…and ${rows.length - 250} more.`);
