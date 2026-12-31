// Corrections to what engine.js reads from an ability's wording: by champion, ability ("Q2" for a second form) and position
// among the parts it found.
// on: "cast", "attack" or "instead" (of the normal attack damage), times: how often by default.
// Which attacks: every (only every n-th), once (one attack per combo, for long cooldowns), after (so many attacks after a
// cast, saved up to max).
// follow: the count comes from the combo, until it's set by hand: attacks before it on the target (and abilities: { Q: 1 }), up to
// max, gone after "for" seconds without another or when used (unless keep), plus a fixed number. term: the stacks multiply only that
// piece of the sum, cycle: they start over after so many.
// casts: how many charges a cast gives instead of one ("after"); by: the slots whose casts give them (its own and P's if left out).
// drain: heals that share of the damage it dealt, against champions.
// In place of an attack: spell (counts as an ability: no critical strikes), critTimes and critMult (how often on a critical
// strike, and the share of the bonus critical damage it gets).
const off = { times: 0 };
const everyAttack = { on: "attack", times: 1 };
const once = { on: "attack", times: 1, once: 1 };
const nth = (every) => ({ on: "attack", times: 1, every });
const next = (after = 1, max = after) => ({ on: "attack", times: 1, after, max });

/**
 * Recasts that deal damage of their own, in order: { parts: which of the ability's parts (all cast parts if left out), scale:
 * times their damage, moved: those parts come with this recast instead of the first cast (and so does its crowd control) }.
 * A combo that calls the ability again while it is on cooldown plays the next recast; in a fight on a clock they follow the cast.
 */
export const RECASTS = {
  Aatrox: { Q: [{ scale: 1.25 }, { scale: 1.5625 }] }, // each 25% more than the one before
  Evelynn: { Q: [{ parts: [0] }, { parts: [0] }, { parts: [0] }] }, // more spikes
  // W and E again (no damage): Iron Will's omnivamp (BUFFS), and each is a cast for Flurry.
  LeeSin: { Q: [{ parts: [1], moved: true, until: 3 }], W: [{ parts: [], until: 3 }], E: [{ parts: [], until: 3 }] }, // Resonating Strike; until: seconds after the cast it can still be recast
  Sylas: { E: [{ parts: [0], moved: true }] }, // Abduct
  MonkeyKing: { R: [{}] }, // a second spin
  Nocturne: { R: [{ parts: [0], moved: true }] }, // the dash
  Briar: { W: [{ parts: [1, 2], moved: true }] }, // Snack Attack
  Ambessa: { Q: [{ parts: [1], moved: true }] }, // Sundering Slam
  Zaahen: { Q: [{ parts: [2], moved: true }] }, // the second attack, with the knock-up
  Naafiri: { Q: [{ parts: [2, 3, 4], moved: true, from: 0.5, until: 4 }] }, // the recast: missing-health damage and the heal (the bleed comes with the first cast)
  Khazix: { R: [{ parts: [], rearm: true }] }, // invisible again: Unseen Threat on his next attack (evolved: one more, CONDITIONS)
};

/**
 * Seconds each cast takes, where it isn't 0.25 (the engine's default); Qr: Q's recasts. From the wiki's "Cast time"
 * (2026-12-05): the game files' spellCastTime/mCastTime don't match it (Hecarim W 0.44, Viego E 0, Lee Sin Q2 0.25 in
 * the files; none, 0.5 and none on the wiki), so they aren't read. Talon Q and Viego R scale with attack windup: their
 * time at base attack speed (0.198 and 0.35). Kayn W: 0.55 in his base form (none as Shadow Assassin: that condition's castTimes in duel.js).
 * Qiyana's Elemental Wrath (Q after W) has no cast time on the wiki: it takes Q's 0.25. Rengar's empowered Q (none) takes
 * his Q's 0.25. Elise: human Q 0.25, W 0.125, E 0.25; spider Q (Q2) and R none (spider W and E aren't cast in duels).
 * Briar E: charging starts with no cast time, the release takes 0.15 (after the 1 s charge: HELD); R: the kick's 1 s
 * plus the 1.25 s cast before the dash once it hits (wiki "1 • 1.25"), 2.25 in all; the flight and dash aren't counted.
 */
export const CAST_TIMES = {
  LeeSin: { Qr: 0, W: 0, Wr: 0, Er: 0 }, // Q, E, R 0.25
  Hecarim: { Q: 0, W: 0, E: 0, R: 0 },
  Talon: { Q: 0.2, E: 0, R: 0 }, // W 0.25
  Viego: { Q: 0, W: 0, E: 0.5, R: 0.35 },
  Graves: { E: 0 }, // Q, W, R 0.25
  Khazix: { E: 0, R: 0 }, // Q, W 0.25
  JarvanIV: { Q: 0.4, W: 0, E: 0, R: 0 },
  Qiyana: { W: 0, E: 0 }, // Q, R 0.25
  XinZhao: { Q: 0, W: 0.5, E: 0, R: 0.35 },
  Kayn: { Q: 0, W: 0.55, E: 0, R: 0 },
  Ekko: { E: 0, R: 0.5 }, // Q, W 0.25
  Nocturne: { W: 0, E: 0, R: 0 }, // Q 0.25
  MonkeyKing: { Q: 0, W: 0, E: 0, R: 0 },
  Briar: { Q: 0, W: 0, E: 0.15, R: 2.25 },
  Elise: { W: 0.125, Q2: 0, R: 0 }, // Q, E 0.25 (human form)
  Rengar: { W: 0, E: 0, R: 0 }, // Q 0.25 (empowered Q none, not told apart)
  Chogath: { Q: 0.5, W: 0.5, E: 0 }, // wiki 2026-12-05 and 12-31; R 0.25
  Zed: { W: 0, E: 0, R: 0.95 }, // wiki 2026-12-31; Q 0.25; R: gone 0.6 s, then a 0.35 s dash
  Kindred: { Q: 0, W: 0 }, // wiki 2026-12-31; E, R 0.25
  Skarner: { Q: 0.35, W: 0.3, E: 0, R: 2.25 }, // wiki 2026-12-31; R: 0.75 s, then he can't attack for the 1.5 s he drags them (W, which he could cast, waits too)
};

/**
 * Abilities with charges: how many, and the seconds one charge takes to come back, by rank. Our data has only the
 * cooldown between casts (0 to 1 s); the refresh is the game files' mMaxAmmo and mAmmoRechargeTime (16.23). Rengar's
 * Q, W and E are one charge each, so the refresh is their real cooldown. Zyra W's seeds and Ivern W's brush do
 * nothing in a duel. apart: each charge its own cooldown from its own cast (not one after another); gap: the ability's
 * own cooldown also holds between casts; asHaste: ability haste per 1% bonus attack speed, on the refresh only. Bel'Veth's
 * Q: four directions, 16/15/14/13/12 s each, 0.2 haste per 1% bonus attack speed, 4/3.25/2.5/1.75/1 s between dashes (wiki,
 * 26.15; no cap found). Her W gives back the direction it hits (RESETS).
 */
export const CHARGES = {
  Belveth: { Q: { charges: 4, refresh: [16, 15, 14, 13, 12], apart: true, gap: true, asHaste: 0.2 } },
  Vi: { E: { charges: 2, refresh: [12, 11, 10, 9, 8] } },
  Rengar: { Q: { charges: 1, refresh: [6, 5.5, 5, 4.5, 4] }, W: { charges: 1, refresh: [16, 14.5, 13, 11.5, 10] }, E: { charges: 1, refresh: [10] } },
  Karthus: { Q: { charges: 2, refresh: [1] } },
};

/**
 * In a jungle 1v1 nobody else is near, so effects for "Isolated" or lone targets apply. Merged over LABELS in duels
 * only (the calculator keeps the plain damage on and the isolated one as an option). Kha'Zix Q: x2.1 instead.
 */
export const ISOLATED = {
  Khazix: { Q: { 0: off, 1: { times: 1 } } },
  Chogath: { R: { 2: off } }, // max health per Feast stack: only for a kill, which ends the duel
  Ivern: { E: { 2: off } }, // the second shield only comes when the burst hits no enemy champion
  Zyra: { Q: { 1: off }, E: { 1: off } }, // the plants' damage: SUMMONS
};

/**
 * How a jungler is set up when a duel starts, merged over LABELS in duels only like ISOLATED. Qiyana fights enchanted (W
 * cast on a camp before), so W's on-hit magic damage counts on every attack; her passive lands with her first attack or
 * ability and again after each W (taken as a new terrain, which resets its 25 s cooldown). Her Q is Rock's: the tremor
 * (part 1) adds its damage when the target is below half health (low). Ice's root and Wild's stealth change nothing
 * when both stand in range. Kha'Zix's Unseen Threat lands on his first attack after each R and recast (invisible again);
 * arriving unseen without R isn't counted. Talon's Q lands in melee range, as both stand in range: the critical strike
 * (part 1) instead of the leap's damage, and its heal (part 2) only comes with a kill, which ends the duel. Ivern fights
 * in his Brush (45 s, half a second between casts), so its on-hit magic damage counts on every attack.
 */
export const SET_UP = {
  Briar: { E: { 1: { times: 1 }, 2: off } }, // the full scream; into a wall: CONDITIONS
  Ambessa: { E: { 0: { times: 2 } } }, // she dashes out of E, which strikes again for the same damage (wiki, 2026-12-31)
  Ivern: { W: { 0: everyAttack } },
  // Frozen: her next hit after E or R stuns deals 10% max health (Fury of the North).
  // R's bola deals one of its two numbers (wiki, 2026-12-31): the smaller up close, the larger from 425 units (CONDITIONS).
  Sejuani: { P: { 0: { on: "first", times: 1, reset: ["E", "R"], start: false } }, R: { 1: off } },
  Talon: { Q: { 0: off, 1: { times: 1 }, 2: off } }, // melee Q: critical strike; heal and refund on a kill only
  Khazix: { P: { 0: { on: "first", times: 1, attack: true, reset: "R", start: false } } }, // Unseen Threat: the first attack after each R (or recast)
  Qiyana: { P: { 0: { on: "first", times: 1, reset: "W" } }, Q: { 1: { times: 1, low: 1 } }, W: { 0: everyAttack } },
};

/**
 * Duels only: damage that grows with distance, as the share of the way from its minimum to its maximum for the opening
 * cast (the first damage a side deals); later casts land up close at the minimum. Nidalee's javelin (minimum within 525
 * units, maximum at 1,300) and Hecarim's charge, both taken as opening from about halfway.
 */
export const DISTANCE = { Nidalee: { Q: 0.5 }, Hecarim: { E: 0.5 } };

/**
 * Duels only: a mark an ability puts on the target (engine `mark`). Nidalee's javelin and trap mark it Hunted for 4 s:
 * Takedown deals 30% more and Pounce is ready again after the text's shorter cooldown (a number named in W2's text).
 */
export const MARKS = {
  Nidalee: { by: ["Q", "W"], seconds: 4, more: { Q2: 30 }, cd: { W2: "spell.aspectofthecougar:pouncecooldown" } },
};

/**
 * Duels only: what an ability waits for (engine `needs`). never: not cast in a 1v1 (Bel'Veth R's active eats Void Coral,
 * which only a champion or epic monster takedown leaves; its passive true damage on attacks still counts). stacks: cast
 * once the caster's attacks (A) and casts put that many on the target, spending them (Sejuani E: four frost stacks,
 * one an attack and one for each of W's two swings).
 */
export const NEEDS = {
  Belveth: { R: { never: true } },
  Sejuani: { E: { stacks: 4, from: { A: 1, W: 2 }, lock: 8 } }, // lock: no new stacks for 8 s once spent (wiki; PerChampionCD in the game files, 2026-12-31)
};

/**
 * Duels only: toggled auras, on for the whole fight from the moment the side can act. Their per-second damage ticks once
 * a second and keeps ticking through crowd control; they are not cast. Karthus E (Defile): 0.5 s toggle, magic damage per
 * second to nearby enemies. Mana drain is not counted (no mana in duels).
 */
export const TOGGLES = { Karthus: ["E"] };

/**
 * Duels only: junglers who arrive burrowed (Rek'Sai). In the opening, up to and including the first W, Q and W are these
 * keys: the burrowed forms (Prey Seeker's magic damage, Un-burrow's damage and knock-up); after it, the unburrowed ones.
 * Burrowing again mid-fight is REBURROWS; the plain W (Burrow: no damage, no attacks) is never cast by itself.
 */
export const BURROWED = { RekSai: { Q: "Q2", W: "W2" } };

/**
 * Duels only: going under again mid-fight, when that leaves her better off (bestOrders). key: the cast that surfaces; cd: the
 * number for how long the target can't be knocked up again; under: seconds she stays down (Un-burrow can be cast 1 s after
 * Burrow: wiki, 2026-12-31), without attacks; first: casts on the way, with their own cooldown (Prey Seeker 10 s: wiki);
 * heal, over: her Fury drains over that many seconds, healing up to that number at full.
 */
export const REBURROWS = { RekSai: { key: "W2", cd: "spell.reksaiw:knockupimmunity", under: 1, first: { Q2: 10 }, heal: "healamount", over: "healduration" } };

/**
 * Duels only: casts that build stacks until the next one is empowered (engine `empower`). max: the stacks, or the name
 * of a number in the passive's text; start: stacks when the duel starts; by: the abilities that gain one and can be
 * empowered; parts: which of each one's parts the empowered cast deals instead. Rengar's Ferocity: 1 per Q, W or E, at 4
 * the next is empowered; he opens with a leap from a bush, which gives 1. attacks: stacks each attack gains (Rek'Sai). Empowered Q's attack speed, W's cleanse and
 * E's root (roots don't stop a fight here) and the move speed are not counted.
 */
export const EMPOWER = {
  Rengar: { max: "maxferocity", start: 1, by: ["Q", "W", "E"], parts: { Q: [1], W: [1], E: [1] } },
  // Fury: 25 a hit (attacks and abilities) up to 100; at 100 Furious Bite deals 120% as true damage instead (part 1).
  // E's own hit, attacks and the burrowed openers (BURROWED: Prey Seeker and Un-burrow, 25 each, never empowered) count.
  RekSai: { max: 4, start: 0, by: ["E"], parts: { E: [1] }, attacks: 1, feed: ["Q2", "W2"] },
  // Worked Ground: her rocks Q leaves it where it hits, her next Q there hurls the boulder instead (part 1, 1.8x one
  // rock) with 50% less cooldown and consumes it. A duel stays in one place, so her Qs alternate rocks, boulder, rocks.
  Taliyah: { max: 1, start: 0, by: ["Q"], parts: { Q: [1] }, cdLess: { Q: "workedgroundcdr*100" } },
};

/** Abilities ranked by R instead of their own slot, in duels: Nidalee's cougar abilities grow with Aspect of the Cougar. */
export const RANKED_BY_R = { Nidalee: ["Q2", "W2", "E2"] };

/** Duels only: casting the ability makes the listed ones ready again (one charge of one with charges). Qiyana W refreshes Q, Bel'Veth W a Q direction. */
export const RESETS = {
  Belveth: { W: ["Q"] },
  Qiyana: { W: ["Q"] },
};

/** Duels only: casts that reset the attack timer, so an attack can follow right away. Rengar's Q ("next 2 Attacks"). */
export const SWINGS = {
  Aatrox: ["E"], // "Umbral Dash resets Aatrox's basic attack timer" (wiki, 2026-12-31)
  Chogath: ["E"], // "Vorpal Spikes resets Cho'Gath's basic attack timer" (wiki, 2026-12-31)
  Kindred: ["Q"], // "Dance of Arrows resets Lamb's basic attack timer" (wiki, 2026-12-31)
  Rengar: ["Q"],
  Graves: ["E"], // (wiki, 2026-12-31)
  Briar: ["Q"], Skarner: ["Q"], // both "resets" the timer (wiki, 2026-12-31)
};

/**
 * Duels only: attacks that empty a gun. shells: how many it holds; load: the casts that put one back (and stop a reload);
 * rate: full reloads a second at level 1 without items, level: more each level, bonus: more at 150% bonus attack speed
 * from items and runes. Graves (wiki, 2026-12-31): 2.08 s from empty, at best 0.651 reloads a second at level 1 and
 * 0.891 at 18, both at 150%. "Precise formula is unknown": even steps between those are assumed.
 */
export const SHELLS = { Graves: { shells: 2, load: ["E"], rate: 1 / 2.08, level: (0.89119 - 0.65114) / 17, bonus: 0.65114 - 1 / 2.08 } };

/**
 * Duels only: resists that build up in the fight, by the names of numbers in the text: armor and mr a stack, max stacks,
 * seconds they last. hits: stacks for each attack or ability that lands; cast: for each cast of it; every hit refreshes.
 * Not counted when a condition starts them full. Wukong's Stone Skin (one a cast, whatever it hits with; his clone's too),
 * Graves' True Grit (2 for a dash at a champion, as he faces one). After seconds without a hit all go at once (Wukong's go one a second).
 */
export const PLATES = {
  Graves: { E: { armor: "armorperstack", mr: "mrgrant", max: "maxstacks", seconds: "buffduration", cast: 2 } },
  MonkeyKing: { P: { armor: "bonusarmor", max: "maxstacks", seconds: "stackduration", hits: 1 } },
};

/**
 * Duels only: seconds an attack takes off a running cooldown, the name of a number times bullets (more on a crit). Graves' E:
 * 0.5 s a bullet, all 4 up close, 6 on a crit.
 */
export const CUTS = { Graves: { E: { by: "cooldownperhit", bullets: 4, crit: 6 } } };

/** Duels only: recasts that are the next attack themselves, so the one after waits a full swing (Briar's Snack Attack). */
export const STRIKES = { Briar: ["W"] };

/** Duels only: cooldowns that start again with each empowered attack. Skarner's Q (wiki, 2026-12-31; since 25.22). */
export const RESTARTS = { Skarner: ["Q"] };

/** Duels only: casts that end what other abilities gave (attack speed, GUARDS). Briar's E ends W's frenzy and R's. */
export const ENDS = { Briar: { E: ["W", "R"] } };

/** Duels only: an ability that also starts another's timed attack speed, for this long. Briar's R: "an empowered Blood Frenzy". */
export const ALSO = { Briar: { R: { from: "W", seconds: 999 } } };

/**
 * Duels only: a champion who pays with health. cost: percent of current health a cast (recasts free); missing: percent more
 * healing at no health left, by the name of a number in the passive's text, in step with missing health.
 */
export const BLOOD = { Briar: { P: { cost: "currenthealthpercentcost*100", missing: "totalhealpermissinghppercenttooltip" } } };

/**
 * Duels only: casts that heal back a share of the damage taken just before them, by the names of numbers in the text.
 * share: percent healed; window: seconds counted back from the cast. Rengar's W (Battle Roar, empowered or not).
 */
export const RECOVERS = {
  Rengar: { W: { share: "damagepercentagehealed", window: "healingwindow" } },
};

/**
 * Duels only: an ability that makes its caster untargetable for seconds (the name of a number in its text). The other side's
 * attacks and casts wait until it ends; damage over time already on the caster keeps ticking. Naafiri W.
 */
export const HIDES = {
  Kayn: { R: { seconds: 1.35 } }, // inside the target until the damage (HELD)
  Naafiri: { W: { seconds: "untargetableduration" } },
  Zed: { R: { seconds: 0.95 } }, // CAST_TIMES
};

/**
 * Duels only: what arms Sudden Impact (its next damage within 4 s, after a dash, leap, blink, teleport or stealth exit).
 * start: the fight opens with one (Rengar's bush or R leap); by: casts that dash, leap or blink, by the ability texts
 * ("dashes", "leaps", "vaults", "teleports", "pounces"). Recasts don't count (Zed's W swap is left out; his W's shadow dashes,
 * not Zed). Kha'Zix R: its 1.25 s invisibility ends as he strikes again, arming the rune; counted from the cast.
 * Not listed: Evelynn (her E dashes only when empowered by camouflage, from 6).
 */
export const DASHES = {
  Rengar: { start: true }, Graves: { by: ["E"] }, Qiyana: { by: ["W", "E"] }, Khazix: { by: ["E", "R"] }, Nidalee: { by: ["W2"] },
  Ekko: { by: ["E"] }, Kindred: { by: ["Q"] }, Kayn: { by: ["Q"] }, MasterYi: { by: ["Q"] }, Briar: { by: ["Q", "W"] }, Zed: { by: ["R"] },
};

/**
 * Duels only: a form a cast turns on (by), which lasts while its bar holds and ends when it runs dry. The bar starts
 * full at the cast, drains by the second and fills by strike (an attack, or a cast that deals damage), mult times more
 * in the form. health: the name of the bonus health it gives (by's text, at by's rank). parts: [slot, index] of the
 * form's own parts (off in the text), which count only in the form, times: how many times ("E2": 2 s of a trail).
 * self: heal parts whose missing health is the caster's own. Shyvana's Dragon Form, from the game files (shyvana.bin,
 * 2026-12-04): a fury bar of 10 segments of 10, FuryDrainPerSecond 6.67, Fury_Generation 1.25, FuryDragonFormMult 3.
 * Assumed: with R up she starts the fight with a full bar (her clear fills it), and the target stays in E's trail.
 */
export const DRAGON = {
  Shyvana: { by: "R", bar: 100, drain: 20 / 3, gain: 1.25, mult: 3, health: "calc_bonus_health", parts: [["Q", 2], ["W", 3], ["E", 1], ["E", 2]], times: { E2: 2 }, self: [["W", 3]] },
};

/**
 * Duels only: what an ability gives its caster for a while after the cast, by the names of numbers in its text.
 * armor, mr: bonus resists; leech: percent of the caster's damage healed back; cut: percent less damage taken, every
 * type; seconds: how long. Hecarim W, Bel'Veth E (her life steal counts all her damage: she only strikes while it lasts).
 */
// stance: 1 for a form's own resists: on from the start (form 0) and after each cast of this ability (the swap back),
// off at each swap away (R). Jayce's hammer stance.
// steal: percent of attacks' damage healed back (life steal).
// linger: seconds it stays after the side first takes damage, for one that's never cast but up as the fight starts when a
// condition (rested in CONDITIONS) says so: Sejuani's Frost Armor (wiki, 2026-12-05: "lingers for 3 seconds after taking damage").
export const GUARDS = {
  Belveth: { E: { cut: "drpercent*100", leech: "totallifesteal", seconds: "totalduration" } },
  Briar: { E: { cut: "drpercent", seconds: 1 }, R: { armor: "totalresists", mr: "totalresists", steal: "lifestealpercent*100", seconds: 999 } }, // R: until either dies
  Hecarim: { W: { armor: "resistamount", mr: "resistamount", leech: "leechamount", seconds: "buffduration" } },
  Jayce: { R2: { armor: "spell.jaycestancehtg:resists", mr: "spell.jaycestancehtg:resists", stance: 1 } },
  Sejuani: { P: { armor: "totalarmortooltip", mr: "totalmrtooltip", linger: 3 } },
};

/**
 * Duels only: an ability that gains a stack each time it hits, by the names of numbers in its text. less: seconds off
 * its cooldown a stack; more: percent more damage a stack; max stacks; seconds a stack lasts (refreshed on hit).
 * Hecarim Q (Rampage).
 */
/**
 * Duels only: on-hit effects from abilities whose text doesn't say so, in place of the wording check. share: of a full
 * hit; grow: that fraction more at no health left; strikes: per strike of a held ability; stack: false, so a pile (R) deals
 * what attacks piled without adding to it. Bel'Veth (wiki, 26.16): Q's first target takes on-hit effects (full share
 * assumed; the page states none); E's strikes 12% to 24% by the target's missing health, R's true damage included.
 * Whether Q and E strikes add to R's pile isn't stated: assumed not.
 */
export const ONHIT = {
  Belveth: { Q: { share: 1, stack: false }, E: { share: 0.12, grow: 1, strikes: true, stack: false } },
};

/**
 * Duels only: bonus attack damage a champion builds on the other by hitting, by the names of numbers in the text. by: stacks
 * an attack (A) and each cast add; each: percent of attack damage a stack; full: times that at max; seconds: how long they
 * last, refreshed by hits (then all go at once here; the game drops them over a few seconds). share, rest: with the
 * condition that says so (revive in CONDITIONS), dying at max instead comes back with that percent of max health after rest
 * seconds in which neither side acts.
 * Zaahen (wiki, 2026-12-31): one for each strike, both of W's, 5 s.
 */
export const GROWS = {
  Zaahen: { P: { by: { A: 1, Q: 1, W: 2, E: 1, R: 1 }, max: "maxstacks", each: "percentbonusadcalc", full: 2, seconds: 5, share: "revivepercentcalc", rest: "reviveduration" } },
};

export const RAMPS = {
  Hecarim: { Q: { less: "rampagecooldownreduction", more: "rampagebonusdamageperc", max: "maxstacks", seconds: "buffduration" } },
};

/**
 * Crowd control lengths the text leaves at its maximum when a fight's casts usually get less, in seconds (CONDITIONS
 * charged gives the first cast its full length). Zac's E: 0.5 s, 1 s only when charged over 1 s (wiki, 2026-12-05);
 * up close in a duel he releases it at once.
 */
export const CC_SECONDS = {
  Sejuani: { R: 1 }, // 1.5 s only when the bola flew 425 units or more (wiki, 2026-12-31)
  Zac: { E: 0.5 },
};

/**
 * Duels only: crowd control that comes only with a condition on (CONDITIONS key), none otherwise. Aatrox's Q knocks up
 * only what its edge hits ("If they are hit on the edge, they are briefly Knocked Up"), the edge being his toggle.
 */
export const CC_IF = {
  Aatrox: { Q: "edges" },
  Briar: { E: "wall", R: "never" }, // E stuns against a wall; R's fear is for everyone but her prey
};

/**
 * Duels only: slow skillshots that miss unless a condition is on (CONDITIONS key): the cast still takes its time and
 * cooldown, but deals nothing and stops no one. Casts landed before the fight (set, thrown) hit anyway. Cho'Gath's
 * Rupture erupts 1.127 s after the cast starts, long enough to walk out of.
 */
export const MISSES = {
  Chogath: { Q: "lands" },
};

/**
 * Duels only: pets a form swap summons (Elise's Spiderlings). Each cast of `from` in the first form stores one (her
 * ability hits; every ability hits in a duel), up to `count` by the swap's rank; the swap to the other form summons them
 * all, and they attack the target every 1/rate s (first after windup) until she swaps back. Numbers from the game
 * files (CommunityDragon elise.bin.json, 2026-12-05): SpiderlingBaseDamage 10/20/30/40 + SpiderlingAPRatio 15% AP
 * magic, BaseSpiderlingsStored 2/3/4/5; elisespiderling.bin.json: attack speed 0.665, attack cast time 0.346 s.
 * Assumed: no penetration, and the other side never kills them (80+ health; nothing targets pets yet).
 */
export const SWARMS = {
  Elise: { by: "R", from: ["Q", "W", "E"], count: [2, 3, 4, 5], damage: [10, 20, 30, 40], ap: 0.15, type: "magic", rate: 0.665, windup: 0.346 },
};

/**
 * Duels only: casts whose crowd control and shields land this many seconds after the cast, not with it. Ekko's W: the
 * chronosphere forms 3 s after he launches it (wiki, 2026-12-05) and he walks in to detonate it (stun and shield then).
 * Cho'Gath's Q: the ground erupts 0.627 s after its 0.5 s cast (wiki, 2026-12-05: "after a 0.627 seconds delay", not
 * counting the cast); a cast's hits are counted at its start, so the delay is 1.127, and its damage waits too.
 * A cast set before the fight (CONDITIONS set or thrown) has already waited: its effects land as the fight starts.
 */
export const DELAYS = {
  Ekko: { W: 3 },
  Chogath: { Q: 1.127 },
  // The box arms for 2 s ("armtime") before it can go off; the clone detonates (explosion, mini boxes, their fear) when it
  // dies or its 18 s run out ("clonelifetime").
  Shaco: { W: 2, R: 18 },
};

/**
 * Duels only: casts that leave something firing by itself. The cast's hit is the first of `shots`, one every `every`
 * seconds, whatever happens to the caster. Shaco's box: "fires at all nearby enemies for 5 seconds", every 0.5 s (wiki,
 * 2026-12-31). Assumed: the first shot comes as it goes off, and the enemy fights Shaco rather than the box or its range.
 */
export const TRAPS = {
  Shaco: { W: { every: 0.5, shots: 10 } },
  // Wolf attacks for the territory's 8.5 s. His own pace, from the game files (CommunityDragon kindredwolf.bin.json, 2026-12-31):
  // 0.558 attacks a second, +2.7% a level (taken as Kindred's level), +25% of her bonus attack speed (without Q's 4 s).
  Kindred: { W: { seconds: 8.5, rate: 0.558, perLevel: 0.027, share: 0.25 } },
};

/**
 * Duels only: something a cast summons that attacks the target by itself for `seconds`, from `after` the cast, whatever
 * happens to its owner. damage: by rank plus ap, or a number in the ability's text; rate: attacks a second, times 1 + bonus by rank.
 * third: every third attack adds that text number and stuns for cc seconds, at most once every cooldown seconds.
 * overlap: the share an attack deals while an earlier one still stands. pen: its hits get the owner's magic penetration.
 * Ivern's Daisy: 45 s and the shockwave from the text; 0.75 attacks a second +30/45/60% and 70/100/130 damage (game files,
 * ivernminion.bin.json and IvernR, 2026-12-31) + 15% AP (wiki). Zyra's plants: 0.8 attacks a second (game files) for 8 s, a second
 * one on the same target deals 50% (wiki); one per Q and E, as W's two charges and her passive keep seeds in stock.
 * after: Q's 0.25 s cast and 0.625 s delay, others the cast, and the first attack's windup.
 * Assumed: Daisy's hits are magic, like her shockwave (not stated); the enemy fights the champion, not Daisy or the plants.
 */
export const SUMMONS = {
  Ivern: { R: { name: "Daisy", seconds: 45, after: 0.8, rate: 0.75, bonus: [0.3, 0.45, 0.6], damage: [70, 100, 130], ap: 0.15, type: "magic", third: { damage: "totalshockwavedamage", cc: 1, cooldown: 3 } } },
  Zyra: {
    Q: { name: "Plant", seconds: 8, after: 1.15, rate: 0.8, damage: "spell.zyrap:plantdamage", type: "magic", overlap: 0.5, pen: true },
    E: { name: "Plant", seconds: 8, after: 0.5, rate: 0.8, damage: "spell.zyrap:plantdamage", type: "magic", overlap: 0.5, pen: true },
  },
};

/**
 * Duels only: an area a cast leaves for `seconds`, the target and champion staying in it. cd: other abilities' cooldowns inside
 * (numbers in their own text, not cut by haste), also cut to that at the cast; the area's own haste only counts once it ends.
 * Kindred's Wolf's Frenzy (wiki, 2026-12-31).
 */
export const ZONES = {
  Kindred: { by: "W", seconds: 8.5, cd: { Q: "cdnewvalue" } },
};

/**
 * Duels only: casts that leave a shadow (by: its seconds, from the texts), each one standing repeating the abilities in
 * copies for their full damage. Zed's E isn't one: "Enemies hit by multiple slashes take no additional damage".
 * Assumed: the shadows' shurikens hit too.
 */
export const SHADOWS = {
  Zed: { by: { W: 5, R: 7.5 }, copies: ["Q"] },
};

/** Duels only: casts that take seconds off another ability's running cooldown when they hit. Zed's E ("shadowhitcdr"). */
export const REFUNDS = {
  Zed: { E: { W: 3 } },
};

/**
 * Duels only: a cast that marks the target from `after` for `seconds`; as the mark ends, the cast's own damage lands with `share`
 * (a percent in its text) of the physical and magic damage its owner dealt meanwhile. Zed's Death Mark.
 */
export const DEATH_MARKS = {
  Zed: { R: { after: 0.95, seconds: 3, share: "rdamageamp*100" } },
};

/**
 * Duels only: a cast that leaves a copy attacking beside the champion for `seconds`, from `after` on, each of its attacks
 * and their on-hit effects dealing `share` of the champion's. It goes on through the champion's own stuns. Shaco's
 * Hallucinate: 18 s and 60% (its text), back 0.5 s after the cast (wiki, 2026-12-31). Assumed: the enemy never attacks
 * the copy, and it attacks at the pace of Shaco's own attacks.
 */
export const CLONES = {
  Shaco: { R: { seconds: 18, share: 0.6, after: 0.5 } },
};

/**
 * Duels only: passives whose own parts each ability hit applies, by: the slots that apply them. Lillia's Dream Dust
 * (her abilities apply 5% (+1.25% per 100 AP) max health magic damage over 3 s and heal her over that time against
 * champions). seconds (a name in the passive's text, or a number): a new application within that time refreshes the
 * last, so it adds only the time since; the burn and heal are counted at the application. "A" in by: attacks too.
 * stacks: { from, max, more }: nothing below from stacks, then more on top per stack past it, up to max; they all go once
 * seconds pass without one. heal: that share of the damage before resists healed. cd: its own cooldown (by level), with
 * cut: { W: 4 } seconds off each time that slot's every-nth part lands.
 * Skarner's Quaking: 5-9% max health over 4 s at 3 stacks. Briar's bleed: 25% more a stack past the first, up to 5, healing 25%.
 * Vi's shield: 16-12 s cooldown, 4 s off per Denting Blows. (Texts
 * and wiki, 2026-12-31.) Zac's goo is a toggle (CONDITIONS): he has to walk over it.
 */
export const PROCS = {
  Lillia: { P: { by: ["Q", "W", "E", "R"], seconds: "duration" } },
  Skarner: { P: { by: ["A", "Q", "W", "E"], seconds: "duration", stacks: { from: 3, max: 3, more: 0 } } },
  Briar: { P: { by: ["A", "Q", "W", "E", "R"], seconds: "bleedduration", stacks: { from: 1, max: 5, more: 0.25 }, heal: 0.25 } },
  Vi: { P: { by: ["Q", "E", "R"], cd: [16, 12], cut: { W: 4 } } },
};

/**
 * Abilities held for a while, without attacking or casting meanwhile: "over" deals its damage evenly during that time, "before"
 * all of it after. Seconds, or the name of the number in the ability's text. For fights on a clock; a combo takes them at once.
 */
export const HELD = {
  Akshan: { R: { before: "channelduration" } },
  // breaks: stuns, silences and the like end it (wiki, 2026-12-31); "share": it still goes off, weaker by the time cut short.
  Belveth: { E: { over: "totalduration", breaks: true } },
  Briar: { E: { before: 1 } }, // charged in full (wiki: 1 s, can't be interrupted); let go at once it deals a fortieth
  // refund: that share of the cooldown left comes back after a full channel.
  Fiddlesticks: { W: { over: 2, refund: 0.6, breaks: true }, R: { before: "channeltime", breaks: true } },
  Garen: { E: { over: "duration" } },
  // 0.25 s in, 0.5 s before he can come out, 0.1 s to recast and 0.5 s until the damage: out as soon as he can (wiki, 2026-12-31).
  Kayn: { R: { before: 1.35 } },
  Karthus: { R: { before: 3, breaks: true } }, // "channels for 3 seconds" (a plain number in the text)
  Katarina: { R: { over: "duration" } },
  Lucian: { R: { over: "duration" } },
  Malzahar: { R: { over: "ccduration" } },
  MissFortune: { R: { over: "basechannelduration" } },
  Nunu: { R: { before: "channelduration", breaks: "share", shielded: true } }, // shielded: his shield comes as the channel starts
  Pantheon: { E: { over: "shieldduration" } },
  Samira: { R: { over: 2 } },
  Velkoz: { R: { over: 2.5 } },
  Warwick: { R: { over: "rduration" } },
};

const pas = (b, o) => ({ ...b, always: 1, ...o });
const as = (token, o) => ({ give: { as: token }, ...o });
const armorMr = (armor, mr = armor, o) => ({ give: { armor, mr }, ...o });
const shred = (armor, mr, o) => ({ take: { ...(armor && { armor }), ...(mr && { mr }) }, ...o });
const shredFlat = (armor, mr, o) => ({ take: { armorFlat: armor, ...(mr && { mrFlat: mr }) }, ...o });

/**
 * Stat changes from a champion's own abilities, by ability. give: what the champion gets, take: what the target loses, as names
 * of numbers in the ability's text. Attack speed and shares are percentages, as the text shows them (frac: 1 when it shows a share).
 * always: permanent, so on by default. max: how many times it can stack. of: shares of the total stat rather than flat.
 * less: a number to take off first, when the text gives the total including an always-on one.
 * cast: a target's loss that starts when the ability is cast in the combo and lasts this long (seconds, or the name of a number),
 * unless it's set by hand to count from the start.
 */
export const BUFFS = {
  // Aatrox: E's healing from damage always; World Ender's attack damage and stronger healing for its 10 s.
  Aatrox: { E: [pas({ give: { omnivamp: "totalevamp" } })], R: [{ give: { ad: "rtotaladamp*100" }, of: 1, cast: "rduration" }, { give: { healsReceived: "rhealingamp*100" }, cast: "rduration" }] },
  Ambessa: { P: [as("calc_attack_speed")], R: [pas({ give: { armorPen: "armor_penetration*100", abilityVamp: "calc_omnivamp" } })] },
  Ashe: { Q: [as("bonusas")] },
  Belveth: { P: [as("sheenspeedperstack", { cast: "sheenduration", by: ["Q", "W", "E", "R"] }), as("attackspeedperstack", { max: 200 })], R: [{ give: { hp: "maxhealthondevour", asMult: "totalasmod*100" } }] }, // P0: 3 s after any cast; P1: Lavender stacks, one per count; R0: true form after eating a Void Coral (off unless set)
  Blitzcrank: { W: [as("attackspeedmod*100")] },
  Braum: { W: [armorMr("grantedbraumarmor", "grantedbraummr")] },
  Briar: { W: [as("berserkas*100", { cast: "berserkduration" })] },
  Camille: { E: [as("asbuff*100")] },
  Corki: { E: [shredFlat("shredmax*-1", "shredmax*-1")] },
  Darius: { P: [{ give: { ad: "noxianmightbonusad" } }] },
  Diana: { P: [pas(as("bonusas")), as("empoweredas", { frac: 1, less: "bonusas" })] },
  Draven: { W: [as("temp_as")] },
  Evelynn: { W: [shred(null, "mrshred*100")] },
  Ezreal: { P: [as("attackspeedperstack.0*100", { max: 5 })] },
  Fiora: { E: [as("aspercent*100")] },
  Garen: { W: [pas(armorMr("resistsfortooltip"))], E: [shred("shredamount*100", null, { cast: "shredduration" })] },
  // Graves: True Grit stacks (4 s, refreshed by damaging a non-minion): off unless set (CONDITIONS in duel.js: Full Grit).
  Graves: { E: [armorMr("armorperstack", "mrgrant", { max: 8 })] },
  Gwen: { E: [as("bonusattackspeed")] },
  Hecarim: { P: [pas({ give: { ad: "bonusad" } })] },
  Irelia: { P: [as("singlestackas", { max: 4 })] },
  JarvanIV: { Q: [shred("basearshred*100", null, { cast: "effect3amount" })], E: [pas(as("permanentattackspeed*100")), as("baseauraas*100", { cast: "effect4amount" })] },
  // Jayce: Mercury Cannon's next attack shreds (taken from the swap), Hyper Charge's three attacks at the most attack speed.
  Jayce: { R: [shred("spell.jaycestancehtg:rangedformshred", "spell.jaycestancehtg:rangedformshred", { cast: "spell.jaycestancehtg:shredduration" })], W2: [as(1000, { cast: 5, hits: 3 })] },
  Jax: { P: [as("attackspeedperstack", { max: 8 })], R: [armorMr("basearmor", "basemr")] },
  Jinx: { P: [as("asbuff")], Q: [as("minigunattackspeedmax")] },
  Kaisa: { E: [as("effect5amount*100")] },
  Karthus: { W: [shred(null, "magicresistshred", { cast: "debuffduration" })] },
  Kayle: { P: [as("enragetotalasperstack", { max: 5 })], Q: [shred("shredpercent", "shredpercent")] },
  Kennen: { E: [as("totalas*100")], R: [armorMr("kennenrdefenses")] },
  Kindred: { Q: [as("totalqattackspeed", { cast: "baseasduration" })] },
  Kled: { W: [as("attackspeed*100")] },
  KogMaw: { Q: [pas(as("attackspeed*100")), shred("shredamount", "shredamount")] },
  LeeSin: { P: [as("passiveas", { cast: 3, by: ["Q", "W", "E", "R"], hits: 2 })], W: [{ give: { omnivamp: "lifestealandspellvamp" }, cast: "lifestealandspellvamptime", again: 1 }] }, // Flurry: any cast, two attacks; Iron Will: from W's recast
  Leona: { W: [armorMr("bonusarmortooltip", "bonusmrtooltip")] },
  Locke: { W: [as("attackspeed")] },
  Lulu: { W: [as("asbonus*100")] },
  Malphite: { W: [pas({ give: { armor: "bonusarmorpassive*100" }, of: 1 }), { give: { armor: "bonusarmorpassive*300" }, of: 1, less: "bonusarmorpassive*100" }] },
  MasterYi: { R: [as("rasbonus", { cast: "rduration" })] },
  MissFortune: { W: [as("activeas*100")] },
  // Stone Skin: the base amount always, 5 more stacks of it (100% each, 5 s, refreshed by hits) set by hand or by CONDITIONS.
  MonkeyKing: { P: [pas({ give: { armor: "bonusarmor" } }, { max: 6 })], Q: [shred("armorshredpercent*100", null, { cast: "shredduration" })], E: [as("attackspeed*100", { cast: "attackspeedduration" })] },
  Nasus: { E: [shred("armorshredpercent*-100")] },
  // Prey Drive: Packmates hit 30% harder after any cast (the text says x1.3; how long isn't in the files: 3 s assumed).
  // W: 22% AD and 2 more Packmates for its 5 seconds.
  Naafiri: { P: [{ more: { P0: 30 }, cast: 3, by: ["Q", "W", "E", "R"] }], W: [{ give: { ad: "bonusad" }, pack: { P0: "packmatestoadd" }, cast: "duration" }] },
  Nidalee: { E: [as("bonusas*100", { cast: "asduration" })] },
  Nilah: { Q: [as("bonusattackspeedcalc")] },
  Nocturne: { W: [pas(as("activeas")), as("activeas*2", { less: "activeas" })] },
  Nunu: { P: [{ ...as("asincrease*100"), always: 1 }] }, // for 4 s after dealing damage: always in a fight
  Olaf: { Q: [shred("shredamount*100")], W: [as("attackspeed*100")], R: [pas(armorMr("resists")), { give: { ad: "ad" } }] },
  Pantheon: { E: [armorMr("resistscalc")] },
  Poppy: { W: [pas(armorMr("bonusarmor", "bonusmr"))] },
  Qiyana: { W: [pas(as("attackspeed*100"))] }, // passive while enchanted, which she nearly always is
  Quinn: { W: [as("attackspeedbonus*100")] },
  Rammus: { P: [pas({ give: { ad: "totaldamage" } })], W: [armorMr("bonusarmortooltip", "bonusmrtooltip")] },
  RekSai: { Q: [as("attackspeed*100", { cast: "buffduration", hits: 3 })] }, // next 3 attacks
  Renekton: { E: [shred("enragedarmorshred")] },
  // Q: next 2 attacks (plain casts only: weak); empowered (Ferocity, strong) gives its own attack speed for 5 s instead.
  Rengar: { Q: [as("asbonus", { cast: "asduration", hits: 2, weak: 1 }), as("empoweredqas", { cast: "asduration", strong: 1 })], R: [shredFlat("armorshred", null, { cast: "armorshredduration" })] },
  Rumble: { P: [as("overheatas")] },
  Samira: { E: [as("bonusattackspeed*100")] },
  Sejuani: { P: [armorMr("totalarmortooltip", "totalmrtooltip")] },
  Shen: { Q: [as("steroidas")] },
  Shyvana: { P: [pas(armorMr("calc_bonus_armor", "calc_bonus_mr"))] },
  Sion: { E: [shred("armorshred", null, { cast: "armorshredduration" })] },
  Sivir: { W: [as("ricochetattackspeed*100")] },
  Skarner: { Q: [as("attackspeed*100", { cast: 5, hits: 3 })] },
  Sylas: { P: [as("passiveattackspeed*100")] },
  Syndra: { P: [{ give: { ap: "capstoneapperc*100" }, of: 1 }] },
  Taric: { W: [pas({ give: { armor: "bonusarmor" } })] },
  Teemo: { P: [as("bonusattackspeed")] },
  Thresh: { P: [{ give: { armor: "statvaluepersoul", ap: "statvaluepersoul" }, max: 1000 }] },
  Tristana: { Q: [as("attackspeedmod*100")] },
  Trundle: { W: [as("asbonus*100")], R: [shred("armormrshred*100", "armormrshred*100")] },
  Tryndamere: { Q: [{ give: { ad: "maximumbonusad" } }] },
  TwistedFate: { E: [pas(as("attackspeedbonus"))] },
  Twitch: { Q: [as("attackspeedmod*100")], R: [{ give: { ad: "bonusad" } }] },
  Udyr: { Q: [as("attackspeedbase*100", { cast: "attackspeeddurationbase" })], W: [{ give: { lifesteal: "lifesteal*100" }, cast: "shieldduration", hits: 2 }] }, // W: next two attacks
  Veigar: { P: [{ give: { ap: "apperstack" }, max: 3000 }] },
  Vi: { W: [{ ...shred("shredamount"), ...as("attackspeed") }] },
  Viego: { E: [as("attackspeed*100", { cast: "mistduration" })] }, // while in the Mist: taken as the whole Mist
  Xayah: { W: [as("wattackspeedamount")] },
  Yorick: { E: [shred("armorshred*100")] },
  Yunara: { Q: [as("calc_attack_speed")] },
  Zeri: { R: [as("baseaspercent*100")] },
  Zaahen: { R: [pas({ give: { armorPen: "armorpen*100" } })] },
};

export const LABELS = {
  // Deathbringer Stance: heals for all it deals; every other attack or ability that lands takes 2 s off its cooldown (the text).
  Aatrox: { P: { 0: { on: "attack", times: 1, drain: 1, cool: { every: "pcooldown", less: 2, cast: 2 } } } },
  Ahri: { R: { 0: { times: 1 } }, W: { 1: { times: 2 } } },
  Akali: { P: { 0: next() }, E: { 1: { times: 1 } } },
  Akshan: { P: { 0: everyAttack, 1: nth(3) } },
  Ambessa: { P: { 0: next(1, 3) } },
  Aphelios: { Q2: { 1: off, 2: off, 4: off }, E2: { 0: off, 1: off, 3: off }, R: { 1: off, 2: off, 3: off } },
  Ashe: { Q: { 0: { on: "instead", times: 0 } } },
  Azir: { P: { 0: off }, W: { 0: { on: "instead", spell: 1, times: 1 } } },
  Belveth: { E: { 0: { on: "cast", times: 6, perAs: 40, grow: 1 }, 1: off }, R: { 0: { pile: 5 }, 2: off } }, // 6 strikes + 1 per 40% bonus AS, up to double at no health (wiki, 26.16); R's true damage piles up per attack while the 5 s mark lasts
  Blitzcrank: { R: { 0: { on: "attack", times: 0 } } },
  Corki: { P: { 0: everyAttack }, W: { 0: { times: 1 } } },
  Chogath: { E: { 0: next(3) } },
  Darius: { Q: { 1: off } },
  Diana: { R: { 1: off } },
  DrMundo: { E: { 1: off } },
  Ekko: { P: { 0: nth(3) }, W: { 0: { ...everyAttack, low: 0.3 } } }, // W: attacks on a target below 30% health
  // Spider Form attacks only; 14-44 and 6-12 by R's rank (the text has rank 1's; wiki, 2026-12-31).
  Elise: { P: { 0: { on: "attack", times: 1, form: 1, step: { by: "R", each: 10 } }, 1: { on: "attack", times: 1, form: 1, step: { by: "R", each: 2 } } } },
  Evelynn: { Q: { 1: next(3), 2: { times: 3 } } },
  Fizz: { W: { 0: once } },
  Galio: { P: { 0: { on: "instead", times: 1, once: 1 } } },
  Gangplank: { P: { 0: once }, R: { 1: off } },
  Garen: { E: { 0: { times: 7, more: 0.25 } } }, // the nearest enemy takes 25% more
  Gnar: { W: { 0: nth(3) } },
  // Bountiful Harvest heals a share of what it deals before resists; its missing-health damage comes with the last tick.
  Fiddlesticks: { W: { 0: { feeds: "vamppercentage" }, 1: { feeds: "vamppercentage", last: 1 } } },
  Graves: { P: { 0: { on: "instead", times: 1, critTimes: 1, critMult: 0.5 }, 1: { on: "instead", times: 3, critTimes: 5, critMult: 0.5 } } },
  Gwen: { Q: { 0: { follow: { plus: 1, max: 4, for: 6 } } }, R: { 0: { times: 1 }, 1: off, 2: off } },
  Heimerdinger: { R: { 0: off, 1: off, 4: off } },
  Hwei: { Q: { 1: off, 3: off, 4: off }, E: { 1: off, 2: off } },
  JarvanIV: { P: { 0: once } },
  Jhin: { P: { 0: nth(4) }, R: { 0: { times: 5 } } }, // three shots and one that counts twice
  Jayce: { W2: { 0: { on: "instead", times: 1, after: 3 } } }, // Hyper Charge: its next three attacks deal this instead
  Jinx: { Q: { 0: { on: "instead", times: 0 } } },
  Rengar: { Q: { 0: { on: "instead", times: 1, after: 1 }, 1: { on: "instead", times: 0, after: 1 } } }, // the next attack is the Q's (empowered: part 1)
  Kaisa: { P: { 0: { ...everyAttack, follow: { term: 1, cycle: 5, for: 4 } }, 1: nth(5) }, Q: { 0: { times: 6 } } },
  Khazix: { W: { 2: off, 3: off }, E: { 1: off } }, // the evolved forms, with the same numbers
  Kalista: { E: { 1: { follow: { abilities: { Q: 1 }, plus: -1, for: 4 } } } }, // spears beyond the first
  Karma: { R: { 2: off, 3: off, 4: off } },
  Kassadin: { R: { 1: off } },
  Katarina: { R: { 0: { times: 15 }, 1: { times: 15 } } },
  Kayn: { Q: { 0: { times: 2 }, 2: off, 3: off }, W: { 1: off, 2: off }, R: { 3: off, 4: off } },
  Kindred: { P: { 0: off, 1: off }, E: { 0: { ...next(3), every: 3 }, 1: { ...next(3), every: 3 } } }, // P: part of W and E; E: Wolf pounces on her third attack
  KogMaw: { W: { 0: everyAttack } },
  Leblanc: { R: { 1: { times: 1 }, 2: off, 4: off } },
  LeeSin: { Q: { 1: { grow: 1 } }, R: { 1: off } }, // Q2 grows to double (EmpoweredDamage) at no health left
  Lucian: { P: { 0: next(), 2: off }, R: { 0: off, 1: { times: 1 } } },
  Lulu: { P: { 0: everyAttack } },
  Lux: { P: { 0: next() } },
  MasterYi: { P: { 0: nth(4) }, E: { 0: everyAttack } },
  Mel: { P: { 0: off, 1: { ...next(), times: 3 } }, Q: { 0: off, 1: off, 2: { times: 1 } } },
  MissFortune: { P: { 0: once }, R: { 0: off } },
  // Packmates attack with her, at her attack speed, one hit each (2 to 5 by level); R's shield needs a takedown recast; Q's
  // recast grows from its minimum to double with missing health (its maximum isn't damage on top).
  Naafiri: { P: { 0: { ...everyAttack, count: "packmatecap" } }, Q: { 2: { grow: 1 }, 3: off }, R: { 2: off } },
  Nautilus: { R: { 1: off } },
  Neeko: { Q: { 1: { times: 2 } } },
  Nunu: { Q: { 0: off, 1: off, 2: { times: 1 }, 3: { times: 1 } }, E: { 0: { times: 9 } }, R: { 1: { times: 1 } } },
  // Umbra Blades: every 12 s the attack itself cleaves for 120% AD (no crit, in place of the normal hit) and heals; each attack
  // that isn't it takes 3 s off (champions and monsters). cool: names of the ability's numbers (cooldown, seconds off per attack).
  Nocturne: { P: { 0: { on: "instead", times: 1, critMult: 0, cool: { every: "cooldown", less: "aachampmonstercdr" } }, 1: { on: "attack", times: 1, cool: { every: "cooldown", less: "aachampmonstercdr" } } } },
  Pantheon: { Q: { 0: off } },
  Pyke: { Q: { 1: off } },
  RekSai: { Q: { 0: next(3) } },
  Renata: { P: { 0: once, 1: off }, Q: { 1: off } },
  Riven: { P: { 0: { ...next(1, 3), casts: { Q: 3 } } }, Q: { 0: { times: 2 } } },
  Samira: { Q: { 1: off } },
  Senna: { P: { 1: everyAttack } },
  Sett: { P: { 0: nth(2), 1: off }, Q: { 0: next(2) } },
  Shaco: { W: { 0: off }, R: { 1: off }, R2: { 1: off } },
  Shen: { Q: { 0: next(3), 1: next(3), 3: off } },
  Sion: { P: { 0: off } }, // only after dying
  Skarner: { Q: { 0: next(3), 1: { ...next(3), every: 3 }, 2: off } },
  Smolder: { Q: { 2: off } },
  Sona: { Q: { 1: off, 2: off } },
  Sylas: { P: { 0: { ...next(1, 3), on: "instead" }, 1: off } },
  Syndra: { W: { 1: off, 2: off }, E: { 1: off }, R: { 0: { times: 3 } } },
  TahmKench: { Q: { 2: off } },
  // Threaded Volley: 5 rocks on one target, the 4 after the first 60% weaker: 1 + 4 x 0.4 = 2.6 rocks.
  Taliyah: { Q: { 0: { times: 2.6 } } },
  Talon: { P: { 0: once } },
  Taric: { P: { 0: next(2) } },
  Teemo: { E: { 1: once } },
  Thresh: { E: { 0: off, 1: { on: "attack", times: 0 } } },
  TwistedFate: { W: { 0: off, 1: off } }, // the gold card
  Twitch: { E: { 1: { follow: { max: 6, for: 6, keep: 1 } }, 2: { follow: { max: 6, for: 6, keep: 1 } } } },
  Udyr: { Q: { 1: next(2) }, W: { 1: next(2) }, R: { 0: { times: 4 }, 1: next(2) } },
  Urgot: { W: { 0: { on: "cast", times: 12 } } }, // 3 a second for 4 seconds
  Varus: { W: { 0: everyAttack, 1: { on: "cast", times: 3 }, 3: off } },
  Vayne: { W: { 0: nth(3) } },
  Viego: { R: { 1: off }, Q: { 1: { ...next(1), by: ["Q", "W", "R"], drain: 1.5 } } }, // first attack after a damaging ability hits again; HealModVsChamps 150%
  Volibear: { R: { 0: off, 1: off } },
  Warwick: { R: { 0: { on: "cast", times: 1 } } },
  Xerath: { R: { 0: { times: 4 }, 1: off } },
  XinZhao: { P: { 0: nth(3), 1: nth(3) }, Q: { 0: next(3) } },
  Yone: { Q: { 1: off } },
  Yunara: { Q: { 0: everyAttack, 1: { on: "attack", times: 0 } } },
  Yuumi: { Q: { 1: off } },
  Zaahen: { P: { 0: off }, R: { 0: { drain: 0.33 } } }, // the revive: GROWS
  Zed: { P: { 0: { ...everyAttack, low: 1, rest: 10 } } }, // attacks on a target below half health, once per 10 s ("perunitcd")
  Zoe: { W: { 0: { times: 3 } } },
};

/**
 * Duels only: what each jungler's abilities do in the game that the duel engine leaves out, shown on the InvadeOrNot side
 * card so nothing is silently wrong. [ability ("P" for the passive), short label]. Kept by hand: remove a row when its
 * effect is modeled; add one when a gap is found. Fights for every side also leave out range, roots, slows and walking.
 */
export const GAPS = {
  Ambessa: [["P", "buff after each ability"]],
  Diana: [["P", "attack speed after spells"]],
  Kindred: [["W", "heal at 100 stacks"]],
  Jayce: [["R", "swap bonuses beyond R's own damage"]],
  Karthus: [["P", "casting after death"]],
  Khazix: [["P", "evolutions (Q refund, W slow)"]],
  Naafiri: [["P", "Prey Drive's length (3 s assumed)"]],
  MonkeyKing: [["P", "health regeneration (up to 2.1% in 5 s)"]],
  Qiyana: [["Q", "Wild stealth and Ice root"], ["R", "terrain stun length (1 s)"]],
  Rengar: [["P", "Bonetooth stacks"], ["W", "cleanse"], ["R", "leap"]],
  Shyvana: [["R", "fury from the clear (full bar assumed)"], ["E", "dragon trail (2 s in it assumed)"]],
  Sylas: [["P", "attacks after spells"], ["R", "stolen ultimate"]],
  Vi: [["W", "every third hit's buff"]],
};
