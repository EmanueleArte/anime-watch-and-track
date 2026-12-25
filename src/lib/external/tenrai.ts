import "server-only";
import { z } from "zod";
import type { EpisodeInfo } from "@/types/anime";
import { ExternalApiError } from "./errors.ts";

// Tenrai: unofficial MyAnimeList REST API (Jikan v4 format), used only for episode titles, air dates and tags.
// Limits: 4 req/s and 120 req/min, no key needed.
const BASE_URL = "https://api.tenrai.org/v1";
const MIN_INTERVAL_MS = 300;
const TIMEOUT_MS = 5_000;
const MAX_ATTEMPTS = 2;
const MAX_RETRY_DELAY_MS = 5_000;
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
    let delay = 1000;
    await throttle();
    try {
      const res = await fetch(`${BASE_URL}${path}`, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.ok) return schema.parse(await res.json());
      lastError = new Error(`Tenrai responded ${res.status}`);
      if (res.status !== 429 && res.status < 500) break;
      delay = Math.min(Number(res.headers.get("retry-after")) * 1000 || delay, MAX_RETRY_DELAY_MS);
    } catch (error) {
      lastError = error;
    }
    if (attempt < MAX_ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, delay));
  }
  throw new ExternalApiError("Tenrai non raggiungibile, riprova tra poco", { cause: lastError });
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
