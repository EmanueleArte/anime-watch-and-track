"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { animeRefSchema } from "@/lib/external/animeworld";
import { ExternalApiError } from "@/lib/external/errors";
import { chooseSource } from "@/lib/streaming";
import { STREAM_LANGUAGES } from "@/types/anime";
import type { ActionState } from "./anime";

const sourceSchema = z.object({
  malId: z.coerce.number().int().positive(),
  language: z.enum(STREAM_LANGUAGES),
  ref: animeRefSchema,
  title: z.string().trim().min(1).max(300),
});

export async function chooseSourceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = sourceSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: "Dati non validi" };
  const { malId, language, ref, title } = parsed.data;
  try {
    await chooseSource(malId, language, { ref, title });
  } catch (error) {
    console.error(error);
    return {
      ok: false,
      message: error instanceof ExternalApiError ? error.message : "Qualcosa è andato storto, riprova",
    };
  }
  revalidatePath(`/anime/${malId}`, "layout");
  return { ok: true, message: "Fonte salvata" };
}
