import "server-only";
import type { Anime, AnimeInfo, EpisodeInfo, WatchStatus } from "@/types/anime";
import { transaction } from "./db/index.ts";
import { getAnimeByMalId, setAnimeStatus, upsertAnime } from "./db/queries/animes.ts";
import {
  ensureEpisodeRange,
  markAllEpisodesWatched,
  markEpisodesWatchedUpTo,
  setEpisodeWatched,
  upsertEpisodes,
} from "./db/queries/episodes.ts";
import { fetchAnime } from "./external/anilist.ts";
import { fetchEpisodes } from "./external/jikan.ts";

const STALE_AFTER_MS = 6 * 60 * 60 * 1000;

/** SQLite `datetime('now')` values are UTC without a zone marker. */
export function parseSqliteDate(value: string): Date {
  return new Date(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);
}

/** Airing or upcoming anime whose data is older than a few hours should be re-synced. */
export function isStale(anime: Anime, now = Date.now()): boolean {
  if (anime.airingStatus === "finished") return false;
  return now - parseSqliteDate(anime.syncedAt).getTime() > STALE_AFTER_MS;
}

/** How many episodes are already out, used to fill gaps in the episode list. */
export function releasedEpisodeCount(info: AnimeInfo, episodes: EpisodeInfo[]): number {
  const listed = episodes.length ? Math.max(...episodes.map((e) => e.number)) : 0;
  if (info.airingStatus === "finished") return Math.max(info.totalEpisodes ?? 0, listed);
  if (info.nextEpisodeNumber) return Math.max(info.nextEpisodeNumber - 1, listed);
  return listed;
}

export type SyncData = { info: AnimeInfo; episodes: EpisodeInfo[] };

/** Downloads anime info (with next air date) and episode list. Only the anime info is mandatory. */
export async function fetchSyncData(malId: number): Promise<SyncData> {
  const [info, episodes] = await Promise.all([
    fetchAnime(malId),
    // The episode list endpoint is often unavailable upstream: fall back to numbered episodes.
    fetchEpisodes(malId).catch(() => [] as EpisodeInfo[]),
  ]);
  return { info, episodes };
}

/** Stores synced data. `statusIfNew` applies only when the anime is not yet in the library. */
export function saveSyncData({ info, episodes }: SyncData, statusIfNew: WatchStatus): void {
  transaction(() => {
    const isNew = getAnimeByMalId(info.malId) === null;
    const animeId = upsertAnime(info, statusIfNew);
    upsertEpisodes(animeId, episodes);
    ensureEpisodeRange(animeId, releasedEpisodeCount(info, episodes));
    if (isNew && statusIfNew === "completed") markAllEpisodesWatched(animeId);
  });
}

export async function syncAnime(malId: number, statusIfNew: WatchStatus): Promise<void> {
  saveSyncData(await fetchSyncData(malId), statusIfNew);
}

/** Keeps the library status consistent with watched episodes. Call inside a transaction. */
function reconcileStatus(malId: number): void {
  const anime = getAnimeByMalId(malId);
  if (!anime) return;
  const allWatched =
    anime.airingStatus === "finished" &&
    anime.episodeCount > 0 &&
    anime.watchedCount >= Math.max(anime.episodeCount, anime.totalEpisodes ?? 0);

  let next: WatchStatus = anime.status;
  if (allWatched) next = "completed";
  else if (anime.status === "completed" && anime.watchedCount < anime.episodeCount) next = "watching";
  else if (anime.status === "plan_to_watch" && anime.watchedCount > 0) next = "watching";

  if (next !== anime.status) setAnimeStatus(malId, next);
}

function requireAnime(malId: number): Anime {
  const anime = getAnimeByMalId(malId);
  if (!anime) throw new Error(`Anime ${malId} non presente in lista`);
  return anime;
}

export function setWatched(malId: number, episode: number, watched: boolean): void {
  transaction(() => {
    setEpisodeWatched(requireAnime(malId).id, episode, watched);
    reconcileStatus(malId);
  });
}

export function setWatchedUpTo(malId: number, episode: number): void {
  transaction(() => {
    markEpisodesWatchedUpTo(requireAnime(malId).id, episode);
    reconcileStatus(malId);
  });
}

export function changeStatus(malId: number, status: WatchStatus): void {
  transaction(() => {
    const anime = requireAnime(malId);
    setAnimeStatus(malId, status);
    if (status === "completed") markAllEpisodesWatched(anime.id);
  });
}
