import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnimeInfo, EpisodeInfo } from "@/types/anime";
import { db } from "./db/index.ts";
import { countAnimesByStatus, getAnimeByMalId, upsertAnime } from "./db/queries/animes.ts";
import { listEpisodes } from "./db/queries/episodes.ts";
import {
  changeStatus,
  isStale,
  needsEpisodeSync,
  parseSqliteDate,
  releasedEpisodeCount,
  saveEpisodes,
  saveSyncData,
  setWatched,
  setWatchedUpTo,
  syncEpisodes,
  syncEpisodesInBackground,
} from "./library.ts";

function info(overrides: Partial<AnimeInfo> = {}): AnimeInfo {
  return {
    malId: 1,
    anilistId: 101,
    title: "Test Anime",
    titleEnglish: null,
    imageUrl: null,
    synopsis: null,
    airingStatus: "finished",
    totalEpisodes: 3,
    airedFrom: null,
    airedTo: null,
    nextEpisodeNumber: null,
    nextEpisodeAt: null,
    ...overrides,
  };
}

function episodes(count: number): EpisodeInfo[] {
  return Array.from({ length: count }, (_, i) => ({
    number: i + 1,
    title: `Ep ${i + 1}`,
    airedAt: null,
    filler: false,
    recap: false,
  }));
}

beforeEach(() => {
  db.exec("DELETE FROM animes");
});

describe("migrations", () => {
  it("applies the schema to the in-memory database", () => {
    const row = db.prepare("PRAGMA user_version").get() as { user_version: number };
    expect(row.user_version).toBeGreaterThanOrEqual(1);
  });

  it("rejects invalid statuses", () => {
    expect(() => upsertAnime(info(), "dropped" as never)).toThrow();
  });
});

describe("saveSyncData", () => {
  it("adds anime with its episodes", () => {
    saveSyncData({ info: info(), episodes: episodes(3) }, "plan_to_watch");
    const anime = getAnimeByMalId(1);
    expect(anime?.status).toBe("plan_to_watch");
    expect(anime?.episodeCount).toBe(3);
    expect(listEpisodes(anime!.id).map((e) => e.title)).toEqual(["Ep 1", "Ep 2", "Ep 3"]);
  });

  it("fills missing episodes with numbered placeholders", () => {
    saveSyncData({ info: info({ totalEpisodes: 5 }), episodes: episodes(2) }, "watching");
    const list = listEpisodes(getAnimeByMalId(1)!.id);
    expect(list.map((e) => e.number)).toEqual([1, 2, 3, 4, 5]);
    expect(list[4].title).toBeNull();
  });

  it("keeps status and watched episodes on refresh", () => {
    saveSyncData({ info: info(), episodes: episodes(3) }, "watching");
    setWatched(1, 1, true);
    saveSyncData({ info: info({ title: "Renamed" }), episodes: episodes(3) }, "plan_to_watch");
    const anime = getAnimeByMalId(1)!;
    expect(anime.title).toBe("Renamed");
    expect(anime.status).toBe("watching");
    expect(anime.watchedCount).toBe(1);
  });

  it("marks every episode watched when added as completed", () => {
    saveSyncData({ info: info(), episodes: episodes(3) }, "completed");
    expect(getAnimeByMalId(1)!.watchedCount).toBe(3);
  });
});

describe("episode details", () => {
  const first = () => listEpisodes(getAnimeByMalId(1)!.id)[0];

  beforeEach(() => {
    (globalThis as unknown as { nextEpisodeSync: Map<number, number> }).nextEpisodeSync.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("completes numbered episodes, keeping what was watched and what is missing upstream", () => {
    saveSyncData({ info: info(), episodes: [] }, "watching");
    setWatched(1, 1, true);
    saveEpisodes(1, [{ number: 1, title: "One", airedAt: "2020-01-01", filler: true, recap: false }]);
    expect(first()).toMatchObject({ title: "One", airedAt: "2020-01-01", filler: true });
    saveEpisodes(1, [{ number: 1, title: null, airedAt: null, filler: true, recap: false }]);
    expect(first()).toMatchObject({ title: "One", airedAt: "2020-01-01" });
    expect(first().watchedAt).not.toBeNull();
    expect(getAnimeByMalId(1)!.episodeCount).toBe(3);
  });

  it("marks episodes watched when the anime was completed before any was known", () => {
    saveSyncData({ info: info({ totalEpisodes: null }), episodes: [] }, "completed");
    saveEpisodes(1, episodes(2));
    expect(getAnimeByMalId(1)).toMatchObject({ episodeCount: 2, watchedCount: 2 });
  });

  it("ignores an anime removed in the meantime", () => {
    expect(() => saveEpisodes(999, episodes(2))).not.toThrow();
  });

  it("reads every page from Tenrai, then waits before looking again", async () => {
    saveSyncData({ info: info(), episodes: [] }, "watching");
    const due = () => needsEpisodeSync(getAnimeByMalId(1)!, listEpisodes(getAnimeByMalId(1)!.id));
    expect(due()).toBe(true);
    vi.stubGlobal("fetch", async (input: string) => {
      const page = Number(new URL(input).searchParams.get("page"));
      const data = [{ mal_id: page, title: `Title ${page}`, aired: "2020-01-01T00:00:00+00:00", filler: page === 2 }];
      return Response.json({ data, pagination: { has_next_page: page < 2 } });
    });
    await syncEpisodes(1);
    expect(listEpisodes(getAnimeByMalId(1)!.id).map((e) => [e.title, e.filler])).toEqual([
      ["Title 1", false],
      ["Title 2", true],
      [null, false],
    ]);
    expect(due()).toBe(false);
  });

  it("does not fail in the background when Tenrai is unavailable", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    saveSyncData({ info: info(), episodes: [] }, "watching");
    vi.stubGlobal("fetch", async () => new Response("", { status: 404 }));
    await syncEpisodesInBackground(1);
    expect(log).toHaveBeenCalledOnce();
    expect(getAnimeByMalId(1)!.episodeCount).toBe(3);
  });
});

describe("status reconciliation", () => {
  beforeEach(() => {
    saveSyncData({ info: info(), episodes: episodes(3) }, "plan_to_watch");
  });

  it("moves to watching after the first episode", () => {
    setWatched(1, 1, true);
    expect(getAnimeByMalId(1)!.status).toBe("watching");
  });

  it("moves to completed when every episode of a finished anime is watched", () => {
    setWatchedUpTo(1, 3);
    expect(getAnimeByMalId(1)!.status).toBe("completed");
  });

  it("moves back to watching when an episode is unchecked", () => {
    setWatchedUpTo(1, 3);
    setWatched(1, 2, false);
    const anime = getAnimeByMalId(1)!;
    expect(anime.status).toBe("watching");
    expect(anime.watchedCount).toBe(2);
  });

  it("does not complete an airing anime", () => {
    saveSyncData({ info: info({ malId: 2, airingStatus: "airing", totalEpisodes: null }), episodes: episodes(2) }, "watching");
    setWatchedUpTo(2, 2);
    expect(getAnimeByMalId(2)!.status).toBe("watching");
  });

  it("changeStatus to completed marks all episodes", () => {
    changeStatus(1, "completed");
    const anime = getAnimeByMalId(1)!;
    expect(anime.status).toBe("completed");
    expect(anime.watchedCount).toBe(3);
    expect(countAnimesByStatus()).toEqual({ watching: 0, plan_to_watch: 0, completed: 1 });
  });

  it("rolls back when the anime is missing", () => {
    expect(() => setWatched(999, 1, true)).toThrow();
    expect(db.isTransaction).toBe(false);
  });
});

describe("helpers", () => {
  it("counts released episodes from the next airing episode", () => {
    expect(releasedEpisodeCount(info({ airingStatus: "airing", nextEpisodeNumber: 8 }), episodes(5))).toBe(7);
    expect(releasedEpisodeCount(info({ airingStatus: "upcoming", totalEpisodes: 12 }), [])).toBe(0);
    expect(releasedEpisodeCount(info({ totalEpisodes: 12 }), episodes(3))).toBe(12);
  });

  it("parses SQLite timestamps as UTC", () => {
    expect(parseSqliteDate("2026-01-02 03:04:05").toISOString()).toBe("2026-01-02T03:04:05.000Z");
  });

  it("flags stale airing anime only", () => {
    saveSyncData({ info: info({ airingStatus: "airing" }), episodes: [] }, "watching");
    const anime = getAnimeByMalId(1)!;
    const later = parseSqliteDate(anime.syncedAt).getTime() + 7 * 60 * 60 * 1000;
    expect(isStale(anime, later)).toBe(true);
    expect(isStale({ ...anime, airingStatus: "finished" }, later)).toBe(false);
  });
});
