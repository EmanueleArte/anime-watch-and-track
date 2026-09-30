import "server-only";
import type { AiringStatus, Anime, AnimeInfo, WatchStatus } from "@/types/anime";
import { db } from "../index.ts";

type AnimeRow = {
  id: number;
  mal_id: number;
  anilist_id: number | null;
  title: string;
  title_english: string | null;
  image_url: string | null;
  synopsis: string | null;
  airing_status: AiringStatus;
  total_episodes: number | null;
  aired_from: string | null;
  aired_to: string | null;
  next_episode_number: number | null;
  next_episode_at: string | null;
  status: WatchStatus;
  synced_at: string;
  watched_count: number;
  episode_count: number;
};

const SELECT_ANIME = `
  SELECT a.*,
    (SELECT COUNT(*) FROM episodes e WHERE e.anime_id = a.id AND e.watched_at IS NOT NULL) AS watched_count,
    (SELECT COUNT(*) FROM episodes e WHERE e.anime_id = a.id) AS episode_count
  FROM animes a
`;

function toAnime(row: AnimeRow): Anime {
  return {
    id: row.id,
    malId: row.mal_id,
    anilistId: row.anilist_id,
    title: row.title,
    titleEnglish: row.title_english,
    imageUrl: row.image_url,
    synopsis: row.synopsis,
    airingStatus: row.airing_status,
    totalEpisodes: row.total_episodes,
    airedFrom: row.aired_from,
    airedTo: row.aired_to,
    nextEpisodeNumber: row.next_episode_number,
    nextEpisodeAt: row.next_episode_at,
    status: row.status,
    syncedAt: row.synced_at,
    watchedCount: row.watched_count,
    episodeCount: row.episode_count,
  };
}

export function listAnimesByStatus(status: WatchStatus): Anime[] {
  const rows = db
    .prepare(`${SELECT_ANIME} WHERE a.status = ? ORDER BY a.updated_at DESC, a.id DESC`)
    .all(status) as AnimeRow[];
  return rows.map(toAnime);
}

export function countAnimesByStatus(): Record<WatchStatus, number> {
  const rows = db.prepare("SELECT status, COUNT(*) AS n FROM animes GROUP BY status").all() as {
    status: WatchStatus;
    n: number;
  }[];
  const counts: Record<WatchStatus, number> = { watching: 0, plan_to_watch: 0, completed: 0 };
  for (const row of rows) counts[row.status] = row.n;
  return counts;
}

export function getAnimeByMalId(malId: number): Anime | null {
  const row = db.prepare(`${SELECT_ANIME} WHERE a.mal_id = ?`).get(malId) as AnimeRow | undefined;
  return row ? toAnime(row) : null;
}

/** Library status of every saved anime, keyed by MAL id. */
export function getLibraryStatuses(): Map<number, WatchStatus> {
  const rows = db.prepare("SELECT mal_id, status FROM animes").all() as {
    mal_id: number;
    status: WatchStatus;
  }[];
  return new Map(rows.map((r) => [r.mal_id, r.status]));
}

/** Inserts or refreshes anime metadata. `status` is used only when the anime is new. Returns the row id. */
export function upsertAnime(info: AnimeInfo, status: WatchStatus): number {
  const row = db
    .prepare(
      `INSERT INTO animes (
        mal_id, anilist_id, title, title_english, image_url, synopsis, airing_status, total_episodes,
        aired_from, aired_to, next_episode_number, next_episode_at, status, synced_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT (mal_id) DO UPDATE SET
        anilist_id = excluded.anilist_id,
        title = excluded.title,
        title_english = excluded.title_english,
        image_url = excluded.image_url,
        synopsis = excluded.synopsis,
        airing_status = excluded.airing_status,
        total_episodes = excluded.total_episodes,
        aired_from = excluded.aired_from,
        aired_to = excluded.aired_to,
        next_episode_number = excluded.next_episode_number,
        next_episode_at = excluded.next_episode_at,
        synced_at = excluded.synced_at
      RETURNING id`,
    )
    .get(
      info.malId,
      info.anilistId,
      info.title,
      info.titleEnglish,
      info.imageUrl,
      info.synopsis,
      info.airingStatus,
      info.totalEpisodes,
      info.airedFrom,
      info.airedTo,
      info.nextEpisodeNumber,
      info.nextEpisodeAt,
      status,
    ) as { id: number };
  return row.id;
}

export function setAnimeStatus(malId: number, status: WatchStatus): void {
  db.prepare("UPDATE animes SET status = ?, updated_at = datetime('now') WHERE mal_id = ?").run(
    status,
    malId,
  );
}

export function deleteAnime(malId: number): void {
  db.prepare("DELETE FROM animes WHERE mal_id = ?").run(malId);
}
