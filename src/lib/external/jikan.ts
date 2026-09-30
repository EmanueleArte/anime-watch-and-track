import "server-only";
import { z } from "zod";
import type { EpisodeInfo } from "@/types/anime";
import { ExternalApiError } from "./errors.ts";

// Jikan: unofficial MyAnimeList REST API, used only for episode titles and air dates.
// Limits: 3 req/s and 60 req/min, no key needed. Often unavailable when MyAnimeList is down.
const BASE_URL = "https://api.jikan.moe/v4";
const MIN_INTERVAL_MS = 400;
const MAX_ATTEMPTS = 3;
const MAX_EPISODE_PAGES = 20; // 100 episodes per page

const episodesResponseSchema = z.object({
  data: z.array(
    z.object({
      mal_id: z.number().int().positive(),
      title: z.string().nullish(),
      aired: z.string().nullish(),
      filler: z.boolean().nullish(),
      recap: z.boolean().nullish(),
    }),
  ),
  pagination: z.object({ has_next_page: z.boolean() }),
});

let lastRequestAt = 0;

async function throttle(): Promise<void> {
  const wait = lastRequestAt + MIN_INTERVAL_MS - Date.now();
  lastRequestAt = Math.max(Date.now(), lastRequestAt + MIN_INTERVAL_MS);
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
}

async function get<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    await throttle();
    try {
      const res = await fetch(`${BASE_URL}${path}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
      if (res.ok) return schema.parse(await res.json());
      lastError = new Error(`Jikan responded ${res.status}`);
      if (res.status !== 429 && res.status < 500) break;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
  }
  throw new ExternalApiError("MyAnimeList non raggiungibile, riprova tra poco", { cause: lastError });
}

export async function fetchEpisodes(malId: number): Promise<EpisodeInfo[]> {
  const episodes: EpisodeInfo[] = [];
  for (let page = 1; page <= MAX_EPISODE_PAGES; page++) {
    const res = await get(`/anime/${malId}/episodes?page=${page}`, episodesResponseSchema);
    for (const ep of res.data) {
      episodes.push({
        number: ep.mal_id,
        title: ep.title ?? null,
        airedAt: ep.aired ?? null,
        filler: ep.filler ?? false,
        recap: ep.recap ?? false,
      });
    }
    if (!res.pagination.has_next_page) break;
  }
  return episodes;
}
