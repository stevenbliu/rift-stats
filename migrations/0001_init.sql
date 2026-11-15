-- Small key/value store for crawler state (backoff, seed cursors, latest patch).
CREATE TABLE meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Players the crawler pulls match lists from. tier = the ladder page they were seeded from.
CREATE TABLE players (
  puuid        TEXT PRIMARY KEY,
  tier         TEXT NOT NULL,
  last_crawled INTEGER NOT NULL DEFAULT 0,
  added_at     INTEGER NOT NULL
);
CREATE INDEX players_by_tier ON players (tier, last_crawled);

-- Match ids waiting to be fetched.
CREATE TABLE pending_matches (
  match_id TEXT PRIMARY KEY,
  tier     TEXT NOT NULL,
  added_at INTEGER NOT NULL
);
CREATE INDEX pending_by_age ON pending_matches (added_at);

-- Every match id ever processed (dedupe). patch is NULL for skipped matches (remakes, other queues).
CREATE TABLE matches (
  match_id    TEXT PRIMARY KEY,
  patch       TEXT,
  tier        TEXT,
  ingested_at INTEGER NOT NULL
);

-- Matches counted per patch and tier, for pick rates.
CREATE TABLE patch_totals (
  patch   TEXT NOT NULL,
  tier    TEXT NOT NULL,
  matches INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (patch, tier)
);

-- Running totals per champion and role. detail is JSON:
--   { "ks": {keystoneId: [games, wins]}, "it": {itemId: [games, wins]}, "vs": {laneOpponentChampId: [games, wins]} }
CREATE TABLE champ_stats (
  patch  TEXT NOT NULL,
  tier   TEXT NOT NULL,
  champ  INTEGER NOT NULL,
  role   TEXT NOT NULL,
  games  INTEGER NOT NULL DEFAULT 0,
  wins   INTEGER NOT NULL DEFAULT 0,
  detail TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (patch, tier, champ, role)
);

-- Response cache for player lookups, compact matches and stats pages.
CREATE TABLE lookup_cache (
  key     TEXT PRIMARY KEY,
  value   TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX lookup_cache_expires ON lookup_cache (expires);
