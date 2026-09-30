import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { CalendarIcon, CheckIcon, CircleAlertIcon, LayersIcon, SearchIcon, TvIcon } from "lucide-react";
import { AddToListForm } from "@/components/AddToListForm";
import { AiringBadge } from "@/components/AiringBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { getLibraryStatuses } from "@/lib/db/queries/animes";
import { searchAnime } from "@/lib/external/anilist";
import { ExternalApiError } from "@/lib/external/errors";
import { cn } from "@/lib/utils";
import { WATCH_STATUS_LABELS, type AnimeInfo } from "@/types/anime";

export const metadata: Metadata = { title: "Cerca" };

async function search(query: string): Promise<{ results: AnimeInfo[]; error: string | null }> {
  try {
    return { results: await searchAnime(query), error: null };
  } catch (error) {
    console.error(error);
    return { results: [], error: error instanceof ExternalApiError ? error.message : "Ricerca non riuscita" };
  }
}

function SearchEmpty({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Empty className="border py-14">
      <EmptyHeader>
        <EmptyMedia variant="icon" className="size-14 rounded-full bg-brand-soft text-brand [&_svg]:size-7!">
          <SearchIcon />
        </EmptyMedia>
        <EmptyTitle className="text-base">{title}</EmptyTitle>
        <EmptyDescription>{children}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const raw = (await searchParams).q;
  const query = (typeof raw === "string" ? raw : "").trim().slice(0, 100);
  const { results, error } = query ? await search(query) : { results: [], error: null };
  const library = getLibraryStatuses();

  return (
    <>
      <div className="mb-5">
        <h1 className="text-3xl font-bold sm:text-4xl">{query ? <>Risultati per &ldquo;{query}&rdquo;</> : "Cerca"}</h1>
        {query && !error && results.length > 0 && (
          <p className="mt-1 text-muted-foreground">
            {results.length} {results.length === 1 ? "anime trovato" : "anime trovati"}
          </p>
        )}
      </div>

      {error && (
        <Alert variant="destructive" className="border-destructive/30 bg-destructive/10">
          <CircleAlertIcon />
          <AlertTitle>Ricerca non disponibile</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {!query && (
        <SearchEmpty title="Cerca un anime">Scrivi il titolo di un anime nella barra in alto e premi Invio.</SearchEmpty>
      )}
      {query && !error && results.length === 0 && (
        <SearchEmpty title={`Nessun risultato per “${query}”`}>
          Prova il titolo originale giapponese o in inglese, oppure meno parole.
        </SearchEmpty>
      )}

      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,400px),1fr))] gap-4">
        {results.map((anime, i) => {
          const status = library.get(anime.malId);
          const year = anime.airedFrom?.slice(0, 4);
          return (
            <li
              key={anime.malId}
              className="animate-in duration-500 fill-mode-both fade-in slide-in-from-bottom-2"
              style={{ animationDelay: `${Math.min(i, 12) * 40}ms` }}
            >
              <Card
                className={cn(
                  "group/result relative isolate h-full flex-row gap-4 p-3.5 shadow-sm transition duration-200 hover:shadow-xl hover:ring-foreground/20 motion-safe:hover:-translate-y-0.5 max-sm:gap-3.5 max-sm:p-3",
                  status && "ring-success/40",
                )}
              >
                {/* Faint blurred cover tinting the card, like the detail page header. */}
                {anime.imageUrl && (
                  <div
                    className="pointer-events-none absolute inset-0 -z-10 opacity-[calc(var(--backdrop-opacity)*0.8)] mask-r-from-0% mask-r-to-75%"
                    aria-hidden="true"
                  >
                    <Image src={anime.imageUrl} alt="" fill sizes="120px" className="scale-130 object-cover blur-[28px] saturate-150" />
                  </div>
                )}
                <Link
                  href={`/anime/${anime.malId}`}
                  tabIndex={-1}
                  aria-hidden="true"
                  className="relative aspect-2/3 h-full w-auto shrink-0 overflow-hidden max-sm:max-w-28 rounded-lg bg-muted shadow-lg"
                >
                  {anime.imageUrl ? (
                    <Image
                      src={anime.imageUrl}
                      alt=""
                      fill
                      sizes="(max-width: 640px) 160px, 220px"
                      className="object-cover transition-transform duration-300 motion-safe:group-hover/result:scale-106"
                    />
                  ) : (
                    <span className="absolute inset-0 grid place-items-center text-muted-foreground">
                      <TvIcon className="size-7" />
                    </span>
                  )}
                </Link>
                <div className="flex min-w-0 flex-1 flex-col gap-2.5">
                  <div>
                    <Link href={`/anime/${anime.malId}`} className="rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                      <h3 className="line-clamp-2 text-lg font-bold transition-colors group-hover/result:text-brand">
                        {anime.title}
                      </h3>
                    </Link>
                    {anime.titleEnglish && anime.titleEnglish !== anime.title && (
                      <p className="mt-0.5 truncate text-sm text-muted-foreground">{anime.titleEnglish}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <AiringBadge status={anime.airingStatus} />
                    {year && (
                      <Badge variant="secondary" className="font-semibold tabular-nums">
                        <CalendarIcon className="text-muted-foreground" />
                        {year}
                      </Badge>
                    )}
                    <Badge variant="secondary" className="font-semibold tabular-nums">
                      <LayersIcon className="text-muted-foreground" />
                      {anime.totalEpisodes ?? "?"} ep.
                    </Badge>
                  </div>
                  {anime.synopsis && (
                    <p className="line-clamp-3 text-sm text-secondary-foreground max-sm:line-clamp-2">{anime.synopsis}</p>
                  )}
                  <div className="mt-auto flex flex-col gap-2.5">
                    <Separator />
                    {status ? (
                      <Badge className="h-7 bg-success-soft px-3 text-sm font-semibold text-success">
                        <CheckIcon />
                        In lista: {WATCH_STATUS_LABELS[status]}
                      </Badge>
                    ) : (
                      <AddToListForm malId={anime.malId} />
                    )}
                  </div>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
    </>
  );
}
