export async function getMeta(db: D1Database, key: string): Promise<string | null> {
  const row = await db.prepare("SELECT value FROM meta WHERE key = ?").bind(key).first<{ value: string }>();
  return row?.value ?? null;
}

export async function setMeta(db: D1Database, key: string, value: string) {
  await db
    .prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(key, value)
    .run();
}

/** Read-through cache in D1. Cloudflare's edge Cache API is a no-op on *.workers.dev, so this works everywhere. */
export async function cached<T>(db: D1Database, key: string, ttlSec: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const row = await db
    .prepare("SELECT value, expires FROM lookup_cache WHERE key = ?")
    .bind(key)
    .first<{ value: string; expires: number }>();
  if (row && row.expires > now) return JSON.parse(row.value) as T;
  const value = await load();
  await db
    .prepare(
      `INSERT INTO lookup_cache (key, value, expires) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires = excluded.expires`,
    )
    .bind(key, JSON.stringify(value), now + ttlSec * 1000)
    .run();
  return value;
}
