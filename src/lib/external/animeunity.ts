import "server-only";
import { z } from "zod";
import { ExternalApiError, NotFoundError } from "./errors.ts";

// AnimeUnity scraper, ported from the aw-cli provider (github.com/fexh10/aw-cli).
// The domain changes often: override it with ANIMEUNITY_URL.
const BASE_URL = (process.env.ANIMEUNITY_URL || "https://www.animeunity.so").replace(/\/+$/, "");
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
// info_api returns at most this many episodes per request.
const CHUNK = 120;
const MAX_EPISODES = 5000;

/** Anime id on the site, as in `/anime/1469-naruto`. */
export const animeUnityRefSchema = z.string().regex(/^\d{1,9}$/);

export type AnimeUnityResult = {
  ref: string;
  title: string;
  anilistId: number | null;
  malId: number | null;
  dub: boolean;
  episodes: string | null;
};

// Session state shared across requests (and hot reloads): cookies set by the site and its CSRF token.
type Session = { cookies: Map<string, string>; csrf: string | null };
const g = globalThis as unknown as { animeunitySession?: Session };
const session = (g.animeunitySession ??= { cookies: new Map(), csrf: null });

function storeCookies(res: Response): void {
  for (const line of res.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const eq = pair.indexOf("=");
    if (eq > 0) session.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  }
}

async function request(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("User-Agent", USER_AGENT);
  headers.set("Referer", `${BASE_URL}/`);
  if (session.cookies.size) headers.set("Cookie", [...session.cookies].map(([k, v]) => `${k}=${v}`).join("; "));
  if (session.csrf) headers.set("X-CSRF-TOKEN", session.csrf);

  let res: Response;
  try {
    res = await fetch(url, { ...init, headers, cache: "no-store", signal: AbortSignal.timeout(15_000) });
  } catch (error) {
    throw new ExternalApiError("AnimeUnity non raggiungibile, riprova tra poco", { cause: error });
  }
  storeCookies(res);
  return res;
}

const CSRF_TOKEN = /<meta[^>]*name="csrf-token"[^>]*content="([^"]*)"/;

/** Loads the home page to get the session cookie and CSRF token the API calls need. */
async function startSession(): Promise<void> {
  session.cookies.clear();
  session.csrf = null;
  const res = await request(BASE_URL);
  if (!res.ok) throw new ExternalApiError(`AnimeUnity ha risposto ${res.status}, riprova tra poco`);
  const csrf = CSRF_TOKEN.exec(await res.text())?.[1];
  if (!csrf) throw new ExternalApiError("Sessione AnimeUnity non valida, riprova tra poco");
  session.csrf = csrf;
}

/** API request inside a session; an expired session (419) is renewed once. */
async function api(url: string, init: RequestInit = {}): Promise<Response> {
  if (!session.csrf) await startSession();
  let res = await request(url, init);
  if (res.status === 419) {
    await startSession();
    res = await request(url, init);
  }
  return res;
}

const optionalId = z.union([z.number(), z.string()]).nullish().transform((v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
});

const searchResponseSchema = z.object({
  records: z
    .array(
      z.object({
        id: z.number().int().positive(),
        title: z.string().nullish(),
        title_eng: z.string().nullish(),
        title_it: z.string().nullish(),
        anilist_id: optionalId,
        mal_id: optionalId,
        dub: z.union([z.string(), z.number(), z.boolean()]).nullish(),
        real_episodes_count: z.number().nullish(),
        episodes_count: z.number().nullish(),
      }),
    )
    .catch([]),
});

export function parseSearchResponse(json: unknown): AnimeUnityResult[] {
  const parsed = searchResponseSchema.safeParse(json);
  if (!parsed.success) return [];
  return parsed.data.records.flatMap((r) => {
    const title = r.title_eng || r.title || r.title_it;
    if (!title) return [];
    const count = r.real_episodes_count || r.episodes_count;
    return {
      ref: String(r.id),
      title,
      anilistId: r.anilist_id,
      malId: r.mal_id,
      dub: r.dub === true || r.dub === 1 || r.dub === "1",
      episodes: count ? String(count) : null,
    };
  });
}

export async function searchAnimeUnity(keyword: string): Promise<AnimeUnityResult[]> {
  const res = await api(`${BASE_URL}/livesearch`, {
    method: "POST",
    headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" },
    body: new URLSearchParams({ title: keyword }),
  });
  if (!res.ok) throw new ExternalApiError(`Ricerca AnimeUnity non riuscita (${res.status})`);
  try {
    return parseSearchResponse(await res.json());
  } catch (error) {
    throw new ExternalApiError("Risposta di AnimeUnity non valida", { cause: error });
  }
}

const infoSchema = z.object({ episodes_count: z.number().nullish() });
const episodesSchema = z.object({
  episodes: z.array(z.object({ id: z.number().int().positive(), number: z.union([z.string(), z.number()]) })),
});

/** Episode number (as shown on the site: "1", "12.5") to embed id. */
export function parseEpisodes(json: unknown): Map<string, string> {
  const parsed = episodesSchema.safeParse(json);
  return new Map(parsed.success ? parsed.data.episodes.map((e) => [String(e.number), String(e.id)]) : []);
}

async function apiJson(url: string, what: string): Promise<unknown> {
  const res = await api(url, { headers: { Accept: "application/json" } });
  if (res.status === 404) throw new NotFoundError("Pagina AnimeUnity non trovata");
  if (!res.ok) throw new ExternalApiError(`${what} AnimeUnity non disponibile (${res.status})`);
  try {
    return await res.json();
  } catch (error) {
    throw new ExternalApiError("Risposta di AnimeUnity non valida", { cause: error });
  }
}

export async function fetchEpisodes(ref: string): Promise<Map<string, string>> {
  const id = animeUnityRefSchema.parse(ref);
  const info = infoSchema.safeParse(await apiJson(`${BASE_URL}/info_api/${id}/`, "Anime"));
  const total = Math.min(info.success ? (info.data.episodes_count ?? 0) : 0, MAX_EPISODES);

  const episodes = new Map<string, string>();
  for (let start = 0; start <= total; start += CHUNK) {
    const range = new URLSearchParams({ start_range: String(start), end_range: String(Math.min(start + CHUNK - 1, total)) });
    const chunk = parseEpisodes(await apiJson(`${BASE_URL}/info_api/${id}/1?${range}`, "Episodi"));
    for (const [num, episodeId] of chunk) episodes.set(num, episodeId);
  }
  return episodes;
}

const DOWNLOAD_URL = /window\.downloadUrl\s*=\s*'([^']*)'/;

export function parseStreamUrl(html: string): string | null {
  const src = DOWNLOAD_URL.exec(html)?.[1];
  if (!src) return null;
  try {
    const url = new URL(src);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

/** Direct video file URL for an episode embed id. */
export async function fetchStreamUrl(episodeId: string): Promise<string> {
  const embed = await api(`${BASE_URL}/embed-url/${animeUnityRefSchema.parse(episodeId)}`);
  if (!embed.ok) throw new ExternalApiError(`Player AnimeUnity non disponibile (${embed.status})`);
  const iframe = (await embed.text()).trim();
  // The embed host is a third-party CDN: only follow a plain https link.
  if (!/^https:\/\/[^\s"'<>]+$/.test(iframe)) throw new ExternalApiError("Player AnimeUnity non valido");

  let page: Response;
  try {
    page = await fetch(iframe, {
      headers: { "User-Agent": USER_AGENT, Referer: `${BASE_URL}/` },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw new ExternalApiError("Player AnimeUnity non raggiungibile", { cause: error });
  }
  if (!page.ok) throw new ExternalApiError(`Player AnimeUnity non disponibile (${page.status})`);
  const stream = parseStreamUrl(await page.text());
  if (!stream) throw new ExternalApiError("Video non trovato su AnimeUnity");
  return stream;
}
