import "server-only";
import { STREAM_PROVIDERS, type Anime, type StreamLanguage, type StreamProvider } from "@/types/anime";
import { getAnimeByMalId } from "./db/queries/animes.ts";
import { deleteAnimeSource, getAnimeSource, setAnimeSource, type AnimeSource } from "./db/queries/sources.ts";
import * as animeunity from "./external/animeunity.ts";
import * as animeworld from "./external/animeworld.ts";
import { ExternalApiError, NotFoundError } from "./external/errors.ts";
import { syncAnime } from "./library.ts";

const EPISODES_TTL_MS = 30 * 60 * 1000;
const STREAM_TTL_MS = 60 * 60 * 1000;

/** A search hit on one of the streaming sites. */
export type SourceResult = {
  provider: StreamProvider;
  ref: string;
  title: string;
  anilistId: number | null;
  malId: number | null;
  dub: boolean;
  episodes: string | null;
};

type ProviderApi = {
  search: (keyword: string) => Promise<Omit<SourceResult, "provider">[]>;
  fetchEpisodes: (ref: string) => Promise<Map<string, string>>;
  fetchStreamUrl: (episodeId: string) => Promise<string>;
};

const PROVIDERS: Record<StreamProvider, ProviderApi> = {
  animeworld: {
    search: animeworld.searchAnimeWorld,
    fetchEpisodes: animeworld.fetchEpisodes,
    fetchStreamUrl: animeworld.fetchStreamUrl,
  },
  animeunity: {
    search: animeunity.searchAnimeUnity,
    fetchEpisodes: animeunity.fetchEpisodes,
    fetchStreamUrl: animeunity.fetchStreamUrl,
  },
};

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

/** The entry for this anime: same AniList (or MAL) id and audio language. */
export function matchResult<T extends Pick<SourceResult, "anilistId" | "malId" | "dub">>(
  results: T[],
  anime: Pick<Anime, "anilistId" | "malId">,
  language: StreamLanguage,
): T | null {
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

async function findSource(provider: StreamProvider, anime: Anime, language: StreamLanguage): Promise<AnimeSource | null> {
  const titles = [...new Set([anime.title, anime.titleEnglish].filter((t): t is string => !!t))];
  for (const title of titles) {
    const match = matchResult(await PROVIDERS[provider].search(title), anime, language);
    if (match) return { ref: match.ref, title: match.title };
  }
  return null;
}

async function episodesOf(provider: StreamProvider, ref: string): Promise<Map<string, string>> {
  return cached(cache.episodes, `${provider}:${ref}`, EPISODES_TTL_MS, () => PROVIDERS[provider].fetchEpisodes(ref));
}

export type EpisodeStream =
  | { status: "ok"; provider: StreamProvider; source: AnimeSource; url: string }
  | { status: "unmatched" }
  | { status: "missing"; provider: StreamProvider; source: AnimeSource };

/**
 * Finds the video for an episode on one site, matching the anime there the first time.
 * A stored match whose page disappeared is dropped and searched again.
 */
async function resolveFromProvider(
  provider: StreamProvider,
  anime: Anime,
  episode: number,
  language: StreamLanguage,
): Promise<EpisodeStream> {
  let source = getAnimeSource(anime.id, provider, language);
  let episodes: Map<string, string> | null = null;
  if (source) {
    try {
      episodes = await episodesOf(provider, source.ref);
    } catch (error) {
      if (!(error instanceof NotFoundError)) throw error;
      deleteAnimeSource(anime.id, provider, language);
      source = null;
    }
  }
  if (!source) {
    source = await findSource(provider, anime, language);
    if (!source) return { status: "unmatched" };
    setAnimeSource(anime.id, provider, language, source);
  }
  episodes ??= await episodesOf(provider, source.ref);

  const episodeId = episodes.get(String(episode));
  if (!episodeId) return { status: "missing", provider, source };
  const url = await cached(cache.streams, `${provider}:${episodeId}`, STREAM_TTL_MS, () =>
    PROVIDERS[provider].fetchStreamUrl(episodeId),
  );
  return { status: "ok", provider, source, url };
}

/** The source already matched or chosen for this anime and language, first site in priority order. */
export function getCurrentSource(
  animeId: number,
  language: StreamLanguage,
): { provider: StreamProvider; source: AnimeSource } | null {
  for (const provider of STREAM_PROVIDERS) {
    const source = getAnimeSource(animeId, provider, language);
    if (source) return { provider, source };
  }
  return null;
}

/**
 * Finds the video for an episode. Sites with a stored match go first, then the others in priority order;
 * a site that is down or lacks the episode hands over to the next one.
 */
export async function resolveEpisodeStream(
  malId: number,
  episode: number,
  language: StreamLanguage,
): Promise<EpisodeStream> {
  const anime = await loadAnime(malId);
  const stored = (p: StreamProvider) => (getAnimeSource(anime.id, p, language) ? 0 : 1);
  const order = [...STREAM_PROVIDERS].sort((a, b) => stored(a) - stored(b));

  let missing: EpisodeStream | null = null;
  let failure: ExternalApiError | null = null;
  for (const provider of order) {
    try {
      const result = await resolveFromProvider(provider, anime, episode, language);
      if (result.status === "ok") return result;
      if (result.status === "missing") missing ??= result;
    } catch (error) {
      if (!(error instanceof ExternalApiError)) throw error;
      console.error(error);
      failure ??= error;
    }
  }
  if (missing) return missing;
  if (failure) throw failure;
  return { status: "unmatched" };
}

/** Entries from every site to choose from by hand when the automatic match fails or is wrong. */
export async function searchSources(keyword: string, language: StreamLanguage): Promise<SourceResult[]> {
  const dub = language === "dub";
  const settled = await Promise.allSettled(
    STREAM_PROVIDERS.map(async (provider) =>
      (await PROVIDERS[provider].search(keyword)).filter((r) => r.dub === dub).map((r) => ({ provider, ...r })),
    ),
  );
  // Partial results are still useful; fail only when no site answered.
  const failures = settled.filter((s) => s.status === "rejected");
  if (failures.length === settled.length) throw failures[0].reason;
  return settled.flatMap((s) => (s.status === "fulfilled" ? s.value : []));
}

export async function chooseSource(
  malId: number,
  language: StreamLanguage,
  provider: StreamProvider,
  source: AnimeSource,
): Promise<void> {
  const anime = getAnimeByMalId(malId);
  if (!anime) throw new NotFoundError("Anime non presente in lista");
  // Only a ref that really exists on the site is stored.
  await episodesOf(provider, source.ref);
  setAnimeSource(anime.id, provider, language, source);
  // The choice wins over matches found automatically on the other sites.
  for (const other of STREAM_PROVIDERS) if (other !== provider) deleteAnimeSource(anime.id, other, language);
}
