import { describe, expect, it } from "vitest";
import { type TimelineDto, firstClear, startSide } from "../src/clear";

/** One jungler (participant 2, blue team): snapshots each minute plus events. */
function timeline(o: {
  level4?: number; cs?: number[]; lane?: number[]; pos?: { x: number; y: number };
  kills?: { timestamp: number; killerId?: number; victimId?: number; assistingParticipantIds?: number[] }[];
} = {}): TimelineDto {
  const cs = o.cs ?? [0, 4, 14, 26, 32];
  const at = o.level4 ?? 172_431;
  return {
    info: {
      participants: [{ participantId: 2, puuid: "me" }],
      frames: cs.map((n, i) => ({
        timestamp: i * 60_020,
        participantFrames: { 2: { participantId: 2, jungleMinionsKilled: n, minionsKilled: o.lane?.[i] ?? 0, position: i === 1 ? o.pos ?? { x: 7800, y: 4100 } : { x: 500, y: 500 } } },
        events: i === 4 ? [] : [
          ...(Math.floor(at / 60_020) === i ? [{ type: "LEVEL_UP", timestamp: at, participantId: 2, level: 4 }] : []),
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
