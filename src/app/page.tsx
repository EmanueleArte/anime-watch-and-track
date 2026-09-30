import Link from "next/link";
import { PlusIcon, SearchIcon, TvIcon } from "lucide-react";
import { AnimeCard } from "@/components/AnimeCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { countAnimesByStatus, listAnimesByStatus } from "@/lib/db/queries/animes";
import { WATCH_STATUSES, WATCH_STATUS_LABELS, type WatchStatus } from "@/types/anime";

function parseStatus(value: string | string[] | undefined): WatchStatus {
  return WATCH_STATUSES.find((s) => s === value) ?? "watching";
}

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[] }>;
}) {
  const status = parseStatus((await searchParams).status);
  const counts = countAnimesByStatus();
  const animes = listAnimesByStatus(status);

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold sm:text-4xl">La mia lista</h1>
        <Button asChild size="lg">
          <Link href="/search">
            <PlusIcon data-icon="inline-start" />
            Aggiungi anime
          </Link>
        </Button>
      </div>

      {/* Links, not ARIA tabs: the selected status lives in the URL. */}
      <nav
        aria-label="Stato"
        className="mb-7 flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg bg-muted p-1 text-muted-foreground"
      >
        {WATCH_STATUSES.map((s) => (
          <Link
            key={s}
            href={`/?status=${s}`}
            aria-current={s === status ? "page" : undefined}
            className="group/tab inline-flex min-h-9 items-center gap-2 rounded-md px-3.5 font-medium whitespace-nowrap transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-card aria-[current=page]:font-semibold aria-[current=page]:text-foreground aria-[current=page]:shadow-sm"
          >
            {WATCH_STATUS_LABELS[s]}
            <Badge
              variant="outline"
              className="min-w-6 border-transparent bg-border px-1.5 tabular-nums group-aria-[current=page]/tab:bg-primary group-aria-[current=page]/tab:text-primary-foreground"
            >
              {counts[s]}
            </Badge>
          </Link>
        ))}
      </nav>

      {animes.length === 0 ? (
        <Empty className="border py-14">
          <EmptyHeader>
            <EmptyMedia variant="icon" className="size-14 rounded-full bg-brand-soft text-brand [&_svg]:size-7!">
              <TvIcon />
            </EmptyMedia>
            <EmptyTitle className="text-base">Lista vuota</EmptyTitle>
            <EmptyDescription>Nessun anime in &ldquo;{WATCH_STATUS_LABELS[status]}&rdquo;.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild variant="outline" size="lg">
              <Link href="/search">
                <SearchIcon data-icon="inline-start" />
                Cercane uno
              </Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(165px,1fr))] gap-x-4 gap-y-5 max-[420px]:grid-cols-2 max-[420px]:gap-3">
          {animes.map((anime) => (
            <AnimeCard key={anime.id} anime={anime} />
          ))}
        </div>
      )}
    </>
  );
}
