import { describe, expect, it } from "vitest";
import {
  type MatchDto, type ParticipantDto, type Row, applyRow, comparePatch, emptyMetrics, emptyTotals, extractMatch, lengthBucket, mergeTotals, parseDetail, patchOf, tiersFor,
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

  it("collects metrics, splits and bans", () => {
    const parts = Array.from({ length: 10 }, (_, i) =>
      participant(i, i === 0 ? { goldEarned: 12000, kills: 7, summoner1Id: 14, summoner2Id: 4, totalDamageTaken: 30000, firstBloodAssist: true,
        physicalDamageDealtToChampions: 12000, magicDamageDealtToChampions: 7000, trueDamageDealtToChampions: 1000,
        damageDealtToObjectives: 9000, damageDealtToBuildings: 4000, damageSelfMitigated: 15000,
        totalHealsOnTeammates: 300, totalDamageShieldedOnTeammates: 200, timeCCingOthers: 25,
        totalAllyJungleMinionsKilled: 8, totalEnemyJungleMinionsKilled: 4,
        challenges: { laneMinionsFirst10Minutes: 70, jungleCsBefore10Minutes: 4.0000002, scuttleCrabKills: 1 } }
        : i === 5 ? { challenges: { laneMinionsFirst10Minutes: 65, jungleCsBefore10Minutes: 0 } } : {}));
    const teams = [
      { teamId: 100, bans: [{ championId: 7 }, { championId: -1 }] },
      { teamId: 200, bans: [{ championId: 7 }, { championId: 9 }] },
    ];
    const r = extractMatch(match({ teams }, parts));
    if ("skip" in r) throw new Error(r.skip);
    expect(r.bans).toEqual([7, 9]); // counted once per match, "no ban" dropped
    expect(r.rows[0]).toMatchObject({ sub: 8300, spells: [4, 14], side: 100 });
    expect(r.rows[0].m).toEqual({
      m_games: 1, secs: 1800, kills: 7, deaths: 2, assists: 3, cs: 160, gold: 12000, dmg: 20000, taken: 30000, vision: 20,
      team_kills: 11, team_dmg: 100000, first_blood: 1, opp_games: 1, gold_diff: 2000,
      phys: 12000, magic: 7000, true_dmg: 1000, objectives: 9000, buildings: 4000, mitigated: 15000, ally_heal: 500, cc: 25,
      games10: 1, cs10: 74, jg10: 4, diff10_games: 1, cs10_diff: 9, own_jg: 8, enemy_jg: 4, scuttles: 1,
    });
    expect(r.rows[5].m).toMatchObject({ first_blood: 0, gold_diff: -2000, cs10: 65, cs10_diff: -9 });
    expect(r.rows[1].m).toMatchObject({ games10: 0, diff10_games: 0 }); // Riot left the early stats out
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
    const base: Omit<Row, "win" | "keystone" | "items" | "opp"> = {
      champ: 1, role: "TOP", sub: 8300, spells: [4, 14], side: 100, m: { ...emptyMetrics(), m_games: 1, secs: 1600, kills: 5 },
    };
    const a = emptyTotals();
    applyRow(a, { ...base, win: true, keystone: 8010, items: [3071], opp: 2 });
    applyRow(a, { ...base, side: 200, win: false, keystone: 8010, items: [3071, 3047], opp: 2 });
    expect(a).toMatchObject({ games: 2, wins: 1 });
    expect(a.detail.ks["8010"]).toEqual([2, 1]);
    expect(a.detail.it["3047"]).toEqual([1, 0]);
    expect(a.detail.vs["2"]).toEqual([2, 1]);

    const b = emptyTotals();
    applyRow(b, { ...base, win: true, keystone: 8437, items: [3071], opp: 3 });
    mergeTotals(a, b);
    expect(a).toMatchObject({ games: 3, wins: 2 });
    expect(a.detail.it["3071"]).toEqual([3, 2]);
    expect(a.detail.vs["3"]).toEqual([1, 1]);
    expect(a.detail.sp["4-14"]).toEqual([3, 2]);
    expect(a.detail.sub["8300"]).toEqual([3, 2]);
    expect(a.detail.len["25"]).toEqual([3, 2]);
    expect(a.detail.side).toEqual({ 100: [2, 2], 200: [1, 0] });
    expect(a.m).toMatchObject({ m_games: 3, secs: 4800, kills: 15, gold: 0 });
  });

  it("reads detail saved before the newer splits existed", () => {
    expect(parseDetail('{"ks":{"8010":[1,1]}}')).toEqual({ ks: { 8010: [1, 1] }, it: {}, vs: {}, sp: {}, sub: {}, len: {}, side: {}, clr: {},
      pg: {}, rn: {}, sh: {}, st: {}, path: {}, cmp: {}, bt: {}, jp: {}, mx: {}, lv: {}, km: {}, lm: {}, gm: {}, rc: {}, rt: {}, tm: {}, tk: {}, bs: {}, bx: {}, bl: {} });
    expect(parseDetail("not json").sp).toEqual({});
  });

  it("buckets game length", () => {
    expect([1499, 1500, 1800, 2099, 2100].map(lengthBucket)).toEqual([0, 25, 30, 30, 35]);
  });
});
