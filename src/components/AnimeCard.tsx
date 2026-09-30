import Image from "next/image";
import Link from "next/link";
import { ClockIcon, TvIcon } from "lucide-react";
import { Card, CardContent, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { formatDateTime } from "@/lib/format";
import type { Anime } from "@/types/anime";
import { AiringBadge } from "./AiringBadge";

export function AnimeCard({ anime }: { anime: Anime }) {
  const total = anime.totalEpisodes ?? anime.episodeCount;
  const progress = total > 0 ? Math.min(100, (anime.watchedCount / total) * 100) : 0;

  return (
    <Link
      href={`/anime/${anime.malId}`}
      className="group/anime rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <Card className="h-full gap-0 py-0 shadow-sm transition duration-200 group-hover/anime:shadow-xl group-hover/anime:ring-foreground/20 motion-safe:group-hover/anime:-translate-y-0.5">
        <div className="relative aspect-2/3 overflow-hidden bg-muted">
          {anime.imageUrl ? (
            <Image
              src={anime.imageUrl}
              alt=""
              fill
              sizes="(max-width: 600px) 50vw, 200px"
              className="object-cover transition-transform duration-300 motion-safe:group-hover/anime:scale-104"
            />
          ) : (
            <span className="absolute inset-0 grid place-items-center text-muted-foreground">
              <TvIcon className="size-8" aria-hidden />
            </span>
          )}
          {/* Badges over artwork need an opaque base to stay legible. */}
          <AiringBadge status={anime.airingStatus} className="absolute top-2 left-2 bg-card shadow-sm" />
        </div>
        <CardContent className="flex flex-1 flex-col gap-2 px-3 pt-3 pb-3.5">
          <CardTitle className="line-clamp-2 font-semibold">
            <h3>{anime.title}</h3>
          </CardTitle>
          <Progress
            value={progress}
            aria-label={`${anime.watchedCount} episodi visti su ${total || "?"}`}
            className="h-1.5"
          />
          <p className="text-sm text-muted-foreground tabular-nums">
            {anime.watchedCount} / {total || "?"} episodi
          </p>
          {anime.nextEpisodeNumber && anime.nextEpisodeAt && (
            <p className="flex items-start gap-1.5 text-sm font-medium text-success">
              <ClockIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>
                Ep. {anime.nextEpisodeNumber}: {formatDateTime(anime.nextEpisodeAt)}
              </span>
            </p>
          )}
        </CardContent>
      </Card>
    </Link>
  );
}
