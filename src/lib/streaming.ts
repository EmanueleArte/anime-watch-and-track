import "server-only";
import type { Anime, StreamLanguage } from "@/types/anime";
import { getAnimeByMalId } from "./db/queries/animes.ts";
import { deleteAnimeSource, getAnimeSource, setAnimeSource, type AnimeSource } from "./db/queries/sources.ts";
import {
  fetchEpisodes,
  fetchStreamUrl,
  searchAnimeWorld,
  type AnimeWorldResult,
} from "./external/animeworld.ts";
import { NotFoundError } from "./external/errors.ts";
import { syncAnime } from "./library.ts";

const EPISODES_TTL_MS = 30 * 60 * 1000;
const STREAM_TTL_MS = 60 * 60 * 1000;

type Cached<T> = { value: T; expires: number };
const g = globalThis as unknown as {
  streamCache?: { episodes: Map<string, Cached<Map<string, string>>>; streams: Map<string, Cached<string>> };
};
const cache = (g.streamCache ??= { episodes: new Map(), streams: new Map() });

async function cached<T>(map: Map<string, Cached<T>>, key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const hit = map.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = await load();
  map.set(key, { value, expires: Date.now() + ttl });
  return value;
}

/** The AnimeWorld entry for this anime: same AniList (or MAL) id and audio language. */
export function matchResult(
  results: AnimeWorldResult[],
  anime: Pick<Anime, "anilistId" | "malId">,
  language: StreamLanguage,
): AnimeWorldResult | null {
  const dub = language === "dub";
  return (
    results.find(
      (r) =>
        r.dub === dub &&
        ((anime.anilistId !== null && r.anilistId === anime.anilistId) || r.malId === anime.malId),
    ) ?? null
  );
}

/** Library anime with its AniList id, re-synced once if it was saved before the id was stored. */
async function loadAnime(malId: number): Promise<Anime> {
  const anime = getAnimeByMalId(malId);
  if (!anime) throw new NotFoundError("Anime non presente in lista");
  if (anime.anilistId !== null) return anime;
  await syncAnime(malId, anime.status);
  return getAnimeByMalId(malId) ?? anime;
}

async function findSource(anime: Anime, language: StreamLanguage): Promise<AnimeSource | null> {
  const titles = [...new Set([anime.title, anime.titleEnglish].filter((t): t is string => !!t))];
  for (const title of titles) {
    const match = matchResult(await searchAnimeWorld(title), anime, language);
    if (match) return { ref: match.ref, title: match.title };
  }
  return null;
}

async function episodesOf(ref: string): Promise<Map<string, string>> {
  return cached(cache.episodes, ref, EPISODES_TTL_MS, () => fetchEpisodes(ref));
}

export type EpisodeStream =
  | { status: "ok"; source: AnimeSource; url: string }
  | { status: "unmatched" }
  | { status: "missing"; source: AnimeSource };

/**
 * Finds the video for an episode, matching the anime on AnimeWorld the first time.
 * A stored match whose page disappeared is dropped and searched again.
 */
export async function resolveEpisodeStream(
  malId: number,
  episode: number,
  language: StreamLanguage,
): Promise<EpisodeStream> {
  const anime = await loadAnime(malId);

  let source = getAnimeSource(anime.id, "animeworld", language);
  let episodes: Map<string, string> | null = null;
  if (source) {
    try {
      episodes = await episodesOf(source.ref);
    } catch (error) {
      if (!(error instanceof NotFoundError)) throw error;
      deleteAnimeSource(anime.id, "animeworld", language);
      source = null;
    }
  }
  if (!source) {
    source = await findSource(anime, language);
    if (!source) return { status: "unmatched" };
    setAnimeSource(anime.id, "animeworld", language, source);
  }
  episodes ??= await episodesOf(source.ref);

  const episodeId = episodes.get(String(episode));
  if (!episodeId) return { status: "missing", source };
  const url = await cached(cache.streams, episodeId, STREAM_TTL_MS, () => fetchStreamUrl(episodeId));
  return { status: "ok", source, url };
}

/** AnimeWorld entries to choose from by hand when the automatic match fails or is wrong. */
export async function searchSources(keyword: string, language: StreamLanguage): Promise<AnimeWorldResult[]> {
  const dub = language === "dub";
  return (await searchAnimeWorld(keyword)).filter((r) => r.dub === dub);
}

export async function chooseSource(malId: number, language: StreamLanguage, source: AnimeSource): Promise<void> {
  const anime = getAnimeByMalId(malId);
  if (!anime) throw new NotFoundError("Anime non presente in lista");
  // Only a ref that really exists on the site is stored.
  await episodesOf(source.ref);
  setAnimeSource(anime.id, "animeworld", language, source);
}
