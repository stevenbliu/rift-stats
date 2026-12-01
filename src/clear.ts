// Jungle first-clear times from match timelines. Pure functions, no I/O.
//
// Riot doesn't record when a camp dies. It does timestamp level-ups to the millisecond, and a full clear ends at
// level 4. The once-a-minute snapshot after that has to confirm it was a full clear and nothing else.

export interface TimelineDto {
  info: {
    participants?: { participantId: number; puuid: string }[];
    frames: {
      timestamp: number;
      participantFrames: Record<string, {
        participantId: number;
        jungleMinionsKilled: number;
        minionsKilled: number;
        position?: { x: number; y: number };
      }>;
      events: {
        type: string;
        timestamp: number;
        participantId?: number;
        level?: number;
        killerId?: number;
        victimId?: number;
        assistingParticipantIds?: number[];
        itemId?: number;
        beforeId?: number;
        afterId?: number;
        skillSlot?: number;
        levelUpType?: string;
      }[];
    }[];
  };
}

export type Start = "red" | "blue" | "other";
export interface Clear { sec: number; start: Start }

const FULL_CLEAR_CS = 24; // six camps, 4 CS each
const LATEST_MS = 240_000;
const EARLIEST_MS = 100_000; // sooner than any real clear
const NEAR = 2_200; // map units from a camp; the map is about 14,800 wide

// Approximate camp positions on Summoner's Rift: [team whose jungle it is, buff side, x, y].
const CAMPS: [number, "red" | "blue", number, number][] = [
  [100, "blue", 3820, 7900], [100, "blue", 2110, 8450], [100, "blue", 3780, 6440],
  [100, "red", 7770, 4020], [100, "red", 6940, 5420], [100, "red", 8480, 2700],
  [200, "blue", 11130, 6990], [200, "blue", 12700, 6440], [200, "blue", 11010, 8390],
  [200, "red", 7070, 10840], [200, "red", 7990, 9470], [200, "red", 6320, 12150],
];

/** Which half of their own jungle a player was in at the one-minute snapshot. */
export function startSide(pos: { x: number; y: number } | undefined, team: number): Start {
  if (!pos) return "other";
  let best: (typeof CAMPS)[number] | null = null;
  let bestDist = NEAR;
  for (const c of CAMPS) {
    const d = Math.hypot(pos.x - c[2], pos.y - c[3]);
    if (d < bestDist) { best = c; bestDist = d; }
  }
  return best && best[0] === team ? best[1] : "other"; // in the enemy jungle, or not near a camp
}

/** A jungler's clean full clear, or null if they didn't do one. sec is whole seconds on the game clock. */
export function firstClear(t: TimelineDto, puuid: string, team: number): Clear | null {
  const id = t.info.participants?.find((p) => p.puuid === puuid)?.participantId;
  if (!id) return null;
  const events = t.info.frames.flatMap((f) => f.events ?? []);
  const at = events.find((e) => e.type === "LEVEL_UP" && e.participantId === id && e.level === 4)?.timestamp;
  if (at === undefined || at < EARLIEST_MS || at > LATEST_MS) return null;

  // A kill, assist or death before level 4 means XP from elsewhere or an interrupted clear.
  const fought = events.some(
    (e) => e.type === "CHAMPION_KILL" && e.timestamp <= at &&
      (e.killerId === id || e.victimId === id || e.assistingParticipantIds?.includes(id)),
  );
  if (fought) return null;

  const next = t.info.frames.find((f) => f.timestamp >= at)?.participantFrames[String(id)];
  if (!next || next.jungleMinionsKilled < FULL_CLEAR_CS || next.minionsKilled > 0) return null;

  const minute = t.info.frames.find((f) => f.timestamp >= 59_000 && f.timestamp < 90_000)?.participantFrames[String(id)];
  return { sec: Math.floor(at / 1000), start: startSide(minute?.position, team) };
}
