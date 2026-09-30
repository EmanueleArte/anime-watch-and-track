CREATE TABLE animes (
  id INTEGER PRIMARY KEY,
  mal_id INTEGER NOT NULL UNIQUE,
  title TEXT NOT NULL,
  title_english TEXT,
  image_url TEXT,
  synopsis TEXT,
  airing_status TEXT NOT NULL CHECK (airing_status IN ('airing', 'finished', 'upcoming')),
  total_episodes INTEGER,
  aired_from TEXT,
  aired_to TEXT,
  next_episode_number INTEGER,
  next_episode_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('plan_to_watch', 'watching', 'completed')),
  synced_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX animes_status_idx ON animes (status, updated_at);

CREATE TABLE episodes (
  id INTEGER PRIMARY KEY,
  anime_id INTEGER NOT NULL REFERENCES animes (id) ON DELETE CASCADE,
  number INTEGER NOT NULL CHECK (number > 0),
  title TEXT,
  aired_at TEXT,
  filler INTEGER NOT NULL DEFAULT 0 CHECK (filler IN (0, 1)),
  recap INTEGER NOT NULL DEFAULT 0 CHECK (recap IN (0, 1)),
  watched_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (anime_id, number)
);
