import { z } from "zod";
import { STREAM_ENGINES } from "@/types/anime";

/** Site address reduced to its https origin; the scheme can be left out ("www.example.com/anime" works too). */
export const siteUrlSchema = z
  .string()
  .trim()
  .min(1, "Inserisci l'indirizzo del sito")
  .max(300, "Indirizzo troppo lungo")
  .transform((value, ctx) => {
    const text = /^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`;
    try {
      const url = new URL(text);
      if (url.protocol === "https:" && !url.username && !url.password && url.hostname.includes(".")) return url.origin;
    } catch {
      // Reported below.
    }
    ctx.addIssue({ code: "custom", message: "Indirizzo non valido: usa un link https, come https://www.esempio.it" });
    return z.NEVER;
  });

export const siteNameSchema = z.string().trim().min(1, "Inserisci un nome").max(40, "Il nome può avere al massimo 40 caratteri");

export const siteIdSchema = z.coerce.number().int().positive();

export const newSiteSchema = z.object({
  name: siteNameSchema,
  url: siteUrlSchema,
  engine: z.enum(STREAM_ENGINES, "Scegli il tipo di sito"),
});

export const editSiteSchema = z.object({ id: siteIdSchema, name: siteNameSchema, url: siteUrlSchema });
