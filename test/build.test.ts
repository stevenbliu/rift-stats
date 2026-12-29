import { describe, expect, it } from "vitest";
import { buildOf, itemInfo, maxOrder } from "../src/build";
import { type Cell, addBuild } from "../src/stats";

const item = (total: number, o: object = {}) => ({ gold: { total, purchasable: true }, maps: { 11: true }, ...o });
const items = itemInfo({
  1: item(3000), 2: item(2800), 3: item(2900, { into: ["9"] }), 4: item(2500, { into: ["1"] }), 5: item(800),
  6: item(1100, { tags: ["Boots"] }), 7: item(300, { tags: ["Boots"] }), 8: item(1200, { tags: ["Boots"] }),
  9: { gold: { total: 2900, purchasable: false }, maps: { 11: true } }, 10: item(3000, { maps: { 11: false } }),
  20: item(3000, { from: ["21", "22"] }), 21: item(1200, { from: ["23", "23", "24"], into: ["20"] }), 22: item(850, { into: ["20"] }),
  23: item(400, { into: ["21"] }), 24: item(300, { into: ["21"] }), 25: item(2600, { from: ["22", "23"] }),
  // The support item: bought for 400, upgraded by a quest into 31, which is chosen for 0 more.
  30: { gold: { total: 400, purchasable: false }, maps: { 11: true }, into: ["31"] }, 31: item(400, { from: ["30"] }),
});
const buy = (itemId: number, timestamp = 600_000) => ({ type: "ITEM_PURCHASED", participantId: 1, itemId, timestamp });
const build = (events: any[]) => buildOf({ info: { frames: [{ timestamp: 0, participantFrames: {}, events }] } }, 1, items);

describe("itemInfo", () => {
  it("keeps finished items that can be bought on Summoner's Rift", () => {
    expect([...items.done]).toEqual([1, 2, 3, 20, 25, 31]); // 3 only turns into something you can't buy; 31 is a quest's last step
    expect([...items.boots]).toEqual([6, 8]);
    expect([...items.basic]).toEqual([7]);
  });
});

describe("buildOf", () => {
  it("lists finished items in order, with boots once and components left out", () => {
    expect(build([buy(5), buy(6), buy(1), buy(8), buy(2), buy(1), { ...buy(3), participantId: 2 }]).path).toEqual([6, 1, 2]);
  });

  it("stops at six items", () => {
    const many = { done: new Set([1, 2, 3, 4, 5, 6, 7, 8]), boots: new Set<number>(), basic: new Set<number>(), from: new Map() };
    const events = [1, 2, 3, 4, 5, 6, 7].map((i) => buy(i));
    expect(buildOf({ info: { frames: [{ timestamp: 0, participantFrames: {}, events }] } }, 1, many).path).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("drops undone purchases but not undone sales", () => {
    const undo = (beforeId: number, afterId: number) => ({ type: "ITEM_UNDO", participantId: 1, beforeId, afterId, timestamp: 600_001 });
    expect(build([buy(1), undo(1, 0), buy(2)]).path).toEqual([2]);
    expect(build([buy(1), undo(0, 1), buy(2)]).path).toEqual([1, 2]);
  });

  describe("components", () => {
    const parts = (...events: any[]) => build(events).parts.map((x) => x.parts);
    const sell = (itemId: number) => ({ type: "ITEM_SOLD", participantId: 1, itemId, timestamp: 600_001 });
    const undo = (beforeId: number, afterId: number) => ({ type: "ITEM_UNDO", participantId: 1, beforeId, afterId, timestamp: 600_002 });

    it("come in the order they were bought", () => {
      expect(parts(buy(22), buy(21), buy(20))).toEqual([[22, 21]]);
      expect(parts(buy(21), buy(22), buy(20))).toEqual([[21, 22]]);
    });
    it("are only what was bought before the item", () => {
      expect(parts(buy(20))).toEqual([[]]);
      expect(parts(buy(22), buy(20))).toEqual([[22]]);
      expect(parts(buy(5), buy(22), buy(20))).toEqual([[22]]); // 5 isn't part of it
    });
    it("count as the bigger component they became", () => {
      expect(parts(buy(23), buy(24), buy(21), buy(22), buy(20))).toEqual([[21, 22]]);
      expect(parts(buy(23), buy(22), buy(20))).toEqual([[23, 22]]); // finished without the bigger one
      expect(parts(buy(23), buy(23), buy(20))).toEqual([[23, 23]]);
    });
    it("go to one item only, also when bought early", () => {
      expect(parts(buy(22), buy(23), buy(20), buy(25))).toEqual([[22, 23], []]);
      expect(parts(buy(22), buy(22), buy(21), buy(20), buy(25))).toEqual([[22, 21], [22]]);
    });
    it("are kept for the first three items, without boots", () => {
      expect(build([buy(7), buy(6), buy(1), buy(22), buy(20), buy(2), buy(3)]).parts).toEqual([{ item: 1, parts: [] }, { item: 20, parts: [22] }, { item: 2, parts: [] }]);
    });
    it("are forgotten when sold or undone", () => {
      expect(parts(buy(22), sell(22), buy(21), buy(20))).toEqual([[21]]);
      expect(parts(buy(22), sell(22), undo(0, 22), buy(20))).toEqual([[22]]);
      expect(parts(buy(22), undo(22, 0), buy(20))).toEqual([[]]);
    });
  });

  it("times boots", () => {
    const t = (events: any[]) => { const b = build(events); return [b.basicBoots, b.boots]; };
    expect(t([buy(7, 250_000), buy(1, 700_000), buy(6, 800_000), buy(8, 900_000)])).toEqual([{ min: 4, items: 0 }, { min: 13, items: 1 }]);
    expect(t([buy(1), buy(2), buy(3), buy(20), buy(25), buy(6, 1_800_000)])[1]).toEqual({ min: 30, items: 5 });
    expect(t([buy(1)])).toEqual([null, null]);
    expect(t([buy(1), buy(2), buy(3), buy(20), buy(25), buy(4)])[1]).toBeNull();
  });

  it("times finished items and the first trinket swap", () => {
    const b = build([buy(3340, 2_000), buy(1, 600_000), buy(3364, 400_000), buy(3363, 900_000), buy(2, 1_000_000)]);
    expect([b.path, b.times]).toEqual([[1, 2], [600, 1000]]);
    expect(b.trinket).toEqual({ start: 3340, swap: 3364, at: 400 });
    expect(build([buy(3340, 300_000), buy(3330, 400_000)]).trinket.swap).toBeNull(); // a late-logged ward, then the effigy
  });

  it("collects starting items and skill points", () => {
    const skill = (skillSlot: number, levelUpType = "NORMAL") => ({ type: "SKILL_LEVEL_UP", participantId: 1, skillSlot, levelUpType, timestamp: 1 });
    const b = build([buy(7, 9_000), buy(5, 8_000), buy(5, 90_000), skill(1), skill(3), skill(2, "EVOLVE"), skill(4)]);
    expect(b.start).toEqual([5, 7]);
    expect(b.levels).toBe("QER");
    expect(b.max).toBeNull();
  });
});

describe("maxOrder", () => {
  it("ranks finished skills, then the rest by points", () => {
    expect(maxOrder("QWEQQRQWQWRWWEERE")).toBe("QWE");
    expect(maxOrder("EQWEEREQEQ")).toBe("EQW");
    expect(maxOrder("QWEQQRQQ")).toBeNull(); // W and E tied
    expect(maxOrder("QWE")).toBeNull();
  });
});

describe("saved builds", () => {
  it("counts every prefix of a path", () => {
    const cell: Cell = { g: 1, w: 1, d: {} };
    addBuild(cell, { path: [6, 1, 2], times: [500, 700, 900], parts: [{ item: 1, parts: [] }, { item: 2, parts: [5, 4] }], basicBoots: { min: 3, items: 0 }, boots: { min: 9, items: 0 }, start: [5], levels: "QW", trinket: { start: 3340, swap: 3364, at: 430 }, max: "QWE" }, 8010, true, 8400);
    addBuild(cell, { path: [6, 2], times: [480, 800], parts: [{ item: 2, parts: [4, 5] }], basicBoots: null, boots: { min: 8, items: 0 }, start: [], levels: "Q", trinket: { start: null, swap: null, at: 0 }, max: null }, 8010, false);
    addBuild(cell, { path: [], times: [], parts: [], basicBoots: null, boots: null, start: [], levels: "Q", trinket: { start: null, swap: null, at: 0 }, max: null }, 8005, false);
    expect(cell.d.path).toEqual({ "8010|6": [2, 1], "8010|6>1": [1, 1], "8010|6>1>2": [1, 1], "8010|6>2": [1, 0] });
    expect(cell.d.cmp).toEqual({ "1|1|": [1, 1], "2|2|5>4": [1, 1], "1|2|4>5": [1, 0] });
    expect(cell.d.bt).toEqual({ "8010|n": [2, 1], "8010|1|0|2": [1, 1], "8010|2|0|8": [2, 1], "8005|n": [1, 0], "8005|no": [1, 0] });
    expect(cell.d.lv).toEqual({ "1Q": [3, 1], "2W": [1, 1] });
    expect(cell.d.mx).toEqual({ QWE: [1, 1] });
    expect([cell.d.bx, cell.d.bl]).toEqual([{ "8010-8400|QWE": [1, 1] }, { "8010-8400|1Q": [1, 1], "8010-8400|2W": [1, 1] }]);
    expect(cell.d.tm).toEqual({ "1|6": [980, 2], "2|1": [700, 1], "3|2": [900, 1], "2|2": [800, 1] });
    expect(cell.d.tk).toEqual({ n: [3, 1], "0|3340": [1, 1], "3364|6": [1, 1], no: [2, 0] });
  });
});
