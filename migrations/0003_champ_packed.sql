-- One row per patch and champion, covering every server and rank. data is gzip-compressed JSON as base64, see src/pack.ts.
-- The crawler fills it from champ_data the first time it runs (src/convert.ts), since SQL can't compress.
-- champ_data stays as it was and is no longer read once meta 'champ_layout' is set.
CREATE TABLE champ_packed (
  patch TEXT NOT NULL,
  champ INTEGER NOT NULL,
  data  TEXT NOT NULL,
  PRIMARY KEY (patch, champ)
) WITHOUT ROWID;

-- Until champ_layout is set the previous version keeps saving as usual. After that, a save it had already started
-- fails as a whole instead of putting games where nobody reads them.
CREATE TRIGGER champ_data_closed BEFORE INSERT ON champ_data
WHEN EXISTS (SELECT 1 FROM meta WHERE key = 'champ_layout')
BEGIN
  SELECT RAISE(ABORT, 'champ_data is closed, see champ_packed');
END;
