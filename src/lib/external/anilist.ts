import "server-only";
import { z } from "zod";
import type { AiringStatus, AnimeInfo } from "@/types/anime";
import { ExternalApiError, NotFoundError } from "./errors.ts";

// AniList GraphQL API: search, anime details and next episode air date. No key needed.
const ENDPOINT = "https://graphql.anilist.co";

const MEDIA_FIELDS = `
  fragment MediaFields on Media {
    id
    idMal
    title { romaji english }
    coverImage { extraLarge large }
    description(asHtml: false)
    status
    episodes
    startDate { year month day }
    endDate { year month day }
    nextAiringEpisode { episode airingAt }
  }
`;

const SEARCH_QUERY = `
  query ($search: String) {
    Page(perPage: 18) {
      media(search: $search, type: ANIME, sort: SEARCH_MATCH, isAdult: false) { ...MediaFields }
    }
  }
  ${MEDIA_FIELDS}
`;

const MEDIA_QUERY = `
  query ($idMal: Int) {
    Media(idMal: $idMal, type: ANIME) { ...MediaFields }
  }
  ${MEDIA_FIELDS}
`;

const fuzzyDateSchema = z
  .object({ year: z.number().nullable(), month: z.number().nullable(), day: z.number().nullable() })
  .nullable();

const mediaSchema = z.object({
  id: z.number().int().positive(),
  idMal: z.number().int().positive().nullable(),
  title: z.object({ romaji: z.string().nullable(), english: z.string().nullable() }),
  coverImage: z.object({ extraLarge: z.string().nullable(), large: z.string().nullable() }).nullable(),
  description: z.string().nullable(),
  status: z.string().nullable(),
  episodes: z.number().int().nullable(),
  startDate: fuzzyDateSchema,
  endDate: fuzzyDateSchema,
  nextAiringEpisode: z.object({ episode: z.number().int().positive(), airingAt: z.number().int() }).nullable(),
});

type Media = z.infer<typeof mediaSchema>;

const searchResponseSchema = z.object({ data: z.object({ Page: z.object({ media: z.array(mediaSchema) }) }) });
const mediaResponseSchema = z.object({ data: z.object({ Media: mediaSchema.nullable() }) });

async function query<T>(gql: string, variables: Record<string, unknown>, schema: z.ZodType<T>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query: gql, variables }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw new ExternalApiError("AniList non raggiungibile, riprova tra poco", { cause: error });
  }
  if (res.status === 404) throw new NotFoundError("Anime non trovato");
  if (res.status === 429) throw new ExternalApiError("Troppe richieste ad AniList, riprova tra un minuto");
  if (!res.ok) throw new ExternalApiError(`AniList ha risposto ${res.status}, riprova tra poco`);
  return schema.parse(await res.json());
}

function toAiringStatus(status: string | null): AiringStatus {
  if (status === "RELEASING" || status === "HIATUS") return "airing";
  if (status === "NOT_YET_RELEASED") return "upcoming";
  return "finished";
}

/** Only complete dates are kept: a partial one would render as a misleading day. */
function toIsoDate(date: z.infer<typeof fuzzyDateSchema>): string | null {
  if (!date?.year || !date.month || !date.day) return null;
  return `${date.year}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;
}

function cleanDescription(text: string | null): string | null {
  if (!text) return null;
  return text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function toAnimeInfo(media: Media & { idMal: number }): AnimeInfo {
  const next = media.nextAiringEpisode;
  return {
    malId: media.idMal,
    anilistId: media.id,
    title: media.title.romaji ?? media.title.english ?? `Anime ${media.idMal}`,
    titleEnglish: media.title.english,
    imageUrl: media.coverImage?.extraLarge ?? media.coverImage?.large ?? null,
    synopsis: cleanDescription(media.description),
    airingStatus: toAiringStatus(media.status),
    totalEpisodes: media.episodes,
    airedFrom: toIsoDate(media.startDate),
    airedTo: toIsoDate(media.endDate),
    nextEpisodeNumber: next?.episode ?? null,
    nextEpisodeAt: next ? new Date(next.airingAt * 1000).toISOString() : null,
  };
}

function hasMalId(media: Media): media is Media & { idMal: number } {
  return media.idMal !== null;
}

export async function searchAnime(search: string): Promise<AnimeInfo[]> {
  const res = await query(SEARCH_QUERY, { search }, searchResponseSchema);
  // The MyAnimeList id is the library key (and the Tenrai episode lookup key).
  return res.data.Page.media.filter(hasMalId).map(toAnimeInfo);
}

export async function fetchAnime(malId: number): Promise<AnimeInfo> {
  const media = (await query(MEDIA_QUERY, { idMal: malId }, mediaResponseSchema)).data.Media;
  if (!media || !hasMalId(media)) throw new NotFoundError("Anime non trovato");
  return toAnimeInfo(media);
}
