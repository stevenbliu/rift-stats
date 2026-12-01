// A minimal D1 over node:sqlite.
import type { DatabaseSync } from "node:sqlite";

export function d1(db: DatabaseSync): D1Database {
  const stmt = (sql: string, params: unknown[] = []): any => ({
    bind: (...p: unknown[]) => stmt(sql, p),
    all: async () => ({ results: db.prepare(sql).all(...(params as any[])) }),
    first: async () => db.prepare(sql).get(...(params as any[])) ?? null,
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(params as any[])).changes) } }),
    _exec: () => {
      const s = db.prepare(sql);
      return /^\s*select/i.test(sql)
        ? { results: s.all(...(params as any[])), meta: { changes: 0 } }
        : { results: [], meta: { changes: Number(s.run(...(params as any[])).changes) } };
    },
  });
  return {
    prepare: (sql: string) => stmt(sql),
    batch: async (stmts: any[]) => {
      db.exec("BEGIN");
      try {
        const out = stmts.map((s) => s._exec());
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  } as unknown as D1Database;
}
