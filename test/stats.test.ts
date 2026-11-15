import { describe, expect, it } from "vitest";
import {
  type MatchDto, type ParticipantDto, applyRow, comparePatch, emptyTotals, extractMatch, mergeTotals, patchOf, tiersFor,
} from "../src/stats";

const ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];

function participant(i: number, over: Partial<ParticipantDto> = {}): ParticipantDto {
  const team = i < 5 ? 100 : 200;
  return {
    puuid: `p${i}`, championId: 100 + i, teamId: team, teamPosition: ROLES[i % 5], win: team === 100,
    kills: 1, deaths: 2, assists: 3, totalMinionsKilled: 150, neutralMinionsKilled: 10, goldEarned: 10000,
    totalDamageDealtToChampions: 20000, visionScore: 20, champLevel: 15, summoner1Id: 4, summoner2Id: 14,
    item0: 3031, item1: 3006, item2: 0, item3: 3031, item4: 0, item5: 0, item6: 3340,
    perks: { styles: [{ style: 8000, selections: [{ perk: 8008 }] }, { style: 8300 }] },
    ...over,
  };
}

function match(over: Partial<MatchDto["info"]> = {}, parts = Array.from({ length: 10 }, (_, i) => participant(i))): MatchDto {
  return {
    metadata: { matchId: "NA1_1", participants: parts.map((p) => p.puuid) },
    info: { queueId: 420, gameVersion: "15.22.712.3412", gameDuration: 1800, participants: parts, ...over },
  };
}

describe("tiersFor", () => {
  it("expands plus groups", () => {
    expect(tiersFor("emerald_plus")).toEqual(["EMERALD", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"]);
    expect(tiersFor("gold")).toEqual(["GOLD"]);
    expect(tiersFor("all")).toHaveLength(10);
    expect(tiersFor("wood")).toBeNull();
  });
});

describe("patches", () => {
  it("parses and compares numerically", () => {
    expect(patchOf("15.9.1.2")).toBe("15.9");
    expect(patchOf("garbage")).toBeNull();
    expect(comparePatch("15.10", "15.9")).toBeGreaterThan(0);
    expect(comparePatch("16.1", "15.24")).toBeGreaterThan(0);
  });
});

describe("extractMatch", () => {
  it("makes one row per participant with lane opponent, keystone and unique items", () => {
    const r = extractMatch(match());
    if ("skip" in r) throw new Error(r.skip);
    expect(r.patch).toBe("15.22");
    expect(r.rows).toHaveLength(10);
    const top = r.rows[0];
    expect(top).toMatchObject({ champ: 100, role: "TOP", win: true, keystone: 8008, opp: 105 });
    expect(top.items).toEqual([3031, 3006]); // duplicate removed, trinket excluded
  });

  it("skips other queues and remakes", () => {
    expect(extractMatch(match({ queueId: 450 }))).toEqual({ skip: "queue" });
    expect(extractMatch(match({ gameDuration: 200 }))).toEqual({ skip: "remake" });
    const parts = Array.from({ length: 10 }, (_, i) => participant(i, { gameEndedInEarlySurrender: i === 3 }));
    expect(extractMatch(match({}, parts))).toEqual({ skip: "remake" });
  });

  it("drops participants without a position", () => {
    const parts = Array.from({ length: 10 }, (_, i) => participant(i, i === 0 ? { teamPosition: "" } : {}));
    const r = extractMatch(match({}, parts));
    if ("skip" in r) throw new Error(r.skip);
    expect(r.rows).toHaveLength(9);
    expect(r.rows.find((x) => x.champ === 105)?.opp).toBeNull();
  });
});

describe("totals", () => {
  it("accumulates and merges", () => {
    const a = emptyTotals();
    applyRow(a, { champ: 1, role: "TOP", win: true, keystone: 8010, items: [3071], opp: 2 });
    applyRow(a, { champ: 1, role: "TOP", win: false, keystone: 8010, items: [3071, 3047], opp: 2 });
    expect(a).toMatchObject({ games: 2, wins: 1 });
    expect(a.detail.ks["8010"]).toEqual([2, 1]);
    expect(a.detail.it["3047"]).toEqual([1, 0]);
    expect(a.detail.vs["2"]).toEqual([2, 1]);

    const b = emptyTotals();
    applyRow(b, { champ: 1, role: "TOP", win: true, keystone: 8437, items: [3071], opp: 3 });
    mergeTotals(a, b);
    expect(a).toMatchObject({ games: 3, wins: 2 });
    expect(a.detail.it["3071"]).toEqual([3, 2]);
    expect(a.detail.vs["3"]).toEqual([1, 1]);
  });
});
