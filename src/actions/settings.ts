"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { deleteSite, findSiteConflict, insertSite, moveSite, setSiteEnabled, updateSite } from "@/lib/db/queries/sites";
import { ExternalApiError } from "@/lib/external/errors";
import { editSiteSchema, newSiteSchema, siteIdSchema } from "@/lib/site-schema";
import { testSite } from "@/lib/streaming";
import type { ActionState } from "./anime";

export type SiteFormState = { ok: boolean; message?: string; errors?: { name?: string; url?: string; engine?: string } } | null;

const CONFLICTS = {
  name: { name: "Esiste già una fonte con questo nome" },
  url: { url: "Esiste già una fonte con questo indirizzo" },
};

function fieldErrors(error: z.ZodError): SiteFormState {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) errors[String(issue.path[0])] ??= issue.message;
  return { ok: false, errors };
}

/** Sites show up in the watch pages too. */
function revalidateSites() {
  revalidatePath("/", "layout");
}

export async function addSiteAction(_prev: SiteFormState, formData: FormData): Promise<SiteFormState> {
  const parsed = newSiteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fieldErrors(parsed.error);
  const conflict = findSiteConflict(parsed.data.name, parsed.data.url);
  if (conflict) return { ok: false, errors: CONFLICTS[conflict] };
  insertSite(parsed.data);
  revalidateSites();
  return { ok: true, message: "Fonte aggiunta" };
}

export async function editSiteAction(_prev: SiteFormState, formData: FormData): Promise<SiteFormState> {
  const parsed = editSiteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fieldErrors(parsed.error);
  const { id, name, url } = parsed.data;
  const conflict = findSiteConflict(name, url, id);
  if (conflict) return { ok: false, errors: CONFLICTS[conflict] };
  const found = updateSite(id, { name, url });
  revalidateSites();
  return found ? { ok: true, message: "Fonte aggiornata" } : { ok: false, message: "Questa fonte non esiste più" };
}

export async function setSiteEnabledAction(id: number, enabled: boolean): Promise<void> {
  setSiteEnabled(siteIdSchema.parse(id), z.boolean().parse(enabled));
  revalidateSites();
}

export async function moveSiteAction(id: number, direction: "up" | "down"): Promise<void> {
  moveSite(siteIdSchema.parse(id), z.enum(["up", "down"]).parse(direction));
  revalidateSites();
}

export async function deleteSiteAction(id: number): Promise<void> {
  deleteSite(siteIdSchema.parse(id));
  revalidateSites();
}

/** Checks that the server can reach the site and read its search results. */
export async function testSiteAction(id: number): Promise<ActionState> {
  const siteId = siteIdSchema.parse(id);
  try {
    await testSite(siteId);
    return { ok: true, message: "La fonte funziona" };
  } catch (error) {
    console.error(error);
    return { ok: false, message: error instanceof ExternalApiError ? error.message : "Qualcosa è andato storto, riprova" };
  }
}
