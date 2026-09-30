-- SQLite cannot alter a CHECK constraint: rebuild anime_sources to allow the 'animeunity' provider.
CREATE TABLE anime_sources_new (
  id INTEGER PRIMARY KEY,
  anime_id INTEGER NOT NULL REFERENCES animes (id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('animeworld', 'animeunity')),
  language TEXT NOT NULL CHECK (language IN ('sub', 'dub')),
  ref TEXT NOT NULL,
  title TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (anime_id, provider, language)
);

INSERT INTO anime_sources_new (id, anime_id, provider, language, ref, title, created_at, updated_at)
SELECT id, anime_id, provider, language, ref, title, created_at, updated_at FROM anime_sources;

DROP TABLE anime_sources;
ALTER TABLE anime_sources_new RENAME TO anime_sources;
