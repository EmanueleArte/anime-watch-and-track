"use client";

import { useOptimistic, useTransition } from "react";
import Link from "next/link";
import { CheckCheckIcon, PlayIcon, TvIcon } from "lucide-react";
import { toast } from "sonner";
import { markWatchedUpToAction, setEpisodeWatchedAction } from "@/actions/anime";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

export type EpisodeItem = {
  number: number;
  title: string | null;
  airedLabel: string | null;
  filler: boolean;
  recap: boolean;
  watched: boolean;
  released: boolean;
};

type Update = { type: "toggle"; number: number; watched: boolean } | { type: "upTo"; number: number };

function applyUpdate(episodes: EpisodeItem[], update: Update): EpisodeItem[] {
  return episodes.map((ep) => {
    if (update.type === "toggle") return ep.number === update.number ? { ...ep, watched: update.watched } : ep;
    return ep.number <= update.number ? { ...ep, watched: true } : ep;
  });
}

export function EpisodeList({ malId, episodes }: { malId: number; episodes: EpisodeItem[] }) {
  const [optimistic, addUpdate] = useOptimistic(episodes, applyUpdate);
  const [, startTransition] = useTransition();

  function run(update: Update) {
    startTransition(async () => {
      addUpdate(update);
      try {
        if (update.type === "toggle") await setEpisodeWatchedAction(malId, update.number, update.watched);
        else await markWatchedUpToAction(malId, update.number);
      } catch {
        toast.error("Salvataggio non riuscito, riprova");
      }
    });
  }

  if (optimistic.length === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <TvIcon />
          </EmptyMedia>
          <EmptyTitle>Nessun episodio</EmptyTitle>
          <EmptyDescription>Nessun episodio disponibile per ora.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  const watched = optimistic.filter((e) => e.watched).length;

  return (
    <section aria-labelledby="episodes-heading">
      <div className="mb-2.5 flex items-baseline justify-between gap-4">
        <h2 id="episodes-heading" className="text-xl font-semibold">
          Episodi
        </h2>
        <span className="text-sm text-muted-foreground tabular-nums">
          {watched} / {optimistic.length} visti
        </span>
      </div>
      <Progress value={(watched / optimistic.length) * 100} className="mb-4 h-2" aria-hidden="true" />
      <Card className="gap-0 py-0 shadow-sm">
        <ol className="divide-y">
          {optimistic.map((ep) => {
            const id = `episode-${ep.number}`;
            return (
              <li
                key={ep.number}
                className={cn(
                  "flex min-h-13 items-center gap-4 px-3.5 transition-colors hover:bg-muted/60 max-sm:flex-wrap max-sm:gap-x-4 max-sm:pb-1.5",
                  !ep.released && "opacity-55",
                )}
              >
                <label htmlFor={id} className="flex min-h-13 min-w-0 flex-1 cursor-pointer items-center gap-3.5">
                  <Checkbox
                    id={id}
                    checked={ep.watched}
                    onCheckedChange={(checked) => run({ type: "toggle", number: ep.number, watched: checked === true })}
                    className="size-5.5 rounded-md border-2 [&_svg]:size-3.5!"
                  />
                  <span className="w-9 shrink-0 text-right font-semibold text-muted-foreground tabular-nums">
                    {ep.number}
                  </span>
                  <span className={cn("min-w-0", ep.watched && "text-muted-foreground")}>
                    {ep.title ?? `Episodio ${ep.number}`}
                    {ep.filler && <EpisodeTag>filler</EpisodeTag>}
                    {ep.recap && <EpisodeTag>riassunto</EpisodeTag>}
                    {!ep.released && <EpisodeTag>non ancora uscito</EpisodeTag>}
                  </span>
                </label>
                <span className="text-sm whitespace-nowrap text-muted-foreground tabular-nums max-sm:ml-21">
                  {ep.airedLabel}
                </span>
                {ep.released && (
                  <Button asChild variant="ghost" size="icon-lg" className="text-brand hover:bg-brand-soft hover:text-brand">
                    <Link href={`/anime/${malId}/watch/${ep.number}`} aria-label={`Guarda l'episodio ${ep.number}`}>
                      <PlayIcon className="fill-current" />
                    </Link>
                  </Button>
                )}
                {!ep.watched && ep.number > 1 && (
                  <Button
                    variant="ghost"
                    className="text-brand hover:bg-brand-soft hover:text-brand"
                    onClick={() => run({ type: "upTo", number: ep.number })}
                    aria-label={`Segna visti fino all'episodio ${ep.number}`}
                  >
                    <CheckCheckIcon data-icon="inline-start" />
                    visti fino a qui
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
      </Card>
    </section>
  );
}

function EpisodeTag({ children }: { children: React.ReactNode }) {
  return (
    <Badge variant="secondary" className="ml-2 rounded-sm align-[0.1em] text-muted-foreground">
      {children}
    </Badge>
  );
}
