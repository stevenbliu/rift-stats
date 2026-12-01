// Builds public/data/ for the ability panels and the calculator, from CommunityDragon's copy of the game files and
// Riot's Data Dragon. Run with: npm run game-data   (--cache <dir> keeps downloads, --if-new stops when the version is the same)
// Writes nothing unless everything was read and enough of the numbers in the ability texts could be resolved.

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const CD = "https://raw.communitydragon.org/latest";
const DD = "https://ddragon.leagueoflegends.com";
const OUT = new URL("../public/data/", import.meta.url);
const MIN_COVERAGE = 0.97; // of the damage, healing and shield numbers in ability texts
const cacheDir = process.argv.includes("--cache") ? process.argv[process.argv.indexOf("--cache") + 1] : null;

async function get(url, { optional = false } = {}) {
  const file = cacheDir && join(cacheDir, url.replace(/[^a-z0-9.]+/gi, "_"));
  if (file && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url).catch((e) => ({ ok: false, status: e.message }));
    if (res.ok) {
      const text = await res.text();
      if (file) { mkdirSync(cacheDir, { recursive: true }); writeFileSync(file, text); }
      return JSON.parse(text);
    }
    if (optional && res.status === 404) return null;
    if (attempt === 4) throw new Error(`${url}: ${res.status}`);
    await new Promise((r) => setTimeout(r, attempt * 1500));
  }
}

const bin = (path, o) => get(`${CD}/game/${path}.bin.json`, o);
const round = (x) => (typeof x === "number" ? Number(x.toPrecision(6)) : x);
const low = (s) => String(s ?? "").toLowerCase();
/** The game's files sometimes give a name's hash instead (32-bit FNV-1a). */
const hash = (s) => { let h = 0x811c9dc5; for (const c of low(s)) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193); return `{${(h >>> 0).toString(16).padStart(8, "0")}}`; };
const named = (a, b) => low(a) === low(b) || (low(b).startsWith("{") && hash(a) === low(b)) || (low(a).startsWith("{") && hash(b) === low(a));

// ---------- what the game version is ----------

const meta = await get(`${CD}/content-metadata.json`);
const gameVersion = meta.version.split("+")[0]; // "16.23.735.4938"
const patch = gameVersion.split(".").slice(0, 2).join(".");
if (process.argv.includes("--if-new") && existsSync(new URL("version.json", OUT)) && JSON.parse(readFileSync(new URL("version.json", OUT), "utf8")).game === gameVersion) {
  console.log(`Still ${gameVersion}.`);
  process.exit(0);
}
const versions = await get(`${DD}/api/versions.json`);
const ddVersion = versions.find((v) => v.startsWith(`${patch}.`)) ?? versions[0];
const [full, ddItems, ddRunes, strings, itemBin, perkBin] = await Promise.all([
  get(`${DD}/cdn/${ddVersion}/data/en_US/championFull.json`),
  get(`${DD}/cdn/${ddVersion}/data/en_US/item.json`),
  get(`${DD}/cdn/${ddVersion}/data/en_US/runesReforged.json`),
  get(`${CD}/game/en_us/data/menu/en_us/lol.stringtable.json`),
  bin("items.cdtb"),
  bin("perks.cdtb"),
]);
const entries = strings.entries ?? strings;
const str = (key) => entries[low(key)];

// ---------- formulas ----------
// A formula becomes a small tree that public/engine.js evaluates:
//   number                          itself
//   ["rank", v1, v2, ...]           by ability rank
//   ["stat", stat, of, coefficient] of: "total", "base", "bonus", or "target" for the target's
//   ["lerp", from, to, curve]       by champion level 1 to 18; curve 1 follows the uneven growth of champion stats
//   ["level", start, step, [level, newStep, once], ...]   ["levels", v1, v2, ...]
//   ["+", ...] ["*", ...] ["clamp", min, max, x] ["haste"] ["mana", coefficient, of]
//   ["stacks", buff, coefficient]   a counter the game keeps (Nasus Q, Veigar, ...)
//   ["if", "buff", name, then, else] ["if", "melee"|"low", ...] ["epics", coefficient]   finished items owned

const STATS = {
  0: "ap", 1: "armor", 2: "ad", 4: "as", 5: "asPercent", 6: "mr", 7: "ms", 8: "crit", 9: "critDamage", 10: "haste", 11: "cdr", 12: "hp", 13: "currentHp", 14: "currentHp", 15: "missingHp",
  16: "lifesteal", 18: "omnivamp", 29: "lethality", 30: "magicPen", 31: "range",
};
const unknown = new Map(); // formula pieces this script doesn't understand, with how often
const note = (what) => { unknown.set(what, (unknown.get(what) ?? 0) + 1); return null; };

/** Where a formula's names are looked up. */
class Scope {
  constructor(owner, spells, rankCount) { this.owner = owner; this.spells = spells; this.ranks = rankCount; }

  values(name, from = null) {
    for (const s of from ? [from] : [this.owner, ...this.spells]) {
      const d = (s?.DataValues ?? s?.mDataValues ?? []).find((x) => named(x.mName ?? x.name, name));
      if (!d) continue;
      if (d.mValue !== undefined) return round(d.mValue);
      const v = (d.mValues ?? d.values ?? []).map(round);
      if (v.length) return this.byRank(v.slice(1));
    }
    return null;
  }
  effect(i, from = this.owner) {
    const v = from?.mEffectAmount?.[i - 1];
    if (typeof v === "number") return round(v);
    return v?.value ? this.byRank(v.value.slice(1).map(round)) : null;
  }
  byRank(v) {
    const some = v.slice(0, this.ranks);
    if (!some.length) return null;
    return some.every((x) => x === some[0]) ? some[0] : ["rank", ...some];
  }
  formula(name) {
    for (const s of [this.owner, ...this.spells]) {
      const hit = Object.entries(s?.mSpellCalculations ?? s?.mItemCalculations ?? {}).find(([k]) => named(k, name));
      if (hit) return { calc: hit[1], scope: s === this.owner ? this : new Scope(s, this.spells, this.ranks) };
    }
    return null;
  }

  /** { e, pct, prec } for a name in a text, or null. */
  named(name, depth = 0) {
    if (depth > 8) return null;
    const f = this.formula(name);
    if (f) {
      const e = f.scope.calculation(f.calc, depth + 1);
      return e === null ? null : { e, ...(f.calc.mDisplayAsPercent && { pct: 1 }) };
    }
    const v = this.values(name);
    if (v !== null) return { e: v };
    const effect = /^e(?:ffect)?(\d+)(?:amount)?$/i.exec(name);
    if (effect) {
      const x = this.effect(Number(effect[1]));
      if (x !== null) return { e: x };
    }
    return null;
  }

  calculation(c, depth = 0) {
    if (depth > 8) return null;
    switch (c.__type) {
      case "GameCalculation": {
        const parts = (c.mFormulaParts ?? []).map((p) => this.part(p, depth));
        return this.times(sum(parts), c.mMultiplier, depth);
      }
      case "GameCalculationModified": {
        const f = this.formula(c.mModifiedGameCalculation);
        if (!f) return note("missing modified formula");
        let e = f.scope.calculation(f.calc, depth + 1);
        if (c.mOverrideSpellLevel) e = atRank(e, c.mOverrideSpellLevel);
        return this.times(e, c.mMultiplier, depth);
      }
      case "GameCalculationConditional": {
        const yes = this.named(c.mConditionalGameCalculation, depth + 1)?.e ?? null;
        const no = c.mDefaultGameCalculation ? this.named(c.mDefaultGameCalculation, depth + 1)?.e ?? null : 0;
        if (yes === null || no === null) return null;
        const req = c.mConditionalCalculationRequirements ?? {};
        if (req.__type === "IsRangedCastRequirement") return ["if", "melee", "", no, yes];
        if (req.__type === "HasBuffCastRequirement") return req.mInvertResult ? ["if", "buff", req.mBuffName, no, yes] : ["if", "buff", req.mBuffName, yes, no];
        if (/Health/.test(req.__type) || req.__type === "HasAllSubRequirementsCastRequirement") return ["if", "low", "", yes, no];
        return note(`condition ${req.__type}`);
      }
      case "{e9a3c91d}": { // another value for ranged champions
        const e = sum((c.mFormulaParts ?? []).map((p) => this.part(p, depth)));
        const r = this.times(e, c.mRangedMultiplier, depth);
        return e === null || r === null ? null : ["if", "melee", "", e, r];
      }
      default: return note(c.__type);
    }
  }
  times(e, multiplier, depth) {
    if (!multiplier || e === null) return e;
    const m = this.part(multiplier, depth);
    return m === null ? null : product([e, m]);
  }

  part(p, depth = 0) {
    const stat = (coefficient) => {
      const name = STATS[p.mStat ?? 0];
      if (!name) return note(`stat ${p.mStat}`);
      return coefficient === null ? null : ["stat", name, p["{a8cb9c14}"] ? "target" : ["total", "base", "bonus"][p.mStatFormula ?? 0] ?? "total", coefficient];
    };
    switch (p.__type) {
      case "NumberCalculationPart": return round(p.mNumber ?? 0);
      case "NamedDataValueCalculationPart": return this.values(p.mDataValue) ?? note(`value ${p.mDataValue}`);
      case "EffectValueCalculationPart": return this.effect(p.mEffectIndex) ?? note("effect value");
      case "StatByCoefficientCalculationPart": return stat(round(p.mCoefficient ?? 1));
      case "StatByNamedDataValueCalculationPart": return stat(this.values(p.mDataValue) ?? note(`value ${p.mDataValue}`));
      case "StatBySubPartCalculationPart": return stat(this.part(p.mSubpart, depth));
      case "{1d452085}": case "{9e9e2e5c}": { // a value of another spell
        const path = low(p["{a519b194}"] ?? p.SourceObject).split("/").pop();
        const other = this.spells.find((s) => low(s.__name) === path);
        const v = other ? this.values(p.DataValue, other) : null;
        if (v === null) return note(`value of ${path}`);
        return p.__type === "{1d452085}" ? stat(v) : v;
      }
      case "SumOfSubPartsCalculationPart": return sum(p.mSubparts.map((x) => this.part(x, depth)));
      case "ProductOfSubPartsCalculationPart": return product([this.part(p.mPart1, depth), this.part(p.mPart2, depth)]);
      case "ClampSubPartsCalculationPart": {
        const x = sum(p.mSubparts.map((y) => this.part(y, depth)));
        return x === null ? null : ["clamp", round(p.mFloor ?? null), round(p.mCeiling ?? null), x];
      }
      case "ByCharLevelInterpolationCalculationPart": return ["lerp", round(p.mStartValue ?? 0), round(p.mEndValue ?? 0), p.mScaleByStatProgressionMultiplier ? 1 : 0];
      case "{ee18a47b}": {
        const [a, b] = [this.values(p.StartDataValue), this.values(p.EndDataValue)];
        return typeof a === "number" && typeof b === "number" ? ["lerp", a, b, 0] : note("named level range");
      }
      case "{b22609db}": {
        const [a, b] = [this.values(p["{91d404a5}"]), this.values(p["{b2cd0eb0}"])];
        return typeof a === "number" && typeof b === "number" ? ["level", a, b] : note("named level steps");
      }
      case "{4ce08984}": {
        const v = (name) => { const x = name ? this.values(name) : 0; return typeof x === "number" ? x : 0; };
        return ["level", v(p["{91d404a5}"]), v(p["{bbd778a2}"]), ...(p["{9823b29a}"] ?? []).map((b) => [b.level, v(b["{b0d8b2ac}"]), v(b["{ae9b464d}"])])];
      }
      case "ByCharLevelBreakpointsCalculationPart":
        return ["level", round(p.mLevel1Value ?? 0), round(p.mInitialBonusPerLevel ?? 0),
          ...(p.mBreakpoints ?? []).filter((b) => (b.mLevel ?? 1) <= 30).map((b) => [b.mLevel ?? 1, b.mBonusPerLevelAtAndAfter === undefined ? null : round(b.mBonusPerLevelAtAndAfter), round(b.mAdditionalBonusAtThisLevel ?? 0)])];
      case "ByCharLevelFormulaCalculationPart": return ["levels", ...(p.values ?? p.mValues).slice(1, 21).map(round)]; // the first is level 0
      case "{f3cbe7b2}": return this.named(p.mSpellCalculationKey, depth + 1)?.e ?? note("missing formula");
      case "BuffCounterByCoefficientCalculationPart": return ["stacks", p.mBuffName, round(p.mCoefficient ?? 1)];
      case "BuffCounterByNamedDataValueCalculationPart": { const v = this.values(p.mDataValue); return v === null ? note("stack value") : ["stacks", p.mBuffName, v]; }
      case "PercentageOfBuffNameElapsed": return ["stacks", p.buffName, round(p.Coefficient ?? 1)];
      case "CooldownMultiplierCalculationPart": return ["haste"];
      case "AbilityResourceByCoefficientCalculationPart": return ["mana", round(p.mCoefficient ?? 1), ["total", "base", "bonus"][p.mStatFormula ?? 0] ?? "total"];
      case "ByItemEpicnessCountCalculationPart": return ["epics", round(p.Coefficient ?? 1)];
      default: return note(p.__type);
    }
  }
}

function sum(parts) {
  if (parts.includes(null)) return null;
  const n = parts.filter((x) => typeof x === "number").reduce((a, b) => a + b, 0);
  const rest = parts.filter((x) => typeof x !== "number");
  const all = [...(n || !rest.length ? [round(n)] : []), ...rest];
  return all.length === 1 ? all[0] : ["+", ...all];
}
function product(parts) {
  if (parts.includes(null)) return null;
  const n = parts.filter((x) => typeof x === "number").reduce((a, b) => a * b, 1);
  const rest = parts.filter((x) => typeof x !== "number");
  if (n === 0) return 0;
  const all = [...(n !== 1 || !rest.length ? [round(n)] : []), ...rest];
  return all.length === 1 ? all[0] : ["*", ...all];
}
function atRank(e, rank) {
  if (!Array.isArray(e)) return e;
  if (e[0] === "rank") return e[Math.min(rank, e.length - 1)];
  return e.map((x) => atRank(x, rank));
}

// ---------- texts ----------

const KEEP_TAGS = /^(physicalDamage|magicDamage|trueDamage|healing|shield|speed|status|spellName|keywordMajor|keywordStealth|spellActive|spellPassive|recast|attackSpeed|armorPen|scale\w+|toggle|charge|release|evolve|keyword|attention|passive|active|OnHit|lifeSteal|rules|li|br|b|u)$/i;

/** A text as saved: game tags that carry meaning, "@number@" tokens, everything else resolved or dropped. */
function clean(text, depth = 0) {
  if (!text) return "";
  let t = text
    .replace(/\{\{\s*gamemodeinteger\s*\}\}|@GameModeInteger@/gi, "1")
    .replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, key) => reference(key, depth))
    .replace(/%i:\w+%/g, "").replace(/@SpellModifier\w*Append@/gi, "").replace(/\s*\[@[^@]*Hotkey@\]/g, "").replace(/&nbsp;/g, " ");
  t = t.replace(/<(\/?)(\w+)[^>]*>/g, (_, close, tag) => (KEEP_TAGS.test(tag) ? `<${close}${tag === "br" ? "br" : tag}>` : /^(hr|p|titleLeft|mainText)$/i.test(tag) ? "" : ""));
  return t.replace(/\s+/g, " ").replace(/(\s*<br>\s*)+/g, "<br>").replace(/^(<br>|\s)+|(<br>|\s)+$/g, "");
}

/** Text another text points to. Some of them depend on something: melee or ranged, the weapon held, ... */
function reference(key, depth) {
  if (depth > 4) return "";
  if (/@ChampRange@/i.test(key)) {
    const [melee, ranged] = [1, 2].map((n) => clean(str(key.replace(/@ChampRange@/i, n)) ?? "", depth + 1));
    return melee === ranged ? melee : `${melee} (melee) / ${ranged} (ranged)`;
  }
  if (/@f\d+@/i.test(key)) return [0, 1, 2, 3, 4, 5].map((n) => clean(str(key.replace(/@f\d+@/i, n)) ?? "", depth + 1)).filter(Boolean).join("<br>");
  // "..._@IsEvolved@": the plain one, then the evolved one. A state another ability's text already describes (Karma's Mantra): the plain one.
  if (/@[^@]*@/.test(key)) return (/evolved/i.test(key) ? [0, 1] : [0]).map((n) => clean(str(key.replace(/@[^@]*@/, n)) ?? "", depth + 1)).filter(Boolean).join("<br>");
  return clean(str(key) ?? "", depth + 1);
}

const TOKEN = /@([^@<>]+)@/g;
/** "spell.AhriQ:Damage.1*100" -> its pieces. */
export function token(raw) {
  const m = /^(?:spell\.(\w+):)?([\w{}]+?)(?:\.(\d+)[a-z]?)?(?:\*(-?[\d.]+))?$/i.exec(raw.trim());
  return m && { spell: m[1], name: m[2], decimals: m[3], times: m[4] ? Number(m[4]) : 1 };
}

const NUMBER_TAGS = /<(physicalDamage|magicDamage|trueDamage|healing|shield)>(.*?)<\/\1>/gi;
const coverage = { total: 0, found: 0, missing: [], noText: [] };

/** Every number a text uses, by token. Tokens that can't be resolved are left out, and shown as "?". */
function numbersIn(text, scope, where, count) {
  const nums = {};
  const missing = new Set();
  for (const [, raw] of text.matchAll(TOKEN)) {
    const t = token(raw);
    if (!t || nums[low(raw)]) continue;
    let at = scope;
    if (t.spell) {
      const other = scope.spells.find((s) => low(s.__name) === low(t.spell));
      at = other ? new Scope(other, scope.spells, scope.ranks) : scope;
    }
    const n = at.named(t.name);
    if (n) nums[low(raw)] = { ...n, ...(t.times !== 1 && { x: t.times }), ...(t.decimals && { d: Number(t.decimals) }) };
    else missing.add(raw);
  }
  if (count) {
    for (const m of text.matchAll(NUMBER_TAGS)) for (const [, raw] of m[2].matchAll(TOKEN)) {
      coverage.total++;
      if (missing.has(raw) || !token(raw)) coverage.missing.push(`${where}:${raw}`);
      else coverage.found++;
    }
  }
  return nums;
}

// ---------- champions ----------

const spellsOf = (j) => Object.entries(j).filter(([, v]) => v?.__type === "SpellObject" && v.mSpell)
  .map(([path, v]) => Object.assign(v.mSpell, { __name: v.mScriptName || path.split("/").pop(), __path: path }));
const locKeys = (s) => s?.mClientData?.mTooltipData?.mLocKeys ?? {};
const perRank = (v, n) => { const a = (v ?? []).slice(1, n + 1).map(round); return a.length && a.every((x) => x === a[0]) ? [a[0]] : a; };
const EXTRA_BINS = { Nidalee: ["nidaleecougar"] };

async function champion(id) {
  const dd = full.data[id];
  const j = await bin(`data/characters/${low(id)}/${low(id)}`);
  for (const extra of EXTRA_BINS[id] ?? []) Object.assign(j, await bin(`data/characters/${extra}/${extra}`, { optional: true }) ?? {});
  const rec = j[`Characters/${id}/CharacterRecords/Root`] ?? Object.values(j).find((v) => v?.__type === "CharacterRecord" && low(v.mCharacterName) === low(id));
  if (!rec) throw new Error(`${id}: no character record`);
  const spells = spellsOf(j);
  const byPath = new Map(spells.map((s) => [low(s.__path), s]));
  const abilityOf = new Map(); // spell path -> its ability's root spell path
  for (const v of Object.values(j)) if (v?.__type === "AbilityObject") {
    for (const c of v.mChildSpells ?? []) if (!abilityOf.has(low(c))) abilityOf.set(low(c), low(v.mRootSpell));
  }
  const textOf = (s) => {
    const k = locKeys(s);
    for (const key of [k.keyTooltip, `Spell_${s.__name}_Tooltip`, `GeneratedTip_Spell_${s.__name}_TooltipContent`]) {
      const t = key && clean(str(key));
      if (t) return t;
    }
    return "";
  };
  const make = (s, slot, o) => {
    const ranks = o.ranks;
    const scope = new Scope(s, spells, ranks);
    const text = o.text || textOf(s);
    const nums = numbersIn(text, scope, `${id} ${slot}`, true);
    return {
      slot, name: o.name, icon: o.icon, ranks, text, nums,
      ...(o.cd?.length && { cd: o.cd }), ...(o.cost?.length && { cost: o.cost, res: o.res }),
      ...(s?.mSpellTags?.some((t) => /Trait_AoE/i.test(t)) && { aoe: 1 }),
      ...(o.alt && { alt: 1 }),
    };
  };

  const abilities = [];
  const usedText = new Set();
  // Passive
  const nameOf = (s) => clean(str(locKeys(s).keyName) ?? "").replace(/<[^>]+>/g, "");
  const tokens = (s) => [...textOf(s).matchAll(TOKEN)].length;
  const passive = spells.filter((s) => textOf(s) && (low(nameOf(s)) === low(dd.passive.name) || low(s.__name) === low(rec.passiveLuaName) || /Passive(Ability)?\//i.test(s.__path)))
    .map((s) => ({ s, score: (low(nameOf(s)) === low(dd.passive.name) ? 100 : 0) + (low(s.__name) === low(rec.passiveLuaName) ? 50 : 0) + (s.mClientData?.mTooltipData?.__type === "TooltipInstanceSpell" ? 5 : 0) + Math.min(4, tokens(s)) }))
    .sort((a, b) => b.score - a.score)[0]?.s;
  const passiveText = passive && textOf(passive);
  abilities.push(passive && passiveText
    ? make(passive, "P", { name: dd.passive.name, icon: dd.passive.image.full, ranks: 1, text: passiveText })
    : { slot: "P", name: dd.passive.name, icon: dd.passive.image.full, ranks: 1, text: clean(dd.passive.description), nums: {} });
  usedText.add(abilities[0].text);

  dd.spells.forEach((sp, i) => {
    const s = byPath.get(low(rec.spells?.[i])) ?? spells.find((x) => low(x.__name) === low(sp.id));
    if (!s) throw new Error(`${id}: no spell ${sp.id}`);
    const a = make(s, "QWER"[i], {
      name: sp.name, icon: sp.image.full, ranks: sp.maxrank,
      cd: sp.cooldown.every((x) => x === sp.cooldown[0]) ? [sp.cooldown[0]] : sp.cooldown,
      cost: sp.cost.some(Boolean) ? (sp.cost.every((x) => x === sp.cost[0]) ? [sp.cost[0]] : sp.cost) : [], res: dd.partype,
    });
    if (!a.text) {
      // Data Dragon's text has no numbers: one that mentions damage or a shield would silently count as nothing.
      a.text = clean(sp.description);
      if (/damage|shield|heal/i.test(a.text)) { coverage.total++; coverage.noText.push(`${id} ${a.slot}`); }
    }
    usedText.add(a.text);
    abilities.push(a);
  });

  // Second casts and other forms that have their own text with numbers in it.
  const roots = rec.spells.slice(0, 4).map(low);
  for (const s of spells) {
    if (s.mClientData?.mTooltipData?.__type !== "TooltipInstanceSpell" && s.mClientData?.mTooltipData?.mObjectName !== s.__name) continue;
    if (/BasicAttack|Ultbook|CritAttack|Skin\d/i.test(s.__name)) continue;
    const text = textOf(s);
    if (!text || usedText.has(text) || ![...text.matchAll(NUMBER_TAGS)].some((m) => /@/.test(m[2]))) continue;
    const root = abilityOf.get(low(s.__path));
    let i = roots.indexOf(root);
    if (i < 0) {
      const rest = s.__name.replace(new RegExp(`^${id}`, "i"), "");
      const letter = /^(?:Big|Human|Spider|Passive)?([QWER])(?![a-z])/.exec(rest)?.[1] ?? /([QWER])(?:\d|Two|Three|Cast|$)/.exec(rest)?.[1];
      i = letter ? "QWER".indexOf(letter) : -1;
    }
    const name = nameOf(s);
    if (low(name) === low(dd.passive.name) && abilities[0].text !== clean(dd.passive.description)) continue; // another copy of it
    const slot = i >= 0 ? "QWER"[i] : /passive/i.test(s.__path) ? "P" : slotByName[id]?.[s.__name] ?? "R";
    const ranks = slot === "P" ? 1 : dd.spells["QWER".indexOf(slot)].maxrank;
    const before = { ...coverage, missing: [...coverage.missing] };
    const a = make(s, slot, { name: name || abilities.find((x) => x.slot === slot).name, icon: null, ranks, cd: perRank(s.cooldownTime, ranks), alt: true });
    // Forms are extra: leftovers the game no longer uses would only lower the coverage.
    Object.assign(coverage, before);
    if (!Object.keys(a.nums).length) continue;
    usedText.add(text);
    abilities.push(a);
  }
  const order = "PQWER";
  abilities.sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot) || (a.alt ?? 0) - (b.alt ?? 0));

  const st = dd.stats;
  const val = (x, d) => round(x?.baseValue ?? d);
  return {
    id, key: Number(dd.key), name: dd.name, tags: dd.tags, res: dd.partype,
    stats: {
      hp: st.hp, hpL: st.hpperlevel, mana: st.mp, manaL: st.mpperlevel, armor: st.armor, armorL: st.armorperlevel, mr: st.spellblock, mrL: st.spellblockperlevel,
      ad: val(rec.baseDamageModifiable, st.attackdamage), adL: val(rec.damagePerLevelModifiable, st.attackdamageperlevel),
      as: val(rec.attackSpeedModifiable, st.attackspeed), asRatio: val(rec.attackSpeedRatioModifiable, st.attackspeed), asL: st.attackspeedperlevel,
      ms: st.movespeed, range: st.attackrange, hpRegen: st.hpregen, hpRegenL: st.hpregenperlevel, manaRegen: st.mpregen, manaRegenL: st.mpregenperlevel,
      critDamage: round(rec.critDamageMultiplier ?? 2),
    },
    adaptive: rec.mAdaptiveForceToAbilityPowerWeight >= 0.5 ? "ap" : "ad",
    abilities,
  };
}
const slotByName = {
  Nidalee: { Takedown: "Q", Pounce: "W", Swipe: "E" },
  Jayce: { JayceShockBlast: "Q", JayceHyperCharge: "W", JayceAccelerationGate: "E" },
};

// ---------- items ----------

const ITEM_STATS = {
  mFlatHPPoolMod: "hp", flatMPPoolMod: "mana", mFlatArmorMod: "armor", mFlatSpellBlockMod: "mr", mFlatPhysicalDamageMod: "ad", mFlatMagicDamageMod: "ap",
  mPercentAttackSpeedMod: "as", mFlatCritChanceMod: "crit", mFlatCritDamageMod: "critDamage", mAbilityHasteMod: "haste", PhysicalLethality: "lethality",
  mPercentArmorPenetrationMod: "armorPen", mPercentBonusArmorPenetrationMod: "bonusArmorPen", mFlatMagicPenetrationMod: "magicPen", mPercentMagicPenetrationMod: "magicPenPct",
  mPercentLifeStealMod: "lifesteal", PercentOmnivampMod: "omnivamp", mFlatMovementSpeedMod: "ms", mPercentMovementSpeedMod: "msPct", mPercentHealingAmountMod: "healPower",
  mPercentTenacityItemMod: "tenacity", mPercentSlowResistMod: "slowResist", percentBaseMPRegenMod: "manaRegenPct", mPercentBaseHPRegenMod: "hpRegenPct", mFlatHPRegenMod: "hpRegen",
};

const UPGRADES = new Set([2530, 3040, 3042, 3121, 3866, 3867, 3176]); // what other items turn into; the rest of the unbuyable ones are old

function items() {
  const out = {};
  for (const [id, it] of Object.entries(ddItems.data)) {
    const o = itemBin[`Items/${id}`];
    if (!o || !it.maps?.["11"] || Number(id) >= 10000) continue;
    const shop = it.gold?.purchasable || Number(id) === 2422;
    const upgrade = UPGRADES.has(Number(id));
    if (!shop && !upgrade) continue;
    if (it.requiredChampion || it.tags?.includes("Consumable") && !it.stats) continue;
    const stats = {};
    for (const [k, name] of Object.entries(ITEM_STATS)) {
      const v = typeof o[k] === "number" ? o[k] : o[k]?.baseValue;
      if (v) stats[name] = round(v);
    }
    const text = clean(str(o.mItemDataClient?.mTooltipData?.mLocKeys?.keyTooltip ?? `Item_${id}_Tooltip`) ?? "");
    const scope = new Scope(o, [], 1);
    const vals = {};
    for (const d of o.mDataValues ?? []) if (d.mValue !== undefined && !/^\{/.test(d.mName ?? d.name)) vals[d.mName ?? d.name] = round(d.mValue);
    const calc = {};
    for (const k of Object.keys(o.mItemCalculations ?? {})) {
      const n = /^\{/.test(k) ? null : scope.named(k);
      if (n) calc[k] = n;
    }
    // Some are only listed by their hash; the text has the name.
    for (const [, raw] of text.matchAll(TOKEN)) {
      const name = token(raw)?.name;
      const n = name && !calc[name] && scope.formula(name) ? scope.named(name) : null;
      if (n) calc[name] = n;
    }
    out[id] = {
      name: it.name, gold: it.gold.total, icon: it.image.full, stats, text, nums: numbersIn(text, scope, it.name, false), vals, calc,
      ...(it.tags?.includes("Boots") && { boots: 1 }), ...((o.epicness ?? 0) >= 5 && { epic: 1 }), ...(it.from?.length && { from: it.from.map(Number) }),
      ...(it.into?.length && { into: 1 }), ...(shop ? {} : { upgrade: 1 }),
      group: (o.mItemGroups ?? []).filter((g) => !/Default$/.test(g)),
    };
  }
  return out;
}

// ---------- runes ----------

function runes() {
  const vals = {};
  for (const p of Object.values(perkBin)) {
    if (!p?.mPerkId) continue;
    const s = p.mScript?.mSpellScriptData ?? {};
    const scope = new Scope({ ...s, DataValues: Object.entries(s.mEffectAmount ?? {}).map(([mName, mValue]) => ({ mName, mValue })), mSpellCalculations: s.mCalculations ?? s.mSpellCalculations }, [], 1);
    const calc = {};
    for (const k of Object.keys(s.mCalculations ?? s.mSpellCalculations ?? {})) { const n = scope.named(k); if (n) calc[k] = n.e; }
    vals[p.mPerkId] = { vals: Object.fromEntries(Object.entries(s.mEffectAmount ?? {}).map(([k, v]) => [k, round(v)])), calc };
  }
  const plain = (t) => clean(t).replace(/<(?!\/?(br|b|li))[^>]*>/g, "");
  return {
    trees: ddRunes.map((t) => ({
      id: t.id, name: t.name, icon: t.icon,
      slots: t.slots.map((s) => s.runes.map((r) => ({ id: r.id, name: r.name, icon: r.icon, text: plain(r.longDesc), ...vals[r.id] }))),
    })),
    shards: Object.fromEntries(Object.entries(vals).filter(([id]) => id >= 5001 && id <= 5013)),
  };
}

// ---------- monsters and minions ----------

const MONSTERS = [
  ["SRU_Gromp", "Gromp", "camp"], ["SRU_Blue", "Blue Sentinel", "camp"], ["SRU_Murkwolf", "Greater Murk Wolf", "camp"], ["SRU_Razorbeak", "Crimson Raptor", "camp"],
  ["SRU_Red", "Red Brambleback", "camp"], ["SRU_Krug", "Ancient Krug", "camp"], ["Sru_Crab", "Rift Scuttler", "camp"],
  ["SRU_Dragon_Fire", "Infernal Drake", "dragon"], ["SRU_Dragon_Earth", "Mountain Drake", "dragon"], ["SRU_Dragon_Water", "Ocean Drake", "dragon"], ["SRU_Dragon_Air", "Cloud Drake", "dragon"],
  ["SRU_Dragon_Hextech", "Hextech Drake", "dragon"], ["SRU_Dragon_Chemtech", "Chemtech Drake", "dragon"], ["SRU_Dragon_Elder", "Elder Dragon", "dragon"],
  ["SRU_Horde", "Voidgrub", "epic"], ["SRU_RiftHerald", "Rift Herald", "epic"], ["SRU_Atakhan", "Atakhan", "epic"], ["SRU_Baron", "Baron Nashor", "epic"],
  ["SRU_ChaosMinionMelee", "Melee minion", "minion"], ["SRU_ChaosMinionRanged", "Caster minion", "minion"], ["SRU_ChaosMinionSiege", "Cannon minion", "minion"], ["SRU_ChaosMinionSuper", "Super minion", "minion"],
];

async function monsters() {
  const out = [];
  for (const [id, name, kind] of MONSTERS) {
    const j = await bin(`data/characters/${low(id)}/${low(id)}`, { optional: true });
    const rec = j && Object.values(j).find((v) => v?.__type === "CharacterRecord" && low(v.mCharacterName) === low(id)) || j && Object.values(j).find((v) => v?.__type === "CharacterRecord");
    if (!rec) { console.warn(`no data for ${id}`); continue; }
    const v = (k) => round(rec[k]?.baseValue ?? rec[k] ?? 0);
    const hp = v("baseHPModifiable");
    if (!hp) continue;
    out.push({ id, name, kind, hp, hpL: v("hpPerLevelModifiable"), armor: v("baseArmorModifiable"), armorL: v("armorPerLevelModifiable"), mr: v("baseMR"), mrL: v("mrPerLevel") });
  }
  return out;
}

// ---------- write ----------

const ids = Object.keys(full.data).sort();
const champs = [];
for (let i = 0; i < ids.length; i += 12) champs.push(...await Promise.all(ids.slice(i, i + 12).map(champion)));
const itemData = items(), runeData = runes(), monsterData = await monsters();

const share = coverage.found / coverage.total;
console.log(`${champs.length} champions, ${champs.reduce((n, c) => n + c.abilities.length, 0)} abilities, ${coverage.found}/${coverage.total} numbers (${(share * 100).toFixed(1)}%)`);
console.log(`${Object.keys(itemData).length} items, ${runeData.trees.length} rune trees, ${monsterData.length} monsters`);
console.log("missing:", coverage.missing.join(" "));
if (coverage.noText.length) console.log("no text with numbers:", coverage.noText.join(", "));
console.log("not understood:", [...unknown].map(([k, n]) => `${k} ×${n}`).join(", "));
if (champs.length < 165 || Object.keys(itemData).length < 180 || monsterData.length < 15 || runeData.trees.length < 5 || share < MIN_COVERAGE || coverage.noText.length) {
  console.error("Too much is missing; nothing was written.");
  process.exit(1);
}

mkdirSync(new URL("champions/", OUT), { recursive: true });
const write = (name, data) => writeFileSync(new URL(name, OUT), `${JSON.stringify(data)}\n`);
for (const f of readdirSync(new URL("champions/", OUT))) if (!ids.includes(f.replace(/\.json$/, ""))) rmSync(new URL(`champions/${f}`, OUT));
// One ability or item per line, so that a patch's changes are readable in a diff.
for (const c of champs) {
  const { abilities, ...rest } = c;
  writeFileSync(new URL(`champions/${c.id}.json`, OUT), `${JSON.stringify(rest).slice(0, -1)},"abilities":[\n${abilities.map((a) => JSON.stringify(a)).join(",\n")}\n]}\n`);
}
writeFileSync(new URL("items.json", OUT), `{\n${Object.entries(itemData).map(([k, v]) => `"${k}":${JSON.stringify(v)}`).join(",\n")}\n}\n`);
writeFileSync(new URL("runes.json", OUT), `{"trees":[\n${runeData.trees.map((t) => JSON.stringify(t).replace(/\{"id":\d{4},"name"/g, "\n$&")).join(",\n")}\n],"shards":${JSON.stringify(runeData.shards)}}\n`);
writeFileSync(new URL("monsters.json", OUT), `[\n${monsterData.map((m) => JSON.stringify(m)).join(",\n")}\n]\n`);
write("version.json", { game: gameVersion, patch, ddragon: ddVersion, champions: ids });
