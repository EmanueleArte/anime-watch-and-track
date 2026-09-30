import "server-only";
import { z } from "zod";
import { ExternalApiError, NotFoundError } from "./errors.ts";

// AnimeWorld scraper, ported from the aw-cli provider (github.com/fexh10/aw-cli).
// The domain changes often: override it with ANIMEWORLD_URL.
const BASE_URL = (process.env.ANIMEWORLD_URL || "https://www.animeworld.ac").replace(/\/+$/, "");
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

/** Anime page slug plus id, as in `/play/naruto.glnZ0`. */
export const animeRefSchema = z.string().regex(/^[\w-]+\.[\w-]+$/);

export type AnimeWorldResult = {
  ref: string;
  title: string;
  anilistId: number | null;
  malId: number | null;
  dub: boolean;
  episodes: string | null;
};

// Session state shared across requests (and hot reloads): cookies set by the site and its CSRF token.
type Session = { cookies: Map<string, string>; csrf: string | null };
const g = globalThis as unknown as { animeworldSession?: Session };
const session = (g.animeworldSession ??= { cookies: new Map(), csrf: null });

function cookieHeader(): string {
  return [...session.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
}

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
  if (session.cookies.size) headers.set("Cookie", cookieHeader());
  if (session.csrf) headers.set("csrf-token", session.csrf);

  let res: Response;
  try {
    res = await fetch(url, { ...init, headers, cache: "no-store", signal: AbortSignal.timeout(15_000) });
  } catch (error) {
    throw new ExternalApiError("AnimeWorld non raggiungibile, riprova tra poco", { cause: error });
  }
  storeCookies(res);
  return res;
}

const JS_COOKIE = /document\.cookie\s*?=\s*?"([^=]+)=([^";]+)/;
const CSRF_TOKEN = /<meta[^>]*id="csrf-token"\s*content="([^"]*)"/;

/** Fetches a page, passing the JavaScript cookie challenge and picking up the CSRF token. */
async function getHtml(url: string): Promise<string> {
  let res = await request(url);
  let html = await res.text();
  const challenge = JS_COOKIE.exec(html);
  if (challenge) {
    session.cookies.set(challenge[1], challenge[2]);
    res = await request(url);
    html = await res.text();
  }
  if (res.status === 404 || html.includes("Errore 404")) throw new NotFoundError("Pagina AnimeWorld non trovata");
  if (!res.ok) throw new ExternalApiError(`AnimeWorld ha risposto ${res.status}, riprova tra poco`);
  const csrf = CSRF_TOKEN.exec(html);
  if (csrf) session.csrf = csrf[1];
  return html;
}

const optionalId = z.union([z.number(), z.string()]).nullish().transform((v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
});

const searchResponseSchema = z.object({
  animes: z
    .array(
      z.object({
        name: z.string(),
        link: z.string(),
        identifier: z.string(),
        anilistId: optionalId,
        malId: optionalId,
        dub: z.union([z.string(), z.number(), z.boolean()]).nullish(),
        episodes: z.union([z.string(), z.number()]).nullish(),
      }),
    )
    .catch([]),
});

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

export function parseSearchResponse(json: unknown): AnimeWorldResult[] {
  const parsed = searchResponseSchema.safeParse(json);
  if (!parsed.success) return [];
  return parsed.data.animes
    .map((a) => ({
      ref: `${a.link}.${a.identifier}`,
      title: decodeEntities(a.name),
      anilistId: a.anilistId,
      malId: a.malId,
      dub: a.dub === true || a.dub === 1 || a.dub === "1",
      episodes: a.episodes == null ? null : String(a.episodes),
    }))
    .filter((a) => animeRefSchema.safeParse(a.ref).success);
}

export async function searchAnimeWorld(keyword: string): Promise<AnimeWorldResult[]> {
  // The search API wants the cookies and CSRF token of a browsing session.
  if (!session.csrf) await getHtml(BASE_URL);
  const url = `${BASE_URL}/api/search/v2?${new URLSearchParams({ keyword })}`;
  const res = await request(url, { method: "POST", headers: { Accept: "application/json" } });
  if (!res.ok) throw new ExternalApiError(`Ricerca AnimeWorld non riuscita (${res.status})`);
  try {
    return parseSearchResponse(await res.json());
  } catch (error) {
    throw new ExternalApiError("Risposta di AnimeWorld non valida", { cause: error });
  }
}

const EPISODE_ITEM = /<li class="episode">\s*(<a\s+[^>]+>)/g;

/** Episode number (as shown on the site: "1", "12.5", "1-12") to player id. */
export function parseEpisodes(html: string): Map<string, string> {
  const episodes = new Map<string, string>();
  for (const [, tag] of html.matchAll(EPISODE_ITEM)) {
    const id = /data-id="([^"]+)"/.exec(tag)?.[1];
    const num = /data-num="([^"]+)"/.exec(tag)?.[1];
    if (id && num) episodes.set(num, id);
  }
  return episodes;
}

export async function fetchEpisodes(ref: string): Promise<Map<string, string>> {
  return parseEpisodes(await getHtml(`${BASE_URL}/play/${animeRefSchema.parse(ref)}`));
}

export function parseStreamUrl(html: string): string | null {
  const src = /<source src="([^"]+)"/.exec(html)?.[1];
  if (!src) return null;
  try {
    const url = new URL(decodeEntities(src));
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

/** Direct video file URL for an episode player id. */
export async function fetchStreamUrl(episodeId: string): Promise<string> {
  const url = `${BASE_URL}/api/episode/serverPlayerAnimeWorld?${new URLSearchParams({ id: episodeId })}`;
  const res = await request(url);
  if (!res.ok) throw new ExternalApiError(`Player AnimeWorld non disponibile (${res.status})`);
  const stream = parseStreamUrl(await res.text());
  if (!stream) throw new ExternalApiError("Video non trovato su AnimeWorld");
  return stream;
}
