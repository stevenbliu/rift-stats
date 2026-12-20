import { describe, expect, it } from "vitest";
import { type Records, addGame, forget, groupOf, groupsFor, tierKey, tierParts } from "../src/players";

const play = (r: Records, games: number, wins: number, champ = 1, day = 100) => {
  for (let i = 0; i < games; i++) addGame(r, "someone-with-a-long-id", champ, i < wins, day);
};
const group = (games: number, wins: number) => {
  const r: Records = {};
  play(r, 3, 3, 2); // another champion doesn't count
  play(r, games, wins);
  return groupOf(r, "someone-with-a-long-id", 1);
};

describe("player groups", () => {
  it("follow games and wins on the champion", () => {
    // 10 + 4 * (step of 5, 10, 25, 50, 100 reached - 1) + how many of 50%, 55%, 60% wins reached
    expect([0, 4, 5, 9, 10, 24, 25, 49, 50, 99, 100, 300].map((n) => group(n, 0))).toEqual([0, 0, 10, 10, 14, 14, 18, 18, 22, 22, 26, 26]);
    expect([group(4, 4), group(9, 9), group(10, 5), group(20, 11), group(10, 6), group(100, 55)]).toEqual([0, 13, 15, 16, 17, 28]);
    expect(groupOf({}, "nobody", 1)).toBe(0);
  });
  it("are chosen by the page's filter", () => {
    expect(groupsFor("all")!.length).toBe(27);
    // The older groups (1 to 6) count wherever all their players qualify, so the old filters lose nothing.
    expect(groupsFor("g25")!.filter((g) => g < 10)).toEqual([3, 4, 5, 6]);
    expect(groupsFor("g10w")).toEqual(groupsFor("g10w55"));
    expect(groupsFor("g10w55")!.filter((g) => g < 10)).toEqual([2, 4, 6]);
    expect(groupsFor("g100")!.filter((g) => g < 10)).toEqual([]);
    expect(groupsFor("g5w60")!.filter((g) => g < 10)).toEqual([]);
    // 25+ games at 50%+: steps 25, 50, 100, bands 50%, 55%, 60%.
    expect(groupsFor("g25w50")).toEqual([4, 6, 19, 20, 21, 23, 24, 25, 27, 28, 29]);
    expect([groupsFor("g11"), groupsFor("g10w70"), groupsFor("x"), groupsFor("")]).toEqual([null, null, null, null]);
  });
  it("are kept with the rank", () => {
    expect([tierKey("MASTER", 0), tierKey("MASTER", 4)]).toEqual(["MASTER", "MASTER:4"]);
    expect([tierParts("MASTER"), tierParts("MASTER:4")]).toEqual([["MASTER", 0], ["MASTER", 4]]);
  });
  it("are forgotten after 60 days without a game", () => {
    const r: Records = {};
    play(r, 10, 5, 1, 100);
    forget(r, 160);
    expect(Object.keys(r)).toHaveLength(1);
    forget(r, 161);
    expect(r).toEqual({});
  });
});
