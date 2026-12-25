"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ExternalApiError } from "@/lib/external/errors";
import { siteIdSchema } from "@/lib/site-schema";
import { chooseSource } from "@/lib/streaming";
import { STREAM_LANGUAGES } from "@/types/anime";
import type { ActionState } from "./anime";

const sourceSchema = z.object({
  malId: z.coerce.number().int().positive(),
  language: z.enum(STREAM_LANGUAGES),
  siteId: siteIdSchema,
  // The exact format depends on the site and is checked by chooseSource.
  ref: z.string().min(1).max(300),
  title: z.string().trim().min(1).max(300),
});

export async function chooseSourceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = sourceSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: "Dati non validi" };
  const { malId, language, siteId, ref, title } = parsed.data;
  try {
    await chooseSource(malId, language, siteId, { ref, title });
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
