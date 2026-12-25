import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { ClockIcon, PlayIcon, TvIcon } from "lucide-react";
import { AddToListForm } from "@/components/AddToListForm";
import { AiringBadge } from "@/components/AiringBadge";
import { AnimeActions } from "@/components/AnimeActions";
import { EpisodeList, type EpisodeItem } from "@/components/EpisodeList";
import { StatusSelect } from "@/components/StatusSelect";
import { Button } from "@/components/ui/button";
import { getAnimeByMalId } from "@/lib/db/queries/animes";
import { listEpisodes } from "@/lib/db/queries/episodes";
import { fetchAnime } from "@/lib/external/anilist";
import { NotFoundError } from "@/lib/external/errors";
import { formatDate, formatDateTime } from "@/lib/format";
import { isStale, needsEpisodeSync, syncAnime, syncEpisodesInBackground } from "@/lib/library";
import { cn } from "@/lib/utils";
import type { Anime, AnimeInfo, Episode } from "@/types/anime";

type Props = { params: Promise<{ malId: string }> };

function parseMalId(value: string): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) notFound();
  return id;
}

/** Library anime, re-synced first if its airing data is out of date. */
async function loadLibraryAnime(malId: number): Promise<Anime | null> {
  const anime = getAnimeByMalId(malId);
  if (anime && isStale(anime)) {
    try {
      await syncAnime(malId, anime.status);
      return getAnimeByMalId(malId);
    } catch (error) {
      console.error(error); // keep showing cached data
    }
  }
  return anime;
}

async function loadPreview(malId: number): Promise<AnimeInfo> {
  try {
    return await fetchAnime(malId);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
}

// Evaluated on the server so the released flag does not differ between server and client render.
function toEpisodeItems(anime: Anime, episodes: Episode[], now = Date.now()): EpisodeItem[] {
  return episodes.map((ep) => ({
    number: ep.number,
    title: ep.title,
    airedLabel: formatDate(ep.airedAt),
    filler: ep.filler,
    recap: ep.recap,
    watched: ep.watchedAt !== null,
    released: ep.airedAt
      ? new Date(ep.airedAt).getTime() <= now
      : anime.nextEpisodeNumber === null || ep.number < anime.nextEpisodeNumber,
  }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const anime = getAnimeByMalId(parseMalId((await params).malId));
  return { title: anime?.title ?? "Anime" };
}

function Fact({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("rounded-lg border bg-card px-3.5 py-2 shadow-xs", wide && "col-span-2 sm:col-span-1")}>
      <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</dt>
      <dd className="mt-0.5 font-semibold">{children}</dd>
    </div>
  );
}

function AnimeHeader({ info, children }: { info: AnimeInfo; children: React.ReactNode }) {
  const aired = [formatDate(info.airedFrom), formatDate(info.airedTo)].filter(Boolean).join(" – ");
  return (
    <header className="relative isolate -mx-4 -mt-5 mb-8 flex gap-8 px-4 py-6 sm:-mt-8 sm:mb-10 sm:py-8 max-sm:flex-col max-sm:gap-5">
      {info.imageUrl && (
        <div
          className="absolute inset-0 -z-10 overflow-hidden opacity-(--backdrop-opacity) mask-b-from-30%"
          aria-hidden="true"
        >
          <Image src={info.imageUrl} alt="" fill sizes="100vw" className="scale-120 object-cover blur-[40px] saturate-130" />
        </div>
      )}
      <div className="relative aspect-2/3 w-55 shrink-0 self-start overflow-hidden rounded-2xl bg-muted shadow-xl max-sm:w-36 max-sm:self-center">
        {info.imageUrl ? (
          <Image
            src={info.imageUrl}
            alt=""
            fill
            sizes="(max-width: 640px) 160px, 220px"
            priority
            className="object-cover"
          />
        ) : (
          <span className="absolute inset-0 grid place-items-center text-muted-foreground">
            <TvIcon className="size-10" />
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <h1 className="mb-1 text-2xl font-bold max-sm:text-center sm:text-4xl">{info.title}</h1>
        {info.titleEnglish && info.titleEnglish !== info.title && (
          <p className="text-muted-foreground max-sm:text-center">{info.titleEnglish}</p>
        )}
        <dl className="my-5 grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:gap-3">
          <Fact label="Uscita">
            <AiringBadge status={info.airingStatus} />
          </Fact>
          <Fact label="Episodi">
            <span className="tabular-nums">{info.totalEpisodes ?? "?"}</span>
          </Fact>
          {aired && <Fact label="In onda" wide>{aired}</Fact>}
          {info.nextEpisodeNumber && info.nextEpisodeAt && (
            <Fact label="Prossimo" wide>
              <span className="flex items-start gap-1.5 text-success">
                <ClockIcon className="mt-1 size-3.5 shrink-0" aria-hidden />
                <span>
                  Ep. {info.nextEpisodeNumber} · {formatDateTime(info.nextEpisodeAt)}
                </span>
              </span>
            </Fact>
          )}
        </dl>
        {children}
        {info.synopsis && (
          <p className="max-w-[70ch] whitespace-pre-line text-secondary-foreground">{info.synopsis}</p>
        )}
      </div>
    </header>
  );
}

export default async function AnimePage({ params }: Props) {
  const malId = parseMalId((await params).malId);
  const anime = await loadLibraryAnime(malId);

  if (!anime) {
    const preview = await loadPreview(malId);
    return (
      <AnimeHeader info={preview}>
        <div className="mb-5">
          <p className="mb-2.5 text-sm text-muted-foreground">Aggiungilo alla lista per seguire gli episodi.</p>
          <AddToListForm malId={malId} />
        </div>
      </AnimeHeader>
    );
  }

  const stored = listEpisodes(anime.id);
  // Shown from the next visit: the page never waits for titles and dates.
  if (needsEpisodeSync(anime, stored)) after(() => syncEpisodesInBackground(malId));
  const episodes = toEpisodeItems(anime, stored);
  const released = episodes.filter((e) => e.released);
  // First unwatched released episode, or the first one when starting over.
  const upNext = released.find((e) => !e.watched) ?? released[0];

  return (
    <>
      <AnimeHeader info={anime}>
        <div className="mb-5 flex flex-wrap items-center gap-3 max-sm:flex-col max-sm:items-stretch">
          {upNext && (
            <Button asChild size="lg" className="max-sm:h-12 max-sm:text-base">
              <Link href={`/anime/${malId}/watch/${upNext.number}`}>
                <PlayIcon data-icon="inline-start" className="fill-current" />
                {anime.watchedCount > 0 ? "Continua" : "Guarda"} · Ep. {upNext.number}
              </Link>
            </Button>
          )}
          <StatusSelect malId={malId} status={anime.status} />
          <AnimeActions malId={malId} title={anime.title} />
        </div>
      </AnimeHeader>
      <EpisodeList malId={malId} episodes={episodes} />
    </>
  );
}
