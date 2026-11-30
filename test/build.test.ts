import { describe, expect, it } from "vitest";
import { buildOf, itemInfo, maxOrder } from "../src/build";
import { type Cell, addBuild, trimCell } from "../src/stats";

const item = (total: number, o: object = {}) => ({ gold: { total, purchasable: true }, maps: { 11: true }, ...o });
const items = itemInfo({
  1: item(3000), 2: item(2800), 3: item(2900, { into: ["9"] }), 4: item(2500, { into: ["1"] }), 5: item(800),
  6: item(1100, { tags: ["Boots"] }), 7: item(300, { tags: ["Boots"] }), 8: item(1200, { tags: ["Boots"] }),
  9: { gold: { total: 2900, purchasable: false }, maps: { 11: true } }, 10: item(3000, { maps: { 11: false } }),
});
const buy = (itemId: number, timestamp = 600_000) => ({ type: "ITEM_PURCHASED", participantId: 1, itemId, timestamp });
const build = (events: any[]) => buildOf({ info: { frames: [{ timestamp: 0, participantFrames: {}, events }] } }, 1, items);

describe("itemInfo", () => {
  it("keeps finished items that can be bought on Summoner's Rift", () => {
    expect([...items.done]).toEqual([1, 2, 3]); // 3 only turns into something you can't buy
    expect([...items.boots]).toEqual([6, 8]);
  });
});

describe("buildOf", () => {
  it("lists finished items in order, with boots once and components left out", () => {
    expect(build([buy(5), buy(6), buy(1), buy(8), buy(2), buy(1), { ...buy(3), participantId: 2 }]).path).toEqual([6, 1, 2]);
  });

  it("stops at six items", () => {
    const many = { done: new Set([1, 2, 3, 4, 5, 6, 7, 8]), boots: new Set<number>() };
    const events = [1, 2, 3, 4, 5, 6, 7].map((i) => buy(i));
    expect(buildOf({ info: { frames: [{ timestamp: 0, participantFrames: {}, events }] } }, 1, many).path).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("drops undone purchases but not undone sales", () => {
    const undo = (beforeId: number, afterId: number) => ({ type: "ITEM_UNDO", participantId: 1, beforeId, afterId, timestamp: 600_001 });
    expect(build([buy(1), undo(1, 0), buy(2)]).path).toEqual([2]);
    expect(build([buy(1), undo(0, 1), buy(2)]).path).toEqual([1, 2]);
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
    addBuild(cell, { path: [6, 1, 2], start: [5], levels: "QW", max: "QWE" }, 8010, true);
    addBuild(cell, { path: [6, 2], start: [], levels: "Q", max: null }, 8005, false);
    expect(cell.d.path).toEqual({ "8010|6": [1, 1], "8010|6>1": [1, 1], "8010|6>1>2": [1, 1], "8005|6": [1, 0], "8005|6>2": [1, 0] });
    expect(cell.d.lv).toEqual({ "1Q": [2, 1], "2W": [1, 1] });
    expect(cell.d.mx).toEqual({ QWE: [1, 1] });
  });

  it("trims rare paths without leaving gaps", () => {
    const cell: Cell = { g: 1, w: 1, d: {} };
    for (let i = 0; i < 300; i++) addBuild(cell, { path: [6, 1, 1000 + i, 3000 + i], start: [], levels: "", max: null }, 8010, true);
    trimCell(cell);
    const keys = Object.keys(cell.d.path!);
    expect(keys).toHaveLength(400);
    expect(cell.d.path!["8010|6>1"]).toEqual([300, 300]);
    for (const k of keys) if (k.includes(">")) expect(keys).toContain(k.slice(0, k.lastIndexOf(">")));
  });
});
