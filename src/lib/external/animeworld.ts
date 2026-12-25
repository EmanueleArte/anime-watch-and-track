import "server-only";
import { z } from "zod";
import type { StreamSite } from "@/types/anime";
import { ExternalApiError, NotFoundError } from "./errors.ts";

// AnimeWorld scraper, ported from the aw-cli provider (github.com/fexh10/aw-cli).
// The domain changes often: sites and their addresses are managed in the settings.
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

/** The site to read: requests go to its address, error messages use its name. */
type Site = Pick<StreamSite, "name" | "url">;

// Session state per site address, shared across requests (and hot reloads): cookies set by the site and its CSRF token.
type Session = { cookies: Map<string, string>; csrf: string | null };
const g = globalThis as unknown as { animeworldSessions?: Map<string, Session> };
const sessions = (g.animeworldSessions ??= new Map());

function sessionOf(site: Site): Session {
  let session = sessions.get(site.url);
  if (!session) sessions.set(site.url, (session = { cookies: new Map(), csrf: null }));
  return session;
}

function cookieHeader(session: Session): string {
  return [...session.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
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
  if (session.cookies.size) headers.set("Cookie", cookieHeader(session));
  if (session.csrf) headers.set("csrf-token", session.csrf);

  let res: Response;
  try {
    res = await fetch(url, { ...init, headers, cache: "no-store", signal: AbortSignal.timeout(15_000) });
  } catch (error) {
    throw new ExternalApiError(`${site.name} non raggiungibile, riprova tra poco`, { cause: error });
  }
  storeCookies(session, res);
  return res;
}

const JS_COOKIE = /document\.cookie\s*?=\s*?"([^=]+)=([^";]+)/;
const CSRF_TOKEN = /<meta[^>]*id="csrf-token"\s*content="([^"]*)"/;

/** Fetches a page, passing the JavaScript cookie challenge and picking up the CSRF token. */
async function getHtml(site: Site, url: string): Promise<string> {
  const session = sessionOf(site);
  let res = await request(site, url);
  let html = await res.text();
  const challenge = JS_COOKIE.exec(html);
  if (challenge) {
    session.cookies.set(challenge[1], challenge[2]);
    res = await request(site, url);
    html = await res.text();
  }
  if (res.status === 404 || html.includes("Errore 404")) throw new NotFoundError(`Pagina ${site.name} non trovata`);
  if (!res.ok) throw new ExternalApiError(`${site.name} ha risposto ${res.status}, riprova tra poco`);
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

const SEASON_WORDS = ["first", "second", "third", "fourth", "fifth"];
const SEASON = new RegExp(
  String.raw`(?:\s*[:,]|\s+-)?\s*\b(?:season\s+(\d+)|(\d+)(?:st|nd|rd|th)(?:\s+season)?|(${SEASON_WORDS.join("|")})\s+season)\b`,
  "gi",
);

/**
 * The title as AnimeWorld writes it, with the bare season number: "Show 3rd Season" and "Show Season 3"
 * are "Show 3" there. First seasons have no number.
 */
export function toAnimeWorldTitle(title: string): string {
  return title
    .replace(SEASON, (_, after?: string, ordinal?: string, word?: string) => {
      const season = word ? SEASON_WORDS.indexOf(word.toLowerCase()) + 1 : Number(after ?? ordinal);
      return season === 1 ? "" : ` ${season}`;
    })
    .trim();
}

async function searchKeyword(site: Site, keyword: string): Promise<AnimeWorldResult[]> {
  const url = `${site.url}/api/search/v2?${new URLSearchParams({ keyword })}`;
  const res = await request(site, url, { method: "POST", headers: { Accept: "application/json" } });
  if (!res.ok) throw new ExternalApiError(`Ricerca ${site.name} non riuscita (${res.status})`);
  try {
    return parseSearchResponse(await res.json());
  } catch (error) {
    throw new ExternalApiError(`Risposta di ${site.name} non valida`, { cause: error });
  }
}

export async function searchAnimeWorld(site: Site, keyword: string): Promise<AnimeWorldResult[]> {
  // The search API wants the cookies and CSRF token of a browsing session.
  if (!sessionOf(site).csrf) await getHtml(site, site.url);
  // The original wording is searched too: some older entries still have it as their alternative title.
  const keywords = new Set([toAnimeWorldTitle(keyword) || keyword, keyword]);
  const results = (await Promise.all([...keywords].map((k) => searchKeyword(site, k)))).flat();
  return [...new Map(results.map((r) => [r.ref, r])).values()];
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

export async function fetchEpisodes(site: Site, ref: string): Promise<Map<string, string>> {
  return parseEpisodes(await getHtml(site, `${site.url}/play/${animeRefSchema.parse(ref)}`));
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
export async function fetchStreamUrl(site: Site, episodeId: string): Promise<string> {
  const url = `${site.url}/api/episode/serverPlayerAnimeWorld?${new URLSearchParams({ id: episodeId })}`;
  const res = await request(site, url);
  if (!res.ok) throw new ExternalApiError(`Player ${site.name} non disponibile (${res.status})`);
  const stream = parseStreamUrl(await res.text());
  if (!stream) throw new ExternalApiError(`Video non trovato su ${site.name}`);
  return stream;
}
