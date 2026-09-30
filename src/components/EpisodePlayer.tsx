"use client";

import { useEffect, useRef, useState } from "react";
import { CircleAlertIcon, ExternalLinkIcon } from "lucide-react";
import { toast } from "sonner";
import { setEpisodeWatchedAction } from "@/actions/anime";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

// Past this share of the video the episode counts as watched.
const WATCHED_RATIO = 0.9;
const SAVE_EVERY_S = 5;

function readPosition(key: string): number {
  try {
    return Number(localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}

function writePosition(key: string, seconds: number | null): void {
  try {
    if (seconds === null) localStorage.removeItem(key);
    else localStorage.setItem(key, String(Math.floor(seconds)));
  } catch {
    // Storage unavailable (private mode): resuming is a convenience only.
  }
}

export function EpisodePlayer({
  src,
  malId,
  episode,
  watched,
}: {
  src: string;
  malId: number;
  episode: number;
  watched: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const markedRef = useRef(watched);
  const lastSaveRef = useRef(0);
  const [failed, setFailed] = useState(false);
  const key = `anime-watch:position:${malId}:${episode}`;

  useEffect(() => {
    markedRef.current = watched;
  }, [watched]);

  function resume() {
    const video = videoRef.current;
    if (!video) return;
    const saved = readPosition(key);
    // Skip resuming from the very start or from the credits.
    if (saved > 10 && saved < video.duration - 30) video.currentTime = saved;
  }

  function track() {
    const video = videoRef.current;
    if (!video || !video.duration) return;
    if (Math.abs(video.currentTime - lastSaveRef.current) >= SAVE_EVERY_S) {
      lastSaveRef.current = video.currentTime;
      writePosition(key, video.currentTime);
    }
    if (!markedRef.current && video.currentTime / video.duration >= WATCHED_RATIO) {
      markedRef.current = true;
      setEpisodeWatchedAction(malId, episode, true)
        .then(() => toast.success(`Episodio ${episode} segnato come visto`))
        .catch(() => {
          markedRef.current = false;
          toast.error("Salvataggio non riuscito, riprova");
        });
    }
  }

  if (failed) {
    return (
      <Alert variant="destructive" className="border-destructive/30 bg-destructive/10">
        <CircleAlertIcon />
        <AlertTitle>Impossibile riprodurre il video</AlertTitle>
        <AlertDescription>
          <p>Il browser non riesce a caricare il file. Il link potrebbe essere scaduto: ricarica la pagina.</p>
          <a
            href={src}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex min-h-11 items-center gap-1.5 font-medium underline underline-offset-4"
          >
            Apri il video in una nuova scheda
            <ExternalLinkIcon className="size-4" aria-hidden />
          </a>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <video
      ref={videoRef}
      src={src}
      controls
      playsInline
      preload="metadata"
      onLoadedMetadata={resume}
      onTimeUpdate={track}
      onEnded={() => writePosition(key, null)}
      onError={() => setFailed(true)}
      className="aspect-video w-full rounded-xl bg-black shadow-lg max-sm:-mx-4 max-sm:w-[calc(100%+2rem)] max-sm:max-w-none max-sm:rounded-none"
      aria-label={`Episodio ${episode}`}
    />
  );
}
