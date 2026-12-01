// One-time move from champ_data (a row per server) to champ_packed (a row for all servers). Runs in the crawler, a few
// champions per tick, before it crawls anything. The previous version may still save meanwhile: every save of
// champ_data also moves that server's saved_at, so the last step only succeeds if none moved, and otherwise starts over.

import { getMeta } from "./db";
import { addToPacked, emptyPacked, encodePacked } from "./pack";
import type { ChampData } from "./stats";

export const LAYOUT_KEY = "champ_layout";
const CHAMPS_PER_STEP = 30;
const CHUNK_CHARS = 700_000; // per SQL parameter, well under D1's 2 MB

/** Whether champ_packed is complete. Until then pages still read champ_data. */
export const converted = async (db: D1Database) => (await getMeta(db, LAYOUT_KEY)) !== null;

/** Statements that save one patch's champions. */
export function savePacked(db: D1Database, patch: string, rows: [champ: number, data: string][]): D1PreparedStatement[] {
  const chunks: [number, string][][] = [];
  let size = Infinity;
  for (const row of rows) {
    if (size + row[1].length > CHUNK_CHARS) {
      chunks.push([]);
      size = 0;
    }
    chunks[chunks.length - 1].push(row);
    size += row[1].length;
  }
  return chunks.map((chunk) =>
    db.prepare(
      `INSERT INTO champ_packed (patch, champ, data)
       SELECT ?, json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?) WHERE true
       ON CONFLICT(patch, champ) DO UPDATE SET data = excluded.data`,
    ).bind(patch, JSON.stringify(chunk)));
}

/** SQL for when each server was last saved, as one string. */
const SAVED_AT = `(SELECT COALESCE(group_concat(platform || saved_at), '')
  FROM (SELECT platform, saved_at FROM crawl_state ORDER BY platform))`;

export class Converter {
  private todo: { patch: string; champ: number }[] = [];
  private savedAt: string | null = null; // SAVED_AT when this attempt started

  constructor(private db: D1Database) {}

  /** Convert some champions. True once everything is converted. */
  async step(): Promise<boolean> {
    const db = this.db;
    if (await converted(db)) return true;
    if (this.savedAt === null) {
      this.savedAt = (await db.prepare(`SELECT ${SAVED_AT} AS v`).first<{ v: string }>())!.v;
      this.todo = (await db.prepare("SELECT DISTINCT patch, champ FROM champ_data").all<{ patch: string; champ: number }>()).results;
    }
    if (this.todo.length) {
      const patch = this.todo[0].patch;
      const champs = this.todo.filter((x) => x.patch === patch).slice(0, CHAMPS_PER_STEP).map((x) => x.champ);
      const { results } = await db
        .prepare(
          `SELECT champ, platform, data FROM champ_data
           WHERE patch = ? AND champ IN (SELECT value FROM json_each(?)) ORDER BY champ, platform`,
        )
        .bind(patch, JSON.stringify(champs))
        .all<{ champ: number; platform: string; data: string }>();
      const rows: [number, string][] = [];
      for (const champ of champs) {
        const packed = emptyPacked();
        for (const r of results) if (r.champ === champ) addToPacked(packed, r.platform, JSON.parse(r.data) as ChampData);
        rows.push([champ, await encodePacked(packed)]);
      }
      await db.batch(savePacked(db, patch, rows));
      this.todo = this.todo.filter((x) => x.patch !== patch || !champs.includes(x.champ));
      if (this.todo.length) return false;
    }
    await db.prepare(`INSERT INTO meta (key, value) SELECT ?, 'packed' WHERE ${SAVED_AT} = ? ON CONFLICT(key) DO NOTHING`)
      .bind(LAYOUT_KEY, this.savedAt).run();
    this.savedAt = null;
    return converted(db);
  }
}
