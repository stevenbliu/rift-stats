// Fake player data so the site works before you have a Riot API key.
import type { CompactMatch } from "./stats";

// [championId, role, typical items]
const POOL: [number, string, number[]][] = [
  [103, "MIDDLE", [6655, 3020, 4645, 3089, 3157]], // Ahri
  [238, "MIDDLE", [6692, 3158, 3142, 6694, 3814]], // Zed
  [517, "MIDDLE", [6653, 3020, 3157, 3089, 4645]], // Sylas
  [64, "JUNGLE", [6692, 3047, 3071, 6333, 3026]], // Lee Sin
  [222, "BOTTOM", [6672, 3006, 3031, 3085, 3036]], // Jinx
  [145, "BOTTOM", [3124, 3006, 3115, 3091, 3153]], // Kai'Sa
  [412, "UTILITY", [3190, 3117, 3109, 2065, 3050]], // Thresh
  [266, "TOP", [6630, 3047, 3071, 6333, 3053]], // Aatrox
];
const TEAMMATES = [24, 86, 11, 76, 498, 89, 122, 61, 81, 25, 432, 157];
const ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];

function rng(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
    return ((h >>> 0) % 100000) / 100000;
  };
}

export function sampleProfile(name: string, tag: string, platform: string) {
  const r = rng(`${name}#${tag}`.toLowerCase());
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const me = `sample-${name}-${tag}`;
  const now = Date.now();
  const mains = [pick(POOL), pick(POOL), pick(POOL)];
  const tiers = ["GOLD", "PLATINUM", "EMERALD", "DIAMOND"];

  const matches: CompactMatch[] = Array.from({ length: 10 }, (_, i) => {
    const [champ, role, items] = mains[Math.floor(r() * 3)];
    const win = r() > 0.47;
    const duration = 1200 + Math.floor(r() * 1100);
    const myTeam = r() > 0.5 ? 100 : 200;
    const parts: CompactMatch["parts"] = ROLES.flatMap((rl, idx) =>
      [100, 200].map((team) => {
        const mine = team === myTeam && rl === role;
        const c = mine ? champ : TEAMMATES[(idx * 2 + (team === 100 ? 0 : 1) + i) % TEAMMATES.length];
        const its = mine ? items.slice(0, 3 + Math.floor(r() * 3)) : [3047, 6692, 3071].slice(0, 1 + Math.floor(r() * 3));
        const slots = [...its, 0, 0, 0, 0, 0, 0].slice(0, 6);
        return {
          puuid: mine ? me : `sample-${i}-${team}-${rl}`,
          name: mine ? name : `Player${Math.floor(r() * 9000 + 1000)}`,
          tag: mine ? tag : "NA1",
          champ: c,
          role: rl,
          team,
          win: team === myTeam ? win : !win,
          k: Math.floor(r() * 12), d: Math.floor(r() * 9), a: Math.floor(r() * 14),
          cs: rl === "UTILITY" ? Math.floor(r() * 50) : Math.floor((duration / 60) * (5 + r() * 4)),
          gold: 7000 + Math.floor(r() * 9000),
          dmg: 8000 + Math.floor(r() * 30000),
          vision: Math.floor(10 + r() * 50),
          level: 12 + Math.floor(r() * 6),
          items: [...slots, 3340],
          keystone: [8112, 8010, 8021, 8005, 8439, 8214][Math.floor(r() * 6)],
          sub: [8000, 8100, 8200, 8300, 8400][Math.floor(r() * 5)],
          spells: [4, rl === "JUNGLE" ? 11 : 14] as [number, number],
        };
      }),
    );
    return {
      id: `SAMPLE_${i}`,
      queue: i % 4 === 3 ? 440 : 420,
      start: now - (i + 1) * (3 + r() * 20) * 3600_000,
      duration,
      patch: null,
      parts,
    };
  });

  const wins = 40 + Math.floor(r() * 80);
  return {
    sample: true,
    platform,
    account: { puuid: me, name, tag },
    ranks: [
      { queue: "RANKED_SOLO_5x5", tier: pick(tiers), rank: pick(["I", "II", "III", "IV"]), lp: Math.floor(r() * 100), wins, losses: wins - 10 + Math.floor(r() * 20) },
    ],
    matches,
  };
}
