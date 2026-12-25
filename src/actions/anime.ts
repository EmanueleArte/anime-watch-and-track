"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { deleteAnime } from "@/lib/db/queries/animes";
import { ExternalApiError } from "@/lib/external/errors";
import { changeStatus, setWatched, setWatchedUpTo, syncAnime, syncEpisodes, syncEpisodesInBackground } from "@/lib/library";
import { WATCH_STATUSES, type WatchStatus } from "@/types/anime";

const malIdSchema = z.coerce.number().int().positive();
const episodeSchema = z.coerce.number().int().positive();
const statusSchema = z.enum(WATCH_STATUSES);

export type ActionState = { ok: boolean; message: string } | null;

function errorMessage(error: unknown): string {
  return error instanceof ExternalApiError ? error.message : "Qualcosa è andato storto, riprova";
}

function revalidateAnime(malId: number) {
  revalidatePath("/");
  revalidatePath(`/anime/${malId}`);
}

export async function addAnimeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ malId: malIdSchema, status: statusSchema })
    .safeParse({ malId: formData.get("malId"), status: formData.get("status") });
  if (!parsed.success) return { ok: false, message: "Dati non validi" };

  try {
    await syncAnime(parsed.data.malId, parsed.data.status);
  } catch (error) {
    console.error(error);
    return { ok: false, message: errorMessage(error) };
  }
  after(() => syncEpisodesInBackground(parsed.data.malId));
  revalidateAnime(parsed.data.malId);
  revalidatePath("/search");
  return { ok: true, message: "Aggiunto alla lista" };
}

// Used with useActionState: the previous state argument is not needed.
export async function refreshAnimeAction(malId: number): Promise<ActionState> {
  const id = malIdSchema.parse(malId);
  try {
    // Existing anime keep their status: the fallback is ignored on conflict.
    await syncAnime(id, "plan_to_watch");
  } catch (error) {
    console.error(error);
    return { ok: false, message: errorMessage(error) };
  }
  let message = "Dati aggiornati";
  try {
    await syncEpisodes(id);
  } catch (error) {
    console.error(error);
    message = "Dati aggiornati, ma i titoli degli episodi non sono disponibili ora";
  }
  revalidateAnime(id);
  return { ok: true, message };
}

export async function setStatusAction(malId: number, status: WatchStatus): Promise<void> {
  const id = malIdSchema.parse(malId);
  changeStatus(id, statusSchema.parse(status));
  revalidateAnime(id);
}

export async function removeAnimeAction(malId: number): Promise<void> {
  const id = malIdSchema.parse(malId);
  deleteAnime(id);
  revalidatePath("/");
  revalidatePath("/search");
  redirect("/");
}

export async function setEpisodeWatchedAction(
  malId: number,
  episode: number,
  watched: boolean,
): Promise<void> {
  const id = malIdSchema.parse(malId);
  setWatched(id, episodeSchema.parse(episode), z.boolean().parse(watched));
  revalidateAnime(id);
}

export async function markWatchedUpToAction(malId: number, episode: number): Promise<void> {
  const id = malIdSchema.parse(malId);
  setWatchedUpTo(id, episodeSchema.parse(episode));
  revalidateAnime(id);
}
