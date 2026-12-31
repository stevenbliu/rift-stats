// Formulas, champion stats and damage. Pure functions: no page, no network. Data comes from public/data/ (scripts/game-data.mjs),
// item and rune rules from effects.js.

import { effectsOf } from "./effects.js";

export const MAX_LEVEL = 18; // top laners can go past it; formulas are only known up to here
const AS_CAP = 3;

// ---------- formulas ----------

/** Value at a champion level of something that grows unevenly, like base stats do. */
export const grow = (base, perLevel, level) => base + perLevel * (level - 1) * (0.7025 + 0.0175 * (level - 1));

/** A ["level", ...] formula: start, step per level, then [level, new step, one-off]. */
function byLevel([, start, step, ...breaks], level) {
  let v = start, s = step;
  for (let l = 2; l <= level; l++) {
    for (const [at, next, once] of breaks) if (at === l) { if (next !== null) s = next; v += once ?? 0; }
    v += s;
  }
  return v;
}

/**
 * Evaluate a formula. x: { rank, level, me, target, melee, stacks, buffs, low, epics }, where me and target are stats as
 * computeStats returns them. Unranked abilities count as rank 1, so there's always something to show.
 */
export function evaluate(e, x) {
  if (typeof e === "number") return e;
  if (!Array.isArray(e)) return 0;
  const ev = (y) => evaluate(y, x);
  switch (e[0]) {
    case "rank": return e[Math.max(1, Math.min(x.rank || 1, e.length - 1))];
    case "stat": return statOf(e[2] === "target" ? x.target : x.me, e[1], e[2] === "target" ? "total" : e[2]) * ev(e[3]);
    case "lerp": {
      const l = Math.min(x.level, MAX_LEVEL);
      return e[3] ? grow(e[1], (e[2] - e[1]) / 17, l) : e[1] + ((e[2] - e[1]) * (l - 1)) / 17;
    }
    case "level": return byLevel(e, x.level);
    case "levels": return e[Math.min(x.level, e.length - 1)];
    case "+": return e.slice(1).reduce((n, y) => n + ev(y), 0);
    case "*": return e.slice(1).reduce((n, y) => n * ev(y), 1);
    case "clamp": { let v = ev(e[3]); if (e[1] !== null) v = Math.max(e[1], v); if (e[2] !== null) v = Math.min(e[2], v); return v; }
    case "haste": return 100 / (100 + statOf(x.me, "haste", "total"));
    case "mana": return statOf(x.me, "mana", e[2] ?? "total") * e[1];
    case "stacks": return (x.stacks?.[e[1]] ?? x.defaultStacks ?? 0) * ev(e[2]);
    case "epics": return (x.epics ?? 0) * e[1];
    case "if": {
      const yes = e[1] === "melee" ? x.melee : e[1] === "low" ? x.low : x.buffs?.[e[2]];
      return ev(yes ? e[3] : e[4]);
    }
    default: return 0;
  }
}

function statOf(s, name, of) {
  if (!s) return 0;
  // In the game's formulas this is how much shorter cooldowns get, as a negative share.
  if (name === "haste") { const h = s.haste?.total ?? 0; return -h / (100 + h); }
  const v = s[name];
  return v === undefined ? 0 : typeof v === "number" ? v : v[of] ?? 0;
}

/** Counters a formula uses ("stacks"), so the page can offer them. */
export function countersIn(e, out = new Set()) {
  if (!Array.isArray(e)) return out;
  if (e[0] === "stacks") out.add(e[1]);
  for (const y of e.slice(1)) countersIn(y, out);
  return out;
}

// ---------- formulas as text ----------

const STAT_NAMES = {
  ap: "AP", ad: "AD", armor: "armor", mr: "magic resist", as: "attack speed", asPercent: "attack speed", ms: "move speed", crit: "crit chance", critDamage: "crit damage",
  haste: "ability haste", hp: "max health", currentHp: "current health", missingHp: "missing health", lifesteal: "life steal", omnivamp: "omnivamp", lethality: "lethality", magicPen: "magic pen", range: "range",
};
export const num = (v) => {
  const a = Math.abs(v);
  return String(Number(v.toFixed(a >= 100 ? 0 : a >= 10 ? 1 : 2)));
};

/** "35/60/85 (+50% AP)". o: { scale, percent, melee } */
export function formulaText(e, o = {}) {
  const k = o.scale ?? 1, pc = o.percent ? "%" : "";
  const list = (vals) => vals.map((v) => num(v * k)).join("/") + pc;
  if (typeof e === "number") return num(e * k) + pc;
  if (!Array.isArray(e)) return "?";
  const sub = (y, p) => formulaText(y, { ...o, ...p });
  switch (e[0]) {
    case "rank": return list(e.slice(1));
    case "lerp": return `${num(e[1] * k)}–${num(e[2] * k)}${pc}`;
    case "level": return `${num(byLevel(e, 1) * k)}–${num(byLevel(e, MAX_LEVEL) * k)}${pc}`;
    case "levels": return `${num(e[1] * k)}–${num(e[Math.min(MAX_LEVEL, e.length - 1)] * k)}${pc}`;
    case "stat": {
      if (Array.isArray(e[3]) && !["rank", "lerp", "level", "levels"].includes(e[3][0]) && !o.percent) return `+(${sub(e[3], { scale: k * 100, percent: true })}) ${e[2] === "total" ? "" : `${e[2]} `}${STAT_NAMES[e[1]]}`;
      const of = e[2] === "target" ? "target's " : e[2] === "total" ? "" : `${e[2]} `;
      const perPoint = o.percent ? ` per 100 ${of}${STAT_NAMES[e[1]]}` : "";
      if (["crit", "as", "asPercent", "critDamage"].includes(e[1])) return `+${sub(e[3], { scale: k, percent: o.percent })} × ${of}${STAT_NAMES[e[1]]}`;
      return `+${sub(e[3], { scale: k * 100, percent: !o.percent })}${o.percent ? `%${perPoint}` : ` ${of}${STAT_NAMES[e[1]]}`}`;
    }
    case "mana": return `+${num(e[1] * k * 100)}% ${e[2] && e[2] !== "total" ? `${e[2]} ` : ""}mana`;
    case "+": {
      if (e.length === 3 && e[1] === -1 && e[2]?.[1] === "critDamage") return "bonus crit damage";
      const parts = e.slice(1).map((y) => sub(y));
      const plain = parts.filter((p) => !p.startsWith("+")), added = parts.filter((p) => p.startsWith("+"));
      return [plain.join(" + "), ...added.map((p) => `(${p})`)].filter(Boolean).join(" ");
    }
    case "*": {
      const n = e.slice(1).filter((y) => typeof y === "number").reduce((a, b) => a * b, 1);
      const rest = e.slice(1).filter((y) => typeof y !== "number");
      if (rest.length === 1) return Array.isArray(rest[0]) && rest[0][0] === "+" ? formulaText(["+", ...rest[0].slice(1)], { ...o, scale: k * n }) : sub(rest[0], { scale: k * n });
      return rest.map((y, i) => { const t = sub(y, { scale: i ? 1 : k * n, percent: i ? false : o.percent }); return / /.test(t) ? `(${t})` : t; }).join(" × ");
    }
    case "clamp": return `${sub(e[3])}${e[1] !== null ? `, at least ${num(e[1] * k)}${pc}` : ""}${e[2] !== null ? `, at most ${num(e[2] * k)}${pc}` : ""}`;
    case "haste": return "100/(100 + ability haste)";
    case "stacks": return `+${sub(e[2])} per stack`;
    case "epics": return `+${num(e[1] * k)}${pc} per finished item`;
    case "if": {
      if (e[1] === "melee" && o.melee !== undefined) return sub(o.melee ? e[3] : e[4]);
      if (e[1] === "melee") return `${sub(e[3])} melee / ${sub(e[4])} ranged`;
      return e[4] === 0 ? sub(e[3]) : sub(e[4]);
    }
    default: return "?";
  }
}

// ---------- ability texts ----------

const TOKEN = /@([^@<>]+)@/g;

/** A text's number as shown: { n, percent } or null. x as for evaluate. */
function shown(ability, raw) {
  const n = ability.nums[raw.toLowerCase()];
  return n ? { e: n.e, scale: n.pct ? 100 : n.x ?? 1, percent: !!n.pct } : null;
}

/**
 * Text split into pieces: { text, tag } and { number, formula, tag }. With x the number is worked out, without it only
 * the formula is given. Unknown numbers are "?".
 */
export function describe(ability, x = null, o = {}) {
  const out = [];
  const tags = [];
  for (const piece of ability.text.split(/(<[^>]+>|@[^@<>]+@)/)) {
    if (!piece) continue;
    const tag = /^<(\/?)(\w+)>$/.exec(piece);
    if (tag) {
      if (/^(br|li)$/i.test(tag[2])) { if (!tag[1] || tag[2] === "br") out.push({ br: tag[2].toLowerCase() }); } else if (tag[1]) tags.pop(); else tags.push(tag[2]);
      continue;
    }
    const top = tags[tags.length - 1] ?? "";
    const t = /^@(.+)@$/.exec(piece);
    if (!t) { out.push({ text: piece, tag: top }); continue; }
    const s = shown(ability, t[1]);
    if (!s) { out.push({ number: "?", formula: "", tag: top }); continue; }
    out.push({
      number: x ? num(evaluate(s.e, x) * s.scale) + (s.percent ? "%" : "") : null,
      formula: formulaText(s.e, { scale: s.scale, percent: s.percent, melee: o.melee }),
      plain: typeof s.e === "number",
      tag: top,
    });
  }
  return out;
}

const TYPES = { physicaldamage: "physical", magicdamage: "magic", truedamage: "true", healing: "heal", shield: "shield" };

/** Paragraphs about a stronger form, which replaces the numbers before it. */
const FORMS = /^\s*(max ferocity|fury bonus|mortal will bonus|dragon form|awaken|upgraded|transcendent state|shadow assassin|darkin slayer|best friend bonus)\b[^:.]{0,30}:/i;

const ZERO = { rank: 1, level: 1, me: {}, target: {}, melee: true };
const PROBES = [[1, 1, 50, 10, 900, 20], [3, 9, 120, 200, 2400, 90], [5, 18, 260, 33, 4100, 160]].map(([rank, level, ad, ap, hp, resist]) => {
  const one = (total, base) => ({ total, base, bonus: total - base });
  const me = { ad: one(ad, ad / 2), ap: one(ap, 0), hp: one(hp, hp / 2), armor: one(resist, 20), mr: one(resist, 30), as: one(1, 0.6), crit: one(0.25, 0), critDamage: one(2, 2), ms: one(380, 330), mana: one(1000, 500), currentHp: hp / 2, missingHp: hp / 2, haste: one(20, 0), lethality: one(10, 0), omnivamp: one(0, 0) };
  return { rank, level, me, melee: true, defaultStacks: 10, target: { ...me, hp: one(hp * 1.3, hp), currentHp: hp, missingHp: hp * 0.3 } };
});

/**
 * The damage, heals and shields an ability's text mentions, with what can be read from the wording:
 * type, when it applies (cast or every attack), how many times, and what share of the target's health it takes.
 * The wording only goes so far, so the page lets all of this be changed. labels.js corrects the ones found wrong.
 */
export function partsOf(ability, labels = {}) {
  const parts = [], most = [];
  const text = ability.text;
  for (const m of text.matchAll(/<(physicalDamage|magicDamage|trueDamage|healing|shield)>(.*?)<\/\1>/gi)) {
    const type = TYPES[m[1].toLowerCase()];
    const inside = m[2];
    const raws = [...inside.matchAll(TOKEN)];
    if (!raws.length || !raws.some((r) => ability.nums[r[1].toLowerCase()])) continue;
    const damage = !["heal", "shield"].includes(type);
    if (damage && (/attack damage|ability power|armor|lethality/i.test(inside) || !/damage|@[^@]+@$|^[^a-z]*$/i.test(inside.replace(TOKEN, "@x@")))) continue;
    const before = text.slice(Math.max(0, m.index - 90), m.index).replace(/<[^>]+>/g, "");
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 90).replace(/<[^>]+>/g, "");
    const paragraph = text.slice(0, m.index).split(/<br>|<li>/i).pop().replace(/<[^>]+>/g, "");
    const sentenceBefore = paragraph.split(/\.\s/).pop();
    const sentenceAfter = text.slice(m.index + m[0].length).split(/\.(?:\s|<|$)|<br>|<li>|<\/li>/i)[0].replace(/<[^>]+>/g, "");
    const uppers = new Map(); // position of the lower one -> the upper one's term
    let kept = 0;
    const terms = raws.flatMap((r, i) => {
      const s = shown(ability, r[1]);
      if (!s) return [];
      // "X to Y", or "between X and Y" in one tag (Sion Q): count the lower one, and offer the upper one as another part.
      const gap = i ? inside.slice(raws[i - 1].index + raws[i - 1][0].length, r.index).replace(/<[^>]+>/g, "") : "";
      const upper = i && kept && (/^\s*(to|–|-)\s*$/i.test(gap) || /^\s*and\s*$/i.test(gap) && /\bbetween\s*$/i.test(before + inside.slice(0, raws[i - 1].index).replace(/<[^>]+>/g, "")));
      const tail = (inside.slice(r.index + r[0].length, raws[i + 1]?.index ?? inside.length).replace(/<[^>]+>/g, "") + (i === raws.length - 1 ? ` ${after.slice(0, 45)}` : "")).replace(/-(?=health)/gi, " ");
      const health = /^\s*(of )?(the |their |its |target'?s? |enemy'?s? )*(max(imum)?|current|missing) health/i.test(tail) && damage;
      const share = s.percent || /^\s*%/.test(tail) || health;
      const small = health && !s.percent && Math.abs(evaluate(s.e, ZERO) * s.scale) < 0.6; // 0.05 rather than 5
      const of = !share || !damage && !/missing|max/i.test(tail) ? null
        : /per 1% missing/i.test(tail) ? "perMissing"
        : /\bmissing health/i.test(tail) ? "missingHp" : /\bcurrent health/i.test(tail) ? "currentHp" : /\bmax(imum)? health/i.test(tail) ? "hp" : null;
      if (share && !of) return [];
      const term = { e: s.e, scale: share ? (s.percent || small ? s.scale / (s.percent ? s.scale : 1) : s.scale / 100) : s.scale, of };
      if (upper) { uppers.set(kept - 1, term); return []; }
      kept++;
      return [term];
    });
    if (!terms.length) continue;
    const alternative = /(increased?|increasing|rising|ramping|scaling|reduced|decreas\w+|up|instead|maximum|max)(\s+(up|damage))?(\s+(to|deal\w*|of|by))?\s*(up to\s*)?$/i.test(before.trimEnd()) || /\bup to\s*$/i.test(before) || /^(?!.*\b(slow|root|stun|true damage)\w*[^,]*instead).{0,60}\binstead\b(?! of)/i.test(sentenceAfter) || /\binstead\b[^.]{0,20}$/i.test(before) || /\b(max(imum)?|total) damage:?\s*$/i.test(before) || /\bbetween\b[^.]{0,60}\band\s*$/i.test(before) || FORMS.test(paragraph);
    const others = /minion|monster|turret|structure|non-champion|ally|allies/i.test(inside) || /(against|to|on|vs\.?)\s+(large |epic |non-epic )?(minions|monsters|turrets|structures)/i.test(sentenceAfter.slice(0, 40));
    const perSecond = /(per|each) second/i.test(inside + after.slice(0, 25));
    const secs = perSecond ? /for (?:up to )?(?:@([^@]+)@|([\d.]+)) seconds/i.exec(text.slice(m.index, m.index + m[0].length + 60).replace(/<[^>]+>/g, "")) : null;
    const seconds = secs ? (secs[2] ? Number(secs[2]) : ability.nums[secs[1].toLowerCase()]?.e) : null;
    const everyAttack = damage && /(\battacks?\b(?! (speed|range))[^.]{0,70}(deals?|dealing|additional|bonus|also))[^.]*$/i.test(before) && !/\bnext\b|\bfirst\b|attack damage/i.test(before.slice(-70)) && !/\bnext (\S+ )?attack\b/i.test(sentenceBefore) && !/\babilit(y|ies)\b[^.]*$/i.test(before);
    const sentence = text.slice(0, m.index).split(/\.\s|<br>/).pop() + text.slice(m.index).split(/\.(?:\s|<|$)|<br>/)[0];
    const nth = everyAttack ? /every (third|fourth|fifth|3rd|4th|5th)/i.exec(before)?.[1]?.toLowerCase() : null;
    parts.push({
      type, terms, ...(nth && { every: { third: 3, fourth: 4, fifth: 5 }[nth] ?? parseInt(nth) }), on: everyAttack ? "attack" : "cast",
      // On every attack only when the text says On-Hit; otherwise it's a mark, a cooldown or an empowered attack.
      times: alternative || others || (everyAttack && !nth && !/<OnHit>/i.test(sentence) && !(/attacks (also )?deal/i.test(sentence) && !/next|first|after|when|while|every|if /i.test(sentence))) ? 0 : typeof seconds === "number" ? seconds : 1,
      dot: perSecond || /over [@\d]/i.test(after.slice(0, 12)) ? 1 : 0,
      text: inside.replace(/<[^>]+>/g, "").replace(TOKEN, "…").trim(),
      alternative: alternative || others ? 1 : 0,
    });
    if (uppers.size) most.push({ ...parts[parts.length - 1], terms: terms.map((t, i) => uppers.get(i) ?? t), times: 0, alternative: 1, most: 1 });
  }
  // The same formula times something is a stronger or weaker version of it, not more damage on top.
  const probe = (p, x) => partAmount(p, x);
  parts.forEach((p, i) => {
    if (p.times === 0 || p.on !== "cast") return;
    if (parts.slice(0, i).some((q) => {
      if (q.type !== p.type || q.on !== "cast") return false;
      const r = PROBES.map((x) => probe(p, x) / probe(q, x));
      return r.every((v) => Number.isFinite(v) && Math.abs(v - r[0]) < 1e-4) && Math.abs(r[0] - 1) > 1e-3;
    })) Object.assign(p, { times: 0, alternative: 1 });
  });
  parts.push(...most);
  const label = labels?.[ability.key ?? ability.slot] ?? {};
  // count: the part comes that many times over, from one of the ability's numbers (Naafiri's Packmates by level).
  // cool: the part has its own cooldown that attacks shorten (Nocturne's Umbra Blades); see due in simulate.
  // grow: the part grows with the target's missing health, by that fraction more at none left (1: to double).
  // ratio: the part's damage times that plain number of the ability's (Ambessa's Q off its edge: "take 50% damage").
  return parts.map((p, i) => {
    const { count, grow, cool, ratio, feeds, ...l } = label[i] ?? {}, n = count && ability.nums[count]?.e;
    // cool: { every, less } from the ability's numbers (plain ones only): its own cooldown, and the seconds each other attack takes off.
    // A number stands for itself; cast: seconds an ability hit takes off, by: { Q: 4 } for one ability instead.
    if (cool) l.cool = { ...cool, every: ability.nums[cool.every]?.e ?? 0, less: typeof cool.less === "number" ? cool.less : ability.nums[cool.less]?.e ?? 0 };
    if (feeds) l.feeds = ability.nums[feeds]?.e ?? 0; // percent of its damage before resists healed back
    let terms = n !== undefined && n !== null ? p.terms.map((t) => ({ ...t, e: ["*", n, t.e] })) : p.terms;
    if (grow) terms = [...terms, { e: grow / 100, scale: 1, of: "perMissing" }];
    const r = ratio && ability.nums[ratio]?.e;
    if (typeof r === "number") terms = terms.map((t) => ({ ...t, scale: t.scale * r }));
    return { ...p, ...l, terms, ...(n !== undefined && n !== null && { many: n }) }; // many: the count, for extra ones (pack in BUFFS)
  });
}

/** Whether an ability applies on-hit effects, from its wording. */
export const appliesOnHit = (ability) => /(appl(y|ies|ying)|trigger\w*)[^.]{0,30}<OnHit>|on-hit effects/i.test(ability.text) && ability.slot !== "P";

/** One part's amount against a target, before resistances. */
export function partAmount(part, x) {
  let flat = 0, amp = 1;
  for (const t of part.terms) {
    const v = evaluate(t.e, x) * t.scale;
    if (t.of === "perMissing") amp += v * 100 * ((x.target?.missingHp ?? 0) / (x.target?.hp?.total || 1));
    else if (t.of) flat += v * (t.of === "hp" ? x.target?.hp?.total ?? 0 : x.target?.[t.of] ?? 0);
    else flat += v;
  }
  return flat * amp * (1 + (part.more ?? 0));
}

// ---------- champion stats ----------

export const SHARDS = {
  5008: ["Adaptive force", (b, v) => b.adaptive(v.StatGain2)], 5005: ["Attack speed", (b, v) => b.add("as", v.StatGain / 100)], 5007: ["Ability haste", (b, v) => b.add("haste", v.HasteGain)],
  5010: ["Move speed", (b, v) => b.add("msPct", v.StatGain1 / 100)], 5001: ["Health by level", (b, v) => b.add("hp", v.StatGainMin + ((v.StatGainMax - v.StatGainMin) * (Math.min(18, b.level) - 1)) / 17)],
  5011: ["Health", (b, v) => b.add("hp", v.StatGain)], 5013: ["Tenacity and slow resist", (b, v) => b.add("tenacity", v.StatGain / 100)],
};

/**
 * A champion's stats. build: { champ, level, items: [id], runes: [id], shards: [id], opt: { "id.control": value }, minute, hpPct }
 * data: { items, runes: by id, shards }. Every stat is { total, base, bonus }.
 */
export function computeStats(build, data) {
  const { champ, level } = build;
  const st = champ.stats;
  const at = (k) => grow(st[k], st[`${k}L`] ?? 0, level);
  const base = { hp: at("hp"), mana: champ.res === "Mana" ? at("mana") : 0, armor: at("armor"), mr: at("mr"), ad: at("ad"), as: st.as, ms: st.ms, range: st.range, critDamage: st.critDamage, hpRegen: at("hpRegen"), manaRegen: at("manaRegen") };
  const flat = { as: (st.asL / 100) * (level - 1) * (0.7025 + 0.0175 * (level - 1)) };
  const mult = {}; // ad, ap, armor, ... multiplied at the end
  const pens = { armorPen: [], magicPenPct: [] };
  let adaptiveForce = 0;
  const owned = build.items.filter((id) => data.items[id]);
  const b = {
    level, base, champ, melee: st.range < 300, opt: (k, d) => build.opt?.[k] ?? d, minute: build.minute ?? 20, hpPct: build.hpPct ?? 100, flat, items: owned, data,
    add(k, v) { if (!v) return; if (pens[k]) pens[k].push(v); else flat[k] = (flat[k] ?? 0) + v; },
    mult(k, v) { mult[k] = (mult[k] ?? 1) * v; },
    adaptive(force) { adaptiveForce += force; },
    get: (k) => (base[k] ?? 0) + (flat[k] ?? 0),
    bonus: (k) => flat[k] ?? 0,
    epics: owned.filter((id) => data.items[id].epic && !data.items[id].into).length,
  };
  for (const id of owned) for (const [k, v] of Object.entries(data.items[id].stats)) b.add(k, v);
  for (const [k, v] of Object.entries(build.extra ?? {})) b.add(k, v); // set by hand: buffs from abilities, allies, dragons
  for (const id of build.shards ?? []) SHARDS[id]?.[1](b, data.shards[id]?.vals ?? {});
  const effects = effectsOf(build, data);
  for (const f of effects) f.rule.stats?.(b, f);
  // Things that depend on other stats come after everything flat is in.
  for (const f of effects) f.rule.convert?.(b, f);
  const adType = (flat.ad ?? 0) > (flat.ap ?? 0) || ((flat.ad ?? 0) === (flat.ap ?? 0) && champ.adaptive === "ad");
  if (adType) b.add("ad", adaptiveForce * 0.6); else b.add("ap", adaptiveForce);

  const out = { level, melee: b.melee, adType };
  const set = (k, total, bs) => { out[k] = { total, base: bs, bonus: total - bs }; };
  for (const k of ["hp", "mana", "armor", "mr", "ad"]) set(k, (base[k] + (flat[k] ?? 0)) * (mult[k] ?? 1), base[k]);
  // Bonuses that multiply only the bonus part.
  for (const k of ["armor", "mr"]) if (mult[`${k}Bonus`]) set(k, base[k] + (out[k].total - base[k]) * mult[`${k}Bonus`], base[k]);
  set("ap", (flat.ap ?? 0) * (mult.ap ?? 1), 0);
  const asBonus = flat.as ?? 0;
  out.as = { total: Math.min(AS_CAP, (st.as + st.asRatio * asBonus) * (1 + (flat.asMult ?? 0))), base: st.as, bonus: asBonus }; // asMult: total attack speed (Bel'Veth's true form)
  out.asPercent = { total: asBonus, base: 0, bonus: asBonus };
  set("ms", softCap((base.ms + (flat.ms ?? 0)) * (1 + (flat.msPct ?? 0))), base.ms);
  set("crit", Math.min(1, flat.crit ?? 0), 0);
  set("critDamage", base.critDamage + (flat.critDamage ?? 0), base.critDamage);
  set("haste", flat.haste ?? 0, 0);
  for (const k of ["basicHaste", "ultHaste", "lethality", "magicPen", "lifesteal", "omnivamp", "abilityVamp", "healPower", "tenacity", "range", "shieldPower", "healsReceived", "shieldsReceived"]) set(k, (base[k] ?? 0) + (flat[k] ?? 0), base[k] ?? 0);
  out.hpRegen = { total: base.hpRegen * (1 + (flat.hpRegenPct ?? 0)) + (flat.hpRegen ?? 0), base: base.hpRegen };
  out.manaRegen = { total: base.manaRegen * (1 + (flat.manaRegenPct ?? 0)), base: base.manaRegen };
  // Percent penetration from different sources multiplies.
  for (const k of ["armorPen", "magicPenPct"]) out[k] = { total: 1 - pens[k].reduce((n, v) => n * (1 - v), 1) };
  out.currentHp = (out.hp.total * b.hpPct) / 100;
  out.missingHp = out.hp.total - out.currentHp;
  out.epics = b.epics;
  return out;
}

/** Move speed past 415 counts 80%, past 490 half. */
function softCap(v) {
  return v > 490 ? v * 0.5 + 230 : v > 415 ? v * 0.8 + 83 : v;
}

/** How long an ability is held (labels.js) at a rank: { over } or { before } in seconds, or undefined. */
export function heldFor(ability, held, rank) {
  const [how, v] = Object.entries(held?.[ability.slot] ?? {})[0] ?? [];
  if (!how || ability.alt) return undefined;
  const e = typeof v === "string" ? ability.nums?.[v]?.e : v;
  const seconds = Array.isArray(e) && e[0] === "rank" ? e[Math.min(Math.max(rank, 1), e.length - 1)] : e;
  const { refund, breaks, shielded } = held[ability.slot]; // see HELD
  return seconds > 0 ? { [how]: seconds, ...(refund && { refund }), ...(breaks && { breaks }), ...(shielded && { shielded }) } : undefined;
}

/**
 * Stat changes from a champion's own abilities (BUFFS in labels.js). set: { "E0": how often } for what was changed by hand, x as
 * for evaluate with the stats before these changes. Returns { list: [{ key, slot, name, max, n, give, take, always }], extra, reduce }
 * where extra is added to computeStats' build.extra and reduce to simulate's, and timed: [{ slot, by, take, give, seconds, hits }]
 * what starts when an ability is cast in the combo (cast in BUFFS, not set by hand): by lists the abilities whose casts start it
 * (the slot itself when not given, so Lee Sin's passive can start on any cast); hits ends it after that many attacks (Flurry).
 * On a timer, give is the champion's stats for its seconds; more: { P0: percent } makes that part deal more, and pack: { P0: n }
 * adds n more of a counted part (Naafiri's Packmates), both while it lasts. Values in the list are for one stack.
 */
export function abilityBuffs(abilities, buffs, ranks, set, x) {
  const list = [], extra = {}, keep = { armor: 1, mr: 1 }, flat = {}, timed = [];
  for (const [slot, all] of Object.entries(buffs ?? {})) {
    const a = abilities.find((y) => y.key === slot) ?? abilities.find((y) => y.slot === slot && !y.alt), rank = slot === "P" ? 1 : ranks[slot] ?? 0; // "W2": a second form's
    if (!a || rank < 1) continue;
    all.forEach((b, i) => {
      const value = (token) => { if (typeof token === "number") return token; const v = a.nums[token]; return v ? evaluate(v.e, { ...x, rank }) * (b.frac ? 100 : v.pct ? 100 : v.x ?? 1) : 0; };
      const less = b.less ? lessOf(a, b, x, rank) : 0;
      const give = {}, take = {};
      for (const [k, token] of Object.entries(b.give ?? {})) {
        const v = value(token) - less;
        give[k] = ["as", "asMult", "armorPen", "omnivamp", "healsReceived", "lifesteal", "abilityVamp"].includes(k) ? v / 100 : b.of ? (v / 100) * statOf(x.me, k, "total") : v;
      }
      for (const [k, token] of Object.entries(b.take ?? {})) take[k] = k.endsWith("Flat") ? value(token) : value(token) / 100;
      const key = `${slot}${i}`, n = Math.max(0, Math.min(b.max ?? 1, Math.floor(set[key] ?? (b.always ? 1 : 0))));
      const seconds = b.cast === undefined ? 0 : typeof b.cast === "number" ? b.cast : evaluate(a.nums[b.cast]?.e ?? 0, { ...x, rank });
      const onCast = seconds > 0 && set[key] === undefined;
      list.push({ key, slot, name: a.name, max: b.max ?? 1, n, give, take, always: !!b.always, ...(seconds > 0 && { cast: seconds, onCast }), ...(b.by && { by: b.by }) });
      const more = Object.fromEntries(Object.entries(b.more ?? {}).map(([k, token]) => [k, value(token) / 100]));
      const pack = Object.fromEntries(Object.entries(b.pack ?? {}).map(([k, token]) => [k, value(token)]));
      const parts = { ...(b.more && { more }), ...(b.pack && { pack }) };
      if (onCast) timed.push({ slot, take, give, seconds, ...parts, ...(b.by && { by: b.by }), ...(b.hits && { hits: b.hits }), ...(b.strong && { strong: true }), ...(b.weak && { weak: true }), ...(b.again && { again: true }) });
      for (const [k, v] of Object.entries(give)) extra[k] = (extra[k] ?? 0) + v * n;
      for (const [k, v] of Object.entries(take)) if (k.endsWith("Flat")) flat[k] = (flat[k] ?? 0) + v * n; else keep[k] *= 1 - v * n;
    });
  }
  return { list, extra, reduce: { armor: 1 - keep.armor, mr: 1 - keep.mr, ...flat }, timed };
}
const lessOf = (a, b, x, rank) => { const v = a.nums[b.less]; return v ? evaluate(v.e, { ...x, rank }) * (v.pct ? 100 : v.x ?? 1) : 0; };

/** Seconds of cooldown with an ability's haste. */
export const cooldown = (seconds, haste) => (seconds * 100) / (100 + haste);
export const hasteFor = (me, slot) => me.haste.total + (slot[0] === "R" ? me.ultHaste.total : slot === "P" ? 0 : me.basicHaste.total);

// ---------- resistances ----------

/** Armor or magic resist that counts, in the game's order: flat reduction, % reduction, % penetration, flat penetration. */
export function effectiveResist(resist, { flatCut = 0, cut = 0, pen = 0, flatPen = 0 } = {}) {
  let r = resist - flatCut;
  if (r > 0) r *= 1 - cut;
  if (r > 0) r *= 1 - pen;
  if (r > 0) r = Math.max(0, r - flatPen);
  return r;
}
export const mitigation = (resist) => (resist >= 0 ? 100 / (100 + resist) : 2 - 100 / (100 - resist));

/** A target without a build. t: { hp, armor, mr, kind } */
export function plainTarget(t, hpPct = 100) {
  const one = (v) => ({ total: v, base: v, bonus: 0 });
  return { kind: t.kind ?? "dummy", name: t.name, hp: one(t.hp), armor: one(t.armor), mr: one(t.mr), currentHp: (t.hp * hpPct) / 100, missingHp: t.hp * (1 - hpPct / 100), level: t.level ?? 18 };
}

// ---------- a fight ----------

/**
 * Play a sequence of actions on a target. s: {
 *   build, data, target (from computeStats or plainTarget, with kind: "champion" | "dummy" | "camp" | "dragon" | "epic" | "minion"),
 *   actions: ["A", "Q", ...], ranks: { Q: 3 }, crits: "average" | "never" | "always",
 *   parts: { Q: [{...part}] }, onHit: { Q: true }, stacks, onHit can be { share, grow, strikes, stack }: on-hit effects at
 *     that share, grown by grow at no health left; strikes: per strike of a held ability (each tick its share of
 *     them); stack: false, piled parts deal as piled so far without adding a hit (ONHIT in labels.js, Bel'Veth Q and E).
 *   reduce: { armor: 0.3, mr, armorFlat, mrFlat } lasting reductions on the target, amps: [0.1] damage changes,
 *   timed: [{ slot, by, take: { armor: 0.25 }, give: { as: 0.4 }, seconds, hits }] what starts when that ability (or one in by) is
 *     cast, after its damage: reductions on the target, and attack speed for the next attacks (up to hits of them),
 *   fight: { seconds, attack, casts: [{ key, cd, fixed, held, charges, combo }] } instead of actions: attack and cast whatever is ready until the
 *     target is dead or the time is up. cd is before haste, or the seconds between casts when fixed. With charges, cd is the
 *     refresh of one charge, one at a time (Vi E). combo: cast only in the opening. Form swappers: form (0 or 1) casts only
 *     in that form, and the one cast with swap switches form (back: the ability cast when it swaps back to form 0); after the opening it is cast when the current form has
 *     nothing ready and the other form has something ready (Nidalee, Jayce, Elise). Every fight starts in form 0.
 *   channeled: ["R"] the opening's first cast of each skips its held before time (channelled out of sight).
 *   castTimes: { Q: 0, Qr: 0 } seconds each cast takes (Qr: Q's recasts), 0.25 when not listed (CAST_TIMES in labels.js).
 *   opening: ["Q", "A", ...] played first in a fight, a combo: an ability still on cooldown is a recast, which only takes time
 *     unless recasts has it. recasts: { Q: [{ parts, scale, moved }] } (RECASTS in labels.js).
 *   endless: keep going past the target's death (the duel adds the other side's healing itself).
 *   ramps: { Q: { less, more, max, seconds } } a stack each time the ability hits: less seconds off its cooldown and
 *     more (a fraction) damage per stack, up to max, each hit refreshing them for seconds (Hecarim Q; RAMPS in labels.js).
 *   resets: { W: ["Q"] } casting W makes Q ready again (Qiyana; RESETS in labels.js).
 *   dashes: ["E"] casting E (not a recast) is a dash, leap or blink: Sudden Impact is armed from then (DASHES in labels.js).
 *   shells: SHELLS in labels.js: attacks before a reload (Graves).
 *   swings: ["Q"] casting Q resets the attack timer: the next attack can come right after it (Rengar; SWINGS in labels.js).
 *   timed entries with strong count only for an empowered cast (empower), with weak only for a plain one.
 *   needs: { E: { stacks: 4, from: { A: 1, W: 2 } } } the ability waits until the caster's attacks (A) and casts put that
 *     many stacks on the target, and spends them; with lock, none can be put for that many seconds after (Sejuani's frost; NEEDS in labels.js). In an opening it is skipped.
 *   mark: { by: ["Q"], seconds, more: { Q2: 0.3 }, cd: { W2: 2.5 } } an ability in by that deals damage marks the target
 *     for seconds; while marked, the abilities in more deal that fraction more, and those in cd are ready again after
 *     that many seconds instead of their cooldown (Nidalee's Hunted; MARKS in labels.js).
 *   empower: { max: 4, start: 1, by: ["Q", "W", "E"], parts: { Q: [1] } } each cast in by gains a stack (gain, default 1), starting from start;
 *     at max the next cast in by is empowered instead: it deals only its parts listed in parts (counted once, even when
 *     their times is 0), spends every stack and gains none (Rengar's Ferocity; EMPOWER in labels.js); attacks: stacks
 *     each attack gains too, feed: casts that gain a stack (gain) but are never empowered (Rek'Sai's Fury).
 *     cdLess: { Q: 0.5 } an empowered cast's cooldown is that share shorter (Taliyah's boulder).
 *   before: { Q: 2 } abilities cast that many seconds before the fight: they start on cooldown, an opening skips them
 *     until they are ready, and the clock casts them once they are (Rengar stacking Ferocity; CONDITIONS in duel.js).
 *   set: ["W"] abilities set before the fight (traps): each is cast at 0 for its effects, taking no time (CONDITIONS in duel.js).
 *   cooling: { P: 12 } seconds left at the start on parts with their own cooldown (cool: Umbra Blades), 0 (ready) when left out.
 *   primed: { everyP0: 3 } attacks already counted at the start toward parts with every (Master Yi's Double Strike from a camp).
 *   charges: { P0: 3 } charges of next-attack parts (after) stored at the start (Sylas' Petricite Burst from a camp).
 *   ramped: { Q: { n, ago } } ramps stacks at the start, the last hit ago seconds before: n stacks until the ramp's seconds - ago.
 *   planted: ["E"] those of set that hit no one (Jarvan IV's standard): no damage, heals or shields, their timed effects still start.
 *   open: ["Q"] abilities whose recast is open at the start (their first cast landed before the fight, in set and before):
 *     the opening's first cast of it is the recast; with no opening the clock casts the recasts at 0 (Lee Sin's Q2).
 *   burst: { share, seconds, again: ["R"] } for seconds from the first damage, each attack and ability also deals share of
 *     what it dealt as magic damage; a cast in again starts the window over (Kayn's Shadow Assassin; CONDITIONS in duel.js).
 *   shadows: { by: { W: 5 }, copies: ["Q"] } a cast in by leaves a shadow for its seconds; each one up repeats the casts in copies.
 *   misses: ["Q"] those casts hit no one (not the ones in set).
 *   cuts: { E: { by, bullets, crit } } each attack takes by seconds a bullet off that cooldown (crit bullets on a crit).
 *   restarts: ["Q"] that cooldown starts again with each of its next-attack charges used; strikes: ["W"] its recast is an attack;
 *   stops: { E: ["W"] } casting E ends the attack speed W gave; timed entries with the same `same` don't add up.
 *   refunds: { E: { W: 3 } } casting E takes 3 s off W's running cooldown.
 *   low on a part: only against a target under half health (or that share of it, when below 1). rest: seconds between two of it.
 *   Parts with on: "first" land once, with the first attack or ability that deals damage, and again after a cast of their
 *   reset slot (Qiyana's passive and W); with attack, only an attack lands them; with start: false, not before the first
 *   cast of reset; a recast with rearm (RECASTS) counts as that cast (Kha'Zix's Unseen Threat after each R). }
 * Returns { total, byType, hits: [{ t, action, label, type, raw, dealt }], heals, shields, casts: [{ t, key }], left, time, died, notes }
 */
export function simulate(s) {
  const { build, data } = s;
  const opt = { ...build.opt };
  const sim = {
    t: 0, hits: [], heals: [], shields: [], casts: [], state: { ...s.primed }, opt, target: { ...s.target }, champion: s.target.kind === "champion" || s.target.kind === "dummy",
    cut: { armor: {}, mr: {} }, flatCut: { armor: {}, mr: {} }, ends: {}, lifts: {}, boosts: {}, done: {}, action: "", build, data, crits: s.crits ?? "average", swings: s.swings,
    recompute() {
      // Stats given on a timer (timed give, other than attack speed) count while they last.
      const extra = { ...build.extra };
      for (const l of Object.values(sim.lifts)) if (l.until > sim.t + 1e-9) for (const [k, v] of Object.entries(l.give)) extra[k] = (extra[k] ?? 0) + v;
      sim.me = computeStats({ ...build, opt, extra }, data);
    },
    /** Recompute once a timed stat has run out. */
    settle() {
      const over = Object.entries(sim.lifts).filter(([, l]) => l.until <= sim.t + 1e-9);
      if (!over.length) return;
      for (const [k] of over) delete sim.lifts[k];
      sim.recompute();
    },
    /** Whether something with a cooldown can happen now; if so it just did. */
    ready(key, cd = Infinity) {
      if (sim.done[key] !== undefined && sim.t - sim.done[key] < cd - 1e-9) return false;
      sim.done[key] = sim.t;
      return true;
    },
    count(key, n = 1) { return (sim.state[key] = (sim.state[key] ?? 0) + n); },
    /** Build up a stat effect that's left on "auto". */
    stack(key, max, n = 1) {
      if (typeof build.opt?.[key] === "number") return;
      const v = Math.min(max, (opt[key] ?? 0) + n);
      if (v !== opt[key]) { opt[key] = v; sim.recompute(); }
    },
    x(rank) {
      return { rank, level: build.level, me: sim.me, target: sim.target, melee: sim.me.melee, stacks: s.stacks, buffs: s.buffs, low: sim.target.currentHp / sim.target.hp.total < 0.5, epics: sim.me.epics };
    },
    resist(type) {
      if (type === "true") return 0;
      const k = type === "physical" ? "armor" : "mr";
      const live = (o) => Object.entries(o).filter(([key]) => !(sim.ends[key] <= sim.t + 1e-9)).map(([, v]) => v);
      const sum = (o) => live(o).reduce((a, b) => a + b, 0);
      const cut = 1 - live(sim.cut[k]).reduce((n, v) => n * (1 - v), 1);
      return effectiveResist(sim.target[k].total, {
        flatCut: sum(sim.flatCut[k]), cut,
        pen: k === "armor" ? sim.me.armorPen.total : sim.me.magicPenPct.total, flatPen: k === "armor" ? sim.me.lethality.total : sim.me.magicPen.total,
      });
    },
    /** kind: attack, onhit, ability, proc or dot. */
    deal(type, raw, label, kind, more = {}) {
      if (!(raw > 0)) return 0;
      if (type === "adaptive") type = sim.me.adType ? "physical" : "magic";
      const hit = { t: sim.t, action: sim.action, type, raw, label, kind, ...(sim.chan && { chan: sim.chan }), ...more };
      let amp = 1;
      if (kind !== "pure") for (const f of effects) amp *= f.rule.amp?.(sim, hit, f) ?? 1;
      for (const a of s.amps ?? []) amp *= 1 + a;
      hit.amp = amp;
      hit.dealt = raw * amp * mitigation(sim.resist(type));
      if (sim.me.healsReceived.total) hit.heals = sim.me.healsReceived.total; // for life steal and omnivamp in duels
      // Life steal, omnivamp and healing from abilities only (Ambessa's R), as they are now: for duels.
      hit.vamp = sim.me.omnivamp.total + (["attack", "onhit"].includes(kind) ? sim.me.lifesteal.total : 0) + (kind === "ability" ? sim.me.abilityVamp.total : 0);
      sim.hits.push(hit);
      sim.target.currentHp = Math.max(s.endless ? 1 : 0, sim.target.currentHp - hit.dealt);
      sim.target.missingHp = sim.target.hp.total - sim.target.currentHp;
      if (sim.target.currentHp <= 0) sim.died ??= sim.t;
      for (const f of effects) f.rule.damaged?.(sim, hit, f);
      const b = s.burst;
      if (b && sim.champion && kind !== "pure" && hit.dealt > 0) {
        sim.state.burst ??= sim.t;
        if (sim.t - sim.state.burst <= b.seconds + 1e-9) sim.deal("magic", hit.dealt * b.share, "Shadow Assassin", "pure", { burst: true, ...(more.slot && { slot: more.slot }) });
      }
      return hit.dealt;
    },
    /** missing: a share of the healer's own missing health on top, worked out where its health is known (duels). */
    heal(amount, label, missing = 0) {
      const f = (1 + sim.me.healPower.total) * (1 + sim.me.healsReceived.total);
      if (amount > 0) sim.heals.push({ t: sim.t, action: sim.action, label, amount: amount * f, ...(sim.chan && { chan: sim.chan }), ...(missing > 0 && { missing: missing * f }) });
    },
    shield(amount, label) { if (amount > 0) sim.shields.push({ t: sim.t, action: sim.action, label, amount: amount * (1 + sim.me.healPower.total) * (1 + sim.me.shieldsReceived.total) }); },
  };
  const effects = effectsOf(build, data);
  for (const f of effects) for (const c of f.rule.controls ?? []) {
    const key = `${f.id}.${c.key}`;
    if (c.auto && typeof opt[key] !== "number") opt[key] = 0;
  }
  sim.recompute();
  for (const k of ["armor", "mr"]) { sim.cut[k].hand = s.reduce?.[k] ?? 0; sim.flatCut[k].hand = s.reduce?.[`${k}Flat`] ?? 0; }

  // Parts that count on one attack only (once), or on the attacks after a cast (after: how many, max: saved up at most).
  const charges = new Map(Object.entries(s.charges ?? {})), charged = new Map(); // charges: stored before the fight (Sylas from a camp)
  const partKey = (slot, p) => `${slot}${s.parts[slot].indexOf(p)}`;
  // cool: the slot's parts with a cooldown that attacks shorten (Umbra Blades) go off together when it's ready, which
  // starts it again; every attack that isn't theirs takes less seconds off. s.cooling: { P: seconds left at the start }.
  const cools = new Map(Object.entries(s.cooling ?? {}));
  const due = (slot, p) => {
    if (p.cool) {
      const key = `cool${slot}`;
      if (charged.has(key)) return charged.get(key);
      const ok = sim.t >= (cools.get(slot) ?? 0) - 1e-9;
      if (ok) cools.set(slot, sim.t + evaluate(p.cool.every, sim.x(1)));
      charged.set(key, ok);
      return ok;
    }
    if (!p.once && !p.after) return true;
    const key = partKey(slot, p);
    if (charged.has(key)) return charged.get(key); // decided for this attack already
    const ok = p.once ? !charges.get(key) : (charges.get(key) ?? 0) > 0;
    if (ok) charges.set(key, p.once ? 1 : charges.get(key) - 1);
    charged.set(key, ok);
    return ok;
  };
  // Parts whose count follows the combo (follow): stacks put on the target by attacks and abilities before this one.
  const marks = new Map();
  const marked = (key, f) => {
    const m = marks.get(key);
    return !m || (f.for && sim.t - m.at > f.for + 1e-9) ? 0 : m.n;
  };
  const mark = (from) => {
    for (const [slot, parts] of Object.entries(s.parts ?? {})) for (const p of parts) {
      const add = p.follow && (from === "A" ? 1 : p.follow.abilities?.[from] ?? 0);
      if (!add) continue;
      const key = partKey(slot, p), n = marked(key, p.follow) + add;
      marks.set(key, { n: p.follow.cycle ? n % p.follow.cycle : Math.min(p.follow.max ?? Infinity, n), at: sim.t });
    }
  };
  /** perAs: one more time per that much bonus attack speed, in % (Bel'Veth's E strikes: 40), rounded down. */
  const timesOf = (p) => p.times + (p.perAs && p.times ? Math.floor(((sim.me.as.bonus ?? 0) * 100 + 1e-9) / p.perAs) : 0);
  /** A part as it counts now: { part, times }. */
  const now = (slot, p) => {
    const f = p.follow;
    if (!f) return { part: p, times: timesOf(p) };
    const n = Math.max(0, marked(partKey(slot, p), f) + (f.plus ?? 0));
    if (f.term !== undefined) return { part: { ...p, terms: p.terms.map((t, i) => (i === f.term ? { ...t, scale: t.scale * n } : t)) }, times: p.times };
    if (!f.keep) marks.delete(partKey(slot, p));
    return { part: p, times: n };
  };
  // strong: the parts of an empowered cast (empower in simulate), which charge instead of its plain ones and count once.
  const boosted = new Set();
  const charge = (from, strong = null) => {
    charged.clear();
    for (const [slot, parts] of Object.entries(s.parts ?? {})) for (const [i, p] of parts.entries()) {
      if (!p.after || p.once || !(p.by ? p.by.includes(from) : slot === from || slot === "P")) continue;
      const key = partKey(slot, p);
      if (slot === from && strong) { if (!strong.includes(i)) continue; boosted.add(key); }
      else if (slot === from && s.empower?.by.includes(from) && !p.times && s.empower.parts?.[from]?.includes(i)) continue;
      charges.set(key, Math.min(p.max ?? p.after, (charges.get(key) ?? 0) + p.after * (p.casts?.[from] ?? 1)));
    }
  };
  /** Parts dealt with the first damaging attack or ability (on: "first"), then not until a cast of their reset slot. */
  // attack: only an attack lands them (Kha'Zix's Unseen Threat); start: false, not ready until the first cast of reset.
  // arm: ready only from the first cast of that slot, once (the opening's distance: Hecarim's charge never rides a plain Q).
  const spent = new Set(), armed = new Set();
  for (const [slot, parts] of Object.entries(s.parts ?? {})) for (const p of parts) if (p.on === "first" && (p.start === false || p.arm)) spent.add(partKey(slot, p));
  const firsts = (attack = false) => {
    for (const [slot, parts] of Object.entries(s.parts ?? {})) for (const p of parts) {
      const key = partKey(slot, p);
      if (p.on !== "first" || !p.times || spent.has(key) || (p.attack && !attack) || (s.ranks?.[slot] ?? 1) < 1) continue;
      spent.add(key);
      sim.deal(p.type, partAmount(p, sim.x(s.ranks?.[slot] ?? 1)) * p.times, `${slot} first hit`, "ability", { slot });
    }
  };
  const rearm = (from) => {
    for (const [slot, parts] of Object.entries(s.parts ?? {})) for (const p of parts) {
      const key = partKey(slot, p);
      if (p.on === "first" && [p.reset].flat().includes(from)) spent.delete(key);
      if (p.on === "first" && p.arm === from && !armed.has(key)) { armed.add(key); spent.delete(key); }
    }
  };
  /**
   * pile: seconds the target stays marked; each hit while marked counts one more time than the last, a hit refreshing the
   * mark (Bel'Veth R: the nth attack in a row deals n times its true damage). An attack's repeat counts as the same hit.
   */
  const pileOf = (slot, p) => {
    const m = p.pile && sim.state[`pile${slot}${s.parts[slot].indexOf(p)}`];
    return !p.pile ? 1 : m && sim.t < m.until - 1e-9 ? m.n : 1;
  };
  const pile = (slot, p) => {
    if (!p.pile) return 1;
    const key = `pile${slot}${s.parts[slot].indexOf(p)}`, m = sim.state[key];
    const n = m && sim.t < m.until - 1e-9 ? m.n + 1 : 1;
    sim.state[key] = { n, until: sim.t + p.pile };
    return n;
  };
  /** Whether the target is below a part's health limit (low: true or 1 for half, else the share). */
  const under = (low) => sim.target.currentHp / sim.target.hp.total < (low < 1 ? low : 0.5);
  /** On-hit effects. repeat: an attack's second time, without what one attack does only once. keep: piles don't grow. */
  const onHits = (share = 1, repeat = false, keep = false) => {
    for (const f of effects) f.rule.onHit?.(sim, f, share);
    for (const [slot, parts] of Object.entries(s.parts ?? {})) for (const p of parts) {
      if (repeat && (p.once || p.after || p.cool)) continue;
      if (p.form !== undefined && p.form !== (sim.state.side ?? 0)) continue; // a swapped form's own attacks (Elise)
      if (p.on !== "attack" || !p.times || (s.ranks?.[slot] ?? 1) < 1 || (p.low && !under(p.low)) || !due(slot, p)) continue;
      if (p.rest && !sim.ready(`rest${slot}`, p.rest)) continue;
      if (p.after && s.restarts?.includes(slot)) sim.state[`restart${slot}`] = sim.t;
      if (p.every && sim.count(`every${slot}${parts.indexOf(p)}`) % p.every) continue;
      if (p.every) for (const [k, o] of Object.entries(s.procs ?? {})) if (o.cut?.[slot]) sim.state[`procReady${k}`] = (sim.state[`procReady${k}`] ?? 0) - o.cut[slot];
      const c = now(slot, p), x = sim.x(s.ranks?.[slot] ?? 1);
      const amount = partAmount(c.part, x) * c.times * share * (1 + boostOf(partKey(slot, p), p, x)) * (repeat || keep ? pileOf(slot, p) : pile(slot, p));
      if (p.type === "heal") sim.heal(amount, slot); else if (p.type === "shield") sim.shield(amount, slot);
      else {
        // left: charges of a cast's next attacks still to come after this one (the nth attack's crowd control: duel.js)
        const dealt = sim.deal(p.type, amount, `${slot} on attack`, "onhit", { slot, ...(p.after && !p.once && !p.cool && { left: charges.get(partKey(slot, p)) ?? 0 }) });
        if (p.drain && sim.champion) sim.heal(dealt * p.drain, slot); // a share of what it dealt, against champions (Viego's Q)
      }
    }
  };
  /** On-hit effects from an ability (onHit[slot] true or { share, grow, stack }), scaled by share (strikes of a held one). */
  const abilityOnHits = (slot, share = 1) => {
    const o = s.onHit?.[slot];
    if (!o) return;
    if (o === true) return onHits(share);
    const missing = sim.target.hp.total > 0 ? Math.min(1, sim.target.missingHp / sim.target.hp.total) : 0;
    onHits((o.share ?? 1) * (1 + (o.grow ?? 0) * missing) * share, false, o.stack === false);
  };
  /** The parts that take the place of the normal attack damage, such as Jinx's rockets: [slot, parts]. */
  const instead = () => {
    for (const [slot, parts] of Object.entries(s.parts ?? {})) {
      const list = (s.ranks?.[slot] ?? 1) < 1 ? [] : parts.filter((q) => q.on === "instead" && (q.times || boosted.has(partKey(slot, q))) && !["heal", "shield"].includes(q.type) && due(slot, q));
      if (list.length) return [slot, list.map((q) => (q.times ? q : { ...q, times: 1 }))];
    }
    return null;
  };
  /**
   * A form a cast turns on (s.dragon: Shyvana's Dragon Form): its bar starts full, drains by the second and fills by
   * strike; bonus health and the form's own parts while it lasts. sim.forms: [{ t, until }].
   */
  const D = s.dragon;
  sim.forms = [];
  const inForm = () => {
    const f = sim.state.form;
    if (!f) return false;
    if (f.fury - D.drain * (sim.t - f.at) > 1e-9) return true;
    const end = f.at + f.fury / D.drain;
    sim.forms.at(-1).until = end;
    sim.state.form = null;
    if (sim.lifts.dragon) { sim.lifts.dragon.until = end; sim.settle(); }
    return false;
  };
  const struck = () => {
    if (!D || !inForm()) return;
    const f = sim.state.form;
    f.fury = Math.min(D.bar, f.fury - D.drain * (sim.t - f.at) + D.gain * D.mult);
    f.at = sim.t;
  };
  const transform = () => {
    sim.state.form = { fury: D.bar, at: sim.t };
    sim.forms.push({ t: sim.t, until: Infinity });
    if (D.health) { sim.lifts.dragon = { give: { hp: D.health }, until: Infinity }; sim.recompute(); }
  };
  const formed = (slot, i) => !!D?.parts.some(([k, n]) => k === slot && n === i);
  const attack = () => {
    sim.settle();
    charged.clear();
    const [slot, other] = instead() ?? [];
    if (other?.[0].spell) {
      // The attack counts as an ability, such as Azir's soldiers: no critical strikes, and on-hit effects only if the ability applies them.
      other.forEach((p, i) => sim.deal(p.type, partAmount(p, sim.x(s.ranks?.[slot] ?? 1)) * p.times, "Ability", "ability", { slot, first: i === 0, aoe: s.aoe?.[slot] }));
      for (const f of effects) f.rule.abilityHit?.(sim, f, slot);
      abilityOnHits(slot);
      sim.t += swing();
      return;
    }
    for (const f of effects) f.rule.beforeAttack?.(sim, f);
    const { ad, crit, critDamage } = sim.me;
    const chance = sim.crits === "always" ? 1 : sim.crits === "never" ? 0 : crit.total;
    const forced = sim.state.critNext;
    const critical = (n, p) => n * (1 + (p?.critMult ?? 1) * (critDamage.total - 1));
    const amount = (p) => (p ? partAmount(p, sim.x(s.ranks?.[slot] ?? 1)) : ad.total);
    const normal = (p) => amount(p) * (p?.times ?? 1);
    const crits = (p) => critical(amount(p) * (p?.critTimes && p.times ? p.critTimes : p?.times ?? 1), p);
    const hit = (p) => (forced ? Math.max(normal(p), crits(p) * forced, normal(p) + chance * (crits(p) - normal(p))) : normal(p) + chance * (crits(p) - normal(p)));
    sim.state.critNext = 0;
    // Parts of one attack land together, so they count as one hit per damage type.
    const sums = new Map();
    for (const p of other ?? [null]) sums.set(p?.type ?? "physical", (sums.get(p?.type ?? "physical") ?? 0) + hit(p));
    for (const [type, raw] of sums) sim.deal(type, raw, forced ? "Attack (critical)" : "Attack", "attack");
    if (s.empower?.attacks) sim.state.empower = Math.min(s.empower.max, (sim.state.empower ?? s.empower.start ?? 0) + s.empower.attacks);
    struck();
    firsts(true);
    onHits();
    for (const [slot, parts] of Object.entries(s.parts ?? {})) {
      const p = parts.find((q) => q.cool && q.times);
      if (p && charged.get(`cool${slot}`) === false) cools.set(slot, cools.get(slot) - p.cool.less);
    }
    for (const f of effects) if (f.rule.again?.(sim, f)) onHits(1, true);
    mark("A");
    procs("A");
    pump("A");
    for (const l of Object.values(sim.lifts)) if (l.hits && !--l.hits) { l.until = sim.t; sim.settle(); } // for the next attacks only (Udyr's W)
    for (const [k, o] of Object.entries(s.cuts ?? {})) sim.state[`sooner${k}`] = (sim.state[`sooner${k}`] ?? 0) + o.by * (o.bullets + (o.crit - o.bullets) * Math.min(1, sim.me.crit.total));
    for (const f of effects) f.rule.afterAttack?.(sim, f);
    sim.t += swing();
  };
  /** Seconds to the next attack, with attack speed from timed buffs (each used up by one attack, if counted). */
  const swing = () => {
    let more = 0;
    for (const h of Object.values(fast)) if (sim.t < h.until - 1e-9 && h.hits > 0) { more += h.as; h.hits--; }
    const ratio = build.champ?.stats?.asRatio ?? sim.me.as.base;
    const wait = 1 / Math.min(AS_CAP, sim.me.as.total + ratio * more), g = s.shells;
    if (!g) return wait;
    // An empty gun: the next attack waits for the reload too, which attack speed from items shortens less.
    const left = (sim.state.shells ?? g.shells) - 1;
    sim.state.shells = left > 0 ? left : g.shells;
    if (left > 0) return wait;
    const L = build.level - 1, grown = ((build.champ?.stats?.asL ?? 0) / 100) * L * (0.7025 + 0.0175 * L);
    const reload = 1 / (g.rate + g.level * L + g.bonus * Math.min(1, Math.max(0, sim.me.as.bonus - grown + more) / 1.5));
    sim.state.reloading = sim.t + Math.max(wait, reload);
    return Math.max(wait, reload);
  };
  /** A cast that puts a shell back: mid-reload it is the only one, else one more. */
  const load = (key) => {
    const g = s.shells;
    if (g?.load.includes(key)) { sim.state.shells = sim.t < (sim.state.reloading ?? -1) - 1e-9 ? 1 : Math.min(g.shells, (sim.state.shells ?? g.shells) + 1); sim.state.reloading = -1; }
  };
  /** Attack speed started by casts (timed): key -> { as, until, hits left }. */
  const fast = {};
  /** How much more a part deals now from timed more and pack (sim.boosts: key -> { more, pack, until }). */
  const boostOf = (key, p, x) => {
    let v = 0;
    for (const b of Object.values(sim.boosts)) if (b.until > sim.t + 1e-9) {
      v += b.more?.[key] ?? 0;
      const n = b.pack?.[key] && p.many !== undefined ? evaluate(p.many, x) : 0;
      if (n > 0) v += b.pack[key] / n;
    }
    return v;
  };
  /** What an ability leaves on the target when cast, such as Garen's armor shred: from now, for its seconds. */
  const leave = (slot, strong = false, recast = false) => {
    for (const [i, t] of (s.timed ?? []).entries()) {
      if (!(t.by ?? [t.slot]).includes(slot) || (t.strong && !strong) || (t.weak && strong) || (t.again && !recast)) continue;
      const key = `timed${i}`;
      for (const [k, v] of Object.entries(t.take ?? {})) (k.endsWith("Flat") ? sim.flatCut : sim.cut)[k.startsWith("armor") ? "armor" : "mr"][key] = v;
      if (t.give?.as) fast[t.same ?? key] = { as: t.give.as, until: Math.max(sim.t + t.seconds, t.same ? fast[t.same]?.until ?? 0 : 0), hits: t.hits ?? Infinity };
      const { as: _, ...stats } = t.give ?? {};
      if (Object.keys(stats).length) { sim.lifts[key] = { give: stats, until: sim.t + t.seconds, ...(t.hits && { hits: t.hits }) }; sim.recompute(); }
      if (t.more || t.pack) sim.boosts[key] = { more: t.more, pack: t.pack, until: sim.t + t.seconds };
      sim.ends[key] = sim.t + t.seconds;
    }
  };
  /** recast: { spec, n } for the nth recast (RECASTS), which deals only its own parts. */
  /** Seconds a cast takes (castTimes: { Q: 0, Qr: 0 }, Qr for its recasts; 0.25 when not listed). */
  const castTime = (slot, recast) => (recast ? s.castTimes?.[`${slot}r`] : undefined) ?? s.castTimes?.[slot] ?? 0.25;
  const shadows = {}; // by the cast that left it: when it goes
  /** A channel crowd control can end (breaks in HELD), put on its hits and heals so a duel can end it early. ready: its full cooldown. */
  const channel = (slot, seconds, breaks) => ({ key: slot, start: sim.t, end: sim.t + seconds, ready: sim.t + cdOf(s.fight?.casts.find((x) => x.key === slot) ?? { key: slot, cd: 0 }), ...(breaks === "share" && { share: true }) });
  const cast = (slot, held, until = Infinity, recast = null, quiet = !recast && !!s.misses?.includes(slot)) => {
    sim.settle();
    const rank = s.ranks?.[slot] ?? 1;
    if (rank < 1) return;
    const moved = recast ? null : (s.recasts?.[slot] ?? []).filter((r) => r.moved).flatMap((r) => r.parts ?? []);
    // gate: { key: "Q2", cd, parts, instead } that cast deals parts instead of its usual ones, at most once per cd (Jayce's Acceleration Gate).
    const g = !recast && s.gate?.key === slot ? s.gate : null, gated = g && sim.t >= (sim.state.gate ?? 0) - 1e-9;
    if (gated) sim.state.gate = sim.t + cdOf({ key: "gate", cd: g.cd });
    const skip = (i) => (g && (gated ? g.instead : g.parts).includes(i)) || (recast ? !!recast.spec.parts && !recast.spec.parts.includes(i) : moved.includes(i));
    const strong = !recast && s.empower?.by.includes(slot) ? empowered() : false;
    // Casts that only feed stacks, never empowered themselves (Rek'Sai's Prey Seeker and Un-burrow: 25 Fury each).
    if (!recast && s.empower?.feed?.includes(slot)) sim.state.empower = Math.min(s.empower.max, (sim.state.empower ?? s.empower.start ?? 0) + (s.empower.gain ?? 1));
    const strongParts = strong ? s.empower.parts?.[slot] ?? [] : null;
    // An empowered cast with a shorter cooldown (Taliyah's boulder on Worked Ground: 50% less); a plain one, the full one.
    if (!recast && s.empower?.cdLess?.[slot] !== undefined) cutCd[slot] = strong ? s.empower.cdLess[slot] : 0;
    for (const k of recast ? [] : s.stops?.[slot] ?? []) for (const [i, t] of (s.timed ?? []).entries()) if (t.slot === k && fast[t.same ?? `timed${i}`]) fast[t.same ?? `timed${i}`].until = sim.t;
    const chan = held?.before && held.breaks && !recast ? channel(slot, held.before, held.breaks) : undefined;
    sim.casts.push({ t: sim.t, key: slot, ...(chan && { chan }), recast: recast?.n ?? 0, ...(held?.before && !recast && { wait: held.before }), ...(strong && { empowered: true }) });
    if (!recast && s.dashes?.includes(slot)) sim.state.dashed = sim.t;
    const copies = 1 + (s.shadows?.copies.includes(slot) ? Object.values(shadows).filter((u) => u > sim.t + 1e-9).length : 0);
    if (!recast && s.shadows?.by[slot]) shadows[slot] = sim.t + s.shadows.by[slot];
    for (const f of effects) f.rule.onCast?.(sim, f, slot);
    charge(slot, strongParts);
    if (!recast || recast.spec.rearm) rearm(slot); // a recast that re-enters stealth arms Unseen Threat again
    if (held?.over && !recast) { during(slot, rank, held.over, until, held.breaks); sim.chan = undefined; leave(slot, !!strong); return; }
    const early = held?.before && held.shielded && !recast;
    if (early) for (const p of s.parts?.[slot] ?? []) if (p.type === "shield" && p.on === "cast" && p.times) sim.shield(partAmount(p, sim.x(rank)) * p.times * (slot[0] === "R" ? ultAmp(effects, sim) : 1), slot);
    if (held?.before && !recast) {
      sim.t = Math.min(sim.t + held.before, until);
      for (const f of effects) f.rule.tick?.(sim, f);
      if (sim.died !== undefined || sim.t >= until - 1e-9) return;
    }
    sim.chan = chan;
    if (!recast && s.burst?.again?.includes(slot)) sim.state.burst = sim.t; // as it lands (Kayn coming out of R)
    let first = true;
    const low = sim.x(rank).low; // parts marked low count only against a target below half health when the cast starts
    if (D && slot === D.by && !recast) transform();
    const dragon = !!D && inForm();
    for (const [i, p] of (s.parts?.[slot] ?? []).entries()) {
      const form = formed(slot, i);
      if ((form && !dragon) || (early && p.type === "shield")) continue;
      const c = p.on === "cast" && !quiet && !skip(i) && (!p.low || low) && (!strong || strongParts.includes(i)) ? (strong ? { part: p, times: p.times || 1 } : form ? { part: p, times: D.times?.[`${slot}${i}`] ?? 1 } : now(slot, p)) : null;
      if (!c?.times) continue;
      // The caster's own missing health (Shyvana's dragon W heal): the share goes with the heal, the rest is worked out here.
      const own = p.type === "heal" && D?.self?.some(([k, n]) => k === slot && n === i);
      const part = own ? { ...c.part, terms: c.part.terms.filter((t) => t.of !== "missingHp") } : c.part;
      const missing = own ? c.part.terms.filter((t) => t.of === "missingHp").reduce((v, t) => v + evaluate(t.e, sim.x(rank)) * t.scale, 0) * c.times : 0;
      const amount = partAmount(part, sim.x(rank)) * c.times * copies * (recast?.spec.scale ?? 1) * (1 + (s.ramps?.[slot]?.more ?? 0) * rampOf(slot)) * (1 + (hunted() ? s.mark.more?.[slot] ?? 0 : 0));
      if (p.type === "heal") sim.heal(amount * (slot[0] === "R" ? ultAmp(effects, sim) : 1), slot, missing);
      else if (p.type === "shield") sim.shield(amount * (slot[0] === "R" ? ultAmp(effects, sim) : 1), slot);
      else {
        const dealt = sim.deal(p.type, amount, p.dot ? "Damage over time" : "Ability", p.dot ? "dot" : "ability", { slot, first, aoe: s.aoe?.[slot], ...(part.terms.length && part.terms.every((t) => t.of === "currentHp") && { current: true }) });
        if (p.drain && sim.champion) sim.heal(dealt * p.drain, slot); // a share of what it dealt (Darkin Slayer's Q, W and R)
        first = false;
      }
    }
    if (!first) struck();
    if (!first) firsts();
    if (!first) for (const f of effects) f.rule.abilityHit?.(sim, f, slot);
    if (!first) abilityOnHits(slot);
    if (!first) procs(slot);
    if (!first) for (const [k, parts] of Object.entries(s.parts ?? {})) {
      const c = parts.find((q) => q.cool?.cast && q.times)?.cool;
      if (c && cools.has(k)) cools.set(k, cools.get(k) - (c.by?.[slot] ?? c.cast));
    }
    if (!first) pump(slot);
    const ramp = s.ramps?.[slot];
    if (!first && ramp) sim.state[`ramp${slot}`] = { n: Math.min(ramp.max, rampOf(slot) + 1), until: sim.t + ramp.seconds };
    if (!first && s.mark?.by?.includes(slot)) sim.state.marked = sim.t + s.mark.seconds;
    mark(slot);
    leave(slot, !!strong, !!recast);
    sim.chan = undefined;
    sim.t += castTime(slot, !!recast);
  };
  /**
   * procs: { P: { by: ["Q"], seconds: 3 } } that slot's cast parts land with each ability hit of by (Lillia's Dream Dust),
   * as that slot's own hits and heals. One within seconds of the last refreshes it: it adds only the time since.
   */
  const procs = (from) => {
    for (const [slot, o] of Object.entries(s.procs ?? {})) {
      if (!o.by.includes(from)) continue;
      if (o.cd > 0) {
        if (sim.t < (sim.state[`procReady${slot}`] ?? 0) - 1e-9) continue;
        sim.state[`procReady${slot}`] = sim.t + o.cd;
      }
      const last = sim.state[`proc${slot}`];
      sim.state[`proc${slot}`] = sim.t;
      const lost = last === undefined || !(o.seconds > 0) ? 0 : Math.max(0, 1 - (sim.t - last) / o.seconds); // of the last one's time
      const key = `procs${slot}`, before = lost > 0 || last === sim.t ? sim.state[key] ?? 0 : 0;
      const n = o.stacks ? Math.min(o.stacks.max, before + 1) : 1;
      const power = (k) => (o.stacks ? (k < o.stacks.from ? 0 : 1 + (k - o.stacks.from) * o.stacks.more) : 1);
      const share = power(n) - (o.stacks ? power(before) : 1) * lost;
      sim.state[key] = n;
      if (share <= 0) continue;
      const was = sim.action;
      sim.action = slot;
      for (const p of (s.parts?.[slot] ?? []).filter((q) => q.on === "cast" && q.times)) {
        const amount = partAmount(p, sim.x(1)) * p.times * share;
        if (p.type === "heal") sim.heal(amount, slot);
        else if (p.type === "shield") sim.shield(amount, slot);
        else {
          sim.deal(p.type, amount, p.dot ? "Damage over time" : "Ability", p.dot || o.stacks ? "dot" : "ability", { slot, first: false });
          if (o.heal && sim.champion) sim.heal(amount * o.heal, slot);
        }
      }
      sim.action = was;
    }
  };
  /** grows: { P: { by: { A: 1 }, max, each, full, seconds } } stacks of bonus attack damage from hitting (GROWS in labels.js). */
  const fulls = []; // { t, action, seconds }: each time a hit leaves the stacks at max
  const pump = (from) => {
    if (!sim.champion) return;
    for (const [slot, g] of Object.entries(s.grows ?? {})) {
      if (!g.by[from]) continue;
      const key = `grow${slot}`, had = sim.lifts[key], live = had && had.until > sim.t + 1e-9;
      const n = Math.min(g.max, (live ? sim.state[key] : 0) + g.by[from]);
      const ad = n * g.each * (n >= g.max ? g.full : 1) * (sim.me.ad.total - (had?.give.ad ?? 0));
      sim.state[key] = n;
      sim.lifts[key] = { give: { ad }, until: sim.t + g.seconds };
      if (Math.abs(ad - (had?.give.ad ?? 0)) > 1e-9) sim.recompute();
      if (n >= g.max) fulls.push({ t: sim.t, action: from, seconds: g.seconds });
    }
  };
  /** A held ability: its damage comes evenly, about a quarter of a second apart. Ends early when the target dies. */
  const during = (slot, rank, seconds, until, breaks) => {
    const parts = (s.parts?.[slot] ?? []).filter((p) => p.on === "cast" && p.times);
    const n = Math.max(1, Math.round(seconds / 0.25)), start = sim.t;
    if (breaks) sim.chan = channel(slot, seconds, breaks);
    for (let i = 0; i < n; i++) {
      sim.t = Math.min(start + (i * seconds) / n, until);
      if (i) for (const f of effects) f.rule.tick?.(sim, f);
      if (sim.died !== undefined || sim.t >= until - 1e-9) return;
      let dealt = false;
      for (const p of parts) {
        if (p.last && i < n - 1) continue; // all of it with the last tick
        const amount = partAmount(p, sim.x(rank)) * timesOf(p) * (p.last ? n : 1), power = slot[0] === "R" ? ultAmp(effects, sim) : 1;
        if (p.type === "heal") sim.heal((amount * power) / n, slot);
        else if (p.type === "shield") { if (!i) sim.shield(amount * power, slot); } else {
          sim.deal(p.type, amount / n, p.dot ? "Damage over time" : "Ability", p.dot ? "dot" : "ability", { slot, first: !i && !dealt, aoe: s.aoe?.[slot] });
          if (p.feeds && sim.champion) sim.heal((amount / n) * evaluate(p.feeds, sim.x(rank)) / 100, slot);
          dealt = true;
        }
      }
      if (dealt && !i) for (const f of effects) f.rule.abilityHit?.(sim, f, slot);
      // strikes: each tick carries its share of the strikes' on-hit effects; otherwise they apply once, with the first damage.
      if (dealt && s.onHit?.[slot]?.strikes) abilityOnHits(slot, Math.max(0, ...parts.map(timesOf)) / n);
      else if (dealt && !i) abilityOnHits(slot);
    }
    sim.t = Math.min(start + seconds, until);
  };
  /** A cast that builds or spends empower stacks (Ferocity): true when this one is empowered. */
  const empowered = () => {
    const e = s.empower, n = sim.state.empower ?? e.start ?? 0;
    if (n >= e.max - 1e-9) { sim.state.empower = 0; return true; }
    sim.state.empower = Math.min(e.max, n + (e.gain ?? 1)); // gain 0: only the start's stacks (Evelynn's Demon Shade)
    return false;
  };
  /** Whether the target carries the mark now (Hunted). */
  const hunted = () => !!s.mark && sim.t < (sim.state.marked ?? -1) - 1e-9;
  /** Cooldowns set by a cast on a marked target: key -> seconds, instead of cdOf. */
  const fixedCd = {};
  const cutCd = {}; // share of the last cast's cooldown cut (empower cdLess)
  /** Stacks an ability has now (ramps). */
  const rampOf = (slot) => { const r = sim.state[`ramp${slot}`]; return r && sim.t < r.until - 1e-9 ? r.n : 0; };
  /** Ability haste for c now: asHaste adds haste per 1% bonus attack speed (Bel'Veth's Q directions). */
  const hasteOf = (c) => hasteFor(sim.me, c.key) + (c.asHaste ?? 0) * (sim.me.as.bonus ?? 0) * 100;
  const cdOf = (c) => (c.fixed ? c.cd : cooldown(Math.max(0, c.cd - (s.ramps?.[c.key]?.less ?? 0) * rampOf(c.key)), hasteOf(c)));
  /** When c can be cast again. last[key]: the last cast's time, or with charges the times each spent charge is back. */
  const stacked = (key) => !s.needs?.[key] || (sim.state[`need${key}`] ?? 0) >= s.needs[key].stacks - 1e-9;
  /** Stacks the attacks and casts put on the target for abilities that need them. */
  const gain = (from) => { for (const [k, n] of Object.entries(s.needs ?? {})) if (n.from?.[from] && !(sim.t < sim.state[`lock${k}`] - 1e-9)) sim.state[`need${k}`] = (sim.state[`need${k}`] ?? 0) + n.from[from]; };
  const readyAt = (c, last) => {
    const l = last[c.key];
    if (l === undefined) return 0;
    // An area's own cooldown (zone): haste cuts only what is left once it ends.
    if (s.zone?.by === c.key) return l + s.zone.seconds + cooldown(Math.max(0, c.cd - s.zone.seconds), hasteOf(c));
    if (!c.charges) return Math.max(l, sim.state[`restart${c.key}`] ?? -Infinity) + (fixedCd[c.key] ?? cdOf(c) * (1 - (cutCd[c.key] ?? 0))) - (sim.state[`sooner${c.key}`] ?? 0);
    const back = l.length < c.charges ? 0 : l[l.length - c.charges];
    // gap: seconds between two casts whatever the charges (Bel'Veth's Q between directions)
    return c.gap && last[`${c.key}@`] !== undefined ? Math.max(back, last[`${c.key}@`] + cooldown(c.gap, hasteFor(sim.me, c.key))) : back;
  };
  /**
   * Cast c at t: a charge refreshes after the one before it, or from its own cast when apart (each its own cooldown,
   * like Bel'Veth's Q directions). Abilities it resets are ready again; one with charges gets back its latest one.
   */
  const spend = (c, last, t) => {
    if (s.needs?.[c.key]) { sim.state[`need${c.key}`] = 0; sim.state[`lock${c.key}`] = t + (s.needs[c.key].lock ?? 0); }
    for (const [k, n] of Object.entries(s.refunds?.[c.key] ?? {})) if (typeof last[k] === "number") last[k] -= n;
    // zone: { by, seconds, cd: { Q: 4 } } while the area is up those abilities have that cooldown; its cast cuts a longer one running.
    if (s.zone?.by === c.key) {
      sim.state.zone = t + s.zone.seconds;
      for (const [k, cd] of Object.entries(s.zone.cd)) { const d = s.fight.casts.find((x) => x.key === k); if (d && last[k] !== undefined && readyAt(d, last) > t + cd) fixedCd[k] = t + cd - last[k]; }
    }
    for (const k of s.resets?.[c.key] ?? []) if (Array.isArray(last[k])) last[k] = last[k].slice(0, -1); else delete last[k];
    if (!c.charges) {
      last[c.key] = t;
      delete sim.state[`sooner${c.key}`];
      // refund: that share of the cooldown left after a full channel is given back (Fiddlesticks' W).
      const back = c.held?.refund ? c.held.over + Math.max(0, cdOf(c) - c.held.over) * (1 - c.held.refund) : undefined;
      const fix = back ?? (hunted() ? s.mark.cd?.[c.key] : undefined) ?? (t < (sim.state.zone ?? -1) - 1e-9 ? s.zone.cd[c.key] : undefined);
      if (fix === undefined) delete fixedCd[c.key]; else fixedCd[c.key] = fix;
      return;
    }
    const l = (last[c.key] ?? []).filter((x) => x > t + 1e-9);
    last[c.key] = [...l, (c.apart ? t : Math.max(t, l.at(-1) ?? t)) + cdOf(c)].sort((a, b) => a - b);
    if (c.gap) last[`${c.key}@`] = t;
  };
  /** Attack and cast on a clock. Attacks wait for attack speed, but only the first fifth of that time is spent standing still. */
  const onClock = ({ seconds, attack: attacks, casts }, seed = {}) => {
    const last = { ...seed.last };
    let next = seed.next ?? 0;
    const at = (c) => readyAt(c, last);
    const later = casts.filter((c) => !c.combo && !c.swap); // combo: only in the opening
    const swap = casts.find((c) => c.swap);
    let form = seed.form ?? 0;
    const mine = (c) => c.form === undefined || c.form === form;
    for (let n = 0; n < 5000 && sim.t < seconds - 1e-9 && sim.died === undefined; n++) {
      sim.action = "";
      for (const f of effects) f.rule.tick?.(sim, f);
      if (sim.died !== undefined) break;
      const t = sim.t, ready = later.find((c) => mine(c) && at(c) <= t + 1e-9 && stacked(c.key));
      const other = !ready && swap && at(swap) <= t + 1e-9 && later.some((c) => !mine(c) && at(c) <= t + 1e-9);
      if (other) { const key = form && swap.back ? swap.back : swap.key; sim.action = key; spend(swap, last, t); cast(key, swap.held, seconds); sim.state.side = 1 - form; form = 1 - form; }
      else if (ready) {
        sim.action = ready.key; spend(ready, last, t);
        let held = ready.held;
        if (ready.first) { // goes under (REBURROWS): Fury drains into health, then what she casts down there
          const e = s.empower, n = sim.state.empower ?? e?.start ?? 0, part = Math.min(1, held.before / ready.over);
          if (e && n > 0) { sim.heal(ready.heal * (n / e.max) * part, "P"); sim.state.empower = n * (1 - part); }
          for (const k of ready.first) {
            const c = casts.find((x) => x.key === k);
            if (c && at(c) <= t + 1e-9) { sim.action = k; spend(c, last, t); cast(k, null, seconds); gain(k); }
          }
          sim.action = ready.key;
          held = { ...held, before: Math.max(0, held.before - (sim.t - t)) };
        }
        cast(ready.key, held, seconds); gain(ready.key);
        load(ready.key);
        if (s.swings?.includes(ready.key)) next = Math.min(next, sim.t);
        for (const [i, spec] of (s.recasts?.[ready.key] ?? []).entries()) if (sim.died === undefined && sim.t < seconds - 1e-9) { sim.t = Math.max(sim.t, t + (spec.from ?? 0)); cast(ready.key, null, seconds, { spec, n: i + 1 }); }
        if (s.strikes?.includes(ready.key) && s.recasts?.[ready.key]?.length) next = sim.t + swing();
      }
      else if (attacks && next <= t + 1e-9) {
        sim.action = "A";
        attack(); gain("A");
        next = sim.t;
        sim.t = t + (next - t) / 5;
      } else sim.t = Math.min(t + 0.25, seconds, ...later.filter((c) => mine(c) && stacked(c.key)).map(at), ...(swap ? [Math.max(at(swap), Math.min(...later.filter((c) => !mine(c)).map(at)))] : []), ...(attacks ? [next] : []));
    }
    if (sim.died === undefined) for (const f of effects) f.rule.tick?.(sim, f);
  };
  /** A combo before the fight: abilities in its order, attacks as in onClock. */
  /** Cooldowns already running at the start: before: { Q: seconds ago }. */
  const cooling = (casts) => {
    const last = {};
    for (const [key, ago] of Object.entries(s.before ?? {})) {
      const c = casts.find((x) => x.key === key);
      if (c) last[key] = c.charges ? [cdOf(c) - ago] : -ago;
    }
    return last;
  };
  const open = ({ seconds, casts }) => {
    const seed = { last: cooling(casts), next: 0, form: 0 }, recasts = {}, waiting = new Set(Object.keys(seed.last));
    for (const k of s.open ?? []) waiting.delete(k); // its recast is up now
    const unheld = new Set(s.channeled ?? []); // first casts whose channel was done before the fight
    for (const a of s.opening) {
      if (sim.died !== undefined || sim.t >= seconds - 1e-9) break;
      sim.action = a;
      if (a === "A") {
        sim.t = Math.max(sim.t, seed.next);
        const t = sim.t;
        attack(); gain("A");
        seed.next = sim.t;
        sim.t = t + (seed.next - t) / 5;
        continue;
      }
      if (a.startsWith("wait")) { sim.t += Number(a.slice(4)) || 1; continue; }
      const c = casts.find((x) => x.key === a);
      if ((s.ranks?.[a] ?? 1) < 1) continue;
      if (waiting.has(a)) { if (c && sim.t < readyAt(c, seed.last) - 1e-9) continue; waiting.delete(a); } // cast before the fight, not back yet
      if (c && seed.last[a] !== undefined && sim.t < readyAt(c, seed.last) - 1e-9) { // a recast
        const n = (recasts[a] = (recasts[a] ?? 0) + 1), spec = s.recasts?.[a]?.[n - 1];
        const since = sim.t - seed.last[a];
        if (spec?.until !== undefined && since > spec.until + 1e-9) continue; // too late
        if (spec?.from > since) sim.t += spec.from - since;
        if (spec) { cast(a, null, seconds, { spec, n }); if (s.strikes?.includes(a)) seed.next = sim.t + swing(); }
        // presses: abilities that can be pressed again; any other one is just not back yet, so the step is skipped.
        else if (!s.presses || s.presses.includes(a)) sim.t += castTime(a, true);
        continue;
      }
      if (!stacked(a)) continue; // not enough stacks yet: the combo goes on without it
      if (c) { spend(c, seed.last, sim.t); recasts[a] = 0; }
      const key = c?.swap && seed.form && c.back ? c.back : a; // swapping back: the other form's R (Jayce's Mercury Hammer)
      if (c?.swap) sim.state.side = seed.form = 1 - seed.form;
      const held = unheld.delete(a) && c?.held?.before ? { ...c.held, before: 0 } : c?.held;
      cast(key, held, seconds); gain(a);
      load(a);
      if (s.swings?.includes(a)) seed.next = Math.min(seed.next, sim.t);
    }
    return seed;
  };
  // Ramp stacks brought into the fight (Hecarim's Rampage from clearing): before cooldowns are read, so Q's is the shorter one.
  for (const [k, r] of Object.entries(s.ramped ?? {})) if (s.ramps?.[k]) sim.state[`ramp${k}`] = { n: Math.min(s.ramps[k].max, r.n), until: s.ramps[k].seconds - (r.ago ?? 0) };
  // Traps set before the fight (Shaco's boxes): each goes off at the start and takes no time; before has their cooldown.
  // planted: those that hit no one (Jarvan IV's standard placed before): their effects on the caster only.
  for (const k of s.set ?? []) { sim.action = k; cast(k, null, Infinity, null, !!s.planted?.includes(k)); sim.t = 0; }
  // Recasts open at the start (Lee Sin's Q1 landed before the fight) with no opening to place them: cast at once.
  if (s.fight && !s.opening) for (const k of s.open ?? []) for (const [i, spec] of (s.recasts?.[k] ?? []).entries()) if (sim.died === undefined) { sim.action = k; cast(k, null, s.fight.seconds, { spec, n: i + 1 }); }
  if (s.fight) onClock(s.fight, s.opening ? open(s.fight) : { last: cooling(s.fight.casts) });
  else for (const a of s.actions) {
    sim.action = a;
    if (a === "A") attack();
    else if (a.startsWith("wait")) sim.t += Number(a.slice(4)) || 1;
    else cast(a);
  }
  sim.action = "";
  if (D) inForm(); // a form that ran dry since the last strike ends then
  if (!s.fight) for (const f of effects) f.rule.end?.(sim, f);

  const byType = { physical: 0, magic: 0, true: 0 };
  for (const h of sim.hits) byType[h.type] += h.dealt;
  const dealt = byType.physical + byType.magic + byType.true;
  const vamp = sim.hits.reduce((n, h) => n + h.dealt * h.vamp, 0) * (1 + sim.me.healsReceived.total);
  return {
    total: dealt, byType, hits: sim.hits, heals: [...sim.heals, ...(vamp > 0.5 ? [{ label: "Life steal and omnivamp", amount: vamp }] : [])], shields: sim.shields, casts: sim.casts, forms: sim.forms, fulls,
    left: sim.target.currentHp, time: Math.max(0, sim.t), died: sim.died, me: sim.me, resists: { armor: sim.resist("physical"), mr: sim.resist("magic") },
    notes: effects.flatMap((f) => (f.rule.unmodeled ? [`${f.name}: ${f.rule.unmodeled}`] : [])),
  };
}
const ultAmp = (effects, sim) => effects.reduce((n, f) => n * (f.rule.ultHeal?.(sim, f) ?? 1), 1);
