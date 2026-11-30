-- Batched Master+ stats per server. New tables; the original ones are left as they were and no longer used,
-- apart from meta and lookup_cache.
-- The crawler adds matches up in memory and saves a server's totals every FLUSH_MINUTES, so rows are coarse:
-- a save costs one write per champion played, however many matches it covers.
-- WITHOUT ROWID avoids a second index per table, which D1 would bill as an extra row write each time.

-- data: { "TOP|CHALLENGER": { g: games, w: wins, m: [METRICS...], d: { split: { key: [games, wins] } } }, ... }
-- m is missing for games collected before metrics existed.
CREATE TABLE champ_data (
  patch    TEXT NOT NULL,
  champ    INTEGER NOT NULL,
  platform TEXT NOT NULL,
  data     TEXT NOT NULL,
  PRIMARY KEY (patch, champ, platform)
) WITHOUT ROWID;

-- Everything the champion list needs, in one row per server and patch.
-- data: { cells: { "266|TOP|CHALLENGER": [games, wins, METRICS...] }, totals: { CHALLENGER: { matches, banMatches, bans } } }
CREATE TABLE summaries (
  patch    TEXT NOT NULL,
  platform TEXT NOT NULL,
  matches  INTEGER NOT NULL DEFAULT 0,
  data     TEXT NOT NULL,
  PRIMARY KEY (patch, platform)
) WITHOUT ROWID;

-- The crawler's progress on each server: ladder, match queue and recently counted match ids.
-- Saved in the same transaction as the totals, so a restart can neither lose nor double-count a match.
CREATE TABLE crawl_state (
  platform      TEXT PRIMARY KEY,
  data          TEXT NOT NULL,
  players       INTEGER NOT NULL DEFAULT 0,
  queued        INTEGER NOT NULL DEFAULT 0,
  saved_at      INTEGER NOT NULL DEFAULT 0,
  last_match_at INTEGER
) WITHOUT ROWID;

-- Carry over the Master+ games collected so far (all from NA).
INSERT INTO champ_data (patch, champ, platform, data)
  SELECT patch, champ, 'na1', json_group_object(role || '|' || tier, json_object('g', games, 'w', wins, 'd', json(detail)))
  FROM champ_stats WHERE tier IN ('MASTER', 'GRANDMASTER', 'CHALLENGER') GROUP BY patch, champ;

INSERT INTO summaries (patch, platform, matches, data)
  SELECT t.patch, 'na1', SUM(t.matches), json_object(
    'cells', (SELECT json_group_object(c.champ || '|' || c.role || '|' || c.tier, json_array(c.games, c.wins))
              FROM champ_stats c WHERE c.patch = t.patch AND c.tier IN ('MASTER', 'GRANDMASTER', 'CHALLENGER')),
    'totals', json_group_object(t.tier, json_object('matches', t.matches)))
  FROM patch_totals t WHERE t.tier IN ('MASTER', 'GRANDMASTER', 'CHALLENGER') GROUP BY t.patch;
