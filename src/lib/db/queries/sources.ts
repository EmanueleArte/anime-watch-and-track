import "server-only";
import type { StreamLanguage } from "@/types/anime";
import { db } from "../index.ts";

export type AnimeSource = { ref: string; title: string };

export function getAnimeSource(animeId: number, siteId: number, language: StreamLanguage): AnimeSource | null {
  const row = db
    .prepare("SELECT ref, title FROM anime_sources WHERE anime_id = ? AND site_id = ? AND language = ?")
    .get(animeId, siteId, language) as AnimeSource | undefined;
  return row ?? null;
}

export function setAnimeSource(animeId: number, siteId: number, language: StreamLanguage, source: AnimeSource): void {
  db.prepare(
    `INSERT INTO anime_sources (anime_id, site_id, language, ref, title) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (anime_id, site_id, language) DO UPDATE SET
       ref = excluded.ref,
       title = excluded.title,
       updated_at = datetime('now')`,
  ).run(animeId, siteId, language, source.ref, source.title);
}

export function deleteAnimeSource(animeId: number, siteId: number, language: StreamLanguage): void {
  db.prepare("DELETE FROM anime_sources WHERE anime_id = ? AND site_id = ? AND language = ?").run(
    animeId,
    siteId,
    language,
  );
}

/** Forgets the matches on every site but one. */
export function deleteOtherAnimeSources(animeId: number, siteId: number, language: StreamLanguage): void {
  db.prepare("DELETE FROM anime_sources WHERE anime_id = ? AND site_id <> ? AND language = ?").run(
    animeId,
    siteId,
    language,
  );
}
