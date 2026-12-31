// InvadeOrNot's fights: answers worked out by hand on made-up champions, then real junglers for sense.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-ignore plain JavaScript
import * as D from "../public/duel.js";
// @ts-ignore plain JavaScript
import * as E from "../public/engine.js";

const read = (f: string) => JSON.parse(readFileSync(`public/data/${f}.json`, "utf8"));
const items = read("items"), runeFile = read("runes");
const data: any = { items, runes: Object.fromEntries(runeFile.trees.flatMap((t: any) => t.slots.flat()).map((r: any) => [r.id, r])), shards: runeFile.shards };

// Level 1: 600 health, 30 armor (so damage is 100/130), 0.6 attacks a second (one every 1.667 s).
const champ = (id: string, ad: number, abilities: any[] = []) => ({
  id, name: id, res: "Mana", adaptive: "ad", abilities,
  stats: { hp: 600, hpL: 100, mana: 300, manaL: 40, armor: 30, armorL: 4, mr: 30, mrL: 1, ad, adL: 3, as: 0.6, asRatio: 0.6, asL: 2, ms: 330, range: 175, hpRegen: 3, hpRegenL: 0.5, manaRegen: 7, manaRegenL: 0.7, critDamage: 2 },
});
const made: any = {
  items: {
    1: { name: "Leech", gold: 1, stats: { lifesteal: 0.5 }, text: "", vals: {} },
    2: { name: "Grit", gold: 1, stats: { tenacity: 0.5 }, text: "", vals: {} },
    10: { name: "Part", gold: 300, stats: {}, text: "", vals: {} }, 11: { name: "Part", gold: 400, stats: {}, text: "", vals: {} },
    12: { name: "Whole", gold: 1000, stats: {}, text: "", vals: {}, from: [10, 11] }, 13: { name: "Next", gold: 1100, stats: {}, text: "", vals: {} },
  }, runes: {}, shards: {},
};
const ability = (slot: string, text: string, nums: any = {}, cd = 20) => ({ slot, name: slot, ranks: 5, text, nums, cd: [cd, cd, cd, cd, cd] });
const side = (c: any, o: any = {}) => D.prepare({ champ: c, level: 1, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 }, ...o }, made);
const HIT_A = 60 / 1.3, HIT_B = 100 / 1.3;

describe("a fight on one clock", () => {
  it("attacks only: the harder hitter wins, by what is left after 8 hits each", () => {
    // B kills with its 8th attack at 7 x 1.667 s; A, first on ties, has landed 8 by then.
    const r = D.duel(side(champ("A", 60)), side(champ("B", 100)), made);
    expect(r.winner).toBe(1);
    expect(r.finished).toBe(true);
    expect(r.time).toBeCloseTo(7 / 0.6, 6);
    expect(r.left[1]).toBeCloseTo(600 - 8 * HIT_A, 6);
  });

  it("a head start holds the other side back for that long", () => {
    const r = D.duel(side(champ("A", 60)), side(champ("B", 100)), made, { head: 2 });
    expect(r.log.find((e: any) => e.who === 1).t).toBeCloseTo(2, 6);
    expect(r.time).toBeCloseTo(2 + 7 / 0.6, 6);
    expect(r.left[1]).toBeCloseTo(600 - 9 * HIT_A, 6); // A fits in a ninth attack
    // The mirror: B starts first.
    expect(D.duel(side(champ("A", 60)), side(champ("B", 100)), made, { head: -2 }).log[0].who).toBe(1);
  });

  it("a stun holds the other side until it ends, shortened by tenacity", () => {
    const stun = ability("Q", "Hits the target, <status>Stunning</status> it for 1.5 seconds.");
    const A = side(champ("A", 60, [stun]));
    const r = D.duel(A, side(champ("B", 100)), made);
    expect(r.log.find((e: any) => e.kind === "cc")).toMatchObject({ who: 0, t: 0, amount: 1.5 });
    expect(r.log.find((e: any) => e.who === 1).t).toBeCloseTo(1.5, 6);
    const gritty = D.duel(A, side(champ("B", 100), { items: [2] }), made);
    expect(gritty.log.find((e: any) => e.who === 1).t).toBeCloseTo(0.75, 6);
  });

  it("a shield soaks damage first", () => {
    // B shields for 100 at 0 (a quarter second to cast), so its attacks come at 0.25 + 1.667 n; A lands 8 before B's 8th.
    const shield = ability("W", "Gains <shield>@Amount@ Shield</shield> for 10 seconds.", { amount: { e: 100 } });
    const r = D.duel(side(champ("A", 60)), side(champ("B", 100, [shield])), made);
    expect(r.log.find((e: any) => e.kind === "shield")).toMatchObject({ who: 1, amount: 100 });
    expect(r.winner).toBe(1);
    expect(r.left[1]).toBeCloseTo(600 - (8 * HIT_A - 100), 6);
  });

  it("a shield ends when its time is up, unused or not", () => {
    // A's first attack lands at 0, before the shield; the next at 1.667. A 1 second shield is gone by then and soaks
    // nothing. Without a length it lasts 2.5 s: it soaks that one 46.2 hit, and the rest of the 100 is lost.
    const short = ability("W", "Gains <shield>@Amount@ Shield</shield> for 1 second.", { amount: { e: 100 } });
    const r = D.duel(side(champ("A", 60)), side(champ("B", 100, [short])), made);
    expect(r.log.find((e: any) => e.kind === "shield")).toMatchObject({ t: 0, until: 1 });
    expect(r.left[1]).toBeCloseTo(600 - 8 * HIT_A, 6);
    const plain = D.duel(side(champ("A", 60)), side(champ("B", 100, [ability("W", "Gains <shield>@Amount@ Shield</shield>.", { amount: { e: 100 } })])), made);
    expect(plain.left[1]).toBeCloseTo(600 - 7 * HIT_A, 6);
    expect(D.shieldSeconds(ability("W", "<shield>@S@ Shield</shield> for @Dur@ seconds.", { dur: { e: ["rank", 1.5, 2] } }), 2, {})).toBe(2);
  });

  it("a silence holds casts back but not attacks", () => {
    // A's Q silences B at 0 for 2 s. B planned its Q at 0 and attacks from 0.25: the attacks keep their times,
    // the Q waits for 2. Half tenacity halves the silence.
    const hush = ability("Q", "<status>Silences</status> the target for 2 seconds.");
    const bolt = ability("Q", "Deals <trueDamage>@D@ true damage</trueDamage>.", { d: { e: 10 } });
    const A = side(champ("A", 60, [hush]));
    const r = D.duel(A, side(champ("B", 100, [bolt])), made);
    const b = r.log.filter((e: any) => e.who === 1 && e.kind === "hit");
    expect(r.log.find((e: any) => e.kind === "cc")).toMatchObject({ who: 0, t: 0, amount: 2, silence: true });
    expect(b.find((e: any) => e.key === "A").t).toBeCloseTo(0.25, 6);
    expect(b.find((e: any) => e.key === "Q").t).toBeCloseTo(2, 6);
    const gritty = D.duel(A, side(champ("B", 100, [bolt]), { items: [2] }), made);
    expect(gritty.log.find((e: any) => e.who === 1 && e.key === "Q").t).toBeCloseTo(1, 6);
  });

  it("life steal heals as the hits land, never past full health", () => {
    // B heals half of each 76.9 hit after A's 46.2: 7 heals land before the 8th hit ends it.
    const r = D.duel(side(champ("A", 60)), side(champ("B", 100), { items: [1] }), made);
    expect(r.left[1]).toBeCloseTo(600 - 8 * HIT_A + 7 * HIT_B * 0.5, 6);
    const healed = side(champ("C", 100), { items: [1] });
    const even = D.duel(healed, side(champ("D", 1)), made, { seconds: 3 });
    expect(even.log.filter((e: any) => e.who === 0 && e.kind === "heal").every((e: any) => e.amount <= 1 / 1.3 + 1e-9)).toBe(true);
  });

  it("calls a fight nobody finishes by the share of health left", () => {
    const r = D.duel(side(champ("A", 60)), side(champ("B", 100)), made, { seconds: 5 });
    expect([r.finished, r.winner, r.time]).toEqual([false, 1, 5]);
  });
});

describe("charges", () => {
  const part = { type: "true", terms: [{ e: 100, scale: 1 }], on: "cast", times: 1 };
  const play = (opening?: string[], seconds = 30) => E.simulate({
    build: { champ: champ("A", 60), level: 1, items: [], runes: [], shards: [], opt: {} }, data: made,
    target: E.plainTarget({ hp: 50000, armor: 0, mr: 0, kind: "champion" }), ranks: { E: 1 }, parts: { E: [part] }, onHit: {},
    opening, fight: { seconds, attack: false, casts: [{ key: "E", cd: 14, charges: 2 }] }, endless: true,
  }).hits.map((h: any) => h.t);

  it("two at once, then one each refresh, one charge at a time", () => {
    // Spent at 0 and 0.25 (the cast's quarter second): back at 14, then 14 after that (28), not 14.25.
    expect(play()).toEqual([0, 0.25, 14, 28]);
  });

  it("a combo's second cast is a real cast while a charge is left, and the third waits", () => {
    expect(play(["E", "E", "E"])).toEqual([0, 0.25, 14, 28]); // the third E in the combo only took time
  });

  const run = (casts: any[], resets: any = {}, seconds = 25) => E.simulate({
    build: { champ: champ("A", 60), level: 1, items: [], runes: [], shards: [], opt: {} }, data: made,
    target: E.plainTarget({ hp: 50000, armor: 0, mr: 0, kind: "champion" }), ranks: { E: 1, W: 1 }, parts: { E: [part], W: [{ ...part, terms: [{ e: 1, scale: 1 }] }] },
    onHit: {}, fight: { seconds, attack: false, casts }, endless: true, resets,
  }).hits.filter((h: any) => h.action === "E").map((h: any) => +h.t.toFixed(3));

  it("apart: each charge back from its own cast; gap: the time between two casts still holds", () => {
    // Two charges, 10 s each, 3 s between casts: 0 and 3, back at 10 and 13, then 20 and 23.
    // One after another (no apart) the second would be back at 20, the third cast waiting for it.
    expect(run([{ key: "E", cd: 10, charges: 2, apart: true, gap: 3 }])).toEqual([0, 3, 10, 13, 20, 23]);
    expect(run([{ key: "E", cd: 10, charges: 2, gap: 3 }])).toEqual([0, 3, 10, 20]);
  });

  it("a reset gives back one charge of an ability with charges (Bel'Veth's W, a Q direction)", () => {
    // E: two charges 10 s apart. W (30 s) resets E. E at 0 and 0.25 spends both; W at 0.5 gives one back: E at 0.75,
    // then 10 (the 0 one), 10.75, 20, 20.75. Without the reset: 0, 0.25, 10, 10.25, 20, 20.25.
    const casts = [{ key: "E", cd: 10, charges: 2, apart: true }, { key: "W", cd: 30 }];
    expect(run(casts, { W: ["E"] })).toEqual([0, 0.25, 0.75, 10, 10.75, 20, 20.75]);
    expect(run(casts)).toEqual([0, 0.25, 10, 10.25, 20, 20.25]);
  });

  it("asHaste: ability haste per 1% bonus attack speed shortens the refresh", () => {
    // 50% bonus attack speed from an item, 0.2 haste per 1%: 10 haste, so 10 s becomes 10 x 100 / 110 = 9.091.
    const fast = { ...made, items: { ...made.items, 3: { name: "Speed", gold: 1, stats: { as: 0.5 }, text: "", vals: {} } } };
    const t = E.simulate({
      build: { champ: champ("A", 60), level: 1, items: [3], runes: [], shards: [], opt: {} }, data: fast,
      target: E.plainTarget({ hp: 50000, armor: 0, mr: 0, kind: "champion" }), ranks: { E: 1 }, parts: { E: [part] }, onHit: {},
      fight: { seconds: 20, attack: false, casts: [{ key: "E", cd: 10, charges: 1, apart: true, asHaste: 0.2 }] }, endless: true,
    }).hits.map((h: any) => h.t);
    expect(t).toEqual([0, 1000 / 110, 2000 / 110].map((v) => expect.closeTo(v, 6)));
  });

  const castsOf = (id: string, ranks: any) =>
    D.prepare({ champ: read(`champions/${id}`), level: 6, items: [], runes: [], shards: [], ranks }, data).casts;

  it("Bel'Veth's Q: four directions, 16 s each at rank 1, 4 s between dashes, haste from bonus attack speed (wiki)", () => {
    expect(castsOf("Belveth", { Q: 1, W: 1, E: 1, R: 1 }).find((c: any) => c.key === "Q")).toMatchObject({ key: "Q", cd: 16, charges: 4, apart: true, gap: 4, asHaste: 0.2 });
  });

  it("Vi's E: two charges, 12 s at rank 1 (game files), from CHARGES", () => {
    expect(castsOf("Vi", { Q: 3, W: 1, E: 1, R: 1 }).find((c: any) => c.key === "E")).toMatchObject({ cd: 12, charges: 2 });
  });

  it("Rengar's Q, W and E: 0.25 s in the data, one charge each with the real cooldown", () => {
    // Was dropped as under 1 s: Rengar fought with R and attacks only. Q rank 3 = 5 s, W rank 1 = 16 s, E rank 2 = 10 s.
    const c = castsOf("Rengar", { Q: 3, W: 1, E: 2, R: 1 });
    expect(c.map((x: any) => [x.key, x.cd, x.charges])).toEqual([["Q", 5, 1], ["W", 16, 1], ["E", 10, 1], ["R", 100, undefined]]);
  });

  it("lists what isn't modeled for learned abilities only, the passive always (GAPS)", () => {
    const gaps = (id: string, ranks: any) => D.prepare({ champ: read(`champions/${id}`), level: 2, items: [], runes: [], shards: [], ranks }, data).gaps;
    // Rengar at level 2 with Q and W: Bonetooth and W show (Q's empowered attack speed is modeled); E and R are unlearned.
    expect(gaps("Rengar", { Q: 1, W: 1, E: 0, R: 0 }).map(([k]: any) => k)).toEqual(["P", "W"]);
    expect(gaps("Rengar", { Q: 1, W: 1, E: 1, R: 1 }).map(([k]: any) => k)).toEqual(["P", "W", "R"]);
    expect(gaps("LeeSin", { Q: 0, W: 1, E: 0, R: 0 })).toEqual([]); // Q2's missing-health damage only once Q is learned
    expect(gaps("XinZhao", { Q: 1, W: 1, E: 1, R: 1 })).toEqual([]);
  });

  it("Karthus's Q: two charges back 1 s apart (was 0 s and never cast)", () => {
    expect(castsOf("Karthus", { Q: 3, W: 1, E: 1, R: 1 }).find((c: any) => c.key === "Q")).toMatchObject({ cd: 1, charges: 2 });
  });
});

describe("abilities that wait for what they need", () => {
  const part = { type: "true", terms: [{ e: 100, scale: 1 }], on: "cast", times: 1 };
  const play = (opening?: string[], casts: any[] = [{ key: "E", cd: 1.5, fixed: true }]) => E.simulate({
    build: { champ: champ("A", 60), level: 1, items: [], runes: [], shards: [], opt: {} }, data: made,
    target: E.plainTarget({ hp: 50000, armor: 0, mr: 0, kind: "champion" }), ranks: { W: 1, E: 1 }, parts: { E: [part], W: [] }, onHit: {},
    opening, fight: { seconds: 14, attack: true, casts }, endless: true, needs: { E: { stacks: 4, from: { A: 1, W: 2 } } },
  }).hits.filter((h: any) => h.action === "E").map((h: any) => +h.t.toFixed(3));

  it("waits for four attacks, then spends the stacks", () => {
    // Attacks every 1/0.6 s from 0; the 4th lands at 5, and E goes out once the attack's fifth (1/3 s) is over: 5.333.
    // Four more (6.667 ... 11.667) and E again at 12.
    expect(play()).toEqual([5.333, 12]);
  });

  it("a W puts two stacks on, so W and two attacks are enough", () => {
    // W at 0 (two stacks, a quarter second), attacks at 0.25 and 1.917: E at 1.917 + 1/3.
    expect(play(undefined, [{ key: "W", cd: 30, fixed: true }, { key: "E", cd: 1.5, fixed: true }])[0]).toBeCloseTo(2.25, 3);
  });

  it("an opening skips it while the stacks aren't there", () => {
    expect(play(["E", "A"])).toEqual([5.333, 12]);
  });

  const prep = (id: string, ranks: any) => D.prepare({ champ: read(`champions/${id}`), level: 9, items: [], runes: [], shards: [], ranks }, data);

  it("Bel'Veth never casts R in a 1v1 (no Void Coral), but her attacks keep R's true damage", () => {
    const b = prep("Belveth", { Q: 5, W: 1, E: 2, R: 1 });
    expect(b.casts.map((c: any) => c.key)).not.toContain("R");
    expect(b.opening).not.toContain("R");
    const r = D.duel(b, prep("Graves", { Q: 5, W: 1, E: 2, R: 1 }), data);
    expect(r.log.some((e: any) => e.who === 0 && e.key === "R")).toBe(false);
    expect(r.log.filter((e: any) => e.who === 0 && e.key === "A").length).toBeGreaterThan(0);
  });

  it("Bel'Veth's Q and E strikes apply on-hit effects though their text doesn't say so (wiki: Q full, E 12-24%)", () => {
    const b = prep("Belveth", { Q: 5, W: 1, E: 2, R: 1 });
    expect(b.onHit.Q).toEqual({ share: 1, stack: false });
    expect(b.onHit.E).toEqual({ share: 0.12, grow: 1, strikes: true, stack: false });
    expect(b.onHit.W).toBe(false);
    expect(prep("Graves", { Q: 5, W: 1, E: 2, R: 1 }).onHit.Q).toBe(false); // others still go by their text
  });

  it("Bel'Veth starts with her Lavender stacks: 21 at minute 10, each 0.7% attack speed at level 9", () => {
    // 2.5 a minute from 1:30: floor(2.5 x 8.5) = 21. A stack is 0.1% at level 1, 0.05% more a level and 0.1% more
    // from 6: 0.7% at 9. 21 x 0.7% = 14.7% bonus attack speed, times her 0.67 ratio, over a Bel'Veth with none.
    expect(D.countsAt("Belveth", 10)).toEqual({ P1: 21 });
    expect(D.countsAt("Belveth", 1)).toEqual({ P1: 0 });
    const at = (minute: number) => D.prepare({ champ: read("champions/Belveth"), level: 9, minute, items: [], runes: [], shards: [], ranks: { Q: 5, W: 1, E: 2, R: 1 } }, data).me.as.total;
    expect(at(10) - at(1)).toBeCloseTo(0.67 * 0.147, 4);
    expect(D.countsAt("LeeSin", 10)).toEqual({});
  });

  it("Sejuani casts E only after four frost stacks: Q AA W AA E in her combo, then not for 8 s (no new frost)", () => {
    const s = prep("Sejuani", { Q: 1, W: 5, E: 3, R: 1 });
    expect(s.needs).toEqual({ E: { stacks: 4, from: { A: 1, W: 2 }, lock: 8 } });
    const t = E.simulate({
      build: s.build, data, target: { ...s.me, kind: "champion" }, ranks: s.ranks, parts: s.parts, onHit: s.onHit,
      opening: s.opening, recasts: s.recasts, fight: { seconds: 30, attack: true, casts: s.casts }, endless: true, needs: s.needs,
    }).casts ?? [];
    const es = t.filter((c: any) => c.key === "E").length;
    expect(es).toBeGreaterThan(0);
    expect(es).toBeLessThan(5); // 8 s without frost after each
  });
});

describe("empowered casts (Rengar's Ferocity)", () => {
  // True damage, so each hit is the part's own number. Part 0 is the normal cast, part 1 the empowered one (times 0).
  const two = (n: number, m: number) => [{ type: "true", terms: [{ e: n, scale: 1 }], on: "cast", times: 1 }, { type: "true", terms: [{ e: m, scale: 1 }], on: "cast", times: 0 }];
  const play = (empower: any) => E.simulate({
    build: { champ: champ("A", 60), level: 1, items: [], runes: [], shards: [], opt: {} }, data: made,
    target: E.plainTarget({ hp: 50000, armor: 0, mr: 0, kind: "champion" }), ranks: { Q: 1, W: 1, E: 1 }, onHit: {},
    parts: { Q: two(100, 300), W: two(50, 150), E: two(20, 60) }, actions: ["Q", "W", "E", "Q", "W"], empower,
  });
  const spec = { max: 4, start: 1, by: ["Q", "W", "E"], parts: { Q: [1], W: [1], E: [1] } };

  it("from 1 stack, Q W E fill the bar and the second Q is empowered, spending all four", () => {
    // Q 1->2 (100), W 2->3 (50), E 3->4 (20), Q empowered 4->0 (300 instead of 100), W 0->1 (50): 520.
    const r = play(spec);
    expect(r.hits.map((h: any) => h.dealt)).toEqual([100, 50, 20, 300, 50]);
    expect(r.casts.map((c: any) => !!c.empowered)).toEqual([false, false, false, true, false]);
    expect(r.total).toBe(520);
  });

  it("from 0 stacks the fifth cast is the empowered one, and without it the parts are the plain ones", () => {
    expect(play({ ...spec, start: 0 }).hits.map((h: any) => h.dealt)).toEqual([100, 50, 20, 100, 150]); // the fifth cast, a W, is the empowered one
    expect(play(undefined).total).toBe(320);
  });

  it("Rengar: 4 Ferocity from the text, his combo empowers the second Q with the text's empowered damage", () => {
    const g = D.prepare({ champ: read("champions/Rengar"), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 1, E: 2, R: 1 } }, data);
    expect(g.empower).toMatchObject({ max: 4, start: 1, by: ["Q", "W", "E"] });
    const target = { ...g.me, kind: "champion" };
    const r = E.simulate({
      build: g.build, data, target, ranks: g.ranks, parts: g.parts, onHit: g.onHit, timed: g.timed,
      opening: g.opening, recasts: g.recasts, fight: { seconds: 6, attack: true, casts: g.casts }, endless: true, empower: g.empower,
    });
    // Opening R Q AA E W Q ...: from the bush leap's 1, Q, E and W make 4, so the second Q is empowered.
    const qs = r.casts.filter((c: any) => c.key === "Q");
    expect(qs.map((c: any) => !!c.empowered).slice(0, 2)).toEqual([false, true]);
    // Q's damage comes with the attack after it (next test); the empowered one is the bigger.
    const x = { rank: 5, level: 9, me: r.me, target, melee: true };
    expect(E.partAmount(g.parts.Q[1], x)).toBeGreaterThan(E.partAmount(g.parts.Q[0], x));
  });

  it("an empowered cast whose parts replace the next attack: that attack deals the empowered part, once", () => {
    // Q's parts take the next attack's place (instead, after 1): plain 100, empowered 300. Attacks deal 60 physical against 0 armor.
    const inst = (n: number, m: number) => [{ type: "true", terms: [{ e: n, scale: 1 }], on: "instead", times: 1, after: 1 }, { type: "true", terms: [{ e: m, scale: 1 }], on: "instead", times: 0, after: 1 }];
    const r = E.simulate({
      build: { champ: champ("A", 60), level: 1, items: [], runes: [], shards: [], opt: {} }, data: made,
      target: E.plainTarget({ hp: 50000, armor: 0, mr: 0, kind: "champion" }), ranks: { Q: 1, W: 1, E: 1 }, onHit: {},
      parts: { Q: inst(100, 300), W: two(50, 150), E: two(20, 60) }, actions: ["Q", "A", "W", "E", "Q", "A", "A"], empower: spec,
    });
    // Q (no damage of its own), its attack 100, W 50, E 20, empowered Q, its attack 300, then a plain attack 60.
    expect(r.hits.map((h: any) => h.dealt)).toEqual([100, 50, 20, 300, 60]);
  });

  it("Sudden Impact armed at the start fires once, on the first hit within its 4 s; Rengar's leap arms it, Lee's start doesn't", () => {
    // Toy side at level 9 with the rune armed, attacks only for 30 s: 20 + 60 x 8/17 = 48.235 true damage at t = 0, then none
    // (the next chance after the 10 s cooldown is past the 4 s it stays armed).
    const t = D.prepare({ champ: champ("T", 60), level: 9, items: [], runes: [8143], shards: [], ranks: { Q: 0, W: 0, E: 0, R: 0 }, opt: { "r8143.on": 1 } }, data);
    const r = E.simulate({ build: t.build, data, target: { ...t.me, kind: "champion" }, ranks: t.ranks, parts: t.parts, fight: { seconds: 30, attack: true, casts: [] }, endless: true });
    const procs = r.hits.filter((h: any) => h.label === "Sudden Impact");
    expect(procs.length).toBe(1);
    expect(procs[0].t).toBe(0);
    expect(procs[0].raw).toBeCloseTo(20 + (60 * 8) / 17, 6);
    // Not armed: never.
    const off = D.prepare({ champ: champ("T", 60), level: 9, items: [], runes: [8143], shards: [], ranks: { Q: 0, W: 0, E: 0, R: 0 } }, data);
    const r2 = E.simulate({ build: off.build, data, target: { ...off.me, kind: "champion" }, ranks: off.ranks, parts: off.parts, fight: { seconds: 30, attack: true, casts: [] }, endless: true });
    expect(r2.hits.filter((h: any) => h.label === "Sudden Impact")).toEqual([]);
    const side9 = (id: string) => D.prepare({ champ: read(`champions/${id}`), level: 9, items: [], runes: [8143], shards: [], ranks: { Q: 5, W: 1, E: 2, R: 1 } }, data);
    expect(side9("Rengar").build.opt["r8143.on"]).toBe(1);
    expect(side9("LeeSin").build.opt["r8143.on"]).toBeUndefined();
  });

  it("a dash cast arms Sudden Impact for the next hit within 4 s", () => {
    // Toy side at level 9, A A Q A, Q a dash with no damage: the rune fires on the attack after Q, not on the two before it.
    const dash = ability("Q", "Dashes forward.");
    const t = D.prepare({ champ: champ("T", 60, [dash]), level: 9, items: [], runes: [8143], shards: [], ranks: { Q: 1, W: 0, E: 0, R: 0 } }, data);
    const run = (dashes: string[], actions: string[]) => E.simulate({ build: t.build, data, target: { ...t.me, kind: "champion" }, ranks: t.ranks, parts: t.parts, actions, dashes });
    const r = run(["Q"], ["A", "A", "Q", "A"]);
    const procs = r.hits.filter((h: any) => h.label === "Sudden Impact");
    const attacks = r.hits.filter((h: any) => h.kind === "attack");
    expect(procs.length).toBe(1);
    expect(procs[0].t).toBe(attacks[2].t);
    expect(procs[0].t).toBeGreaterThan(r.casts.find((c: any) => c.key === "Q").t - 1e-9);
    expect(run([], ["A", "A", "Q", "A"]).hits.filter((h: any) => h.label === "Sudden Impact")).toEqual([]);
    // Prepared junglers carry their dashes: Kha'Zix E, Briar Q and W; Lee Sin none.
    const by = (id: string) => D.prepare({ champ: read(`champions/${id}`), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 1, E: 2, R: 1 } }, data).dashes;
    expect([by("Khazix"), by("Briar"), by("LeeSin")]).toEqual([["E", "R"], ["Q", "W"], []]);
  });

  it("Kha'Zix's R stealth exit arms Sudden Impact: R then an attack fires it, an attack alone doesn't", () => {
    // Level 9, Q5 W1 E2 R1, the rune, no opening leap: R (invisible 1.25 s) then attacks. Sudden Impact (20 + 60 x 8/17 true)
    // fires once, on the first attack after R; with attacks only it never fires.
    const k = D.prepare({ champ: read("champions/Khazix"), level: 9, items: [], runes: [8143], shards: [], ranks: { Q: 5, W: 1, E: 2, R: 1 } }, data);
    const run = (actions: string[]) => E.simulate({ build: k.build, data, target: { ...k.me, kind: "champion" }, ranks: k.ranks, parts: k.parts, actions, dashes: k.dashes });
    const r = run(["R", "A", "A"]);
    const procs = r.hits.filter((h: any) => h.label === "Sudden Impact");
    const attacks = r.hits.filter((h: any) => h.kind === "attack");
    expect(procs.length).toBe(1);
    expect(procs[0].t).toBe(attacks[0].t);
    expect(procs[0].raw).toBeCloseTo(20 + (60 * 8) / 17, 6);
    expect(run(["A", "A"]).hits.filter((h: any) => h.label === "Sudden Impact")).toEqual([]);
  });

  it("Rengar: one hit per Q, his combo's attack after Q is the Q's attack", () => {
    const g = D.prepare({ champ: read("champions/Rengar"), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 1, E: 2, R: 1 } }, data);
    const target = { ...g.me, kind: "champion" };
    const r = E.simulate({
      build: g.build, data, target, ranks: g.ranks, parts: g.parts, onHit: g.onHit, timed: g.timed,
      opening: g.opening, recasts: g.recasts, fight: { seconds: 6, attack: true, casts: g.casts }, endless: true, empower: g.empower,
    });
    // Opening R Q A E W Q A A A: no damage at either Q's cast; the attack after each is the Q (plain, then empowered).
    const x = { rank: 5, level: 9, me: r.me, target, melee: true };
    expect(r.hits.filter((h: any) => h.action === "Q" && h.kind !== "attack")).toEqual([]);
    // The second Q waits for its cooldown (4.25 s); plain attacks in between deal AD.
    const attacks = r.hits.filter((h: any) => h.kind === "attack");
    const after = (t: number) => attacks.find((h: any) => h.t > t);
    const [q1, q2] = r.casts.filter((c: any) => c.key === "Q");
    expect(q2.empowered).toBe(true);
    expect(after(q1.t).raw).toBeCloseTo(E.partAmount(g.parts.Q[0], x), 6);
    expect(after(q2.t).raw).toBeCloseTo(E.partAmount(g.parts.Q[1], x), 6);
    const plain = attacks.filter((h: any) => h !== after(q1.t) && h !== after(q2.t));
    expect(plain.length).toBeGreaterThan(2);
    for (const h of plain) expect(h.raw).toBeCloseTo(r.me.ad.total, 6);
  });

  it("a plain cast starts only its weak attack speed, an empowered one only its strong one", () => {
    // Toy side: 0.6 attacks a second, ratio 0.6. Weak: 40% for 2 attacks; strong: 100% for 5 s. From 1 stack of 2, the second Q is empowered.
    // Q 0 -> 0.25; A 0.25 + 1/(0.6+0.24) = 1.440476; A + 1.190476 = 2.630952; A + 1/0.6 = 4.297619; Q -> 4.547619;
    // A + 1/(0.6+0.6) = 5.380952; A.
    const r = E.simulate({
      build: { champ: champ("A", 60), level: 1, items: [], runes: [], shards: [], opt: {} }, data: made,
      target: E.plainTarget({ hp: 50000, armor: 0, mr: 0, kind: "champion" }), ranks: { Q: 1 }, onHit: {}, parts: { Q: [] },
      timed: [{ slot: "Q", take: {}, give: { as: 0.4 }, seconds: 5, hits: 2, weak: true }, { slot: "Q", take: {}, give: { as: 1 }, seconds: 5, strong: true }],
      empower: { max: 2, start: 1, by: ["Q"], parts: {} }, actions: ["Q", "A", "A", "A", "Q", "A", "A"],
    });
    expect(r.casts.map((c: any) => !!c.empowered)).toEqual([false, true]);
    expect(r.hits.filter((h: any) => h.kind === "attack").map((h: any) => +h.t.toFixed(6))).toEqual([0.25, 1.440476, 2.630952, 4.547619, 5.380952]);
  });

  it("a cast that resets the attack timer lets the next attack come right after it (swings)", () => {
    // Attack at 0 (next at 1/0.6 = 1.6667, standing still a fifth of it, to 0.3333); Q 0.3333 -> 0.5833. With the reset the
    // second attack is at 0.5833, without it at 1.6667.
    const run = (swings?: string[]) => E.simulate({
      build: { champ: champ("A", 60), level: 1, items: [], runes: [], shards: [], opt: {} }, data: made,
      target: E.plainTarget({ hp: 50000, armor: 0, mr: 0, kind: "champion" }), ranks: { Q: 1 }, onHit: {}, parts: { Q: [] }, swings,
      opening: ["A", "Q", "A"], fight: { seconds: 1.7, attack: false, casts: [{ key: "Q", cd: 20 }] },
    }).hits.filter((h: any) => h.kind === "attack").map((h: any) => +h.t.toFixed(4));
    expect(run(["Q"])).toEqual([0, 0.5833]);
    expect(run()).toEqual([0, 1.6667]);
  });

  it("Rengar: Q resets his attack timer, and the empowered Q's attack speed lasts past two attacks", () => {
    const g = D.prepare({ champ: read("champions/Rengar"), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 1, E: 2, R: 1 } }, data);
    expect(g.swings).toEqual(["Q"]);
    const target = { ...g.me, kind: "champion" };
    const r = E.simulate({
      build: g.build, data, target, ranks: g.ranks, parts: g.parts, onHit: g.onHit, timed: g.timed, swings: g.swings,
      opening: g.opening, recasts: g.recasts, fight: { seconds: 10, attack: true, casts: g.casts }, endless: true, empower: g.empower,
    });
    const attacks = r.hits.filter((h: any) => h.kind === "attack");
    const [q1, q2] = r.casts.filter((c: any) => c.key === "Q");
    expect(q2.empowered).toBe(true);
    // Each Q's attack comes as soon as its cast ends (0.25 s).
    for (const q of [q1, q2]) expect(attacks.find((h: any) => h.t > q.t - 1e-9).t).toBeCloseTo(q.t + 0.25, 6);
    // Level 9: empowered Q gives 50 + 3 x 8 = 74% for 5 s; without it Rengar fits fewer attacks in those 5 s.
    expect(g.timed.find((t: any) => t.strong).give.as).toBeCloseTo(0.74, 9);
    const count = (timed: any) => {
      const s = E.simulate({
        build: g.build, data, target: { ...g.me, kind: "champion" }, ranks: g.ranks, parts: g.parts, onHit: g.onHit, timed, swings: g.swings,
        opening: g.opening, recasts: g.recasts, fight: { seconds: 10, attack: true, casts: g.casts }, endless: true, empower: g.empower,
      });
      const q = s.casts.filter((c: any) => c.key === "Q")[1];
      return s.hits.filter((h: any) => h.kind === "attack" && h.t > q.t && h.t < q.t + 5).length;
    };
    expect(count(g.timed)).toBeGreaterThan(count(g.timed.filter((t: any) => !t.strong)));
  });
});

describe("a second hit after any ability (Viego's Q passive)", () => {
  // Q's own cast deals 100 true; part 1 is 30 true on the first attack after a Q or W cast, healing 150% of it.
  const play = (actions: string[], target = "champion") => E.simulate({
    build: { champ: champ("A", 60), level: 1, items: [], runes: [], shards: [], opt: {} }, data: made,
    target: E.plainTarget({ hp: 50000, armor: 0, mr: 0, kind: target }), ranks: { Q: 1, W: 1, E: 1 }, onHit: {},
    parts: {
      Q: [{ type: "true", terms: [{ e: 100, scale: 1 }], on: "cast", times: 1 }, { type: "true", terms: [{ e: 30, scale: 1 }], on: "attack", times: 1, after: 1, max: 1, by: ["Q", "W"], drain: 1.5 }],
      W: [{ type: "true", terms: [{ e: 50, scale: 1 }], on: "cast", times: 1 }], E: [],
    },
    actions,
  });

  it("the first attack after Q or W hits again and heals 150% of it; not the attack after that, nor after E", () => {
    // Q 100, attack 60, second hit 30 (heals 45), attack 60; W 50, attack 60 + 30 (heals 45); E, attack 60 alone.
    const r = play(["Q", "A", "A", "W", "A", "E", "A"]);
    expect(r.hits.map((h: any) => h.dealt)).toEqual([100, 60, 30, 60, 50, 60, 30, 60]);
    expect(r.heals.map((h: any) => h.amount)).toEqual([45, 45]);
  });

  it("two casts before an attack still give one second hit; none without a cast", () => {
    expect(play(["Q", "W", "A", "A"]).hits.map((h: any) => h.dealt)).toEqual([100, 50, 60, 30, 60]);
    expect(play(["A", "A"]).hits.map((h: any) => h.dealt)).toEqual([60, 60]);
  });

  it("the heal is against champions only", () => {
    expect(play(["Q", "A"], "monster").heals).toEqual([]);
  });

  it("Viego: Q then his attack hits again for 20% AD and heals 150% of what it dealt", () => {
    const g = D.prepare({ champ: read("champions/Viego"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 } }, data);
    const target = { ...g.me, kind: "champion" };
    const r = E.simulate({ build: g.build, data, target, ranks: g.ranks, parts: g.parts, onHit: g.onHit, timed: g.timed, actions: ["Q", "A", "A"], endless: true });
    const second = r.hits.filter((h: any) => h.raw > 0 && Math.abs(h.raw - 0.2 * r.me.ad.total) < 1e-6);
    expect(second).toHaveLength(1);
    expect(second[0].t).toBeGreaterThan(r.casts[0].t);
    expect(r.heals.map((h: any) => h.amount)).toContainEqual(expect.closeTo(1.5 * second[0].dealt * (1 + r.me.healPower.total) * (1 + r.me.healsReceived.total), 6));
  });
});

describe("recasts", () => {
  // True damage, so the numbers are the parts' own.
  const part = (n: number) => ({ type: "true", terms: [{ e: n, scale: 1 }], on: "cast", times: 1 });
  const play = (o: any) => E.simulate({
    build: { champ: champ("A", 60), level: 1, items: [], runes: [], shards: [], opt: {} }, data: made,
    target: E.plainTarget({ hp: 5000, armor: 0, mr: 0, kind: "champion" }), ranks: { Q: 1 }, parts: { Q: o.parts }, onHit: {},
    recasts: { Q: o.recasts }, opening: o.opening, fight: { seconds: o.seconds ?? 0.6, attack: false, casts: [{ key: "Q", cd: 10 }] }, endless: true,
  }).hits.map((h: any) => [h.t, Math.round(h.dealt * 100) / 100]);

  it("deal more each time when the ability says so", () => {
    expect(play({ parts: [part(100)], recasts: [{ scale: 1.25 }, { scale: 1.5625 }], opening: ["Q", "Q", "Q"] })).toEqual([[0, 100], [0.25, 125], [0.5, 156.25]]);
  });

  it("move a part from the first cast to the recast, wherever the combo puts it", () => {
    const parts = [part(100), part(50)], recasts = [{ parts: [1], moved: true }];
    expect(play({ parts, recasts, opening: ["Q", "wait0.25", "Q"] })).toEqual([[0, 100], [0.5, 50]]);
    expect(play({ parts, recasts, opening: ["Q"] })).toEqual([[0, 100]]); // not recast: the second part never lands
    expect(play({ parts, recasts })).toEqual([[0, 100], [0.25, 50]]); // a fight on a clock recasts right after
  });

  it("only take time when nothing is listed", () => {
    expect(play({ parts: [part(100)], recasts: [], opening: ["Q", "Q", "Q"] })).toEqual([[0, 100]]);
  });

  it("bring their crowd control along", () => {
    const pull = ability("Q", "Pulls, <status>Knocking Up</status> for 1 seconds.");
    const A = side(champ("A", 60, [pull]), { recasts: { Q: [{ parts: [], moved: true }] } });
    const r = D.duel(A, side(champ("B", 100)), made);
    expect(r.log.filter((e: any) => e.kind === "cc").map((e: any) => e.t)).toEqual([0.25]);
  });

  it("real junglers: Aatrox's Q grows, Lee Sin's second Q waits for the recast", () => {
    const real = (id: string, opening?: string[]) => {
      const X = D.prepare({ champ: read(`champions/${id}`), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 2, E: 2, R: 1 } }, data);
      const T = D.prepare({ champ: read("champions/Garen"), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 2, E: 2, R: 1 } }, data);
      return E.simulate({ build: X.build, data, target: { ...T.me, kind: "champion" }, ranks: X.ranks, parts: X.parts, onHit: X.onHit, recasts: X.recasts, opening: opening ?? X.opening, fight: { seconds: 2, attack: false, casts: X.casts }, endless: true })
        .hits.filter((h: any) => h.action === "Q").map((h: any) => [h.t, h.dealt]);
    };
    const aatrox = real("Aatrox", ["Q", "Q", "Q"]);
    expect(aatrox.length).toBe(3);
    expect(aatrox[1][1] / aatrox[0][1]).toBeCloseTo(1.25, 2);
    const lee = real("LeeSin", ["Q", "W", "Q"]);
    expect(lee.map((h: any) => h[0])).toEqual([0, 0.5]);
  });
});

describe("conditions: abilities cast before the fight", () => {
  const cast = (o: any) => E.simulate({
    build: { champ: champ("A", 60), level: 1, items: [], runes: [], shards: [], opt: {} }, data: made,
    target: E.plainTarget({ hp: 5000, armor: 0, mr: 0, kind: "champion" }), ranks: { Q: 1 }, parts: { Q: [{ type: "true", terms: [{ e: 100, scale: 1 }], on: "cast", times: 1 }] }, onHit: {},
    opening: o.opening, before: o.before, fight: { seconds: 12, attack: false, casts: [{ key: "Q", cd: 10, fixed: true, ...o.c }] }, endless: true,
  }).casts.map((c: any) => c.t);

  it("start on cooldown: a 10 s Q cast 2 s before is back at 8; the opening skips it", () => {
    expect(cast({})).toEqual([0, 10]);
    expect(cast({ before: { Q: 2 } })).toEqual([8]);
    expect(cast({ before: { Q: 2 }, opening: ["Q"] })).toEqual([8]); // not a recast at 0
    expect(cast({ before: { Q: 2 }, c: { charges: 1 } })).toEqual([8]); // one charge, refreshing in 10
  });

  it("Rengar's Full Ferocity: Q, W and E learned and cast 2 s before, 1 + 3 = 4 stacks, so his first one is empowered", () => {
    const at = (level: number, ranks: any, conditions: string[] = []) => D.prepare({ champ: read("champions/Rengar"), level, items: [], runes: [], shards: [], ranks, conditions }, data);
    const off = at(9, { Q: 5, W: 1, E: 2, R: 1 }), on = at(9, { Q: 5, W: 1, E: 2, R: 1 }, ["ferocity"]);
    expect([off.empower.start, on.empower.start]).toEqual([1, 4]);
    expect(on.before).toEqual({ Q: 2, W: 2, E: 2 });
    expect(at(2, { Q: 1, W: 0, E: 1, R: 0 }, ["ferocity"]).empower.start).toBe(3); // two learned: not full
    // In a fight the first Q, W or E cast is the empowered one, and none comes before its cooldown is back.
    const r = D.duel(on, D.prepare({ champ: read("champions/LeeSin"), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 1, E: 2, R: 1 } }, data), data);
    const casts = (E.simulate({ build: on.build, data, target: { ...on.me, kind: "champion" }, ranks: on.ranks, parts: on.parts, onHit: on.onHit, opening: on.opening, recasts: on.recasts, before: on.before, empower: on.empower, fight: { seconds: 10, attack: true, casts: on.casts }, endless: true }).casts ?? []).filter((c: any) => ["Q", "W", "E"].includes(c.key));
    expect(casts[0].empowered).toBe(true);
    expect(casts[0].t).toBeGreaterThan(1.9);
    expect(r.log.length).toBeGreaterThan(0);
  });

  it("Rengar's Ferocity, Q ready: cast 6 s before, level 9 (Q5 refresh 4 s, W1 16 s, E2 10 s): the empowered Q comes right after R, E not before 4, W at 10", () => {
    const at = (conditions: string[]) => D.prepare({ champ: read("champions/Rengar"), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 1, E: 2, R: 1 }, conditions }, data);
    const on = at(["ready"]);
    expect(on.empower.start).toBe(4);
    expect(on.before).toEqual({ Q: 6, W: 6, E: 6 });
    expect(D.CONDITIONS.Rengar.map((c: any) => [c.key, c.excludes])).toEqual([["ferocity", ["ready"]], ["ready", ["ferocity"]]]);
    const casts = (E.simulate({ build: on.build, data, target: { ...on.me, hp: { total: 99999, base: 99999, bonus: 0 }, kind: "champion" }, ranks: on.ranks, parts: on.parts, onHit: on.onHit, opening: on.opening, recasts: on.recasts, before: on.before, empower: on.empower, fight: { seconds: 11, attack: false, casts: on.casts }, endless: true }).casts ?? []).filter((c: any) => ["Q", "W", "E"].includes(c.key));
    expect(casts[0]).toMatchObject({ key: "Q", empowered: true });
    expect(casts[0].t).toBeCloseTo(0.25, 9); // right after R's 0.25 s cast
    expect(casts.find((c: any) => c.key === "E").t).toBeGreaterThanOrEqual(4); // not before its cooldown is back
    expect(+casts.find((c: any) => c.key === "W").t.toFixed(2)).toBe(10);
  });

  it("Kindred's 4 Marks: Q's attack speed 35% + 4 x 5% = 55%, E's pounce 5% + 4 x 0.5% = 7% of missing health, W's bites 1.5% + 4 x 1% = 5.5%", () => {
    const at = (conditions: string[] = []) => D.prepare({ champ: read("champions/Kindred"), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 2, E: 1, R: 1 }, conditions }, data);
    const off = at(), on = at(["marks"]);
    expect([off.stacks, on.stacks]).toEqual([{}, { "{64290302}": 4 }]);
    const qAs = (X: any) => X.timed.find((t: any) => t.slot === "Q").give.as;
    expect([qAs(off), qAs(on)].map((v) => +v.toFixed(4))).toEqual([0.35, 0.55]);
    const share = (X: any, slot: string, token: string) => E.evaluate(X.abilities.find((a: any) => a.key === slot).nums[token].e, { rank: X.ranks[slot], level: 9, me: X.me, target: {}, stacks: X.stacks });
    expect([share(off, "E", "percentbitedamage"), share(on, "E", "percentbitedamage")].map((v) => +v.toFixed(4))).toEqual([0.05, 0.07]);
    expect([share(off, "W", "percentwolfdamage"), share(on, "W", "percentwolfdamage")].map((v) => +v.toFixed(4))).toEqual([0.015, 0.055]);
    // In a fight the Marks reach the hits: more damage to the same Lee Sin.
    const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 1, E: 2, R: 1 } }, data);
    const dealt = (X: any) => E.simulate({ build: X.build, data, target: { ...lee().me, kind: "champion" }, ranks: X.ranks, parts: X.parts, onHit: X.onHit, timed: X.timed, opening: X.opening, recasts: X.recasts, stacks: X.stacks, fight: { seconds: 6, attack: true, casts: X.casts }, endless: true }).total;
    expect(dealt(on)).toBeGreaterThan(dealt(off));
  });

  it("Kindred: Wolf bites for 8.5 s, Q is back in 2 s inside his territory, E's pounce waits for her third attack", () => {
    const X = D.prepare({ champ: read("champions/Kindred"), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 2, E: 1, R: 1 } }, data);
    const rate = 0.558 * (1 + 0.027 * 8 * (0.7025 + 0.0175 * 8) + 0.25 * X.me.as.bonus);
    expect(X.traps.W.every).toBeCloseTo(1 / rate, 9);
    expect(X.traps.W.shots).toBe(Math.floor(8.5 * rate));
    const r = E.simulate({ build: X.build, data, target: { ...X.me, hp: { total: 99999, base: 99999, bonus: 0 }, kind: "champion" }, ranks: X.ranks, parts: X.parts, onHit: X.onHit, timed: X.timed, castTimes: X.castTimes, swings: X.swings, zone: X.zone, fight: { seconds: 30, attack: true, casts: X.casts }, endless: true });
    const at = (k: string) => r.casts.filter((c: any) => c.key === k).map((c: any) => c.t);
    const [w, w2] = at("W"), q = at("Q"), inside = q.filter((t: number) => t < w + 8.5);
    expect(w2).toBeGreaterThanOrEqual(w + 8.5 + (17 - 8.5) - 1e-9); // no haste: rank 2's 17 s
    expect(w2).toBeLessThan(w + 17.5);
    for (let i = 1; i < inside.length; i++) { expect(q[i] - q[i - 1]).toBeGreaterThanOrEqual(2 - 1e-9); expect(q[i] - q[i - 1]).toBeLessThan(2.6); }
    expect(inside.length).toBeGreaterThanOrEqual(4);
    const e = at("E")[0], attacks = r.hits.filter((h: any) => h.kind === "attack" && h.t >= e).map((h: any) => h.t);
    expect(r.hits.find((h: any) => h.slot === "E").t).toBeCloseTo(attacks[2], 9);
    // In the duel the bites after the first go on by themselves and their current-health share shrinks with the target.
    const Y = D.prepare({ champ: read("champions/LeeSin"), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 1, E: 2, R: 1 } }, data);
    const bites = D.duel(X, Y, data, { head: 30, seconds: 8.5 }).log.filter((h: any) => h.who === 0 && h.kind === "hit" && h.key === "W").map((h: any) => h.amount);
    expect(bites.length).toBeGreaterThan(4);
    expect(bites[3]).toBeLessThan(bites[1]); // the same part, a bite later
    expect(bites[2]).toBeCloseTo(bites[0], 9); // the flat part doesn't change
  });

  it("Evelynn's Demon Shade: first E empowered (80 + 4% of 1,000 max health = 120 magic before resists, vs 60 + 3% = 90), later Es plain; Sudden Impact armed only from 6", () => {
    const at = (level: number, ranks: any, conditions: string[] = []) => D.prepare({ champ: read("champions/Evelynn"), level, items: [], runes: [8143], shards: [], ranks, conditions }, data);
    const off = at(9, { Q: 5, W: 1, E: 2, R: 1 }), on = at(9, { Q: 5, W: 1, E: 2, R: 1 }, ["shade"]), early = at(3, { Q: 1, W: 1, E: 1, R: 0 }, ["shade"]);
    expect([off.empower, on.empower?.start, early.empower?.start]).toEqual([null, 1, 1]);
    expect([off.build.opt["r8143.on"], on.build.opt["r8143.on"], early.build.opt["r8143.on"]]).toEqual([undefined, 1, undefined]);
    // A 1,000-health target with no magic resist: the E casts' damage, in order.
    const target = { ...off.me, hp: { total: 1000, base: 1000, bonus: 0 }, mr: { total: 0, base: 0, bonus: 0 }, kind: "champion" };
    const eHits = (X: any) => {
      const r = E.simulate({ build: { ...X.build, runes: [] }, data, target, ranks: { ...X.ranks, E: 1 }, parts: X.parts, onHit: X.onHit, opening: ["E"], empower: X.empower, fight: { seconds: 9, attack: false, casts: X.casts.filter((c: any) => c.key === "E") }, endless: true });
      return r.hits.filter((h: any) => h.action === "E").map((h: any) => +h.dealt.toFixed(1));
    };
    expect(eHits(on)).toEqual([120, 90]);
    expect(eHits(off)).toEqual([90, 90]);
  });

  it("Bel'Veth's true form at level 9, R1, 10 Lavender: health 1,287.7 + 100 = 1,387.7; attack speed 0.67 x 1.07 = 0.7169 to 0.67 x 1.077 x 1.06 = 0.7649; nothing before R", () => {
    const at = (conditions: string[] = [], R = 1) => D.prepare({ champ: read("champions/Belveth"), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 1, E: 2, R }, counts: { P1: 10 }, conditions }, data);
    const off = at(), on = at(["trueform"]), early = at(["trueform"], 0);
    expect([off.me.hp.total, on.me.hp.total, early.me.hp.total].map((v) => +v.toFixed(1))).toEqual([1287.7, 1387.7, 1287.7]);
    expect([off.me.as.total, on.me.as.total, early.me.as.total].map((v) => +v.toFixed(4))).toEqual([0.7169, 0.7649, 0.7169]);
  });
});

describe("Kayn's Darkin Slayer (CONDITIONS)", () => {
  const at = (conditions: string[] = []) => D.prepare({ champ: read("champions/Kayn"), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 1, E: 2, R: 1 }, conditions }, data);
  // Level 9, no items: 90.242 attack damage, no bonus AD or health, so the form heals 25%. Target: 2,000 health, no armor.
  const hits = (X: any, k: string) => {
    const target = { ...X.me, hp: { total: 2000, base: 2000, bonus: 0 }, armor: { total: 0, base: 0, bonus: 0 }, kind: "champion" };
    const r = E.simulate({ build: X.build, data, target, ranks: X.ranks, parts: X.parts, onHit: X.onHit, opening: [k], fight: { seconds: 0.5, attack: false, casts: [] }, endless: true });
    const sum = (v: any[]) => +v.reduce((n, h) => n + (h.dealt ?? h.amount), 0).toFixed(2);
    return [sum(r.hits.filter((h: any) => h.action === k)), sum(r.heals)];
  };

  it("off: Q 2 x 195 = 390, W 85, R 150 and no healing; on: Q 2 x (65% x 90.242 + 6% x 2,000) = 357.31 healing 25%, R 15% x 2,000 = 300 healing 100%", () => {
    const off = at(), on = at(["darkin"]);
    expect([hits(off, "Q"), hits(off, "W"), hits(off, "R")]).toEqual([[390, 0], [85, 0], [150, 0]]);
    expect([hits(on, "Q"), hits(on, "W"), hits(on, "R")]).toEqual([[357.31, 89.33], [85, 21.25], [300, 300]]);
  });

  it("W's knock-up only in Darkin Slayer (it read as one for blue Kayn too); paragraphs of other forms still count", () => {
    const w = read("champions/Kayn").abilities.find((a: any) => a.slot === "W");
    expect([at().without, at(["darkin"]).without]).toEqual([["Darkin Slayer", "Shadow Assassin"], ["Shadow Assassin"]]);
    expect(D.ccOf(w, 1, {}, at().without)).toBeNull();
    expect(D.ccOf(w, 1, {}, at(["darkin"]).without)).toMatchObject({ seconds: 1, moved: true });
    expect(D.ccOf(ability("Q", "<keywordMajor>Mega Gnar:</keywordMajor> <status>Stuns</status> for 1 second."), 1, {}, ["Darkin Slayer"])).toMatchObject({ seconds: 1 });
  });
});

describe("Kayn's Shadow Assassin (CONDITIONS)", () => {
  const at = (conditions: string[] = []) => D.prepare({ champ: read("champions/Kayn"), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 1, E: 2, R: 1 }, conditions }, data);
  // Level 9: 20% + 20% x 8/17 = 29.41% of what each hit dealt, as magic damage. Target: 4,000 health, no armor or magic resist.
  const run = (X: any, opening: string[], fight: any) => {
    const target = { ...X.me, hp: { total: 4000, base: 4000, bonus: 0 }, armor: { total: 0, base: 0, bonus: 0 }, mr: { total: 0, base: 0, bonus: 0 }, kind: "champion" };
    return E.simulate({ build: X.build, data, target, ranks: X.ranks, parts: X.parts, onHit: X.onHit, opening, burst: X.burst, fight, endless: true });
  };

  it("reads 29.41% for 3 s from the passive; Q's 2 x 195 = 390 deals 114.71 more magic damage; off: nothing more", () => {
    expect(at(["assassin"]).burst).toMatchObject({ share: 5 / 17, seconds: 3, again: ["R"] });
    expect(at().burst).toBeNull();
    const q = (X: any) => run(X, ["Q"], { seconds: 0.5, attack: false, casts: [] }).hits.filter((h: any) => h.action === "Q").map((h: any) => [h.type, +h.dealt.toFixed(2)]);
    expect(q(at())).toEqual([["physical", 390]]);
    expect(q(at(["assassin"]))).toEqual([["physical", 390], ["magic", 114.71]]);
  });

  it("only for 3 s from the first hit, and again for 3 s from R (E 0, Q 0.5, W 1.77, R 3.03, Q 5.56: attacks at 6.57 and 7.84 get none)", () => {
    const X = at(["assassin"]);
    const r = run(X, X.opening, { seconds: 8, attack: true, casts: X.casts });
    const bursts = r.hits.filter((h: any) => h.burst).map((h: any) => +h.t.toFixed(2));
    expect(bursts).toEqual([0.25, 0.5, 1.51, 1.77, 2.78, 3.03, 4.04, 5.31, 5.56]);
    expect(r.hits.filter((h: any) => !h.burst && h.t > 6.1).length).toBe(2);
  });

  it("sets E's cooldown to the text's 10 s (19 s at rank 2 without); cast again at 10 s in a 12 s fight", () => {
    const ecd = (X: any) => X.casts.find((c: any) => c.key === "E").cd;
    expect(ecd(at())).toBe(19);
    expect(ecd(at(["assassin"]))).toBe(10);
    const es = (X: any) => {
      expect(X.me.haste.total).toBe(0);
      const r = run(X, ["E"], { seconds: 12, attack: false, casts: X.casts.filter((c: any) => c.key === "E") });
      return [...new Set([...r.hits, ...r.heals].filter((h: any) => h.action === "E" && h.t !== undefined).map((h: any) => +h.t.toFixed(2)))];
    };
    expect(es(at(["assassin"]))).toEqual([0, 10]);
    expect(es(at())).toEqual([0]);
  });

  it("takes the Shadow Assassin form (W no knock-up) and goes with neither form at once on the page (excludes)", () => {
    const w = read("champions/Kayn").abilities.find((a: any) => a.slot === "W");
    expect(at(["assassin"]).without).toEqual(["Darkin Slayer"]);
    expect(D.ccOf(w, 1, {}, at(["assassin"]).without)).toBeNull();
    expect(D.CONDITIONS.Kayn.map((c: any) => [c.key, c.excludes])).toEqual([["darkin", ["assassin"]], ["assassin", ["darkin"]]]);
  });
});

describe("Kha'Zix's evolved Q (CONDITIONS)", () => {
  const at = (conditions: string[] = [], more: any = {}) => D.prepare({ champ: read("champions/Khazix"), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 1, E: 2, R: 1 }, conditions, ...more }, data);
  const qcd = (X: any) => X.casts.find((c: any) => c.key === "Q").cd;

  it("cuts Q's 4 s cooldown by the text's 45% to 2.2 s; off, or before R is learned: 4 s", () => {
    expect(qcd(at())).toBe(4);
    expect(qcd(at(["evolvedq"]))).toBeCloseTo(2.2, 9);
    expect(qcd(at(["evolvedq"], { level: 3, ranks: { Q: 2, W: 1, E: 0, R: 0 } }))).toBe(4);
  });

  it("keeps the evolution with his ultimate down (R's rank gone, the evolution stays)", () => {
    const X = at(["evolvedq"], { ult: false });
    expect(X.ranks.R).toBe(0);
    expect(qcd(X)).toBeCloseTo(2.2, 9);
  });

  it("casts Q every 2.2 s with no haste: 0, 2.2, 4.4 in a 5 s fight (0, 4 without)", () => {
    const qs = (X: any) => {
      expect(X.me.haste.total).toBe(0);
      const target = { ...X.me, hp: { total: 99999, base: 99999, bonus: 0 }, kind: "champion" };
      const r = E.simulate({ build: X.build, data, target, ranks: X.ranks, parts: X.parts, onHit: X.onHit, opening: ["Q"], fight: { seconds: 5, attack: false, casts: X.casts.filter((c: any) => c.key === "Q") }, endless: true });
      return [...new Set(r.hits.filter((h: any) => h.action === "Q").map((h: any) => +h.t.toFixed(2)))];
    };
    expect(qs(at(["evolvedq"]))).toEqual([0, 2.2, 4.4]);
    expect(qs(at())).toEqual([0, 4]);
  });
});

describe("Kha'Zix's Unseen Threat after R, and evolved R (CONDITIONS)", () => {
  const at = (conditions: string[] = [], more: any = {}) => D.prepare({ champ: read("champions/Khazix"), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 1, E: 2, R: 1 }, conditions, ...more }, data);
  // Unseen Threat hits: the passive's first-hit part, with their times, against a target that can't die (0 MR: 78 at level 9, no bonus AD).
  const threats = (X: any) => {
    const target = { ...X.me, hp: { total: 99999, base: 99999, bonus: 0 }, mr: { ...X.me.mr, total: 0 }, kind: "champion" };
    const r = E.simulate({ build: X.build, data, target, ranks: X.ranks, parts: X.parts, onHit: X.onHit, recasts: X.recasts, opening: X.opening, fight: { seconds: 6, attack: true, casts: X.casts }, endless: true });
    return r.hits.filter((h: any) => h.label === "P first hit").map((h: any) => [+h.t.toFixed(2), +h.dealt.toFixed(2)]);
  };

  it("lands 78 magic on the first attack after R and after its recast (combo R E Q AA W AA R AA Q)", () => {
    expect(at().recasts.R).toEqual([{ parts: [], rearm: true }]);
    expect(threats(at())).toEqual([[0.75, 78], [3.28, 78]]); // R, E, Q take 0.25 s each, then the attack
  });

  it("never before 6: no R, no Unseen Threat (arriving unseen isn't counted); none with the ultimate down", () => {
    expect(threats(at([], { level: 3, ranks: { Q: 2, W: 1, E: 0, R: 0 } }))).toEqual([]);
    expect(threats(at([], { ult: false }))).toEqual([]);
  });

  it("evolved R: a second recast and one more attack in the combo, so a third Unseen Threat; not before R is learned", () => {
    const X = at(["evolvedr"]);
    expect(X.recasts.R).toHaveLength(2);
    expect(X.opening.slice(-3)).toEqual(["Q", "R", "A"]);
    expect(threats(X).map(([, d]: any) => d)).toEqual([78, 78, 78]);
    expect(at(["evolvedr"], { ult: false }).recasts.R).toHaveLength(1);
    expect(at(["evolvedr"], { level: 3, ranks: { Q: 2, W: 1, E: 0, R: 0 } }).opening).not.toContain("R");
  });
});

describe("summons that fight by themselves (SUMMONS)", () => {
  const side = (id: string, ranks: any, level = 9) => D.prepare({ champ: read(`champions/${id}`), level, items: [], runes: [], shards: [], ranks }, data);
  const dummy = () => { const Y = side("LeeSin", { Q: 5, W: 1, E: 2, R: 1 }); Y.me = { ...Y.me, hp: { ...Y.me.hp, total: 99999 } }; return Y; };

  it("Daisy: 70 magic every 1/0.975 s from her cast on; every third attack adds 90 and stuns for 1 s, 3 s apart at least", () => {
    const Y = dummy(), log = D.duel(side("Ivern", { Q: 3, W: 1, E: 4, R: 1 }), Y, data, { seconds: 12, head: 12 }).log.filter((e: any) => e.key === "Daisy");
    const hits = log.filter((e: any) => e.kind === "hit"), got = 100 / (100 + Y.me.mr.total);
    expect(hits.slice(0, 6).map((e: any) => +(e.amount / got).toFixed(4))).toEqual([70, 70, 160, 70, 70, 160]);
    expect(hits[1].t - hits[0].t).toBeCloseTo(1 / 0.975, 9);
    const stuns = log.filter((e: any) => e.kind === "cc");
    expect(stuns.slice(0, 2).map((e: any) => e.t)).toEqual([hits[2].t, hits[5].t]);
    expect(stuns[0].amount).toBeCloseTo(1, 9);
    expect(side("Ivern", { Q: 2, W: 1, E: 1, R: 0 }, 4).summons).toEqual({});
  });

  it("Zyra's plants: 0.8 attacks a second for 8 s after each Q and E, half damage while an earlier plant stands", () => {
    const Y = dummy(), X = side("Zyra", { Q: 5, W: 1, E: 2, R: 0 });
    const hits = D.duel(X, Y, data, { seconds: 6, head: 6 }).log.filter((e: any) => e.key === "Plant");
    const full = (15 + 60 * 8 / 17) * 100 / (100 + Y.me.mr.total); // 15-75 by level
    expect(X.summons.E.hits).toHaveLength(7);
    expect(X.summons.E.hits[1].after - X.summons.E.hits[0].after).toBeCloseTo(1.25, 9);
    expect(new Set(hits.map((e: any) => e.amount.toFixed(4)))).toEqual(new Set([full.toFixed(4), (full / 2).toFixed(4)]));
    expect(hits[0].amount).toBeCloseTo(full, 6);
  });
});

describe("Hail of Blades", () => {
  it("speeds up three attacks, one more per attack reset, then stops until 10 s after the first", () => {
    const side = (id: string, runes: number[]) => D.prepare({ champ: read(`champions/${id}`), level: 9, items: [], runes, shards: [], ranks: { Q: 5, W: 1, E: 2, R: 1 } }, data);
    const Y = side("LeeSin", []); Y.me = { ...Y.me, hp: { ...Y.me.hp, total: 99999 } };
    const times = (opening: string[]) => {
      const log = D.duel({ ...side("Chogath", [9923]), opening, casts: [] }, Y, data, { seconds: 13, head: 13 }).log;
      return [...new Set<number>(log.filter((e: any) => e.who === 0 && e.key === "A").map((e: any) => e.t))];
    };
    const slow = side("Chogath", []).me.as.total, fast = side("Chogath", [9923]).me.as.total;
    const gaps = (t: number[]) => t.slice(1).map((x, i) => +(1 / (x - t[i])).toFixed(3)), at = (n: number) => +n.toFixed(3);
    expect(gaps(times(["A"])).slice(0, 4)).toEqual([at(fast), at(fast), at(slow), at(slow)]);
    const t = times(["A"]), again = t.findIndex((x) => x >= 10);
    expect(gaps(t)[again]).toBe(at(fast));
    const reset = gaps(times(["A", "A", "E", "A", "A"])); // E right after the second attack brings the third at once, and a fourth fast one
    expect([reset[0], reset[2], reset[3]]).toEqual([at(fast), at(fast), at(slow)]);
  });
});

describe("passives that land by themselves (PROCS)", () => {
  const side = (id: string, more: any = {}) => D.prepare({ champ: read(`champions/${id}`), level: 1, items: [], runes: [], shards: [], ranks: { Q: 1, W: 0, E: 0, R: 0 }, ...more }, data);
  const fight = (X: any, opening: string[], seconds = 6) => {
    const Y = side("LeeSin"); Y.me = { ...Y.me, hp: { ...Y.me.hp, total: 100000 } };
    const log = D.duel({ ...X, opening, casts: [] }, Y, data, { seconds, head: seconds }).log.filter((e: any) => e.who === 0);
    return { Y, p: log.filter((e: any) => e.key === "P"), a: [...new Set<number>(log.filter((e: any) => e.key === "A").map((e: any) => e.t))] };
  };

  it("Skarner's quake: nothing for two hits, 5% max health at the third, then the share of 4 s since the last", () => {
    const { Y, p, a } = fight(side("Skarner", { ranks: { Q: 0, W: 0, E: 0, R: 0 } }), ["A"]);
    const full = 5000 * 100 / (100 + Y.me.mr.total);
    expect(p[0].t).toBe(a[2]);
    expect(p[0].amount).toBeCloseTo(full, 6);
    expect(p[1].amount).toBeCloseTo(full * (a[3] - a[2]) / 4, 6);
  });

  it("Briar's bleed: 10 (+50% bonus AD) over 5 s, a quarter more per stack, minus what the last one had left", () => {
    const X = side("Briar", { ranks: { Q: 0, W: 0, E: 0, R: 0 } }), { Y, p, a } = fight(X, ["A"]);
    const full = (10 + 0.5 * X.me.ad.bonus) * 100 / (100 + Y.me.armor.total), h = p.filter((e: any) => e.kind === "hit");
    expect(h[0].amount).toBeCloseTo(full, 6);
    expect(h[1].amount).toBeCloseTo(full * (1.25 - (1 - (a[1] - a[0]) / 5)), 6);
  });

  it("Vi's shield is 10% of her max health, not again within 16 s; Sejuani's Frozen hit only after a stun; Zac's goo with its toggle", () => {
    const vi = side("Vi"), s = fight(vi, ["Q", "A", "Q"], 5).p.filter((e: any) => e.kind === "shield");
    expect(s.map((e: any) => e.amount)).toEqual([expect.closeTo(vi.me.hp.total / 10, 6)]);
    expect(side("Sejuani").parts.P[0]).toMatchObject({ on: "first", reset: ["E", "R"], start: false });
    expect([side("Zac").procs, side("Zac", { conditions: ["goo"] }).procs?.P.by]).toEqual([null, ["Q", "W", "E", "R"]]);
  });
});

describe("Zaahen's Determination (GROWS)", () => {
  const side = (id: string, more: any = {}) => D.prepare({ champ: read(`champions/${id}`), level: 1, items: [], runes: [], shards: [], ranks: { Q: 0, W: 0, E: 0, R: 0 }, ...more }, data);

  it("1.5% attack damage a hit, doubled at 12; with the revive ready he comes back once with 30% health", () => {
    const X = side("Zaahen"), Y = side("LeeSin");
    Y.me = { ...Y.me, hp: { ...Y.me.hp, total: 100000 }, ad: { ...Y.me.ad, total: 0, bonus: 0, base: 0 } };
    const hits = D.duel(X, Y, data, { seconds: 30, head: 30 }).log.filter((e: any) => e.who === 0 && e.key === "A").map((e: any) => e.amount);
    expect(hits[1] / hits[0]).toBeCloseTo(1.015, 6);
    expect(hits[11] / hits[0]).toBeCloseTo(1 + 11 * 0.015, 6);
    expect(hits[14] / hits[0]).toBeCloseTo(1 + 24 * 0.015, 6);

    const lee = side("LeeSin"); lee.me = { ...lee.me, hp: { ...lee.me.hp, total: 100000 } };
    const back = (conditions: string[]) => { const Z = side("Zaahen", { conditions }); Z.me = { ...Z.me, hp: { ...Z.me.hp, total: 1200 } }; return D.duel(Z, lee, data, { seconds: 60 }); };
    const off = back([]), on = back(["revive"]), r = on.log.filter((e: any) => e.kind === "revive");
    expect(off.log.some((e: any) => e.kind === "revive")).toBe(false);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ who: 0, t: off.time, until: off.time + 4 });
    expect(r[0].amount).toBeCloseTo(360, 6);
    expect(on.log.filter((e: any) => e.t > off.time + 1e-9 && e.t < off.time + 4 - 1e-6)).toEqual([]);
    expect([on.winner, on.time > off.time + 4]).toEqual([1, true]);
  });

  it("Sejuani's bola deals its smaller number up close, the larger thrown from afar", () => {
    const parts = (conditions: string[]) => side("Sejuani", { level: 6, ranks: { Q: 1, W: 1, E: 1, R: 1 }, conditions }).parts.R.map((p: any) => p.times);
    expect([parts([]), parts(["bola"])]).toEqual([[1, 0], [0, 1]]);
  });
});

describe("Briar's frenzy and scream, Skarner's Q and R", () => {
  const side = (id: string, ranks: any, conditions: string[] = []) => D.prepare({ champ: read(`champions/${id}`), level: 9, items: [], runes: [], shards: [], ranks: { Q: 0, W: 0, E: 0, R: 0, ...ranks }, conditions }, data);
  const fight = (X: any, opening: string[], seconds = 9, casts: any[] = X.casts.map((c: any) => ({ ...c, combo: true }))) => {
    const Y = side("LeeSin", {}); Y.me = { ...Y.me, hp: { ...Y.me.hp, total: 100000 } };
    return { Y, log: D.duel({ ...X, opening, casts }, Y, data, { seconds, head: seconds }).log.filter((e: any) => e.who === 0) };
  };
  const at = (log: any[], key: string, kind = "hit") => [...new Set<number>(log.filter((e) => e.key === key && e.kind === kind).map((e) => e.t))];

  it("Briar's E lands after 1 s, stuns only into a wall, and ends W's attack speed; R never stuns her prey", () => {
    const X = side("Briar", { W: 1, E: 1, R: 1 }), { log } = fight(X, ["W", "A", "A", "E"]);
    const a = at(log, "A"), e = at(log, "E")[0], per = 1 / X.me.as.total;
    expect(a[1] - a[0]).toBeCloseTo(1 / (X.me.as.total + 0.55 * 0.669), 6);
    expect(e - (a[1] + (a[1] - a[0]) / 5)).toBeCloseTo(1, 6);
    expect(a[4] - a[3]).toBeCloseTo(per, 6);
    expect(log.filter((x: any) => x.kind === "cc")).toEqual([]);
    const wall = fight(side("Briar", { E: 1 }, ["wall"]), ["E"]).log;
    expect(at(wall, "E", "cc")).toEqual(at(wall, "E"));
    expect(at(fight(X, ["R"]).log, "R", "cc")).toEqual([]);
  });

  it("her casts cost 5% of her current health", () => {
    const X = side("Briar", { Q: 1 }), Y = side("LeeSin", {});
    Y.me = { ...Y.me, hp: { ...Y.me.hp, total: 100000 } };
    const r = D.duel({ ...X, opening: ["Q"], casts: X.casts.map((c: any) => ({ ...c, combo: true })) }, Y, data, { seconds: 0.1, head: 1 });
    expect(r.left[0]).toBeCloseTo(X.me.hp.total * 0.95, 6);
  });

  it("Skarner's Q comes back its cooldown after the third empowered attack; he can't attack while R drags", () => {
    const X = side("Skarner", { Q: 5 }), log = fight(X, ["Q", "A"], 14, X.casts).log;
    const q = log.filter((e: any) => e.key === "A").reduce((m: any, e: any) => m.set(e.t, (m.get(e.t) ?? 0) + 1), new Map());
    const strong = [...q].filter(([, n]: any) => n > 1).map(([t]: any) => t), cd = 3 * 100 / (100 + X.me.haste.total);
    expect(strong[3] - strong[2]).toBeGreaterThanOrEqual(cd);
    const r = fight(side("Skarner", { R: 1 }), ["R", "A"]).log;
    expect(at(r, "A")[0] - at(r, "R")[0]).toBeCloseTo(2.25, 6);
  });
});

describe("resists that build up (PLATES), bullets that cut E (CUTS), recast windows", () => {
  const side = (id: string, ranks: any, conditions: string[] = []) => D.prepare({ champ: read(`champions/${id}`), level: 1, items: [], runes: [], shards: [], ranks: { Q: 0, W: 0, E: 0, R: 0, ...ranks }, conditions }, data);
  const tough = (X: any) => ({ ...X, me: { ...X.me, hp: { ...X.me.hp, total: 100000 } } });

  it("Wukong's armor grows 4.5 a hit up to 5 times; Graves' by 2 x 7 at each E", () => {
    const taken = (X: any, opening: string[], casts: any[] = []) => {
      const Y = tough(side("LeeSin", {})), r = D.duel({ ...tough(X), opening, casts }, Y, data, { seconds: 14, head: 0.1 });
      const hits = r.log.filter((e: any) => e.who === 1 && e.key === "A").map((e: any) => e.amount);
      return { hits, raw: Y.me.ad.total, armor: hits.map((h: number) => Y.me.ad.total * 100 / h - 100 - X.me.armor.total) };
    };
    const w = taken(side("MonkeyKing", {}), ["A"]).armor;
    expect(w[0]).toBeCloseTo(4.5, 6);
    expect(w.at(-1)).toBeCloseTo(22.5, 6);
    const g = side("Graves", { E: 1 });
    expect(taken(g, ["E", "A"], g.casts.map((c: any) => ({ ...c, combo: true }))).armor[0]).toBeCloseTo(14, 6);
    expect(side("Graves", { E: 1 }, ["grit"]).plates).toEqual([]);
  });

  it("Graves' E comes back 2 s sooner for each attack (4 bullets of 0.5 s)", () => {
    const X = tough(side("Graves", { E: 1 })), Y = tough(side("LeeSin", {}));
    const r = E.simulate({ build: X.build, data, target: { ...Y.me, kind: "champion" }, ranks: X.ranks, parts: X.parts, onHit: X.onHit, opening: ["E"], recasts: {}, castTimes: X.castTimes, cuts: X.cuts, swings: X.swings, fight: { seconds: 30, attack: true, casts: X.casts }, endless: true } as any);
    const [a, b] = r.casts.filter((c: any) => c.key === "E").map((c: any) => c.t);
    const n = new Set(r.hits.filter((h: any) => h.action === "A" && h.t >= a && h.t < b).map((h: any) => h.t)).size;
    expect(b - a).toBeGreaterThanOrEqual(16 - 2 * n - 1e-6);
    expect(b - a).toBeLessThan(16 - 2 * (n - 1) + 1e-6);
  });

  it("a recast past its window is dropped (Lee's Q2, 3 s), one before its delay waits (Naafiri's Q2, 0.5 s)", () => {
    const at = (id: string, opening: string[]) => { const X = side(id, { Q: 1 }); return D.duel({ ...tough(X), opening, casts: X.casts.map((c: any) => ({ ...c, combo: true })) }, tough(side("LeeSin", {})), data, { seconds: 9, head: 9 }).log.filter((e: any) => e.who === 0 && e.key === "Q" && e.kind === "hit").map((e: any) => +e.t.toFixed(2)); };
    expect(new Set(at("LeeSin", ["Q", "wait2", "Q"])).size).toBe(2);
    expect(new Set(at("LeeSin", ["Q", "wait3", "Q"])).size).toBe(1);
    expect([...new Set(at("Naafiri", ["Q", "Q"]))]).toEqual([0, 0.5]);
  });
});

describe("Graves' two shells (SHELLS) and attacks between casts (weaves)", () => {
  const side = (id: string, ranks: any, items: string[] = [], level = 1) => D.prepare({ champ: read(`champions/${id}`), level, items, runes: [], shards: [], ranks: { Q: 0, W: 0, E: 0, R: 0, ...ranks } }, data);
  const tough = (X: any) => ({ ...X, me: { ...X.me, hp: { ...X.me.hp, total: 100000 } } });
  const shots = (X: any, opening: string[]) => [...new Set(D.duel({ ...tough(X), opening, casts: X.casts.map((c: any) => ({ ...c, combo: true })) }, tough(side("LeeSin", {})), data, { seconds: 9, head: 9 }).log.filter((e: any) => e.who === 0 && e.key === "A" && e.kind === "hit").map((e: any) => e.t))] as number[];

  it("every second gap is the reload, which bonus attack speed shortens less; E mid-reload gives one shot, then a full reload", () => {
    const X = side("Graves", { E: 1 }, ["3006"]), wait = 1 / X.me.as.total;
    const reload = 1 / (1 / 2.08 + (0.65114 - 1 / 2.08) * X.me.as.bonus / 1.5);
    expect(X.me.as.bonus).toBeGreaterThan(0);
    expect(reload).toBeGreaterThan(wait);
    const t = shots(X, ["A"]);
    expect(t[1] - t[0]).toBeCloseTo(wait, 6);
    expect(t[2] - t[1]).toBeCloseTo(reload, 6);
    expect(t[3] - t[2]).toBeCloseTo(wait, 6);
    const e = shots(X, ["A", "A", "E", "A"]);
    expect(e[2] - e[1]).toBeLessThan(wait);
    expect(e[3] - e[2]).toBeCloseTo(reload, 6);
  });

  it("weaves moves the next attack between two casts in a row", () => {
    const o = D.weaves({ opening: ["E", "Q", "A", "A", "W", "A"], combo: "E Q EAA AA W AA" });
    expect(o).toEqual([{ opening: ["E", "A", "Q", "A", "W", "A"], combo: "E EAA Q AA W AA" }]);
  });
});

describe("Aatrox's healing and Deathbringer Stance, Rek'Sai going under again (REBURROWS)", () => {
  const side = (id: string, level: number, ranks: any, conditions: string[] = []) => D.prepare({ champ: read(`champions/${id}`), level, items: [], runes: [], shards: [], ranks: { Q: 0, W: 0, E: 0, R: 0, ...ranks }, conditions }, data);
  const tough = (X: any) => ({ ...X, me: { ...X.me, hp: { ...X.me.hp, total: 100000 } } });
  const events = (X: any, Y: any, _: any, seconds: number) => { D.duel(X, Y, data, { seconds }); return X.vs.get(Y).events; }; // before health caps the healing
  const log = (X: any, seconds: number) => D.duel(X, tough(side("LeeSin", 1, {})), data, { seconds, head: seconds }).log.filter((e: any) => e.who === 0);

  it("World Ender fears no champion; E heals 16% of damage, 1.5x with R rank 1", () => {
    const X = side("Aatrox", 6, { E: 1, R: 1 });
    expect(log(X, 5).filter((e: any) => e.kind === "cc")).toEqual([]);
    const heals = events(X, side("LeeSin", 1, {}), data, 14).filter((e: any) => e.kind === "heal" && e.key === "vamp");
    const hits = events(X, side("LeeSin", 1, {}), data, 14).filter((e: any) => e.kind === "hit");
    const on = (t: number) => hits.find((h: any) => Math.abs(h.t - t) < 1e-9).amount;
    const during = heals.find((e: any) => e.t > 1 && e.t < 9), after = heals.find((e: any) => e.t > 11);
    expect(during.amount / on(during.t)).toBeCloseTo(0.16 * 1.5, 6);
    expect(after.amount / on(after.t)).toBeCloseTo(0.16, 6);
  });

  it("the stance is ready with its toggle, else 22 s away, 2 s less for each attack, and heals what it deals", () => {
    const stance = (c: string[]) => { const l = events(side("Aatrox", 1, { W: 1 }, c), side("LeeSin", 1, {}), data, 25).filter((e: any) => e.kind === "hit" && e.type === "magic"); return l.map((e: any) => e.t); };
    const X = side("Aatrox", 1, {}), at = 1 / X.me.as.total;
    const ts = (c: string[]) => events(side("Aatrox", 1, {}, c), side("LeeSin", 1, {}), data, 25).filter((e: any) => e.kind === "hit" && e.type === "magic").map((e: any) => e.t);
    expect(ts(["stance"])[0]).toBe(0);
    // Attack n (from 0) comes at n x at with n x 2 s off: the first with n x (at + 2) >= 22.
    expect(ts([])[0]).toBeCloseTo(Math.ceil(22 / (at + 2)) * at, 6);
    expect(stance([]).length).toBeGreaterThan(0);
  });

  it("Rek'Sai surfaces again 10 s after the first Un-burrow at rank 1, 1 s under each time; only bestOrders adds it", () => {
    const X = side("RekSai", 3, { Q: 1, W: 1, E: 1 });
    expect(X.again.map((c: any) => [c.key, c.cd])).toEqual([["W2", 10], ["Q2", 10]]);
    const ups = (Z: any) => log(tough(Z), 16).filter((e: any) => e.kind === "cc" && e.key === "W2").map((e: any) => e.t);
    expect(ups(X)).toHaveLength(1);
    const two = ups({ ...X, casts: [...X.casts, ...X.again], channeled: ["W2"] });
    expect(two).toHaveLength(2);
    expect(two[1] - two[0]).toBeGreaterThanOrEqual(11 - 1e-6);
    expect(two[1] - two[0]).toBeLessThan(12);
  });
});

describe("combo steps still on cooldown", () => {
  it("cost nothing unless the ability can be pressed again (Lillia's Q no, Nunu's E yes)", () => {
    const p = (who: string, ranks: any) => D.prepare({ champ: read(`champions/${who}`), level: 3, items: [], runes: [], shards: [], ranks }, data);
    /** When the next cast lands, with key pressed once and twice. */
    const later = (id: string, key: string, then: string) => [[key, then], [key, key, then]].map((opening) =>
      D.duel({ ...p(id, { Q: 1, W: 1, E: 1, R: 0 }), opening }, p("LeeSin", { Q: 0, W: 0, E: 0, R: 0 }), data, { seconds: 6 }).log.find((e: any) => e.who === 0 && e.kind === "hit" && e.key === then).t);
    const lillia = later("Lillia", "Q", "W"), nunu = later("Nunu", "E", "Q");
    expect(lillia[1]).toBeCloseTo(lillia[0], 6);
    expect(nunu[1]).toBeCloseTo(nunu[0] + 0.25, 6);
  });
});

describe("the order search and ultimates", () => {
  it("Karthus' one R never takes the places of his three Qs", () => {
    const X = D.prepare({ champ: read("champions/Karthus"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 } }, data);
    const all = D.orders(X).map((o: any) => o.opening.filter((k: string) => k === "R").length);
    expect(all.length).toBeGreaterThan(1);
    expect(new Set(all)).toEqual(new Set([1]));
  });
});

describe("channels crowd control ends (breaks in HELD)", () => {
  const side = (id: string, ranks: any) => { const X = D.prepare({ champ: read(`champions/${id}`), level: 6, items: [], runes: [], shards: [], ranks: { Q: 0, W: 0, E: 0, R: 0, ...ranks } }, data); return { ...X, me: { ...X.me, hp: { ...X.me.hp, total: 100000 } } }; };
  // Lee Sin's kick, his only ability, lands at head: against no kick at all.
  const fight = (id: string, ranks: any, head: number, seconds = 25) => {
    const [off, on] = [0, 1].map((R) => D.duel(side(id, ranks), side("LeeSin", { R }), data, { head, seconds }).log);
    return { off: off.filter((e: any) => e.who === 0), on: on.filter((e: any) => e.who === 0), stun: on.find((e: any) => e.who === 1 && e.kind === "cc")?.t };
  };
  const hits = (log: any[], key: string) => log.filter((e) => e.kind === "hit" && e.key === key);

  it("Karthus R is lost, its long cooldown running; Nunu R explodes at once for the share he channeled, his shield up from the start", () => {
    const k = fight("Karthus", { R: 1 }, 1);
    expect(hits(k.off, "R").length).toBe(1);
    expect(k.stun).toBeLessThan(3);
    expect(hits(k.on, "R")).toEqual([]);
    const n = fight("Nunu", { R: 1 }, 2.5), start = n.on.find((e: any) => e.kind === "shield").t;
    expect(hits(n.off, "R")[0].t).toBeCloseTo(start + 3, 6);
    expect(hits(n.on, "R").map((e: any) => [e.t, e.amount])).toEqual([[n.stun, expect.closeTo(hits(n.off, "R")[0].amount * (n.stun - start) / 3, 4)]]);
  });

  it("Bel'Veth E: no strikes after the stun, her damage reduction off, and the next one only after the full cooldown", () => {
    const { on, stun } = fight("Belveth", { E: 1 }, 0.5), start = on.find((e: any) => e.kind === "guard").t;
    expect(on.find((e: any) => e.kind === "unguard").t).toBe(stun);
    const after = hits(on, "E").filter((e: any) => e.t > stun);
    expect(after.length).toBeGreaterThan(0);
    expect(after[0].t).toBeGreaterThanOrEqual(start + 24 - 1e-6);
  });
});

describe("healing from abilities (Fiddlesticks W, Lee Sin W2, Ambessa R, Udyr W, Elise P)", () => {
  const side = (id: string, level: number, ranks: any) => D.prepare({ champ: read(`champions/${id}`), level, items: [], runes: [], shards: [], ranks: { Q: 0, W: 0, E: 0, R: 0, ...ranks } }, data);
  const events = (X: any, seconds = 12) => { const Y = side("LeeSin", 1, {}); D.duel(X, Y, data, { seconds }); return X.vs.get(Y).events; }; // before health caps the healing
  const near = (n: number) => expect.closeTo(n, 6);
  const tough = (X: any) => ({ ...X, me: { ...X.me, hp: { ...X.me.hp, total: 100000 } } });

  it("Bountiful Harvest rank 1 heals 25% of its 120 before resists over 8 ticks, comes back 60% sooner, and ends when he is stunned", () => {
    const X = side("Fiddlesticks", 1, { W: 1 }), e = events(X), heals = e.filter((x: any) => x.kind === "heal");
    expect(heals.slice(0, 7).map((h: any) => h.amount)).toEqual(Array(7).fill(near(120 * 0.25 / 8)));
    const casts = [...new Set(e.filter((x: any) => x.kind === "hit" && x.key === "W").map((x: any) => x.chan.end - 2))] as number[];
    expect(casts[1] - casts[0]).toBeCloseTo(2 + 8 * 0.4, 6);
    // Lee Sin's kick lands half a second in: only the ticks before it.
    const Y = side("LeeSin", 6, { R: 1 });
    const log = D.duel(X, Y, data, { seconds: 4, head: 0.6 }).log, stun = log.find((x: any) => x.who === 1 && x.kind === "cc").t;
    expect(stun).toBeLessThan(2);
    const drains = log.filter((x: any) => x.who === 0 && x.key === "W");
    expect(drains.length).toBeGreaterThan(0);
    expect(drains.filter((x: any) => x.t > stun)).toEqual([]);
    const next = D.duel(tough(X), Y, data, { seconds: 20, head: 0.6 }).log.find((x: any) => x.who === 0 && x.key === "W" && x.t > stun);
    expect(next.t).toBeGreaterThanOrEqual(10 - 1e-6); // nothing back: the full 10 s
  });

  it("each heals its share: Lee Sin 10% after W2, Ambessa 15% of abilities only, Udyr 15% of two attacks, Elise 6 a spider attack", () => {
    const share = (e: any[], key: string) => { const h = e.filter((x) => x.kind === "hit" && x.key === key), v = e.filter((x) => x.kind === "heal" && x.key === "vamp"); return h.map((x) => (v.find((y) => Math.abs(y.t - x.t) < 1e-9)?.amount ?? 0) / x.amount); };
    const lee = share(events(side("LeeSin", 1, { W: 1 })), "A");
    expect(lee[0]).toBe(0);
    expect(lee).toContainEqual(near(0.1));
    const amb = events(side("Ambessa", 6, { Q: 1, R: 1 }));
    expect(share(amb, "Q")[0]).toBeCloseTo(0.15, 6);
    expect(Math.max(...share(amb, "A"))).toBe(0);
    expect(share(events(side("Udyr", 1, { W: 1 })), "A").filter((x) => x > 0).slice(0, 2)).toEqual([near(0.15), near(0.15)]);
    const elise = events(side("Elise", 1, { Q: 1 })).filter((x: any) => x.kind === "heal").map((x: any) => x.amount);
    expect(elise.length).toBeGreaterThan(0);
    expect(new Set(elise)).toEqual(new Set([6]));
  });
});

describe("Yun Tal Wildarrows", () => {
  it("Flurry's 30% attack speed lasts 6 s from the first attack, not the whole fight", () => {
    const side = (items: number[]) => D.prepare({ champ: read("champions/Kindred"), level: 9, items, runes: [], shards: [], ranks: { Q: 0, W: 0, E: 0, R: 0 } }, data);
    const Y = side([]); Y.me = { ...Y.me, hp: { ...Y.me.hp, total: 99999 } };
    const X = side([3032]), t = D.duel(X, Y, data, { seconds: 12, head: 12 }).log.filter((e: any) => e.who === 0 && e.key === "A").map((e: any) => e.t);
    const rate = (i: number) => 1 / (t[i + 1] - t[i]), late = t.findIndex((x: number) => x >= 6);
    expect(rate(0)).toBeCloseTo(X.me.as.total, 6);
    expect(rate(0) - rate(late)).toBeCloseTo(0.3 * read("champions/Kindred").stats.asRatio, 6);
  });
});

describe("abilities that hit more than once", () => {
  const side = (id: string, more: any = {}) => D.prepare({ champ: read(`champions/${id}`), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 1, E: 2, R: 1 }, ...more }, data);
  const dummy = () => { const Y = side("LeeSin"); Y.me = { ...Y.me, hp: { ...Y.me.hp, total: 99999 } }; return Y; };
  const hits = (X: any, Y: any, key: string) => D.duel(X, Y, data, { seconds: 8, head: 8 }).log.filter((e: any) => e.kind === "hit" && e.who === 0 && e.key === key);
  const play = (id: string, opening: string[]) => ({ ...side(id), opening, casts: [] });

  it("Zed: Q counts once more per shadow up; Death Mark ends 3.95 s after the cast with AD + 25% of what he dealt meanwhile", () => {
    const Y = dummy(), one = hits(play("Zed", ["Q"]), Y, "Q")[0].amount;
    expect(hits(play("Zed", ["W", "Q"]), Y, "Q")[0].amount).toBeCloseTo(2 * one, 6);
    expect(hits(play("Zed", ["W", "R", "Q"]), Y, "Q")[0].amount).toBeCloseTo(3 * one, 6);
    const X = play("Zed", ["R", "Q"]), log = D.duel(X, Y, data, { seconds: 8, head: 8 }).log.filter((e: any) => e.kind === "hit" && e.who === 0);
    const pop = log.find((e: any) => e.key === "R"), during = log.filter((e: any) => e.key !== "R" && e.t >= 0.95 && e.t < 3.95).reduce((v: number, e: any) => v + e.amount, 0);
    expect(pop.t).toBeCloseTo(3.95, 9);
    expect(pop.amount).toBeCloseTo(X.me.ad.total * 100 / (100 + Y.me.armor.total) + 0.25 * during, 6);
  });

  it("Cho'Gath's E rides three attacks; Ambessa's E strikes twice; Aatrox's W again after 1.5 s with Chains pull on", () => {
    const Y = dummy();
    expect(side("Chogath").parts.E[0]).toMatchObject({ on: "attack", after: 3, times: 1 });
    expect(side("Ambessa").parts.E[0].times).toBe(2);
    const w = (conditions: string[]) => hits({ ...side("Aatrox", { conditions }), opening: ["W"], casts: [] }, Y, "W");
    expect(w([])).toHaveLength(1);
    const [a, b] = w(["pull"]);
    expect([b.t - a.t, b.amount / a.amount]).toEqual([expect.closeTo(1.5, 9), expect.closeTo(1, 9)]);
  });
});

describe("Shaco's boxes set (CONDITIONS)", () => {
  const shaco = (conditions: string[] = [], ranks: any = { Q: 1, W: 1, E: 1, R: 0 }) => D.prepare({ champ: read("champions/Shaco"), level: 3, items: [], runes: [], shards: [], ranks, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);

  it("sets two boxes with W cast 5 s before; off, or W unlearned: none", () => {
    expect(shaco(["boxes"])).toMatchObject({ set: ["W", "W"], before: { W: 5 } });
    expect(shaco().set).toEqual([]);
    expect(shaco(["boxes"], { Q: 1, W: 0, E: 1, R: 0 }).set).toEqual([]);
  });

  it("both go off at 0, before his Q: 25 magic each (rank 1, no AP) and a 0.5 s fear; Lee's first act waits for it", () => {
    const Y = lee(), r = D.duel(shaco(["boxes"]), Y, data);
    const box = 25 * 100 / (100 + Y.me.mr.total);
    const start = r.log.filter((e: any) => e.t === 0 && e.who === 0);
    expect(start.map((e: any) => [e.kind, e.key])).toEqual([["hit", "W"], ["hit", "W"], ["hit", "Q"], ["cc", "W"], ["cc", "W"]]);
    expect(start[0].amount).toBeCloseTo(box, 6);
    expect(start[3].amount).toBeCloseTo(0.5, 9);
    expect(Math.min(...r.log.filter((e: any) => e.who === 1).map((e: any) => e.t))).toBeCloseTo(0.5, 9);
  });

  it("a box fires 10 times, every 0.5 s, on through Shaco's own stuns; one cast in the fight arms for 2 s first", () => {
    const tough = () => { const Y = lee(); Y.me = { ...Y.me, hp: { ...Y.me.hp, total: 99999 } }; return Y; };
    const w = (X: any) => D.duel(X, tough(), data, { seconds: 9 }).log.filter((e: any) => e.who === 0 && e.key === "W");
    const set = w(shaco(["boxes"])).filter((e: any) => e.kind === "hit" && e.t < 5);
    expect(set.map((e: any) => +e.t.toFixed(2))).toEqual(Array.from({ length: 10 }, (_, i) => [i / 2, i / 2]).flat());
    expect(new Set(set.map((e: any) => e.amount.toFixed(6))).size).toBe(1);
    const X = shaco(), cast = E.simulate({ build: X.build, data, target: { ...X.me, kind: "champion" }, ranks: X.ranks, parts: X.parts, onHit: X.onHit, opening: X.opening, castTimes: X.castTimes, fight: { seconds: 9, attack: true, casts: X.casts }, endless: true }).casts.find((c: any) => c.key === "W").t;
    const thrown = w(shaco()), hits = thrown.filter((e: any) => e.kind === "hit");
    expect(hits).toHaveLength(10);
    expect(hits[0].t).toBeGreaterThanOrEqual(cast + 2);
    expect(thrown.find((e: any) => e.kind === "cc").t).toBeCloseTo(hits[0].t, 9);
    expect(hits[9].t - hits[0].t).toBeCloseTo(4.5, 9);
  });

  it("R: his clone deals 60% of each of his attacks for 18 s, then explodes", () => {
    const X = D.prepare({ champ: read("champions/Shaco"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 3, R: 1 } }, data);
    const Y = lee(); // a target that never acts, so no stun or shield moves anything
    Y.me = { ...Y.me, hp: { ...Y.me.hp, total: 99999 } };
    const log = D.duel(X, Y, data, { head: 30 }).log.filter((e: any) => e.who === 0 && e.kind === "hit");
    const own = log.filter((e: any) => e.key === "A"), clone = log.filter((e: any) => e.key === "Clone"), r = log.filter((e: any) => e.key === "R");
    const cast = r[0].t - 18;
    expect(cast).toBeLessThan(2); // in the opening
    const beside = own.filter((e: any) => e.t > cast + 0.5 && e.t <= cast + 18);
    expect(clone.map((e: any) => e.t.toFixed(6))).toEqual(beside.map((e: any) => e.t.toFixed(6)));
    expect(clone[0].amount).toBeCloseTo(beside[0].amount * 0.6, 6);
  });

  it("From behind: the attack after Q crits for 1.6x, Q's damage too, and adds Backstab; later attacks are plain", () => {
    const hits = (c: string[]) => {
      const X = shaco(c), target = { ...X.me, armor: { total: 0, base: 0, bonus: 0 }, hp: { total: 99999, base: 99999, bonus: 0 }, kind: "champion" };
      const r = E.simulate({ build: X.build, data, target, ranks: X.ranks, parts: X.parts, onHit: X.onHit, opening: X.opening, fight: { seconds: 6, attack: true, casts: X.casts }, endless: true });
      const at = r.hits.filter((h: any) => ["attack", "onhit"].includes(h.kind)), first = at[0].t;
      return { ad: X.me.ad.total, crit: X.me.critDamage.total, first: at.filter((h: any) => h.t === first).map((h: any) => h.dealt), later: at.filter((h: any) => h.t > first).map((h: any) => h.dealt) };
    };
    const off = hits([]), on = hits(["behind"]);
    expect(off.first).toHaveLength(1);
    expect(on.first).toHaveLength(3);
    const added = on.first.reduce((n: number, x: number) => n + x, 0) - off.first[0];
    const backstab = 20 + 15 * 2 / 17; // 20-35 by level, at 3; no bonus AD
    expect(added).toBeCloseTo(0.6 * (on.crit - 1) * (on.ad + 25) + backstab, 1);
    expect(on.later).toEqual(off.later);
  });

  it("W is back 10 s in (15 s cooldown, set 5 s before), not cast in the opening", () => {
    const X = shaco(["boxes"]), target = { ...X.me, hp: { total: 99999, base: 99999, bonus: 0 }, kind: "champion" };
    const r = E.simulate({ build: X.build, data, target, ranks: X.ranks, parts: X.parts, onHit: X.onHit, opening: X.opening, before: X.before, set: X.set, fight: { seconds: 12, attack: false, casts: X.casts }, endless: true }); // no attacks: W the moment it is ready
    expect(r.casts.filter((c: any) => c.key === "W").map((c: any) => +c.t.toFixed(2))).toEqual([0, 0, 10]);
  });
});

describe("Lee Sin's Q1 landed from range (CONDITIONS)", () => {
  const lee = (conditions: string[] = [], ranks: any = { Q: 1, W: 1, E: 1, R: 0 }, ult?: boolean) => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks, conditions, ...(ult !== undefined && { ult }) }, data);

  it("Q1 goes off at the start (cast 1 s before), its recast open; the combo drops Q1 and opens with Q2; Q unlearned: nothing", () => {
    expect(lee(["q1"])).toMatchObject({ set: ["Q"], before: { Q: 1 }, open: ["Q"], opening: ["Q", "W", "A", "A", "W", "A", "E", "A", "E", "A"] });
    expect(lee()).toMatchObject({ set: [], open: [], opening: ["W", "A", "A", "W", "A", "E", "A", "E", "A", "Q", "Q"] });
    expect(lee(["q1"], { Q: 0, W: 1, E: 1, R: 0 })).toMatchObject({ set: [], open: [] });
    expect(lee(["q1"], { Q: 3, W: 1, E: 1, R: 1 }).opening).toEqual(["Q", "W", "R", "W", "A", "E", "A", "E", "A"]); // "Q W R Q W AA E AA E AA": Q2 first
    expect(lee(["q1"]).combo).toBe("Q W AA AA W AA E AA E AA"); // the side card shows it so
    expect(lee().combo).toBe("W AA AA W AA E AA E AA Q Q");
  });

  it("level 3 mirror: Q1 42.06 and Q2 44.26 land at 0 (60 x 100/142.64 armor; Q2 grows by the 5.2% Q1 took of 804.3)", () => {
    const Y = lee(), r = D.duel(lee(["q1"]), Y, data);
    const q = r.log.filter((e: any) => e.who === 0 && e.key === "Q" && e.kind === "hit");
    const q1 = 60 * 100 / (100 + Y.me.armor.total);
    expect(Y.me.hp.total).toBeCloseTo(804.3, 6);
    expect(q.slice(0, 2).map((e: any) => e.t)).toEqual([0, 0]);
    expect(q[0].amount).toBeCloseTo(q1, 6);
    expect(q[1].amount).toBeCloseTo(q1 * (1 + q1 / Y.me.hp.total), 6);
  });

  it("the next Q1 comes 9 s in (10 s cooldown, cast 1 s before); with no combo the clock casts Q2 at 0", () => {
    const X = lee(["q1"]), target = { ...X.me, hp: { total: 99999, base: 99999, bonus: 0 }, kind: "champion" };
    const run = (opening?: string[]) => E.simulate({ build: X.build, data, target, ranks: X.ranks, parts: X.parts, onHit: X.onHit, opening, recasts: X.recasts, before: X.before, set: X.set, open: X.open, fight: { seconds: 12, attack: false, casts: X.casts }, endless: true, castTimes: X.castTimes });
    const qs = (r: any) => r.casts.filter((c: any) => c.key === "Q").map((c: any) => [+c.t.toFixed(2), c.recast]);
    expect(qs(run(X.opening))).toEqual([[0, 0], [0, 1], [9, 0], [9.25, 1]]);
    expect(qs(run())).toEqual([[0, 0], [0, 1], [9, 0], [9.25, 1]]);
  });
});

describe("Viego's Charged W (CONDITIONS)", () => {
  const viego = (conditions: string[] = [], ranks: any = { Q: 1, W: 1, E: 1, R: 0 }) => D.prepare({ champ: read("champions/Viego"), level: 3, items: [], runes: [], shards: [], ranks, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);

  it("W opens the combo (\"E Q AA W AA\" to \"W E Q AA AA\") and stays first when orders are tried; W unlearned: nothing", () => {
    expect(viego().opening).toEqual(["E", "Q", "A", "W", "A"]);
    expect(viego(["chargedw"])).toMatchObject({ opening: ["W", "E", "Q", "A", "A"], combo: "W E Q AA AA", opens: ["W"], charged: { W: 1.25 } });
    expect(viego(["chargedw"], { Q: 1, W: 0, E: 1, R: 0 })).toMatchObject({ opening: ["E", "Q", "A", "A"], opens: [], charged: {} });
    const tried = D.orders(viego(["chargedw"]));
    expect(tried.length).toBe(2); // E and Q traded, W kept first
    for (const o of tried) expect(o.opening[0]).toBe("W");
  });

  it("vs Lee Sin level 3: the first W stuns 1.25 s at 0 (0.25 s off), later Ws 0.25 s", () => {
    const stuns = (X: any) => D.duel(X, lee(), data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.kind === "cc" && e.key === "W");
    const on = stuns(viego(["chargedw"])), off = stuns(viego());
    expect(on[0]).toMatchObject({ t: 0 });
    expect(on[0].amount).toBeCloseTo(1.25, 6);
    expect(off[0].amount).toBeCloseTo(0.25, 6);
    for (const e of on.slice(1)) expect(e.amount).toBeCloseTo(0.25, 6);
    expect(on.map((e: any) => e.t)).toEqual([0, 8]); // W's 8 s cooldown: the second one uncharged
    const first = (X: any) => D.duel(X, lee(), data, { seconds: 12 }).log.find((e: any) => e.who === 1 && e.kind === "hit").t;
    expect(first(viego(["chargedw"]))).toBeGreaterThanOrEqual(1.25); // Lee Sin acts once the stun ends
  });
});

describe("Nunu's Snowball rolled (CONDITIONS)", () => {
  const nunu = (conditions: string[] = [], ranks: any = { Q: 1, W: 1, E: 1, R: 0 }) => D.prepare({ champ: read("champions/Nunu"), level: 3, items: [], runes: [], shards: [], ranks, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
  const ws = (X: any) => D.duel(X, lee(), data, { seconds: 16 }).log.filter((e: any) => e.who === 0 && e.key === "W");

  it("W opens the combo (\"E E AA Q AA E AA W AA\" to \"W E E AA Q AA E AA AA\"); W unlearned: nothing", () => {
    expect(nunu().opening).toEqual(["E", "E", "A", "Q", "A", "E", "A", "W", "A"]);
    expect(nunu(["snowball"])).toMatchObject({ combo: "W E E AA Q AA E AA AA", opens: ["W"], charged: { W: 1.25 } });
    expect(nunu(["snowball"], { Q: 1, W: 0, E: 1, R: 0 })).toMatchObject({ opens: [], charged: {} });
  });

  it("vs Lee Sin level 3, W rank 1, no AP: the first W deals 180 before resist (59.94 up close) and knocks up 1.25 s (0.5 s off)", () => {
    // Up close: 0.333 x 180 = 59.94. Rolled in: 180, as the minimum plus a "distance" part of 180 - 59.94 on the first damage.
    const off = ws(nunu()), on = ws(nunu(["snowball"]));
    const dealt = (log: any[], t: number) => log.filter((e) => e.kind === "hit" && e.t === t).reduce((n, e) => n + e.amount, 0);
    const kept = dealt(off, off.find((e: any) => e.kind === "hit").t) / 59.94; // Lee Sin's magic resist multiplier
    expect(dealt(on, 0)).toBeCloseTo(180 * kept, 6);
    expect(on.filter((e: any) => e.kind === "cc").map((e: any) => [e.t, e.amount])).toEqual([[0, 1.25]]); // Lee wins at 11.8 s, before W is back
    expect(off.find((e: any) => e.kind === "cc").amount).toBeCloseTo(0.5, 6);
  });
});

describe("Sion's Charged Smash (CONDITIONS)", () => {
  const sion = (conditions: string[] = [], ranks: any = { Q: 1, W: 1, E: 1, R: 0 }) => D.prepare({ champ: read("champions/Sion"), level: 3, items: [], runes: [], shards: [], ranks, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
  const qs = (X: any) => D.duel(X, lee(), data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.key === "Q");

  it("Q opens the combo (\"E Q W AA AA W\" to \"Q E W AA AA W\") with a 2.25 s knock-up; Q unlearned: nothing", () => {
    expect(sion()).toMatchObject({ combo: "E Q W AA AA W", opens: [], charged: {} });
    expect(sion(["smash"])).toMatchObject({ combo: "Q E W AA AA W", opens: ["Q"], charged: { Q: 2.25 } });
    expect(sion(["smash"], { Q: 0, W: 1, E: 1, R: 0 })).toMatchObject({ opens: [], charged: {} });
  });

  it("vs Lee Sin level 3, Q rank 1, 73.9 AD: 59.56 up close (not min + max), 178.68 charged, before armor", () => {
    // Min 30 + 0.4 x 73.9 = 59.56; max 90 + 1.2 x 73.9 = 178.68 (the "distance" part adds 119.12 on the first damage).
    expect(sion().me.ad.total).toBeCloseTo(73.9, 6);
    const off = qs(sion()), on = qs(sion(["smash"]));
    const dealt = (log: any[], t: number) => log.filter((e) => e.kind === "hit" && e.t === t).reduce((n, e) => n + e.amount, 0);
    const first = off.find((e: any) => e.kind === "hit");
    const kept = 100 / (100 + lee().me.armor.total);
    // Off, Q comes after E, whose 25% armor shred is on Lee (4 s); charged, Q goes first, on his full armor.
    expect(first.amount).toBeCloseTo(59.56 * 100 / (100 + 0.75 * lee().me.armor.total), 6);
    expect(dealt(on, on[0].t)).toBeCloseTo(178.68 * kept, 6);
    expect(on.find((e: any) => e.kind === "cc").amount).toBeCloseTo(2.25, 6);
    expect(on.filter((e: any) => e.kind === "cc").slice(1).every((e: any) => Math.abs(e.amount - 1.25) < 1e-9)).toBe(true);
    expect(off.find((e: any) => e.kind === "cc").amount).toBeCloseTo(1.25, 6);
  });
});

describe("Vi's Charged Q (CONDITIONS)", () => {
  const vi = (conditions: string[] = [], ranks: any = { Q: 1, W: 1, E: 1, R: 0 }) => D.prepare({ champ: read("champions/Vi"), level: 3, items: [], runes: [], shards: [], ranks, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
  const qs = (X: any) => D.duel(X, lee(), data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.key === "Q");

  it("Q opens (it already does: \"Q AA E AA E AA\"); Q unlearned: nothing", () => {
    expect(vi()).toMatchObject({ combo: "Q AA E AA E AA", opens: [] });
    expect(vi(["vault"])).toMatchObject({ combo: "Q AA E AA E AA", opens: ["Q"] });
    expect(vi(["vault"], { Q: 0, W: 1, E: 1, R: 0 })).toMatchObject({ opens: [] });
  });

  it("vs Lee Sin level 3, Q rank 1, no bonus AD: 40 uncharged, 100 charged (2.5x), before armor; knock-back 0.5 s either way", () => {
    // Min 40 + 0.6 x 0 bonus AD = 40; max 2.5 x 40 = 100 (the "distance" part adds 60 on the first damage).
    expect(vi().me.ad.bonus).toBeCloseTo(0, 9);
    const kept = 100 / (100 + lee().me.armor.total);
    const dealt = (log: any[], t: number) => log.filter((e) => e.kind === "hit" && e.t === t).reduce((n, e) => n + e.amount, 0);
    const off = qs(vi()), on = qs(vi(["vault"]));
    expect(dealt(off, off[0].t)).toBeCloseTo(40 * kept, 6);
    expect(dealt(on, on[0].t)).toBeCloseTo(100 * kept, 6);
    expect(on.find((e: any) => e.kind === "cc").amount).toBeCloseTo(0.5, 6);
    expect(off.find((e: any) => e.kind === "cc").amount).toBeCloseTo(0.5, 6);
  });
});

describe("Fiddlesticks' Crowstorm from afar (CONDITIONS)", () => {
  const fiddle = (conditions: string[] = [], R = 1) => D.prepare({ champ: read("champions/Fiddlesticks"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R }, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data); // no kick to end the channel
  const rHits = (X: any) => D.duel(X, lee(), data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.key === "R" && e.kind === "hit");

  it("R opens his combo either way; R unlearned: nothing channeled", () => {
    expect(fiddle()).toMatchObject({ combo: "R Q W E AA", channeled: [] });
    expect(fiddle(["crowstorm"])).toMatchObject({ combo: "R Q W E AA", channeled: ["R"] });
    expect(fiddle(["crowstorm"], 0)).toMatchObject({ channeled: [] });
  });

  it("vs Lee Sin level 6: the crows' first hit comes 1.5 s (the channel) sooner, the same damage", () => {
    const off = rHits(fiddle()), on = rHits(fiddle(["crowstorm"]));
    expect(off.length).toBeGreaterThan(0);
    expect(off[0].t - on[0].t).toBeCloseTo(1.5, 6);
    expect(on[0].amount).toBeCloseTo(off[0].amount, 6);
  });
});

describe("Karthus' Requiem from afar (CONDITIONS) and its 3 s channel (HELD)", () => {
  const karthus = (conditions: string[] = [], R = 1) => D.prepare({ champ: read("champions/Karthus"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R }, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 1 } }, data);
  const log = (X: any) => D.duel(X, lee(), data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.kind === "hit");

  it("R opens his combo only with the toggle and R learned", () => {
    expect(karthus()).toMatchObject({ combo: "Q W Q Q R Q", opens: [], channeled: [] });
    expect(karthus(["requiem"])).toMatchObject({ opens: ["R"], channeled: ["R"] });
    expect(karthus(["requiem"], 0)).toMatchObject({ opens: [], channeled: [] });
  });

  // R rank 1: 200 + 70% AP magic damage, AP 0 with no items: 200 before Lee's magic resist.
  it("vs Lee Sin level 6: from afar Requiem hits first, at the start, for 200 before resists; mid-fight it lands 3 s after nothing else", () => {
    const kept = 100 / (100 + lee().me.mr.total);
    const on = log(karthus(["requiem"])), off = log(karthus());
    const rOn = on.filter((e: any) => e.key === "R"), rOff = off.filter((e: any) => e.key === "R");
    expect(rOn).toHaveLength(1);
    expect(rOff).toHaveLength(1);
    expect(rOn[0].t).toBeCloseTo(on[0].t, 9);
    expect(rOn[0].amount).toBeCloseTo(200 * kept, 6);
    // Mid-fight his W (cast second, 5 s debuff) has shredded 25% of Lee's magic resist (40.1 to 30.1): 200 x 100 / 130.1 = 153.8.
    expect(rOff[0].amount).toBeCloseTo(200 * 100 / (100 + 0.75 * lee().me.mr.total), 6);
    // The channel: no Q or attack of his in the 3 s before Requiem lands mid-fight (Defile's ticks go on), and a Q just before it.
    const own = off.filter((e: any) => ["Q", "A"].includes(e.key));
    expect(own.filter((e: any) => e.t > rOff[0].t - 3 + 1e-6 && e.t < rOff[0].t - 1e-6)).toHaveLength(0);
    expect(own.some((e: any) => e.t <= rOff[0].t - 3 + 1e-6)).toBe(true);
  });
});

describe("Zac's Slingshot from afar (CONDITIONS) and quick E (CC_SECONDS)", () => {
  const zac = (conditions: string[] = [], E = 1) => D.prepare({ champ: read("champions/Zac"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E, R: 0 }, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
  const eLog = (X: any) => D.duel(X, lee(), data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.key === "E" && ["hit", "cc"].includes(e.kind));

  it("E opens his combo either way; charged only with the toggle and E learned", () => {
    expect(zac()).toMatchObject({ combo: "E Q EAA AA W AA", charged: {} });
    expect(zac(["slingshot"])).toMatchObject({ combo: "E Q EAA AA W AA", opens: ["E"], charged: { E: 1 } });
    expect(zac(["slingshot"], 0)).toMatchObject({ opens: [], charged: {} });
  });

  // E rank 1: 60 magic damage either way; knock-up 0.5 s released at once, 1 s charged over 1 s (wiki).
  it("vs Lee Sin level 3: the first E knocks up 1 s with the toggle, 0.5 s without, the same damage at the same time", () => {
    const off = eLog(zac()), on = eLog(zac(["slingshot"]));
    const hit = (log: any[]) => log.find((e) => e.kind === "hit"), cc = (log: any[]) => log.filter((e) => e.kind === "cc");
    expect(hit(on).t).toBeCloseTo(hit(off).t, 6);
    expect(hit(on).amount).toBeCloseTo(hit(off).amount, 6);
    expect(cc(on)[0].amount).toBeCloseTo(1, 6);
    expect(cc(off)[0].amount).toBeCloseTo(0.5, 6);
    expect(cc(on).slice(1).every((e: any) => Math.abs(e.amount - 0.5) < 1e-6)).toBe(true);
  });
});

describe("Ekko's chronosphere forms 3 s after its cast (DELAYS) and Sphere placed (CONDITIONS)", () => {
  const ekko = (conditions: string[] = [], W = 1) => D.prepare({ champ: read("champions/Ekko"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W, E: 1, R: 0 }, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
  const log = (X: any) => D.duel(X, lee(), data, { seconds: 12 }).log.filter((e: any) => e.who === 0);
  const first = (l: any[], kind: string, key: string) => l.find((e) => e.kind === kind && e.key === key);

  it("W opens his combo; the toggle throws it before the fight (combo goes on without it), only with W learned", () => {
    expect(ekko()).toMatchObject({ combo: "W E Q EAA AA AA", delays: { W: 3 }, set: [] });
    expect(ekko(["sphere"])).toMatchObject({ combo: "E Q EAA AA AA", set: ["W"], before: { W: 3 } });
    expect(ekko(["sphere"], 0)).toMatchObject({ set: [] });
  });

  // W rank 1, no AP: a 100 shield and a 2.25 s stun. Off: cast at 0, both land at 0 + 3. On: at 0, and E (no cast
  // time) and Q come 0.25 s sooner, W's cast time saved.
  it("vs Lee Sin level 3: off, the stun and 100 shield land at 3 s; on, at 0 and E hits 0.25 s sooner", () => {
    const off = log(ekko()), on = log(ekko(["sphere"]));
    for (const [l, t] of [[off, 3], [on, 0]] as const) {
      expect(first(l, "cc", "W")).toMatchObject({ amount: 2.25 });
      expect(first(l, "cc", "W").t).toBeCloseTo(t, 6);
      expect(first(l, "shield", "W").amount).toBeCloseTo(100, 6);
      expect(first(l, "shield", "W").t).toBeCloseTo(t, 6);
    }
    expect(first(off, "hit", "E").t - first(on, "hit", "E").t).toBeCloseTo(0.25, 6);
  });
});

describe("Rek'Sai's Fury (EMPOWER attacks) and Full Fury (CONDITIONS)", () => {
  const rek = (conditions: string[] = [], E = 1, more: any = {}) => D.prepare({ champ: read("champions/RekSai"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E, R: 0, ...more }, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
  const eHits = (X: any) => D.duel(X, lee(), data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.key === "E" && e.kind === "hit");

  it("starts from 0 Fury, full (4) with the toggle; E unlearned: no toggle", () => {
    expect(rek().empower).toMatchObject({ max: 4, start: 0, attacks: 1 });
    expect(rek(["fury"]).empower).toMatchObject({ start: 4 });
    expect(rek(["fury"], 0).empower).toMatchObject({ start: 0 });
  });

  // E rank 1 at level 3 with no items: 70 physical (no bonus AD), or 1.2 x 70 = 84 true at full Fury.
  it("vs Lee Sin level 3: toggle on, the first bite is 84 true; off, Prey Seeker, Un-burrow and 3 attacks (125 Fury, kept at 100) make it 84 too", () => {
    const off = eHits(rek()), on = eHits(rek(["fury"]));
    expect(rek().empower.feed).toEqual(["Q2", "W2"]);
    expect(on[0].amount).toBeCloseTo(84, 6);
    expect(off[0].amount).toBeCloseTo(84, 6);
    expect(off[0].t).toBeCloseTo(on[0].t, 6);
  });

  // W unlearned: no burrowed openers, so only 3 attacks (75 Fury) come before the first bite: a 70 physical one; the next is 84.
  it("W unlearned vs Lee Sin level 3: the first bite is plain (under 70 after armor) and the next one is 84 true", () => {
    const off = eHits(rek([], 1, { W: 0 }));
    expect(off[0].amount).toBeLessThan(70);
    expect(off[1].amount).toBeCloseTo(84, 6);
  });

});

describe("Graves' Full Grit (CONDITIONS)", () => {
  const graves = (conditions: string[] = [], E = 1) => D.prepare({ champ: read("champions/Graves"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E, R: 0 }, conditions }, data);

  it("8 stacks at E rank 1: +56 armor (8 x 7) and +28 magic resist (8 x 3.5); E rank 3: +104 and +52; E unlearned: nothing", () => {
    const off = graves(), on = graves(["grit"]), three = graves(["grit"], 3), none = graves(["grit"], 0);
    expect(on.me.armor.total - off.me.armor.total).toBeCloseTo(56, 6);
    expect(on.me.mr.total - off.me.mr.total).toBeCloseTo(28, 6);
    expect(three.me.armor.total - graves([], 3).me.armor.total).toBeCloseTo(104, 6);
    expect(three.me.mr.total - graves([], 3).me.mr.total).toBeCloseTo(52, 6);
    expect(none.me.armor.total).toBeCloseTo(graves([], 0).me.armor.total, 6);
  });

  it("Lee Sin's Q1 at rank 1 hits him for 60 x 100/(100 + armor): less by the 56 armor", () => {
    const lee = D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 }, conditions: ["q1"] }, data);
    const q1 = (Y: any) => D.duel(lee, Y, data).log.find((e: any) => e.who === 0 && e.key === "Q" && e.kind === "hit").amount;
    const off = graves(), on = graves(["grit"]);
    expect(q1(off)).toBeCloseTo(60 * 100 / (100 + off.me.armor.total), 6);
    expect(q1(on)).toBeCloseTo(60 * 100 / (100 + off.me.armor.total + 56), 6);
  });
});

describe("Talon's Rake thrown from range (CONDITIONS)", () => {
  const talon = (conditions: string[] = [], ranks: any = { Q: 1, W: 1, E: 1, R: 0 }) => D.prepare({ champ: read("champions/Talon"), level: 3, items: [], runes: [], shards: [], ranks, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);

  it("W goes off at the start (cast 1 s before) and leaves the combo (\"W AA Q AA\" to \"AA Q AA\"); W unlearned: nothing", () => {
    expect(talon()).toMatchObject({ set: [], before: {}, opening: ["W", "A", "Q", "A"], combo: "W AA Q AA" });
    expect(talon(["rake"])).toMatchObject({ set: ["W"], before: { W: 1 }, open: [], opening: ["A", "Q", "A"], combo: "AA Q AA" });
    expect(talon(["rake"], { Q: 3, W: 1, E: 1, R: 1 })).toMatchObject({ opening: ["Q", "A", "A", "R", "A", "Q", "A"], combo: "Q AA AA R AA Q AA" });
    expect(talon(["rake"], { Q: 1, W: 0, E: 1, R: 0 })).toMatchObject({ set: [], before: {} });
  });

  it("vs Lee Sin level 3: out 35.05 and back 42.06 at 0 (50 and 60 x 100/142.64 armor), the attack at 0 not 0.25, the next W at 8 s", () => {
    const Y = lee(), on = D.duel(talon(["rake"]), Y, data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.kind === "hit");
    const off = D.duel(talon(), Y, data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.kind === "hit");
    const m = 100 / (100 + Y.me.armor.total);
    expect(Y.me.armor.total).toBeCloseTo(42.6375, 6);
    const w = on.filter((e: any) => e.key === "W");
    expect(w.map((e: any) => e.t)).toEqual([0, 0, 8, 8]); // W's 9 s cooldown, cast 1 s before
    expect(w[0].amount).toBeCloseTo(50 * m, 6);
    expect(w[1].amount).toBeCloseTo(60 * m, 6);
    expect(on.find((e: any) => e.key === "A").t).toBe(0); // no 0.25 s cast for W in the fight
    expect(off.find((e: any) => e.key === "A").t).toBeCloseTo(0.25, 6);
  });
});

describe("Cho'Gath's Rupture erupts 1.127 s after its cast (DELAYS, CAST_TIMES) and Rupture from range (CONDITIONS)", () => {
  const cho = (conditions: string[] = [], ranks: any = { Q: 1, W: 1, E: 1, R: 0 }) => D.prepare({ champ: read("champions/Chogath"), level: 3, items: [], runes: [], shards: [], ranks, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
  const mine = (X: any, Y: any) => D.duel(X, Y, data, { seconds: 8 }).log.filter((e: any) => e.who === 0 && e.t < 7.5);

  it("Q goes off at the start (cast 1.127 s before) and leaves the combo; Q unlearned: nothing", () => {
    expect(cho()).toMatchObject({ set: [], before: {}, combo: "Q AA E W AA AA" });
    expect(cho(["rupture"])).toMatchObject({ set: ["Q"], before: { Q: 1.127 }, combo: "AA E W AA AA" });
    expect(cho(["rupture"], { Q: 0, W: 1, E: 1, R: 0 })).toMatchObject({ set: [], before: {} });
  });

  it("vs Lee Sin level 3, landing: Q's 0.5 s cast, then it hits (80 x 100/135.02 magic resist) and knocks up 1 s at 1.127; the next Q at 6 + 1.127", () => {
    const Y = lee(), log = mine(cho(["lands"]), Y), q = log.filter((e: any) => e.key === "Q");
    expect(Y.me.mr.total).toBeCloseTo(35.02375, 6);
    expect(q.slice(0, 2).map((e: any) => [e.kind, e.t])).toEqual([["hit", 1.127], ["cc", 1.127]]);
    expect(q.slice(2).map((e: any) => e.kind)).toEqual(["hit", "cc"]); // the second cast waits for an attack's windup at most
    expect(q[2].t).toBeGreaterThanOrEqual(7.127);
    expect(q[2].t).toBeLessThan(7.127 + 0.35);
    expect(q[0].amount).toBeCloseTo(80 * 100 / (100 + Y.me.mr.total), 6);
    expect(q[1].amount).toBe(1);
    expect(log.find((e: any) => e.key === "A").t).toBeCloseTo(0.5, 6); // after Q's 0.5 s cast, not 0.25
  });

  it("vs Lee Sin level 3, from range and landing: Q hits and knocks up at 0 with the first attack; the next Q cast at 6 - 1.127 lands at 6", () => {
    const Y = lee(), log = mine(cho(["rupture", "lands"]), Y), q = log.filter((e: any) => e.key === "Q");
    expect(q.map((e: any) => e.kind)).toEqual(["hit", "cc", "hit", "cc"]);
    expect(q[0].t).toBe(0);
    expect(q[1].t).toBe(0);
    expect(q[2].t).toBeCloseTo(6, 6);
    expect(log.find((e: any) => e.key === "A").t).toBe(0);
  });

  it("not landing (default): Q takes its cast time but does nothing; from range only the opening one hits (MISSES)", () => {
    const Y = lee(), q = (c: string[]) => mine(cho(c), Y).filter((e: any) => e.key === "Q").map((e: any) => [e.kind, e.t]);
    expect(q([])).toEqual([]);
    expect(mine(cho(), Y).find((e: any) => e.key === "A").t).toBeCloseTo(0.5, 6);
    expect(q(["rupture"])).toEqual([["hit", 0], ["cc", 0]]);
    expect(D.duel(cho([], { Q: 0, W: 1, E: 1, R: 1 }), Y, data, { seconds: 8 }).log.filter((e: any) => e.key === "R").map((e: any) => e.kind)).toEqual(["hit"]); // Feast's health is for a kill
  });
});

describe("Lillia's Swirlseed lobbed from range (CONDITIONS)", () => {
  const lillia = (conditions: string[] = [], ranks: any = { Q: 1, W: 1, E: 1, R: 0 }, level = 3) => D.prepare({ champ: read("champions/Lillia"), level, items: [], runes: [], shards: [], ranks, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);

  it("E goes off at the start (cast 1 s before) and leaves the combo; at 6 \"E R W Q\" to \"R W Q\"; E unlearned: nothing", () => {
    expect(lillia()).toMatchObject({ set: [], before: {}, combo: "AA Q AA W AA E AA AA Q" });
    expect(lillia(["seed"])).toMatchObject({ set: ["E"], before: { E: 1 }, open: [], combo: "AA Q AA W AA AA AA Q" });
    expect(lillia(["seed"], { Q: 3, W: 1, E: 1, R: 1 }, 6)).toMatchObject({ combo: "R W Q" });
    expect(lillia(["seed"], { Q: 1, W: 1, E: 0, R: 0 })).toMatchObject({ set: [], before: {} });
  });

  it("vs Lee Sin level 3: E hits 44.44 at 0 (60 magic x 100/135.02 magic resist), not at 3.39 after her third attack", () => {
    const Y = lee(), hits = (X: any) => D.duel(X, Y, data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.kind === "hit" && e.key === "E");
    const on = hits(lillia(["seed"])), off = hits(lillia());
    expect(Y.me.mr.total).toBeCloseTo(35.02375, 6);
    expect(on.map((e: any) => e.t)).toEqual([0]); // 12 s cooldown from 1 s before: back at 11, not in the combo's loop by 12
    expect(on[0].amount).toBeCloseTo(60 * 100 / 135.02375, 6);
    expect(off[0].t).toBeGreaterThan(3);
  });
});

describe("Elise's Spiderlings (SWARMS)", () => {
  const elise = (conditions: string[] = [], ranks: any = { Q: 1, W: 1, E: 1, R: 0 }, level = 3) => D.prepare({ champ: read("champions/Elise"), level, items: [], runes: [], shards: [], ranks, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);

  const sp = (log: any[], who = 0) => log.filter((e: any) => e.who === who && e.key === "Spiderlings");

  it("reads 2/3/4/5 Spiderlings and 10/20/30/40 + 15% AP by R rank, 0.665 attacks a second; Lee Sin has none", () => {
    expect(elise().swarm).toEqual({ from: ["Q", "W", "E"], by: "R", count: 2, amount: 10, type: "magic", period: 1 / 0.665, windup: 0.346, full: false });
    expect(elise([], { Q: 2, W: 2, E: 1, R: 1 }, 6).swarm).toMatchObject({ count: 3, amount: 20 });
    expect(elise(["spiderlings"], { Q: 3, W: 3, E: 3, R: 2 }, 11).swarm).toMatchObject({ count: 4, amount: 30, full: true });
    expect(lee().swarm).toBeNull();
  });

  it("vs Lee Sin level 3: E W Q store 2 (the cap), the swap summons them, 2 x 10 x 100/135.02 = 14.81 every 1.504 s from swap + 0.346, until she swaps back", () => {
    const log = D.duel(elise(), lee(), data, { seconds: 12 }).log, s = sp(log);
    const swarms = s.filter((e: any) => e.kind === "swarm"), back = s.find((e: any) => e.kind === "unswarm");
    expect(swarms.map((e: any) => e.amount)).toEqual([2, 1]); // after the swap back only her Q stores one
    const first = s.filter((e: any) => e.kind === "hit" && e.t < back.t), second = s.filter((e: any) => e.kind === "hit" && e.t > swarms[1].t);
    expect(first.length).toBeGreaterThan(1);
    first.forEach((e: any, j: number) => { expect(e.t).toBeCloseTo(swarms[0].t + 0.346 + j / 0.665, 6); expect(e.amount).toBeCloseTo(2 * 10 * 100 / 135.02375, 6); });
    expect(s.filter((e: any) => e.kind === "hit" && e.t > back.t && e.t < swarms[1].t)).toEqual([]);
    expect(second[0].amount).toBeCloseTo(10 * 100 / 135.02375, 6);
  });

  it("Spiderlings stored: level 11 (cap 4) the first swap summons 4 instead of the combo's 3; level 3 changes nothing (the combo fills 2)", () => {
    const at11 = (c: string[]) => sp(D.duel(elise(c, { Q: 3, W: 3, E: 3, R: 2 }, 11), lee(), data, { seconds: 12 }).log).find((e: any) => e.kind === "swarm").amount;
    expect(at11([])).toBe(3);
    expect(at11(["spiderlings"])).toBe(4);
    expect(sp(D.duel(elise(["spiderlings"]), lee(), data, { seconds: 12 }).log)).toEqual(sp(D.duel(elise(), lee(), data, { seconds: 12 }).log));
  });

  it("her stuns don't hold them: vs Elise starting 1 s later, the other's Cocoon stuns her across a Spiderling attack that still lands on time", () => {
    const log = D.duel(elise(), elise(), data, { seconds: 12, head: 1 }).log;
    const stun = log.find((e: any) => e.who === 1 && e.kind === "cc"), swarm = sp(log).find((e: any) => e.kind === "swarm");
    const during = sp(log).filter((e: any) => e.kind === "hit" && e.t > stun.t && e.t < stun.t + stun.amount);
    expect(during.length).toBeGreaterThan(0);
    for (const e of during) expect(((e.t - swarm.t - 0.346) * 0.665) % 1).toBeCloseTo(0, 6);
    expect(log.filter((e: any) => e.who === 0 && e.kind === "hit" && e.key !== "Spiderlings" && e.t > stun.t && e.t < stun.t + stun.amount)).toEqual([]);
  });
});

describe("Lillia's Dream Dust (PROCS): every ability hit burns 5% max health and heals her", () => {
  const lillia = () => D.prepare({ champ: read("champions/Lillia"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);

  it("reads its 3 s from the passive's text; Lee Sin has none", () => {
    expect(lillia().procs).toEqual({ P: { by: ["Q", "W", "E", "R"], seconds: 3 } });
    expect(lee().procs).toBeNull();
  });

  it("vs Lee Sin level 3: 804.3 x 5% = 40.215 magic x 100/135.02 = 29.78 and 6 x 2.2147 = 13.29 healed with her first Q; a refresh adds only the time since", () => {
    const Y = lee(), log = D.duel(lillia(), Y, data, { seconds: 12 }).log.filter((e: any) => e.who === 0);
    expect(Y.me.hp.total).toBeCloseTo(804.3, 6);
    const burn = log.filter((e: any) => e.kind === "hit" && e.key === "P"), heal = log.filter((e: any) => e.kind === "heal" && e.key === "P");
    const q = log.find((e: any) => e.kind === "hit" && e.key === "Q"), w = log.find((e: any) => e.kind === "hit" && e.key === "W");
    const full = 804.3 * 0.05 * 100 / 135.02375, healed = 6 * (1 + (14 / 17) * 2 * (0.7025 + 0.0175 * 2)); // champion heal 6-90 by level
    expect(burn[0]).toMatchObject({ t: q.t });
    expect(burn[0].amount).toBeCloseTo(full, 6);
    expect(heal[0].amount).toBeCloseTo(healed, 6);
    // W 1.54 s later refreshes the 3 s burn: only those 1.54 s of the first one counted on top of the new one.
    expect(burn[1].t).toBeCloseTo(w.t, 6);
    expect(burn[1].amount).toBeCloseTo(full * (w.t - q.t) / 3, 6);
    expect(heal[1].amount).toBeCloseTo(healed * (w.t - q.t) / 3, 6);
  });
});

describe("Lillia's W center hit (CONDITIONS)", () => {
  const lillia = (conditions: string[] = []) => D.prepare({ champ: read("champions/Lillia"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 }, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);

  it("vs Lee Sin level 3: W hits 3 x 80 = 240 x 100/135.02 = 177.75 instead of 59.25; the combo is unchanged", () => {
    const Y = lee(), w = (X: any) => D.duel(X, Y, data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.kind === "hit" && e.key === "W");
    expect(lillia(["center"]).combo).toBe(lillia().combo);
    expect(w(lillia())[0].amount).toBeCloseTo(80 * 100 / 135.02375, 6);
    expect(w(lillia(["center"]))[0].amount).toBeCloseTo(240 * 100 / 135.02375, 6);
  });
});

describe("Taliyah's Threaded Volley and Worked Ground (LABELS, EMPOWER, CONDITIONS)", () => {
  const tal = (conditions: string[] = [], ranks: any = { Q: 1, W: 1, E: 1, R: 0 }) => D.prepare({ champ: read("champions/Taliyah"), level: 3, items: [], runes: [], shards: [], ranks, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
  // Lee Sin level 3: 35.02 magic resist, so magic damage is 100/135.02. Rank 1 rock: 55 (no AP).
  const r = 100 / 135.02375, rocks = 55 * 2.6 * r, boulder = 55 * 1.8 * r;
  const qs = (X: any) => D.duel(X, lee(), data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.kind === "hit" && e.key === "Q");

  it("reads the boulder's 50% shorter cooldown from Q's text", () => {
    expect(tal().empower).toMatchObject({ max: 1, start: 0, by: ["Q"], cdLess: { Q: 0.5 } });
  });

  it("off: the first Q is 5 rocks (1 + 4 x 40% = 2.6 x 55), the next, its 7 s cooldown later, the boulder (1.8 x 55)", () => {
    const q = qs(tal());
    expect(q[0]).toMatchObject({ t: 0.5 });
    expect(q[0].amount).toBeCloseTo(rocks, 6);
    expect(q[1].t).toBeCloseTo(7.5, 6);
    expect(q[1].amount).toBeCloseTo(boulder, 6);
  });

  it("Worked Ground: the first Q is the boulder, back 3.5 s later as rocks; same combo; Q unlearned: nothing", () => {
    const q = qs(tal(["worked"]));
    expect(tal(["worked"]).combo).toBe(tal().combo);
    expect(q[0]).toMatchObject({ t: 0.5 });
    expect(q[0].amount).toBeCloseTo(boulder, 6);
    expect(q[1].t).toBeGreaterThanOrEqual(4 - 1e-9);
    expect(q[1].t).toBeLessThan(4.5);
    expect(q[1].amount).toBeCloseTo(rocks, 6);
    expect(tal(["worked"], { Q: 0, W: 1, E: 1, R: 0 }).empower.start).toBe(0);
  });

  it("rocks after a boulder take the full 7 s again (vs a harmless 100,000-health dummy, 30 magic resist: 100/130)", () => {
    const dummy = D.prepare({ champ: { ...champ("Dummy", 0), stats: { ...champ("Dummy", 0).stats, hp: 100000 } }, level: 1, items: [], runes: [], shards: [], ranks: { Q: 0, W: 0, E: 0, R: 0 } }, data);
    const q = D.duel(tal(["worked"]), dummy, data, { seconds: 20 }).log.filter((e: any) => e.who === 0 && e.kind === "hit" && e.key === "Q");
    expect(q.map((e: any) => Math.round(e.amount / (55 * 100 / 130) * 10) / 10).slice(0, 3)).toEqual([1.8, 2.6, 1.8]);
    expect(q[2].t - q[1].t).toBeGreaterThanOrEqual(7 - 1e-9);
    expect(q[2].t - q[1].t).toBeLessThan(7.5);
  });
});

describe("Jarvan IV's flag planted (CONDITIONS)", () => {
  const j4 = (conditions: string[] = [], ranks: any = { Q: 1, W: 1, E: 1, R: 0 }) => D.prepare({ champ: read("champions/JarvanIV"), level: 3, items: [], runes: [], shards: [], ranks, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);

  it("E is set 1 s before and leaves the combo (\"E Q AA W AA\" to \"Q AA W AA\"), hitting no one; E unlearned: nothing", () => {
    expect(j4()).toMatchObject({ set: [], before: {}, opening: ["E", "Q", "A", "W", "A"], combo: "E Q AA W AA" });
    const X = j4(["flag"]);
    expect(X).toMatchObject({ set: ["E"], planted: ["E"], before: { E: 1 }, opening: ["Q", "A", "W", "A"], combo: "Q AA W AA" });
    expect(X.parts.E[0].times).toBe(1); // later Es still hit
    expect(j4(["flag"], { Q: 3, W: 1, E: 1, R: 1 })).toMatchObject({ opening: ["Q", "A", "R", "A"], combo: "Q AA R AA" });
    expect(j4(["flag"], { Q: 1, W: 1, E: 0, R: 0 })).toMatchObject({ set: [], before: {} });
  });

  it("vs Lee Sin level 3: no E hit at 0 (off: 80 x 100/(100 + MR)), the same attack times (the aura's 20% on from 0), the next E at 11 s (12 s cooldown from -1)", () => {
    const Y = lee(), log = (X: any) => D.duel(X, Y, data, { seconds: 14 }).log.filter((e: any) => e.who === 0 && e.kind === "hit");
    const on = log(j4(["flag"])), off = log(j4());
    const offE = off.filter((e: any) => e.key === "E"), onE = on.filter((e: any) => e.key === "E");
    expect(offE[0].t).toBe(0);
    expect(offE[0].amount).toBeCloseTo(80 * 100 / (100 + Y.me.mr.total), 6);
    expect(onE.length).toBe(1);
    expect(onE[0].t).toBeGreaterThanOrEqual(11);
    expect(onE[0].t).toBeLessThan(12);
    const swings = (list: any[]) => [...new Set(list.filter((e: any) => e.key === "A" && e.t < 8).map((e: any) => +e.t.toFixed(4)))];
    expect(swings(on)).toEqual(swings(off));
    expect(on[0]).toMatchObject({ t: 0, key: "Q" });
  });
});

describe("Hecarim's Rampage stacks from clearing (CONDITIONS)", () => {
  const hec = (conditions: string[] = [], ranks: any = { Q: 1, W: 1, E: 1, R: 0 }) => D.prepare({ champ: read("champions/Hecarim"), level: 3, items: [], runes: [], shards: [], ranks, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);

  it("3 stacks, Q cast 2 s before, the combo unchanged; Q unlearned: nothing", () => {
    expect(hec()).toMatchObject({ ramped: {}, before: {}, combo: "E W AA Q AA" });
    expect(hec(["rampage"])).toMatchObject({ ramped: { Q: { n: 3, ago: 2 } }, before: { Q: 2 }, combo: "E W AA Q AA", ramps: { Q: { less: 0.75, max: 3, seconds: 8 } } });
    expect(hec(["rampage"], { Q: 0, W: 1, E: 1, R: 0 })).toMatchObject({ ramped: {}, before: {} });
  });

  it("vs Lee Sin level 3 (no bonus AD: 3% a stack): first Q 60 x 100/(100 + armor) off, x 1.09 on; Qs 1.75 s apart on (4 - 3 x 0.75), 3.25 then 2.5 off", () => {
    const Y = lee(), X = hec(["rampage"]);
    expect(X.me.ad.bonus).toBe(0);
    const qs = (X: any) => D.duel(X, Y, data, { seconds: 10 }).log.filter((e: any) => e.who === 0 && e.kind === "hit" && e.key === "Q");
    const off = qs(hec()), on = qs(X), plain = 60 * 100 / (100 + Y.me.armor.total);
    expect(off[0].amount).toBeCloseTo(plain, 6);
    expect(off[1].amount).toBeCloseTo(plain * 1.03, 6);
    expect(on[0].t).toBeCloseTo(off[0].t, 6); // ready at the start: 1.75 s cooldown from -2
    expect(on[0].amount).toBeCloseTo(plain * 1.09, 6);
    expect(on[1].t - on[0].t).toBeCloseTo(1.75, 1);
    expect(on[2].t - on[1].t).toBeCloseTo(1.75, 1);
    expect(off[1].t - off[0].t).toBeCloseTo(3.25, 1);
    expect(off[2].t - off[1].t).toBeCloseTo(2.5, 1);
  });

  it("the stacks last 8 - ago s (engine): a Q at 0 gets +9% with the last hit 7.9 s ago, none at 8 s, at most 3 stacks", () => {
    const X: any = hec(["rampage"]), target = { ...lee().me, kind: "champion", name: "Lee Sin" };
    const q = (ago: number) => E.simulate({ build: X.build, data, target, ranks: X.ranks, parts: X.parts, ramps: X.ramps, ramped: { Q: { n: 3, ago } }, actions: ["Q"] } as any).total;
    const cleave = 60 * 100 / (100 + target.armor.total); // the ramp's 9% is on the cleave only
    expect(q(7.9) - q(8)).toBeCloseTo(cleave * 0.09, 6);
    expect(q(0) - q(8)).toBeCloseTo(cleave * 0.09, 6);
    expect(E.simulate({ build: X.build, data, target, ranks: X.ranks, parts: X.parts, ramps: X.ramps, ramped: { Q: { n: 5, ago: 0 } }, actions: ["Q"] } as any).total - q(8)).toBeCloseTo(cleave * 0.09, 6); // capped at 3
  });
});

describe("Nocturne's Umbra Blades: its own cooldown, shortened by attacks (cool, CONDITIONS)", () => {
  const noc = (conditions: string[] = []) => D.prepare({ champ: read("champions/Nocturne"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 }, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
  const attacks = (X: any) => D.duel(X, lee(), data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.key === "A");

  it("12 s, 3 s off per attack on a champion, both parts; just used at the start unless Blades ready", () => {
    expect(noc().parts.P.map((p: any) => p.cool)).toEqual([{ every: 12, less: 3 }, { every: 12, less: 3 }]);
    expect(noc().cooling).toEqual({ P: 12 });
    expect(noc(["umbra"]).cooling).toEqual({});
  });

  it("vs Lee Sin level 3: off, 12 > 9 > 6 > 3 over three attacks and the 4th is Umbra; on, the 1st and then the 5th; 120% AD, heal 13 + 19 x 2/17", () => {
    const umbra = (X: any) => { const a = attacks(X), hits = a.filter((e: any) => e.kind === "hit"); return { at: hits.map((e: any, i: number) => (e.amount > hits[1].amount * 1.1 || e.amount > hits[0].amount * 1.1 ? i : -1)).filter((i: number) => i >= 0), hits, heals: a.filter((e: any) => e.kind === "heal") }; };
    const off = umbra(noc()), on = umbra(noc(["umbra"]));
    expect(off.at).toEqual([3, 7, 11]);
    expect(on.at).toEqual([0, 4, 8]);
    expect(off.hits[3].amount / off.hits[0].amount).toBeCloseTo(1.2, 6);
    expect(on.hits[0].amount / on.hits[1].amount).toBeCloseTo(1.2, 6);
    expect(off.heals.map((e: any) => e.t)).toEqual(off.at.map((i: number) => off.hits[i].t));
    expect(on.heals[0].amount).toBeCloseTo(13 + 19 * 2 / 17, 6);
  });

  it("the cleave can't crit (engine): with every attack critting, Umbra is 1.2 AD and the next attack a full crit", () => {
    const X: any = noc(["umbra"]), target = { ...lee().me, kind: "champion", name: "Lee Sin" };
    const log = E.simulate({ build: X.build, data, target, ranks: X.ranks, parts: X.parts, crits: "always", actions: ["A", "A"] } as any).hits;
    const k = 100 / (100 + target.armor.total), ad = X.me.ad.total;
    expect(log[0].dealt).toBeCloseTo(1.2 * ad * k, 6);
    expect(log[1].dealt).toBeCloseTo(ad * X.me.critDamage.total * k, 6);
  });
});

describe("Master Yi's Double Strike stacks from a camp (primed, CONDITIONS)", () => {
  const yi = (conditions: string[] = []) => D.prepare({ champ: read("champions/MasterYi"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 }, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);

  it("3 attacks counted toward the every-4th part with the toggle, none without", () => {
    expect(yi().primed).toEqual({});
    expect(yi(["double"]).primed).toEqual({ everyP0: 3 });
  });

  it("vs Lee Sin level 3: the second strike (0.5 x 68.69 AD x 100/142.64 = 24.08) on the 4th attack off, on the 1st and 5th on", () => {
    const Y = lee(), strikes = (X: any) => {
      const hits = D.duel(X, Y, data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.kind === "hit" && e.key === "A");
      const times = [...new Set(hits.map((e: any) => e.t))];
      const double = hits.filter((e: any) => Math.abs(e.amount - 0.5 * X.me.ad.total * 100 / (100 + Y.me.armor.total)) < 1e-6);
      return { at: double.map((e: any) => times.indexOf(e.t)), amount: double[0]?.amount };
    };
    expect(Y.me.armor.total).toBeCloseTo(42.6375, 6);
    expect(yi().me.ad.total).toBeCloseTo(68.6875, 6);
    expect(strikes(yi()).at.slice(0, 2)).toEqual([3, 7]);
    expect(strikes(yi(["double"])).at.slice(0, 2)).toEqual([0, 4]);
    expect(strikes(yi()).amount).toBeCloseTo(24.08, 2);
  });
});

describe("Xin Zhao's Determination count from a camp (primed, CONDITIONS)", () => {
  const xin = (conditions: string[] = []) => D.prepare({ champ: read("champions/XinZhao"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 }, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);

  it("2 attacks counted toward both every-3rd parts (damage and heal) with the toggle, none without", () => {
    expect(xin().primed).toEqual({});
    expect(xin(["determination"]).primed).toEqual({ everyP0: 2, everyP1: 2 });
  });

  it("vs Lee Sin level 3: the extra hit (0.15 x 67.425 AD x 100/142.64 = 7.09) on attacks 3, 6 off and 1, 4 on; the heal (2% of 776.35 health = 15.53) at the 3rd", () => {
    const Y = lee(), log = (X: any) => D.duel(X, Y, data, { seconds: 12 }).log.filter((e: any) => e.who === 0);
    const at = (X: any) => {
      const l = log(X), times = [...new Set(l.filter((e: any) => e.kind === "hit" && e.key === "A").map((e: any) => e.t))];
      const extra = l.filter((e: any) => e.kind === "hit" && e.key === "A" && Math.abs(e.amount - 0.15 * X.me.ad.total * 100 / (100 + Y.me.armor.total)) < 1e-6);
      return { at: extra.map((e: any) => times.indexOf(e.t)), amount: extra[0]?.amount, heal: l.find((e: any) => e.kind === "heal" && e.key === "A") };
    };
    expect(xin().me.ad.total).toBeCloseTo(67.425, 6);
    expect(xin().me.hp.total).toBeCloseTo(776.35, 6);
    const off = at(xin()), on = at(xin(["determination"]));
    expect(off.at.slice(0, 2)).toEqual([2, 5]);
    expect(on.at.slice(0, 2)).toEqual([0, 3]);
    expect(off.amount).toBeCloseTo(7.09, 2);
    expect(off.heal.amount).toBeCloseTo(15.53, 2);
  });
});

describe("Diana's Moonsilver Blade count from a camp (primed, CONDITIONS)", () => {
  const diana = (conditions: string[] = []) => D.prepare({ champ: read("champions/Diana"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 }, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);

  it("2 attacks counted toward the every-3rd cleave with the toggle, none without", () => {
    expect(diana().primed).toEqual({});
    expect(diana(["moonsilver"]).primed).toEqual({ everyP0: 2 });
  });

  it("vs Lee Sin level 3: the cleave (20 + 5 x 2 = 30 magic, x 100/135.02 = 22.22) on attacks 3, 6, 9 off and 1, 4, 7 on", () => {
    const Y = lee(), at = (X: any) => {
      const hits = D.duel(X, Y, data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.kind === "hit" && e.key === "A");
      const times = [...new Set(hits.map((e: any) => e.t))];
      const cleave = hits.filter((e: any) => Math.abs(e.amount - 30 * 100 / (100 + Y.me.mr.total)) < 1e-6);
      return { at: cleave.map((e: any) => times.indexOf(e.t)), amount: cleave[0]?.amount };
    };
    expect(Y.me.mr.total).toBeCloseTo(35.02375, 6);
    expect(at(diana()).at.slice(0, 3)).toEqual([2, 5, 8]);
    expect(at(diana(["moonsilver"])).at.slice(0, 3)).toEqual([0, 3, 6]);
    expect(at(diana()).amount).toBeCloseTo(22.22, 2);
  });
});

describe("Xin Zhao's Q knock-up on the third empowered attack (ccOf nth)", () => {
  const xin = () => D.prepare({ champ: read("champions/XinZhao"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);

  it("ccOf reads \"The third Attack also Knocks Up\" as the 3rd of the cast's attacks, 0.75 s", () => {
    const X = xin();
    expect(D.ccOf(X.abilities.find((a: any) => a.key === "Q"), 1, { level: 3, me: X.me, target: lee().me, melee: true })).toMatchObject({ word: "knocks up", seconds: 0.75, nth: 3 });
  });

  it("vs Lee Sin level 3: Q cast at 0.29 s, its empowered hits at 1.47, 2.95, 4.42 s; the knock-up at 4.42 s, not at the cast", () => {
    const log = D.duel(xin(), lee(), data, { seconds: 8 }).log.filter((e: any) => e.who === 0);
    const q = log.filter((e: any) => e.kind === "hit" && Math.abs(e.amount - 10.52) < 0.01).map((e: any) => e.t);
    expect(q.slice(0, 3).map((t: number) => t.toFixed(2))).toEqual(["1.47", "2.95", "4.42"]);
    const cc = log.filter((e: any) => e.kind === "cc" && e.key === "Q");
    expect(cc.length).toBe(1); // the second Q (7.29 s) has no third attack before 8 s
    expect(cc[0].t).toBeCloseTo(q[2], 6);
    expect(cc[0].amount).toBeCloseTo(0.75, 6);
  });
});

describe("Qiyana's enchanted Q from range (CONDITIONS)", () => {
  const qiyana = (conditions: string[] = [], ranks: any = { Q: 1, W: 1, E: 1, R: 0 }) => D.prepare({ champ: read("champions/Qiyana"), level: 3, items: [], runes: [], shards: [], ranks, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);

  it("Q goes off at the start (cast 1 s before) and the combo drops its first Q (\"E Q W AA Q\" to \"E W AA Q\"); Q unlearned: nothing", () => {
    expect(qiyana()).toMatchObject({ set: [], before: {}, combo: "E Q W AA Q" });
    expect(qiyana(["qthrown"])).toMatchObject({ set: ["Q"], before: { Q: 1 }, open: [], opening: ["E", "W", "A", "Q"], combo: "E W AA Q" });
    expect(qiyana(["qthrown"], { Q: 3, W: 1, E: 1, R: 1 })).toMatchObject({ opening: ["E", "R", "A", "W", "Q"], combo: "E R AA W Q" });
    expect(qiyana(["qthrown"], { Q: 0, W: 1, E: 1, R: 0 })).toMatchObject({ set: [], before: {} });
  });

  it("vs Lee Sin level 3: Q hits 49.08 at 0 (70 x 100/142.64, no bonus AD), the refreshed Q and the next round 0.25 s sooner", () => {
    const Y = lee(), hits = (X: any) => D.duel(X, Y, data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.kind === "hit" && e.key === "Q");
    const on = hits(qiyana(["qthrown"])), off = hits(qiyana());
    const q = 70 * 100 / (100 + Y.me.armor.total);
    expect(Y.me.armor.total).toBeCloseTo(42.6375, 6);
    expect(on[0].t).toBe(0);
    expect(on[0].amount).toBeCloseTo(q, 6);
    const rounds = (list: any[]) => [...new Set(list.map((e: any) => +e.t.toFixed(2)))];
    expect(rounds(on)).toEqual([0, 0.25, 7]); // set Q, W's refresh, then 7 s after the refreshed cast
    expect(rounds(off)).toEqual([0, 0.5, 7.25]);
  });
});

describe("Naafiri's Q recast (RECASTS) and Q from range (CONDITIONS)", () => {
  const naafiri = (conditions: string[] = [], ranks: any = { Q: 1, W: 1, E: 1, R: 0 }) => D.prepare({ champ: read("champions/Naafiri"), level: 3, items: [], runes: [], shards: [], ranks, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
  const qs = (X: any) => D.duel(X, lee(), data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.key === "Q").map((e: any) => [e.kind, +e.t.toFixed(2), +e.amount.toFixed(2)]);
  // Lee level 3: 42.6375 armor, 804.3 health; Naafiri 57.95 AD, no bonus AD until W (22% of total AD).
  const f = 100 / 142.6375, first = 35 * f, recast = (30 + 0.4 * 0.22 * 57.95) * (1 + (2 * first) / 804.3) * f;

  it("off: the first Q hits 35 and bleeds 35, the combo's second Q (after W) is the recast, 30 + 0.4 bonus AD grown by missing health, healing 55", () => {
    expect(naafiri()).toMatchObject({ set: [], open: [], combo: "Q W Q E AA AA AA" });
    const q = qs(naafiri());
    expect(q.slice(0, 2)).toEqual([["hit", 0, +first.toFixed(2)], ["hit", 0, +first.toFixed(2)]]); // no recast damage or heal on the first cast
    expect(q[2][0]).toBe("hit");
    expect(q[2][1]).toBe(0.5); // Q 0.25 s, W 0.25 s, then the recast, not 9 s later
    expect(q.filter((e: any) => e[0] === "heal").map((e: any) => e[1])).toEqual([0.5, 9.5]); // once per recast, 0.5 s after the cast
    expect(q.find((e: any) => e[0] === "heal" && e[1] === 9.5)[2]).toBe(55);
  });

  it("on: the first cast and bleed land at 0 (cast 1 s before), the recast stays after W: 26.11 by hand; Q unlearned: nothing", () => {
    expect(naafiri(["qrange"])).toMatchObject({ set: ["Q"], before: { Q: 1 }, open: ["Q"], opening: ["W", "Q", "E", "A", "A", "A"], combo: "W Q E AA AA AA" });
    expect(naafiri(["qrange"], { Q: 3, W: 1, E: 1, R: 1 }).combo).toBe("R AA E Q AA W AA AA AA"); // "R Q AA E Q AA W AA AA AA"
    expect(naafiri(["qrange"], { Q: 0, W: 1, E: 1, R: 0 })).toMatchObject({ set: [], open: [] });
    const q = qs(naafiri(["qrange"]));
    expect(recast).toBeCloseTo(26.109, 3);
    expect(q.slice(0, 3)).toEqual([["hit", 0, +first.toFixed(2)], ["hit", 0, +first.toFixed(2)], ["hit", 0.25, +recast.toFixed(2)]]);
    expect(q[3][1]).toBe(8); // Q back 9 s after its cast 1 s before the fight
  });
});

describe("Talon's Q in melee range (SET_UP)", () => {
  it("vs Lee Sin level 3: rank 1 crits for 97.5 (65 x 1.5) x 100/142.64, not the leap's 65; no heal without a kill", () => {
    const X = D.prepare({ champ: read("champions/Talon"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
    const Y = D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
    const log = D.duel(X, Y, data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.key === "Q");
    const hits = log.filter((e: any) => e.kind === "hit");
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) expect(h.amount).toBeCloseTo(97.5 * 100 / (100 + Y.me.armor.total), 6);
    expect(log.filter((e: any) => e.kind === "heal")).toEqual([]);
  });
});

describe("crowd control from ability texts", () => {
  it("reads lengths, defaults displacements, and skips slows and immunities", () => {
    const j4 = read("champions/JarvanIV").abilities.find((a: any) => a.slot === "Q");
    expect(D.ccOf(j4, 1, {})).toMatchObject({ seconds: 0.75, moved: true });
    expect(D.ccOf(ability("Q", "<status>Knocks Back</status> the target."), 1, {})).toMatchObject({ seconds: 0.5, moved: true });
    expect(D.ccOf(ability("Q", "<status>Slows</status> by 30% for 2 seconds."), 1, {})).toBeNull();
    expect(D.ccOf(ability("Q", "Becomes immune to <status>Stuns</status> for 3 seconds."), 1, {})).toBeNull();
    expect(D.ccOf(ability("Q", "<status>Roots</status> the target for 2 seconds."), 1, {})).toBeNull(); // both stand in range already
    expect(D.ccOf(ability("Q", "<status>Silences</status> for 1.5 seconds."), 1, {})).toMatchObject({ seconds: 1.5, silence: true });
    expect(D.ccOf(ability("Q", "<status>Silences</status> for 2 seconds and <status>Stuns</status> for 1 second."), 1, {})).toMatchObject({ seconds: 1, silence: false });
    expect(D.ccOf(ability("Q", "<status>Stuns</status> for @Dur@ seconds.", { dur: { e: ["rank", 1, 1.25, 1.5] } }), 2, {})).toMatchObject({ seconds: 1.25 });
  });

  it("skips crowd control that only lands on monsters or minions", () => {
    expect(D.ccOf(ability("Q", "Hits champions. Monsters hit by the boulder are <status>Stunned</status> for 2.5 seconds."), 1, {})).toBeNull();
    expect(D.ccOf(ability("Q", "Minions are <status>Knocked Up</status>."), 1, {})).toBeNull();
    expect(D.ccOf(ability("Q", "Monsters take more. Enemies are <status>Stunned</status> for 1 second."), 1, {})).toMatchObject({ seconds: 1 });
    // Taliyah's Q stuns monsters only; her E's stones stun champions.
    const tal = read("champions/Taliyah").abilities;
    expect(D.ccOf(tal.find((a: any) => a.slot === "Q"), 1, {})).toBeNull();
    expect(D.ccOf(tal.find((a: any) => a.slot === "E"), 1, {})).toMatchObject({ word: "stunning" });
    // Evelynn's W charms champions for its own length; the monsters' line after it doesn't count.
    const eve = read("champions/Evelynn").abilities.find((a: any) => a.slot === "W");
    expect(D.ccOf(eve, 1, {})).toMatchObject({ word: "charms", seconds: D.ccOf({ ...eve, text: eve.text.split("<li>Against monsters")[0] }, 1, {}).seconds });
  });

  it("a range of lengths gives its low end (no charging, up close)", () => {
    const nums = { min: { e: 0.25 }, max: { e: 1.25 } };
    expect(D.ccOf(ability("W", "<status>Stuns</status> for @Min@ to @Max@ seconds.", nums), 1, {})).toMatchObject({ seconds: 0.25 });
    expect(D.ccOf(ability("W", "<status>Stuns</status> for between @Min@ and 2 seconds.", nums), 1, {})).toMatchObject({ seconds: 0.25 });
    expect(D.ccOf(ability("W", "<status>Stuns</status> for between 0.5 and @Max@ seconds.", nums), 1, {})).toMatchObject({ seconds: 0.5 });
    // Viego W was 1 s (the unread range fell back to the default); Hecarim R's fear 0.75 (0.75 to 1.5 by distance).
    expect(D.ccOf(read("champions/Viego").abilities.find((a: any) => a.slot === "W"), 1, {})).toMatchObject({ seconds: 0.25 });
    expect(D.ccOf(read("champions/Hecarim").abilities.find((a: any) => a.slot === "R"), 1, {})).toMatchObject({ seconds: 0.75 });
  });

  it("skips crowd control on the other enemies around the target", () => {
    expect(D.ccOf(ability("R", "Hits the champion. Other nearby enemies are <status>Knocked Back</status>."), 1, {})).toBeNull();
    // "each other" isn't others: Irelia E still stuns.
    expect(D.ccOf(ability("E", "They fly towards each other <status>Stunning</status> for 0.75 seconds."), 1, {})).toMatchObject({ seconds: 0.75 });
    expect(D.ccOf(read("champions/Viego").abilities.find((a: any) => a.slot === "R"), 1, {})).toBeNull();
    expect(D.ccOf(read("champions/Camille").abilities.find((a: any) => a.slot === "R"), 1, {})).toBeNull();
  });
});

describe("a jungler at a level", () => {
  const row = {
    lv: { "1Q": [90, 50], "1W": [10, 5], "2W": [80, 40], "3E": [70, 30], "4Q": [60, 30], "5Q": [60, 30], "6R": [60, 30] },
    pg: { "8010-9111-9104-8014|8304-8347": [50, 25] }, sh: { "0:5005": [9, 4], "1:5008": [9, 4], "2:5001": [9, 4] },
    st: { "1101-2003": [40, 20], "1102-2003": [5, 2] },
    path: { "8010|12": [30, 15], "8010|12>13": [20, 10], "8010|13": [5, 2] }, cmp: { "1|12|10>11": [8, 4] },
    m: { m_games: 10, secs: 10 * 60 * 25, gold: 10 * 12000 }, // 12,000 gold in an average 25:00 game
    gm: { 3: [1400 * 20, 20], 4: [1600 * 20, 20], 7: [2500 * 20, 20], 8: [2800 * 20, 20] }, // timelines' gold by minute
    sp: { "4-11": [80, 40], "11-14": [20, 12] },
  };
  const at = (level: number) => D.jungleBuild(row, level, { ...made, items: { ...made.items, 1101: { gold: 450, stats: {} } }, runes: data.runes });

  it("takes the most common skill at each level, page, shards and pet", () => {
    const b = at(6);
    expect(b.ranks).toEqual({ Q: 3, W: 1, E: 1, R: 1 });
    expect(b.runes).toEqual([8010, 9111, 9104, 8014, 8304, 8347]);
    expect(b.shards).toEqual([5005, 5008, 5001]);
    expect(b.items[0]).toBe(1101);
    expect(b.spells).toEqual([4, 11]);
  });

  it("reaches levels when timelines say, once a level has 20 games and 90% of games get there", () => {
    const lm = { 2: [100 * 40, 40], 3: [130 * 19, 19], 6: [300 * 40, 40], 7: [200 * 40, 40], 15: [1200 * 30, 30] };
    const w = D.levelMinutes({ lm });
    expect(w[2]).toBeCloseTo(100 / 60); // measured: 1:40
    const pace = 100 / 60 / 1.75; // 1:40 against the fixed 1:45
    expect(w[3]).toBeCloseTo(100 / 60 + 0.55 * pace); // 19 games: the fixed gap from level 2, at its pace
    expect(w[5]).toBeCloseTo(100 / 60 + (4.7 - 1.75) * pace); // not recorded
    expect(w[6]).toBe(5); // 300 s
    expect(w[7]).toBe(5); // 200 s would be before level 6: held at level 6's time
    // Level 15: 30 of 40 games reach it (75%), and they're the fast ones: 20:00 isn't trusted. Fixed gaps from
    // level 7 at level 7's pace (5:00 against 7:36).
    expect(w[15]).toBeCloseTo(5 + (25 - 7.6) * (5 / 7.6));
    expect(w.measured.slice(2, 8)).toEqual([true, false, false, false, true, true]);
    expect(w.measured[15]).toBe(false);
    expect([...D.levelMinutes(null)]).toEqual(D.LEVEL_MINUTE);
  });

  it("puts junglers at level 15 around 25:00 and 18 after 30:00 without timelines", () => {
    const w = D.levelMinutes(null);
    expect(w[15]).toBe(25);
    expect(w[18]).toBeGreaterThan(30);
    for (let l = 3; l <= 18; l++) expect(w[l]).toBeGreaterThan(w[l - 1]);
  });

  it("buys the build of the recall before the level", () => {
    // Level 6 at 7:30 instead of 6:12: the build is the one bought at the 7:30 recall.
    const late = D.jungleBuild({ ...row, lm: { 6: [450 * 25, 25] } }, 6, { ...made, items: { ...made.items, 1101: { gold: 450, stats: {} } }, runes: data.runes });
    expect(late).toMatchObject({ minute: 7.5, recall: 7.5, items: [1101, 12, 13] });
  });

  it("goes back to shop at the measured recalls, falling back to RECALLS moved by the last measured one", () => {
    expect(D.recallMinutes(null)).toEqual(D.RECALLS);
    // Shop 1 at 4:00 (24 games), shop 2 too few games, shop 3 at 12:00, shop 9 at 30:00 (past RECALLS' end).
    const rc = { 1: [240 * 24, 24], 2: [400 * 5, 5], 3: [720 * 20, 20], 9: [1800 * 30, 30] };
    const r = D.recallMinutes({ rc });
    expect(r).toHaveLength(9);
    expect(r[0]).toBeCloseTo(4); // measured
    expect(r[1]).toBeCloseTo(7.9); // RECALLS' 7.5 moved 0.4 later, like shop 1
    expect(r[2]).toBeCloseTo(12); // measured
    expect(r[3]).toBeCloseTo(15.5); // 14.5 moved 1 later, like shop 3
    expect(r[6]).toBeCloseTo(26);
    expect(r[7]).toBeCloseTo(29.5); // past RECALLS: its last spacing, 3.5
    expect(r[8]).toBeCloseTo(30); // measured
    // Never falls: a measured shop earlier than the guess before it is kept just after it.
    const odd = D.recallMinutes({ rc: { 1: [600 * 20, 20], 2: [300 * 20, 20] } });
    expect(odd.slice(0, 2)).toEqual([10, 10.25]);
  });

  it("buys at the measured recall before the level", () => {
    // Level 6 at 7:30; measured shops at 3:00 and 7:00: the build is the one bought at 7:00, with the gold of 7:00.
    const at = D.jungleBuild({ ...row, lm: { 6: [450 * 25, 25] }, rc: { 1: [180 * 20, 20], 2: [420 * 20, 20] } }, 6, { ...made, runes: data.runes });
    expect(at.recall).toBeCloseTo(7);
    expect(at.gold).toBe(Math.round(D.goldAt({ ...row, lm: { 6: [450 * 25, 25] } }, 7)));
  });

  it("ranks Udyr's R like a basic ability: from level 1, up to 6, not forced at 6", () => {
    const udyr = read("champions/Udyr");
    expect(D.basicR(udyr)).toBe(true);
    expect(D.basicR(read("champions/LeeSin"))).toBe(false);
    const bare = { mx: { QEW: [9, 5] } }; // nothing recorded per level: first three levels one each, then Q, E, W, R
    const b = (level: number, r: object = bare) => D.jungleBuild(r, level, made, udyr).ranks;
    expect(b(3)).toEqual({ Q: 1, W: 1, E: 1, R: 0 }); // one each of Q, E, W first
    // Levels: 1 Q, 2 E, 3 W, 4 Q, 5 E... caps ceil(l/2): at 6 Q 3, E 2, W 1; R never forced.
    expect(b(6)).toEqual({ Q: 3, W: 1, E: 2, R: 0 });
    // Recorded R at level 1 counts (an ultimate's cap would refuse it); rank 6 reachable at 11.
    const rec = { mx: { RQE: [9, 5] }, lv: { "1R": [9, 5], "2E": [9, 5], "3R": [9, 5], "4Q": [9, 5] } };
    expect(b(4, rec)).toEqual({ Q: 1, W: 0, E: 1, R: 2 });
    expect(b(18, rec)).toEqual({ Q: 6, W: 0, E: 6, R: 6 });
    // Other junglers still take R at 6, 11 and 16.
    expect(D.jungleBuild(bare, 6, made, read("champions/LeeSin")).ranks.R).toBe(1);
  });

  it("keeps Udyr's R stance with the ultimate down, and his combo uses it", () => {
    const side = { champ: read("champions/Udyr"), level: 4, items: [], runes: [], shards: [], ranks: { Q: 1, W: 0, E: 1, R: 2 }, ult: false };
    const X = D.prepare(side, data);
    expect(X.ranks.R).toBe(2);
    expect(X.ult).toBe(false); // not an ultimate: no "ultimate up" variant
    expect(X.opening).toContain("R");
    expect(X.opening).not.toContain("W"); // no points in W
  });

  it("shops only at recalls, with the gold earned by then", () => {
    // Gold from timelines between whole minutes, less 450 for the pet. No recall before 3:36: only the pet.
    for (const level of [1, 2, 4]) expect(at(level)).toMatchObject({ recall: null, items: [1101] });
    expect(at(6)).toMatchObject({ recall: 3.6, gold: 1520, budget: 1070, items: [1101, 12] }); // 1,400 + 0.6 × 200: Whole, not Next
    expect(at(8)).toMatchObject({ recall: 7.5, gold: 2650, items: [1101, 12, 13] });
  });

  it("takes gold by the minute from timelines, else from the row's real game totals", () => {
    const gm = { 5: [2000 * 20, 20], 6: [2300 * 19, 19], 10: [3600 * 20, 20] };
    const m = { m_games: 10, secs: 10 * 60 * 25, gold: 10 * 12000 };
    expect(D.goldAt({ gm, m }, 5)).toBe(2000);
    // No row data: the fallback through 551 at 1:30, GOLD_AT_10 and the live average (27:00, 13,000).
    expect(D.goldAt(null, 0)).toBe(500);
    expect(D.goldAt(null, 1.5)).toBe(551);
    expect(D.goldAt(null, 10)).toBe(D.GOLD_AT_10);
    expect(D.goldAt(null, 27)).toBeCloseTo(13000);
    // The row's own average: 12,000 at 25:00, and the same slope past it.
    const slope = (12000 - 3500) / 15;
    expect(D.goldAt({ m }, 20)).toBeCloseTo(3500 + 10 * slope);
    expect(D.goldAt({ m }, 30)).toBeCloseTo(12000 + 5 * slope);
    // 5:30: minute 6 has only 19 games, so from 5:00 at the fallback's slope (1:30 to 10:00).
    const early = (3500 - 551) / 8.5;
    expect(D.goldAt({ gm, m }, 5.5)).toBeCloseTo(2000 + 0.5 * early);
    // 14:30, past the last measured minute (10): 3,600 plus the fallback's rise from 10:00.
    expect(D.goldAt({ gm, m }, 14.5)).toBeCloseTo(3600 + 4.5 * slope);
  });

  it("buys through recipes, in the recorded order, keeping what it already has", () => {
    const its = made.items;
    expect(D.shop([], 500, [12], {}, its).items).toEqual([10]); // 300 for the first part; 400 more doesn't fit
    expect(D.shop([], 500, [12], { "1|12|11>10": [5, 2] }, its).items).toEqual([11]);
    expect(D.shop([10], 700, [12], {}, its)).toEqual({ items: [12], left: 0 });
    expect(D.shop([], 2100, [12, 13], {}, its)).toEqual({ items: [12, 13], left: 0 });
  });

  it("buys the parts it can afford when the next one in order doesn't fit", () => {
    // Recorded order 11 (400) then 10 (300), 350 gold: 11 doesn't fit, 10 does, 50 left.
    expect(D.shop([], 350, [12], { "1|12|11>10": [5, 2] }, made.items)).toEqual({ items: [10], left: 50 });
    // Already holding 11: 300 buys 10, the whole still needs 300 more.
    expect(D.shop([11], 300, [12], {}, made.items)).toEqual({ items: [10, 11], left: 0 });
  });

  it("stacks runes by the minute", () => {
    const build = { level: 9, minute: 9.5, items: [], runes: [8010, 9104, 8128, 8429] };
    const opt = D.stacksAt(build, data);
    expect(Object.entries(opt).filter(([k]) => k !== "r8010.n")).toEqual([["r9104.n", 9], ["r8128.souls", 4], ["r8429.on", 0]]);
  });
});

describe("real junglers", () => {
  const real = (id: string, ult = true, level = 9) => D.prepare({ champ: read(`champions/${id}`), level, items: [], runes: [], shards: [], ranks: { Q: 5, W: 2, E: 2, R: 1 }, ult }, data);

  it("open with their combo, before and from level 6", () => {
    expect(real("LeeSin").opening).toEqual(["Q", "W", "R", "Q", "W", "A", "E", "A", "E", "A"]);
    expect(real("LeeSin", false).opening).toEqual(["W", "A", "A", "W", "A", "E", "A", "E", "A", "Q", "Q"]);
    expect(real("Jayce", false).opening).toContain("R"); // a form swap, not an ultimate
  });

  it("plays both combos in the log and someone wins", () => {
    const r = D.duel(real("LeeSin"), real("JarvanIV"), data);
    const keys = (who: number) => r.log.filter((e: any) => e.who === who && e.kind === "hit").map((e: any) => e.key);
    expect(keys(0).slice(0, 3)).toEqual(["Q", "R", "Q"]); // Q, W (a shield), R, then the second Q: Resonating Strike
    expect(keys(1)[0]).toBe("E");
    expect(r.log.some((e: any) => e.who === 1 && e.kind === "cc" && e.key === "Q")).toBe(true);
    expect(r.finished).toBe(true);
  });

  it("Udyr, Taliyah and Zaahen play their written combos", () => {
    // Udyr opens with E's stun; Taliyah's E then W stuns (her Q's boulder stuns only monsters); Zaahen's Q recast knocks up.
    const vs = (id: string, ult = true) => D.duel(real(id, ult), real("Garen", ult), data, { head: 3 });
    const cc = (r: any) => r.log.filter((e: any) => e.who === 0 && e.kind === "cc").map((e: any) => [e.key, e.word]);
    // R is a stance he ranks like the others: "ultimate down" leaves it in.
    expect(real("Udyr", false).opening).toEqual(["E", "A", "A", "R", "A", "A", "Q", "A", "A", "W", "A", "A"]);
    expect(D.prepare({ champ: read("champions/Udyr"), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 2, E: 2, R: 0 } }, data).opening)
      .toEqual(["E", "A", "A", "Q", "A", "A", "W", "A", "A"]);
    expect(cc(vs("Udyr"))[0]).toEqual(["E", "stun"]);
    expect(cc(vs("Taliyah")).slice(0, 2)).toEqual([["E", "stunning"], ["W", "knocking"]]);
    expect(cc(vs("Taliyah")).some(([k]: any) => k === "Q")).toBe(false);
    const z = vs("Zaahen");
    expect(cc(z).slice(0, 2)).toEqual([["W", "pulls"], ["Q", "knocks"]]);
    const qs = z.log.filter((e: any) => e.who === 0 && e.kind === "hit" && e.key === "Q").map((e: any) => e.t);
    expect(qs.length).toBeGreaterThanOrEqual(2); // the double slash, then the recast's own hit
  });

  it("a longer head start never hurts the one starting", () => {
    for (const [a, b] of [["LeeSin", "JarvanIV"], ["Graves", "Hecarim"], ["Viego", "Khazix"]]) {
      const margin = (head: number) => { const r = D.duel(real(a), real(b), data, { head }); return r.winner === 0 ? r.left[0] : -r.left[1]; };
      const m = [0, 2, 5].map(margin);
      expect(m[1] >= m[0] - 1 && m[2] >= m[1] - 1, `${a} v ${b}: ${m}`).toBe(true);
    }
  });

  it("smallest head start to win", () => {
    expect(D.needed([{ head: -1, winner: 1, finished: true }, { head: 0, winner: 1, finished: true }, { head: 2, winner: 0, finished: true }, { head: 3, winner: 0, finished: true }])).toEqual([2, 0]);
    expect(D.needed([{ head: 0, winner: 1, finished: false }])).toEqual([null, null]);
  });
});

describe("Smite and the jungle pet", () => {
  // The made-up champions with the real pet items: Scorchclaw 1101, Gustwalker 1102, Mosstomper 1103.
  const pets: any = { ...made, items: { ...made.items, 1101: items[1101], 1102: items[1102], 1103: items[1103] } };
  const with_ = (c: any, pet: number, petStage?: number, o: any = {}) =>
    D.prepare({ champ: c, level: 1, items: [pet], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 }, petStage, ...o }, pets);
  const bare = (c: any) => D.prepare({ champ: c, level: 1, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, pets);

  it("the pet grows with the minute: Smite reaches champions from 4.5, fully grown from 11", () => {
    const at = (minute: number) => D.petOf({ items: [1103], level: 1, minute }, pets).stage;
    expect([at(3), at(4.5), at(10.9), at(11)]).toEqual([0, 1, 1, 2]);
    expect(D.petOf({ items: [1001], level: 1 }, pets)).toBe(null);
  });

  it("Smite deals 40 true damage once, at the start, when it can reach champions", () => {
    const r = D.duel(with_(champ("A", 60), 1102, 1), bare(champ("B", 60)), pets);
    const smites = r.log.filter((e: any) => e.key === "Smite");
    expect(smites).toEqual([{ t: 0, who: 0, kind: "hit", key: "Smite", amount: 40 }]);
    // A 46.15 attack and Smite at 0: B has 600 - 46.15 - 40 after the first moment.
    expect(r.log.filter((e: any) => e.t === 0 && e.who === 0).reduce((n: number, e: any) => n + e.amount, 0)).toBeCloseTo(40 + HIT_A, 6);
    // Held back 2 s, it smites when it can act.
    expect(D.duel(with_(champ("A", 60), 1102, 1), bare(champ("B", 60)), pets, { head: -2 }).log.find((e: any) => e.key === "Smite").t).toBeCloseTo(2, 6);
    // An egg: no Smite on champions.
    expect(D.duel(with_(champ("A", 60), 1102, 0), bare(champ("B", 60)), pets).log.some((e: any) => e.key === "Smite")).toBe(false);
  });

  it("Mosstomper, grown, starts the fight with 200 shield at level 1 (360 at 18)", () => {
    expect(D.petOf({ items: [1103], level: 18 }, pets, 2).shield).toBe(360);
    // B's 46.15 hits: four leave 15.4 of the shield, the fifth takes the rest and 30.77 of health.
    const r = D.duel(with_(champ("A", 1), 1103, 2), bare(champ("B", 60)), pets, { seconds: 5 * (1 / 0.6) - 0.01 });
    expect(r.log[0]).toMatchObject({ t: 0, who: 0, kind: "shield", key: "Mosstomper", amount: 200 });
    expect(r.left[0]).toBeCloseTo(600 - (5 * HIT_A - 200), 6);
    // Not grown: no shield.
    expect(D.duel(with_(champ("A", 1), 1103, 1), bare(champ("B", 60)), pets, { seconds: 1 }).left[0]).toBeCloseTo(600 - HIT_A, 6);
  });

  it("Scorchclaw, grown, burns 5% of the target's health over 4 s on the first hit, again once the embers refill", () => {
    // A's first hit at 0: 30 true damage, 7.5 at 1, 2, 3, 4. Embers refill in 16.67 s: the hit at 16.67 or the next one
    // burns again (4 more ticks by 22 s); the third would come after 33 s.
    const r = D.duel(with_(champ("A", 10), 1101, 2), bare(champ("B", 10)), pets);
    const ticks = r.log.filter((e: any) => e.key === "Scorchclaw");
    expect(ticks.slice(0, 4).map((e: any) => [e.t, e.amount])).toEqual([[1, 7.5], [2, 7.5], [3, 7.5], [4, 7.5]]);
    expect(ticks.length).toBe(8);
    expect(ticks[4].t).toBeGreaterThanOrEqual(17.66);
  });

  it("the burn keeps ticking while its dealer is stunned", () => {
    const stun = ability("Q", "Hits the target, <status>Stunning</status> it for 2.5 seconds.", {}, 100);
    // B stuns A at 1 s (held back 1 s); A hit at 0, so its burn ticks at 1..4 while A waits until 3.5.
    const r = D.duel(with_(champ("A", 10), 1101, 2), side(champ("B", 10, [stun])), pets, { head: 1 });
    expect(r.log.filter((e: any) => e.key === "Scorchclaw").slice(0, 4).map((e: any) => e.t)).toEqual([1, 2, 3, 4]);
  });

  it("Gustwalker's speed changes nothing: both start in range", () => {
    const gust = D.duel(with_(champ("A", 60), 1102, 2), bare(champ("B", 60)), pets);
    const plain = D.duel(with_(champ("A", 60), 1102, 1), bare(champ("B", 60)), pets);
    expect(gust.log).toEqual(plain.log);
  });
});

describe("Ignite and Flash", () => {
  const lit = (c: any, o: any = {}) => side(c, { spells: [11, 14], ...o });

  it("Ignite deals 50 + 20 a level as true damage, a fifth each second for 5 s, cast at the start", () => {
    // Level 1: 70, 14 at 1, 2, 3, 4, 5. A attacks for 1: B ends at 600 - 70 - its 1-damage hits.
    const r = D.duel(lit(champ("A", 1)), side(champ("B", 1)), made, { seconds: 6 });
    expect(r.log.find((e: any) => e.kind === "ignite")).toMatchObject({ t: 0, who: 0, amount: 70, until: 5 });
    expect(r.log.filter((e: any) => e.key === "Ignite" && e.kind === "hit").map((e: any) => [e.t, e.amount])).toEqual([[1, 14], [2, 14], [3, 14], [4, 14], [5, 14]]);
    // Level 9: 50 + 180 = 230.
    expect(D.duel(lit(champ("A", 1), { level: 9 }), side(champ("B", 1)), made, { seconds: 1 }).log.find((e: any) => e.kind === "ignite").amount).toBe(230);
    // Held back 2 s, it ignites when it can act; without Ignite in the pair, nothing.
    expect(D.duel(lit(champ("A", 1)), side(champ("B", 1)), made, { head: -2, seconds: 3 }).log.find((e: any) => e.kind === "ignite").t).toBe(2);
    expect(D.duel(side(champ("A", 1), { spells: [4, 11] }), side(champ("B", 1)), made).log.some((e: any) => e.key === "Ignite")).toBe(false);
  });

  it("Ignite cuts the target's healing by 40% while it burns, then not", () => {
    // B steals half of each 46.15 hit: 23.08 healed, 13.85 while ignited (first 5 s). A hits for 1 and ignites.
    const leech = (o: any = {}) => side(champ("B", 60), { items: [1], ...o });
    const heals = (r: any) => r.log.filter((e: any) => e.who === 1 && e.kind === "heal").map((e: any) => [Number(e.t.toFixed(2)), Number(e.amount.toFixed(2))]);
    // B starts 1 s late so it is hurt before it heals: its hits at 1, 2.67, 4.33 are cut, 6, 7.67 are not.
    const r = D.duel(lit(champ("A", 60)), leech(), made, { head: 1, seconds: 8 });
    const half = HIT_A / 2;
    expect(heals(r)).toEqual([[1, +(half * 0.6).toFixed(2)], [2.67, +(half * 0.6).toFixed(2)], [4.33, +(half * 0.6).toFixed(2)], [6, +half.toFixed(2)], [7.67, +half.toFixed(2)]]);
  });

  it("Flash changes nothing: both start in range and every ability hits", () => {
    const flash = D.duel(side(champ("A", 60), { spells: [4, 11] }), side(champ("B", 60)), made);
    expect(flash.log).toEqual(D.duel(side(champ("A", 60)), side(champ("B", 60)), made).log);
  });
});

describe("isolated targets", () => {
  // Kha'Zix Q rank 1 at level 1, no items: 80 + 105% bonus AD (0) = 80 plain, x2.1 = 168 isolated. No armor, so dealt = raw.
  const kz = read("champions/Khazix");
  const q = (parts: any) => E.simulate({
    build: { champ: kz, level: 1, items: [], runes: [], shards: [], opt: {} }, data,
    target: E.plainTarget({ hp: 100000, armor: 0, mr: 0, kind: "champion" }), actions: ["Q"], ranks: { Q: 1 }, crits: "never",
    parts: { Q: parts }, onHit: {}, stacks: {},
  }).hits.filter((h: any) => h.action === "Q").map((h: any) => h.dealt);

  it("Kha'Zix Q deals its isolated damage in a duel: 168, not 80", () => {
    const X = D.prepare({ champ: kz, level: 1, items: [], runes: [], shards: [], ranks: { Q: 1, W: 0, E: 0, R: 0 } }, data);
    expect(q(X.parts.Q)).toEqual([expect.closeTo(168, 6)]);
  });

  it("the calculator's parts keep the plain 80", () => {
    // @ts-ignore plain JavaScript
    return import("../public/labels.js").then(({ LABELS }) => import("../public/abilities.js").then(({ keyed }) => {
      const a = keyed(kz).find((x: any) => x.key === "Q");
      expect(q(E.partsOf(a, LABELS.Khazix))).toEqual([expect.closeTo(80, 6)]);
    }));
  });
});

describe("guards and ramps (Hecarim)", () => {
  const plainW = ability("W", "Gains armor.");
  it("Frost Armor (Sejuani's rested guard): up from the start, lingers 3 s after her first hit taken, only when switched on", () => {
    // 10 armor and 10 magic resist from the text (no bonus armor). A's hits at 0 (until 3), 1.667 through 40 armor; 3.333
    // and 5 through 30. With a 2 s head start for B, A first hits at 2: armored until 5, so 2 and 3.667, then 5.333 plain.
    const P = ability("P", "Frost Armor.", { totalarmortooltip: { e: 10 }, totalmrtooltip: { e: 10 } });
    const sej = (conditions: string[] = []) => side(champ("Sejuani", 100, [P]), { conditions });
    expect(sej(["frost"])).toMatchObject({ rested: ["P"], guards: { P: { armor: 10, mr: 10, linger: 3 } } });
    expect(sej().rested).toEqual([]);
    const hitsOn = (X: any, head = 0) => {
      const r = D.duel(side(champ("A", 60)), X, made, { head: -head });
      return { r, h: r.log.filter((e: any) => e.who === 0 && e.kind === "hit").map((e: any) => [e.t, e.amount]) };
    };
    const armored = HIT_A * 130 / 140;
    const on = hitsOn(sej(["frost"]));
    expect(on.h.slice(0, 4).map((x: any) => x[1])).toEqual([armored, armored, HIT_A, HIT_A].map((v) => expect.closeTo(v, 6)));
    expect(on.r.log.find((e: any) => e.kind === "guard")).toMatchObject({ who: 1, t: 0, key: "P", amount: 10, until: 3 });
    const late = hitsOn(sej(["frost"]), 2);
    expect(late.h.slice(0, 3)).toEqual([[2, armored], [2 + 1 / 0.6, armored], [2 + 2 / 0.6, HIT_A]].map(([t, v]) => [expect.closeTo(t, 6), expect.closeTo(v, 6)]));
    expect(hitsOn(sej()).h.slice(0, 2).map((x: any) => x[1])).toEqual([HIT_A, HIT_A].map((v) => expect.closeTo(v, 6)));
  });

  it("Sejuani's real Frost Armor at level 1: 10 armor and magic resist", () => {
    const X = D.prepare({ champ: read("champions/Sejuani"), level: 1, items: [], runes: [], shards: [], ranks: { Q: 1 }, conditions: ["frost"] }, data);
    expect(X.rested).toEqual(["P"]);
    expect(X.guards.P).toMatchObject({ armor: 10, mr: 10, linger: 3 });
  });

  it("a guard's bonus armor rescales the hits that land while it lasts", () => {
    // B casts W at 0 for 20 armor over 4 s. A's hits come at 0 (before the guard: A first on ties), 1.667, 3.333 and 5:
    // the middle two against 50 armor instead of 30, so 100/150 instead of 100/130 of 60.
    const B = side(champ("B", 100, [plainW]), { guards: { W: { armor: 20, mr: 0, seconds: 4 } } });
    const r = D.duel(side(champ("A", 60)), B, made);
    expect(r.log.find((e: any) => e.kind === "guard")).toMatchObject({ who: 1, t: 0, until: 4 });
    const hits = r.log.filter((e: any) => e.who === 0 && e.kind === "hit").map((e: any) => e.amount);
    expect(hits.slice(0, 4)).toEqual([HIT_A, HIT_A * 130 / 150, HIT_A * 130 / 150, HIT_A].map((v) => expect.closeTo(v, 6)));
  });

  it("a guard's damage reduction takes its share off the hits that land while it lasts", () => {
    // B casts W at 0 for 50% less damage over 4 s. A's hits at 0 (before the guard: A first on ties), 1.667, 3.333
    // and 5: the middle two halved.
    const B = side(champ("B", 100, [plainW]), { guards: { W: { cut: 50, seconds: 4 } } });
    const r = D.duel(side(champ("A", 60)), B, made);
    const hits = r.log.filter((e: any) => e.who === 0 && e.kind === "hit").map((e: any) => e.amount);
    expect(hits.slice(0, 4)).toEqual([HIT_A, HIT_A / 2, HIT_A / 2, HIT_A].map((v) => expect.closeTo(v, 6)));
  });

  it("a guard's leech heals a share of the caster's damage while it lasts", () => {
    // A casts W at 0 (half its damage back for 4 s), then attacks at 0.25, 1.917, 3.583 (healed) and 5.25 (not).
    // B's attack at 0 has taken 76.9 by then, so each healed hit gives back 23.1.
    const A = side(champ("A", 60, [plainW]), { guards: { W: { leech: 50, seconds: 4 } } });
    const r = D.duel(A, side(champ("B", 100)), made);
    const heals = r.log.filter((e: any) => e.who === 0 && e.kind === "heal" && e.key === "leech");
    expect(heals.map((e: any) => e.t)).toEqual([0.25, 0.25 + 1 / 0.6, 0.25 + 2 / 0.6].map((v) => expect.closeTo(v, 6)));
    expect(heals[0].amount).toBeCloseTo(HIT_A / 2, 6);
  });

  it("a ramp: each hit a stack, shorter cooldown and more damage, up to the max", () => {
    // Q 100 damage, 4 s cooldown; a stack takes 0.75 s off and adds 10%, up to 3.
    // Casts at 0 (100), 3.25 (110), 5.75 (120), 7.5 (130, still 3 stacks); the next would be at 9.25, after 8 s.
    const q = ability("Q", "Deals <physicalDamage>@Damage@ physical damage</physicalDamage>.", { damage: { e: 100 } }, 4);
    const X = side(champ("A", 60, [q]), { ramps: { Q: { less: 0.75, more: 10, max: 3, seconds: 8 } } });
    const r = E.simulate({
      build: X.build, data: made, target: E.plainTarget({ hp: 100000, armor: 0, mr: 0, kind: "champion" }), ranks: X.ranks,
      parts: X.parts, onHit: X.onHit, fight: { seconds: 8, attack: false, casts: X.casts }, ramps: X.ramps,
    });
    expect(r.hits.map((h: any) => h.t)).toEqual([0, 3.25, 5.75, 7.5].map((v) => expect.closeTo(v, 6)));
    expect(r.hits.map((h: any) => h.dealt)).toEqual([100, 110, 120, 130].map((v) => expect.closeTo(v, 6)));
  });

  it("a recover heals a share of the damage taken in the window before the cast", () => {
    // B starts 2 s early: its attacks land at 0 and 1.667 (76.9 each). A's W comes at 2 and heals half of what landed
    // after 0.5 (the 1.5 s window): the hit at 1.667 only, so 38.5.
    const A = side(champ("A", 60, [plainW]), { recovers: { W: { share: 50, window: 1.5 } } });
    const r = D.duel(A, side(champ("B", 100)), made, { head: -2 });
    const heals = r.log.filter((e: any) => e.who === 0 && e.kind === "heal" && e.key === "W");
    expect(heals).toHaveLength(1);
    expect(heals[0].t).toBeCloseTo(2, 6);
    expect(heals[0].amount).toBeCloseTo(HIT_B / 2, 6);
  });

  it("a recover with nothing taken in its window heals nothing", () => {
    // Even start: A's W at 0 comes before B's first attack (A first on ties), so there is nothing to heal back.
    const A = side(champ("A", 60, [plainW]), { recovers: { W: { share: 50, window: 1.5 } } });
    const r = D.duel(A, side(champ("B", 100)), made);
    expect(r.log.filter((e: any) => e.who === 0 && e.kind === "heal")).toEqual([]);
  });

  it("Rengar's W reads 50% of the last 1.5 s from the text", () => {
    const X = D.prepare({ champ: read("champions/Rengar"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 } }, data);
    expect(X.recovers.W).toEqual({ share: 0.5, window: 1.5 });
  });

  it("Bel'Veth's E reads 20% less damage and 20% life steal for 1.5 s at rank 1 (a percent share read as one)", () => {
    const X = D.prepare({ champ: read("champions/Belveth"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
    expect(X.guards.E).toEqual({ cut: expect.closeTo(0.2, 9), leech: expect.closeTo(0.2, 9), seconds: 1.5 });
  });

  it("Hecarim's W and Q read their numbers from the text", () => {
    // Rank 1, level 1, no items: W 5 armor and magic resist, 25% healed, 4 s; Q 0.75 s and 3% (+3% per 100 bonus AD: none) a stack, 3, 8 s.
    const X = D.prepare({ champ: read("champions/Hecarim"), level: 1, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
    expect(X.guards.W).toEqual({ armor: 5, mr: 5, leech: 0.25, seconds: 4 });
    expect(X.ramps.Q).toEqual({ less: 0.75, more: expect.closeTo(0.03, 9), max: 3, seconds: 8 });
  });
});

describe("resets and first-hit parts (Qiyana)", () => {
  const flat = (on: string, e: number, more: any = {}) => ({ type: "physical", terms: [{ e, scale: 1, of: null }], on, times: 1, dot: 0, ...more });
  const dummy = () => E.plainTarget({ hp: 100000, armor: 0, mr: 0, kind: "champion" });
  const run = (parts: any, more: any) => {
    const X = side(champ("A", 60));
    return E.simulate({ build: X.build, data: made, target: dummy(), ranks: { Q: 1, W: 1, P: 1 }, parts, onHit: {}, ...more });
  };

  it("casting W makes Q ready again", () => {
    // Q 100 damage, W none, both 20 s. On a clock for 8 s without attacks: Q at 0, W at 0.25, Q again at 0.5 with the
    // reset; without it, one Q.
    const parts = { Q: [flat("cast", 100)], W: [] };
    const fight = { seconds: 8, attack: false, casts: [{ key: "Q", cd: 20 }, { key: "W", cd: 20 }] };
    const qs = (r: any) => r.hits.filter((h: any) => h.slot === "Q").map((h: any) => h.t);
    expect(qs(run(parts, { fight, resets: { W: ["Q"] } }))).toEqual([0, 0.5].map((v) => expect.closeTo(v, 6)));
    expect(qs(run(parts, { fight }))).toEqual([0]);
    // In an opening "Q W Q" the second Q is a fresh cast, not a recast that does nothing.
    const opened = run(parts, { fight: { ...fight, seconds: 1 }, opening: ["Q", "W", "Q"], resets: { W: ["Q"] } });
    expect(qs(opened)).toEqual([0, 0.5].map((v) => expect.closeTo(v, 6)));
  });

  it("a first-hit part lands with the first damage, then only after its reset slot is cast", () => {
    // Passive 50 on the first hit; attacks at 0, 1.667, then W at 3.333 (no damage), attack at 3.583: passive at 0 and 3.583.
    const parts = { P: [flat("first", 50, { reset: "W" })], W: [] };
    const r = run(parts, { actions: ["A", "A", "W", "A"] });
    const p = r.hits.filter((h: any) => h.slot === "P");
    expect(p.map((h: any) => h.t)).toEqual([0, 2 / 0.6 + 0.25].map((v) => expect.closeTo(v, 6)));
    expect(p.map((h: any) => h.dealt)).toEqual([50, 50]);
    // An ability counts as the first hit too.
    const q = run({ ...parts, Q: [flat("cast", 100)] }, { actions: ["Q", "A"] });
    expect(q.hits.filter((h: any) => h.slot === "P").map((h: any) => h.t)).toEqual([0]);
  });

  it("Qiyana: enchanted attacks, passive on the first hit and after W, and W refreshes Q", () => {
    // Level 6, Q3 W1 E2 R1, no items, against no armor. Opening E R AA Q W Q: E at 0 (50+40 = 90) with the passive
    // (15 + 4 x 5 = 35), R at 0.25, the attack at 0.5 with W's 8 magic, Q at 0.77 (130), W at 1.02, Q again at 1.27 with
    // the passive again; her next Q waits 7 s.
    const X = D.prepare({ champ: read("champions/Qiyana"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 2, R: 1 } }, data);
    const r = E.simulate({
      build: X.build, data, target: dummy(), ranks: X.ranks, parts: X.parts, onHit: X.onHit, reduce: X.reduce, timed: X.timed,
      opening: X.opening, recasts: X.recasts, resets: X.resets, fight: { seconds: 6, attack: true, casts: X.casts }, endless: true,
    });
    const at = (slot: string, kind?: string) => r.hits.filter((h: any) => h.slot === slot && (!kind || h.kind === kind));
    expect(at("P").map((h: any) => [h.t, h.dealt])).toEqual([[0, 35], [expect.closeTo(at("Q")[1].t, 6), 35]]);
    expect(at("Q").map((h: any) => h.dealt)).toEqual([130, 130]);
    expect(at("Q")[1].t - at("Q")[0].t).toBeCloseTo(0.5, 6);
    const attacks = r.hits.filter((h: any) => h.kind === "attack").length;
    expect(at("W", "onhit").map((h: any) => h.dealt)).toEqual(Array(attacks).fill(8));
    // The calculator keeps reading the passive as an ability part and W's on-hit as off.
    // @ts-ignore plain JavaScript
    return import("../public/labels.js").then(({ LABELS }) => import("../public/abilities.js").then(({ keyed }) => {
      const ab = keyed(read("champions/Qiyana"));
      expect(E.partsOf(ab.find((a: any) => a.key === "P"), LABELS.Qiyana)[0].on).toBe("cast");
      expect(E.partsOf(ab.find((a: any) => a.key === "W"), LABELS.Qiyana)[0].times).toBe(0);
    }));
  });

  it("Qiyana fights with W's enchanted attack speed", () => {
    // Level 6, no items: 0.688 + 0.625 x (8.295% growth + 15% from W rank 1) = 0.8336 attacks a second (0.7398 without W).
    const X = D.prepare({ champ: read("champions/Qiyana"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 2, R: 1 } }, data);
    expect(X.me.as.total).toBeCloseTo(0.688 + 0.625 * (0.08295 + 0.15), 4);
    const noW = D.prepare({ champ: read("champions/Qiyana"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 0, E: 2, R: 1 } }, data);
    expect(noW.me.as.total).toBeCloseTo(0.688 + 0.625 * 0.08295, 4);
  });

  it("a low part counts only against a target below half health when the cast starts (Qiyana's Rock Q)", () => {
    // Q 100, plus 60 marked low, every second against 500 health: casts start at 500, 400, 300 and 200 left; only the
    // fourth starts below 250, so it adds the 60.
    const target = E.plainTarget({ hp: 500, armor: 0, mr: 0, kind: "champion" });
    const X = side(champ("A", 60));
    const r = E.simulate({ build: X.build, data: made, target, ranks: { Q: 1 }, onHit: {}, parts: { Q: [flat("cast", 100), flat("cast", 60, { low: 1 })] },
      fight: { seconds: 3.5, attack: false, casts: [{ key: "Q", cd: 1 }] } });
    expect(r.hits.filter((h: any) => h.slot === "Q").map((h: any) => h.dealt)).toEqual([100, 100, 100, 100, 60]);
    // Qiyana in a duel: the tremor (0.6 x the slash) is on and marked low; the calculator keeps it as an option.
    const Q = D.prepare({ champ: read("champions/Qiyana"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 2, R: 1 } }, data).parts.Q;
    expect(Q[1]).toMatchObject({ times: 1, low: 1 });
    expect(E.evaluate(Q[1].terms[0].e, { rank: 3, level: 6, me: {}, target: {} })).toBeCloseTo(78, 6); // 0.6 x 130
    // Ice's root holds nothing: both sides stay in range and keep attacking.
    const garen = D.prepare({ champ: read("champions/Garen"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 2, R: 1 } }, data);
    const q6 = D.prepare({ champ: read("champions/Qiyana"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 2, R: 1 } }, data);
    const log = D.duel(q6, garen, data).log;
    expect(log.some((e: any) => e.who === 0 && e.kind === "cc" && e.key === "Q")).toBe(false);
    // The tremor lands in the fight once Garen is low.
    const qs = log.filter((e: any) => e.who === 0 && e.kind === "hit" && e.key === "Q");
    expect(new Set(qs.map((e: any) => e.t)).size).toBeLessThan(qs.length);
  });
});

describe("attack speed on a timer (Lee Sin's Flurry)", () => {
  const dummy = () => E.plainTarget({ hp: 100000, armor: 0, mr: 0, kind: "champion" });
  const parts = { Q: [{ type: "physical", terms: [{ e: 100, scale: 1, of: null }], on: "cast", times: 1, dot: 0 }] };
  const attacksAt = (timed: any) => {
    const X = side(champ("A", 60));
    const r = E.simulate({ build: X.build, data: made, target: dummy(), ranks: { Q: 1, P: 1 }, parts, onHit: {}, timed, fight: { seconds: 6, attack: true, casts: [{ key: "Q", cd: 20 }] } });
    return r.hits.filter((h: any) => h.kind === "attack").map((h: any) => +h.t.toFixed(4));
  };

  it("a cast speeds up the next attacks, for so many attacks or seconds", () => {
    // 0.6 attacks a second (ratio 0.6): 1.6667 s apart, 1 / (0.6 + 0.6 x 0.4) = 1.1905 s with 40% more. Q at 0 takes 0.25 s.
    expect(attacksAt([])).toEqual([0.25, 1.9167, 3.5833, 5.25]);
    // Two attacks for 3 s, started by Q: the two after Q come 1.1905 s apart, then back to 1.6667 (a fifth attack fits before 6 s).
    const flurry = { slot: "P", by: ["Q"], give: { as: 0.4 }, seconds: 3, hits: 2 };
    expect(attacksAt([flurry])).toEqual([0.25, 1.4405, 2.631, 4.2976, 5.9643]);
    // Any number of attacks for 1 s from the cast at 0: only the attack at 0.25 is faster.
    expect(attacksAt([{ ...flurry, seconds: 1, hits: undefined }])).toEqual([0.25, 1.4405, 3.1071, 4.7738]);
    // Started only by the abilities in by.
    expect(attacksAt([{ ...flurry, by: ["W"] }])).toEqual([0.25, 1.9167, 3.5833, 5.25]);
  });

  it("Lee Sin's passive gives 40% for two attacks after any cast, not all the time", () => {
    const X = D.prepare({ champ: read("champions/LeeSin"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 } }, data);
    expect(X.timed[0]).toEqual({ slot: "P", by: ["Q", "W", "E", "R"], take: {}, give: { as: 0.4 }, seconds: 3, hits: 2 });
    expect(X.timed[1]).toEqual({ slot: "W", take: {}, give: { omnivamp: 0.1 }, seconds: 4, again: true }); // Iron Will, from W's recast
    expect(X.build.extra.as ?? 0).toBe(0);
  });

  it("Bel'Veth's passive gives 20% for 3 s after any cast (game files: lerp 0.2 to 0.2), not all the time", () => {
    const at = (level: number) => D.prepare({ champ: read("champions/Belveth"), level, counts: {}, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 } }, data);
    for (const level of [1, 6, 18]) {
      const X = at(level);
      expect(X.timed.find((t: any) => t.slot === "P"), `level ${level}`).toEqual({ slot: "P", by: ["Q", "W", "E", "R"], take: {}, give: { as: 0.2 }, seconds: 3 });
      expect(X.build.extra.as ?? 0, `level ${level}`).toBe(0); // no Lavender stacks set, so nothing always on
    }
  });
});

describe("other junglers' buffs on a timer from the cast", () => {
  const timedOf = (id: string) => D.prepare({ champ: read(`champions/${id}`), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 } }, data);

  it("seconds and sizes from the texts at Q3 W1 E1 R1: Kindred, Wukong, Rek'Sai, Viego, Rengar, Jarvan IV; none of them all the time", () => {
    expect(timedOf("Kindred").timed).toEqual([{ slot: "Q", take: {}, give: { as: 0.35 }, seconds: 4 }]);
    expect(timedOf("MonkeyKing").timed).toEqual([
      { slot: "Q", take: { armor: 0.2 }, give: {}, seconds: 3 },
      { slot: "E", take: {}, give: { as: 0.4 }, seconds: 5 },
    ]);
    expect(timedOf("RekSai").timed).toEqual([{ slot: "Q", take: {}, give: { as: 0.35 }, seconds: 3, hits: 3 }]);
    expect(timedOf("Viego").timed).toEqual([{ slot: "E", take: {}, give: { as: 0.3 }, seconds: 8 }]);
    for (const id of ["Kindred", "MonkeyKing", "RekSai", "Viego"]) expect(timedOf(id).build.extra.as ?? 0, id).toBe(0);
    // Rengar Q: next two attacks within 5 s; R: 15 flat armor for 4 s. Jarvan IV Q: 18% armor for 3 s, E's standard 20% for 8 s.
    // Empowered Q instead: 50% + 3% per level after 1 = 65% at level 6, for 5 s (strong); the plain one is weak.
    expect(timedOf("Rengar").timed).toEqual([
      { slot: "Q", take: {}, give: { as: 0.4 }, seconds: 5, hits: 2, weak: true },
      { slot: "Q", take: {}, give: { as: 0.65 }, seconds: 5, strong: true },
      { slot: "R", take: { armorFlat: 15 }, give: {}, seconds: 4 },
    ]);
    expect(timedOf("JarvanIV").timed).toEqual([
      { slot: "Q", take: { armor: 0.18 }, give: {}, seconds: 3 },
      { slot: "E", take: {}, give: { as: 0.2 }, seconds: 8 },
    ]);
  });

  it("Rek'Sai's Q speeds up three attacks, Wukong's Q shred lasts 3 s from the cast", () => {
    // The toy side: 0.6 attacks a second, ratio 0.6. Q at 0 takes 0.25 s; with 35% more an attack takes 1 / (0.6 + 0.21) = 1.2346 s.
    const dummy = () => E.plainTarget({ hp: 100000, armor: 100, mr: 0, kind: "champion" });
    const X = side(champ("A", 60));
    const run = (timed: any, seconds = 6) => E.simulate({ build: X.build, data: made, target: dummy(), ranks: { Q: 1 }, parts: { Q: [] }, onHit: {}, timed, fight: { seconds, attack: true, casts: [{ key: "Q", cd: 20 }] } });
    const at = (r: any) => r.hits.filter((h: any) => h.kind === "attack").map((h: any) => +h.t.toFixed(4));
    // Three faster swings (0.25, 1.4846, 2.7191), but only those within 3 s; then 1.6667 apart.
    expect(at(run([{ slot: "Q", take: {}, give: { as: 0.35 }, seconds: 3, hits: 3 }]))).toEqual([0.25, 1.4846, 2.7191, 3.9537, 5.6204]);
    // 20% armor shred until 3 s: 100 armor -> 80, so 60 x 100/180 = 33.33 per attack, then 60 x 100/200 = 30.
    const dealt = run([{ slot: "Q", take: { armor: 0.2 }, give: {}, seconds: 3 }]).hits.filter((h: any) => h.kind === "attack").map((h: any) => +h.dealt.toFixed(2));
    expect(dealt).toEqual([33.33, 33.33, 30, 30]);
  });
});

describe("marks and form swaps (Nidalee's Hunted)", () => {
  const flat = (e: number) => ({ type: "magic", terms: [{ e, scale: 1, of: null }], on: "cast", times: 1, dot: 0 });
  const dummy = () => E.plainTarget({ hp: 100000, armor: 0, mr: 0, kind: "champion" });
  const parts = { Q: [flat(100)], Q2: [flat(50)], W2: [flat(40)] };
  const casts = [{ key: "Q", cd: 1, combo: true }, { key: "Q2", cd: 20 }, { key: "W2", cd: 10 }];
  const run = (mark: any, seconds: number) => {
    const X = side(champ("A", 60));
    return E.simulate({ build: X.build, data: made, target: dummy(), ranks: { Q: 1, Q2: 1, W2: 1 }, parts, onHit: {}, opening: ["Q", "Q2"], mark, fight: { seconds, attack: false, casts } });
  };
  const mark = { by: ["Q"], seconds: 4, more: { Q2: 0.3 }, cd: { W2: 1 } };

  it("a marked target takes more from the listed ability, and the listed cooldown is fixed while marked", () => {
    // Q at 0 marks until 4; Q2 at 0.25 deals 50 x 1.3. W2 at 0.5, then every 1 s while marked: 1.5, 2.5, 3.5; the cast at
    // 4.5 is after the mark, so the next waits the full 10 s. Q (combo only) is never cast again though its 1 s is up.
    const r = run(mark, 6);
    const at = (slot: string) => r.hits.filter((h: any) => h.slot === slot);
    expect(at("Q2").map((h: any) => h.dealt)).toEqual([expect.closeTo(65, 6)]);
    expect(at("W2").map((h: any) => h.t)).toEqual([0.5, 1.5, 2.5, 3.5, 4.5].map((v) => expect.closeTo(v, 6)));
    expect(at("Q").length).toBe(1);
    // Without the mark: Q2 deals 50 and W2 lands once.
    const plain = run(null, 6);
    expect(plain.hits.filter((h: any) => h.slot === "Q2")[0].dealt).toBe(50);
    expect(plain.hits.filter((h: any) => h.slot === "W2").length).toBe(1);
  });

  it("Nidalee: javelin, then cougar form with ranks from R, Hunted Takedown and quick Pounces", () => {
    // Level 6: R has its free rank plus one point = 2, and so do Takedown, Pounce and Swipe. Pounce at a Hunted target is
    // back in 2.5 s (rank 2), Takedown deals 30% more. After the combo she stays a cougar.
    const N = D.prepare({ champ: read("champions/Nidalee"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 2, R: 1 } }, data);
    expect(N.opening).toEqual(["Q", "R", "W2", "E2", "Q2"]);
    expect([N.ranks.R, N.ranks.Q2, N.ranks.W2, N.ranks.E2]).toEqual([2, 2, 2, 2]);
    expect(N.mark).toEqual({ by: ["Q", "W"], seconds: 4, more: { Q2: 0.3 }, cd: { W2: 2.5 } });
    expect(N.casts.map((c: any) => `${c.key}${c.swap ? "!" : c.form}`)).toEqual(["Q0", "Q21", "W0", "W21", "E0", "E21", "R!"]);
    const fight = (mark: any) => E.simulate({
      build: N.build, data, target: dummy(), ranks: N.ranks, parts: N.parts, onHit: N.onHit, opening: N.opening, mark,
      fight: { seconds: 5, attack: true, casts: N.casts }, endless: true,
    });
    const hunted = fight(N.mark), plain = fight(null);
    const q2 = (r: any) => r.hits.find((h: any) => h.slot === "Q2").dealt;
    expect(q2(hunted) / q2(plain)).toBeCloseTo(1.3, 6);
    const pounces = (r: any) => r.hits.filter((h: any) => h.slot === "W2").map((h: any) => h.t);
    expect(pounces(hunted).length).toBe(2);
    expect(pounces(hunted)[1] - pounces(hunted)[0]).toBeGreaterThanOrEqual(2.5 - 1e-9);
    expect(pounces(hunted)[1] - pounces(hunted)[0]).toBeLessThan(3);
    expect(pounces(plain).length).toBe(1);
  });
});

describe("form swaps mid-fight", () => {
  const flat = (e: number) => ({ type: "magic", terms: [{ e, scale: 1, of: null }], on: "cast", times: 1, dot: 0 });
  const dummy = () => E.plainTarget({ hp: 100000, armor: 0, mr: 0, kind: "champion" });
  const casts = [{ key: "Q", cd: 10, form: 0 }, { key: "Q2", cd: 2, form: 1 }, { key: "R", cd: 3, swap: true }];
  const run = (opening: string[], seconds: number) => {
    const X = side(champ("A", 60));
    return E.simulate({ build: X.build, data: made, target: dummy(), ranks: { Q: 1, Q2: 1, R: 1 }, parts: { Q: [flat(100)], Q2: [flat(10)] }, onHit: {}, opening, fight: { seconds, attack: false, casts } });
  };

  it("swaps back when the other form has something ready and the current one has nothing", () => {
    // Opening: Q at 0, R at 0.25 (now form 1), Q2 at 0.5. Q2 every 2 s: 2.5, 4.5, 6.5, 8.5. At 10 Q2 waits until 10.5
    // and Q is back: swap at 10, Q at 10.25. Then Q2 is ready at 10.5 but R (cast at 10) only at 13: swap at 13, Q2 at 13.25.
    const r = run(["Q", "R", "Q2"], 14);
    const at = (slot: string) => r.hits.filter((h: any) => h.slot === slot).map((h: any) => h.t);
    expect(at("Q")).toEqual([0, 10.25].map((v) => expect.closeTo(v, 6)));
    expect(at("Q2")).toEqual([0.5, 2.5, 4.5, 6.5, 8.5, 13.25].map((v) => expect.closeTo(v, 6)));
    expect(r.casts.filter((c: any) => c.key === "R").map((c: any) => c.t)).toEqual([0.25, 10, 13].map((v) => expect.closeTo(v, 6)));
  });

  it("starts in the first form and never casts the other form's abilities without swapping", () => {
    // No opening: Q at 0; Q2 belongs to the other form, so R swaps at 0.25 and Q2 follows at 0.5.
    const r = run([], 1);
    expect(r.casts.map((c: any) => `${c.key}@${c.t}`)).toEqual(["Q@0", "R@0.25", "Q2@0.5"]);
  });

  it("Nidalee swaps back to human form after her cougar combo", () => {
    const N = D.prepare({ champ: read("champions/Nidalee"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 2, R: 1 } }, data);
    const r = E.simulate({
      build: N.build, data, target: dummy(), ranks: N.ranks, parts: N.parts, onHit: N.onHit, opening: N.opening, mark: N.mark,
      fight: { seconds: 15, attack: true, casts: N.casts }, endless: true,
    });
    const keys = r.casts.map((c: any) => c.key);
    // The combo ends as a cougar (its R); a later R takes her back to human form, and a human ability follows it.
    const swaps = keys.flatMap((k: string, i: number) => (k === "R" ? [i] : []));
    expect(swaps.length).toBeGreaterThanOrEqual(2);
    expect(["Q", "W", "E"]).toContain(keys[swaps[1] + 1]);
  });
});

describe("Jayce's swaps and Hyper Charge", () => {
  // Level 6, ranks Q3 W1 E1 R1, no items: 75.7875 AD, no bonus AD. Target: 100 armor and magic resist.
  const J = () => D.prepare({ champ: read("champions/Jayce"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 } }, data);
  const hits = (opening: string[], seconds = 2) => {
    const X = J();
    return E.simulate({
      build: X.build, data, target: E.plainTarget({ hp: 100000, armor: 100, mr: 100, kind: "champion" }), ranks: X.ranks, parts: X.parts,
      onHit: X.onHit, opening, timed: X.timed, fight: { seconds, attack: false, casts: X.casts }, endless: true,
    }).hits.map((h: any) => [h.t, h.slot ?? h.kind, h.dealt]);
  };

  it("drops the combo's E after the swap to the cannon: Acceleration Gate deals nothing", () => {
    expect(J().opening).toEqual(["A", "Q", "R", "Q2", "A"]);
  });

  it("the cannon swap shreds 25% armor at level 6: Shock Blast 162 x 100/175 instead of 162 x 100/200", () => {
    expect(hits(["Q2"])[0][2]).toBeCloseTo(81, 6);
    expect(hits(["R", "Q2"])[0][2]).toBeCloseTo(16200 / 175, 6);
  });

  it("Hyper Charge: three attacks of 70% AD at the 3 a second cap, the next one after them as fast", () => {
    const h = hits(["R", "W2", "A", "A", "A", "A", "A"]);
    const charged = (0.7 * 75.7875 * 100) / 175, plain = (75.7875 * 100) / 175;
    expect(h.slice(0, 5).map((x: any) => x[2])).toEqual([charged, charged, charged, plain, plain].map((v) => expect.closeTo(v, 6)));
    expect(h.slice(0, 5).map((x: any) => x[0])).toEqual([0.5, 0.5 + 1 / 3, 0.5 + 2 / 3, 1.5, 1.5 + 1 / 0.735973].map((v) => expect.closeTo(v, 3)));
  });

  it("the hammer stance's 12 armor and magic resist at level 6: on from the start, off at the cannon swap, on at the swap back", () => {
    // 5 + 7 at level 6, no bonus AD. A plain attacker (level 18: 2,300 health, an attack at 0, then every 1.24 s) hits Jayce
    // at 0 in the hammer, through 12 more armor, and at 1.24 s in the cannon, after his swap at 0.52 s; he swaps back later.
    const X = J(), armor = X.me.armor.total;
    expect(X.guards.R2).toMatchObject({ armor: 12, mr: 12, stance: 1 });
    const A = D.prepare({ champ: champ("A", 100), level: 18, items: [], runes: [], shards: [], ranks: {} }, data), ad = A.me.ad.total;
    const r = D.duel(A, X, data);
    const guards = r.log.filter((e: any) => e.who === 1 && e.kind === "guard");
    const off = r.log.find((e: any) => e.who === 1 && e.kind === "unguard");
    const swap = r.log.find((e: any) => e.who === 1 && e.kind === "hit" && e.key === "R2");
    expect(guards[0]).toMatchObject({ t: 0, amount: 12 });
    expect(off.t).toBeGreaterThan(0.4);
    expect(off.t).toBeLessThan(1);
    expect(guards[1]).toMatchObject({ t: swap.t, amount: 12 });
    const hits = r.log.filter((e: any) => e.who === 0 && e.kind === "hit" && e.key === "A").map((e: any) => e.amount);
    expect(hits[0]).toBeCloseTo((ad * 100) / (100 + armor + 12), 6);
    expect(hits[1]).toBeCloseTo((ad * 100) / (100 + armor), 6);
  });

  it("swapping back to the hammer casts Mercury Hammer: 60 magic damage at level 6 (shred over by then)", () => {
    expect(hits(["R", "wait6", "R"], 6.3)[0]).toEqual([6.25, "R2", expect.closeTo(30, 6)]);
  });
});

describe("damage that grows with distance", () => {
  const dummy = () => E.plainTarget({ hp: 100000, armor: 0, mr: 0, kind: "champion" });
  const fight = (X: any, seconds: number) => E.simulate({
    build: X.build, data, target: dummy(), ranks: X.ranks, parts: X.parts, onHit: X.onHit, opening: X.opening, mark: X.mark,
    fight: { seconds, attack: false, casts: X.casts }, endless: true,
  });
  const q = (r: any) => r.hits.filter((h: any) => h.slot === "Q").reduce((n: number, h: any) => n + h.dealt, 0);

  it("Nidalee's opening javelin flies halfway: 70 + (227.5 - 70) / 2 at rank 1, no AP, then the minimum", () => {
    // Rank 1: minimum 70, maximum 3.25 x 70 = 227.5. Opening throw: 70 + 0.5 x 157.5 = 148.75 against 0 magic resist.
    const N = D.prepare({ champ: read("champions/Nidalee"), level: 1, items: [], runes: [], shards: [], ranks: { Q: 1 } }, data);
    expect(N.parts.Q.at(-1)).toMatchObject({ on: "first", times: 0.5 });
    expect(q(fight(N, 1))).toBeCloseTo(148.75, 6);
    // Without the distance: 70. A second javelin 6 s later deals the minimum again: 148.75 + 70.
    const near = D.prepare({ champ: read("champions/Nidalee"), level: 1, items: [], runes: [], shards: [], ranks: { Q: 1 }, distance: {} }, data);
    expect(q(fight(near, 1))).toBeCloseTo(70, 6);
    expect(q(fight(N, 6.5))).toBeCloseTo(148.75 + 70, 6);
  });

  it("Hecarim's opening charge: 30 + (60 - 30) / 2 at rank 1 with no bonus AD", () => {
    // Rank 1, no bonus AD: minimum 30, maximum 60. Halfway: 45 more than the minimum's 30 alone, before armor (0 here).
    const H = D.prepare({ champ: read("champions/Hecarim"), level: 1, items: [], runes: [], shards: [], ranks: { E: 1 }, guards: {}, ramps: {} }, data);
    const e = (r: any) => r.hits.filter((h: any) => h.slot === "E").reduce((n: number, h: any) => n + h.dealt, 0);
    expect(e(fight(H, 1))).toBeCloseTo(45, 6);
    expect(D.withDistance(H.parts.E.slice(0, -1), 0)).toEqual(H.parts.E.slice(0, -1));
  });

  it("the charge's distance lands only with E: a plain Q with E learned deals no E damage", () => {
    const H = D.prepare({ champ: read("champions/Hecarim"), level: 1, items: [], runes: [], shards: [], ranks: { Q: 1, E: 1 }, guards: {}, ramps: {} }, data);
    const r = E.simulate({ build: H.build, data, target: dummy(), ranks: H.ranks, parts: H.parts, onHit: H.onHit, actions: ["Q"] } as any);
    expect(r.hits.filter((h: any) => h.slot === "E")).toEqual([]);
  });

  it("Full charge (CONDITIONS): Hecarim's opening E deals its maximum, 60 at rank 1; unlearned E, no toggle", () => {
    const at = (conditions: string[], ranks: any = { E: 1 }) => D.prepare({ champ: read("champions/Hecarim"), level: 1, items: [], runes: [], shards: [], ranks, guards: {}, ramps: {}, conditions }, data);
    const e = (r: any) => r.hits.filter((h: any) => h.slot === "E").reduce((n: number, h: any) => n + h.dealt, 0);
    expect(at(["charge"]).parts.E.at(-1)).toMatchObject({ on: "first", times: 1 });
    expect(e(fight(at(["charge"]), 1))).toBeCloseTo(60, 6);
    expect(e(fight(at([]), 1))).toBeCloseTo(45, 6);
    expect(at(["charge"], { Q: 1 }).parts.E.at(-1)?.text).toBe("distance"); // the default halfway stays when E isn't learned
    expect(at(["charge"], { Q: 1 }).parts.E.at(-1)?.times).toBe(0.5);
  });

  it("Long javelin (CONDITIONS): Nidalee's opening Q from full range deals 227.5 at rank 1, then the minimum 70", () => {
    const at = (conditions: string[]) => D.prepare({ champ: read("champions/Nidalee"), level: 1, items: [], runes: [], shards: [], ranks: { Q: 1 }, conditions }, data);
    expect(q(fight(at(["longthrow"]), 1))).toBeCloseTo(227.5, 6);
    expect(q(fight(at(["longthrow"]), 6.5))).toBeCloseTo(227.5 + 70, 6);
    expect(q(fight(at([]), 1))).toBeCloseTo(148.75, 6);
  });

  it("Javelin landed (CONDITIONS): Q at 0 (thrown 1 s before), the combo goes on as \"R W E Q\" and the target is Hunted from 0", () => {
    const at = (conditions: string[], ranks: any = { Q: 3, W: 1, E: 2, R: 1 }) => D.prepare({ champ: read("champions/Nidalee"), level: 6, items: [], runes: [], shards: [], ranks, conditions }, data);
    const N = at(["hunted"]);
    expect(N).toMatchObject({ set: ["Q"], before: { Q: 1 }, opening: ["R", "W2", "E2", "Q2"] });
    expect(at(["hunted"], { Q: 0, W: 1, E: 1, R: 0 })).toMatchObject({ set: [], before: {} });
    // Level 6 vs a 0 MR dummy, no AP: the set javelin lands at 0 for the halfway 110 + (357.5 - 110) / 2 = 233.75 at rank 3 (70/90/110), and
    // no human Q follows in the opening. R at 0, Pounce at 0.25 (2.5 s while Hunted until 4), Takedown 30% stronger.
    const run = (X: any) => E.simulate({
      build: X.build, data, target: dummy(), ranks: X.ranks, parts: X.parts, onHit: X.onHit, opening: X.opening, mark: X.mark,
      set: X.set, before: X.before, fight: { seconds: 5, attack: false, casts: X.casts }, endless: true,
    });
    const r = run(N), plain = run(at([]));
    const qs = r.hits.filter((h: any) => h.slot === "Q");
    expect(new Set(qs.map((h: any) => h.t))).toEqual(new Set([0])); // minimum and distance share, both at 0
    expect(q(r)).toBeCloseTo(q(plain), 6);
    expect(q(r)).toBeCloseTo(233.75, 6);
    const takedown = (x: any) => x.hits.find((h: any) => h.slot === "Q2");
    expect(takedown(r).t).toBeLessThan(takedown(plain).t); // no javelin cast in the opening: the cougar combo starts at once
    const pounces = r.hits.filter((h: any) => h.slot === "W2").map((h: any) => h.t);
    expect(pounces.length).toBe(2);
    expect(pounces[1] - pounces[0]).toBeCloseTo(2.5, 6);
  });
});

describe("toggled auras", () => {
  // A toggle like Karthus E: 50 magic damage a second, against 30 magic resist 50/1.3 a tick.
  const aura = ability("E", "<toggle>Toggle: </toggle>Creates an aura, dealing <magicDamage>@Dps@ magic damage</magicDamage> per second to nearby enemies.", { dps: { e: 50 } }, 0.5);
  const A = () => side(champ("A", 0, [aura]), { toggles: ["E"] });
  const TICK = 50 / 1.3;
  const ticks = (r: any) => r.log.filter((e: any) => e.who === 0 && e.key === "E").map((e: any) => +e.t.toFixed(3));

  it("ticks every second from the start, never cast", () => {
    // B's 8th attack kills A at 7 / 0.6 = 11.667 s; the aura has ticked at 0, 1, ... 11: 12 ticks.
    const X = A();
    expect(X.casts.map((c: any) => c.key)).toEqual([]);
    expect(X.opening).not.toContain("E");
    const r = D.duel(X, side(champ("B", 100)), made);
    expect(r.winner).toBe(1);
    expect(ticks(r)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(r.left[1]).toBeCloseTo(600 - 12 * TICK, 6);
  });

  it("starts when the side can act, then keeps ticking through a stun", () => {
    const stun = ability("Q", "Hits the target, <status>Stunning</status> it for 1.5 seconds.", {}, 20);
    // B two seconds ahead: on at 2.
    expect(ticks(D.duel(A(), side(champ("B", 100)), made, { head: -2 })).slice(0, 3)).toEqual([2, 3, 4]);
    // Even start: on at 0 (A first on ties); B's stun at 0 holds A until 1.5, but the tick at 1 still lands.
    const r = D.duel(A(), side(champ("B", 100, [stun])), made);
    expect(r.log.find((e: any) => e.kind === "cc")).toMatchObject({ who: 1, t: 0, amount: 1.5 });
    expect(ticks(r).slice(0, 3)).toEqual([0, 1, 2]);
  });

  it("Karthus's E is an aura in duels: 30 + 20% AP a second at rank 1", () => {
    const K = D.prepare({ champ: read("champions/Karthus"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 } }, data);
    expect(K.auras.map((a: any) => a.key)).toEqual(["E"]);
    expect(K.casts.map((c: any) => c.key)).not.toContain("E");
    expect(K.opening).not.toContain("E");
  });

  it("Shyvana's R: once, in the opening (it turns on dragon form, below)", () => {
    const S = D.prepare({ champ: read("champions/Shyvana"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 1, W: 3, E: 1, R: 1 } }, data);
    expect(S.opening.filter((k: string) => k === "R")).toHaveLength(1);
    expect(S.casts.map((c: any) => c.key)).not.toContain("R");
  });
});

describe("a form that lasts while its bar holds (Shyvana's Dragon Form)", () => {
  const R = ability("R", "Transforms.", {}, 0);
  const bite = ability("Q", "Deals <physicalDamage>@D@ physical damage</physicalDamage>. Bites for <trueDamage>@B@ true damage</trueDamage>.", { d: { e: 10 }, b: { e: 5 } }, 20);
  const form = (abilities: any[], dragon: any) => side(champ("A", 60, [R, ...abilities]), { ranks: { Q: 1, W: 0, E: 0, R: 1 }, combos: ["", "R"], dragon: { by: "R", bar: 100, mult: 3, health: 0, parts: [], ...dragon } });
  const run = (X: any, seconds = 30) => E.simulate({
    build: X.build, data: made, target: E.plainTarget({ hp: 100000, armor: 0, mr: 0, kind: "champion" }), ranks: X.ranks, parts: X.parts, onHit: X.onHit,
    opening: X.opening, fight: { seconds, attack: true, casts: X.casts }, endless: true, dragon: X.dragon,
  });

  it("drains 10 a second and fills 1 x 3 per attack: attacks at 0.25 + 5/3 k leave 100 - 41/3 k, dry at 11.917 + 4.333/10 = 12.35", () => {
    // R at 0 (a quarter second), the first attack at 0.25 tops the bar at 100; after the 7th more it holds 13/3.
    const r = run(form([], { drain: 10, gain: 1 }));
    expect(r.forms).toEqual([{ t: 0, until: expect.closeTo(0.25 + 35 / 3 + 13 / 30, 6) }]);
  });

  it("keeps going past the fight when strikes fill faster than it drains", () => {
    expect(run(form([], { drain: 1, gain: 1 })).forms).toEqual([{ t: 0, until: Infinity }]);
  });

  it("the form's own parts count only in it: the bite at 0.25 (in form), not at 20.25 (the bar ran dry at 10)", () => {
    const r = run(form([bite], { drain: 10, gain: 0, parts: [["Q", 1]] }));
    expect(r.forms[0].until).toBeCloseTo(10, 6);
    const q = r.hits.filter((h: any) => h.slot === "Q");
    expect(q.filter((h: any) => h.type === "physical").map((h: any) => h.t)).toEqual([0.25, 20.25].map((v) => expect.closeTo(v, 6)));
    expect(q.filter((h: any) => h.type === "true").map((h: any) => h.t)).toEqual([expect.closeTo(0.25, 6)]);
  });

  it("200 bonus health from 0 to 10 s: A lasts 800 / 76.9 = 11 of B's hits instead of 8, the cap back to 600 at 10", () => {
    // B hits 76.9 every 5/3 s from 0; at 10 A has 800 - 7 x 76.9 = 261.5 (under 600, kept). The 11th hit (16.667 s)
    // kills; A's attacks at 0.25 + 5/3 k land 10 times by then.
    const A = form([], { drain: 10, gain: 0, health: 200 });
    const r = D.duel(A, side(champ("B", 100)), made);
    expect(r.log.filter((e: any) => e.who === 0 && ["grow", "shrink"].includes(e.kind)).map((e: any) => [e.kind, +e.t.toFixed(3), e.amount])).toEqual([["grow", 0, 200], ["shrink", 10, 200]]);
    expect(r.winner).toBe(1);
    expect(r.time).toBeCloseTo(50 / 3, 6);
    expect(r.max[0]).toBe(600);
    expect(r.left[1]).toBeCloseTo(600 - 10 * HIT_A, 6);
  });

  it("Shyvana reads the bar from the game files and her bonus health from R: 150 at rank 1", () => {
    const S = D.prepare({ champ: read("champions/Shyvana"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 } }, data);
    expect(S.dragon).toMatchObject({ by: "R", bar: 100, drain: expect.closeTo(6.667, 3), gain: 1.25, mult: 3, health: 150 });
    const down = D.prepare({ champ: read("champions/Shyvana"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 }, ult: false }, data);
    expect(down.dragon).toBeNull();
  });

  it("Shyvana's swap at level 6: R grows her 150, then the bite (true), the pulse and the W heal of her own missing health", () => {
    const S = D.prepare({ champ: read("champions/Shyvana"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 } }, data);
    const B = side(champ("B", 100));
    const r = D.duel(S, B, data, { head: -2 }); // B hits first, so the W heal has missing health to work on
    const grow = r.log.find((e: any) => e.who === 0 && e.kind === "grow");
    expect(grow).toMatchObject({ key: "R", amount: 150, t: expect.closeTo(2, 6) });
    expect(r.log.some((e: any) => e.who === 0 && e.kind === "hit" && e.key === "Q")).toBe(true);
    // W heals 60-100 by level (71.8 at 6) + 4-8% (5.2%) of the missing health: here what B landed before the W.
    const w = r.log.find((e: any) => e.who === 0 && e.kind === "heal" && e.key === "W");
    const taken = r.log.filter((e: any) => e.who === 1 && e.kind === "hit" && e.t < w.t - 1e-9).reduce((v: number, e: any) => v + e.amount, 0);
    expect(taken).toBeGreaterThan(0);
    expect(w.amount).toBeCloseTo(60 + (40 * 5) / 17 + (0.04 + (0.04 * 5) / 17) * taken, 3);
    // Without R: no growth and no heal (the heal is dragon-only).
    const human = D.duel(D.prepare({ champ: read("champions/Shyvana"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 }, ult: false }, data), B, data, { head: -2 });
    expect(human.log.filter((e: any) => e.who === 0 && ["grow", "heal"].includes(e.kind) && e.key !== "vamp")).toEqual([]);
  });
});

describe("the best order of the opening combo", () => {
  // A (100 AD, hits of 76.9) opens "W Q": W deals 10 true damage, Q stuns 1.5 s. B (100 AD) only attacks, every 1.667 s.
  // Written: W at 0, Q at 0.25. B's first hit lands at 0; the stun frees it at 1.75, so its next hit (planned 1.667)
  // moves to 1.75 and the 8th, which kills, to 11.75. A attacks from 0.5: 7 hits by then, 7 x 76.9 + 10 = 548. B wins.
  // Q first: the stun at 0 comes before B's hit (A first on ties), so all of B moves by 1.5: 8th hit at 13.17. A's 8th
  // at 12.17: 8 x 76.9 + 10 = 625 kills B first.
  const stun = ability("Q", "<status>Stuns</status> the target for 1.5 seconds.");
  const bolt = ability("W", "Deals <trueDamage>@D@ true damage</trueDamage>.", { d: { e: 10 } });
  const A = () => side(champ("A", 100, [stun, bolt]), { combos: ["W Q", "W Q"] });
  const HIT = 100 / 1.3;

  it("lists each trade of abilities, the written order first", () => {
    const o = D.orders(A());
    expect(o.map((x: any) => x.opening.join(" "))).toEqual(["W Q", "Q W"]);
    expect(o[0].swap).toBeNull();
  });

  it("a reordered combo wins the fight the written order loses", () => {
    const B = side(champ("B", 100));
    const written = D.duel(A(), B, made);
    expect(written.winner).toBe(1);
    expect(written.time).toBeCloseTo(1.75 + 6 / 0.6, 6);
    expect(written.left[1]).toBeCloseTo(600 - 7 * HIT - 10, 6);
    const [best, same] = D.bestOrders(A(), B, made);
    expect(same).toBe(B); // nothing to reorder
    expect(best.combo).toBe("Q W");
    expect(best.written).toBe("W Q");
    const r = D.duel(best, B, made);
    expect(r.winner).toBe(0);
    expect(r.time).toBeCloseTo(0.5 + 7 / 0.6, 6);
    expect(r.left[0]).toBeCloseTo(600 - 7 * HIT, 6);
  });

  it("keeps the written order when no other does better", () => {
    const X = side(champ("A", 100, [stun, bolt]), { combos: ["Q W", "Q W"] });
    expect(D.bestOrders(X, side(champ("B", 100)), made)[0]).toBe(X);
  });

  it("form swappers keep theirs", () => {
    const J = D.prepare({ champ: read("champions/Jayce"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 } }, data);
    expect(D.orders(J)).toHaveLength(1);
  });

  it("Rengar's R leap stays first: only Q, E and W trade places (3! = 6 orders)", () => {
    // Was 4! = 24 with R among them: "Q R A E W R ..." cast Q before the leap and lost the empowered second Q to R's cooldown.
    const R = D.prepare({ champ: read("champions/Rengar"), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 1, E: 2, R: 1 } }, data);
    expect(R.opening.join(" ")).toBe("R Q A E W Q A A A");
    const o = D.orders(R);
    expect(o).toHaveLength(6);
    expect(o.every((x: any) => x.opening[0] === "R" && x.opening.filter((k: string) => k === "R").length === 1)).toBe(true);
    expect(o.map((x: any) => x.opening.join(" "))).toContain("R E A W Q E A A A");
  });
});

describe("Naafiri's W and Prey Drive: stats, part boosts and untargetable on a timer", () => {
  const dummy = () => E.plainTarget({ hp: 100000, armor: 0, mr: 0, kind: "champion" });
  const parts = {
    Q: [{ type: "physical", terms: [{ e: 100, scale: 1, of: null }], on: "cast", times: 1, dot: 0 }],
    P: [{ type: "physical", terms: [{ e: 10, scale: 1, of: null }], on: "attack", times: 1, dot: 0, many: 2 }],
  };
  const fight = (timed: any) => {
    const X = side(champ("A", 60));
    const r = E.simulate({ build: X.build, data: made, target: dummy(), ranks: { Q: 1, P: 1 }, parts, onHit: {}, timed, fight: { seconds: 6, attack: true, casts: [{ key: "Q", cd: 20 }] } });
    const at = (kind: string) => r.hits.filter((h: any) => h.kind === kind).map((h: any) => [+h.t.toFixed(4), +h.dealt.toFixed(4)]);
    return { attacks: at("attack"), packs: at("onhit"), q: at("ability") };
  };

  it("AD given for 3 s from the cast counts on the attacks in that window only, not on the cast's own hit", () => {
    // Attacks at 0.25, 1.9167, 3.5833, 5.25 (Q at 0 takes 0.25 s); armor 0, so damage is AD.
    expect(fight([]).attacks).toEqual([[0.25, 60], [1.9167, 60], [3.5833, 60], [5.25, 60]]);
    const r = fight([{ slot: "Q", take: {}, give: { ad: 30 }, seconds: 3 }]);
    expect(r.q).toEqual([[0, 100]]);
    expect(r.attacks).toEqual([[0.25, 90], [1.9167, 90], [3.5833, 60], [5.25, 60]]);
  });

  it("more and pack: 30% more and 2 more of a part counted 2 times make 10 into 10 x (1 + 0.3 + 2/2) = 23", () => {
    expect(fight([]).packs.map(([, d]: any) => d)).toEqual([10, 10, 10, 10]);
    const r = fight([{ slot: "Q", take: {}, give: {}, seconds: 3, more: { P0: 0.3 }, pack: { P0: 2 } }]);
    expect(r.packs.map(([, d]: any) => d)).toEqual([23, 23, 10, 10]);
  });

  it("untargetable for 1 s at the start: the other side's first attack waits until 1 s, and the rest move with it", () => {
    const hider = champ("A", 60, [ability("W", "")]);
    const A = side(hider, { combos: ["W AA", "W AA"], hides: { W: { seconds: 1 } } });
    const r = D.duel(A, side(champ("B", 100)), made);
    expect(r.log.find((e: any) => e.kind === "hide")).toMatchObject({ t: 0, who: 0, key: "W", amount: 1 });
    const b = r.log.filter((e: any) => e.who === 1 && e.kind === "hit").map((e: any) => +e.t.toFixed(4));
    expect(b.slice(0, 2)).toEqual([1, 2.6667]);
    // Without it B hits at 0 and 1.6667.
    const plain = D.duel(side(hider, { combos: ["W AA", "W AA"] }), side(champ("B", 100)), made);
    expect(plain.log.filter((e: any) => e.who === 1 && e.kind === "hit").slice(0, 2).map((e: any) => +e.t.toFixed(4))).toEqual([0, 1.6667]);
  });

  it("real Naafiri at level 6: Prey Drive 30% for 3 s after any cast; W 22% AD and 2 Packmates for 5 s, 1 s untargetable", () => {
    const N = D.prepare({ champ: read("champions/Naafiri"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 } }, data);
    expect(N.timed).toHaveLength(2);
    expect(N.timed[0]).toEqual({ slot: "P", by: ["Q", "W", "E", "R"], take: {}, give: {}, seconds: 3, more: { P0: 0.3 } });
    expect(N.timed[1]).toMatchObject({ slot: "W", take: {}, seconds: 5, pack: { P0: 2 } });
    expect(N.timed[1].give.ad).toBeCloseTo(0.22 * N.me.ad.total, 6);
    expect(N.build.extra.ad ?? 0).toBe(0);
    expect(N.hides).toEqual({ W: { seconds: 1 } });
    expect(N.gaps.map(([k]: any) => k)).toEqual(["P"]);
    // In a duel against Lee Sin, W makes her untargetable.
    const L = D.prepare({ champ: read("champions/LeeSin"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 } }, data);
    const r = D.duel(N, L, data);
    expect(r.log.some((e: any) => e.who === 0 && e.kind === "hide" && e.key === "W")).toBe(true);
  });
});

describe("Bel'Veth's E strikes", () => {
  // E: 6 strikes of 10 (a stand-in), one more per 40% bonus attack speed (rounded down), up to double at no health left.
  const strike = { type: "physical", terms: [{ e: 10, scale: 1, of: null }, { e: 0.01, scale: 1, of: "perMissing" }], on: "cast", times: 6, perAs: 40, dot: 0 };
  const eDamage = (as: number, hpPct = 100, held = false) => {
    const data = { ...made, items: { ...made.items, 99: { name: "Speed", gold: 1, stats: { as }, text: "", vals: {} } } };
    const Y = D.prepare({ champ: champ("A", 60), level: 1, items: as ? [99] : [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
    const r = E.simulate({ build: Y.build, data, target: E.plainTarget({ hp: 100000, armor: 0, mr: 0, kind: "champion" }, hpPct), ranks: { E: 1 }, parts: { E: [strike] }, onHit: {}, ...(held ? { fight: { seconds: 3, attack: false, casts: [{ key: "E", cd: 100, held: { over: 1.5 } }] } } : { actions: ["E"] }) });
    return r.hits.filter((h: any) => h.slot === "E").reduce((s: number, h: any) => s + h.raw, 0);
  };

  it("strikes 6 times, plus one per full 40% bonus attack speed", () => {
    expect(eDamage(0)).toBeCloseTo(60, 6);
    expect(eDamage(0.39)).toBeCloseTo(60, 6);
    expect(eDamage(0.4)).toBeCloseTo(70, 6);
    expect(eDamage(0.85)).toBeCloseTo(80, 6);
    // Held over its 1.5 s in a fight (as duels cast it): the same count, spread out.
    expect(eDamage(0, 100, true)).toBeCloseTo(60, 1);
    expect(eDamage(0.4, 100, true)).toBeCloseTo(70, 1);
  });

  it("each strike grows with the target's missing health: half health 1.5x, 10% health 1.9x", () => {
    expect(eDamage(0, 50)).toBeCloseTo(90, 6);
    expect(eDamage(0, 10)).toBeCloseTo(114, 6);
  });

  it("Lee Sin's Q2 grows with missing health, to double at none left (text: RecastDamage to EmpoweredDamage = 2x)", () => {
    const X = D.prepare({ champ: read("champions/LeeSin"), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 1, E: 1, R: 1 } }, data);
    const q2 = (hpPct: number) => {
      const r = E.simulate({ build: X.build, data, target: E.plainTarget({ hp: 1e7, armor: 0, mr: 0, kind: "champion" }, hpPct), ranks: X.ranks, parts: X.parts, onHit: X.onHit, recasts: X.recasts, opening: ["Q", "Q"], fight: { seconds: 2, attack: false, casts: X.casts }, endless: true });
      const qs = r.hits.filter((h: any) => h.action === "Q");
      expect(qs).toHaveLength(2);
      return qs[1].raw;
    };
    // Q5 with no bonus AD: 180 at full health, 1.5x at half, 1.9x at 10%.
    expect(q2(100)).toBeCloseTo(180, 0);
    expect(q2(50) / q2(100)).toBeCloseTo(1.5, 3);
    expect(q2(10) / q2(100)).toBeCloseTo(1.9, 3);
    expect(X.gaps.map(([k]: any) => k)).not.toContain("Q");
  });

  it("Lee Sin's Q cooldown runs from Q1, not from Q2 (patch 8.11: the recast window counts toward the cooldown)", () => {
    const X = D.prepare({ champ: read("champions/LeeSin"), level: 9, items: [], runes: [], shards: [], ranks: { Q: 5, W: 1, E: 1, R: 1 } }, data);
    const casts = X.casts.filter((c: any) => c.key === "Q");
    // Q1, then Q2 2 s later (inside its 3 s window); rank 5 Q, no haste: the next Q1 is 6 s after the first one.
    const r = E.simulate({ build: X.build, data, target: E.plainTarget({ hp: 1e7, armor: 0, mr: 0, kind: "champion" }, 100), ranks: X.ranks, parts: X.parts, onHit: X.onHit, recasts: X.recasts, opening: ["Q", "wait2", "Q"], fight: { seconds: 6.5, attack: false, casts }, endless: true });
    const qs = r.hits.filter((h: any) => h.action === "Q").map((h: any) => h.t);
    expect(qs).toHaveLength(4); // Q1, Q2, Q1, Q2 within 6.5 s
    expect(qs[1] - qs[0]).toBeCloseTo(2.25, 2); // Q1 takes its 0.25 s cast time, then the wait
    expect(qs[2] - qs[0]).not.toBeCloseTo(qs[1] - qs[0] + 6, 1); // not 6 s after Q2
    expect(qs[2] - qs[0]).toBeCloseTo(6, 2);
  });

  it("the real E carries both: 6 strikes, perAs 40, grows to double", () => {
    const X = D.prepare({ champ: read("champions/Belveth"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
    const e = X.parts.E.filter((p: any) => p.times);
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ on: "cast", times: 6, perAs: 40 });
    expect(e[0].terms.at(-1)).toMatchObject({ of: "perMissing", e: 0.01 });
    expect(X.gaps.map(([k]: any) => k)).not.toContain("E");
  });
});

describe("cast times (CAST_TIMES, from the wiki)", () => {
  const dmg = (n: number) => [{ type: "true", terms: [{ e: n, scale: 1 }], on: "cast", times: 1 }];
  const base = { build: { champ: champ("A", 60), level: 1, items: [], runes: [], shards: [], opt: {} }, data: made, target: E.plainTarget({ hp: 50000, armor: 0, mr: 0, kind: "champion" }), ranks: { Q: 1, W: 1, E: 1 }, onHit: {}, parts: { Q: dmg(100), W: dmg(50), E: dmg(20) } };
  const at = (r: any) => r.casts.map((c: any) => c.t);

  it("every cast takes 0.25 s unless listed: Q 0 and W 0.5 put the casts at 0, 0 and 0.5", () => {
    expect(at(E.simulate({ ...base, actions: ["Q", "W", "E"] }))).toEqual([0, 0.25, 0.5]);
    expect(at(E.simulate({ ...base, actions: ["Q", "W", "E"], castTimes: { Q: 0, W: 0.5 } }))).toEqual([0, 0, 0.5]);
  });

  it("a recast has its own time (Qr): Q 0.25, its recast 0, so W follows the recast at once", () => {
    const casts = [{ key: "Q", cd: [20] }, { key: "W", cd: [20] }];
    const play = (castTimes: any) => at(E.simulate({ ...base, opening: ["Q", "Q", "W"], recasts: { Q: [{ parts: [0] }] }, fight: { seconds: 2, attack: false, casts }, endless: true, castTimes }));
    expect(play(undefined)).toEqual([0, 0.25, 0.5]);
    expect(play({ Qr: 0 })).toEqual([0, 0.25, 0.25]);
    expect(play({ Q: 0 })).toEqual([0, 0, 0]); // without Qr, the recast takes Q's time
  });

  it("real junglers carry the wiki's times: Hecarim's casts are instant, Lee Sin's Q2 and Talon's E too", () => {
    const g = (id: string) => D.prepare({ champ: read(`champions/${id}`), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 } }, data);
    expect(g("Hecarim").castTimes).toEqual({ Q: 0, W: 0, E: 0, R: 0 });
    expect(g("LeeSin").castTimes.Qr).toBe(0);
    expect(g("Talon").castTimes.E).toBe(0);
    expect(g("Graves").castTimes).toEqual({ E: 0 }); // Q, W, R not listed: 0.25 each
    expect(g("Udyr").castTimes).toEqual({}); // not listed at all
    // Hecarim's opening E W AA Q AA: E and W at 0, the attack starts at once.
    const h = g("Hecarim");
    const r = E.simulate({ build: h.build, data, target: { ...h.me, kind: "champion" }, ranks: h.ranks, parts: h.parts, onHit: h.onHit, timed: h.timed, opening: h.opening, recasts: h.recasts, fight: { seconds: 3, attack: true, casts: h.casts }, endless: true, castTimes: h.castTimes });
    const first = (k: string) => r.casts.find((c: any) => c.key === k)?.t;
    expect(first("E")).toBe(0);
    expect(first("W")).toBe(0);
  });

  it("five more junglers from the wiki (2026-12-05): Jarvan IV Q 0.4, Xin Zhao W 0.5 and R 0.35, Kayn W 0.55", () => {
    const g = (id: string) => D.prepare({ champ: read(`champions/${id}`), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 } }, data).castTimes;
    expect(g("JarvanIV")).toEqual({ Q: 0.4, W: 0, E: 0, R: 0 });
    expect(g("XinZhao")).toEqual({ Q: 0, W: 0.5, E: 0, R: 0.35 });
    expect(g("Kayn")).toEqual({ Q: 0, W: 0.55, E: 0, R: 0 });
    expect(g("Khazix")).toEqual({ E: 0, R: 0 });
    expect(g("Qiyana")).toEqual({ W: 0, E: 0 });
    // Worked by hand: Q (0.4) then E (none) then W (none): casts at 0, 0.4, 0.4.
    expect(at(E.simulate({ ...base, actions: ["Q", "E", "W"], castTimes: g("JarvanIV") }))).toEqual([0, 0.4, 0.4]);
  });

  it("five more from the wiki (2026-12-05): Ekko R 0.5, Nocturne and Wukong instant, Briar Q W and Rengar W E R none", () => {
    const g = (id: string) => D.prepare({ champ: read(`champions/${id}`), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 } }, data).castTimes;
    expect(g("Ekko")).toEqual({ E: 0, R: 0.5 });
    expect(g("Nocturne")).toEqual({ W: 0, E: 0, R: 0 });
    expect(g("MonkeyKing")).toEqual({ Q: 0, W: 0, E: 0, R: 0 });
    expect(g("Briar")).toEqual({ Q: 0, W: 0, E: 0.15, R: 2.25 });
    expect(g("Rengar")).toEqual({ W: 0, E: 0, R: 0 });
    // Worked by hand: a 0.5 s cast (like Ekko R) then E (none) then Q: casts at 0, 0.5, 0.5.
    expect(at(E.simulate({ ...base, actions: ["W", "E", "Q"], castTimes: { W: 0.5, E: 0 } }))).toEqual([0, 0.5, 0.5]);
    // Kayn's W: 0.55 in base form and as Darkin Slayer, none as the Shadow Assassin (wiki).
    const kayn = (conditions: string[]) => D.prepare({ champ: read("champions/Kayn"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 }, conditions }, data).castTimes.W;
    expect(kayn([])).toBe(0.55);
    expect(kayn(["darkin"])).toBe(0.55);
    expect(kayn(["assassin"])).toBe(0);
    // Nocturne: Q (0.25) then W, E (none): 0, 0.25, 0.25.
    expect(at(E.simulate({ ...base, actions: ["Q", "W", "E"], castTimes: g("Nocturne") }))).toEqual([0, 0.25, 0.25]);
  });

  it("Elise's two forms and Briar E/R (wiki, 2026-12-05)", () => {
    const g = (id: string) => D.prepare({ champ: read(`champions/${id}`), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 } }, data).castTimes;
    expect(g("Elise")).toEqual({ W: 0.125, Q2: 0, R: 0 });
    // Worked by hand: human E (0.25), W (0.125), Q (0.25), R (none), spider Q (none): casts at 0, 0.25, 0.375, 0.625, 0.625.
    const elise = D.prepare({ champ: read("champions/Elise"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 } }, data);
    const r = E.simulate({ build: elise.build, data, target: E.plainTarget({ hp: 50000, armor: 0, mr: 0, kind: "champion" }), ranks: elise.ranks, parts: elise.parts, onHit: elise.onHit, timed: elise.timed, opening: ["E", "W", "Q", "R", "Q2"], recasts: elise.recasts, fight: { seconds: 0.7, attack: false, casts: elise.casts }, endless: true, castTimes: elise.castTimes });
    expect(r.casts.map((c: any) => [c.key ?? c.slot, c.t]).slice(0, 5).map(([, t]: any) => t)).toEqual([0, 0.25, 0.375, 0.625, 0.625]);
    // Briar: E's release 0.15 then Q (none) then R (1 + 1.25): Q at 0.15, R at 0.15, the next cast at 2.4.
    expect(at(E.simulate({ ...base, actions: ["E", "Q", "W"], castTimes: { E: 0.15, Q: 0, W: 0 } }))).toEqual([0, 0.15, 0.15]);
    expect(at(E.simulate({ ...base, actions: ["W", "Q"], castTimes: { W: 2.25 } }))).toEqual([0, 2.25]);
  });
});

describe("Rek'Sai arrives burrowed (BURROWED)", () => {
  const rek = (ranks: any = { Q: 1, W: 1, E: 1, R: 0 }) => D.prepare({ champ: read("champions/RekSai"), level: 3, items: [], runes: [], shards: [], ranks }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);

  it("the opening's Q and W up to the first W are Prey Seeker and Un-burrow; Burrow is never cast; W unlearned: all unburrowed", () => {
    const X = rek();
    expect(X.opening).toEqual(["Q2", "W2", "A", "Q", "A", "A", "E", "A"]);
    expect(X.casts.map((c: any) => c.key)).toEqual(["Q", "E"]);
    expect(rek({ Q: 1, W: 0, E: 1, R: 0 }).opening).toEqual(["Q", "A", "Q", "A", "A", "E", "A"]);
    // The order search keeps the burrowed casts first: only Q and E trade places.
    expect(D.orders(X).map((o: any) => o.opening.join(" "))).toEqual(["Q2 W2 A Q A A E A", "Q2 W2 A E A A Q A"]);
  });

  it("vs Lee Sin level 3 (35.02 MR): Prey Seeker 50 x 100/135.02 at 0, Un-burrow 30 x 100/135.02 at 0.25 and a 1 s knock-up", () => {
    const Y = lee(), log = D.duel(rek(), Y, data, { seconds: 12 }).log.filter((e: any) => e.who === 0);
    const m = 100 / (100 + Y.me.mr.total);
    expect(Y.me.mr.total).toBeCloseTo(35.02375, 5);
    const q2 = log.find((e: any) => e.key === "Q2"), w2 = log.find((e: any) => e.key === "W2" && e.kind === "hit");
    expect([q2.t, w2.t]).toEqual([0, 0.25]);
    expect(q2.amount).toBeCloseTo(50 * m, 6);
    expect(w2.amount).toBeCloseTo(30 * m, 6);
    expect(log.find((e: any) => e.key === "W2" && e.kind === "cc")).toMatchObject({ t: 0.25, amount: 1, word: "knocking up" });
  });

  it("\"for @X@s\" reads as seconds: Rek'Sai's knock-up 1 s, Skarner's E stun 1.1 s and R suppression 1.5 s (were the 0.5 s and 1 s defaults)", () => {
    const of = (id: string, key: string) => { const X = D.prepare({ champ: read(`champions/${id}`), level: 6, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 1 } }, data); return D.ccOf(X.abilities.find((a: any) => a.key === key), 1, { level: 6, me: X.me, target: {}, melee: true }); };
    expect(of("RekSai", "W2")).toMatchObject({ seconds: 1, moved: true });
    expect(of("Skarner", "E")).toMatchObject({ seconds: 1.1 });
    expect(of("Skarner", "R")).toMatchObject({ seconds: 1.5 });
    expect(D.ccOf({ text: "<status>Stuns</status> for 5 stacks of it.", nums: {} }, 1, {})).toMatchObject({ seconds: 1 }); // "s" must end the word
  });
});

describe("empower feed casts (EMPOWER feed)", () => {
  const dmg = (n: number) => [{ type: "true", terms: [{ e: n, scale: 1 }], on: "cast", times: 1 }];
  const base = { build: { champ: champ("A", 60), level: 1, items: [], runes: [], shards: [], opt: {} }, data: made, target: E.plainTarget({ hp: 50000, armor: 0, mr: 0, kind: "champion" }), onHit: {}, parts: { Q2: dmg(100), W2: dmg(50), E: dmg(20) } };
  const run = (feed: string[]) => E.simulate({ ...base, actions: ["Q2", "W2", "E"], ranks: { Q2: 1, W2: 1, E: 1 }, empower: { max: 2, start: 0, by: ["E"], parts: { E: [0] }, feed } });

  // max 2: Q2 and W2 fill it, so E (in by) is empowered; Q2 and W2 themselves never are.
  it("feed casts gain a stack each and are never empowered themselves", () => {
    expect(run(["Q2", "W2"]).casts.map((c: any) => !!c.empowered)).toEqual([false, false, true]);
    // Without feed: Q2 and W2 gain nothing and E gains the 1st: none empowered.
    expect(run([]).casts.map((c: any) => !!c.empowered)).toEqual([false, false, false]);
  });
});

describe("Wukong's Stone Skin stacked (CONDITIONS)", () => {
  const wukong = (conditions: string[] = [], level = 3) => D.prepare({ champ: read("champions/MonkeyKing"), level, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: level >= 6 ? 1 : 0 }, conditions }, data);

  it("5 more stacks of the base armor: level 3 (4.5 + 5.5 x 2/17) x 5 = +25.74; level 9 (4.5 + 5.5 x 8/17) x 5 = +35.44", () => {
    expect(wukong(["stone"]).me.armor.total - wukong().me.armor.total).toBeCloseTo((4.5 + 5.5 * 2 / 17) * 5, 6);
    expect(wukong(["stone"], 9).me.armor.total - wukong([], 9).me.armor.total).toBeCloseTo((4.5 + 5.5 * 8 / 17) * 5, 6);
  });

  it("Lee Sin's Q1 at rank 1 hits him for 60 x 100/(100 + armor): less by those 25.74 armor", () => {
    const lee = D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 }, conditions: ["q1"] }, data);
    const q1 = (Y: any) => D.duel(lee, Y, data).log.find((e: any) => e.who === 0 && e.key === "Q" && e.kind === "hit").amount;
    const off = wukong(), on = wukong(["stone"]);
    expect(q1(off)).toBeCloseTo(60 * 100 / (100 + off.me.armor.total), 6);
    expect(q1(on)).toBeCloseTo(60 * 100 / (100 + off.me.armor.total + (4.5 + 5.5 * 2 / 17) * 5), 6);
  });
});

describe("Jayce's Shock Blast gated (CONDITIONS)", () => {
  // Level 6, ranks Q3 W1 E1 R1, no items, no bonus AD: Shock Blast 162, through the gate 1.4 x 162 = 226.8.
  const J = (conditions: string[] = []) => D.prepare({ champ: read("champions/Jayce"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 }, conditions }, data);
  const q2 = (X: any) => E.simulate({
    build: X.build, data, target: E.plainTarget({ hp: 100000, armor: 100, mr: 100, kind: "champion" }), ranks: X.ranks, parts: X.parts,
    onHit: X.onHit, opening: ["Q2"], timed: X.timed, fight: { seconds: 1, attack: false, casts: X.casts }, endless: true,
  }).hits.filter((h: any) => h.slot === "Q2").map((h: any) => h.dealt);

  it("1.4x damage: 226.8 x 100/200 instead of 162 x 100/200, one hit either way", () => {
    expect(q2(J())).toEqual([expect.closeTo(81, 6)]);
    expect(q2(J(["gate"]))).toEqual([expect.closeTo(113.4, 6)]);
  });

  it("needs E learned and keeps the combo", () => {
    const noE = D.prepare({ champ: read("champions/Jayce"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 0, R: 1 }, conditions: ["gate"] }, data);
    const plain = D.prepare({ champ: read("champions/Jayce"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 0, R: 1 } }, data);
    expect(q2(noE)).toEqual(q2(plain));
    expect(J(["gate"]).opening).toEqual(J().opening);
  });
});

describe("Skarner's Impale in the open (CONDITIONS noCc)", () => {
  // Level 3, ranks Q1 W1 E1, no items: 792.25 health, 0 bonus AD; the pin 30 + 0.06 x 792.25 = 77.535 physical,
  // and a 1.1 s stun. Lee Sin's armor at 3: 42.6375. E is cast at 0.7 (after Q, Q: 0.35 s each).
  const skarner = (conditions: string[] = [], ranks: any = { Q: 1, W: 1, E: 1, R: 0 }) => D.prepare({ champ: read("champions/Skarner"), level: 3, items: [], runes: [], shards: [], ranks, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
  const es = (X: any) => D.duel(X, lee(), data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.key === "E");

  it("off (a wall near): the pin hits for 77.535 x 100/142.6375 and stuns 1.1 s at 0.7", () => {
    expect(skarner().me.hp.total).toBeCloseTo(792.25, 6);
    const log = es(skarner());
    expect(log.map((e: any) => [e.kind, e.t])).toEqual([["hit", 0.7], ["cc", 0.7]]);
    expect(log[0].amount).toBeCloseTo(77.535 * 100 / 142.6375, 6);
    expect(log[1]).toMatchObject({ word: "stuns", amount: 1.1 });
  });

  it("on: E drags in the open, no damage and no stun; the combo is unchanged; E unlearned: nothing to drop", () => {
    expect(es(skarner(["open"])).filter((e: any) => e.kind === "cc" || e.amount > 0)).toEqual([]);
    expect(skarner(["open"]).combo).toBe(skarner().combo);
    expect(skarner(["open"], { Q: 1, W: 1, E: 0, R: 0 }).conditions).toEqual(["open"]);
    expect(es(skarner(["open"], { Q: 1, W: 1, E: 0, R: 0 }))).toEqual([]);
  });

  it("Skarner's other crowd control stays with it on (R's suppression at 6)", () => {
    const at6 = (c: string[]) => D.prepare({ champ: read("champions/Skarner"), level: 6, items: [], runes: [], shards: [], ranks: { Q: 3, W: 1, E: 1, R: 1 }, conditions: c }, data);
    const rs = (X: any) => D.duel(X, lee(), data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.key === "R" && e.kind === "cc");
    expect(rs(at6(["open"])).length).toBeGreaterThan(0);
    expect(rs(at6(["open"]))).toEqual(rs(at6([])));
  });
});

describe("Ambessa's Sweep middle (CONDITIONS, ratio)", () => {
  const ambessa = (conditions: string[] = [], Q = 1) => D.prepare({ champ: read("champions/Ambessa"), level: 3, items: [], runes: [], shards: [], ranks: { Q, W: 1, E: 1, R: 0 }, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
  const qs = (X: any) => D.duel(X, lee(), data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.kind === "hit" && e.key === "Q");

  it("on halves the sweep's terms only (the text's 50%); off keeps them whole, and Q unlearned ignores it", () => {
    const scales = (X: any, i: number) => X.parts.Q[i].terms.map((t: any) => t.scale);
    const on = ambessa(["middle"]), off = ambessa();
    expect(scales(on, 0)).toEqual(scales(off, 0).map((v: number) => v * 0.5));
    expect(scales(on, 1)).toEqual(scales(off, 1));
    expect(scales(ambessa(["middle"], 0), 0)).toEqual(scales(ambessa([], 0), 0));
  });

  // Level 3, Q rank 1, no items: Lee Sin has 804.3 health and 42.6375 armor (100 / 142.6375 kept).
  // Sweep edge: 40 + 4% x 804.3 = 72.172 -> 50.60; off the edge 50% -> 25.30. Sundering Slam: 50 + 32.172 = 82.172 -> 57.61 both ways.
  it("vs Lee Sin level 3: the sweep hits for 50.60 on its edge (off) and 25.30 in its middle (on); the slam for 57.61 either way", () => {
    const L = lee(), kept = 100 / (100 + L.me.armor.total), hp = L.me.hp.total;
    expect(hp).toBeCloseTo(804.3, 1);
    const on = qs(ambessa(["middle"])), off = qs(ambessa());
    expect(off[0].amount).toBeCloseTo((40 + 0.04 * hp) * kept, 6);
    expect(on[0].amount).toBeCloseTo(0.5 * (40 + 0.04 * hp) * kept, 6);
    expect(off[0].amount).toBeCloseTo(50.60, 2);
    expect(off[1].amount).toBeCloseTo((50 + 0.04 * hp) * kept, 6);
    expect(on[1].amount).toBeCloseTo(off[1].amount, 9);
  });
});

describe("Aatrox's Q edges hit (CONDITIONS, CC_IF)", () => {
  // Level 3, ranks Q1 W1 E1, no items: AD 60 + 5 x 2 x 0.7375 = 67.375; Q 10 + 0.6 x 67.375 = 50.425, its recasts
  // 1.25x and 1.5625x (63.03125, 78.7890625); the edge 1.75x each. Lee Sin's armor at 3: 42.6375.
  const aatrox = (conditions: string[] = [], ranks: any = { Q: 1, W: 1, E: 1, R: 0 }) => D.prepare({ champ: read("champions/Aatrox"), level: 3, items: [], runes: [], shards: [], ranks, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);
  const qs = (X: any) => D.duel(X, lee(), data, { seconds: 12 }).log.filter((e: any) => e.who === 0 && e.key === "Q");
  const cut = 100 / 142.6375, raw = [50.425, 63.03125, 78.7890625];

  it("off: the three Qs hit plain and knock up no one", () => {
    expect(lee().me.armor.total).toBeCloseTo(42.6375, 6);
    const log = qs(aatrox());
    expect(log.filter((e: any) => e.kind === "hit").map((e: any) => e.amount)).toEqual(raw.map((r) => expect.closeTo(r * cut, 6)));
    expect(log.filter((e: any) => e.kind === "cc")).toEqual([]);
  });

  it("on: 1.75x damage and a 0.5 s knock-up on each Q; the combo is unchanged; Q unlearned: nothing", () => {
    const log = qs(aatrox(["edges"]));
    expect(log.filter((e: any) => e.kind === "hit").map((e: any) => e.amount)).toEqual(raw.map((r) => expect.closeTo(1.75 * r * cut, 6)));
    expect(log.filter((e: any) => e.kind === "cc").map((e: any) => [e.word, e.amount])).toEqual([["knocked up", 0.5], ["knocked up", 0.5], ["knocked up", 0.5]]);
    expect(aatrox(["edges"]).combo).toBe(aatrox().combo);
    expect(aatrox(["edges"], { Q: 0, W: 1, E: 1, R: 0 }).conditions).toEqual(["edges"]);
    expect(qs(aatrox(["edges"], { Q: 0, W: 1, E: 1, R: 0 }))).toEqual([]);
  });
});

describe("Sylas' Petricite Burst charges from a camp (stored, CONDITIONS)", () => {
  const sylas = (conditions: string[] = []) => D.prepare({ champ: read("champions/Sylas"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 }, conditions }, data);
  const lee = () => D.prepare({ champ: read("champions/LeeSin"), level: 3, items: [], runes: [], shards: [], ranks: { Q: 1, W: 1, E: 1, R: 0 } }, data);

  it("3 charges of the passive's next-attack part with the toggle (its max), none without", () => {
    expect(sylas().charges).toEqual({});
    expect(sylas(["charged"]).charges).toEqual({ P0: 3 });
  });

  it("vs Lee Sin level 3: whirls (1.3 x 65.425 AD x 100/135.02 = 62.99 magic) replace attacks 1-4 off and 1-5 on; plain attacks 65.425 x 100/142.64 = 45.87", () => {
    const Y = lee(), attacks = (X: any) => D.duel(X, Y, data, { seconds: 8 }).log.filter((e: any) => e.who === 0 && e.kind === "hit" && e.key === "A").map((e: any) => Math.round(e.amount * 100) / 100);
    expect(sylas().me.ad.total).toBeCloseTo(65.425, 6);
    expect(Y.me.mr.total).toBeCloseTo(35.02375, 6);
    expect(attacks(sylas())).toEqual([62.99, 62.99, 62.99, 62.99, 45.87, 45.87]);
    expect(attacks(sylas(["charged"]))).toEqual([62.99, 62.99, 62.99, 62.99, 62.99, 45.87]);
  });
});
