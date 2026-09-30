export const WATCH_STATUSES = ["watching", "plan_to_watch", "completed"] as const;
export type WatchStatus = (typeof WATCH_STATUSES)[number];

export const WATCH_STATUS_LABELS: Record<WatchStatus, string> = {
  watching: "Sto guardando",
  plan_to_watch: "Da vedere",
  completed: "Visti",
};

export type AiringStatus = "airing" | "finished" | "upcoming";

export const AIRING_STATUS_LABELS: Record<AiringStatus, string> = {
  airing: "In corso",
  finished: "Concluso",
  upcoming: "Non ancora uscito",
};

/** Anime metadata as fetched from the external sources, independent of the library. */
export type AnimeInfo = {
  malId: number;
  anilistId: number | null;
  title: string;
  titleEnglish: string | null;
  imageUrl: string | null;
  synopsis: string | null;
  airingStatus: AiringStatus;
  totalEpisodes: number | null;
  airedFrom: string | null;
  airedTo: string | null;
  nextEpisodeNumber: number | null;
  nextEpisodeAt: string | null;
};

export type Anime = AnimeInfo & {
  id: number;
  status: WatchStatus;
  syncedAt: string;
  watchedCount: number;
  episodeCount: number;
};

export type EpisodeInfo = {
  number: number;
  title: string | null;
  airedAt: string | null;
  filler: boolean;
  recap: boolean;
};

export type Episode = EpisodeInfo & {
  watchedAt: string | null;
};

/** Streaming sites, in the order they are tried. */
export const STREAM_PROVIDERS = ["animeworld", "animeunity"] as const;
export type StreamProvider = (typeof STREAM_PROVIDERS)[number];

export const STREAM_PROVIDER_LABELS: Record<StreamProvider, string> = {
  animeworld: "AnimeWorld",
  animeunity: "AnimeUnity",
};

export const STREAM_LANGUAGES =["sub", "dub"] as const;
export type StreamLanguage = (typeof STREAM_LANGUAGES)[number];

export const STREAM_LANGUAGE_LABELS: Record<StreamLanguage, string> = {
  sub: "Sub ITA",
  dub: "Doppiato ITA",
};
