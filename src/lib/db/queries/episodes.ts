import "server-only";
import type { Episode, EpisodeInfo } from "@/types/anime";
import { db } from "../index.ts";

type EpisodeRow = {
  number: number;
  title: string | null;
  aired_at: string | null;
  filler: number;
  recap: number;
  watched_at: string | null;
};

export function listEpisodes(animeId: number): Episode[] {
  const rows = db
    .prepare(
      "SELECT number, title, aired_at, filler, recap, watched_at FROM episodes WHERE anime_id = ? ORDER BY number",
    )
    .all(animeId) as EpisodeRow[];
  return rows.map((r) => ({
    number: r.number,
    title: r.title,
    airedAt: r.aired_at,
    filler: r.filler === 1,
    recap: r.recap === 1,
    watchedAt: r.watched_at,
  }));
}

/** Inserts or refreshes episode metadata, keeping the watched state and what the new data lacks. Call inside a transaction. */
export function upsertEpisodes(animeId: number, episodes: EpisodeInfo[]): void {
  const stmt = db.prepare(
    `INSERT INTO episodes (anime_id, number, title, aired_at, filler, recap)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (anime_id, number) DO UPDATE SET
       title = COALESCE(excluded.title, title),
       aired_at = COALESCE(excluded.aired_at, aired_at),
       filler = excluded.filler,
       recap = excluded.recap,
       updated_at = datetime('now')`,
  );
  for (const ep of episodes) {
    stmt.run(animeId, ep.number, ep.title, ep.airedAt, ep.filler ? 1 : 0, ep.recap ? 1 : 0);
  }
}

/** Makes sure episodes 1..count exist, adding bare rows for the missing ones. Call inside a transaction. */
export function ensureEpisodeRange(animeId: number, count: number): void {
  const stmt = db.prepare(
    "INSERT INTO episodes (anime_id, number) VALUES (?, ?) ON CONFLICT (anime_id, number) DO NOTHING",
  );
  for (let n = 1; n <= count; n++) stmt.run(animeId, n);
}

export function setEpisodeWatched(animeId: number, number: number, watched: boolean): void {
  db.prepare(
    `UPDATE episodes
     SET watched_at = CASE WHEN ? THEN COALESCE(watched_at, datetime('now')) ELSE NULL END,
         updated_at = datetime('now')
     WHERE anime_id = ? AND number = ?`,
  ).run(watched ? 1 : 0, animeId, number);
}

/** Marks every episode up to `number` (inclusive) as watched. */
export function markEpisodesWatchedUpTo(animeId: number, number: number): void {
  db.prepare(
    `UPDATE episodes SET watched_at = datetime('now'), updated_at = datetime('now')
     WHERE anime_id = ? AND number <= ? AND watched_at IS NULL`,
  ).run(animeId, number);
}

export function markAllEpisodesWatched(animeId: number): void {
  db.prepare(
    `UPDATE episodes SET watched_at = datetime('now'), updated_at = datetime('now')
     WHERE anime_id = ? AND watched_at IS NULL`,
  ).run(animeId);
}
