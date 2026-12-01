import { describe, expect, it } from "vitest";
import { type Packed, addToPacked, decodePacked, emptyPacked, encodePacked, readPacked, trimPacked } from "../src/pack";
import { type Cell, type ChampData, METRICS, emptyTotals, mergeTotals, totalsOf } from "../src/stats";

const TIERS = ["MASTER", "GRANDMASTER", "CHALLENGER"];
const SERVERS = ["kr", "euw1", "na1"];

let seed = 7;
const rand = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;

function cell(): Cell {
  const g = 1 + rand(50);
  const pair = (): [number, number] => [g, rand(g + 1)];
  const path: Record<string, [number, number]> = {};
  for (let i = 0; i < 5; i++) {
    const items = Array.from({ length: 1 + rand(4) }, () => 3000 + rand(4));
    items.forEach((_, n) => (path[`${8000 + rand(1)}|${items.slice(0, n + 1).join(">")}`] = pair()));
  }
  return {
    g, w: rand(g + 1), m: METRICS.map(() => rand(1000) - 100),
    d: { ks: { 8000: pair(), [8001 + rand(3)]: pair() }, vs: { [rand(5)]: pair() }, sp: { "4-14": pair() }, lv: { "1Q": pair() }, path },
  };
}
const champ = (): ChampData => Object.fromEntries(["TOP", "JUNGLE"].flatMap((r) => TIERS.filter(() => rand(4)).map((t) => [`${r}|${t}`, cell()])));

/** What the old layout answered: add up the matching cells of each server's row. */
function plain(rows: [string, ChampData][], wanted: (p: string, t: string) => boolean) {
  const out: Record<string, ReturnType<typeof emptyTotals>> = {};
  for (const [platform, data] of rows) for (const [key, c] of Object.entries(data)) {
    const [role, tier] = key.split("|");
    if (wanted(platform, tier)) out[role] = mergeTotals(out[role] ?? emptyTotals(), totalsOf(c));
  }
  return out;
}
const read = (p: Packed, wanted: (p: string, t: string) => boolean) =>
  Object.fromEntries(Object.entries(readPacked(p, wanted)).map(([r, c]) => [r, totalsOf(c)]));
const filters = ["all", ...SERVERS, "vn2"].flatMap((s) => [TIERS, TIERS.slice(1), ...TIERS.map((t) => [t]), ["GOLD"]]
  .map((tiers) => (p: string, t: string) => (s === "all" || s === p) && tiers.includes(t)));

describe("packed champions", () => {
  it("answers every server and rank filter like separate rows did, before and after saving", async () => {
    for (let n = 0; n < 10; n++) {
      const rows = SERVERS.map((s): [string, ChampData] => [s, champ()]);
      const p = emptyPacked();
      for (const [s, data] of rows) addToPacked(p, s, data);
      const saved = await decodePacked(await encodePacked(p));
      for (const f of filters) {
        expect(read(p, f)).toEqual(plain(rows, f));
        expect(read(saved, f)).toEqual(plain(rows, f));
      }
    }
  });

  it("adds new games to what was saved", async () => {
    let p = emptyPacked();
    const rows: [string, ChampData][] = [];
    for (let save = 0; save < 5; save++) {
      for (const s of SERVERS) {
        const data = champ();
        rows.push([s, data]);
        addToPacked(p, s, data);
      }
      p = await decodePacked(await encodePacked(p));
    }
    for (const f of filters) expect(read(p, f)).toEqual(plain(rows, f));
  });

  it("reads games from before metrics existed", async () => {
    const p = addToPacked(emptyPacked(), "na1", { "TOP|MASTER": { g: 4, w: 1, d: { ks: { 8010: [4, 1] } } } });
    addToPacked(p, "na1", { "TOP|MASTER": { g: 1, w: 1, m: [1, 1700], d: {} } });
    const r = readPacked(await decodePacked(await encodePacked(p)), () => true);
    expect(r.TOP).toMatchObject({ g: 5, w: 2, m: [1, 1700], d: { ks: { 8010: [4, 1] } } });
  });

  it("stores shared path beginnings once", async () => {
    const p = addToPacked(emptyPacked(), "na1", { "TOP|MASTER": { g: 2, w: 1, d: { path: { "8010|1": [2, 1], "8010|1>2": [1, 1], "8010|1>3": [1, 0], "0|9>8": [1, 1] } } } });
    const json = await new Response(new Blob([Uint8Array.from(atob(await encodePacked(p)), (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream("gzip"))).json() as any;
    expect(json.roles.TOP.d.path).toEqual({ 8010: [[], 1, [[0, 2, 1], 2, [[0, 1, 1]], 3, [[0, 1, 0]]]], 0: [[], 9, [[], 8, [[0, 1, 1]]]] });
    expect((await decodePacked(await encodePacked(p))).roles).toEqual(p.roles);
  });
});

describe("trimming", () => {
  const paths = (n: number, games: number, item: number) =>
    Object.fromEntries(Array.from({ length: n }, (_, i): [string, [number, number]] => [`8010|${item + i}`, [games, 1]]));
  const one = (path: Record<string, [number, number]>): ChampData => ({ "TOP|MASTER": { g: 1, w: 1, d: { path } } });

  it("keeps a small server's paths next to a big server's", () => {
    const p = emptyPacked();
    addToPacked(p, "kr", one(paths(600, 50, 10_000)));
    addToPacked(p, "br1", one({ ...paths(30, 1, 50_000), "8010|10599": [1, 1] }));
    trimPacked(p);
    const br = readPacked(p, (s) => s === "br1").TOP.d.path!;
    expect(Object.keys(br)).toHaveLength(31);
    const kr = readPacked(p, (s) => s === "kr").TOP.d.path!;
    expect(Object.keys(kr)).toHaveLength(401); // its own 400, and the one br1 plays too
    expect(kr["8010|10599"]).toEqual([50, 1]); // kept whole
  });

  it("drops the rarest first and leaves no gaps", () => {
    const path: Record<string, [number, number]> = { "8010|1": [900, 1] };
    for (let i = 0; i < 500; i++) {
      path[`8010|1>${i + 2}`] = [1 + (i % 7), 1];
      path[`8010|1>${i + 2}>1000`] = [1 + (i % 7), 1];
    }
    const p = trimPacked(addToPacked(emptyPacked(), "kr", one(path)));
    const kept = Object.keys(p.roles.TOP.d.path);
    expect(kept).toHaveLength(400);
    for (const k of kept) if (k.includes(">")) expect(kept).toContain(k.slice(0, k.lastIndexOf(">")));
    expect(kept.some((k) => path[k][0] === 1)).toBe(false);
  });

  it("limits rune pages and starting items, and nothing else", () => {
    const many = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i): [string, [number, number]] => [`k${i}`, [i, 0]]));
    const p = trimPacked(addToPacked(emptyPacked(), "kr", { "TOP|MASTER": { g: 1, w: 1, d: { pg: many(100), st: many(100), vs: many(100) } } }));
    const size = (k: string) => Object.keys(p.roles.TOP.d[k]).length;
    expect([size("pg"), size("st"), size("vs")]).toEqual([40, 20, 100]);
  });

  it("keeps good players' builds when there are too many", () => {
    const pages = (from: number, n: number, games: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${from + i}`, [games, 0] as [number, number]]));
    const p = emptyPacked();
    addToPacked(p, "kr", { "TOP|MASTER": { g: 1, w: 0, d: { pg: pages(0, 50, 20) } }, "TOP|MASTER:4": { g: 1, w: 0, d: { pg: pages(100, 2, 1) } } });
    const kept = Object.keys(trimPacked(p).roles.TOP.d.pg);
    expect(kept).toHaveLength(42); // 40 in all of Master, and these two
    expect(kept).toEqual(expect.arrayContaining(["p100", "p101"]));
  });
});
