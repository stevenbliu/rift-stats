// The calculator's math: known answers on made-up champions, then every real champion, item and rune for missing numbers.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-ignore plain JavaScript
import * as E from "../public/engine.js";
// @ts-ignore plain JavaScript
import * as F from "../public/effects.js";
// @ts-ignore plain JavaScript
import { BUFFS, HELD, LABELS } from "../public/labels.js";
// @ts-ignore plain JavaScript
import { abilityText, keyed } from "../public/abilities.js";
// @ts-ignore plain JavaScript
import { attackRule, changed, ranksAt } from "../public/calculator.js";

const read = (f: string) => JSON.parse(readFileSync(`public/data/${f}.json`, "utf8"));
const items = read("items"), runeFile = read("runes"), monsters = read("monsters");
const runes = Object.fromEntries(runeFile.trees.flatMap((t: any) => t.slots.flat()).map((r: any) => [r.id, r]));
const data: any = { items, runes, shards: runeFile.shards };

const CHAMP = {
  id: "Test", name: "Test", res: "Mana", adaptive: "ad", abilities: [],
  stats: { hp: 600, hpL: 100, mana: 300, manaL: 40, armor: 30, armorL: 4, mr: 30, mrL: 1, ad: 60, adL: 3, as: 0.6, asRatio: 0.6, asL: 2, ms: 330, range: 550, hpRegen: 3, hpRegenL: 0.5, manaRegen: 7, manaRegenL: 0.7, critDamage: 2 },
};
const made: any = {
  items: {
    1: { name: "Sword", gold: 1000, stats: { ad: 40 }, text: "", vals: {} }, 2: { name: "Cloak", gold: 1000, stats: { crit: 0.5 }, text: "", vals: {} },
    3: { name: "Pen", gold: 1, stats: { armorPen: 0.3, lethality: 10 }, text: "", vals: {} }, 4: { name: "Pen", gold: 1, stats: { armorPen: 0.2 }, text: "", vals: {} }, 5: { name: "Speed", gold: 1, stats: { as: 0.5, haste: 25 }, text: "", vals: {} },
  }, runes: {}, shards: {},
};
const build = (o: object = {}) => ({ champ: CHAMP, level: 1, items: [], runes: [], shards: [], opt: {}, ...o });
const stats = (o: object = {}) => E.computeStats(build(o), made);
const fight = (actions: string[], o: any = {}) => E.simulate({ build: build(o.build), data: o.data ?? made, target: E.plainTarget({ hp: 10000, armor: 100, mr: 50, ...o.target }), actions, ranks: { Q: 1 }, crits: o.crits ?? "average", parts: o.parts ?? {}, onHit: o.onHit ?? {}, stacks: {} });

describe("stats", () => {
  it("grow unevenly, reaching the full amount at 18", () => {
    expect(E.grow(600, 100, 1)).toBe(600);
    expect(E.grow(600, 100, 2)).toBeCloseTo(672, 6);
    expect(E.grow(600, 100, 18)).toBeCloseTo(2300, 6);
    expect(stats({ level: 18 }).armor.total).toBeCloseTo(98, 6);
  });
  it("attack speed adds to the base through the ratio", () => {
    expect(stats().as.total).toBe(0.6);
    expect(stats({ items: [5] }).as.total).toBeCloseTo(0.9, 6);
    expect(stats({ level: 18, items: [5] }).as.total).toBeCloseTo(0.6 + 0.6 * (0.5 + 0.34), 6);
  });
  it("percent penetration multiplies, haste shortens", () => {
    expect(stats({ items: [3, 4] }).armorPen.total).toBeCloseTo(0.44, 6);
    expect(E.cooldown(10, stats({ items: [5] }).haste.total)).toBe(8);
  });
  it("adds extra stats by hand, before what depends on them", () => {
    const s = stats({ extra: { ad: 25, as: 0.5, hp: 100, crit: 0.1 } });
    expect(s.ad).toEqual({ total: 85, base: 60, bonus: 25 });
    expect([s.as.total, s.hp.total, s.crit.total]).toEqual([expect.closeTo(0.9, 6), 700, 0.1]);
    const rabadon = E.computeStats(build({ items: [3089], extra: { ap: 100 } }), data);
    expect(rabadon.ap.total).toBeCloseTo((items[3089].stats.ap + 100) * (1 + items[3089].vals.APAmp), 6);
  });
  it("splits base and bonus", () => expect(stats({ items: [1] }).ad).toEqual({ total: 100, base: 60, bonus: 40 }));
});

describe("resistances", () => {
  it("apply in the game's order", () => {
    expect(E.effectiveResist(100)).toBe(100);
    expect(E.effectiveResist(100, { flatCut: 20, cut: 0.25, pen: 0.5, flatPen: 10 })).toBe(20); // 80 → 60 → 30 → 20
    expect(E.effectiveResist(15, { flatPen: 30 })).toBe(0); // penetration doesn't go below zero
    expect(E.effectiveResist(10, { flatCut: 30, pen: 0.5, flatPen: 5 })).toBe(-20); // reduction does
  });
  it("reduce damage", () => {
    expect(E.mitigation(100)).toBe(0.5);
    expect(E.mitigation(0)).toBe(1);
    expect(E.mitigation(-100)).toBe(1.5);
  });
});

describe("a fight", () => {
  it("attacks", () => {
    expect(fight(["A"]).total).toBeCloseTo(30, 6); // 60 AD into 100 armor
    expect(fight(["A", "A"], { build: { items: [1] } }).total).toBeCloseTo(100, 6);
  });
  it("crits on average, never or always", () => {
    const b = { items: [2] };
    expect(fight(["A"], { build: b }).total).toBeCloseTo(45, 6);
    expect(fight(["A"], { build: b, crits: "never" }).total).toBeCloseTo(30, 6);
    expect(fight(["A"], { build: b, crits: "always" }).total).toBeCloseTo(60, 6);
  });
  it("penetrates", () => expect(fight(["A"], { build: { items: [3] } }).total).toBeCloseTo(60 * (100 / (100 + 100 * 0.7 - 10)), 6));
  it("takes reductions on the target and changed damage into account", () => {
    const f = (o: object) => E.simulate({ build: build(), data: made, target: E.plainTarget({ hp: 10000, armor: 100, mr: 50 }), actions: ["A"], ranks: {}, parts: {}, onHit: {}, stacks: {}, ...o });
    expect(f({ reduce: { armor: 0.5 } }).total).toBeCloseTo(40, 6);
    expect(f({ reduce: { armorFlat: 100 } }).total).toBeCloseTo(60, 6);
    expect(f({ reduce: { mr: 0.5 } }).total).toBeCloseTo(30, 6);
    expect(f({ amps: [0.1, -0.2] }).total).toBeCloseTo(30 * 1.1 * 0.8, 6);
    expect(f({ reduce: { armor: 0.5 } }).resists.armor).toBeCloseTo(50, 6);
  });
  it("casts with parts, counts them and adds on-hit damage", () => {
    const part = (type: string, e: any, o: object = {}) => ({ type, terms: [{ e, scale: 1, of: null }], on: "cast", times: 1, dot: 0, ...o });
    const parts = { Q: [part("magic", ["rank", 100, 200]), part("true", 10, { times: 3 }), part("heal", 50), part("physical", 20, { on: "attack" })] };
    const r = fight(["Q"], { parts });
    expect(r.byType).toEqual({ physical: 0, magic: 100 * E.mitigation(50), true: 30 });
    expect(r.heals[0].amount).toBe(50);
    expect(fight(["A"], { parts }).byType.physical).toBeCloseTo(40, 6);
    expect(fight(["Q"], { parts, onHit: { Q: true } }).byType.physical).toBeCloseTo(10, 6);
  });
  it("a part can take the place of the normal attack damage", () => {
    const part = (o: object = {}) => ({ Q: [{ type: "physical", on: "instead", times: 1, terms: [{ e: ["stat", "ad", "total", 1.1], scale: 1, of: null }], ...o }] });
    expect(fight(["A"], { parts: part() }).total).toBeCloseTo(33, 6); // 60 AD x 1.1, 100 armor
    expect(fight(["A"], { parts: part({ times: 0 }) }).total).toBeCloseTo(30, 6);
    expect(fight(["Q"], { parts: part() }).total).toBe(0);
    expect(fight(["A"], { parts: part({ type: "magic" }) }).byType).toEqual({ physical: 0, magic: expect.closeTo(44, 6), true: 0 });
    expect(fight(["A"], { parts: part(), crits: "always" }).total).toBeCloseTo(66, 6);
    expect(fight(["A"], { parts: part({ type: "heal" }) }).total).toBeCloseTo(30, 6);
  });
  it("an attack that counts as an ability doesn't crit, and applies on-hit damage only when set to", () => {
    const parts = { Q: [{ type: "magic", on: "instead", spell: 1, times: 1, terms: [{ e: 90, scale: 1, of: null }] }], W: [{ type: "true", on: "attack", times: 1, terms: [{ e: 7, scale: 1, of: null }] }] };
    expect(fight(["A"], { parts, crits: "always", build: { items: [2] } }).byType).toEqual({ physical: 0, magic: expect.closeTo(60, 6), true: 0 });
    expect(fight(["A"], { parts, onHit: { Q: true } }).byType.true).toBe(7);
  });
  it("adds up several parts in place of an attack, with their own count on a critical strike", () => {
    const bullet = (e: number, times: number, crit: number) => ({ type: "physical", on: "instead", times, critTimes: crit, critMult: 0.5, terms: [{ e, scale: 1, of: null }] });
    const parts = { P: [bullet(60, 1, 1), bullet(20, 3, 5)] };
    expect(fight(["A"], { parts }).hits[0].raw).toBeCloseTo(120, 6);
    expect(fight(["A"], { parts, crits: "always" }).hits[0].raw).toBeCloseTo(160 * 1.5, 6); // half of the 100% bonus
    expect(fight(["A"], { parts, build: { items: [2] } }).hits[0].raw).toBeCloseTo((120 + 240) / 2, 6); // 50% crit chance
  });
  it("counts charged attacks only after a cast, and once-only ones once", () => {
    const hit = (o: object) => ({ type: "true", on: "attack", times: 1, terms: [{ e: 5, scale: 1, of: null }], ...o });
    const n = (parts: object, actions: string[]) => fight(actions, { parts }).hits.filter((h: any) => h.type === "true").length;
    expect(n({ P: [hit({ once: 1 })] }, ["A", "A", "A"])).toBe(1);
    expect(n({ P: [hit({ after: 1 })] }, ["A", "Q", "A", "A"])).toBe(1);
    expect(n({ P: [hit({ after: 2 })] }, ["Q", "A", "A", "A"])).toBe(2);
    expect(n({ P: [hit({ after: 1, max: 2 })] }, ["Q", "Q", "Q", "A", "A", "A"])).toBe(2);
    expect(n({ Q: [hit({ after: 1 })] }, ["W", "A", "Q", "A"])).toBe(1); // only its own cast
  });
  it("piles a marked part up per hit, starting over once the mark ends (Bel'Veth R)", () => {
    const parts = { R: [{ type: "true", on: "attack", times: 1, pile: 5, terms: [{ e: 4, scale: 1, of: null }] }] };
    const trues = (actions: string[]) => fight(actions, { parts }).hits.filter((h: any) => h.type === "true").map((h: any) => h.raw);
    expect(trues(["A", "A", "A"])).toEqual([4, 8, 12]); // 1, 2, 3 times
    expect(trues(["A", "A", "wait6", "A", "A"])).toEqual([4, 8, 4, 8]); // the 5 s mark ran out
    expect(trues(["A", "wait3", "A", "wait3", "A"])).toEqual([4, 8, 12]); // each hit refreshes it (a swing is 1.67 s)
  });
  it("lets an ability apply on-hit effects at a share, a pile dealt as it stands (Bel'Veth Q and E)", () => {
    const R = [{ type: "true", on: "attack", times: 1, pile: 5, terms: [{ e: 4, scale: 1, of: null }] }];
    const Q = [{ type: "magic", on: "cast", times: 1, terms: [{ e: 100, scale: 1, of: null }] }];
    const trues = (onHit: object, parts: object = { R, Q }) => fight(["A", "A", "Q", "A"], { parts, onHit }).hits.filter((h: any) => h.type === "true").map((h: any) => h.raw);
    expect(trues({ Q: true })).toEqual([4, 8, 12, 16]); // a full on-hit adds to the pile
    expect(trues({ Q: { share: 1, stack: false } })).toEqual([4, 8, 8, 12]); // deals the pile so far, adds nothing
    expect(trues({})).toEqual([4, 8, 12]);
    // 12% growing to 24% with missing health: Q's 5000 true damage leaves half, so 18% of 100
    const big = { R: [{ ...R[0], terms: [{ e: 100, scale: 1, of: null }] }], Q: [{ ...Q[0], type: "true", terms: [{ e: 5000, scale: 1, of: null }] }] };
    const r = fight(["Q"], { parts: big, onHit: { Q: { share: 0.12, grow: 1, stack: false } }, target: { hp: 10000 } });
    expect(r.hits.map((h: any) => h.raw)).toEqual([5000, expect.closeTo(18, 6)]);
  });
  it("spreads a held ability's strikes' on-hit effects over its ticks (Bel'Veth E: 6 strikes at 12%)", () => {
    const parts = { E: [{ type: "physical", on: "cast", times: 6, terms: [{ e: 1, scale: 1, of: null }] }], R: [{ type: "true", on: "attack", times: 1, pile: 5, terms: [{ e: 100, scale: 1, of: null }] }] };
    const run = (onHit: object) => E.simulate({ build: build(), data: made, target: { ...E.plainTarget({ hp: 1e9, armor: 0, mr: 0 }), kind: "champion" }, actions: [], fight: { seconds: 1, attack: false, casts: [{ key: "E", cd: 100, held: { over: 1 } }] }, ranks: { E: 1 }, crits: "average", parts, onHit, stacks: {} }).hits.filter((h: any) => h.type === "true");
    const strikes = run({ E: { share: 0.12, strikes: true, stack: false } });
    expect(strikes.length).toBe(4); // a quarter-second tick each
    expect(strikes.reduce((n: number, h: any) => n + h.raw, 0)).toBeCloseTo(6 * 0.12 * 100, 6);
    expect(run({ E: true }).map((h: any) => h.raw)).toEqual([100]); // without strikes: once, with the first damage
  });
  it("stops at zero health", () => expect(fight(["A", "A"], { target: { hp: 40 } }).left).toBe(0));
  it("takes missing health as it is at the time", () => {
    const parts = { Q: [{ type: "true", terms: [{ e: 0.1, scale: 1, of: "missingHp" }], on: "cast", times: 1, dot: 0 }] };
    const r = fight(["Q", "A", "Q"], { parts, target: { hp: 100, armor: 0 } });
    expect(r.hits.map((h: any) => h.raw)).toEqual([60, 6]);
  });
});

describe("a fight on a clock", () => {
  const clock = (o: any = {}) => E.simulate({ build: build(o.build), data: o.data ?? made, target: { ...E.plainTarget({ hp: 1000, armor: 0, mr: 0, ...o.target }), kind: "champion" }, actions: [], fight: { seconds: 60, attack: true, casts: [], ...o.fight }, ranks: { Q: 1 }, crits: "average", parts: o.parts ?? {}, onHit: {}, stacks: {} });
  const Q = { Q: [{ type: "magic", on: "cast", times: 1, terms: [{ e: 100, scale: 1, of: null }] }] };
  it("attacks at attack speed until the target is dead", () => {
    const r = clock(); // 60 AD, 0.6 attacks a second: the 17th attack kills
    expect(r.hits.length).toBe(17);
    expect(r.died).toBeCloseTo(16 / 0.6, 6);
    expect(clock({ target: { hp: 60 } }).died).toBe(0);
  });
  it("stops when the time is up", () => {
    const r = clock({ target: { hp: 1e6 } });
    expect(r.died).toBe(undefined);
    expect(r.hits.length).toBe(36); // at 0, 1.67, ... 58.3 s
  });
  it("casts whenever the cooldown allows, shortened by haste, or as set by hand", () => {
    const casts = (c: object, b: object = {}) => clock({ build: b, target: { hp: 1e6 }, parts: Q, fight: { attack: false, casts: [{ key: "Q", cd: 10, ...c }] } }).hits.map((h: any) => h.t);
    expect(casts({})).toEqual([0, 10, 20, 30, 40, 50].map((t) => expect.closeTo(t, 6)));
    expect(casts({}, { items: [5] }).slice(0, 3)).toEqual([0, 8, 16].map((t) => expect.closeTo(t, 6)));
    expect(casts({ cd: 30, fixed: true }, { items: [5] })).toEqual([0, 30].map((t) => expect.closeTo(t, 6)));
  });
  it("casts between attacks without losing any", () => {
    const r = clock({ target: { hp: 1e6 }, parts: Q, fight: { casts: [{ key: "Q", cd: 10 }] } });
    expect(r.hits.filter((h: any) => h.kind === "attack").length).toBeGreaterThanOrEqual(35);
    expect(r.hits.filter((h: any) => h.kind === "ability").length).toBe(6);
  });
  it("spreads a held ability's damage, without attacks meanwhile", () => {
    const r = clock({ target: { hp: 1e6 }, parts: Q, fight: { seconds: 6, casts: [{ key: "Q", cd: 100, held: { over: 2 } }] } });
    const q = r.hits.filter((h: any) => h.kind === "ability"), a = r.hits.filter((h: any) => h.kind === "attack");
    expect(q.length).toBe(8);
    expect(q.reduce((n: number, h: any) => n + h.raw, 0)).toBeCloseTo(100, 6);
    expect(q[7].t).toBeCloseTo(1.75, 6);
    expect(a[0].t).toBeCloseTo(2, 6);
    expect(q.filter((h: any) => h.first).length).toBe(1);
  });
  it("ends a held ability when the target dies or the time is up", () => {
    const go = (hp: number, seconds: number) => clock({ target: { hp }, parts: Q, fight: { seconds, attack: false, casts: [{ key: "Q", cd: 100, held: { over: 2 } }] } });
    expect(go(50, 60).died).toBeCloseTo(0.75, 6); // the fourth of eight
    expect(go(1e6, 1).total).toBeCloseTo(50, 6);
  });
  it("waits for an ability that is channelled first", () => {
    const go = (seconds: number) => clock({ target: { hp: 1e6 }, parts: Q, fight: { seconds, attack: false, casts: [{ key: "Q", cd: 100, held: { before: 3 } }] } }).hits;
    expect(go(60).map((h: any) => h.t)).toEqual([3]);
    expect(go(2)).toEqual([]);
  });
  it("knows how long each held ability takes", () => { // Kayn's R is the soonest he can come out, from the wiki
    for (const [id, slots] of Object.entries(HELD as Record<string, any>)) {
      const c = JSON.parse(readFileSync(new URL(`../public/data/champions/${id}.json`, import.meta.url), "utf8"));
      for (const slot of Object.keys(slots)) {
        const a = c.abilities.find((x: any) => x.slot === slot && !x.alt), v: any = Object.values(slots[slot])[0];
        const seconds = Object.values(E.heldFor(a, slots, 1) ?? {})[0] as number;
        expect(seconds, `${id} ${slot}`).toBeGreaterThan(0);
        expect(seconds, `${id} ${slot}`).toBeLessThan(6);
        if (typeof v === "number" && id !== "Kayn") expect(a.text, `${id} ${slot}`).toMatch(new RegExp(`\\b${v} seconds?\\b`));
      }
    }
    expect(E.heldFor({ slot: "R", nums: { d: { e: ["rank", 1, 2, 3] } } }, { R: { over: "d" } }, 2)).toEqual({ over: 2 });
    expect(E.heldFor({ slot: "Q" }, { R: { over: 1 } }, 2)).toBe(undefined);
  });
  it("does nothing without attacks or abilities", () => expect(clock({ fight: { attack: false } }).total).toBe(0));
  const real = (items: number[], o: any = {}) => clock({ data, build: { items }, target: { hp: 1e6, ...o.target }, parts: Q, fight: { attack: false, casts: [{ key: "Q", cd: 20 }], seconds: 20, ...o.fight } });
  const sum = (r: any, name: string) => r.hits.filter((h: any) => h.label === name).reduce((n: number, h: any) => n + h.raw, 0);
  it("burns for as long as the burn lasts, once per second of it", () => {
    const { name, vals } = items[6653];
    expect(sum(real([6653]), name)).toBeCloseTo(vals.BurnPercentHealthDamage * 1e6 * vals.BurnDuration, 3);
  });
  it("immolates all the time, whatever is set for combos", () => {
    const { name } = items[3068];
    const at = (seconds: number) => sum(real([3068], { fight: { casts: [], seconds } }), name);
    expect(at(10)).toBeGreaterThan(0);
    expect(at(20)).toBeCloseTo(at(10) * 2, 6);
  });
  it("executes", () => {
    const r = real([6676], { target: { hp: 10000 }, fight: { casts: [], attack: true, seconds: 300 } });
    expect(r.hits[r.hits.length - 1].label).toContain("execute");
    expect(r.died).toBeDefined();
  });
});

describe("a combo's burn", () => {
  it("doesn't burn through a wait after it ran out", () => {
    const { name, vals } = items[6653];
    const Q = { Q: [{ type: "magic", on: "cast", times: 1, terms: [{ e: 100, scale: 1, of: null }] }] };
    const r = fight(["Q", "wait20", "Q"], { data, build: { items: [6653] }, parts: Q });
    const raw = r.hits.filter((h: any) => h.label === name).reduce((n: number, h: any) => n + h.raw, 0);
    expect(raw).toBeCloseTo(vals.BurnPercentHealthDamage * 10000 * vals.BurnDuration * 2, 3);
  });
});

describe("formulas", () => {
  const x = { rank: 2, level: 9, me: { ap: { total: 200, base: 0, bonus: 200 }, ad: { total: 150, base: 100, bonus: 50 }, haste: { total: 25 }, mana: { total: 1000, base: 400, bonus: 600 } }, target: { hp: { total: 2000 } }, melee: true, stacks: { souls: 30 }, buffs: {}, epics: 3 };
  for (const [name, e, value, txt] of [
    ["ranks and ratios", ["+", ["rank", 40, 65, 90], ["stat", "ap", "total", 0.45]], 155, "40/65/90 (+45% AP)"],
    ["bonus stats", ["stat", "ad", "bonus", 1.2], 60, "+120% bonus AD"],
    ["levels", ["lerp", 10, 180, 0], 90, "10–180"],
    ["multiplied", ["*", 2, ["+", 10, ["stat", "ap", "total", 0.1]]], 60, "20 (+20% AP)"],
    ["stacks", ["+", 5, ["stacks", "souls", 2]], 65, "5 (+2 per stack)"],
    ["limits", ["clamp", null, 100, ["stat", "ap", "total", 1]], 100, "+100% AP, at most 100"],
    ["melee or ranged", ["if", "melee", "", 10, 5], 10, "10 melee / 5 ranged"],
    ["steps", ["level", 10, 2, [6, 5, null]], 10 + 2 * 4 + 5 * 4, null],
  ] as [string, any, number, string | null][]) it(name, () => {
    expect(E.evaluate(e, x)).toBeCloseTo(value, 6);
    if (txt) expect(E.formulaText(e)).toBe(txt);
  });
});

describe("reading ability texts", () => {
  const parts = (text: string, nums: object = {}) => E.partsOf({ slot: "Q", text, nums: { d: { e: ["rank", 50, 100] }, m: { e: 200 }, p: { e: 0.08, pct: 1 }, ...nums } });
  it("finds types, health shares and times", () => {
    expect(parts("Deals <physicalDamage>@d@ physical damage</physicalDamage>.")).toMatchObject([{ type: "physical", on: "cast", times: 1 }]);
    expect(parts("Deals <magicDamage>@p@ max Health magic damage</magicDamage>.")[0].terms[0]).toMatchObject({ of: "hp", scale: 1 });
    expect(parts("Deals <magicDamage>@d@ magic damage</magicDamage> per second for 4 seconds.")[0].times).toBe(4);
    expect(parts("Attacks deal an additional <magicDamage>@d@ magic damage</magicDamage> <OnHit>On-Hit</OnHit>.")).toMatchObject([{ on: "attack", times: 1 }]);
  });
  it("leaves out stronger versions of the same damage, but offers them", () => {
    expect(parts("Deals <magicDamage>@d@ magic damage</magicDamage>, increased up to <magicDamage>@m@ magic damage</magicDamage>.").map((p: any) => p.times)).toEqual([1, 0]);
    const range = parts("Deals <magicDamage>@d@ to @m@ magic damage</magicDamage>.");
    expect(range.map((p: any) => [p.times, p.terms[0].e])).toEqual([[1, ["rank", 50, 100]], [0, 200]]);
  });
  it("keeps a following sentence about minions or forms apart", () => {
    expect(parts("Deals <magicDamage>@d@ magic damage</magicDamage>. Damage to minions is reduced to <magicDamage>@m@ magic damage</magicDamage>.").map((p: any) => p.times)).toEqual([1, 0]);
    expect(parts("Deals <magicDamage>@d@ magic damage</magicDamage> to minions.").map((p: any) => p.times)).toEqual([0]);
  });
  it("leaves out what replaces the damage in another form", () => {
    expect(parts("Deals <physicalDamage>@d@ physical damage</physicalDamage>.<br><br>Max Ferocity: Deals <physicalDamage>@m@ physical damage</physicalDamage> and Roots.").map((p: any) => p.times)).toEqual([1, 0]);
    expect(parts("Deals <physicalDamage>@d@ physical damage</physicalDamage>.<br><br>When empowered, she deals <physicalDamage>@m@ physical damage</physicalDamage> to everyone she passes through instead.").map((p: any) => p.times)).toEqual([1, 0]);
    expect(parts("Deals <physicalDamage>@d@ physical damage</physicalDamage>. Maximum Damage: <physicalDamage>@m@ physical damage</physicalDamage>").map((p: any) => p.times)).toEqual([1, 0]);
  });
  it("doesn't take the next attack, or attack speed, for every attack", () => {
    expect(parts("Dashes and empowers his next Attack to have bonus range, teleport him to his target, and deal an additional <magicDamage>@d@ magic damage</magicDamage>.")).toMatchObject([{ on: "cast", times: 1 }]);
    expect(parts("Upon landing, she gains @m@% Attack Speed for 5 seconds, deals <physicalDamage>@d@ physical damage</physicalDamage> to nearby enemies.")).toMatchObject([{ on: "cast", times: 1 }]);
  });
  it("offers the upper end of a range, and reads each second and hyphenated health", () => {
    expect(parts("Deals between <magicDamage>@d@</magicDamage> and <magicDamage>@m@ magic damage</magicDamage> based on charge time.", { m: { e: ["stat", "ap", "total", 1] } }).map((p: any) => p.times)).toEqual([1, 0]);
    // Both ends in one tag (Sion Q and R, Vi Q, Veigar R): the lower one counts, the upper one is offered, not added.
    const one = parts("Dealing between <physicalDamage>@d@ and @m@ physical damage</physicalDamage> based on charge time.");
    expect(one.map((p: any) => [p.times, p.terms.length, p.terms[0].e])).toEqual([[1, 1, ["rank", 50, 100]], [0, 1, 200]]);
    // "and" without "between" still adds up (two numbers of one hit).
    expect(parts("Deals <physicalDamage>@d@ and @m@ physical damage</physicalDamage>.")[0].terms.length).toBe(2);
    expect(parts("Deals <magicDamage>@d@ magic damage</magicDamage> each second for up to 4 seconds.")[0].times).toBe(4);
    expect(parts("Deals <trueDamage>@d@ + @p@ missing-Health true damage</trueDamage>.")[0].terms[1]).toMatchObject({ of: "missingHp" });
  });
  it("skips shares without damage", () => expect(parts("Gain <physicalDamage>@d@ Attack Damage</physicalDamage>.")).toEqual([]));
});

it("ranks up like a player would", () => {
  const ab = [{ slot: "Q", ranks: 5 }, { slot: "W", ranks: 5 }, { slot: "E", ranks: 5 }, { slot: "R", ranks: 3 }];
  expect(ranksAt(1, "QEW", ab)).toEqual({ Q: 1, W: 0, E: 0, R: 0 });
  expect(ranksAt(3, "QEW", ab)).toEqual({ Q: 1, W: 1, E: 1, R: 0 });
  expect(ranksAt(9, "QEW", ab)).toEqual({ Q: 5, W: 1, E: 2, R: 1 });
  expect(ranksAt(18, "QEW", ab)).toEqual({ Q: 5, W: 5, E: 5, R: 3 });
});

it("lets the page override a part's own rule for which attacks count", () => {
  const part = { type: "magic", on: "attack", times: 1, after: 2, max: 2 };
  expect(changed(part)).toMatchObject({ on: "attack", after: 2, rule: "attack" });
  expect(changed(part, { times: 3 })).toMatchObject({ on: "attack", after: 2, times: 3 });
  expect(changed(part, { on: "all" })).toMatchObject({ on: "attack", after: 0, all: true });
  expect(changed(part, { on: "cast" })).toMatchObject({ on: "cast", after: 0 });
  expect(changed({ ...part, on: "instead" }, { on: "attack" })).toMatchObject({ on: "attack", after: 0 });
  expect([{ every: 3 }, { once: 1 }, { after: 1 }, { after: 3, every: 3 }, {}].map(attackRule)).toEqual(["per 3rd attack", "per attack, once", "attack after a cast", "3 attacks after each cast, 3rd one", "per attack"]);
});

describe("effects", () => {
  const one = (id: number, actions: string[], o: any = {}) => fight(actions, { data, ...o, build: { level: 10, ...(items[id] && !o.rune ? { items: [id] } : { runes: [id] }), ...o.build } });
  const part = { type: "magic", terms: [{ e: 200, scale: 1, of: null }], on: "cast", times: 1, dot: 0 };
  const labels = (r: any) => new Set(r.hits.map((h: any) => h.label));

  it("applies on-hit effects twice with Guinsoo's every third attack while fully stacked", () => {
    const hits = (n: number, o: object = {}) => one(3124, Array(n).fill("A"), o).hits.filter((h: any) => h.label === items[3124].name).length;
    expect(items[3124].vals.MaxStacks).toBe(4);
    expect([4, 6, 7, 10].map((n) => hits(n))).toEqual([4, 6, 8, 12]); // full after the 4th, so the 7th and 10th
    expect(one(3124, ["A", "A", "A"], { build: { opt: { "i3124.n": 4 } } }).hits.filter((h: any) => h.label === items[3124].name).length).toBe(4);
  });
  it("applies them again after Dusk and Dawn's attack, but not what one attack does once", () => {
    const parts = { Q: [part], W: [{ ...part, on: "attack", times: 1 }], E: [{ ...part, on: "attack", times: 1, after: 1 }] };
    const r = one(2510, ["E", "Q", "A", "A"], { parts, build: { opt: {} } });
    expect(["W", "E"].map((s) => r.hits.filter((h: any) => h.slot === s && h.kind === "onhit").length)).toEqual([3, 1]);
  });
  it("Zeke's storm follows the ultimate and Spirit Visage strengthens heals", () => {
    const storm = (actions: string[], o: any = {}) => one(3050, actions, { parts: {}, ranks: { R: 1 }, ...o }).hits.filter((h: any) => h.label === items[3050].name).reduce((n: number, h: any) => n + h.raw, 0);
    const champ = { target: { kind: "champion" } }, full = items[3050].vals.DamagePerSecond * items[3050].vals.Duration;
    expect(storm(["R"], champ)).toBeCloseTo(full, 6);
    expect(storm(["R", "A", "R"], champ)).toBeCloseTo(full, 6); // 45 seconds between two
    expect(storm(["A"], champ)).toBe(0);
    expect(storm(["R"], { target: { kind: "camp" } })).toBe(0);
    expect(storm(["R"], { ...champ, build: { opt: { "i3050.sec": 2 } } })).toBeCloseTo(items[3050].vals.DamagePerSecond * 2, 6);
    const heals = (opt: object) => one(3065, ["Q"], { parts: { Q: [{ ...part, type: "heal" }, { ...part, type: "shield" }] }, build: { opt } });
    expect([heals({}).heals[0].amount, heals({}).shields[0].amount, heals({ "i3065.self": 0 }).heals[0].amount]).toEqual([250, 250, 200]);
  });
  it("Spellblade empowers one attack after an ability", () => {
    const r = one(3078, ["Q", "A", "A"], { parts: { Q: [part] } });
    expect(r.hits.filter((h: any) => h.label === items[3078].name).length).toBe(1);
  });
  it("Spear of Shojin makes abilities stronger as it builds up, and leaves attacks alone", () => {
    const r = one(3161, ["Q", "Q", "A"], { parts: { Q: [part] } });
    expect(r.hits[1].amp).toBeGreaterThan(r.hits[0].amp);
    expect(r.hits[2].amp).toBe(1);
  });
  it("Black Cleaver cuts armor with every physical hit", () => {
    const d = one(3071, ["A", "A", "A"]).hits.map((h: any) => h.dealt);
    expect(d[1]).toBeGreaterThan(d[0]);
    expect(d[2]).toBeGreaterThan(d[1]);
  });
  it("Blade of the Ruined King shrinks as the target's health does, and is capped on monsters", () => {
    const f = (t: object, n = 1) => one(3153, Array(n).fill("A"), { target: t }).hits.filter((h: any) => h.kind === "onhit").map((h: any) => h.raw);
    const [a, b] = f({ hp: 2000 }, 2);
    expect(b).toBeLessThan(a);
    expect(f({ hp: 100000, kind: "epic" })[0]).toBe(items[3153].vals.MonsterDamageCap);
  });
  it("Kraken Slayer hits every third time", () => {
    const at = (n: number) => labels(one(6672, Array(n).fill("A"))).has(items[6672].name);
    expect([at(2), at(3)]).toEqual([false, true]);
  });
  it("The Collector finishes off only champions with little health left", () => {
    const low = (kind: string) => E.simulate({ build: build({ items: [6676] }), data, target: E.plainTarget({ hp: 5000, armor: 0, mr: 0, kind }, 5), actions: ["A"], ranks: {}, parts: {}, onHit: {}, stacks: {} }).left;
    expect(low("champion")).toBe(0);
    expect(low("epic")).toBeGreaterThan(0);
  });
  it("Conqueror builds up and makes damage rise", () => {
    const r = one(8010, Array(8).fill("A"), { rune: true }).hits.map((h: any) => h.raw);
    expect(r[7]).toBeGreaterThan(r[0]);
  });
  it("Electrocute needs three hits, and champions", () => {
    const has = (n: number, target = {}) => labels(one(8112, Array(n).fill("A"), { rune: true, target })).has("Electrocute");
    expect([has(2), has(3), has(3, { kind: "epic" })]).toEqual([false, true, false]);
  });
  it("Rabadon's multiplies ability power", () => {
    expect(E.computeStats(build({ items: [3089] }), data).ap.total).toBeCloseTo(items[3089].stats.ap * (1 + items[3089].vals.APAmp), 6);
  });
});

describe("the game data", () => {
  const champs = readdirSync("public/data/champions").map((f) => read(`champions/${f.slice(0, -5)}`));
  /** Where a value has a number that isn't one. */
  const deep = (v: any, path = ""): string[] => (typeof v === "number" ? (Number.isFinite(v) ? [] : [path]) : v && typeof v === "object" ? Object.entries(v).flatMap(([k, y]) => deep(y, `${path}.${k}`)) : []);

  it("gives every champion working stats, texts, parts and combos", () => {
    for (const c of champs) {
      const abilities = keyed(c);
      for (const level of [1, 18]) {
        const b = { champ: c, level, items: [], runes: [], shards: [5008, 5008, 5011], opt: {} };
        const me = E.computeStats(b, data);
        expect(deep(me), c.id).toEqual([]);
        for (const a of abilities) for (const html of [abilityText(a, null), abilityText(a, { rank: 1, level, me, target: me, melee: me.melee, stacks: {} })]) expect(html, `${c.id} ${a.key}`).not.toMatch(/NaN|undefined|Infinity|\[object|@\w+@/);
        const parts = Object.fromEntries(abilities.map((a: any) => [a.key, E.partsOf(a, LABELS[c.id])]));
        const r = E.simulate({ build: b, data, target: { ...me, kind: "champion", name: "x" }, actions: ["A", ...abilities.map((a: any) => a.key), "A"], ranks: Object.fromEntries(abilities.map((a: any) => [a.key, 1])), parts, onHit: {}, stacks: {} });
        expect(deep({ total: r.total, h: r.heals, s: r.shields }), c.id).toEqual([]);
        expect(r.total, c.id).toBeGreaterThan(0);
        expect(r.hits.filter((h: any) => h.raw > 5000).map((h: any) => `${c.id} ${h.slot} ${h.raw}`)).toEqual([]); // level 18, no items: nothing hits that hard
      }
    }
  });
  it("has numbers for every ability that mentions damage it deals", () => {
    // Texts without any number come from Data Dragon, when the game's own text couldn't be read.
    expect(champs.flatMap((c: any) => c.abilities.filter((a: any) => a.slot !== "P" && !Object.keys(a.nums).length && /damage|shield|heal/i.test(a.text)).map((a: any) => `${c.id} ${a.slot}`))).toEqual([]);
  });
  it("plays well-known attacks and combos as labelled", () => {
    const play = (id: string, actions: string[], o: any = {}) => {
      const c = champs.find((y) => y.id === id), abilities = keyed(c);
      const parts = Object.fromEntries(abilities.map((a: any) => [a.key, E.partsOf(a, LABELS[id])]));
      return E.simulate({ build: { champ: c, level: 18, items: [], runes: [], shards: [], opt: {} }, data, target: E.plainTarget({ hp: 100000, armor: 0, mr: 0, kind: "champion" }), actions, ranks: Object.fromEntries(abilities.map((a: any) => [a.key, 1])), crits: o.crits ?? "never", parts, onHit: {}, stacks: {} });
    };
    const ad = (id: string) => E.computeStats({ champ: champs.find((y) => y.id === id), level: 18, items: [], runes: [], shards: [], opt: {} }, data).ad.total;
    expect(play("Graves", ["A"]).total / ad("Graves")).toBeCloseTo(2, 1); // all four bullets: 100% and 3 x 33%
    expect(play("Ashe", ["A"]).total).toBeCloseTo(ad("Ashe"), 6);
    expect(play("Azir", ["A"], { crits: "always" }).byType.physical).toBe(0);
    expect(play("Sion", ["A"]).total).toBeCloseTo(ad("Sion"), 6); // not reanimated
    expect(play("Talon", ["A", "A"]).hits.length).toBe(3);
    expect(play("Lux", ["A", "Q", "A", "A"]).hits.filter((h: any) => h.slot === "P").length).toBe(1);
    expect(play("Sylas", ["A", "Q", "A", "A"]).hits.filter((h: any) => h.kind === "attack").map((h: any) => h.type)).toEqual(["physical", "magic", "physical"]);
    // Stacks put on the target earlier in the combo.
    const slot = (id: string, s: string, actions: string[], type?: string) => play(id, actions).hits.filter((h: any) => h.slot === s && (!type || h.type === type));
    const sum = (...a: Parameters<typeof slot>) => slot(...a).reduce((n: number, h: any) => n + h.raw, 0);
    const spear = 7 + 0.2 * ad("Kalista");
    for (const [combo, n] of [["E", 0], ["AE", 0], ["AAAE", 2], ["AQAE", 2], ["AAAEE", 2]] as [string, number][]) {
      const all = sum("Kalista", "E", [...combo]), casts = combo.split("E").length - 1;
      expect(all - casts * (5 + 0.7 * ad("Kalista")), combo).toBeCloseTo(n * spear, 6);
    }
    expect(slot("Kalista", "E", ["A", "A", "wait5", "E"]).length).toBe(1); // the spears are gone
    for (const [n, stacks] of [[0, 0], [2, 2], [9, 6]]) expect(sum("Twitch", "E", [..."A".repeat(n), "E"]), `${n}`).toBeCloseTo(20 + stacks * 15, 6);
    expect(sum("Twitch", "E", ["A", "E", "E"])).toBeCloseTo(2 * 35, 6); // stays
    for (const [n, snips] of [[0, 1], [2, 3], [7, 5]]) expect(sum("Gwen", "Q", [..."A".repeat(n), "Q"]), `${n}`).toBeCloseTo(60 + snips * 10, 6);
    expect(sum("Gwen", "Q", ["A", "Q", "Q"])).toBeCloseTo(2 * 60 + 3 * 10, 6); // used up
    const plasma = slot("Kaisa", "P", [..."AAAAAAA"], "magic").map((h: any) => h.raw).filter((v: number) => v < 100);
    expect([0, 1, 2, 3, 4].map((i) => plasma[i])).toEqual([0, 1, 2, 3, 4].map((i) => expect.closeTo(30 + 8 * i, 6)));
    expect(slot("Riven", "P", [..."QAAAA"]).length).toBe(3); // one charge for each of the three
    expect(slot("Riven", "P", [..."WAAAA"]).length).toBe(1);
    expect(play("Khazix", ["W"]).hits.length).toBe(1); // the evolved form isn't a second hit
    expect(play("Khazix", ["E"]).hits.length).toBe(1);
    expect(play("Karma", ["Q"]).total).toBeGreaterThan(0);
    expect(play("Karma", ["W"]).hits.length).toBe(2);
    expect(play("Ezreal", ["R"]).total).toBeCloseTo(350, 6);
    expect(play("Warwick", ["R"]).byType.magic).toBeCloseTo(175, 0);
  });
  it("starts tables by level at level 1", () => {
    const at = (id: string, slot: string, level: number) => { const c = champs.find((y) => y.id === id), a = c.abilities.find((y: any) => y.slot === slot); return (n: string) => E.evaluate(a.nums[n].e, { rank: 1, level, me: { ad: { total: 100, base: 100, bonus: 0 } }, target: {}, melee: true }); };
    // Tables with a known rule: 8 + 6 per level, 20 + 10 per level (with AP), 5 per level (with bonus AD).
    const table = (id: string) => [...JSON.stringify(champs.find((y) => y.id === id)).matchAll(/\["levels",([^\]]*)\]/g)].map((m) => m[1].split(",").map(Number))[0];
    for (const [id, first, step] of [["Nautilus", 14, 6], ["Lux", 30, 10], ["Sett", 5, 5], ["Braum", 26, 10], ["Leona", 32, 7], ["Rengar", 50, 10]] as [string, number, number][]) expect([0, 17].map((i) => table(id)[i]), id).toEqual([first, first + 17 * step]);
    expect(at("Graves", "P", 1)("singlebulletdamage")).toBeCloseTo(70, 0);
    expect(at("Graves", "P", 18)("singlebulletdamage")).toBeCloseTo(100, 0);
    for (const c of champs) expect(JSON.stringify(c), c.id).not.toMatch(/\["levels",0,/);
  });
  describe("stat changes from abilities", () => {
    const own = (id: string, set: object, o: any = {}) => {
      const c = champs.find((y) => y.id === id), me = E.computeStats({ champ: c, level: o.level ?? 18, items: o.items ?? [], runes: [], shards: [], opt: {} }, data);
      return E.abilityBuffs(keyed(c), BUFFS[id], { Q: 5, W: 5, E: 5, R: 3, ...o.ranks }, set, { level: o.level ?? 18, me, target: {}, melee: true, stacks: {}, epics: 0 });
    };
    it("names numbers that exist, with sensible sizes", () => {
      for (const [id, slots] of Object.entries(BUFFS as Record<string, any>)) {
        const c = champs.find((y) => y.id === id);
        for (const [slot, l] of Object.entries<any>(slots)) for (const b of l) {
          const a = keyed(c).find((y: any) => y.key === slot) ?? keyed(c).find((y: any) => y.slot === slot && !y.alt);
          for (const token of [...Object.values(b.give ?? {}), ...Object.values(b.take ?? {}), ...(b.less ? [b.less] : [])]) if (typeof token !== "number") expect(a.nums[token as string], `${id} ${slot} ${token}`).toBeTruthy();
        }
        // A number set by hand (Jayce's Hyper Charge: to the attack speed cap) isn't read from the text.
        const hand = new Set(Object.entries<any>(slots).flatMap(([slot, l]) => l.flatMap((b: any, i: number) => (Object.values(b.give ?? {}).some((v) => typeof v === "number") ? [`${slot}${i}`] : []))));
        for (const level of [1, 18]) for (const { key, give, take, max } of own(id, {}, { level }).list) {
          // Per-stack attack speed (Bel'Veth's Lavender: 0.1% a stack at level 1) is small for each stack.
          for (const [k, v] of Object.entries<number>(give)) { if (hand.has(key)) continue; if (k === "as") { expect(v, `${id} ${key}`).toBeGreaterThan(max > 10 ? 0.0005 : 0.02); expect(v, `${id} ${key}`).toBeLessThan(1.6); } else { expect(v, `${id} ${key} ${k}`).toBeGreaterThanOrEqual(0); expect(v, `${id} ${key} ${k}`).toBeLessThan(k === "hp" ? 1000 : 250); } } // health is bigger (Bel'Veth's true form: 400 at R3)
          for (const [k, v] of Object.entries<number>(take)) { expect(v, `${id} ${key} ${k}`).toBeGreaterThan(0.05); expect(v, `${id} ${key} ${k}`).toBeLessThan(k.endsWith("Flat") ? 100 : 0.6); }
        }
      }
    });
    it("are off until ticked, except permanent ones, and need the ability", () => {
      expect(own("Nasus", {}).reduce.armor).toBe(0);
      expect(own("Nasus", { E0: 1 }).reduce.armor).toBeCloseTo(0.5, 6);
      expect(own("Nasus", { E0: 1 }, { ranks: { E: 0 } }).list).toEqual([]);
      expect(own("Nocturne", {}).extra.as).toBeCloseTo(0.5, 6);
      expect(own("Nocturne", { W1: 1 }).extra.as).toBeCloseTo(1, 6); // twice as much, not three times
      expect(own("Diana", { P1: 1 }).extra.as).toBeCloseTo(3 * 0.35, 6);
      expect(own("Ezreal", { P0: 9 }).extra.as).toBeCloseTo(0.5, 6);
      expect(own("Corki", { E0: 1 }).reduce).toMatchObject({ armorFlat: 20, mrFlat: 20 });
      const me = E.computeStats({ champ: champs.find((y) => y.id === "Aatrox"), level: 18, items: [], runes: [], shards: [], opt: {} }, data);
      expect(own("Aatrox", { R0: 1 }).extra.ad).toBeCloseTo(me.ad.total * 0.4, 6);
    });
  });
  it("has the labelled parts", () => {
    for (const [id, slots] of Object.entries(LABELS as Record<string, any>)) for (const [slot, l] of Object.entries<any>(slots)) {
      const a = keyed(champs.find((c) => c.id === id)).find((y: any) => y.key === slot);
      expect(E.partsOf(a).length, `${id} ${slot}`).toBeGreaterThan(Math.max(...Object.keys(l).map(Number)));
    }
  });
  it("counts parts by a number of the ability and grows them with missing health (Naafiri)", () => {
    const a = keyed(champs.find((c) => c.id === "Naafiri"));
    const parts = (k: string) => E.partsOf(a.find((y: any) => y.key === k), LABELS.Naafiri);
    const at = (level: number, missing = 0, bonus = 0) => ({ rank: 1, level, me: { ad: { total: 60 + bonus, base: 60, bonus } }, target: { hp: { total: 1000 }, missingHp: missing }, melee: true, buffs: {} });
    // Packmates: 10 to 20 by level (+4% bonus AD) each, 2 of them until 9, 3 from 9, 5 from 15; on every attack.
    const pack = parts("P")[0];
    expect(pack).toMatchObject({ on: "attack", times: 1 });
    expect(E.partAmount(pack, at(1))).toBeCloseTo(2 * 10, 6);
    expect(E.partAmount(pack, at(9))).toBeCloseTo(3 * (10 + (10 * 8) / 17), 6);
    expect(E.partAmount(pack, at(15, 0, 100))).toBeCloseTo(5 * (10 + (10 * 14) / 17 + 4), 6);
    // Q's recast: rank 1 minimum 30 (+40% bonus AD), up to double with missing health; the maximum isn't added on top.
    const q = parts("Q");
    expect(E.partAmount(q[2], at(5))).toBeCloseTo(30, 6);
    expect(E.partAmount(q[2], at(5, 500))).toBeCloseTo(45, 6);
    expect(E.partAmount(q[2], at(5, 1000, 50))).toBeCloseTo(2 * (30 + 20), 6);
    expect(q[3].times).toBe(0);
    // R's shield comes only with the recast after a takedown.
    expect(parts("R").find((p: any) => p.type === "shield").times).toBe(0);
  });
  it("gives every item and rune effects without missing numbers, on every kind of target", () => {
    const c = champs.find((y) => y.id === "Ezreal"), parts = Object.fromEntries(c.abilities.map((a: any) => [a.slot, E.partsOf(a)]));
    for (const [table, key] of [[items, "items"], [runes, "runes"]] as [any, string][]) for (const id of Object.keys(table).map(Number)) for (const kind of ["champion", "epic", "minion"]) for (const all of [0, 1]) {
      const b: any = { champ: c, level: 11, items: [], runes: [], shards: [], opt: {}, [key]: [id] };
      if (all) for (const k of F.controlsOf(b, data)) b.opt[k.full] = k.type === "toggle" ? 1 : k.max;
      const what = `${table[id].name} (${id}) on ${kind}`;
      expect(deep(E.computeStats(b, data)), what).toEqual([]);
      const r = E.simulate({ build: b, data, target: E.plainTarget({ hp: 900, armor: 50, mr: 50, kind }), actions: ["Q", "A", "W", "A", "R", "A", "A", "A"], ranks: { Q: 3, W: 3, E: 3, R: 1 }, parts, onHit: {}, stacks: {} });
      expect(deep({ t: r.total, h: r.hits.map((h: any) => h.raw), l: r.heals, s: r.shields }), what).toEqual([]);
    }
  });
  it("has every number the rules use", () => {
    const src = readFileSync("public/effects.js", "utf8"), from = src.indexOf("RUNE_RULES = ");
    const missing: string[] = [];
    for (const m of src.matchAll(/^ {2}(\d{4}): ([^\n]*(?:\n {4}[^\n]*)*)/gm)) {
      const thing = (m.index! < from ? items : runes)[m[1]];
      if (!thing) { missing.push(`${m[1]}: not in the game`); continue; }
      const spare = (n: string) => new RegExp(`f\\.vals\\.${n} \\?\\?|\\?\\? f\\.vals\\.${n}|f\\.n\\("${n}", sim\\) \\|\\|`).test(m[2]); // has a replacement when missing
      for (const v of [...m[2].matchAll(/f\.vals\.(\w+)/g), ...m[2].matchAll(/f\.[nb]\("(\w+)"/g)]) if (!spare(v[1]) && thing.calc?.[v[1]] === undefined && thing.vals[v[1]] === undefined) missing.push(`${thing.name}: ${v[1]}`);
    }
    expect(missing).toEqual([]);
  });
  it("has minions and monsters", () => expect(monsters.every((x: any) => x.hp > 0 && Number.isFinite(x.armor))).toBe(true));

  // A patch that changes a wording fails here: check that the rule in effects.js still does what the text says, then run
  // `npx vitest run test/engine.test.ts -u`. Changed numbers alone don't show up.
  it("has the texts the rules were written for", async () => {
    const rows: string[] = [];
    for (const [table, rules, none] of [[items, F.ITEM_RULES, F.NO_EFFECT_ITEMS], [runes, F.RUNE_RULES, F.NO_EFFECT_RUNES]] as [any, any, Set<number>][]) {
      for (const [id, t] of Object.entries<any>(table)) if (t.text) rows.push(`${id} ${t.name} [${rules[id] ? "rule" : none.has(Number(id)) ? "no effect" : "NOT INCLUDED"}] ${t.text.replace(/<br>/g, " ").replace(/<[^>]+>/g, "").replace(/\s+/g, " ")}`);
    }
    await expect(`${rows.join("\n")}\n`).toMatchFileSnapshot("rule-texts.txt");
  });
});
