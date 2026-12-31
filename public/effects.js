// What items and runes do beyond their plain stats. Numbers come from the game files (f.vals, f.calc), only the logic is
// written here, so a patch that changes numbers needs no change. test/rule-texts.txt holds the text each
// rule was written for, so a patch that changes the wording shows up.
//
// A rule: { controls, stats(b, f), convert(b, f), amp(sim, hit, f), onHit, beforeAttack, afterAttack, onCast, abilityHit,
// damaged, again, end, tick, unmodeled }. again: whether an attack applies on-hit effects once more. tick is for fights on a clock (simulate's fight), where end isn't called. Controls with auto build up during a combo unless set by hand.
// f: { id, name, vals, calc, n(name) } where n evaluates one of the item's formulas.

import { evaluate } from "./engine.js";

const lerp = (a, b, level) => a + ((b - a) * (Math.min(18, level) - 1)) / 17;
const yes = (key, label, on = true) => ({ key, label, type: "toggle", default: on ? 1 : 0 });
const stacks = (key, label, max, o = {}) => ({ key, label, type: "stacks", max, default: 0, ...o });
const on = (sim, f, key, d = 1) => (sim.opt[`${f.id}.${key}`] ?? d) > 0;
const champOnly = (sim) => sim.champion;
/** Yun Tal's Flurry now: from an attack on a champion for ASDuration, then ready again after Cooldown, which later attacks shorten. */
const flurry = (sim, f, attack = false) => {
  const key = `${f.id}.flurry`, { ASDuration, Cooldown, AACDR, CritCDR } = f.vals;
  const y = (sim.state[f.id] ??= { until: -1, ready: 0 });
  if (attack && champOnly(sim)) {
    if (sim.t >= y.ready - 1e-9) { y.until = sim.t + ASDuration; y.ready = sim.t + Cooldown; } else y.ready -= AACDR + sim.me.crit.total * (CritCDR - AACDR);
  }
  const on = sim.t < y.until - 1e-9 ? 1 : 0;
  if (sim.build.opt?.[key] !== 0 && (sim.opt[key] ?? 1) !== on) { sim.opt[key] = on; sim.recompute(); }
};
/**
 * Hail of Blades now: { left: fast attacks to come, from: its first one, last, more: those added by attack resets, now }. It ends with
 * its last attack or Duration after one, and is back Cooldown after its first (assumed; the wiki doesn't say, 2026-12-31).
 */
const hail = (sim, f) => {
  const key = `${f.id}.as`, { NumHits, Duration, Cooldown } = f.vals;
  const fresh = () => ({ left: NumHits, more: 0 });
  let h = (sim.state[f.id] ??= fresh());
  if (h.last !== undefined && sim.t - h.last > Duration + 1e-9) h.left = 0;
  if (h.left <= 0 && h.from !== undefined && sim.t >= h.from + Cooldown - 1e-9) h = sim.state[f.id] = fresh();
  const on = h.left > 0 ? 1 : 0;
  if (sim.build.opt?.[key] !== 0 && (sim.opt[key] ?? 1) !== on) { sim.opt[key] = on; sim.recompute(); }
  return h;
};
const monster = (sim) => ["camp", "dragon", "epic"].includes(sim.target.kind);
const isAbility = (hit) => hit.kind === "ability" || hit.kind === "dot";

/** The next attack after an ability hits harder, every 1.5 seconds. */
const spellblade = (type, more = {}) => ({
  onCast(sim) { sim.state.spellblade = true; },
  onHit(sim, f, share) {
    if (!sim.state.spellblade || !sim.ready("spellblade", f.vals.SpellbladeCooldown ?? 1.5)) return;
    sim.state.spellblade = false;
    sim.deal(type, f.n("SpellbladeDamage", sim) * share, f.name, "onhit");
    more.then?.(sim, f);
  },
  ...more.rule,
});
/** Extra damage on every attack. */
const onHit = (type, amount) => ({ onHit(sim, f, share) { sim.deal(type, amount(sim, f) * share, f.name, "onhit"); } });
/** The first attack, when fully charged by moving and attacking. */
const energized = (type, amount) => ({
  controls: [yes("ready", "Energized at the start")],
  onHit(sim, f, share) { if (on(sim, f, "ready") && sim.ready(`${f.id}`)) sim.deal(type, amount(sim, f) * share, f.name, "onhit"); },
});
/** A burn refreshed by abilities; ticks for its whole duration once the combo is over. */
const burn = (perSecond, seconds) => {
  /** Deal what has burned since last time, up to a moment. */
  const settle = (sim, f, to) => {
    const from = sim.state[`burn${f.id}`];
    if (from === undefined || to <= from) return;
    sim.state[`burn${f.id}`] = to;
    sim.deal("magic", perSecond(sim, f) * (to - from), f.name, "dot", { burn: 1 });
  };
  return {
  abilityHit(sim, f) {
    // One that has run out is added up before the next one starts.
    if (sim.state[`burnEnd${f.id}`] < sim.t) { settle(sim, f, sim.state[`burnEnd${f.id}`]); delete sim.state[`burn${f.id}`]; }
    sim.state[`burn${f.id}`] ??= sim.t;
    sim.state[`burnEnd${f.id}`] = sim.t + seconds(f);
  },
  tick(sim, f) { settle(sim, f, Math.min(sim.t, sim.state[`burnEnd${f.id}`] ?? 0)); },
  end(sim, f) { settle(sim, f, sim.state[`burnEnd${f.id}`]); },
  };
};
/** Damage around the champion: for the seconds set in a combo, all the time in a fight. */
const aura = {
  controls: [stacks("sec", "Seconds of Immolate", 10, { default: 3 })],
  end(sim, f) { sim.deal("magic", f.n("DPS", sim) * (sim.opt[`${f.id}.sec`] ?? 3), f.name, "dot", { burn: 1 }); },
  tick(sim, f) {
    const key = `aura${f.id}`, from = sim.state[key] ?? 0;
    sim.state[key] = sim.t;
    sim.deal("magic", f.n("DPS", sim) * (sim.t - from), f.name, "dot", { burn: 1 });
  },
};
/** Zeke's storm after the ultimate. In a combo, for the seconds set; in a fight, for as long as it lasts. */
const storm = {
  controls: [stacks("sec", "Seconds near the enemy after the ultimate", 5, { default: 5 })],
  onCast(sim, f, slot) { if (slot[0] === "R" && champOnly(sim) && sim.ready(f.id, f.vals.Cooldown)) sim.state[f.id] = { from: sim.t, to: sim.t + Math.min(f.vals.Duration, sim.opt[`${f.id}.sec`] ?? 5) }; },
  tick(sim, f, to = sim.t) {
    const s = sim.state[f.id], until = Math.min(to, s?.to ?? 0);
    if (!s || until <= s.from) return;
    const seconds = until - s.from;
    s.from = until;
    sim.deal("magic", f.vals.DamagePerSecond * seconds, f.name, "dot", { burn: 1 });
  },
  end(sim, f) { storm.tick(sim, f, Infinity); },
};
/** The same at the end of a combo as during a fight, once it's due. */
const due = (key, run) => ({ end: run, tick(sim, f) { if (sim.state[key]) { run(sim, f); sim.state[key] = 0; } } });
const lifeline = (key) => ({ controls: [yes("low", "Lifeline shield triggers", false)], end(sim, f) { if (on(sim, f, "low", 0)) sim.shield(f.n(key, sim), f.name); } });
const combatAmp = (perSecond, max, label) => ({
  controls: [{ ...stacks("sec", label, 4, { auto: true }) }],
  amp(sim, hit, f) { return champOnly(sim) ? 1 + Math.min(f.vals[max], f.vals[perSecond] * Math.max(sim.opt[`${f.id}.sec`] ?? 0, Math.floor(sim.t))) : 1; },
});
const merge = (...rules) => {
  const out = {};
  for (const r of rules) for (const [k, v] of Object.entries(r)) {
    const old = out[k];
    out[k] = !old ? v : k === "controls" ? [...old, ...v] : k === "amp" ? (...a) => (old(...a) ?? 1) * (v(...a) ?? 1) : (...a) => { old(...a); v(...a); };
  }
  return out;
};

export const ITEM_RULES = {
  // ---- stats from other stats ----
  2501: { convert(b, f) { b.add("ad", b.bonus("hp") * f.vals.HPToADPercentage); b.mult("ad", 1 + f.vals.MissingHealthAD * Math.min(1, (1 - b.hpPct / 100) / f.vals.MissingHealthThreshold)); } },
  2517: { unmodeled: "the ability haste from AD isn't included, as its size can't be read from the game files", controls: [yes("feast", "Omnivamp after a takedown", false)], stats(b, f) { if (b.opt(`${f.id}.feast`, 0)) b.add("omnivamp", f.vals.OmnivampOnTakedown); } },
  2526: { convert(b, f) { b.add("healPower", f.b("BonusHSPCalc", b) / 100); } },
  3003: { convert(b, f) { b.add("ap", b.bonus("mana") * f.vals.APFromMana); } },
  3040: { convert(b, f) { b.add("ap", b.bonus("mana") * (f.vals.APFromMana ?? 0.02)); }, controls: [yes("low", "Lifeline shield triggers", false)], end(sim, f) { if (on(sim, f, "low", 0)) sim.shield(f.n("ShieldValue", sim), f.name); } },
  3004: { convert(b, f) { b.add("ad", f.b("BonusADFromMana", b)); } },
  3042: { convert(b, f) { b.add("ad", f.b("BonusADFromMana", b)); }, onHit(sim, f, share) { if (champOnly(sim)) sim.deal("physical", f.n("OnHitDamage", sim) * share, f.name, "onhit"); }, abilityHit(sim, f) { if (champOnly(sim)) sim.deal("physical", f.n(sim.me.melee ? "MeleeItemCalcValue" : "RangedItemCalcValue", sim), f.name, "proc"); } },
  3119: { convert(b, f) { b.add("hp", f.b("BonusHPFromMana", b)); } },
  3121: { convert(b, f) { b.add("hp", f.b("BonusHPFromMana", b)); } },
  3041: { controls: [stacks("glory", "Glory", 25)], stats(b, f) { const n = b.opt(`${f.id}.glory`, 0); b.add("ap", n * f.vals.APPerGlory); if (n >= f.vals.GloryThreshold) b.add("msPct", f.vals.MoveSpeedMod); } },
  3053: merge({ convert(b, f) { b.add("ad", f.b("BonusAD", b)); } }, lifeline("ShieldSize")),
  3083: { convert(b, f) { b.add("hp", b.items.reduce((n, id) => n + (b.data.items[id].stats.hp ?? 0), 0) * f.vals.HPAmp); } },
  3089: { convert(b, f) { b.mult("ap", 1 + f.vals.APAmp); } },
  3170: { convert(b, f) { b.adaptive((b.get("ms") * (1 + b.bonus("msPct"))) * f.vals.MSAdaptiveRatio); } },
  4633: merge(combatAmp("EternityDamageIncreasePerSecond", "EternityDamageIncreaseMax", "Seconds in combat"), {
    convert(b, f) { b.add("ap", b.bonus("hp") * f.vals.HealthToAPConversionPercent); if (b.opt(`${f.id}.sec`, 0) >= 4) b.add("omnivamp", f.b("MeleeItemCalcValue", b, "RangedItemCalcValue")); } }),
  6621: { convert(b, f) { b.add("ap", b.bonus("manaRegenPct") * f.vals.APPerManaRegen); b.add("healPower", b.bonus("manaRegenPct") * f.vals.HSPowerPerManaRegen); } },
  6657: { controls: [stacks("n", "Minutes charged", 10, { default: 10 })], stats(b, f) { const n = b.opt(`${f.id}.n`, 10); b.add("hp", n * f.vals.HealthPerStack); b.add("mana", n * f.vals.ManaPerStack); b.add("ap", n * f.vals.APPerStack); } },
  6665: { controls: [yes("on", "5 seconds in combat", false)], convert(b, f) { if (b.opt(`${f.id}.on`, 0)) { b.mult("armorBonus", 1 + f.vals.BonusResistPercentage); b.mult("mrBonus", 1 + f.vals.BonusResistPercentage); } } },
  4401: { controls: [yes("on", "Fully stacked", false)], stats(b, f) { if (b.opt(`${f.id}.on`, 0)) { b.add("mr", f.vals.BonusMagicResist); b.add("msPct", f.vals.MoveSpeed); } } },
  3032: { controls: [stacks("crit", "Crit chance built up (%)", 25, { default: 25 }), yes("flurry", "Flurry attack speed")], stats(b, f) { b.add("crit", b.opt(`${f.id}.crit`, 25) / 100); if (b.opt(`${f.id}.flurry`, 1)) b.add("as", f.vals.ASMod); },
    tick: (sim, f) => { flurry(sim, f); }, beforeAttack(sim, f) { flurry(sim, f, true); } },
  3073: { controls: [yes("on", "After casting the ultimate", false)], stats(b, f) { b.add("ultHaste", f.vals.UltimateHaste); if (b.opt(`${f.id}.on`, 0)) { b.add("as", (b.melee ? f.vals.BonusASMelee : f.vals.BonusASRanged) / 100); b.add("msPct", (b.melee ? f.vals.BonusMSMelee : f.vals.BonusMSRanged) / 100); } } },
  6697: { controls: [yes("on", "After a takedown", false), stacks("kills", "Champions killed", 30)], stats(b, f) { if (b.opt(`${f.id}.on`, 0)) b.add("ad", (f.vals.BaseADBonusMelee + f.vals.ADPerStatueMelee * b.opt(`${f.id}.kills`, 0)) * (b.melee ? 1 : f.vals.BaseADRangedMult)); } },
  3504: { controls: [yes("on", "Just healed or shielded an ally", false)], stats(b, f) { if (b.opt(`${f.id}.on`, 0)) b.add("as", f.vals.AttackSpeedMin); }, onHit(sim, f, share) { if (on(sim, f, "on", 0)) sim.deal("magic", f.vals.OnHitMin * share, f.name, "onhit"); } },
  6616: { controls: [yes("on", "Just healed or shielded an ally", false)], stats(b, f) { if (b.opt(`${f.id}.on`, 0)) { b.add("ap", f.vals.APMod); b.add("haste", f.vals.AHMod); } } },
  2524: { controls: [yes("on", "Fanfare", false)], stats(b, f) { if (b.opt(`${f.id}.on`, 0)) b.add("as", f.vals.MeleeAuraAttackSpeed * (b.melee ? 1 : f.vals.RangedAttackSpeedMultiplier)); } },
  3050: merge({ stats(b, f) { b.add("ultHaste", f.vals.UltimateHaste); } }, storm),
  3168: { controls: [stacks("n", "Takedowns", 10)], stats(b, f) { b.add("omnivamp", f.vals.OmnivampOnTakedown * b.opt(`${f.id}.n`, 0)); }, amp(sim, hit, f) { return sim.me.currentHp >= sim.me.hp.total / 2 ? 1 + f.vals.DamageMod : 1; } },
  2422: { stats() {} },
  8010: { controls: [stacks("n", "Vile Decay", 4, { auto: true })], damaged(sim, hit, f) { if (hit.type === "magic" && isAbility(hit) && champOnly(sim)) { sim.stack(`${f.id}.n`, f.vals.MaxStacks); sim.cut.mr[f.id] = sim.opt[`${f.id}.n`] * f.vals.ShredPerStack; } } },

  // ---- damage on attacks ----
  2508: burn((sim, f) => f.vals.BurnFlatDamagePerSecond + (monster(sim) ? f.vals.MonsterDamageBonus : 0), (f) => f.vals.BurnDuration),
  3155: { controls: [yes("low", "Lifeline shield triggers", false)], end(sim, f) { if (on(sim, f, "low", 0)) sim.shield(f.n(sim.me.melee ? "MeleeItemCalcValue" : "RangedItemCalcValue", sim), f.name); } },
  3144: { damaged(sim, hit, f) { if (champOnly(sim) && hit.kind !== "proc" && sim.ready(f.id, f.vals.Cooldown)) sim.deal("magic", f.n("DamageAmount", sim), f.name, "proc"); } },
  3145: { damaged(sim, hit, f) { if (champOnly(sim) && hit.kind !== "proc" && sim.ready(f.id, f.vals.Cooldown)) sim.deal("magic", f.n("DamageAmount", sim), f.name, "proc"); } },
  3147: combatAmp("DamageIncreasePerSecond", "DamageIncreaseMax", "Seconds in combat"),
  6660: aura,
  1043: onHit("physical", (sim, f) => f.n("OnHitDamage", sim)),
  3091: onHit("magic", (sim, f) => f.n("OnHitDamage", sim)),
  3115: onHit("magic", (sim, f) => f.n("TotalOnHitDamage", sim)),
  3124: { controls: [stacks("n", "Seething Strike", 4, { auto: true })], stats(b, f) { b.add("as", b.opt(`${f.id}.n`, 0) * f.vals.AttackSpeedPerStack); }, onHit(sim, f, share) { sim.deal("magic", f.vals.OnHitDamage * share, f.name, "onhit"); }, again(sim, f) { return (sim.opt[`${f.id}.n`] ?? 0) >= f.vals.MaxStacks && sim.count(`${f.id}.full`) % 3 === 0; }, afterAttack(sim, f) { sim.stack(`${f.id}.n`, f.vals.MaxStacks); } },
  3153: onHit("physical", (sim, f) => { const v = sim.target.currentHp * (sim.me.melee ? f.vals.MeleeValue : f.vals.RangedValue); return monster(sim) ? Math.min(f.vals.MonsterDamageCap, v) : v; }),
  3302: { controls: [stacks("dark", "Dark stacks", 3, { auto: true }), stacks("light", "Light stacks", 3, { auto: true })],
    stats(b, f) { const n = b.opt(`${f.id}.dark`, 0); b.add("armorPen", n * f.vals.PenPerHit); b.add("magicPenPct", n * f.vals.PenPerHit); const l = b.opt(`${f.id}.light`, 0); const r = f.b("ARMRPerHitScaling", b); b.add("armor", l * r); b.add("mr", l * r); },
    onHit(sim, f, share) { sim.deal("magic", f.n("OnHitDamage", sim) * share, f.name, "onhit"); },
    afterAttack(sim, f) { if (champOnly(sim)) sim.stack(`${f.id}.${sim.count(`${f.id}side`) % 2 ? "light" : "dark"}`, 3); } },
  3748: onHit("physical", (sim, f) => f.n("OnHitDamageCalc", sim)),
  6672: { onHit(sim, f, share) { if (sim.count(`${f.id}`) % f.vals.AttackCount === 0) { const low = f.n("DamageAmount", sim), max = f.n("MaximumDamage", sim) || low * f.vals.MaxAmpNumber; sim.deal("physical", (low + (max - low) * Math.min(1, sim.target.missingHp / sim.target.hp.total)) * share, f.name, "onhit"); } } },
  3181: { onHit(sim, f, share) { if (sim.count(`${f.id}`) % 5 === 0 && (champOnly(sim) || monster(sim))) sim.deal("physical", f.n("MaxStackDamage", sim) * share, f.name, "onhit"); } },
  3742: { controls: [yes("full", "Full momentum")], onHit(sim, f, share) { if (on(sim, f, "full") && sim.ready(f.id)) sim.deal("physical", f.n("MaxDamageCalc", sim) * share, f.name, "onhit"); } },
  3179: { controls: [yes("on", "Attacking unseen", false)], onHit(sim, f, share) { if (on(sim, f, "on", 0) && champOnly(sim) && sim.ready(f.id)) sim.deal("true", f.n("ProcDamage", sim) * share, f.name, "onhit"); } },
  3084: { controls: [{ key: "hp", label: "Health gained", type: "number", max: 3000, default: 0 }, yes("ready", "Consumption ready")], stats(b, f) { b.add("hp", b.opt(`${f.id}.hp`, 0)); }, onHit(sim, f, share) { if (on(sim, f, "ready") && champOnly(sim) && sim.ready(f.id, f.vals.PerTargetCooldown)) sim.deal("physical", (f.vals.BaseDamage + (f.vals.MaxHPRatio ?? f.vals.HPRatio) * sim.me.hp.total) * share, f.name, "onhit"); } },
  3087: energized("magic", (sim, f) => (champOnly(sim) ? f.vals.ChainDamage : f.vals.NonChampChainDamage)),
  3094: energized("magic", (sim, f) => f.vals.BonusDamage),
  3095: energized("magic", (sim, f) => f.n("TotalProcDamage", sim)),
  6699: merge(energized("physical", (sim, f) => { const v = (sim.target.currentHp * (sim.me.melee ? f.vals.PercentCurrentHPMelee : f.vals.PercentCurrentHPRanged)) / 100; return sim.champion ? v : Math.min(v, f.vals.NonChampCap); }), { afterAttack(sim, f) { if (on(sim, f, "ready")) sim.flatCut.armor[f.id] = sim.me.melee ? f.vals.LethalityBonusModMelee : f.vals.LethalityBonusModRanged; } }),
  6610: { beforeAttack(sim, f) { if (champOnly(sim) && sim.ready(f.id, f.vals.Cooldown)) { sim.state.critNext = f.vals.CritModifier; sim.heal(f.n("HealADSplit", sim) + sim.me.missingHp * f.vals.MissingHealthHeal, f.name); } } },
  2512: { controls: [yes("on", "After casting the ultimate", false)], stats(b, f) { b.add("ultHaste", f.vals.UltimateHaste); if (b.opt(`${f.id}.on`, 0)) b.add("as", f.vals.BonusAS); }, beforeAttack(sim, f) { if ((on(sim, f, "on", 0) || sim.state.ultCast) && sim.count(f.id) <= f.vals.NumberOfAttacks) sim.state.critNext = f.vals.CritModifier; }, onCast(sim, f, slot) { if (slot[0] === "R") sim.state.ultCast = 1; }, unmodeled: "the extra true damage on attacks that would already crit isn't included" },

  // ---- spellblade ----
  3057: spellblade("physical"), 3078: spellblade("physical"), 3508: spellblade("physical"), 6662: spellblade("physical"), 3100: spellblade("magic"),
  2510: spellblade("magic", { then(sim, f) { sim.heal(f.n("SpellbladeHealing", sim), f.name); sim.state[`${f.id}.twice`] = true; }, rule: { again(sim, f) { const yes = !!sim.state[`${f.id}.twice`]; sim.state[`${f.id}.twice`] = false; return yes; } } }),
  3877: spellblade("physical", { then(sim) { if (champOnly(sim)) sim.state.bloodsong = 1; }, rule: { amp(sim, hit, f) { return sim.state.bloodsong ? 1 + (sim.me.melee ? f.vals.MeleeDamageAmp : f.vals.RangedDamageAmp) : 1; } } }),

  // ---- abilities ----
  3161: { controls: [stacks("n", "Focused Will", 4, { auto: true })], stats(b, f) { b.add("basicHaste", f.vals.AHBase); }, amp(sim, hit, f) { return isAbility(hit) ? 1 + (sim.opt[`${f.id}.n`] ?? 0) * f.vals.SpellDamageIncrease * (sim.me.melee ? 1 : f.vals.RangedMod) : 1; }, abilityHit(sim, f) { sim.stack(`${f.id}.n`, f.vals.StackCount); } },
  6653: merge(combatAmp("DamageIncreasePerSecond", "DamageIncreaseMax", "Seconds in combat"), burn((sim, f) => { const v = f.vals.BurnPercentHealthDamage * sim.target.hp.total; return monster(sim) ? Math.min(v, f.vals.MonsterDamageCap) : v; }, (f) => f.vals.BurnDuration)),
  2503: merge({ controls: [stacks("n", "Enemies burning", 5)], convert(b, f) { b.mult("ap", 1 + f.vals.APPerStack * b.opt(`${f.id}.n`, 0)); } }, burn((sim, f) => f.n("BurnDamagePerSecondCalc", sim) + (monster(sim) ? f.vals.MonsterDamageBonus : 0), (f) => f.vals.BurnDuration)),
  3118: { stats(b, f) { b.add("ultHaste", f.vals.UltimateHaste); }, abilityHit(sim, f, slot) { if (slot[0] === "R" && champOnly(sim) && sim.ready(f.id)) { sim.flatCut.mr[f.id] = f.n("MagicResistanceShred", sim); sim.state.hatefog = 1; } }, ...due("hatefog", (sim, f) => { if (sim.state.hatefog) sim.deal("magic", f.n("GroundBurnDamagePerTickTooltipOnly", sim) * f.vals.GroundDuration, f.name, "dot", { burn: 1 }); }) },
  6655: { abilityHit(sim, f) { if (sim.ready(f.id, f.vals.Cooldown)) sim.deal("magic", f.n("SingleTargetMax", sim), f.name, "proc"); } },
  4646: { damaged(sim, hit, f) { sim.state.squall ??= 0; sim.state.squall += hit.dealt; if (champOnly(sim) && sim.state.squall >= sim.target.hp.total * f.vals.DamageThreshold && sim.ready(f.id, f.vals.Cooldown)) sim.state.squallOn = 1; }, ...due("squallOn", (sim, f) => { if (sim.state.squallOn) sim.deal("magic", f.n("SquallDamage", sim), f.name, "proc"); }) },
  2520: { abilityHit(sim, f) { if ((champOnly(sim) || sim.target.kind === "epic" || sim.target.kind === "dragon") && sim.ready(f.id, f.vals.Cooldown)) sim.deal("true", f.n("AbilityDamageCalc", sim), f.name, "proc"); } },
  3871: { abilityHit(sim, f) { if (champOnly(sim) && sim.ready(f.id, 9)) sim.deal("magic", f.n("TooltipDamage", sim) + f.vals.PercentHPDamage * sim.target.hp.total, f.name, "proc"); } },
  4628: { controls: [yes("on", "Hit from 600 range or more", false)], amp(sim, hit, f) { return on(sim, f, "on", 0) && champOnly(sim) ? 1 + f.vals.DamageAmp : 1; } },
  4005: { controls: [yes("on", "Target was immobilized", false)], amp(sim, hit, f) { return on(sim, f, "on", 0) && champOnly(sim) ? 1 + f.vals.DamageAmp : 1; } },
  2522: { amp(sim, hit, f) { return isAbility(hit) ? 1 + share(f.n("ManaCalc", sim)) : 1; } },

  // ---- more damage, less resistance ----
  3036: { amp(sim, hit, f) { return champOnly(sim) ? 1 + f.vals.MaxBonusDamagePercent * Math.min(1, Math.max(0, sim.target.hp.bonus) / f.vals.MaxBonusHealth) : 1; } },
  4645: { amp(sim, hit, f) { return hit.type !== "physical" && sim.target.currentHp < sim.target.hp.total * f.vals.HealthThreshold ? 1 + f.vals.SpellItemDamageAmp : 1; } },
  8020: { controls: [yes("on", "Target nearby")], amp(sim, hit, f) { return hit.type === "magic" && champOnly(sim) && on(sim, f, "on") ? 1 + f.vals.DamageAmp : 1; } },
  2523: { controls: [{ key: "range", label: "Distance", type: "number", max: 1000, default: 500 }], amp(sim, hit, f) { return hit.kind === "attack" ? 1 + f.vals.MaxDamageAmp * Math.min(1, (sim.opt[`${f.id}.range`] ?? 500) / f.vals.MaxRange) : 1; } },
  3071: { controls: [stacks("n", "Carve", 5, { auto: true })], damaged(sim, hit, f) { if (hit.type === "physical" && champOnly(sim)) { sim.stack(`${f.id}.n`, f.vals.MaxStacks); sim.cut.armor[f.id] = sim.opt[`${f.id}.n`] * f.vals.ShredPerStack; } } },
  6692: { damaged(sim, hit, f) { if (!champOnly(sim) || hit.kind === "proc" || hit.kind === "onhit" || hit.burn) return; if (hit.kind === "ability" && !hit.first) return; if (sim.count(f.id) % 2 === 0 && sim.ready(`${f.id}p`, f.vals.Cooldown)) { sim.deal("physical", share(f.n("MaxHealthDamageCalc", sim)) * sim.target.hp.total, f.name, "proc"); sim.shield(f.n("ShieldSplit", sim), f.name); } } },
  6676: { end(sim, f) { if (champOnly(sim) && sim.target.currentHp > 0 && sim.target.currentHp < sim.target.hp.total * f.vals.ExecuteThreshold) sim.deal("true", sim.target.currentHp, `${f.name} (execute)`, "pure"); }, tick(sim, f) { this.end(sim, f); } },
  3068: aura,
  6664: aura,
  2502: { controls: [stacks("n", "Drains", 5, { default: 0 })], end(sim, f) { const n = sim.opt[`${f.id}.n`] ?? 0; if (n && champOnly(sim)) sim.heal(sim.deal("magic", f.n("DrainCalc", sim) * n, f.name, "proc") * f.vals.HealMultiplier, f.name); } },

  // ---- shields and heals ----
  3156: { controls: [yes("low", "Lifeline shield triggers", false)], end(sim, f) { if (on(sim, f, "low", 0)) sim.shield(f.n(sim.me.melee ? "MeleeItemCalcValue" : "RangedItemCalcValue", sim), f.name); } },
  6673: lifeline("ShieldAmount"),
  2504: { controls: [yes("up", "Magic shield is up", false)], end(sim, f) { if (on(sim, f, "up", 0)) sim.shield(f.n("ShieldCalc", sim), f.name); } },
  3190: { controls: [yes("use", "Used", false)], end(sim, f) { if (on(sim, f, "use", 0)) sim.shield(lerp(f.vals.ShieldMinTOOLTIP, f.vals.ShieldMaxTOOLTIP, sim.me.level), f.name); } },
  3065: { controls: [yes("self", "Heals and shields are on you")], stats(b, f) { if (b.opt(`${f.id}.self`, 1)) { b.add("healsReceived", f.vals.HealingIncrease); b.add("shieldsReceived", f.vals.ShieldIncrease); } } },
};
const share = (v) => (v > 1 ? v / 100 : v);

/** Effects that don't change damage, healing or stats of a fight: slows, vision, gold, spell shields, revives, cleaving others. */
export const NO_EFFECT_ITEMS = new Set([
  1054, 1055, 1056, 1082, 1083, 1101, 1102, 1103, 2003, 2031, 2055, 2065, 2138, 2139, 2140, 3005, 3009, 3013, 3026, 3033, 3046, 3072, 3074, 3075, 3085, 3102, 3107, 3109, 3110, 3111, 3116, 3137, 3139, 3142, 3143, 3146, 3152,
  2530, 3176, 1086, 1105, 1106, 1107, 1120, 2051, 2421, 3008, 3044, 3066, 3070, 3076, 3077, 3082, 3086, 3112, 3113, 3114, 3123, 3134, 3135, 3211, 3802, 3803, 3916, 4632, 6670,
  3157, 3158, 3165, 3171, 3172, 3173, 3174, 3222, 3814, 3865, 3866, 3867, 3869, 3870, 3876, 4629, 6333, 6609, 6617, 6620, 6631, 6675, 6694, 6695, 6696, 6698, 2525, 3047, 1035, 1040,
]);

const legend = (max, add) => ({ controls: [stacks("n", "Legend stacks", max, { default: max })], stats(b, f) { add(b, f, b.opt(`${f.id}.n`, max)); } });

export const RUNE_RULES = {
  // Precision
  8005: { afterAttack(sim, f) { if (champOnly(sim) && sim.count(f.id) === f.vals.HitsRequired) { sim.deal("adaptive", lerp(f.vals.MinDamage, f.vals.MaxDamage, sim.me.level), f.name, "proc"); sim.state.pta = 1; } }, amp(sim, hit, f) { return sim.state.pta ? 1 + f.vals.AmpPotencyMaxSelf : 1; } },
  8008: { controls: [stacks("n", "Lethal Tempo", 6, { auto: true })], stats(b, f) { b.add("as", b.opt(`${f.id}.n`, 0) * (b.melee ? f.vals.TTASPerStackMelee : f.vals.TTASPerStackRanged)); },
    onHit(sim, f, share) { if ((sim.opt[`${f.id}.n`] ?? 0) >= f.vals.MaxStacks && champOnly(sim)) { const [a, b] = sim.me.melee ? [f.vals.TTMinNoteDamageMelee, f.vals.TTMaxNoteDamageMelee] : [f.vals.TTMinNoteDamageRanged, f.vals.TTMaxNoteDamageRanged]; sim.deal("adaptive", lerp(a, b, sim.me.level) * (1 + sim.me.as.bonus) * share, f.name, "onhit"); } },
    afterAttack(sim, f) { if (champOnly(sim)) sim.stack(`${f.id}.n`, f.vals.MaxStacks); } },
  8010: { controls: [stacks("n", "Conqueror", 12, { auto: true })], convert(b, f) { b.adaptive(b.opt(`${f.id}.n`, 0) * lerp(f.vals.MinAdaptivePerStack, f.vals.MaxAdaptivePerStack, b.level)); },
    damaged(sim, hit, f) { if (!champOnly(sim)) return; if (hit.kind === "attack") sim.stack(`${f.id}.n`, 12, sim.me.melee ? 2 : 1); else if (hit.kind === "ability" && hit.first) sim.stack(`${f.id}.n`, 12, 2); if ((sim.opt[`${f.id}.n`] ?? 0) >= 12) sim.heal(hit.dealt * (sim.me.melee ? f.vals.HealingPercent : f.vals.RangedHealingPercent), f.name); } },
  8021: { controls: [yes("ready", "Energized at the start")], afterAttack(sim, f) { if (on(sim, f, "ready") && sim.ready(f.id)) sim.heal((lerp(f.vals.HealBase, f.vals.HealMax, sim.me.level) + f.vals.HealBonusADRatio * sim.me.ad.bonus + f.vals.HealAPRatio * sim.me.ap.total) * (sim.me.melee ? 1 : f.vals.RangedHealMod), f.name); } },
  9104: legend(10, (b, f, n) => b.add("as", f.vals.AttackSpeedBase + n * f.vals.AttackSpeedPerStack)),
  9105: legend(10, (b, f, n) => b.add("basicHaste", f.vals.HasteBase + n * f.vals.HastePerStack)),
  9103: legend(15, (b, f, n) => { b.add("lifesteal", (n * f.vals.LifeStealPerStack) / 100); if (n >= 15) b.add("hp", f.vals.BonusHealth); }),
  8014: { amp(sim, hit, f) { return champOnly(sim) && sim.target.currentHp < sim.target.hp.total * f.vals.EnemyHealthPercentageThreshold ? 1 + f.vals.BonusPercentDamage : 1; } },
  8017: { amp(sim, hit, f) { return champOnly(sim) && sim.target.currentHp > sim.target.hp.total * f.vals.EnemyHealthPercentageThreshold ? 1 + f.vals.BonusPercentDamage : 1; } },
  8299: { amp(sim, hit, f) { const v = f.vals, hp = sim.me.currentHp / sim.me.hp.total; return champOnly(sim) && hp < v.HealthThresholdStart ? 1 + v.MinBonusDamagePercent + (v.MaxBonusDamagePercent - v.MinBonusDamagePercent) * Math.min(1, (v.HealthThresholdStart - hp) / (v.HealthThresholdStart - v.HealthThresholdEnd)) : 1; } },
  // Domination
  8112: { damaged(sim, hit, f) { if (!champOnly(sim) || hit.kind === "proc" || hit.kind === "onhit" || hit.burn || (hit.kind !== "attack" && !hit.first)) return; if (sim.count(f.id) === 3 && sim.ready(`${f.id}p`, f.vals.Cooldown)) sim.deal("adaptive", f.n("TotalDamage", sim), f.name, "proc"); } },
  8128: { controls: [stacks("souls", "Souls", 100)], damaged(sim, hit, f) { if (champOnly(sim) && hit.label !== f.name && sim.target.currentHp < sim.target.hp.total * f.vals.HarvestThreshold && sim.target.currentHp > 0 && sim.ready(f.id, f.vals.Cooldown)) sim.deal("adaptive", f.n("TotalDamage", sim) + (sim.opt[`${f.id}.souls`] ?? 0) * f.vals.DamagePerSoulEssence, f.name, "proc"); } },
  9923: {
    controls: [yes("as", "Attack speed")], stats(b, f) { if (b.opt(`${f.id}.as`, 1)) b.add("as", b.melee ? f.vals.ASBoost : f.vals.ASBoostRanged); },
    tick: (sim, f) => { hail(sim, f); },
    beforeAttack(sim, f) { const h = hail(sim, f); if (!champOnly(sim)) h.left = 0; else if (h.left > 0) { h.from ??= sim.t; h.now = true; } },
    onHit(sim, f, share) { if (sim.state[f.id]?.now) sim.deal("true", f.n("BonusDamage", sim) * share, f.name, "onhit"); },
    afterAttack(sim, f) { const h = hail(sim, f); if (h.now) { h.left--; h.last = sim.t; h.now = false; } hail(sim, f); },
    onCast(sim, f, slot) { const h = hail(sim, f); if (h.from !== undefined && h.left > 0 && h.more < f.vals.MaxBonusHits && sim.swings?.includes(slot)) { h.left++; h.more++; } },
  },
  8126: { controls: [yes("on", "Target is slowed or immobilized", false)], damaged(sim, hit, f) { if (on(sim, f, "on", 0) && champOnly(sim) && hit.label !== f.name && sim.ready(f.id, f.vals.Cooldown)) sim.deal("true", lerp(f.vals.DamageIncMin, f.vals.DamageIncMax, sim.me.level), f.name, "proc"); } },
  // Sudden Impact: armed for its 4 s from the start (a dash or stealth just before) or from a dash cast (sim.state.dashed).
  8143: { controls: [yes("on", "Just dashed or left stealth", false)], damaged(sim, hit, f) { const armed = (from) => from !== undefined && sim.t - from < f.vals.ArmedDuration - 1e-9;
    if ((armed(on(sim, f, "on", 0) ? 0 : undefined) || armed(sim.state.dashed)) && champOnly(sim) && hit.label !== f.name && sim.ready(f.id, f.vals.Cooldown)) sim.deal("true", lerp(f.vals.MinDamageTooltip, f.vals.MaxDamageTooltip, sim.me.level), f.name, "proc"); } },
  8139: { damaged(sim, hit, f) { if (champOnly(sim) && sim.ready(f.id, f.vals.Cooldown)) sim.heal(lerp(f.vals.HealAmount, f.vals.HealAmountMax, sim.me.level) + f.vals.ADRatio * sim.me.ad.bonus + f.vals.APRatio * sim.me.ap.total, f.name); } },
  8106: { controls: [stacks("n", "Bounty Hunter stacks", 5, { default: 5 })], stats(b, f) { b.add("ultHaste", f.vals.StartingUltAH + f.vals.AdditionalUltAH * b.opt(`${f.id}.n`, 5)); } },
  // Sorcery
  8214: { damaged(sim, hit, f) { if (champOnly(sim) && hit.label !== f.name && ["attack", "ability", "dot"].includes(hit.kind) && sim.ready(f.id, 4)) sim.deal("adaptive", lerp(f.vals.DamageBase, f.vals.DamageMax, sim.me.level) + f.vals.DamageAPRatio * sim.me.ap.total + f.vals.DamageADRatio * sim.me.ad.bonus, f.name, "proc"); } },
  8229: { controls: [{ key: "range", label: "Distance", type: "number", max: 750, default: 0 }], abilityHit(sim, f) { if (champOnly(sim) && sim.ready(f.id, lerp(f.vals.RechargeTime, f.vals.RechargeTimeMin, sim.me.level))) sim.deal("adaptive", (lerp(f.vals.DamageBase, f.vals.DamageMax, sim.me.level) + f.vals.APRatio * sim.me.ap.total + f.vals.ADRatio * sim.me.ad.bonus) * (1 + f.vals.MaxDamageAmp * Math.min(1, (sim.opt[`${f.id}.range`] ?? 0) / f.vals.MaxRange)), f.name, "proc"); } },
  8992: merge(burn((sim, f) => lerp(f.vals.Level1DamageTOOLTIP, 12, sim.me.level) + f.vals.APRatio * sim.me.ap.total + f.vals.ADRatio * sim.me.ad.bonus, (f) => f.vals.Duration), { unmodeled: "the stronger burn after 3 seconds, and the shorter one of area abilities, aren't included" }),
  8237: { abilityHit(sim, f) { if (champOnly(sim) && sim.ready(f.id, 10)) sim.deal("magic", lerp(f.vals.Damage, f.vals.DamageMax, sim.me.level), f.name, "proc"); } },
  8224: { amp(sim, hit, f) { return hit.slot?.[0] === "R" && isAbility(hit) ? 1 + (hit.aoe ? f.vals.AOEAmp : f.vals.DamageAmp) : 1; }, ultHeal(sim, f) { return 1 + f.vals.DamageAmp; } },
  8210: { stats(b) { b.add("haste", (b.level >= 5 ? 5 : 0) + (b.level >= 8 ? 5 : 0)); } },
  8234: { stats(b, f) { b.add("msPct", f.vals.PercentMS); } },
  8233: { convert(b, f) { if (b.hpPct > f.vals.HealthPercent * 100) b.adaptive(lerp(f.vals.MinAdaptive, f.vals.MaxAdaptive, b.level)); } },
  8236: { convert(b, f) { const n = Math.floor(b.minute / f.vals.UpdateAfterMinutes); b.adaptive(f.vals.AdaptiveAP * ((n * (n + 1)) / 2)); } },
  8232: { controls: [yes("on", "In the river", false)], convert(b, f) { if (b.opt(`${f.id}.on`, 0)) { b.add("ms", f.vals.MovementSpeed); b.adaptive(lerp(f.vals.MinAdaptive, f.vals.MaxAdaptive, b.level)); } } },
  8226: { controls: [yes("full", "Fully stacked")], stats(b, f) { if (b.opt(`${f.id}.full`, 1) && b.base.mana) b.add("mana", f.vals.MaxManaIncrease); } },
  // Resolve
  8437: { controls: [{ key: "hp", label: "Health gained", type: "number", max: 1000, default: 0 }, yes("ready", "Ready")], stats(b, f) { b.add("hp", b.opt(`${f.id}.hp`, 0)); }, afterAttack(sim, f) { if (on(sim, f, "ready") && champOnly(sim) && sim.ready(f.id, 4)) { const m = sim.me.melee ? 1 : f.vals.RangedPenaltyMod; sim.deal("magic", f.vals.PercentHealthDamage * sim.me.hp.total * m, f.name, "proc"); sim.heal(f.vals.PercentHealthHeal * sim.me.hp.total * m, f.name); } } },
  8439: { controls: [yes("on", "Immobilized a champion", false)], convert(b, f) { if (b.opt(`${f.id}.on`, 0)) for (const k of ["armor", "mr"]) b.add(k, f.vals.FlatResists + f.vals.PercentBonusResist * b.bonus(k)); }, end(sim, f) { if (on(sim, f, "on", 0) && champOnly(sim)) sim.deal("magic", lerp(f.vals.StartingBaseDamage, f.vals.MaxBaseDamage, sim.me.level) + f.vals.HealthRatio * sim.me.hp.bonus, f.name, "proc"); } },
  8465: { controls: [yes("on", "Guardian triggers", false)], end(sim, f) { if (on(sim, f, "on", 0)) sim.shield(lerp(f.vals.ShieldBase, f.vals.ShieldMax, sim.me.level) + f.vals.APRatio * sim.me.ap.total + f.vals.HPRatio * sim.me.hp.bonus, f.name); } },
  8401: { controls: [yes("on", "Just gained a shield", false)], afterAttack(sim, f) { if (on(sim, f, "on", 0) && champOnly(sim) && sim.ready(f.id)) sim.deal("adaptive", lerp(f.vals.ProcBaseMin, f.vals.ProcBaseMax, sim.me.level) + (f.vals.BonusHealthRatio / 100) * sim.me.hp.bonus, f.name, "proc"); }, unmodeled: "the share of the shield isn't included" },
  8429: { controls: [yes("on", "After 12 minutes")], convert(b, f) { if (b.opt(`${f.id}.on`, 1)) { b.add("armor", f.vals.ArmorBase); b.add("mr", f.vals.MRBase); b.mult("armor", 1 + f.vals.ExtraResist); b.mult("mr", 1 + f.vals.ExtraResist); } } },
  8451: { controls: [stacks("n", "Minions and monsters", 240, { default: 120 })], convert(b, f) { const n = b.opt(`${f.id}.n`, 120); b.add("hp", Math.floor(n / f.vals.UnitsPerTier) * f.vals.FlatHealthPerTier); if (n >= f.vals.ThresholdUnits) b.mult("hp", 1 + f.vals.ThresholdMaxHealthRatio); } },
  8453: { stats(b, f) { b.add("healPower", f.vals.HealShieldPower); } },
  8242: { controls: [yes("on", "Crowd controlled", false)], stats(b, f) { if (b.opt(`${f.id}.on`, 0)) { b.add("armor", f.vals.ResistMin); b.add("mr", f.vals.ResistMin); } } },
  // Inspiration
  8369: { damaged(sim, hit, f) { if (champOnly(sim) && hit.kind !== "pure" && sim.t <= f.vals.Duration && on(sim, f, "on")) sim.state.first = (sim.state.first ?? 0) + hit.dealt * f.vals.DamageAmp; }, controls: [yes("on", "Struck first")], ...due("first", (sim, f) => { if (sim.state.first) sim.deal("true", sim.state.first, f.name, "pure"); }) },
  8304: { stats(b, f) { if (b.items.some((id) => b.data.items[id].boots)) b.add("ms", f.vals.AdditionalMovementSpeed); } },
  8316: { stats(b, f) { const kinds = new Set(b.items.flatMap((id) => Object.keys(b.data.items[id].stats).map((k) => k.replace(/Pct$/, "")))); b.add("haste", kinds.size * f.vals.HastePerStack); if (kinds.size >= 5) b.adaptive(8); if (kinds.size >= 10) b.adaptive(12); } },
  8345: { controls: [stacks("n", "Biscuits eaten", 3)], stats(b, f) { b.add("hp", b.opt(`${f.id}.n`, 0) * f.vals.PermanentHP); } },
};
/** Runes that don't change damage, healing or stats of a fight. */
export const NO_EFFECT_RUNES = new Set([8230, 8351, 8360, 8306, 8321, 8313, 8352, 8347, 8410, 9101, 9111, 8009, 8137, 8140, 8141, 8135, 8105, 8275, 8446, 8463, 8444, 8473]);

/** The rules a build has, with their numbers. */
export function effectsOf(build, data) {
  const out = [];
  const make = (id, key, thing, rule) => {
    const x = (me) => ({ rank: 1, level: build.level, me, melee: me.melee ?? true, epics: me.epics, defaultStacks: 0 });
    const calc = (name) => { const c = thing.calc?.[name]; return c === undefined ? undefined : c.e ?? c; };
    const value = (name, me) => { const e = calc(name); return e === undefined ? thing.vals?.[name] ?? 0 : evaluate(e, x(me)); };
    return {
      id: key, name: thing.name, vals: thing.vals ?? {}, rule,
      /** One of its formulas, with the stats of the moment. */
      n: (name, sim) => value(name, sim.me),
      /** The same while the stats are still being added up. */
      b: (name, b, ranged) => value(!b.melee && ranged ? ranged : name, { ...partial(b), melee: b.melee, epics: b.epics }),
    };
  };
  const counted = new Set();
  for (const id of build.items) {
    const item = data.items[id];
    if (!item || !ITEM_RULES[id] || counted.has(id)) continue;
    counted.add(id);
    out.push(make(id, `i${id}`, item, ITEM_RULES[id]));
  }
  for (const id of build.runes ?? []) if (RUNE_RULES[id] && data.runes[id]) out.push(make(id, `r${id}`, data.runes[id], RUNE_RULES[id]));
  return out;
}
const partial = (b) => Object.fromEntries(["hp", "mana", "armor", "mr", "ad", "ap", "ms"].map((k) => [k, { total: b.get(k), base: b.base[k] ?? 0, bonus: b.bonus(k) }]));

/** What can't be taken into account for these items and runes: rules with gaps, and effects without a rule. */
export function gapsOf(build, data) {
  const out = [];
  for (const id of new Set(build.items)) {
    const item = data.items[id];
    if (!item) continue;
    if (ITEM_RULES[id]?.unmodeled) out.push(`${item.name}: ${ITEM_RULES[id].unmodeled}.`);
    else if (!ITEM_RULES[id] && !NO_EFFECT_ITEMS.has(Number(id)) && item.text.replace(/<rules>.*?<\/rules>/g, "").trim()) out.push(`${item.name}: only its stats are included.`);
  }
  for (const id of build.runes ?? []) {
    const rune = data.runes[id];
    if (!rune) continue;
    if (RUNE_RULES[id]?.unmodeled) out.push(`${rune.name}: ${RUNE_RULES[id].unmodeled}.`);
    else if (!RUNE_RULES[id] && !NO_EFFECT_RUNES.has(Number(id))) out.push(`${rune.name} isn't included.`);
  }
  return out;
}

/** Controls for a build's items and runes: [{ id, name, key, label, type, max, default, auto }] */
export function controlsOf(build, data) {
  return effectsOf(build, data).flatMap((f) => (f.rule.controls ?? []).map((c) => ({ ...c, id: f.id, name: f.name, full: `${f.id}.${c.key}` })));
}
