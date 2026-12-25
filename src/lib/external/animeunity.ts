import "server-only";
import { z } from "zod";
import type { StreamSite } from "@/types/anime";
import { ExternalApiError, NotFoundError } from "./errors.ts";

// AnimeUnity scraper, ported from the aw-cli provider (github.com/fexh10/aw-cli).
// The domain changes often: sites and their addresses are managed in the settings.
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

/** The site to read: requests go to its address, error messages use its name. */
type Site = Pick<StreamSite, "name" | "url">;

// Session state per site address, shared across requests (and hot reloads): cookies set by the site and its CSRF token.
type Session = { cookies: Map<string, string>; csrf: string | null };
const g = globalThis as unknown as { animeunitySessions?: Map<string, Session> };
const sessions = (g.animeunitySessions ??= new Map());

function sessionOf(site: Site): Session {
  let session = sessions.get(site.url);
  if (!session) sessions.set(site.url, (session = { cookies: new Map(), csrf: null }));
  return session;
}

function storeCookies(session: Session, res: Response): void {
  for (const line of res.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const eq = pair.indexOf("=");
    if (eq > 0) session.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  }
}

async function request(site: Site, url: string, init: RequestInit = {}): Promise<Response> {
  const session = sessionOf(site);
  const headers = new Headers(init.headers);
  headers.set("User-Agent", USER_AGENT);
  headers.set("Referer", `${site.url}/`);
  if (session.cookies.size) headers.set("Cookie", [...session.cookies].map(([k, v]) => `${k}=${v}`).join("; "));
  if (session.csrf) headers.set("X-CSRF-TOKEN", session.csrf);

  let res: Response;
  try {
    res = await fetch(url, { ...init, headers, cache: "no-store", signal: AbortSignal.timeout(15_000) });
  } catch (error) {
    throw new ExternalApiError(`${site.name} non raggiungibile, riprova tra poco`, { cause: error });
  }
  storeCookies(session, res);
  return res;
}

const CSRF_TOKEN = /<meta[^>]*name="csrf-token"[^>]*content="([^"]*)"/;

/** Loads the home page to get the session cookie and CSRF token the API calls need. */
async function startSession(site: Site): Promise<void> {
  const session = sessionOf(site);
  session.cookies.clear();
  session.csrf = null;
  const res = await request(site, site.url);
  if (!res.ok) throw new ExternalApiError(`${site.name} ha risposto ${res.status}, riprova tra poco`);
  const csrf = CSRF_TOKEN.exec(await res.text())?.[1];
  if (!csrf) throw new ExternalApiError(`Sessione ${site.name} non valida, riprova tra poco`);
  session.csrf = csrf;
}

/** API request inside a session; an expired session (419) is renewed once. */
async function api(site: Site, url: string, init: RequestInit = {}): Promise<Response> {
  if (!sessionOf(site).csrf) await startSession(site);
  let res = await request(site, url, init);
  if (res.status === 419) {
    await startSession(site);
    res = await request(site, url, init);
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

export async function searchAnimeUnity(site: Site, keyword: string): Promise<AnimeUnityResult[]> {
  const res = await api(site, `${site.url}/livesearch`, {
    method: "POST",
    headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" },
    body: new URLSearchParams({ title: keyword }),
  });
  if (!res.ok) throw new ExternalApiError(`Ricerca ${site.name} non riuscita (${res.status})`);
  try {
    return parseSearchResponse(await res.json());
  } catch (error) {
    throw new ExternalApiError(`Risposta di ${site.name} non valida`, { cause: error });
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

async function apiJson(site: Site, url: string, what: string): Promise<unknown> {
  const res = await api(site, url, { headers: { Accept: "application/json" } });
  if (res.status === 404) throw new NotFoundError(`Pagina ${site.name} non trovata`);
  if (!res.ok) throw new ExternalApiError(`${what} ${site.name} non disponibile (${res.status})`);
  try {
    return await res.json();
  } catch (error) {
    throw new ExternalApiError(`Risposta di ${site.name} non valida`, { cause: error });
  }
}

export async function fetchEpisodes(site: Site, ref: string): Promise<Map<string, string>> {
  const id = animeUnityRefSchema.parse(ref);
  const info = infoSchema.safeParse(await apiJson(site, `${site.url}/info_api/${id}/`, "Anime"));
  const total = Math.min(info.success ? (info.data.episodes_count ?? 0) : 0, MAX_EPISODES);

  const episodes = new Map<string, string>();
  for (let start = 0; start <= total; start += CHUNK) {
    const range = new URLSearchParams({ start_range: String(start), end_range: String(Math.min(start + CHUNK - 1, total)) });
    const chunk = parseEpisodes(await apiJson(site, `${site.url}/info_api/${id}/1?${range}`, "Episodi"));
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
export async function fetchStreamUrl(site: Site, episodeId: string): Promise<string> {
  const embed = await api(site, `${site.url}/embed-url/${animeUnityRefSchema.parse(episodeId)}`);
  if (!embed.ok) throw new ExternalApiError(`Player ${site.name} non disponibile (${embed.status})`);
  const iframe = (await embed.text()).trim();
  // The embed host is a third-party CDN: only follow a plain https link.
  if (!/^https:\/\/[^\s"'<>]+$/.test(iframe)) throw new ExternalApiError(`Player ${site.name} non valido`);

  let page: Response;
  try {
    page = await fetch(iframe, {
      headers: { "User-Agent": USER_AGENT, Referer: `${site.url}/` },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw new ExternalApiError(`Player ${site.name} non raggiungibile`, { cause: error });
  }
  if (!page.ok) throw new ExternalApiError(`Player ${site.name} non disponibile (${page.status})`);
  const stream = parseStreamUrl(await page.text());
  if (!stream) throw new ExternalApiError(`Video non trovato su ${site.name}`);
  return stream;
}
