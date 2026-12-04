// InvadeOrNot's combos: real champions, known keys, no ultimate before level 6 (except form swappers).
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-ignore plain JavaScript
import { COMBOS, FORMS, comboSteps } from "../public/combos.js";

describe("jungle combos", () => {
  const entries = Object.entries(COMBOS) as [string, [string, string]][];

  it("covers the most played junglers", () => {
    expect(entries.length).toBeGreaterThanOrEqual(40);
    for (const id of ["LeeSin", "JarvanIV", "Graves", "Hecarim", "Viego", "Khazix", "MonkeyKing", "Belveth", "Udyr", "Taliyah", "Zaahen"]) expect(COMBOS[id]).toBeTruthy();
  });

  it("names real champions and only known keys", () => {
    for (const [id, pair] of entries) {
      expect(existsSync(`public/data/champions/${id}.json`), id).toBe(true);
      for (const c of pair) expect(c, id).toMatch(/^(Q|W|E|R|AA|EAA)( (Q|W|E|R|AA|EAA))*$/);
    }
  });

  it("keeps R out before level 6 unless R swaps form", () => {
    for (const [id, [pre]] of entries) if (!FORMS.has(id)) expect(pre.split(" "), id).not.toContain("R");
  });

  it("reads recasts and empowered attacks", () => {
    expect(comboSteps("Q Q EAA AA")).toEqual([
      { key: "Q", empowered: false, recast: false },
      { key: "Q", empowered: false, recast: true },
      { key: "AA", empowered: true, recast: false },
      { key: "AA", empowered: false, recast: false },
    ]);
  });
});
