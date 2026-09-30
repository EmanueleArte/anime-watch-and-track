import "server-only";
import type { StreamLanguage } from "@/types/anime";
import { db } from "../index.ts";

export type StreamProvider = "animeworld";

export type AnimeSource = { ref: string; title: string };

export function getAnimeSource(
  animeId: number,
  provider: StreamProvider,
  language: StreamLanguage,
): AnimeSource | null {
  const row = db
    .prepare("SELECT ref, title FROM anime_sources WHERE anime_id = ? AND provider = ? AND language = ?")
    .get(animeId, provider, language) as AnimeSource | undefined;
  return row ?? null;
}

export function setAnimeSource(
  animeId: number,
  provider: StreamProvider,
  language: StreamLanguage,
  source: AnimeSource,
): void {
  db.prepare(
    `INSERT INTO anime_sources (anime_id, provider, language, ref, title) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (anime_id, provider, language) DO UPDATE SET
       ref = excluded.ref,
       title = excluded.title,
       updated_at = datetime('now')`,
  ).run(animeId, provider, language, source.ref, source.title);
}

export function deleteAnimeSource(animeId: number, provider: StreamProvider, language: StreamLanguage): void {
  db.prepare("DELETE FROM anime_sources WHERE anime_id = ? AND provider = ? AND language = ?").run(
    animeId,
    provider,
    language,
  );
}
