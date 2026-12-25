import { Suspense } from "react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeftIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  SearchIcon,
  SearchXIcon,
  VideoOffIcon,
} from "lucide-react";
import { EpisodePlayer } from "@/components/EpisodePlayer";
import { SourceChoiceForm } from "@/components/SourceChoiceForm";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { getAnimeByMalId } from "@/lib/db/queries/animes";
import { listEpisodes } from "@/lib/db/queries/episodes";
import { listEnabledSites } from "@/lib/db/queries/sites";
import { ExternalApiError } from "@/lib/external/errors";
import { getCurrentSource, resolveEpisodeStream, searchSources, type EpisodeStream, type SourceResult } from "@/lib/streaming";
import { cn } from "@/lib/utils";
import {
  STREAM_LANGUAGES,
  STREAM_LANGUAGE_LABELS,
  type StreamLanguage,
} from "@/types/anime";

type Params = { malId: string; episode: string };
type SearchParams = { lingua?: string | string[]; fonte?: string | string[]; cerca?: string | string[] };
type Props = { params: Promise<Params>; searchParams: Promise<SearchParams> };

function parseId(value: string): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) notFound();
  return id;
}

function single(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

function parseLanguage(value: string): StreamLanguage {
  return (STREAM_LANGUAGES as readonly string[]).includes(value) ? (value as StreamLanguage) : "sub";
}

function watchHref(malId: number, episode: number, language: StreamLanguage, extra: Record<string, string> = {}) {
  const query = new URLSearchParams({ ...(language === "sub" ? {} : { lingua: language }), ...extra });
  const qs = query.toString();
  return `/anime/${malId}/watch/${episode}${qs ? `?${qs}` : ""}`;
}

function errorMessage(error: unknown): string {
  return error instanceof ExternalApiError ? error.message : "Qualcosa è andato storto, riprova";
}

// The video CDN may reject foreign referrers: send none from this page.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { malId, episode } = await params;
  const anime = getAnimeByMalId(parseId(malId));
  return {
    title: anime ? `${anime.title} · Ep. ${parseId(episode)}` : "Guarda",
    referrer: "no-referrer",
  };
}

export default async function WatchPage({ params, searchParams }: Props) {
  const { malId: rawMalId, episode: rawEpisode } = await params;
  const malId = parseId(rawMalId);
  const number = parseId(rawEpisode);
  const query = await searchParams;
  const language = parseLanguage(single(query.lingua));
  const picking = single(query.fonte) === "scegli";

  const anime = getAnimeByMalId(malId);
  if (!anime) notFound();
  const episodes = listEpisodes(anime.id);
  const index = episodes.findIndex((e) => e.number === number);
  if (index === -1) notFound();
  const episode = episodes[index];
  const prev = episodes[index - 1];
  const next = episodes[index + 1];

  let stream: EpisodeStream | null = null;
  let error: string | null = null;
  if (!picking) {
    try {
      stream = await resolveEpisodeStream(malId, number, language);
    } catch (e) {
      console.error(e);
      error = errorMessage(e);
    }
  }
  const currentSource = stream && stream.status !== "unmatched" ? stream : getCurrentSource(anime.id, language);
  // One site being down must not hide the others: after an error too, let the user pick a source.
  const showPicker = picking || stream?.status === "unmatched" || (error !== null && listEnabledSites().length > 0);
  const keyword = single(query.cerca).trim().slice(0, 100) || anime.title;

  return (
    <div className="mx-auto max-w-[960px]">
      <Button asChild variant="ghost" size="lg" className="-ml-3 mb-2 max-w-full text-muted-foreground sm:mb-3">
        <Link href={`/anime/${malId}`}>
          <ArrowLeftIcon data-icon="inline-start" />
          <span className="truncate">{anime.title}</span>
        </Link>
      </Button>

      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-3 gap-y-3.5">
        <div className="min-w-0">
          <p className="text-sm font-semibold tracking-wide text-brand uppercase">Episodio {number}</p>
          <h1 className="text-2xl font-bold text-balance sm:text-3xl">{episode.title ?? `Episodio ${number}`}</h1>
        </div>
        <nav aria-label="Lingua audio" className="flex rounded-lg border bg-muted p-1 max-sm:w-full">
          {STREAM_LANGUAGES.map((lang) => (
            <Link
              key={lang}
              href={watchHref(malId, number, lang)}
              aria-current={lang === language ? "page" : undefined}
              className="inline-flex min-h-11 items-center justify-center rounded-md px-3.5 text-sm max-sm:flex-1 sm:min-h-10 font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-background aria-[current=page]:text-foreground aria-[current=page]:shadow-sm"
            >
              {STREAM_LANGUAGE_LABELS[lang]}
            </Link>
          ))}
        </nav>
      </div>

      {error && (
        <Alert variant="destructive" className="border-destructive/30 bg-destructive/10">
          <CircleAlertIcon />
          <AlertTitle>Video non disponibile</AlertTitle>
          <AlertDescription>
            <p>{error}</p>
            <div className="flex flex-wrap gap-x-5">
              <Link href={watchHref(malId, number, language)} className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
                Riprova
              </Link>
              <Link href="/settings" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
                Gestisci le fonti
              </Link>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {stream?.status === "ok" && (
        <EpisodePlayer
          key={`${number}-${language}`}
          src={stream.url}
          malId={malId}
          episode={number}
          watched={episode.watchedAt !== null}
        />
      )}

      {stream?.status === "missing" && (
        <Empty className="aspect-video border bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <VideoOffIcon />
            </EmptyMedia>
            <EmptyTitle>Episodio non ancora disponibile</EmptyTitle>
            <EmptyDescription>
              L&apos;episodio {number} non è presente su {stream.site.name} in {STREAM_LANGUAGE_LABELS[language]}. Se la fonte
              è sbagliata puoi cambiarla.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
          {prev ? (
            <Button asChild variant="outline" size="lg">
              <Link href={watchHref(malId, prev.number, language)}>
                <ChevronLeftIcon data-icon="inline-start" />
                Ep. {prev.number}
              </Link>
            </Button>
          ) : null}
          {next ? (
            <Button asChild size="lg">
              <Link href={watchHref(malId, next.number, language)}>
                Ep. {next.number}
                <ChevronRightIcon data-icon="inline-end" />
              </Link>
            </Button>
          ) : null}
        </div>
        {currentSource && !showPicker && (
          <p className="text-sm text-muted-foreground max-sm:w-full">
            Fonte: <span className="font-medium text-foreground">{currentSource.source.title}</span> (
            {currentSource.site.name}) ·{" "}
            <Link
              href={watchHref(malId, number, language, { fonte: "scegli" })}
              className="inline-flex min-h-11 items-center font-medium text-brand underline-offset-4 hover:underline"
            >
              Cambia fonte
            </Link>
          </p>
        )}
      </div>

      {showPicker && (
        // The search can wait for a site that is down: stream it, so the rest of the page shows at once.
        <Suspense key={`${language}:${keyword}`} fallback={<SourcePickerSkeleton />}>
          <SourcePicker
            malId={malId}
            language={language}
            episode={number}
            keyword={keyword}
            unmatched={stream?.status === "unmatched"}
            canGoBack={picking}
            current={currentSource ? { siteId: currentSource.site.id, ref: currentSource.source.ref } : null}
          />
        </Suspense>
      )}
    </div>
  );
}

function SourcePickerSkeleton() {
  return (
    <div className="mt-8" role="status" aria-busy="true" aria-label="Ricerca delle fonti in corso">
      <Skeleton className="h-7 w-44" />
      <Skeleton className="mt-2 mb-4 h-5 w-72 max-w-full" />
      <Skeleton className="mb-4 h-10 w-full" />
      <Skeleton className="h-45 w-full rounded-xl" />
    </div>
  );
}

async function SourcePicker({
  malId,
  language,
  episode,
  keyword,
  unmatched,
  canGoBack,
  current,
}: {
  malId: number;
  language: StreamLanguage;
  episode: number;
  keyword: string;
  unmatched: boolean;
  canGoBack: boolean;
  current: { siteId: number; ref: string } | null;
}) {
  let results: SourceResult[] = [];
  let error: string | null = null;
  try {
    results = await searchSources(keyword, language);
  } catch (e) {
    console.error(e);
    error = errorMessage(e);
  }
  const doneHref = watchHref(malId, episode, language);
  const siteNames = new Intl.ListFormat("it").format(listEnabledSites().map((s) => s.name));

  return (
    <section aria-labelledby="source-heading" className="mt-8">
      <h2 id="source-heading" className="text-xl font-semibold">
        {unmatched ? "Anime non trovato" : "Scegli la fonte"}
      </h2>
      <p className="mt-1 mb-4 text-muted-foreground">
        {unmatched
          ? `Nessun risultato ${STREAM_LANGUAGE_LABELS[language]} corrisponde a questo anime. Cercalo e scegli quello giusto.`
          : `Risultati ${STREAM_LANGUAGE_LABELS[language]}${siteNames && ` su ${siteNames}`}.`}{" "}
        Il sito che scegli diventa la fonte principale per tutti gli anime.
      </p>

      <Form role="search" className="mb-4 flex gap-2 max-[420px]:flex-col" action={`/anime/${malId}/watch/${episode}`}>
        {language !== "sub" && <input type="hidden" name="lingua" value={language} />}
        <input type="hidden" name="fonte" value="scegli" />
        <label htmlFor="source-search" className="sr-only">
          Titolo da cercare
        </label>
        <Input id="source-search" name="cerca" defaultValue={keyword} className="h-10 flex-1" autoComplete="off" />
        <Button type="submit" variant="outline" size="lg">
          <SearchIcon data-icon="inline-start" />
          Cerca
        </Button>
      </Form>

      {error && (
        <Alert variant="destructive" className="border-destructive/30 bg-destructive/10">
          <CircleAlertIcon />
          <AlertTitle>Ricerca non disponibile</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {!error && results.length === 0 && (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchXIcon />
            </EmptyMedia>
            <EmptyTitle>Nessun risultato per &ldquo;{keyword}&rdquo;</EmptyTitle>
            <EmptyDescription>Prova il titolo giapponese, quello inglese o meno parole.</EmptyDescription>
          </EmptyHeader>
          {canGoBack && (
            <EmptyContent>
              <Button asChild variant="outline">
                <Link href={doneHref}>Torna al video</Link>
              </Button>
            </EmptyContent>
          )}
        </Empty>
      )}
      {results.length > 0 && (
        <Card className="gap-0 py-0 shadow-sm">
          <ul className="divide-y">
            {results.map((r) => {
              const isCurrent = r.site.id === current?.siteId && r.ref === current.ref;
              return (
              <li
                key={`${r.site.id}:${r.ref}`}
                className={cn("flex min-h-15 items-center gap-3 px-3.5 py-2 sm:gap-4 sm:px-4", isCurrent && "bg-brand-soft/60")}
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium break-words">{r.title}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground tabular-nums">
                    <Badge variant="secondary">{r.site.name}</Badge>
                    {r.episodes && <span>{r.episodes} episodi</span>}
                  </p>
                </div>
                <SourceChoiceForm
                  malId={malId}
                  language={language}
                  siteId={r.site.id}
                  source={{ ref: r.ref, title: r.title }}
                  doneHref={doneHref}
                  current={isCurrent}
                />
              </li>
              );
            })}
          </ul>
        </Card>
      )}
    </section>
  );
}
