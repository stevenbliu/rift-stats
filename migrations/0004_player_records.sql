-- How the ladder's players have done on each champion, one row per server: gzip-compressed JSON as base64, see src/players.ts.
-- Saved in the same transaction as the totals, so a game is never counted in one and not the other.
CREATE TABLE player_records (
  platform TEXT PRIMARY KEY,
  data     TEXT NOT NULL
) WITHOUT ROWID;
