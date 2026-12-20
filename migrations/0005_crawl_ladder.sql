-- Each server's ladder (Diamond I and above, with game counts), apart from crawl_state so it has its own ~2 MB a value:
-- with Diamond I it no longer fit next to the queue and recent match ids. JSON array, see Ranked in src/crawler.ts.
-- Saved in the same transaction as crawl_state. A server without a row here reads the ladder from crawl_state.data.
CREATE TABLE crawl_ladder (
  platform TEXT PRIMARY KEY,
  data     TEXT NOT NULL
) WITHOUT ROWID;
