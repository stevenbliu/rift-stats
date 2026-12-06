import { describe, expect, it } from "vitest";
import { type TimelineDto, GOLD_MINUTES, RECALL_COUNT, firstClear, firstPath, goldTimes, levelTimes, rateWindows, recallTimes, startSide } from "../src/clear";
import { type Cell, type Clears, addClears, addGold, addLevels, addRates, addRecalls, fastestClear } from "../src/stats";

/** One jungler (participant 2, blue team): snapshots each minute plus events. */
function timeline(o: {
  level4?: number; cs?: number[]; lane?: number[]; pos?: { x: number; y: number };
  xp?: number[]; champDamage?: number[]; later?: { x: number; y: number }; level3?: number; buys?: number[];
  kills?: { timestamp: number; killerId?: number; victimId?: number; assistingParticipantIds?: number[] }[];
} = {}): TimelineDto {
  const cs = o.cs ?? [0, 4, 14, 26, 32];
  const at = o.level4 ?? 172_431;
  return {
    info: {
      participants: [{ participantId: 2, puuid: "me" }],
      frames: cs.map((n, i) => ({
        timestamp: i * 60_020,
        participantFrames: { 2: { participantId: 2, jungleMinionsKilled: n, minionsKilled: o.lane?.[i] ?? 0, position: i === 1 ? o.pos ?? { x: 7800, y: 4100 } : i ? o.later ?? { x: 3820, y: 7900 } : { x: 500, y: 500 },
          xp: o.xp?.[i], damageStats: { totalDamageDoneToChampions: o.champDamage?.[i] ?? 0 } } },
        events: i === 4 ? [] : [
          ...(Math.floor(at / 60_020) === i ? [{ type: "LEVEL_UP", timestamp: at, participantId: 2, level: 4 }] : []),
          ...(o.level3 && Math.floor(o.level3 / 60_020) === i ? [{ type: "LEVEL_UP", timestamp: o.level3, participantId: 2, level: 3 }] : []),
          ...(o.buys ?? []).filter((t) => Math.floor(t / 60_020) === i).map((timestamp) => ({ type: "ITEM_PURCHASED", participantId: 2, timestamp })),
          ...(o.kills ?? []).filter((k) => Math.floor(k.timestamp / 60_020) === i).map((k) => ({ type: "CHAMPION_KILL", ...k })),
        ],
      })),
    },
  };
}
const clear = (o = {}) => firstClear(timeline(o), "me", 100);

describe("firstClear", () => {
  it("uses the exact level 4 time, as the game clock shows it", () => {
    expect(clear()).toEqual({ sec: 172, start: "red" });
    expect(clear({ level4: 172_999 })!.sec).toBe(172);
  });

  it("needs 24 jungle CS at the next minute mark", () => {
    expect(clear({ cs: [0, 4, 14, 23, 40] })).toBeNull();
    expect(clear({ cs: [0, 4, 14, 24, 40] })).not.toBeNull();
    expect(clear({ level4: 182_000, cs: [0, 4, 14, 20, 24] })).not.toBeNull(); // the mark after 3:02 is 4:00
  });

  it("rejects lane minions, late clears and impossible times", () => {
    expect(clear({ lane: [0, 0, 0, 1, 1] })).toBeNull();
    expect(clear({ level4: 239_000, cs: [0, 4, 8, 16, 24] })).not.toBeNull();
    expect(clear({ level4: 60_500, cs: [0, 24, 24, 24, 24] })).toBeNull();
    expect(firstClear(timeline({ level4: 999_000 }), "me", 100)).toBeNull(); // never reached level 4 here
    expect(firstClear(timeline(), "someone else", 100)).toBeNull();
  });

  it("rejects a kill, assist or death before level 4, but not after or between others", () => {
    const at = 150_000;
    expect(clear({ kills: [{ timestamp: at, killerId: 2, victimId: 9 }] })).toBeNull();
    expect(clear({ kills: [{ timestamp: at, killerId: 9, victimId: 2 }] })).toBeNull();
    expect(clear({ kills: [{ timestamp: at, killerId: 3, victimId: 9, assistingParticipantIds: [2] }] })).toBeNull();
    expect(clear({ kills: [{ timestamp: at, killerId: 3, victimId: 9 }] })).not.toBeNull();
    expect(clear({ kills: [{ timestamp: 176_000, killerId: 2, victimId: 9 }] })).not.toBeNull();
  });
});

describe("firstClear's other checks", () => {
  it("rejects a recall on the way, but not shopping before or after", () => {
    expect(clear({ buys: [150_000] })).toBeNull();
    expect(clear({ buys: [20_000, 178_000] })).not.toBeNull();
  });
  it("rejects two levels in quick succession", () => {
    expect(clear({ level3: 165_000 })).toBeNull();
    expect(clear({ level3: 120_000 })).not.toBeNull();
  });
  it("rejects fights without a kill, and being away from the camps", () => {
    expect(clear({ champDamage: [0, 0, 400, 400, 400] })).toBeNull();
    expect(clear({ champDamage: [0, 0, 80, 400, 400] })).not.toBeNull(); // fought after the clear
    expect(clear({ later: { x: 1800, y: 13000 } })).toBeNull(); // in top lane at 2:00
  });
  it("rejects experience that six camps can't give", () => {
    expect(clear({ xp: [0, 200, 600, 1250, 2000] })).not.toBeNull();
    expect(clear({ xp: [0, 200, 600, 1800, 2000] })).toBeNull();
    expect(clear({ xp: [0, 200, 600, 1800, 2000], kills: [{ timestamp: 176_000, killerId: 2, victimId: 9 }] })).not.toBeNull(); // that's the kill
  });
});

describe("fastestClear", () => {
  it("is the fastest one someone else came close to", () => {
    expect(fastestClear([5, 170, 900, 172, 173])).toBe(170);
    expect(fastestClear([5, 150, 900, 172, 173])).toBe(172);
    expect(fastestClear([3, 150, 480, 160, 170])).toBe(170);
    expect(fastestClear([1, 170, 170])).toBe(170);
  });
  it("keeps three through any merging", () => {
    const one = (s: number): Clears => [1, s, s];
    const all = [180, 175, 171, 190, 171, 160].map(one);
    expect(all.reduce((a, b) => addClears(a, b))).toEqual([6, 160, 1047, 171, 171]);
    expect(addClears(addClears(all[0], all[1]), addClears(addClears(all[2], all[3]), addClears(all[4], all[5])))).toEqual([6, 160, 1047, 171, 171]);
    expect(addClears(undefined, one(170))).toEqual([1, 170, 170]);
  });
});

describe("startSide", () => {
  it("finds the starting buff in each team's own jungle", () => {
    expect(startSide({ x: 3850, y: 7800 }, 100)).toBe("blue");
    expect(startSide({ x: 7700, y: 4100 }, 100)).toBe("red");
    expect(startSide({ x: 11000, y: 7000 }, 200)).toBe("blue");
    expect(startSide({ x: 7100, y: 10800 }, 200)).toBe("red");
  });

  it("doesn't guess for invades, the fountain or missing positions", () => {
    expect(startSide({ x: 7100, y: 10800 }, 100)).toBe("other");
    expect(startSide({ x: 500, y: 500 }, 100)).toBe("other");
    expect(startSide(undefined, 100)).toBe("other");
  });
});

describe("firstPath", () => {
  const RED = { x: 7800, y: 4100 }, BLUE = { x: 3850, y: 7800 }, ENEMY = { x: 7100, y: 10800 }, BASE = { x: 500, y: 500 };
  const go = (o: { cs?: number[]; pos?: ({ x: number; y: number } | undefined)[]; events?: object[]; level4?: number } = {}) => {
    const t: TimelineDto = {
      info: {
        participants: [{ participantId: 2, puuid: "me" }],
        frames: (o.cs ?? [0, 4, 14, 24, 32]).map((n, i) => ({
          timestamp: i * 60_020,
          participantFrames: { 2: { participantId: 2, jungleMinionsKilled: n, minionsKilled: 0, position: (o.pos ?? [BASE, RED, RED, BLUE, BLUE])[i] } },
          events: i ? [] : [...(o.level4 ? [{ type: "LEVEL_UP", timestamp: o.level4, participantId: 2, level: 4 }] : []), ...(o.events ?? [])] as any,
        })),
      },
    };
    return firstPath(t, "me", 100);
  };
  const buy = (timestamp: number, participantId = 2) => ({ type: "ITEM_PURCHASED", timestamp, participantId, itemId: 1 });
  const kill = (timestamp: number, o: object = { killerId: 2, victimId: 9 }) => ({ type: "CHAMPION_KILL", timestamp, ...o });

  it("follows full clears from either buff", () => {
    expect(go({ level4: 172_000 })).toBe("red|full");
    expect(go({ level4: 172_000, pos: [BASE, BLUE, BLUE, RED, RED] })).toBe("blue|full");
    expect(go()).toBe("red|full"); // seen at the minute mark, without a level 4
    expect(go({ level4: 172_000, events: [buy(200_000), kill(230_000)] })).toBe("red|full"); // afterwards
  });

  it("sees a recall after one side, and after more", () => {
    expect(go({ cs: [0, 4, 12, 12, 20], events: [buy(150_000)] })).toBe("red|recall3");
    expect(go({ cs: [0, 4, 8, 12, 20], events: [buy(170_000)] })).toBe("red|recall3");
    expect(go({ cs: [0, 4, 12, 20, 24], events: [buy(175_000)] })).toBe("red|recall6");
    expect(go({ cs: [0, 4, 12, 20, 28], events: [buy(125_000)] })).toBe("red|recall3"); // the next camps came after it
  });

  it("ignores the first shopping, other players, and what comes late", () => {
    expect(go({ level4: 172_000, events: [buy(10_000), buy(60_000), buy(150_000, 3)] })).toBe("red|full");
    expect(go({ cs: [0, 4, 8, 12, 16], events: [buy(300_000)] })).toBe("red|other");
  });

  it("sees fights: kills, assists and deaths", () => {
    const cs = [0, 4, 12, 16, 24];
    for (const o of [{ killerId: 2, victimId: 9 }, { killerId: 9, victimId: 2 }, { killerId: 3, victimId: 9, assistingParticipantIds: [2] }]) {
      expect(go({ cs, events: [kill(140_000, o)] })).toBe("red|fight3");
    }
    expect(go({ cs, events: [kill(178_000)] })).toBe("red|fight6");
    expect(go({ cs, events: [kill(140_000, { killerId: 3, victimId: 9 })] })).toBe("red|full"); // not theirs; 24 at 4:00
    expect(go({ cs, events: [kill(140_000), buy(150_000)] })).toBe("red|fight3"); // whichever came first
    expect(go({ cs, events: [buy(150_000), kill(140_000)] })).toBe("red|fight3");
  });

  it("sees invades and starts in the enemy jungle", () => {
    expect(go({ cs: [0, 4, 8, 12, 16], pos: [BASE, RED, ENEMY, RED, RED] })).toBe("red|invade");
    expect(go({ cs: [0, 4, 8, 12, 16], pos: [BASE, RED, RED, ENEMY, RED] })).toBe("red|invade");
    expect(go({ level4: 172_000, pos: [BASE, RED, RED, ENEMY, RED] })).toBe("red|full"); // already done by then
    expect(go({ level4: 172_000, pos: [BASE, ENEMY, ENEMY, RED, RED] })).toBe("enemy|full");
  });

  it("doesn't guess", () => {
    expect(go({ cs: [0, 0, 4, 8, 12], pos: [BASE, BASE, RED, RED, RED] })).toBe("other|other");
    expect(go({ cs: [0] })).toBeNull();
    expect(go({ level4: 172_000, pos: [BASE, undefined, RED, RED, RED] })).toBe("other|full");
  });
});

describe("levelTimes", () => {
  const up = (timestamp: number, level: number, participantId = 2) => ({ type: "LEVEL_UP", timestamp, participantId, level });
  const t = (events: object[][]): TimelineDto => ({
    info: { participants: [{ participantId: 2, puuid: "me" }], frames: events.map((ev, i) => ({ timestamp: i * 60_000, participantFrames: {}, events: ev as any })) },
  });

  it("takes each level's first level-up, rounded to seconds, for this player only", () => {
    const tl = t([[up(1000, 1)], [up(100_400, 2), up(101_000, 2, 3)], [up(139_600, 3), up(139_700, 3), { type: "SKILL_LEVEL_UP", timestamp: 140_000, participantId: 2, level: 4 }], [up(190_000, 4), up(9_000_000, 19)]]);
    expect(levelTimes(tl, "me")).toEqual([[2, 100], [3, 140], [4, 190]]);
    expect(levelTimes(tl, "someone else")).toEqual([]);
  });

  it("adds up as [sum of seconds, games] per level", () => {
    const cell: Cell = { g: 0, w: 0, d: {} };
    addLevels(cell, [[2, 100], [3, 140]]);
    addLevels(cell, [[2, 110]]);
    addLevels(cell, []);
    expect(cell.d.lm).toEqual({ 2: [210, 2], 3: [140, 1] });
  });
});

describe("goldTimes", () => {
  const frame = (timestamp: number, gold?: number) => ({
    timestamp, events: [], participantFrames: { 2: { participantId: 2, jungleMinionsKilled: 0, minionsKilled: 0, ...(gold === undefined ? {} : { totalGold: gold }) } },
  });
  const t = (frames: object[]): TimelineDto => ({ info: { participants: [{ participantId: 2, puuid: "me" }], frames: frames as any } });

  it("takes this player's gold at each whole minute, 1 to GOLD_MINUTES", () => {
    const frames = [frame(0, 500), frame(60_020, 560), frame(120_050, 820), frame(180_000), frame(240_000, 1400),
      frame((GOLD_MINUTES + 1) * 60_000, 20000), frame(241_000, 9999)];
    expect(goldTimes(t(frames), "me")).toEqual([[1, 560], [2, 820], [4, 1400]]); // no gold at 3; minute 0 and past the last left out
    expect(goldTimes(t(frames), "someone else")).toEqual([]);
  });

  it("adds up as [sum of gold, games] per minute", () => {
    const cell: Cell = { g: 0, w: 0, d: {} };
    addGold(cell, [[1, 560], [2, 820]]);
    addGold(cell, [[1, 540]]);
    expect(cell.d.gm).toEqual({ 1: [1100, 2], 2: [820, 1] });
  });
});

describe("recallTimes", () => {
  const buy = (timestamp: number, participantId = 2) => ({ type: "ITEM_PURCHASED", timestamp, participantId, itemId: 1001 });
  const t = (events: object[]): TimelineDto => ({
    info: { participants: [{ participantId: 2, puuid: "me" }], frames: [{ timestamp: 0, participantFrames: {}, events: events as any }] },
  });

  it("counts each trip to the shop once, at its first purchase, after the starting items", () => {
    const events = [
      buy(5_000), buy(6_000), // starting items
      buy(215_400), buy(218_000), buy(259_000), // first shop 3:35; 259 s is 41 s after 218 s: same trip
      buy(200_000, 3), // someone else
      { type: "ITEM_SOLD", timestamp: 300_000, participantId: 2, itemId: 1001 },
      buy(470_600), // second shop 7:51 (211 s after the last purchase)
      buy(520_000), // 49 s later: a third trip
    ];
    expect(recallTimes(t(events), "me")).toEqual([[1, 215], [2, 471], [3, 520]]);
    expect(recallTimes(t(events), "someone else")).toEqual([]);
  });

  it("stops at RECALL_COUNT shops", () => {
    const events = Array.from({ length: RECALL_COUNT + 3 }, (_, i) => buy(120_000 + i * 100_000)).reverse(); // out of order
    const shops = recallTimes(t(events), "me");
    expect(shops).toHaveLength(RECALL_COUNT);
    expect(shops[0]).toEqual([1, 120]);
    expect(shops.at(-1)).toEqual([RECALL_COUNT, 120 + (RECALL_COUNT - 1) * 100]);
  });

  it("adds up as [sum of seconds, games] per shop", () => {
    const cell: Cell = { g: 0, w: 0, d: {} };
    addRecalls(cell, [[1, 215], [2, 471]]);
    addRecalls(cell, [[1, 205]]);
    expect(cell.d.rc).toEqual({ 1: [420, 2], 2: [471, 1] });
  });
});

describe("rateWindows", () => {
  const frame = (minute: number, gold: number, cs: number, dmg: number, cc: number) => ({
    timestamp: minute * 60_000 + 20, events: [],
    participantFrames: { 2: { participantId: 2, minionsKilled: cs, jungleMinionsKilled: 1, totalGold: gold, timeEnemySpentControlled: cc,
      damageStats: { totalDamageDoneToChampions: dmg, totalDamageTaken: dmg * 2 } } },
  });
  const t = (frames: object[]): TimelineDto => ({ info: { participants: [{ participantId: 2, puuid: "me" }], frames: frames as any } });

  it("takes what was gained in each whole 3-minute window, for windows the game finished", () => {
    const frames = [0, 1, 2, 3, 4, 5, 6, 7].map((m) => frame(m, 500 + m * 100, m * 5, m * 50, m * 1000));
    expect(rateWindows(t(frames), "me")).toEqual([
      ["g|0", 300], ["c|0", 15], ["d|0", 150], ["t|0", 300], ["x|0", 3000],
      ["g|3", 300], ["c|3", 15], ["d|3", 150], ["t|3", 300], ["x|3", 3000],
    ]); // 6-9 not reached: the game ended at 7
    expect(rateWindows(t(frames), "someone else")).toEqual([]);
  });

  it("adds up as [sum, games] per window", () => {
    const cell: Cell = { g: 0, w: 0, d: {} };
    addRates(cell, [["g|0", 300], ["g|3", 330]]);
    addRates(cell, [["g|0", 280]]);
    expect(cell.d.rt).toEqual({ "g|0": [580, 2], "g|3": [330, 1] });
  });
});
