ALTER TABLE animes ADD COLUMN anilist_id INTEGER;

-- Streaming source matched for an anime, one per provider and audio language.
CREATE TABLE anime_sources (
  id INTEGER PRIMARY KEY,
  anime_id INTEGER NOT NULL REFERENCES animes (id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('animeworld')),
  language TEXT NOT NULL CHECK (language IN ('sub', 'dub')),
  ref TEXT NOT NULL,
  title TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (anime_id, provider, language)
);
