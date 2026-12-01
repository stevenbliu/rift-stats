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
    expect([0, 9, 10, 24, 25, 49, 50, 300].map((n) => group(n, 0))).toEqual([0, 0, 1, 1, 3, 3, 5, 5]);
    expect([group(9, 9), group(10, 5), group(10, 6), group(20, 11), group(25, 13), group(25, 14), group(100, 55)]).toEqual([0, 1, 2, 2, 3, 4, 6]);
    expect(groupOf({}, "nobody", 1)).toBe(0);
  });
  it("are chosen by the page's filter", () => {
    expect(groupsFor("all")).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect([groupsFor("g10"), groupsFor("g25"), groupsFor("g50")]).toEqual([[1, 2, 3, 4, 5, 6], [3, 4, 5, 6], [5, 6]]);
    expect([groupsFor("g10w"), groupsFor("g25w"), groupsFor("g50w")]).toEqual([[2, 4, 6], [4, 6], [6]]);
    expect([groupsFor("g11"), groupsFor("x"), groupsFor("")]).toEqual([null, null, null]);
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
