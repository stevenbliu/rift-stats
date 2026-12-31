// InvadeOrNot: two junglers fight once, both playing their combo, on one clock. Each side's own fight comes from the
// calculator's simulate(); here they are merged in time order: damage against the other's health and shields, healing,
// and crowd control that holds the other side back (everything it would do next waits until it can act again).

import { abilityBuffs, appliesOnHit, computeStats, effectiveResist, evaluate, grow, heldFor, mitigation, partAmount, partsOf, simulate } from "./engine.js";
import { ALSO, BLOOD, BUFFS, BURROWED, CAST_TIMES, CC_IF, CC_SECONDS, CHARGES, CLONES, CUTS, DELAYS, DISTANCE, DRAGON, EMPOWER, ENDS, GAPS, GROWS, GUARDS, HELD, DASHES, HIDES, ISOLATED, LABELS, MARKS, NEEDS, ONHIT, PLATES, PROCS, REBURROWS, SHELLS, RAMPS, RANKED_BY_R, RECASTS, RECOVERS, RESETS, RESTARTS, STRIKES, SET_UP, DEATH_MARKS, MISSES, REFUNDS, SHADOWS, SUMMONS, SWARMS, SWINGS, TOGGLES, TRAPS, ZONES } from "./labels.js";
import { controlsOf } from "./effects.js";
import { keyed } from "./abilities.js";
import { COMBOS, FORMS, comboSteps } from "./combos.js";

export const SECONDS = 30;

// ---------- crowd control ----------

/** Crowd control that stops attacks and casts. Roots and slows don't: both sides start in range. Silences stop casts only. */
const STOPS = /^(stun|knock|airborne|suppress|charm|fear|flee|taunt|asleep|sleep|polymorph|pull|drag|berserk)/i;
const MOVED = /^(knock|airborne|pull|drag|suppress)/i; // tenacity doesn't shorten these
const SILENCE = /^silenc/i;
const strip = (s) => s.replace(/<[^>]+>/g, "");
const ORDINALS = ["first", "second", "third", "fourth", "fifth"];
/**
 * "for 2 seconds" or "for @Duration@ seconds" right after a tag, in seconds, or NaN. A range ("for @Min@ to @Max@
 * seconds", by charge or distance) gives its low end: casts here aren't charged and land up close.
 */
function lasting(ability, from, rank, x) {
  const after = strip(ability.text.slice(from, from + 140));
  const d = /^[^.]*?\bfor (?:up to |between )?(?:@([^@]+)@|([\d.]+))(?: (?:to|and) (?:@[^@]+@|[\d.]+))? ?s(?:econds?)?\b/i.exec(after); // "for 1 second", "for @X@s"
  const v = d?.[1] ? ability.nums[d[1].toLowerCase()] : null;
  return d ? (d[2] ? Number(d[2]) : v ? evaluate(v.e, { ...x, rank }) * (v.x ?? 1) : NaN) : NaN;
}

/**
 * The crowd control an ability puts on its target: { seconds, word, moved, silence } or null. The longest
 * stop wins; a silence counts only when there is no stop. Roots and slows are null.
 * without: names of forms the side hasn't taken; a paragraph headed by one ("Darkin Slayer: Additionally Knocks Up")
 * doesn't count (FORM_ONLY).
 */
export function ccOf(ability, rank, x, without = []) {
  if (!ability || rank < 1) return null;
  let best = null, quiet = null;
  for (const m of ability.text.matchAll(/<status>(.*?)<\/status>/gi)) {
    const word = m[1].toLowerCase();
    const head = /^\s*<keywordMajor>([^<]*?):?<\/keywordMajor>/i.exec(ability.text.slice(0, m.index).split(/<br\s*\/?>/i).at(-1))?.[1];
    if (head && without.includes(head)) continue;
    const silence = SILENCE.test(word);
    if (!STOPS.test(word) && !silence) continue;
    if (/immun|ignor|cleans|remov|reduc|resist/i.test(strip(ability.text.slice(Math.max(0, m.index - 50), m.index)))) continue;
    // Only on monsters or minions: the sentence so far names them and not champions or enemies.
    const sentence = strip(ability.text.slice(0, m.index).replace(/<(br|li)\s*\/?>/gi, ". ")).split(/[.!?](?:\s+|(?=[A-Z]))/).at(-1);
    if (/\b(monsters?|minions?)\b/i.test(sentence) && !/\b(champions?|enem(y|ies))\b/i.test(sentence)) continue;
    if (/^\s*(?:nearby |all |enemy )*(?:minions|(?:jungle )?monsters)\b/i.test(strip(ability.text.slice(m.index + m[0].length)))) continue; // "Fearing nearby minions"
    // Only on the others around the target ("Other nearby enemies are Knocked Back": Viego R): none in a 1v1.
    if (/^\s*other\b/i.test(sentence)) continue;
    const said = lasting(ability, m.index + m[0].length, rank, x);
    const seconds = Math.min(2.5, Number.isFinite(said) && said > 0 ? said : MOVED.test(word) ? 0.5 : 1);
    // On one of the cast's empowered attacks ("The third Attack also Knocks Up": Xin Zhao Q), not at the cast.
    const nth = ORDINALS.indexOf(/\b(first|second|third|fourth|fifth)\s+attack\b/i.exec(sentence)?.[1].toLowerCase()) + 1;
    const cc = { seconds, word, moved: MOVED.test(word), silence, ...(nth && { nth }) };
    if (silence) { if (!quiet || seconds > quiet.seconds) quiet = cc; } else if (!best || seconds > best.seconds) best = cc;
  }
  return best ?? quiet;
}

/** How long an ability's shield lasts: "for X seconds" after the shield, else SHIELD_SECONDS. */
export const SHIELD_SECONDS = 2.5;
export function shieldSeconds(ability, rank, x) {
  const m = ability && /<shield>.*?<\/shield>/i.exec(ability.text);
  const said = m ? lasting(ability, m.index + m[0].length, rank, x) : NaN;
  return Number.isFinite(said) && said > 0 ? said : SHIELD_SECONDS;
}

// ---------- a side ----------

/** Permanent forms whose paragraphs in the texts only count once taken (a condition's form): Kayn's two. */
export const FORM_ONLY = { Kayn: ["Darkin Slayer", "Shadow Assassin"] };

/** MARKS for the engine: more as fractions, cooldowns read from the named number in that ability's text at its rank. */
function markOf(spec, abilities, ranks, x) {
  if (!spec) return null;
  const more = Object.fromEntries(Object.entries(spec.more ?? {}).map(([k, v]) => [k, v / 100]));
  const cd = Object.fromEntries(Object.entries(spec.cd ?? {}).flatMap(([k, token]) => {
    const a = abilities.find((y) => y.key === k), v = a?.nums?.[token];
    return v && ranks[k] > 0 ? [[k, evaluate(v.e, { ...x, rank: ranks[k] }) * (v.x ?? 1)]] : [];
  }));
  return { by: spec.by, seconds: spec.seconds, more, cd };
}

/** An ability's labels in a 1v1: LABELS with ISOLATED and SET_UP over them, part by part. */
const isolated = (id, key) => ({ ...LABELS[id], [key]: { ...LABELS[id]?.[key], ...ISOLATED[id]?.[key], ...SET_UP[id]?.[key] } });

/**
 * An ability's parts with the opening cast's extra damage from distance: share of the way from its minimum (the first
 * part dealt per cast) to its maximum (the first alternative of the same type), dealt once with the first damage after
 * that ability's first cast (arm), so it never rides another ability's hit.
 */
export function withDistance(parts, share, slot) {
  if (!share) return parts;
  const min = parts.find((p) => p.times > 0 && !p.alternative), max = min && parts.find((p) => p.alternative && p.type === min.type);
  if (!max) return parts;
  return [...parts, { type: min.type, terms: [...max.terms, ...min.terms.map((t) => ({ ...t, scale: -t.scale }))], on: "first", times: share, dot: 0, text: "distance", ...(slot ? { arm: slot } : {}) }];
}

/**
 * A jungler ready to fight. side: { champ (game data), level, items, runes, shards, ranks: { Q, W, E, R }, ult (R ready) }.
 * data: { items, runes, shards } as for computeStats.
 */
export function prepare(side, data) {
  const { champ, level } = side;
  const abilities = keyed(champ);
  const form = FORMS.has(champ.id);
  const basic = basicR(champ); // Udyr: R is a stance, not an ultimate; "ultimate down" leaves it alone
  const ranks = Object.fromEntries(abilities.map((a) => [a.key, a.slot === "P" ? 1 : side.ranks?.[a.slot] ?? 0]));
  // A form swap starts with a rank at level 1 and takes the points spent on it on top.
  for (const a of abilities) if (a.slot === "R" && !basic) ranks[a.key] = form ? Math.min(a.ranks ?? 4, 1 + ranks[a.key]) : side.ult === false ? 0 : ranks[a.key];
  for (const k of RANKED_BY_R[champ.id] ?? []) if (k in ranks) ranks[k] = ranks.R;
  // Conditions the page can switch on (CONDITIONS): counters they set (Kindred's Marks) count in buffs and parts alike.
  const conditions = (CONDITIONS[champ.id] ?? []).filter((c) => (side.conditions ?? []).includes(c.key) && level >= (c.from ?? 0) && (!c.need || (ranks[c.need] ?? 0) > 0) && (!c.learned || (side.ranks?.[c.learned] ?? 0) > 0));
  const relabel = (key) => {
    const l = isolated(champ.id, key);
    for (const c of conditions) for (const [i, o] of Object.entries(c.parts?.[key] ?? {})) l[key][i] = { ...l[key][i], ...o };
    return l;
  };
  // How far the opening cast flies (DISTANCE), unless a condition sets it (Hecarim arriving at full charge).
  const reach = Object.assign({ ...(side.distance ?? DISTANCE[champ.id]) }, ...conditions.map((c) => c.distance ?? {}));
  const parts = Object.fromEntries(abilities.map((a) => [a.key, withDistance(partsOf(a, relabel(a.key)), reach[a.key], a.key)]));
  const onHit = Object.fromEntries(abilities.map((a) => [a.key, ONHIT[champ.id]?.[a.key] ?? appliesOnHit(a)]));
  const build = { champ, level, items: side.items ?? [], runes: side.runes ?? [], shards: side.shards ?? [], opt: {}, minute: side.minute ?? 10, hpPct: 100 };
  const dashes = side.dashes ?? DASHES[champ.id] ?? {};
  const armed = dashes.start || conditions.some((c) => c.armed && (ranks[c.armed] ?? 0) > 0);
  build.opt = { ...stacksAt(build, data), ...(armed && { "r8143.on": 1 }), ...side.opt }; // Sudden Impact armed by the opening leap or camouflage
  const bare = computeStats(build, data);
  // A cast whose next attack is sure to crit (CONDITIONS crit), for the multiplier in its text: what that adds to the attack
  // and the cast's own damage, over the average crits already counted.
  for (const c of conditions) for (const [key, token] of Object.entries(c.crit ?? {})) {
    const mod = abilities.find((a) => a.key === key)?.nums[token]?.e, own = parts[key]?.[0]?.terms[0].e;
    if (!mod || !own) continue;
    const ad = ["stat", "ad", "total", 1], usual = ["*", -1, ad, ["stat", "crit", "total", 1], ["+", -1, ["stat", "critDamage", "total", 1]]];
    parts[key] = [...parts[key], { type: "physical", on: "attack", after: 1, times: 1, dot: 0, alternative: 0, text: "critical strike", terms: [{ e: ["+", ["*", ["+", -1, mod], ["+", ad, own]], usual], scale: 1, of: null }] }];
  }
  // A form's drains (Darkin Slayer's healing) grow with bonus health: worked out here and set on the parts.
  for (const c of conditions) if (c.drain) {
    const v = abilities.find((a) => a.key === c.drain.by)?.nums[c.drain.share];
    const share = v ? evaluate(v.e, { level, me: bare, target: {}, melee: bare.melee, rank: 1 }) : 0;
    for (const [key, list] of Object.entries(c.drain.parts)) for (const [i, plus] of list) if (parts[key]?.[i]) parts[key][i] = { ...parts[key][i], drain: share + plus };
  }
  // A flat step for each rank past the first of another ability (step in LABELS: Elise's spider attacks by R).
  for (const list of Object.values(parts)) for (const p of list) if (p.step && ranks[p.step.by] > 1) p.terms = [...p.terms, { e: p.step.each * (ranks[p.step.by] - 1), scale: 1, of: null }];
  const stacks = Object.assign({ ...side.stacks }, ...conditions.map((c) => c.counts ?? {}));
  const counts = { ...(side.counts ?? countsAt(champ.id, build.minute)) };
  for (const c of conditions) for (const [k, n] of Object.entries(c.buffs ?? {})) counts[k] = (counts[k] ?? 0) + n;
  const buffs = abilityBuffs(abilities, BUFFS[champ.id], ranks, counts, { level, me: bare, target: {}, melee: bare.melee, epics: bare.epics, stacks });
  build.extra = { ...buffs.extra };
  const me = computeStats(build, data);
  const [pre, post] = side.combos ?? COMBOS[champ.id] ?? [];
  const ult = ranks.R > 0 && !form && !basic;
  const text = ult || form || (basic && ranks.R > 0) ? post : pre;
  // Form swappers: each R in the combo swaps form, and Q, W and E then mean the other form's ("Q2") where it has one.
  // After the combo R swaps back and forth: Q, W and E are the first form's, Q2, W2 and E2 the other's.
  let other = false;
  const toggles = new Set((side.toggles ?? TOGGLES[champ.id] ?? []).filter((k) => ranks[k] > 0));
  const needs = { ...(side.needs ?? NEEDS[champ.id]), ...Object.fromEntries([...toggles].map((k) => [k, { never: true }])) };
  const has = (k) => abilities.some((a) => a.key === k);
  const opening = text ? comboSteps(text).map((s) => (s.key === "AA" ? "A" : s.key)).map((k) => {
    if (form && k === "R") { other = !other; return k; }
    // In the other form a slot with no second version has nothing to cast (Jayce's Acceleration Gate, Elise's spider W and E).
    return form && other && ["Q", "W", "E"].includes(k) ? (has(`${k}2`) ? `${k}2` : null) : k;
  }).filter((k) => k !== null && k === "A" || (ranks[k] > 0 && !needs[k]?.never)) : [];
  // Steps a condition adds to the end of the combo with the ultimate (Kha'Zix's third R and the attack it arms).
  // Arrives burrowed (BURROWED: Rek'Sai): up to the first W, the opening's Q and W are the burrowed forms (W unburrows).
  const under = BURROWED[champ.id], up = under ? opening.indexOf("W") : -1;
  for (let i = 0; i <= up; i++) opening[i] = under[opening[i]] ?? opening[i];
  if (text && text === post) for (const c of conditions) opening.push(...(c.more ?? []).map((k) => (k === "AA" ? "A" : k)).filter((k) => k === "A" || ranks[k] > 0));
  const castKeys = form ? ["Q", "W", "E", "Q2", "W2", "E2", "R"] : ["Q", "W", "E", "R"];
  const formOf = (k) => (!form || k === "R" ? {} : { form: k.endsWith("2") ? 1 : 0 });
  const casts = abilities.filter((a) => castKeys.includes(a.key) && ranks[a.key] > 0 && !needs[a.key]?.never && !(under && a.key === "W")).flatMap((a) => {
    const ammo = CHARGES[champ.id]?.[a.key], at = (v) => v[Math.min(ranks[a.key], v.length) - 1];
    const cd = ammo ? at(ammo.refresh) : a.cd?.length ? at(a.cd) : 0;
    // A condition's shorter cooldown (Kha'Zix's evolved Q on an isolated target): the percent read from the ability's text.
    // A form's fixed cooldown (Shadow Assassin's E: 10 s at every rank), read from the ability's text.
    const fixed = conditions.map((c) => c.cdTo?.[a.key] && a.nums[c.cdTo[a.key]]).find(Boolean);
    const base = fixed ? evaluate(fixed.e, { level, me, target: {}, melee: me.melee, rank: ranks[a.key] }) : cd;
    const less = conditions.reduce((m, c) => { const v = c.cdLess?.[a.key] && a.nums[c.cdLess[a.key]]; return v ? m * (1 - evaluate(v.e, { level, me, target: {}, melee: me.melee, rank: ranks[a.key] }) / 100) : m; }, 1);
    return base >= 1 ? [{ key: a.key, cd: base * less, held: heldFor(a, HELD[champ.id], ranks[a.key]), ...(ammo && { charges: ammo.charges, ...(ammo.apart && { apart: true }), ...(ammo.gap && a.cd?.length && { gap: at(a.cd) }), ...(ammo.asHaste && { asHaste: ammo.asHaste }) }), ...formOf(a.key), ...(form && a.key === "R" && { swap: true, ...(has("R2") && { back: "R2" }) }) }] : [];
  });
  // A condition's extra recasts (Kha'Zix's evolved R: twice instead of once), added after the usual ones.
  const recasts = { ...(side.recasts ?? RECASTS[champ.id] ?? {}) };
  for (const c of conditions) for (const [k, list] of Object.entries(c.recasts ?? {})) if (ranks[k] > 0) recasts[k] = [...(recasts[k] ?? []), ...list];
  const area = side.zone ?? ZONES[champ.id];
  const zone = area && ranks[area.by] > 0 ? { ...area, cd: Object.fromEntries(Object.entries(area.cd).filter(([k]) => ranks[k] > 0).map(([k, token]) =>
    [k, evaluate(abilities.find((a) => a.key === k).nums[token].e, { level, me, target: {}, melee: me.melee, rank: ranks[k] })])) } : null;
  const mark = side.mark ?? markOf(MARKS[champ.id], abilities, ranks, { level, me, target: {}, melee: me.melee });
  // Abilities cast just before the fight, for their stacks.
  const before = {};
  let empower = side.empower ?? empowerOf(EMPOWER[champ.id], abilities, { level, me, target: {}, melee: me.melee });
  const set = []; // traps set before the fight (Shaco's boxes): they go off at the start, their cooldown running since ago
  const landed = []; // first casts landed before the fight (Lee Sin's Q1): like set, and their recast is open at the start
  const kept = []; // of those, the ones whose recast stays where the combo has it (Naafiri's Q: a longer window, and its heal wants damage taken)
  const thrown = []; // casts landed before the fight with no recast (Talon's Rake): like set, and the combo's first cast of it is gone
  const planted = []; // of those, the ones that hit no one (Jarvan IV's standard): only their effects on the caster
  const ramped = {}; // ramp stacks at the start, the last hit ago seconds before (Hecarim's Rampage from clearing)
  for (const c of conditions) {
    if (c.empower && (ranks[c.empower.by[0]] ?? 0) > 0) empower = { ...c.empower };
    const cast = (c.cast ?? []).filter((k) => ranks[k] > 0);
    for (const k of cast) before[k] = c.ago;
    for (const k of (c.set ?? []).filter((k) => ranks[k] > 0)) { set.push(k); before[k] = c.ago; }
    for (const k of (c.landed ?? []).filter((k) => ranks[k] > 0)) { set.push(k); before[k] = c.ago; landed.push(k); if (c.keep) kept.push(k); }
    for (const k of (c.thrown ?? []).filter((k) => ranks[k] > 0)) { set.push(k); before[k] = c.ago; thrown.push(k); }
    for (const k of (c.planted ?? []).filter((k) => ranks[k] > 0)) planted.push(k);
    for (const [k, n] of Object.entries(c.ramped ?? {}).filter(([k]) => ranks[k] > 0)) { ramped[k] = { n, ago: c.ago }; before[k] = c.ago; }
    if (c.stacks && empower) empower = { ...empower, start: Math.min(empower.max, (empower.start ?? 0) + cast.length) };
    if (c.full && empower && (ranks[empower.by[0]] ?? 0) > 0) empower = { ...empower, start: empower.max };
  }
  // A first cast landed before the fight: the combo's first cast of it is gone, and its next one (the recast) goes first,
  // as the recast window is short (Lee Sin's Q2: 3 s).
  const lead = (list, k) => {
    for (let n = 0; n < 2; n++) { const i = list.indexOf(k); if (i >= 0) list.splice(i, 1); }
    list.unshift(k);
    return list;
  };
  let shown = text ?? null; // the combo as the side card shows it
  const drop = (list, k) => { const i = list.indexOf(k); if (i >= 0) list.splice(i, 1); return list; };
  for (const k of thrown) {
    drop(opening, k);
    if (shown) shown = drop(shown.split(" "), k).join(" ");
  }
  for (const k of landed) {
    const move = kept.includes(k) ? drop : lead;
    move(opening, k);
    if (shown) shown = move(shown.split(" "), k).join(" ");
  }
  // An ability readied out of sight (Viego's W, charged while walking in): its first cast moves to the front, and its
  // crowd control takes the named longer length (charged) on that first cast only.
  const opens = conditions.flatMap((c) => (c.opens ?? []).filter((k) => ranks[k] > 0 && opening.includes(k)));
  // A channel done out of sight (Fiddlesticks' Crowstorm from a bush): the first cast skips its held-before time.
  const channeled = conditions.flatMap((c) => (c.channeled ?? []).filter((k) => ranks[k] > 0 && opening.includes(k)));
  const front = (list, k) => { list.splice(list.indexOf(k), 1); list.unshift(k); return list; };
  for (const k of [...opens].reverse()) {
    front(opening, k);
    if (shown?.split(" ").includes(k)) shown = front(shown.split(" "), k).join(" ");
  }
  const charged = Object.fromEntries(conditions.flatMap((c) => Object.entries(c.charged ?? {})).flatMap(([k, token]) => {
    const v = ranks[k] > 0 && (typeof token === "number" ? { e: token } : abilities.find((a) => a.key === k)?.nums[token]);
    return v ? [[k, evaluate(v.e, { level, me, target: {}, melee: me.melee, rank: ranks[k] }) * (v.x ?? 1)]] : [];
  }));
  const pet = petOf(build, data, side.petStage);
  const ignite = (side.spells ?? []).includes(IGNITE.id);
  // Numbers named in GUARDS and RAMPS, read from the ability's text at its rank.
  const named = (table) => Object.fromEntries(Object.entries(table ?? {}).flatMap(([slot, spec]) => {
    const a = abilities.find((y) => y.key === slot), rank = ranks[slot] ?? 0;
    if (!a || rank < 1) return [];
    const x = { rank, level, me, target: {}, melee: me.melee };
    return [[slot, Object.fromEntries(Object.entries(spec).map(([k, token]) => {
      const v = typeof token === "number" ? null : a.nums[token];
      return [k, typeof token === "number" ? token : v ? evaluate(v.e, x) * (v.x ?? (v.pct ? 100 : 1)) : 0]; // pct: a share shown as a percent
    }))]];
  }));
  const guards = Object.entries(side.guards ?? named(GUARDS[champ.id])).reduce((o, [k, g]) => ({ ...o, [k]: { ...g, leech: (g.leech ?? 0) / 100, ...(g.steal && { steal: g.steal / 100 }), ...(g.cut && { cut: g.cut / 100 }) } }), {});
  const grows = Object.fromEntries(Object.entries(side.grows ?? named(GROWS[champ.id])).map(([k, g]) => [k, { ...g, by: g.by || GROWS[champ.id][k].by, each: g.each / 100, share: g.share / 100 }]));
  const revive = conditions.some((c) => c.revive) ? Object.values(grows)[0] ?? null : null;
  const also = Object.entries(ALSO[champ.id] ?? {});
  const timed = buffs.timed.flatMap((t) => { // the same buff from two abilities doesn't add up
    const more = also.filter(([, o]) => o.from === t.slot);
    return more.length ? [{ ...t, same: t.slot }, ...more.map(([slot, o]) => ({ ...t, by: [slot], seconds: o.seconds, same: t.slot }))] : [t];
  });
  const blood = Object.values(named(BLOOD[champ.id])).map((b) => ({ cost: b.cost / 100, missing: b.missing / 100 }))[0] ?? null;
  const full = new Set(conditions.flatMap((c) => Object.keys(c.buffs ?? {}))); // stacks a condition starts full
  const plates = Object.entries(named(PLATES[champ.id])).filter(([k]) => !full.has(`${k}0`)).map(([key, p]) => ({ key, armor: 0, mr: 0, hits: 0, cast: 0, ...p }));
  const cuts = Object.fromEntries(Object.entries(CUTS[champ.id] ?? {}).filter(([k]) => ranks[k] > 0).map(([k, o]) => [k, { ...o, by: named({ [k]: { by: o.by } })[k].by }]));
  const hides = side.hides ?? named(HIDES[champ.id]);
  const dragon = side.dragon ?? dragonOf(DRAGON[champ.id], abilities, ranks, { level, me, target: {}, melee: me.melee });
  const recovers = Object.entries(side.recovers ?? named(RECOVERS[champ.id])).reduce((o, [k, r]) => ({ ...o, [k]: { ...r, share: (r.share ?? 0) / 100 } }), {});
  const ramps = Object.entries(side.ramps ?? named(RAMPS[champ.id])).reduce((o, [k, r]) => ({ ...o, [k]: { ...r, more: (r.more ?? 0) / 100 } }), {});
  // Toggled auras: per-second damage at the side's stats, worked out against the target in timeline().
  const auras = [...toggles].map((k) => ({ key: k, parts: parts[k].filter((p) => p.dot && p.times && !p.alternative && ["physical", "magic", "true"].includes(p.type)) }));
  // What the engine leaves out of this side's abilities, learned ones only (the passive always).
  const gaps = (side.gaps ?? GAPS[champ.id] ?? []).filter(([k]) => k === "P" || (ranks[k] ?? 0) > 0);
  const without = (FORM_ONLY[champ.id] ?? []).filter((f) => !conditions.some((c) => c.form === f));
  // Crowd control that needs a condition on (CC_IF: Aatrox's Q edge), dropped while it is off.
  // And crowd control a condition takes away (noCc: Skarner's E in the open, no wall to slam the target into).
  const ccOff = [...Object.entries(side.ccIf ?? CC_IF[champ.id] ?? {}).filter(([, k]) => !conditions.some((c) => c.key === k)).map(([key]) => key), ...conditions.flatMap((c) => c.noCc ?? [])];
  // A form's bonus magic damage after entering combat (Shadow Assassin), its share and length read from the passive.
  // Parts with their own cooldown that attacks shorten (cool: Umbra Blades) start the fight just used, unless a condition
  // brings them in ready (unlocked: ["P"]).
  const cooling = side.cooling ?? Object.fromEntries(Object.entries(parts).flatMap(([k, ps]) => {
    const c = ps.find((p) => p.cool && p.times)?.cool;
    return c && !conditions.some((x) => x.unlocked?.includes(k)) ? [[k, evaluate(c.every, { level, me, target: {}, melee: me.melee, rank: 1 })]] : [];
  }));
  // Attacks counted before the fight toward every-nth parts (primed: { P: 3 }): Master Yi's Double Strike stacks from a camp.
  const primed = side.primed ?? Object.fromEntries(conditions.flatMap((c) => Object.entries(c.primed ?? {})).flatMap(([k, n]) =>
    (parts[k] ?? []).flatMap((p, i) => (p.every && p.times ? [[`every${k}${i}`, Math.min(n, p.every - 1)]] : []))));
  // Charges of next-attack parts stored before the fight (stored: { P: 3 }): Sylas' Petricite Burst from a camp.
  const charges = side.charges ?? Object.fromEntries(conditions.flatMap((c) => Object.entries(c.stored ?? {})).flatMap(([k, n]) =>
    (parts[k] ?? []).flatMap((p, i) => (p.after && !p.once ? [[`${k}${i}`, Math.min(n, p.max ?? p.after)]] : []))));
  const spec = conditions.find((c) => c.burst)?.burst;
  const read = (key) => { const v = spec && abilities.find((a) => a.key === spec.by)?.nums[key]; return v ? evaluate(v.e, { level, me: bare, target: {}, melee: bare.melee, rank: 1 }) : 0; };
  const burst = side.burst ?? (spec ? { share: read(spec.share), seconds: read(spec.seconds), again: spec.again ?? [] } : null);
  // Guards up as the fight starts (CONDITIONS rested: Sejuani's Frost Armor after time away from damage).
  // Going under again mid-fight (REBURROWS): casts a side may add (bestOrders).
  const dig = REBURROWS[champ.id], digs = dig && abilities.find((a) => a.key === dig.key);
  const of = (a, key) => { const v = a?.nums[key]; return v ? evaluate(v.e, { level, me, target: {}, melee: me.melee, rank: a.slot === "P" ? 1 : ranks[a.key] }) : 0; };
  const passive = abilities.find((a) => a.slot === "P");
  const again = digs && ranks[dig.key] > 0 ? [
    { key: dig.key, cd: of(digs, dig.cd), fixed: true, held: { before: dig.under }, first: Object.keys(dig.first), heal: of(passive, dig.heal), over: of(passive, dig.over) },
    ...Object.entries(dig.first).filter(([k]) => ranks[k] > 0).map(([key, cd]) => ({ key, cd, combo: true })),
  ] : null;
  const rested = conditions.flatMap((c) => c.rested ?? []).filter((k) => guards[k]);
  // A second press the text allows (Zed's W, Nunu's E), even when it adds nothing here.
  const presses = abilities.filter((a) => /recast/i.test(a.text ?? "")).map((a) => a.key);
  return { presses, gate: conditions.find((c) => c.gate)?.gate, again, grows, revive, rested, before, set, planted, ramped, cooling, primed, charges, open: landed, opens, channeled, charged, stacks, without, ccOff, burst, conditions: side.conditions ?? [], dashes: dashes.by ?? [], gaps, hides, delays: side.delays ?? DELAYS[champ.id] ?? {}, traps: trapsOf(side.traps ?? Object.assign({ ...TRAPS[champ.id] }, ...conditions.map((c) => c.traps ?? {})), { level, me }), zone, misses: Object.entries(side.misses ?? MISSES[champ.id] ?? {}).filter(([, k]) => !conditions.some((c) => c.key === k)).map(([key]) => key), shadows: side.shadows ?? SHADOWS[champ.id], refunds: side.refunds ?? REFUNDS[champ.id], deathMarks: Object.entries(side.deathMarks ?? named(DEATH_MARKS[champ.id])).reduce((o, [k, m]) => ({ ...o, [k]: { ...m, share: m.share / 100 } }), {}), summons: summonsOf(side.summons ?? SUMMONS[champ.id] ?? {}, abilities, ranks, { level, me }), clones: side.clones ?? CLONES[champ.id] ?? {}, swarm: swarmOf(side.swarm ?? SWARMS[champ.id], ranks, me, conditions), procs: procsOf(side.procs ?? conditions.find((c) => c.procs)?.procs ?? PROCS[champ.id], abilities, { level, me }), dragon, auras, empower, pet, ignite, guards, recovers, ramps, resets: side.resets ?? RESETS[champ.id] ?? {}, swings: side.swings ?? SWINGS[champ.id] ?? [], needs: Object.fromEntries(Object.entries(needs).filter(([, n]) => !n.never)), mark, castTimes: side.castTimes ?? Object.assign({ ...CAST_TIMES[champ.id] }, ...conditions.map((c) => c.castTimes ?? {})), id: champ.id, name: champ.name, champ, level, abilities, ranks, parts, recasts, onHit, build, me, casts, opening, combo: shown, timed, blood, plates, cuts, shells: SHELLS[champ.id], restarts: RESTARTS[champ.id], strikes: STRIKES[champ.id], stops: ENDS[champ.id], reduce: buffs.reduce, ult, recall: side.recall ?? null, budget: side.budget ?? null };
}

/** TRAPS with their pace worked out: one that attacks at a rate of its own (Kindred's Wolf) grows with level and attack speed. */
function trapsOf(traps, { level, me }) {
  return Object.fromEntries(Object.entries(traps).map(([k, t]) => {
    if (!t.rate) return [k, t];
    const rate = t.rate * (1 + grow(0, t.perLevel, level) + t.share * (me.as.bonus ?? 0));
    return [k, { every: 1 / rate, shots: Math.max(1, Math.floor(t.seconds * rate + 1e-9)) }];
  }));
}

/** SUMMONS at the side's ranks and stats: when each attack comes after the cast, its damage before resists and its stun. */
function summonsOf(summons, abilities, ranks, { level, me }) {
  return Object.fromEntries(Object.entries(summons).filter(([k]) => ranks[k] > 0).map(([k, s]) => {
    const at = (v) => (Array.isArray(v) ? v[Math.min(ranks[k], v.length) - 1] : v), nums = abilities.find((a) => a.key === k).nums;
    const read = (token) => evaluate(nums[token].e, { level, me, target: {}, melee: me.melee, rank: ranks[k] });
    const amount = typeof s.damage === "string" ? read(s.damage) : at(s.damage) + (s.ap ?? 0) * (me.ap?.total ?? 0);
    const every = 1 / (s.rate * (1 + (at(s.bonus) ?? 0))), hits = [];
    let count = 0, ready = 0;
    for (let t = s.after; t <= s.seconds + 1e-9; t += every) {
      const slam = s.third && ++count >= 3 && t >= ready - 1e-9;
      if (slam) { count = 0; ready = t + s.third.cooldown; }
      hits.push({ after: t, amount: amount + (slam ? read(s.third.damage) : 0), ...(slam && { cc: s.third.cc }) });
    }
    return [k, { ...s, hits }];
  }));
}

/** DRAGON with its bonus health read from the text at the ability's rank; null when that ability isn't learned (R down). */
function dragonOf(spec, abilities, ranks, x) {
  const a = spec && abilities.find((y) => y.key === spec.by);
  if (!a || !(ranks[spec.by] > 0)) return null;
  const v = typeof spec.health === "string" ? a.nums[spec.health] : null;
  return { ...spec, health: v ? evaluate(v.e, { ...x, rank: ranks[spec.by] }) : Number(spec.health ?? 0) };
}

/** A SWARMS entry at the side's ranks and AP: per-attack damage before resists, and whether it arrives full (CONDITIONS swarm). */
function swarmOf(spec, ranks, me, conditions) {
  const rank = ranks[spec?.by] ?? 0;
  if (!spec || rank < 1) return null;
  const at = (list) => list[Math.min(rank, list.length) - 1];
  return { from: spec.from, by: spec.by, count: at(spec.count), amount: at(spec.damage) + spec.ap * (me.ap?.total ?? 0), type: spec.type, period: 1 / spec.rate, windup: spec.windup, full: conditions.some((c) => c.swarm) };
}

/** PROCS with seconds read from the passive's text when it names a number. */
function procsOf(spec, abilities, x) {
  if (!spec) return null;
  return Object.fromEntries(Object.entries(spec).map(([k, o]) => {
    const v = typeof o.seconds === "string" ? abilities.find((a) => a.key === k)?.nums[o.seconds] : null;
    return [k, { ...o, seconds: v ? evaluate(v.e, { ...x, rank: 1 }) * (v.x ?? 1) : Number(o.seconds ?? 0), ...(o.cd && { cd: o.cd[0] + ((o.cd[1] - o.cd[0]) * (Math.min(18, x.level) - 1)) / 17 }) }];
  }));
}

/** EMPOWER with max read from the passive's text when it names a number. */
function empowerOf(spec, abilities, x) {
  if (!spec) return null;
  const v = typeof spec.max === "string" ? abilities.find((a) => a.slot === "P")?.nums[spec.max] : null;
  // cdLess: a share named in the slot's own text (its e is the share; x only scales it for display)
  const cdLess = spec.cdLess && Object.fromEntries(Object.entries(spec.cdLess).map(([k, t]) => {
    const n = typeof t === "string" ? abilities.find((a) => a.slot === k)?.nums[t] : null;
    return [k, n ? evaluate(n.e, { ...x, rank: 1 }) : Number(t)];
  }));
  return { ...spec, max: v ? evaluate(v.e, { ...x, rank: 1 }) * (v.x ?? 1) : Number(spec.max), ...(cdLess && { cdLess }) };
}

// ---------- Smite and the jungle pet ----------

const PETS = new Set([1101, 1102, 1103, 1105, 1106, 1107]);

/** Unleashed Smite's damage to a champion, true damage, any level (wiki, patch 26.12). */
export const SMITE_DAMAGE = 40;
/** When the pet has its first 15 treats (Smite reaches champions) and is fully grown (35), in minutes: an estimate. */
export const PET_MINUTES = [4.5, 11];
/** Scorchclaw: 5% of the target's maximum health as true damage over 4 s, a tick a second; 100 embers at 6 a second. */
export const BURN = { share: 0.05, ticks: 4, refill: 100 / 6 };
/**
 * Ignite (summoner spell 14, wiki, patch 26.12): 50 + 20 a level true damage over 5 s, a tick a second, and 40% less
 * healing on the target for those 5 s. Cast once, at the start, like Smite. Flash changes nothing: both start in range.
 */
export const IGNITE = { id: 14, base: 50, perLevel: 20, ticks: 5, cut: 0.4 };
const PET_KINDS = { Scorchclaw: "scorch", Mosstomper: "moss", Gustwalker: "gust" };

/**
 * The side's jungle pet, from its items: { id, kind: scorch | moss | gust, stage: 0 egg, 1 Smite on champions, 2 grown,
 * shield (Mosstomper's, grown) } or null. stage: given, else from the build's minute.
 */
export function petOf(build, data, stage) {
  const id = build.items.find((i) => PETS.has(i));
  const item = id && data.items[id];
  if (!item) return null;
  const kind = Object.entries(PET_KINDS).find(([word]) => item.name.includes(word))?.[1] ?? null;
  const minute = build.minute ?? 10;
  stage ??= minute >= PET_MINUTES[1] ? 2 : minute >= PET_MINUTES[0] ? 1 : 0;
  const shield = kind === "moss" && stage >= 2 && item.calc?.MaxShield ? evaluate(item.calc.MaxShield.e, { level: build.level }) : 0;
  return { id, kind, stage, shield };
}

/**
 * Rune and item stacks that build up over a game, at the build's minute (the calculator's defaults are for a late game):
 * Legend stacks about one a minute, Dark Harvest a soul every two minutes, Conditioning from 12 minutes.
 */
/**
 * Stacks a champion's passive has built by a minute, as counts for BUFFS entries ("P1": the passive's second buff).
 * Bel'Veth's Lavender: one per large monster or large minion, two per champion or epic takedown. An estimate of
 * 2.5 a minute from 1:30 (about two large camps a minute and a takedown every few minutes) until timelines measure it.
 */
export function countsAt(id, minute) {
  if (id === "Belveth") return { P1: Math.max(0, Math.floor(2.5 * (minute - 1.5))) };
  return {};
}

/**
 * Conditions a jungler can arrive with, switched on per side on the page (the fight's default is off).
 * cast: abilities used ago seconds before the fight, so they start on cooldown; stacks: each of them adds a stack to
 * the side's empower count on top of its usual start (Rengar: Q, W and E in a bush, plus the leap's 1, make 4);
 * counts: the abilities' "stacks" counters by id (Kindred's Marks, which her Q, W and E grow; 0 when off);
 * buffs: added to BUFFS counts by key (Bel'Veth's true form: R0 on, P1 one more Lavender); need: only with that ability learned;
 * learned: the same, but kept when "ultimates down" takes R's rank away (an evolution); cdLess: { Q: token } cooldown cut by that percent from the ability's text;
 * cdTo: { E: token } cooldown set to that number from the ability's text (a form's own cooldown);
 * empower: the side's empower spec while on (EMPOWER's fields, gain 0: no stacks from casts); armed: Sudden Impact armed at
 * the start once that ability is learned (Evelynn's camouflage from 6); form: the FORM_ONLY name it takes, so that form's
 * paragraphs count; excludes: keys of the side's conditions it can't go with (switching it on switches them off);
 * burst: { by, share, seconds, again } the engine's burst, share and seconds read from that ability's text; parts: overrides of ISOLATED by ability and part; drain: { by, share, parts: { Q: [[part, plus]] } },
 * the share read from that ability's text with the side's stats, plus a fixed share, healed from what those parts deal;
 * distance: { E: share } the opening cast's share of the way from minimum to maximum damage, over DISTANCE's (1: from full range);
 * set: ["W", "W"] traps set ago seconds before (one per entry): each goes off when the side's clock starts, taking no time, and the
 * ability starts on cooldown as with cast; recasts: { R: [spec] } RECASTS entries added after the usual ones (that ability
 * learned); more: ["R", "AA"] steps added to the end of the combo with the ultimate; castTimes: { W: 0 } over CAST_TIMES (a
 * form's own cast times); landed: ["Q"] first casts landed ago seconds before (from range): each goes off at the start like
 * set, its cooldown running since ago, its recast open: the combo's first cast of it is dropped and the next (the recast)
 * moves to the front; thrown: ["W"] the same for a cast with no recast (Talon's Rake): it goes off at the start like set and the
 * combo's first cast of it is dropped; planted: ["E"] of thrown, those that hit no one (Jarvan IV's standard): only their timed effects;
 * primed: { P: 3 } attacks already counted toward that slot's every-nth parts (Double Strike stacks), at most one short of it;
 * stored: { P: 3 } charges of that slot's next-attack parts held at the start, at most their max (Sylas' Petricite Burst);
 * unlocked: ["P"] parts with their own cooldown (cool in LABELS: Umbra Blades) ready at the start, not just used;
 * ramped: { Q: 3 } RAMPS stacks at the start, its last hit (and cast) ago seconds before: they last their seconds minus ago; opens: ["W"] its first cast moved to the front of the combo (and kept first when orders are tried);
 * charged: { W: "maxstuntt" } that first cast's crowd control lasts the named number in its text instead (or this many seconds);
 * keep: true with landed: the recast stays where the combo has it instead of going first (Naafiri's Q);
 * channeled: ["R"] that first cast's held-before channel (HELD before) was done out of sight: it goes off at once;
 * full: true the side's empower count full at the start (Rek'Sai's Fury from a camp);
 * rested: ["P"] GUARDS entries up as the fight starts, until their linger seconds after the side first takes damage;
 * crit: { Q: token } the next attack after that cast surely crits, for the multiplier its text names (Shaco from behind);
 * revive: true lets GROWS' revive happen;
 * from: the first level it counts at (Kayn's forms);
 * gate: a cast that deals other parts once per that cooldown (engine gate: Jayce's Shock Blast);
 * procs: PROCS entries while on (Zac's goo);
 * swarm: true the side's SWARMS pets stored to their cap before the fight (Elise's Spiderlings from a camp).
 * noCc: ["E"] those abilities' crowd control dropped (Skarner's Impale with no wall near).
 */
export const CONDITIONS = {
  Rengar: [{ key: "ferocity", label: "Full Ferocity", tip: "Comes from a camp with full Ferocity: Q, W and E cast 6 s earlier, so Q is back as the fight starts (its cooldown is 6 s at most) and his first Q after the leap is empowered; W and E are still on cooldown", cast: ["Q", "W", "E"], ago: 6, stacks: true }],
  Belveth: [{ key: "trueform", label: "True form", tip: "Ate a Void Coral before the fight (R learned): max health and total attack speed from R's true form, which outlasts any duel (45 s), and 1 more Lavender stack", need: "R", buffs: { R0: 1, P1: 1 } }],
  Evelynn: [{ key: "shade", label: "Demon Shade", tip: "Arrives in Demon Shade (4 s without attacking or casting): her first E is empowered (dashes in, 80-240 + 4% max health instead of 60-180 + 3%); from 6 she is camouflaged too, which arms Sudden Impact", empower: { max: 1, start: 1, gain: 0, by: ["E"], parts: { E: [1] } }, armed: "R" }],
  Kayn: [{ key: "darkin", label: "Darkin Slayer", from: 9, excludes: ["assassin"], tip: "Transformed into Rhaast from level 9 (about 11 minutes, an estimate; blue Kayn before that): Q hits for 65% AD + 6% max health, W knocks up for 1 s, R takes 15% max health, and he heals 25% of his abilities' physical damage (+75% on R)", form: "Darkin Slayer", parts: { Q: { 0: { times: 0 }, 1: { times: 2 } }, R: { 0: { times: 0 }, 1: { times: 1, alternative: 0 } } }, drain: { by: "P", share: "kaynslayerhealing", parts: { Q: [[1, 0]], W: [[0, 0]], R: [[1, 0.75]] } } },
    { key: "assassin", label: "Shadow Assassin", from: 9, excludes: ["darkin"], castTimes: { W: 0 }, tip: "Transformed into the Shadow Assassin from level 9 (about 11 minutes, an estimate): for 3 s after his first hit, and again after R, his attacks and abilities deal 20-40% (by level) of their damage again as magic damage, and E's cooldown is 10 s", form: "Shadow Assassin", burst: { by: "P", share: "kaynassbonusdamage", seconds: "pampdurationass", again: ["R"] }, cdTo: { E: "assassincdreduction" } }],
  Khazix: [{ key: "evolvedq", label: "Evolved Q", tip: "Evolved Taste Their Fear (from 6, his usual first evolution): on an isolated target, as in a 1v1, its cooldown is 45% shorter (4 s to 2.2 s before haste); kept with his ultimate down", learned: "R", cdLess: { Q: "effect4amount" } },
    { key: "evolvedr", label: "Evolved R", tip: "Evolved Void Assault: R can be recast twice instead of once, so he goes invisible three times and lands Unseen Threat (magic damage on his next attack) once more", need: "R", recasts: { R: [{ parts: [], rearm: true }] }, more: ["R", "AA"] }],
  LeeSin: [{ key: "q1", label: "Q1 landed", tip: "Opens with Sonic Wave from range: Q1 hits as the fight starts (cast 1 s before, cooldown running) and he flies in with Q2 first", need: "Q", landed: ["Q"], ago: 1 }],
  Talon: [{ key: "rake", label: "Rake thrown", tip: "Opens with Rake from range: its blades hit on the way out and back as the fight starts (cast 1 s before, cooldown running), and his combo goes on without it", need: "W", thrown: ["W"], ago: 1 }],
  Qiyana: [{ key: "qthrown", label: "Q from range", tip: "Opens with her enchanted Q from its longer range: it hits as the fight starts (cast 1 s before, cooldown running) and she dashes in after it; W still makes Q ready again", need: "Q", thrown: ["Q"], ago: 1 }],
  JarvanIV: [{ key: "flag", label: "Flag planted", tip: "Planted his Demacian Standard before the fight (1 s before, to come over a wall or from a bush): it hits no one, its attack speed is on from the start, E's cooldown runs, and he opens with Q to the flag", need: "E", thrown: ["E"], planted: ["E"], ago: 1 }],
  Graves: [{ key: "grit", label: "Full Grit", tip: "Fights at a camp he was clearing: 8 True Grit stacks from Quickdraw, kept up as he keeps hitting (armor and half as much magic resist per stack)", need: "E", buffs: { E0: 8 } }],
  Viego: [{ key: "chargedw", label: "Charged W", tip: "Charges Spectral Maw out of sight and opens with it: the first W stuns for the full 1.25 s (0.25 s uncharged, as later ones in the fight)", need: "W", opens: ["W"], charged: { W: "maxstuntt" } }],
  Hecarim: [{ key: "rampage", label: "Rampage stacks", tip: "Comes from clearing a camp: 3 Rampage stacks from his last Q 2 s before (they last 8 s, 6 s into the fight, refreshed by hits): Q hits harder and comes back 2.25 s sooner, and is ready as the fight starts", need: "Q", ramped: { Q: 3 }, ago: 2 },
    { key: "charge", label: "Full charge", tip: "Runs in from afar: his opening E lands fully charged (double damage, up from halfway)", need: "E", distance: { E: 1 } }],
  Nocturne: [{ key: "umbra", label: "Blades ready", tip: "Umbra Blades ready as the fight starts (his attacks on a camp take 3 s each off its cooldown): his first attack cleaves for 120% AD and heals; off, he used it on the camp just before and it's back after 3 more attacks", unlocked: ["P"] }],
  Nidalee: [{ key: "longthrow", label: "Long javelin", tip: "Opens with a javelin from full range: 3.25x damage on the first hit (up from about halfway)", need: "Q", distance: { Q: 1 } },
    { key: "hunted", label: "Javelin landed", tip: "Her javelin hits as the fight starts (thrown 1 s before, cooldown running): the target is Hunted for 4 s, so she opens in cougar form with a long Pounce that comes back sooner and a 30% stronger Takedown", need: "Q", thrown: ["Q"], ago: 1 }],
  Shaco: [{ key: "boxes", label: "Boxes set", tip: "Two Jack in the Boxes set in the bush before the fight (the last 5 s before): both go off as the fight starts, fearing and hitting, and W is back 10 s in", need: "W", set: ["W", "W"], ago: 5 },
    { key: "behind", label: "From behind", tip: "Comes out of Deceive behind the target: the attack after each Q crits (Q's own damage too) and deals Backstab's bonus damage; his other attacks and E count as from the front; off, all of them do", need: "Q", crit: { Q: "qcritdamagemod" }, parts: { P: { 0: { times: 1, after: 1, by: ["Q"] } } } }],
  MasterYi: [{ key: "double", label: "Double Strike ready", tip: "Comes straight from a camp with 3 Double Strike stacks (they last 4 s, refreshed by attacks): his first attack strikes twice; off, he starts from none and his 4th attack does", primed: { P: 3 } }],
  XinZhao: [{ key: "determination", label: "Determination ready", tip: "Comes straight from a camp with 2 attacks counted toward Determination (the count is his own, not the target's): his first attack is the third, adding 15-45% AD (by level) and healing; off, he starts from none and his 3rd attack does", primed: { P: 2 } }],
  Briar: [{ key: "wall", label: "Wall behind", tip: "Screams them into a wall: 140-440 (+240% bonus AD) more magic damage and a 1.5 s stun; off, there is none within reach, and Chilling Scream only deals its own damage", need: "E", parts: { E: { 2: { times: 1 } } } }],
  Zaahen: [{ key: "revive", label: "Revive ready", tip: "His passive's revive is off cooldown (300-120 s by level): dying with all 12 Determination stacks, he comes back after 4 s with 30-75% of his max health; off, it was used not long ago", revive: true }],
  Sejuani: [{ key: "bola", label: "Bola from afar", tip: "Opens with Glacial Prison from at least 425 units away: 200-400 damage and a 1.5 s stun; off, she throws it up close for 125-175 and 1 s", need: "R", opens: ["R"], charged: { R: "empoweredstunduration" }, parts: { R: { 0: { times: 0 }, 1: { times: 1 } } } },
    { key: "frost", label: "Frost Armor", tip: "Comes from out of combat, not straight off a large camp (no damage from champions or large monsters for 12 s, fewer by level): Frost Armor's 10 + 75% bonus armor and magic resist are up as the fight starts and linger 3 s after she first takes damage; off, a camp just hit her and it's down", rested: ["P"] }],
  Nunu: [{ key: "snowball", label: "Snowball rolled", tip: "Rolls his snowball in from afar and opens with it: the first W hits for its full damage (a third of it up close) and knocks up for 1.25 s (0.5 s up close, as later ones in the fight)", need: "W", opens: ["W"], distance: { W: 1 }, charged: { W: "maximumstunduration" } }],
  Sion: [{ key: "smash", label: "Charged Smash", tip: "Charges Decimating Smash out of sight (2 s) and opens with it: the first Q hits for its full damage (3x and more up close) and knocks up for 2.25 s (1.25 s up close, as later ones in the fight)", need: "Q", opens: ["Q"], distance: { Q: 1 }, charged: { Q: 2.25 } }],
  Fiddlesticks: [{ key: "crowstorm", label: "Crowstorm from afar", tip: "Channels Crowstorm out of sight (1.5 s, from a bush or over a wall) and blinks in with it: the crows start as the fight does; off, he channels it in front of the target", need: "R", opens: ["R"], channeled: ["R"] }],
  Zac: [{ key: "slingshot", label: "Slingshot from afar", tip: "Charges Elastic Slingshot out of sight (over 1 s) and leaps in with it: the first E opens the fight and knocks up for 1 s; off, and for later Es, he releases it at once up close for 0.5 s", need: "E", opens: ["E"], charged: { E: 1 } },
    { key: "goo", label: "Goo picked up", tip: "Picks up the chunk of goo each of his abilities knocks loose, healing 4-8% of his max health (by level); off, the enemy steps on them or he can't reach them", procs: { P: { by: ["Q", "W", "E", "R"] } } }],
  Vi: [{ key: "vault", label: "Charged Q", tip: "Charges Vault Breaker on the way in (1.25 s) and opens with it: the first Q hits for its full damage (2.5x the uncharged punch); later ones in the fight are released at once", need: "Q", opens: ["Q"], distance: { Q: 1 } }],
  Diana: [{ key: "moonsilver", label: "Moonsilver ready", tip: "Comes straight from a camp with 2 attacks counted toward Moonsilver Blade (its count is her own, kept 3.5 s between attacks): her first attack is the third and cleaves for 20-130 (by level) + 50% AP magic damage; off, she starts from none and her 3rd attack does", primed: { P: 2 } }],
  RekSai: [{ key: "fury", label: "Full Fury", tip: "Comes straight from a camp with full Fury (100, from 4 hits; it drains a few seconds out of combat): her first Furious Bite deals 120% of its damage as true damage; off, she starts from none and 4 hits (attacks and her E) fill it", need: "E", full: true }],
  Ekko: [{ key: "sphere", label: "Sphere placed", tip: "Launched Parallel Convergence 3 s before the fight (its delay): the sphere forms as the fight starts and he walks in, stunning for 2.25 s and shielding at once, and his combo goes on without W; off, his W stuns and shields 3 s after its cast", need: "W", thrown: ["W"], ago: 3 }],
  Lillia: [{ key: "seed", label: "Swirlseed lobbed", tip: "Lobs Swirlseed from range as she comes in (cast 1 s before, cooldown running): it lands as the fight starts with its damage, and her combo goes on without it", need: "E", thrown: ["E"], ago: 1 },
    { key: "center", label: "W center hit", tip: "Lands Watch Out! Eep! with the target in its center (aimed after Swirlseed's slow): 3x damage (240 instead of 80 at rank 1); off, it hits with the outer edge", need: "W", parts: { W: { 0: { times: 0 }, 1: { times: 1 } } } }],
  MonkeyKing: [{ key: "stone", label: "Stone Skin stacked", tip: "Comes straight from a camp with 5 Stone Skin stacks (5 s each, refreshed by every hit he or his clone lands, so kept up as he fights): his passive's bonus armor is 6 times as much (4.5-10 by level, x6); off, only the base amount", buffs: { P0: 6 } }], // P0 counts the base (1) and the 5 stacks
  // The gate: 16 s at every rank, up for 4 s (game files and wiki, 2026-12-31), so never two Shock Blasts through one.
  Jayce: [{ key: "gate", label: "Shock Blast gated", tip: "Fires Shock Blast through Acceleration Gate whenever the gate is ready (16 s cooldown): 1.4x damage (227 instead of 162 at rank 3); off, plain Shock Blasts", need: "E", parts: { Q2: { 1: { times: 1 } } }, gate: { key: "Q2", cd: 16, parts: [1], instead: [0] } }],
  Aatrox: [{ key: "pull", need: "W", label: "Chains pull", tip: "The target stays in Infernal Chains' area for 1.5 s: it is hit a second time for the same damage; off, it walks out", traps: { W: { every: 1.5, shots: 2 } } },
    { key: "edges", label: "Q edges hit", tip: "Lands each Darkin Blade with its edge (the sweet spot): 1.75x damage and a short knock-up on every Q; off, they hit with the handle side, for plain damage and no knock-up", need: "Q", parts: { Q: { 0: { times: 0 }, 1: { times: 1 } }, P: { 0: { cool: { every: "pcooldown", less: 2, cast: 2, by: { Q: 4 } } } } } },
    { key: "stance", label: "Stance ready", tip: "Deathbringer Stance ready as the fight starts: his first attack deals 4-10% of the target's max health more and heals him for it; off, he used it on the camp just before (22-10 s, 2 s less for each hit)", unlocked: ["P"] }],
  Ambessa: [{ key: "middle", label: "Sweep middle", tip: "The target stands inside each Cunning Sweep, not at its edge (the outer strip): the sweep deals the text's 50%; off, it lands the edge for full damage, 40-120 + 60% bonus AD + 4-6% max health. Sundering Slam hits the first enemy in full either way", need: "Q", parts: { Q: { 0: { ratio: "calc_damage_1_min_ratio" } } } }],
  Elise: [{ key: "spiderlings", label: "Spiderlings stored", tip: "Comes from a camp with all the Spiderlings her R rank holds (2, 3 at 6, 4 at 11, 5 at 16), stored by her human abilities on the monsters: her first swap to Spider Form summons them all; off, one per Q, W and E she lands on the target first (her combo's three fill up to 3)", swarm: true }],
  Chogath: [{ key: "rupture", label: "Rupture from range", tip: "Opens with Rupture from out of reach (950 range): cast 1.13 s before (0.5 s cast, 0.63 s until the ground erupts), it hits and knocks up for 1 s as the fight starts, and his combo goes on without it; off, he casts it up close and it erupts 1.13 s later", need: "Q", thrown: ["Q"], ago: 1.127 },
    { key: "lands", label: "Rupture lands", tip: "Every Rupture he casts in the fight hits (it erupts 1.13 s after the cast starts); off, the target walks out of it: no damage and no knock-up", need: "Q" }],
  Skarner: [{ key: "open", label: "Open ground", tip: "No wall near: Impale drags the target in the open, for no damage and no stun; off, he slams them into a wall (30-150 + 120% bonus AD + 6% of his max health, stunned 1.1 s)", need: "E", parts: { E: { 0: { times: 0 } } }, noCc: ["E"] }],
  Karthus: [{ key: "requiem", label: "Requiem from afar", tip: "Channels Requiem out of sight (3 s, from fog or before walking in) and opens with it: it lands as the fight starts; off, he channels it mid-fight, standing still for 3 s", need: "R", opens: ["R"], channeled: ["R"] }],
  Taliyah: [{ key: "worked", label: "Worked Ground", tip: "Fights where her Q already hit, at the camp she was clearing: her first Q hurls the boulder (1.8x one rock, 50% less cooldown) and her Qs go on alternating; off, her first Q throws all 5 rocks (2.6x one rock on one target) and leaves Worked Ground for the boulder", need: "Q", full: true }],
  Sylas: [{ key: "charged", label: "Petricite charged", tip: "Comes straight from a camp with 3 Petricite Burst charges (one per ability cast there, they last a few seconds): his first attacks whirl his chains for 130% AD + 30% AP magic damage, with the attack speed on; off, he starts from none and each ability cast stores one", stored: { P: 3 } }],
  Naafiri: [{ key: "qrange", label: "Q from range", tip: "Opens with Darkin Daggers from its 900 range: the first cast and its bleed hit as the fight starts (cast 1 s before, cooldown running) and her combo's second Q is the recast (missing-health damage and the heal)", need: "Q", landed: ["Q"], ago: 1, keep: true }],
  Kindred: [{ key: "marks", label: "4 Marks", tip: "Four Marks taken: Q's attack speed, W's current-health bites and E's missing-health pounce all grow (0 Marks when off)", counts: { "{64290302}": 4 } }],
};

export function stacksAt(build, data) {
  const opt = {}, minute = build.minute ?? 10;
  for (const c of controlsOf(build, data)) {
    if (c.label === "Legend stacks") opt[c.full] = Math.min(c.max, Math.floor(minute));
    else if (c.id === "r8128" && c.key === "souls") opt[c.full] = Math.floor(minute / 2);
    else if (c.id === "r8429") opt[c.full] = minute >= 12 ? 1 : 0;
  }
  return opt;
}

/** One side's fight against the other, as events on its own clock: hit, heal, shield, cc. */
function timeline(X, Y, data, seconds) {
  const kept = X.vs?.get(Y.base ?? Y); // the same for every head start, and for each order Y tries
  if (kept?.seconds === seconds) return kept.events;
  const target = { ...Y.me, kind: "champion", name: Y.name };
  const r = simulate({
    build: X.build, data, target, ranks: X.ranks, parts: X.parts, onHit: X.onHit, reduce: X.reduce, timed: X.timed,
    opening: X.opening, recasts: X.recasts, presses: X.presses, gate: X.gate, before: X.before, set: X.set, planted: X.planted, ramped: X.ramped, cooling: X.cooling, primed: X.primed, charges: X.charges, open: X.open, channeled: X.channeled, stacks: X.stacks, fight: { seconds, attack: true, casts: X.casts }, endless: true, ramps: X.ramps, resets: X.resets, swings: X.swings, dashes: X.dashes, needs: X.needs, mark: X.mark, zone: X.zone, misses: X.misses, shadows: X.shadows, refunds: X.refunds, empower: X.empower, dragon: X.dragon, burst: X.burst, castTimes: X.castTimes, procs: X.procs, grows: X.grows, cuts: X.cuts, shells: X.shells, restarts: X.restarts, strikes: X.strikes, stops: X.stops,
  });
  const me = r.me, events = [];
  const x = { level: X.level, me, target, melee: me.melee };
  const spell = (key) => /^[QWER]/.test(key ?? ""); // a cast: silences hold it back
  // DELAYS: a cast's crowd control, shields and own hits land later (Ekko's chronosphere, Cho'Gath's Rupture), except
  // the casts set before the fight, which come first in r.casts and r.shields (one per set entry).
  const delayed = () => { // per key: 0 for the first casts set before the fight, its delay after
    const n = {};
    return (key) => { const d = X.delays?.[key] ?? 0; n[key] = (n[key] ?? 0) + 1; return d && n[key] > (X.set ?? []).filter((k) => k === key).length ? d : 0; };
  };
  const shieldLate = delayed(), castLate = delayed();
  const seen = {}; // MISSES: which casts hit no one, all but the ones set before the fight
  const missed = new Set(r.casts.filter((c) => !c.recast && X.misses?.includes(c.key) && (seen[c.key] = (seen[c.key] ?? 0) + 1) > (X.set ?? []).filter((k) => k === c.key).length));
  const lateBy = new Map(r.casts.map((c) => [c, c.recast ? 0 : castLate(c.key)]));
  const hitLate = (h) => { // an ability hit lands with its cast's delay (the last cast of its slot at or before it)
    if (h.kind !== "ability" || !X.delays?.[h.action]) return 0;
    const c = r.casts.filter((d) => d.key === h.action && !d.recast && d.t <= h.t + 1e-9).at(-1);
    return c ? lateBy.get(c) : 0;
  };
  for (const h of r.hits) {
    const cast = (h.kind === "ability" || h.burst) && spell(h.action);
    if (h.kind === "ability" && X.deathMarks?.[h.action]) continue; // lands as the mark ends
    const t = h.t + hitLate(h);
    events.push({ t, kind: "hit", amount: h.dealt, key: h.action || "A", type: h.type, cast, ...(h.chan && { chan: h.chan }), ...(h.kind === "ability" && X.traps?.[h.action] && { trap: X.traps[h.action], current: h.current }), ...(h.left !== undefined && { slot: h.slot, left: h.left }) });
    const vamp = h.dealt * h.vamp * (1 + (h.heals ?? me.healsReceived.total));
    if (vamp > 0) events.push({ t, kind: "heal", amount: vamp, key: "vamp", cast, ...(h.chan && { chan: h.chan }) });
  }
  for (const h of r.heals) if (h.t !== undefined) events.push({ t: h.t, kind: "heal", amount: h.amount, key: h.action, cast: spell(h.action), ...(h.chan && { chan: h.chan }), ...(h.missing && { missing: h.missing }) });
  if (X.revive) for (const f of r.fulls ?? []) events.push({ t: f.t, kind: "full", key: f.action, cast: spell(f.action), seconds: f.seconds });
  // A form's bonus health (Shyvana's Dragon Form): on at the cast, off when its bar runs dry.
  for (const f of r.forms ?? []) if (X.dragon?.health > 0) {
    events.push({ t: f.t, kind: "grow", amount: X.dragon.health, key: X.dragon.by, cast: true });
    if (f.until < Infinity) events.push({ t: f.until, kind: "shrink", amount: X.dragon.health, key: X.dragon.by, cast: true });
  }
  for (const s of r.shields) {
    const t = s.t + (spell(s.action) ? shieldLate(s.action[0]) : 0);
    const ability = spell(s.action) ? X.abilities.find((a) => a.key === s.action[0]) : null;
    events.push({ t, kind: "shield", amount: s.amount, key: s.action, cast: !!ability, lasts: ability ? shieldSeconds(ability, X.ranks[ability.key], x) : SHIELD_SECONDS });
  }
  // Smite once, at the start (one charge kept for the camps), and Scorchclaw's burn on the first hit, then each refill.
  if (X.pet?.stage >= 1) events.push({ t: 0, kind: "hit", amount: SMITE_DAMAGE, key: "Smite", type: "true", cast: false });
  // A toggled aura: on when the side can first act, a second's damage then and every second after (duel()).
  for (const a of X.auras ?? []) {
    const k = { physical: "armor", magic: "mr" }, xr = { ...x, rank: X.ranks[a.key] };
    const byType = new Map();
    for (const p of a.parts) {
      const res = k[p.type] ? effectiveResist(target[k[p.type]].total, k[p.type] === "armor" ? { pen: me.armorPen.total, flatPen: me.lethality.total } : { pen: me.magicPenPct.total, flatPen: me.magicPen.total }) : 0;
      byType.set(p.type, (byType.get(p.type) ?? 0) + partAmount(p, xr) * p.times * mitigation(res));
    }
    for (const [type, amount] of byType) if (amount > 0) events.push({ t: 0, kind: "aura", amount, key: a.key, type, cast: true });
  }
  if (X.ignite) events.push({ t: 0, kind: "ignite", amount: IGNITE.base + IGNITE.perLevel * X.level, key: "Ignite", cast: false });
  if (X.pet?.kind === "scorch" && X.pet.stage >= 2) {
    let ready = 0;
    for (const e of events) if (e.kind === "hit" && e.key !== "Smite" && e.amount > 0 && e.t >= ready) {
      e.burn = BURN.share * Y.me.hp.total;
      ready = e.t + BURN.refill;
    }
  }
  // A form's own resists (Jayce's hammer): up before the fight (duel()), off at each swap away, on at each swap back.
  for (const [key, g] of Object.entries(X.guards)) if (g.stance) for (const c of r.casts) {
    if (c.key === "R" && !c.recast) events.push({ t: c.t, kind: "unguard", key, cast: true });
    else if (c.key === key) events.push({ t: c.t, kind: "guard", key, cast: true, armor: g.armor ?? 0, mr: g.mr ?? 0, leech: g.leech, cut: g.cut ?? 0, lasts: Infinity });
  }
  let firsts = null; // keys whose first cast has gone (charged)
  for (const c of r.casts) {
    const g = X.guards[c.key];
    if (c.chan) events.push({ t: c.t, kind: "channel", key: c.key, cast: true, chan: c.chan });
    if (!c.recast && X.plates?.some((p) => p.key === c.key && p.cast)) events.push({ t: c.t, kind: "plate", key: c.key, cast: true });
    if (X.blood && !c.recast && spell(c.key)) events.push({ t: c.t, kind: "cost", key: c.key, cast: true, share: X.blood.cost });
    if (!c.recast) for (const k of X.stops?.[c.key] ?? []) if (X.guards[k]) events.push({ t: c.t, kind: "unguard", key: k, cast: true });
    if (g && !g.stance && !c.recast) events.push({ t: c.t, kind: "guard", key: c.key, cast: true, armor: g.armor ?? 0, mr: g.mr ?? 0, leech: g.leech, steal: g.steal, cut: g.cut ?? 0, lasts: g.seconds ?? 0 });
    const hide = X.hides?.[c.key];
    if (hide?.seconds > 0 && !c.recast) events.push({ t: c.t, kind: "hide", key: c.key, cast: true, seconds: hide.seconds });
    const back = X.recovers?.[c.key];
    if (back && !c.recast) events.push({ t: c.t, kind: "recover", key: c.key, cast: true, share: back.share, window: back.window ?? 0 });
    if (missed.has(c)) continue;
    const late = lateBy.get(c);
    const later = (X.recasts[c.key] ?? []).some((r) => r.moved); // its crowd control comes with the recast
    if (later ? !c.recast : c.recast && !X.recasts[c.key]?.[c.recast - 1]) continue;
    const cc = X.ccOff?.includes(c.key) ? null : ccOf(X.abilities.find((a) => a.key === c.key), X.ranks[c.key], x, X.without);
    if (cc && CC_SECONDS[X.id]?.[c.key] !== undefined) cc.seconds = CC_SECONDS[X.id][c.key]; // a quick release (Zac's E)
    // Charged before the fight (CONDITIONS charged): the first cast's crowd control lasts the named length.
    if (cc && X.charged?.[c.key] > 0 && !c.recast && !(firsts ??= new Set()).has(c.key)) { firsts.add(c.key); cc.seconds = Math.min(2.5, X.charged[c.key]); }
    if (cc?.nth) {
      // The nth of this cast's empowered attacks (hits of its slot that spend a charge), before its next cast;
      // it rides the attack queue. None in time (the fight ends first): no crowd control.
      const until = r.casts.find((d) => d.key === c.key && !d.recast && d.t > c.t)?.t ?? Infinity;
      const ts = [...new Set(events.filter((e) => e.kind === "hit" && e.slot === c.key && e.t >= c.t && e.t < until).map((e) => e.t))];
      if (ts.length >= cc.nth) events.push({ t: ts[cc.nth - 1], kind: "cc", key: c.key, cast: false, ...cc });
    } else if (cc) events.push({ t: c.t + late + (c.wait ?? 0), kind: "cc", key: c.key, cast: true, ...cc, ...(c.chan && { chan: c.chan }) });
  }
  for (const c of r.casts) {
    const m = c.recast ? null : X.deathMarks?.[c.key];
    if (m) events.push({ t: c.t, kind: "mark", key: c.key, cast: true, ...m, type: "physical", amount: r.hits.filter((h) => h.kind === "ability" && h.action === c.key && h.t === c.t).reduce((v, h) => v + h.dealt, 0) });
  }
  // CLONES: a copy of the attacks that follow the cast, on its own clock.
  for (const c of r.casts) {
    const copy = c.recast ? null : X.clones?.[c.key];
    if (!copy) continue;
    const hits = r.hits.filter((h) => ["attack", "onhit"].includes(h.kind) && !h.slot && h.t > c.t + copy.after && h.t <= c.t + copy.seconds)
      .map((h) => ({ after: h.t - c.t, amount: h.dealt * copy.share, type: h.type }));
    events.push({ t: c.t, kind: "clone", key: "Clone", cast: true, hits });
  }
  // SUMMONS: attacks of what a cast summons, against the plain resists; weaker while an earlier one still stands.
  const until = []; // when each one so far leaves
  for (const c of r.casts) {
    const s = c.recast ? null : X.summons?.[c.key];
    if (!s) continue;
    const k = { physical: "armor", magic: "mr" }[s.type];
    const got = k ? mitigation(effectiveResist(target[k].total, s.pen && k === "mr" ? { pen: me.magicPenPct.total, flatPen: me.magicPen.total } : { pen: 0, flatPen: 0 })) : 1;
    const earlier = [...until];
    events.push({ t: c.t, kind: "clone", key: s.name, cast: true, hits: s.hits.map((h) => ({ ...h, type: s.type, amount: h.amount * got * (s.overlap !== undefined && earlier.some((u) => u > c.t + h.after) ? s.overlap : 1) })) });
    until.push(c.t + s.seconds);
  }
  // SWARMS: each first-form cast stores a pet (up to count; all of them when it arrives full), each swap to the other form
  // summons the stored ones and each swap back ends them. Their attacks are worked out against the plain resists.
  if (X.swarm) {
    const s = X.swarm, k = { physical: "armor", magic: "mr" }[s.type];
    const amount = s.amount * (k ? mitigation(effectiveResist(target[k].total, { pen: 0, flatPen: 0 })) : 1);
    let stored = s.full ? s.count : 0, other = false;
    for (const c of r.casts) {
      if (c.recast) continue;
      if (c.key === s.by) {
        other = !other;
        if (other && stored > 0) events.push({ t: c.t, kind: "swarm", key: "Spiderlings", cast: true, count: stored, amount, type: s.type, period: s.period, windup: s.windup });
        else if (!other) events.push({ t: c.t, kind: "unswarm", key: "Spiderlings", cast: true });
        if (other) stored = 0;
      } else if (!other && s.from.includes(c.key)) stored = Math.min(s.count, stored + 1);
    }
  }
  const sorted = events.map((e, i) => ({ ...e, i })).sort((a, b) => a.t - b.t || a.i - b.i);
  (X.vs ??= new Map()).set(Y.base ?? Y, { seconds, events: sorted });
  return sorted;
}

/**
 * A and B fight. head: seconds A starts before B can act (negative: B starts first). Returns
 * { winner: 0 | 1 | null, finished, left: [hp, hp], max: [hp, hp], time, log: [{ t, who, kind, key, amount }] }.
 */
export function duel(A, B, data, { head = 0, seconds = SECONDS } = {}) {
  // Each side runs two queues, attacks and casts, so a silence can hold back casts while attacks go on.
  // A stop (stun and the like) holds both: the side's offset moves every later event. A silence holds
  // the casts alone: the cast queue's own held time moves only its later events.
  const sides = [A, B].map((X, n) => {
    const events = timeline(X, n ? A : B, data, seconds);
    return {
      X, queues: [false, true].map((cast) => ({ cast, events: events.filter((e) => !!e.cast === cast), i: 0, held: 0 })),
      free: n ? Math.max(0, head) : Math.max(0, -head), mute: 0, offset: 0, chan: null, chanEnd: 0, locks: {}, hp: X.me.hp.total, top: X.me.hp.total, dead: null, plates: (X.plates ?? []).map((p) => ({ ...p, n: 0, until: -1, last: "" })), full: -1, safe: -1, wounds: -1, marks: [], // DEATH_MARKS running: { from, until, dealt }
      taken: [], // { t, amount }: damage landed on this side, shields included (RECOVERS)
      shields: X.pet?.shield ? [{ amount: X.pet.shield, until: Infinity }] : [], // Mosstomper's, up before the fight
      // GUARDS: bonus resists and healing back a share of damage, until a time; a stance's from the start (Jayce's hammer)
      guards: Object.entries(X.guards).filter(([key, g]) => g.stance || (X.rested ?? []).includes(key)).map(([key, g]) => ({ key, armor: g.armor ?? 0, mr: g.mr ?? 0, leech: g.leech, cut: g.cut ?? 0, until: Infinity, linger: g.stance ? 0 : g.linger ?? 0 })),

    };
  });
  const plan = (s, q) => q.events[q.i].t + s.offset + q.held;
  const when = (s, q) => (q.i < q.events.length ? Math.max(plan(s, q), s.free, q.cast ? s.mute : 0) : Infinity);
  const log = [];
  sides.forEach((s, n) => { if (s.shields.length) log.push({ t: 0, who: n, kind: "shield", key: "Mosstomper", amount: s.X.pet.shield }); });
  sides.forEach((s, n) => { for (const g of s.guards) log.push({ t: 0, who: n, kind: "guard", key: g.key, amount: g.armor || g.mr, until: Infinity }); });
  /**
   * Crowd control on side n at t ends the channel it is in (breaks in HELD): the rest never lands (or goes off at once, weaker
   * by the time cut short: share), its guard ends, what follows comes sooner, and it has its full cooldown (locks).
   */
  const stop = (n, t) => {
    const s = sides[n], c = s.chan, rest = c ? s.chanEnd - t : 0;
    s.chan = null;
    if (!(rest > 1e-9)) return;
    const length = c.end - c.start;
    for (const q of s.queues) q.events = q.events.filter((e, i) => {
      if (i < q.i || e.chan !== c) return true;
      if (c.share && e.kind === "hit") dots.push({ t, n, amount: e.amount * (1 - rest / length), key: e.key, type: e.type });
      return false;
    });
    for (const g of s.guards) if (g.key === c.key && g.until > t) { g.until = t; log.push({ t, who: n, kind: "unguard", key: g.key }); }
    s.locks[c.key] = s.chanEnd - length + (c.ready - c.start);
    s.offset -= rest;
    log.push({ t, who: n, kind: "broken", key: c.key });
  };
  /** The channel c planned at t can't start for another wait seconds: it moves there, and what was planned in between comes first. */
  const postpone = (s, c, wait) => {
    const length = c.end - c.start, later = { ...c, start: c.start + wait, end: c.end + wait, ready: c.ready + wait };
    const move = (e) => (e.chan === c ? { ...e, t: e.t + wait, chan: later } : e.t >= c.end - 1e-9 && e.t < c.end + wait - 1e-9 ? { ...e, t: e.t - length } : e);
    for (const q of s.queues) q.events = [...q.events.slice(0, q.i), ...q.events.slice(q.i).map(move).sort((a, b) => a.t - b.t || a.i - b.i)];
  };
  // Damage over time already on the target: it ticks whatever its dealer does next.
  const dots = [];
  /** The heal factor for side s at t: Ignite's cut. */
  const healing = (s, t) => (t < s.wounds ? 1 - IGNITE.cut : 1) * (1 + (s.X.blood?.missing ?? 0) * Math.max(0, 1 - s.hp / s.top));
  /**
   * n deals amount of type to the other side at t, through its guards' resists, damage reduction and its shields, and heals back what
   * its own guards leech; true when that kills. Hits were worked out against the plain resists: the guard's bonus
   * rescales them, with n's penetration and reductions.
   */
  const strike = (n, t, amount, key, type) => {
    const me = sides[n], foe = sides[1 - n];
    if (t < foe.safe - 1e-9) return false; // reviving
    const k = type === "physical" ? "armor" : type === "magic" ? "mr" : null;
    const bonus = k ? foe.guards.filter((g) => g.until > t).reduce((v, g) => v + g[k], 0) + foe.plates.filter((p) => p.until > t).reduce((v, p) => v + p.n * p[k], 0) : 0;
    if (bonus > 0) {
      const a = me.X.me, r = me.X.reduce ?? {};
      const cut = { flatCut: r[`${k}Flat`] ?? 0, cut: r[k] ?? 0, pen: k === "armor" ? a.armorPen.total : a.magicPenPct.total, flatPen: k === "armor" ? a.lethality.total : a.magicPen.total };
      const plain = foe.X.me[k].total;
      amount *= mitigation(effectiveResist(plain + bonus, cut)) / mitigation(effectiveResist(plain, cut));
    }
    // Stacks of resists: another for each attack or ability that lands (its parts at one moment count once), all refreshed.
    if (/^([AQWER]\d?|Clone)$/.test(key)) for (const p of me.plates) {
      const live = p.until > t, id = `${key}@${t}`;
      if (p.hits && p.last !== id) { p.n = Math.min(p.max, (live ? p.n : 0) + p.hits); p.last = id; p.until = t + p.seconds; } else if (live) p.until = t + p.seconds;
    }
    // Damage reduction (Bel'Veth's E): a share off every type, true damage too.
    const reduced = foe.guards.filter((g) => g.until > t).reduce((v, g) => v + (g.cut ?? 0), 0);
    if (reduced > 0) amount *= Math.max(0, 1 - reduced);
    const leech = me.guards.filter((g) => g.until > t).reduce((v, g) => v + (g.leech ?? 0) + (key === "A" ? g.steal ?? 0 : 0), 0);
    if (leech > 0 && me.dead === null) {
      const before = me.hp;
      me.hp = Math.min(me.top, me.hp + amount * leech * (1 + me.X.me.healsReceived.total) * healing(me, t));
      if (me.hp > before) log.push({ t, who: n, kind: "heal", key: "leech", amount: me.hp - before });
    }
    foe.shields = foe.shields.filter((s) => s.until > t && s.amount > 0).sort((a, b) => a.until - b.until);
    foe.taken.push({ t, amount });
    if (k) for (const m of me.marks) if (t >= m.from - 1e-9 && t < m.until - 1e-9) m.dealt += amount;
    // A lingering guard (Frost Armor) holds through this first hit and ends its linger seconds later.
    for (const g of foe.guards) if (g.linger > 0 && g.until === Infinity) {
      g.until = t + g.linger;
      const shown = log.find((e) => e.kind === "guard" && e.who === 1 - n && e.key === g.key && e.until === Infinity);
      if (shown) shown.until = g.until;
    }
    let rest = amount;
    for (const s of foe.shields) { const soak = Math.min(s.amount, rest); s.amount -= soak; rest -= soak; }
    foe.hp -= rest;
    log.push({ t, who: n, kind: "hit", key, amount });
    if (foe.hp <= 0 && t < foe.full - 1e-9) { // GROWS' revive, once a fight
      const r = foe.X.revive;
      foe.full = -1; foe.revived = true;
      foe.hp = r.share * foe.top;
      foe.safe = t + r.rest;
      for (const s of sides) s.free = Math.max(s.free, foe.safe);
      log.push({ t, who: 1 - n, kind: "revive", key: "P", amount: foe.hp, until: foe.safe });
    }
    if (foe.hp <= 0) foe.dead = t;
    return foe.hp <= 0;
  };
  for (let guard = 0; guard < 20000; guard++) {
    // Earliest event first; on a tie, A before B, then the order the side planned them.
    let best = null;
    sides.forEach((s, n) => s.queues.forEach((q) => {
      const t = when(s, q);
      if (t === Infinity) return;
      const order = q.events[q.i].i;
      if (!best || t < best.t || (t === best.t && (n < best.n || (n === best.n && order < best.order)))) best = { t, n, q, order };
    }));
    const dot = dots.reduce((a, d) => (!a || d.t < a.t ? d : a), null);
    if (dot && dot.t <= seconds && (!best || dot.t < best.t)) {
      dots.splice(dots.indexOf(dot), 1);
      if (strike(dot.n, dot.t, dot.amount * (dot.had ? sides[1 - dot.n].hp / dot.had : 1) + (dot.mark ? dot.mark.dealt * dot.mark.share : 0), dot.key, dot.type ?? "true")) break;
      if (dot.cc) { // a summon's own stun (Daisy's shockwave)
        const held = sides[1 - dot.n], length = dot.cc * (1 - Math.min(1, held.X.me.tenacity.total));
        if (length > 0) stop(1 - dot.n, dot.t);
        held.free = Math.max(held.free, dot.t + length);
        log.push({ t: dot.t, who: dot.n, kind: "cc", key: dot.key, amount: length });
      }
      continue;
    }
    if (!best || !(best.t <= seconds)) break;
    const { t, n, q } = best, me = sides[n], foe = sides[1 - n];
    const planned = plan(me, q), stopped = Math.max(planned, me.free);
    me.offset += stopped - planned;
    q.held += t - stopped;
    const e = q.events[q.i++];
    if (e.chan && e.chan !== me.chan) {
      const wait = (me.locks[e.chan.key] ?? 0) - t;
      if (wait > 1e-9) { q.i--; postpone(me, e.chan, wait); continue; }
      me.chan = e.chan;
      me.chanEnd = t + e.chan.end - e.t;
    }
    if (e.kind === "hit") {
      const had = foe.hp; // bites for a share of current health shrink with it
      if (strike(n, t, e.amount, e.key, e.type)) break;
      if (e.trap) for (let k = 1; k < e.trap.shots; k++) dots.push({ t: t + k * e.trap.every, n, amount: e.amount, key: e.key, type: e.type, ...(e.current && { had }) });
      if (e.burn) for (let k = 1; k <= BURN.ticks; k++) dots.push({ t: t + k, n, amount: e.burn / BURN.ticks, key: "Scorchclaw" });
    } else if (e.kind === "aura") {
      if (strike(n, t, e.amount, e.key, e.type)) break;
      for (let k = t + 1; k <= seconds + 1e-9; k++) dots.push({ t: k, n, amount: e.amount, key: e.key, type: e.type });
    } else if (e.kind === "mark") {
      const mark = { from: t + e.after, until: t + e.after + e.seconds, dealt: 0, share: e.share };
      me.marks.push(mark);
      dots.push({ t: mark.until, n, amount: e.amount, key: e.key, type: e.type, mark });
    } else if (e.kind === "clone") {
      for (const h of e.hits) dots.push({ t: t + h.after, n, amount: h.amount, key: e.key, type: h.type, cc: h.cc });
    } else if (e.kind === "swarm") {
      // Pets attack on their own clock: the owner's stuns don't hold them (dots), until a swap back (unswarm) ends them.
      for (let k = t + e.windup; k <= seconds + 1e-9; k += e.period) dots.push({ t: k, n, amount: e.amount * e.count, key: e.key, type: e.type, swarm: true });
      log.push({ t, who: n, kind: "swarm", key: e.key, amount: e.count });
    } else if (e.kind === "unswarm") {
      for (let i = dots.length - 1; i >= 0; i--) if (dots[i].swarm && dots[i].n === n && dots[i].t > t) dots.splice(i, 1);
      log.push({ t, who: n, kind: "unswarm", key: e.key });
    } else if (e.kind === "ignite") {
      for (let k = 1; k <= IGNITE.ticks; k++) dots.push({ t: t + k, n, amount: e.amount / IGNITE.ticks, key: "Ignite" });
      foe.wounds = Math.max(foe.wounds, t + IGNITE.ticks);
      log.push({ t, who: n, kind: "ignite", key: "Ignite", amount: e.amount, until: t + IGNITE.ticks });
    } else if (e.kind === "heal") {
      const before = me.hp;
      me.hp = Math.min(me.top, me.hp + (e.amount + (e.missing ?? 0) * Math.max(0, me.top - me.hp)) * healing(me, t));
      if (me.hp > before) log.push({ t, who: n, kind: "heal", key: e.key, amount: me.hp - before });
    } else if (e.kind === "recover") {
      // A share of the damage taken in the last window seconds, the cast's own moment included (Rengar's W).
      const taken = me.taken.filter((h) => h.t > t - e.window + 1e-9 && h.t <= t + 1e-9).reduce((v, h) => v + h.amount, 0);
      const before = me.hp;
      me.hp = Math.min(me.top, me.hp + taken * e.share * (1 + me.X.me.healsReceived.total) * healing(me, t));
      if (me.hp > before) log.push({ t, who: n, kind: "heal", key: e.key, amount: me.hp - before });
    } else if (e.kind === "plate") {
      for (const p of me.plates) if (p.key === e.key) { p.n = Math.min(p.max, (p.until > t ? p.n : 0) + p.cast); p.until = t + p.seconds; }
    } else if (e.kind === "cost") {
      me.hp *= 1 - e.share;
    } else if (e.kind === "full") {
      if (!me.revived) me.full = t + e.seconds;
    } else if (e.kind === "grow") {
      me.top += e.amount; me.hp += e.amount;
      log.push({ t, who: n, kind: "grow", key: e.key, amount: e.amount });
    } else if (e.kind === "shrink") {
      me.top -= e.amount; me.hp = Math.min(me.hp, me.top);
      log.push({ t, who: n, kind: "shrink", key: e.key, amount: e.amount });
    } else if (e.kind === "guard") {
      me.guards.push({ key: e.key, armor: e.armor, mr: e.mr, leech: e.leech, steal: e.steal, cut: e.cut, until: t + e.lasts });
      log.push({ t, who: n, kind: "guard", key: e.key, amount: e.armor || e.mr, until: t + e.lasts });
    } else if (e.kind === "unguard") {
      for (const g of me.guards) if (g.key === e.key && g.until > t) { g.until = t; log.push({ t, who: n, kind: "unguard", key: e.key }); }
    } else if (e.kind === "shield") {
      me.shields.push({ amount: e.amount, until: t + e.lasts });
      log.push({ t, who: n, kind: "shield", key: e.key, amount: e.amount, until: t + e.lasts });
    } else if (e.kind === "hide") {
      // Untargetable: the other side's attacks and casts wait (like a stop on them, but nothing for tenacity to shorten).
      foe.free = Math.max(foe.free, t + e.seconds);
      log.push({ t, who: n, kind: "hide", key: e.key, amount: e.seconds });
    } else if (e.kind === "cc") {
      const seconds = e.seconds * (e.moved ? 1 : 1 - Math.min(1, foe.X.me.tenacity.total));
      if (seconds > 0) stop(1 - n, t);
      if (e.silence) foe.mute = Math.max(foe.mute, t + seconds); else foe.free = Math.max(foe.free, t + seconds);
      log.push({ t, who: n, kind: "cc", key: e.key, amount: seconds, word: e.word, silence: e.silence });
    }
  }
  const left = sides.map((s) => Math.max(0, s.hp)), max = sides.map((s) => s.top);
  const dead = sides.findIndex((s) => s.dead !== null);
  const time = dead >= 0 ? sides[dead].dead : seconds;
  // Not finished: whoever has the larger share of health left is ahead.
  const winner = dead >= 0 ? 1 - dead : left[0] / max[0] === left[1] / max[1] ? null : left[0] / max[0] > left[1] / max[1] ? 0 : 1;
  return { winner, finished: dead >= 0, left, max, time, log };
}

// ---------- the best order of the opening combo ----------

/** Every ordering of a list (n! of them). */
function permutations(list) {
  if (list.length < 2) return [list];
  return list.flatMap((x, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)]).map((p) => [x, ...p]));
}

/**
 * Every order of a side's opening: the abilities trade places, so each spot the written combo casts its first, second,
 * ... ability gets each other one in turn (recasts follow the ability, attacks keep their places). The written order
 * comes first. Form swappers keep theirs: their R changes what Q, W and E mean. An ultimate cast once never takes the
 * places of an ability the combo repeats (Karthus' three Qs): the rest would be wasted.
 */
export function orders(X) {
  // A fight that opens with a leap from R (Rengar's camouflage, DASHES start) keeps R first: it is the leap.
  // So does one readied out of sight (a condition's opens: Viego's charged W).
  const lead = DASHES[X.id]?.start && X.opening[0] === "R" ? "R" : X.opens?.length && X.opening[0] === X.opens[0] ? X.opens[0] : null;
  // Burrowed casts (BURROWED: Rek'Sai's Prey Seeker and Un-burrow) keep their places: she surfaces once.
  const under = Object.values(BURROWED[X.id] ?? {});
  const keys = [...new Set(X.opening.filter((k) => k !== "A" && k !== lead && !under.includes(k)))];
  if (FORMS.has(X.id) || keys.length < 2) return [{ opening: X.opening, swap: null }];
  const times = (k) => X.opening.filter((o) => o === k).length;
  const once = !basicR(X.champ) && !X.recasts?.R?.length && !(X.casts?.find((c) => c.key === "R")?.charges > 1);
  return permutations(keys).filter((p) => !once || keys.every((k, i) => p[i] !== "R" || times(k) <= times("R"))).map((p) => {
    const swap = Object.fromEntries(keys.map((k, i) => [k, p[i]]));
    return { opening: X.opening.map((k) => swap[k] ?? k), swap: p.every((k, i) => k === keys[i]) ? null : swap };
  });
}

/** How well side n did: its share of health left minus the other's (a dead side has none). */
const margin = (r, n) => r.left[n] / r.max[n] - r.left[1 - n] / r.max[1 - n];

/** The opening with its next attack moved between two casts in a row, one for each such pair. */
export function weaves(X) {
  const keys = X.combo?.split(" ") ?? [];
  if (keys.length !== X.opening.length) return [];
  return X.opening.flatMap((k, i) => {
    const j = X.opening.indexOf("A", i + 1);
    if (k === "A" || j < i + 2) return [];
    const move = (list) => { const l = [...list]; l.splice(i + 1, 0, ...l.splice(j, 1)); return l; };
    return [{ opening: move(X.opening), combo: move(keys).join(" ") }];
  });
}

/**
 * Each side's best order against the other's written one, from an even start: A and B as they are, or copies playing
 * the order that leaves them most ahead. A tie keeps the written order. A copy carries `written` (the combo as
 * published) and its `combo` with the keys traded and attacks moved forward (weaves).
 */
export function bestOrders(A, B, data, { seconds = SECONDS } = {}) {
  const pick = (X, n) => {
    let best = X, score = -Infinity;
    for (const { opening, swap } of orders(X)) {
      const Z = swap ? { ...X, base: X.base ?? X, vs: undefined, opening, written: X.combo, combo: X.combo?.split(" ").map((k) => swap[k] ?? k).join(" ") ?? null } : X;
      const s = margin(n ? duel(A, Z, data, { seconds }) : duel(Z, B, data, { seconds }), n);
      if (s > score + 1e-9) [best, score] = [Z, s];
    }
    // Then an attack between two casts in a row, as long as it helps: crowd control cast back to back overlaps (Zac's E, Q).
    for (let more = true; more;) {
      more = false;
      for (const w of weaves(best)) {
        const Z = { ...best, base: X.base ?? X, vs: undefined, ...w, written: X.combo };
        const s = margin(n ? duel(A, Z, data, { seconds }) : duel(Z, B, data, { seconds }), n);
        if (s > score + 1e-9) { [best, score] = [Z, s]; more = true; break; }
      }
    }
    if (best.again) { // going under again mid-fight, if it helps; her opening's own Un-burrow isn't held
      const Z = { ...best, base: X.base ?? X, vs: undefined, casts: [...best.casts, ...best.again], channeled: [...(best.channeled ?? []), best.again[0].key] };
      const s = margin(n ? duel(A, Z, data, { seconds }) : duel(Z, B, data, { seconds }), n);
      if (s > score + 1e-9) [best, score] = [Z, s];
    }
    return best;
  };
  return [pick(A, 0), pick(B, 1)];
}

// ---------- a jungler at a level, from the champion's stats ----------

/** R ranks like Q, W and E (more than 4 ranks, Udyr's 6): a point any odd level, not at 6, 11 and 16. */
export function basicR(champ) {
  const r = (champ?.abilities ?? []).find((a) => a.slot === "R");
  return (r?.ranks ?? 0) > 4;
}

/**
 * When a jungler usually reaches each level, in minutes: a fixed estimate, used where timelines haven't measured it.
 * Levels 13-18 come from live Master+ games (share of jungle games reaching each level against how long games last,
 * docs/DUELS.md); level 15 at about 25:00, 18 at about 33:00.
 */
export const LEVEL_MINUTE = [0, 0, 1.75, 2.3, 3.3, 4.7, 6.2, 7.6, 9.2, 10.8, 12.5, 14.5, 16.5, 19, 22, 25, 27.5, 30, 33];
/** Games a level needs in the row's lm before its measured time replaces the fixed one. */
export const LEVEL_MIN_GAMES = 20;
/**
 * Share of the row's timelines that must reach a level for its average to count. The average is over the games that
 * got there, so a level only long games reach looks early (a quick game ends before level 18; a stomp gets there fast).
 */
export const LEVEL_REACH = 0.9;

/**
 * When this jungler reaches each level, in minutes (index = level), from its role row's lm (level: [sum of seconds,
 * games], from timelines). A level counts as measured with LEVEL_MIN_GAMES games and LEVEL_REACH of the games that
 * reached level 2. Past the last measured level, the fixed table's gaps, at the jungler's own pace there (measured
 * time / fixed time). Never earlier than the level before. measured[level] says which came from timelines.
 */
export function levelMinutes(row) {
  const minutes = [...LEVEL_MINUTE], measured = LEVEL_MINUTE.map(() => false);
  const all = Math.max(0, ...Object.values(row?.lm ?? {}).map(([, g]) => g));
  let pace = 1;
  for (let l = 2; l < minutes.length; l++) {
    const [sum, games] = row?.lm?.[l] ?? [0, 0];
    if (games >= LEVEL_MIN_GAMES && games >= LEVEL_REACH * all) {
      minutes[l] = Math.max(sum / games / 60, minutes[l - 1]);
      measured[l] = true;
      pace = minutes[l] / LEVEL_MINUTE[l];
    } else minutes[l] = minutes[l - 1] + (LEVEL_MINUTE[l] - LEVEL_MINUTE[l - 1]) * pace;
  }
  return Object.assign(minutes, { measured });
}

/** Gold a jungler has earned by 10:00, starting 500 included: the one estimate in goldAt's fallback (DUELS.md). */
export const GOLD_AT_10 = 3500;

/**
 * Gold this jungler has earned by a minute, starting 500 included. From its row's gm (minute: [sum of gold, games],
 * timelines' totalGold), between whole minutes in a straight line, once both have LEVEL_MIN_GAMES games. Otherwise
 * from the row's real totals: 500 at the start, 551 at 1:30 (passive gold only), GOLD_AT_10, then a straight line
 * to its average gold at its average game length (m.gold / games at m.secs / games), carried on past it. Past the
 * last measured minute, the fallback's slope from there.
 */
export function goldAt(row, minute) {
  const gm = row?.gm ?? {};
  const real = (k) => (gm[k]?.[1] >= LEVEL_MIN_GAMES ? gm[k][0] / gm[k][1] : null);
  const m = row?.m ?? {}, games = m.m_games || m.games || 1;
  const end = m.secs && m.gold ? [m.secs / games / 60, m.gold / games] : [27, 13000]; // live Master+ junglers' average
  const points = [[0, 500], [1.5, 551], [10, GOLD_AT_10], end[0] > 10 ? end : [11, GOLD_AT_10 + 500]];
  const guess = (t) => {
    let i = 1;
    while (i < points.length - 1 && t > points[i][0]) i++;
    const [[x0, y0], [x1, y1]] = [points[i - 1], points[i]];
    return y0 + ((y1 - y0) * (t - x0)) / (x1 - x0);
  };
  const lo = Math.floor(minute), hi = Math.ceil(minute);
  if (real(lo) !== null && real(hi) !== null) return real(lo) + (real(hi) - real(lo)) * (minute - lo);
  const last = Object.keys(gm).map(Number).filter((k) => k <= minute && real(k) !== null).sort((a, b) => a - b).at(-1);
  return last === undefined ? guess(minute) : real(last) + guess(minute) - guess(last);
}

const top = (o, keep = () => true) => Object.entries(o ?? {}).filter(([k]) => keep(k)).sort((a, b) => b[1][0] - a[1][0])[0]?.[0];

/** The most common item order for a keystone, finished items only. */
function mainPath(path, keystone) {
  const merged = {};
  for (const [full, [g]] of Object.entries(path ?? {})) {
    const [ks, key] = full.split("|");
    if (keystone && Number(ks) !== keystone) continue;
    merged[key] = (merged[key] ?? 0) + g;
  }
  const steps = [];
  for (let at = ""; ;) {
    const next = Object.entries(merged).filter(([k]) => k.split(">").length === steps.length + 1 && (!at || k.startsWith(`${at}>`))).sort((a, b) => b[1] - a[1])[0];
    if (!next) return steps;
    steps.push(Number(next[0].split(">").at(-1)));
    at = next[0];
  }
}

/** When junglers go back to shop, in minutes: after the first clear, then every 3.5 minutes or so. recallMinutes' fallback. */
export const RECALLS = [3.6, 7.5, 11, 14.5, 18, 21.5, 25];

/**
 * When this jungler goes back to shop, in minutes: its row's rc (nth shop: [sum of seconds, games], timelines'
 * purchases) once a shop has LEVEL_MIN_GAMES games. A shop without enough games falls back to RECALLS, moved by
 * the last measured shop before it (or its spacing past RECALLS' end), so the list always rises.
 */
export function recallMinutes(row) {
  const rc = row?.rc ?? {};
  const real = (n) => (rc[n]?.[1] >= LEVEL_MIN_GAMES ? rc[n][0] / rc[n][1] / 60 : null);
  const count = Math.max(RECALLS.length, ...Object.keys(rc).map(Number).filter((n) => real(n) !== null));
  const guess = (i) => RECALLS[i] ?? RECALLS.at(-1) + (i - RECALLS.length + 1) * (RECALLS.at(-1) - RECALLS.at(-2));
  const out = [];
  let shift = 0;
  for (let i = 0; i < count; i++) {
    const r = real(i + 1);
    if (r !== null) shift = r - guess(i);
    out.push(Math.max(r ?? guess(i) + shift, (out.at(-1) ?? 0) + 0.25));
  }
  return out;
}

/**
 * What a jungler has at a level, from its role row (/api/champion): skill points, the most common rune page and shards,
 * and what it bought at its last recall: the most common item order for that keystone, each item through its recipe
 * (the recorded component order for the first three, the game's recipe otherwise), as far as the gold goes.
 * Returns { level, minute, recall, gold (earned by the recall), budget (after the pet), items, runes, shards, ranks,
 * spells (the most common pair, ids) }.
 */
export function jungleBuild(row, level, data, champ) {
  const minute = levelMinutes(row)[level];
  const ranks = { Q: 0, W: 0, E: 0, R: 0 };
  const basic = basicR(champ);
  // The max order covers Q, W and E; a basic R comes last when not recorded.
  const order = [...(top(row.mx) ?? "QWE"), ...(basic ? ["R"] : [])];
  const most = (s) => (champ?.abilities ?? []).find((a) => a.slot === s)?.ranks ?? (s === "R" ? 3 : 5);
  const cap = (s, l) => (s === "R" && !basic ? (l >= 16 ? 3 : l >= 11 ? 2 : l >= 6 ? 1 : 0) : Math.min(most(s), Math.ceil(l / 2)));
  for (let l = 1; l <= level; l++) {
    const k = top(row.lv, (key) => parseInt(key) === l);
    let slot = k ? k.replace(/^\d+/, "") : null;
    if (!(slot in ranks) || ranks[slot] >= cap(slot, l)) { // not recorded: the usual R levels, then the most common max order
      slot = !basic && ranks.R < cap("R", l) ? "R" : (l <= 3 && order.find((s) => !ranks[s])) || order.find((s) => ranks[s] < cap(s, l));
    }
    if (slot) ranks[slot]++;
  }
  const page = top(row.pg);
  const runes = page ? page.replace("|", "-").split("-").map(Number).filter((id) => data.runes[id]) : [];
  const shards = [0, 1, 2].map((slot) => Number(top(row.sh, (k) => k.startsWith(`${slot}:`))?.split(":")[1])).filter(Boolean);
  const recall = recallMinutes(row).filter((r) => r <= minute + 1e-9).at(-1) ?? null;
  const gold = Math.round(recall === null ? 500 : goldAt(row, recall));
  const start = (top(row.st) ?? "").split("-").map(Number).find((id) => PETS.has(id));
  const budget = gold - (start ? data.items[start]?.gold ?? 450 : 0);
  const { items } = shop(start ? [start] : [], budget, mainPath(row.path, runes[0]), row.cmp, data.items);
  const spells = (top(row.sp) ?? "").split("-").map(Number).filter(Boolean);
  return { level, minute, recall, gold, budget, items, runes, shards, ranks, spells };
}

/**
 * Buys finished items in order with the gold there is: each through its components, so a half-bought item leaves its
 * parts in the bag. A part that doesn't fit is skipped for the cheaper ones after it; the next item waits.
 * cmp: recorded component orders, "n|item|a>b>c" for the nth item finished.
 */
export function shop(bag, gold, path, cmp, items) {
  const cost = (id) => items[id]?.gold ?? Infinity;
  let left = gold;
  const parts = (id, nth) => {
    const said = nth && top(cmp, (k) => k.startsWith(`${nth}|${id}|`));
    const list = said ? said.split("|")[2].split(">").map(Number) : [];
    const from = items[id]?.from ?? [];
    // The recorded order first, then whatever else the recipe needs.
    const rest = [...from];
    for (const p of list) { const at = rest.indexOf(p); if (at >= 0) rest.splice(at, 1); }
    return [...list.filter((p) => from.includes(p)), ...rest];
  };
  /** Buys one item; true when it's in the bag. */
  const buy = (id, nth = 0) => {
    if (!items[id]) return false;
    const held = [];
    let short = false; // a part didn't fit: the cheaper ones after it are still bought, as players do
    for (const p of parts(id, nth)) {
      const at = bag.indexOf(p);
      if (at >= 0) { held.push(bag.splice(at, 1)[0]); continue; }
      if (!buy(p)) { short = true; continue; }
      held.push(bag.splice(bag.lastIndexOf(p), 1)[0]);
    }
    const rest = cost(id) - held.reduce((n, p) => n + cost(p), 0);
    if (short || left < rest) { bag.push(...held); return false; }
    left -= rest;
    bag.push(id);
    return true;
  };
  for (const [n, id] of path.entries()) if (!buy(id, n + 1)) break;
  return { items: bag, left };
}

/** Both junglers at one level, every head start, with and without ultimates: what the page shows for one pair. */
export function matchup(a, b, level, data, heads = [-5, -3, -1, 0, 1, 3, 5]) {
  const ultStates = level >= 6 ? [[true, true], [true, false], [false, true], [false, false]] : [[false, false]];
  return ultStates.map(([ua, ub]) => {
    const [A, B] = bestOrders(
      prepare({ champ: a.champ, ...jungleBuild(a.row, level, data, a.champ), ult: ua }, data),
      prepare({ champ: b.champ, ...jungleBuild(b.row, level, data, b.champ), ult: ub }, data), data);
    return { ult: [ua, ub], A, B, cells: heads.map((head) => ({ head, ...duel(A, B, data, { head }) })) };
  });
}

/** The smallest head start each side needs to win, from a row of cells: [for A, for B], null if none listed wins. */
export function needed(cells) {
  const a = cells.filter((c) => c.winner === 0 && c.finished).map((c) => c.head);
  const b = cells.filter((c) => c.winner === 1 && c.finished).map((c) => 0 - c.head); // 0 - 0 is 0, not -0
  return [a.length ? Math.min(...a) : null, b.length ? Math.min(...b) : null];
}

