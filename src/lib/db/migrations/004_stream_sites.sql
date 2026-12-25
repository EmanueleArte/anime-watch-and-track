-- Streaming sites, editable from the settings page. `engine` says which scraper reads the site.
CREATE TABLE stream_sites (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  engine TEXT NOT NULL CHECK (engine IN ('animeworld', 'animeunity')),
  url TEXT NOT NULL UNIQUE,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  position INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO stream_sites (id, name, engine, url, position) VALUES
  (1, 'AnimeWorld', 'animeworld', 'https://www.animeworld.ac', 1),
  (2, 'AnimeUnity', 'animeunity', 'https://www.animeunity.so', 2);

-- Matches now belong to a site instead of a fixed provider.
CREATE TABLE anime_sources_new (
  id INTEGER PRIMARY KEY,
  anime_id INTEGER NOT NULL REFERENCES animes (id) ON DELETE CASCADE,
  site_id INTEGER NOT NULL REFERENCES stream_sites (id) ON DELETE CASCADE,
  language TEXT NOT NULL CHECK (language IN ('sub', 'dub')),
  ref TEXT NOT NULL,
  title TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (anime_id, site_id, language)
);

INSERT INTO anime_sources_new (id, anime_id, site_id, language, ref, title, created_at, updated_at)
SELECT s.id, s.anime_id, t.id, s.language, s.ref, s.title, s.created_at, s.updated_at
FROM anime_sources s JOIN stream_sites t ON t.engine = s.provider;

DROP TABLE anime_sources;
ALTER TABLE anime_sources_new RENAME TO anime_sources;
CREATE INDEX anime_sources_site_idx ON anime_sources (site_id);
