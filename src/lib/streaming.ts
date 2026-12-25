import "server-only";
import type { z } from "zod";
import type { Anime, StreamEngine, StreamLanguage, StreamSite } from "@/types/anime";
import { transaction } from "./db/index.ts";
import { getAnimeByMalId } from "./db/queries/animes.ts";
import { getSite, listEnabledSites, makeSitePrimary } from "./db/queries/sites.ts";
import { deleteAnimeSource, getAnimeSource, setAnimeSource, type AnimeSource } from "./db/queries/sources.ts";
import * as animeunity from "./external/animeunity.ts";
import * as animeworld from "./external/animeworld.ts";
import { ExternalApiError, NotFoundError } from "./external/errors.ts";
import { syncAnime } from "./library.ts";

const EPISODES_TTL_MS = 30 * 60 * 1000;
const STREAM_TTL_MS = 60 * 60 * 1000;
const UNMATCHED_TTL_MS = 30 * 60 * 1000;

/** A search hit on one of the streaming sites. */
export type SourceResult = {
  site: StreamSite;
  ref: string;
  title: string;
  anilistId: number | null;
  malId: number | null;
  dub: boolean;
  episodes: string | null;
};

type EngineApi = {
  refSchema: z.ZodType<string>;
  search: (site: StreamSite, keyword: string) => Promise<Omit<SourceResult, "site">[]>;
  fetchEpisodes: (site: StreamSite, ref: string) => Promise<Map<string, string>>;
  fetchStreamUrl: (site: StreamSite, episodeId: string) => Promise<string>;
};

const ENGINES: Record<StreamEngine, EngineApi> = {
  animeworld: {
    refSchema: animeworld.animeRefSchema,
    search: animeworld.searchAnimeWorld,
    fetchEpisodes: animeworld.fetchEpisodes,
    fetchStreamUrl: animeworld.fetchStreamUrl,
  },
  animeunity: {
    refSchema: animeunity.animeUnityRefSchema,
    search: animeunity.searchAnimeUnity,
    fetchEpisodes: animeunity.fetchEpisodes,
    fetchStreamUrl: animeunity.fetchStreamUrl,
  },
};

type Cached<T> = { value: T; expires: number };
const g = globalThis as unknown as {
  streamCache?: { episodes: Map<string, Cached<Map<string, string>>>; streams: Map<string, Cached<string>> };
  unmatchedCache?: Map<string, number>;
};
const cache = (g.streamCache ??= { episodes: new Map(), streams: new Map() });
/** Searches that found nothing, with their expiry: the main site is not asked again at every episode. */
const unmatched = (g.unmatchedCache ??= new Map());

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

function enabledSites(): StreamSite[] {
  const sites = listEnabledSites();
  if (sites.length === 0) throw new ExternalApiError("Nessuna fonte attiva: aggiungine o attivane una nelle Impostazioni");
  return sites;
}

/** Library anime with its AniList id, re-synced once if it was saved before the id was stored. */
async function loadAnime(malId: number): Promise<Anime> {
  const anime = getAnimeByMalId(malId);
  if (!anime) throw new NotFoundError("Anime non presente in lista");
  if (anime.anilistId !== null) return anime;
  await syncAnime(malId, anime.status);
  return getAnimeByMalId(malId) ?? anime;
}

async function findSource(site: StreamSite, anime: Anime, language: StreamLanguage): Promise<AnimeSource | null> {
  const titles = [...new Set([anime.title, anime.titleEnglish].filter((t): t is string => !!t))];
  for (const title of titles) {
    const match = matchResult(await ENGINES[site.engine].search(site, title), anime, language);
    if (match) return { ref: match.ref, title: match.title };
  }
  return null;
}

async function episodesOf(site: StreamSite, ref: string): Promise<Map<string, string>> {
  // Keyed by address: a site moved to a new one is read again.
  return cached(cache.episodes, `${site.url}:${ref}`, EPISODES_TTL_MS, () =>
    ENGINES[site.engine].fetchEpisodes(site, ref),
  );
}

export type EpisodeStream =
  | { status: "ok"; site: StreamSite; source: AnimeSource; url: string }
  | { status: "unmatched" }
  | { status: "missing"; site: StreamSite; source: AnimeSource };

/**
 * Finds the video for an episode on one site, matching the anime there the first time.
 * A stored match whose page disappeared is dropped and searched again.
 */
async function resolveFromSite(
  site: StreamSite,
  anime: Anime,
  episode: number,
  language: StreamLanguage,
): Promise<EpisodeStream> {
  let source = getAnimeSource(anime.id, site.id, language);
  let episodes: Map<string, string> | null = null;
  if (source) {
    try {
      episodes = await episodesOf(site, source.ref);
    } catch (error) {
      if (!(error instanceof NotFoundError)) throw error;
      deleteAnimeSource(anime.id, site.id, language);
      source = null;
    }
  }
  if (!source) {
    const key = `${site.url}:${anime.malId}:${language}`;
    if ((unmatched.get(key) ?? 0) > Date.now()) return { status: "unmatched" };
    source = await findSource(site, anime, language);
    if (!source) {
      unmatched.set(key, Date.now() + UNMATCHED_TTL_MS);
      return { status: "unmatched" };
    }
    setAnimeSource(anime.id, site.id, language, source);
  }
  episodes ??= await episodesOf(site, source.ref);

  const episodeId = episodes.get(String(episode));
  if (!episodeId) return { status: "missing", site, source };
  const url = await cached(cache.streams, `${site.url}:${episodeId}`, STREAM_TTL_MS, () =>
    ENGINES[site.engine].fetchStreamUrl(site, episodeId),
  );
  return { status: "ok", site, source, url };
}

/** The source already matched or chosen for this anime and language, first enabled site in order. */
export function getCurrentSource(
  animeId: number,
  language: StreamLanguage,
): { site: StreamSite; source: AnimeSource } | null {
  for (const site of listEnabledSites()) {
    const source = getAnimeSource(animeId, site.id, language);
    if (source) return { site, source };
  }
  return null;
}

/**
 * Finds the video for an episode, trying the sites in the order set by the user, main one first;
 * a site that is down, lacks the anime or lacks the episode hands over to the next one.
 */
export async function resolveEpisodeStream(
  malId: number,
  episode: number,
  language: StreamLanguage,
): Promise<EpisodeStream> {
  const anime = await loadAnime(malId);

  let missing: EpisodeStream | null = null;
  let failure: ExternalApiError | null = null;
  for (const site of enabledSites()) {
    try {
      const result = await resolveFromSite(site, anime, episode, language);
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

/** Entries from every enabled site to choose from by hand when the automatic match fails or is wrong. */
export async function searchSources(keyword: string, language: StreamLanguage): Promise<SourceResult[]> {
  const dub = language === "dub";
  const settled = await Promise.allSettled(
    enabledSites().map(async (site) =>
      (await ENGINES[site.engine].search(site, keyword)).filter((r) => r.dub === dub).map((r) => ({ site, ...r })),
    ),
  );
  // Partial results are still useful; fail only when no site answered.
  const failures = settled.filter((s) => s.status === "rejected");
  if (failures.length === settled.length) throw failures[0].reason;
  return settled.flatMap((s) => (s.status === "fulfilled" ? s.value : []));
}

/** Saves the entry picked for an anime and makes its site the main one for every anime. */
export async function chooseSource(
  malId: number,
  language: StreamLanguage,
  siteId: number,
  source: AnimeSource,
): Promise<StreamSite> {
  const anime = getAnimeByMalId(malId);
  if (!anime) throw new NotFoundError("Anime non presente in lista");
  const site = getSite(siteId);
  if (!site) throw new NotFoundError("Questa fonte non esiste più");
  if (!ENGINES[site.engine].refSchema.safeParse(source.ref).success) throw new NotFoundError("Anime non valido per questa fonte");
  // Only a ref that really exists on the site is stored.
  await episodesOf(site, source.ref);
  transaction(() => {
    setAnimeSource(anime.id, site.id, language, source);
    makeSitePrimary(site.id);
  });
  return site;
}

/** Throws unless the site answers and its search can be read. */
export async function testSite(id: number): Promise<void> {
  const site = getSite(id);
  if (!site) throw new NotFoundError("Questa fonte non esiste più");
  // A title every site is expected to have.
  const results = await ENGINES[site.engine].search(site, "naruto");
  if (results.length === 0) {
    throw new ExternalApiError(`${site.name} risponde, ma la ricerca non dà risultati: controlla indirizzo e tipo di sito`);
  }
}
