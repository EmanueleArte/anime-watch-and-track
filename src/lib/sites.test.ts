import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnimeInfo } from "@/types/anime";
import { db } from "./db/index.ts";
import { migrate } from "./db/migrate.ts";
import { getAnimeByMalId, upsertAnime } from "./db/queries/animes.ts";
import {
  deleteSite,
  findSiteConflict,
  getSite,
  insertSite,
  listEnabledSites,
  listSites,
  moveSite,
  setSiteEnabled,
  updateSite,
} from "./db/queries/sites.ts";
import { getAnimeSource, setAnimeSource } from "./db/queries/sources.ts";
import { editSiteSchema, siteUrlSchema } from "./site-schema.ts";
import { chooseSource, getCurrentSource, resolveEpisodeStream, searchSources, testSite } from "./streaming.ts";

const names = () => listSites().map((s) => s.name);

const anime: AnimeInfo = {
  malId: 1, anilistId: 101, title: "Show", titleEnglish: null, imageUrl: null, synopsis: null, airingStatus: "finished",
  totalEpisodes: 1, airedFrom: null, airedTo: null, nextEpisodeNumber: null, nextEpisodeAt: null,
};

/** Fake AnimeWorld-like sites by hostname; every other host is down. */
function stubSites(hosts: Record<string, { anilistId: number }>) {
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const site = hosts[url.hostname];
    if (!site) throw new TypeError("fetch failed");
    if (url.pathname === "/") return new Response('<meta id="csrf-token" content="t">');
    if (url.pathname === "/api/search/v2") {
      return Response.json({ animes: [{ name: "Show", link: "show", identifier: "a1", anilistId: site.anilistId, dub: "0" }] });
    }
    if (url.pathname === "/play/show.a1") return new Response('<li class="episode"><a data-id="e1" data-num="1"></a></li>');
    if (url.pathname.startsWith("/api/episode/")) return new Response(`<source src="https://cdn.${url.hostname}/1.mp4">`);
    return new Response("Errore 404", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  db.exec("DELETE FROM animes; DELETE FROM stream_sites;");
  insertSite({ name: "A", engine: "animeworld", url: "https://a.test" });
  insertSite({ name: "B", engine: "animeworld", url: "https://b.test" });
  insertSite({ name: "C", engine: "animeunity", url: "https://c.test" });
  // Module-level caches outlive a test.
  const g = globalThis as unknown as { streamCache: { episodes: Map<string, unknown>; streams: Map<string, unknown> } };
  g.streamCache.episodes.clear();
  g.streamCache.streams.clear();
  (globalThis as unknown as { unmatchedCache: Map<string, number> }).unmatchedCache.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("migration 004", () => {
  it("creates the default sites and keeps the stored matches", () => {
    const old = new DatabaseSync(":memory:");
    old.exec("PRAGMA foreign_keys = ON");
    for (const file of ["001_init", "002_streaming", "003_animeunity"]) {
      old.exec(readFileSync(`src/lib/db/migrations/${file}.sql`, "utf8"));
    }
    old.exec(`PRAGMA user_version = 3;
      INSERT INTO animes (id, mal_id, title, airing_status, status, synced_at) VALUES (7, 70, 'X', 'airing', 'watching', '');
      INSERT INTO anime_sources (anime_id, provider, language, ref, title) VALUES
        (7, 'animeunity', 'sub', '1469', 'X'), (7, 'animeworld', 'dub', 'x.1', 'X ITA');`);
    migrate(old);
    const rows = old
      .prepare("SELECT s.name, a.language, a.ref FROM anime_sources a JOIN stream_sites s ON s.id = a.site_id ORDER BY s.position")
      .all();
    expect(rows.map((r) => ({ ...r }))).toEqual([
      { name: "AnimeWorld", language: "dub", ref: "x.1" },
      { name: "AnimeUnity", language: "sub", ref: "1469" },
    ]);
  });
});

describe("site queries", () => {
  it("reorders sites and ignores moves past the ends", () => {
    const [a, , c] = listSites();
    moveSite(c.id, "up");
    expect(names()).toEqual(["A", "C", "B"]);
    moveSite(a.id, "up");
    expect(names()).toEqual(["A", "C", "B"]);
    moveSite(a.id, "down");
    expect(names()).toEqual(["C", "A", "B"]);
  });

  it("edits, disables and finds conflicts", () => {
    const [a, b] = listSites();
    expect(updateSite(a.id, { name: "A2", url: "https://a2.test" })).toBe(true);
    expect(getSite(a.id)).toMatchObject({ name: "A2", url: "https://a2.test", enabled: true });
    expect(updateSite(999_999, { name: "Z", url: "https://z.test" })).toBe(false);
    setSiteEnabled(b.id, false);
    expect(listEnabledSites().map((s) => s.name)).toEqual(["A2", "C"]);
    expect(findSiteConflict("a2", "https://new.test")).toBe("name");
    expect(findSiteConflict("New", "https://b.test")).toBe("url");
    expect(findSiteConflict("A2", "https://a2.test", a.id)).toBeNull();
  });

  it("deletes a site with its matches", () => {
    upsertAnime(anime, "watching");
    const id = getAnimeByMalId(1)!.id;
    const [a, b] = listSites();
    setAnimeSource(id, a.id, "sub", { ref: "show.a1", title: "Show" });
    setAnimeSource(id, b.id, "sub", { ref: "show.a1", title: "Show" });
    deleteSite(a.id);
    expect(getAnimeSource(id, a.id, "sub")).toBeNull();
    expect(getAnimeSource(id, b.id, "sub")).not.toBeNull();
  });
});

describe("site schema", () => {
  it("reduces addresses to their https origin", () => {
    expect(siteUrlSchema.parse(" https://www.Example.com/anime/?q=1 ")).toBe("https://www.example.com");
    expect(siteUrlSchema.parse("www.example.com/")).toBe("https://www.example.com");
  });

  it.each(["", "http://example.com", "javascript:alert(1)", "ftp://example.com", "https://u:p@example.com", "localhost", "a b"])(
    "rejects %j",
    (url) => expect(siteUrlSchema.safeParse(url).success).toBe(false),
  );

  it("reports every invalid field", () => {
    const parsed = editSiteSchema.safeParse({ id: "1", name: " ", url: "x" });
    expect(parsed.error?.issues.map((i) => i.path[0])).toEqual(["name", "url"]);
  });
});

describe("streaming over the configured sites", () => {
  beforeEach(() => upsertAnime(anime, "watching"));

  it("skips a site that is down and one without the anime", async () => {
    insertSite({ name: "D", engine: "animeworld", url: "https://d.test" });
    stubSites({ "b.test": { anilistId: 5 }, "d.test": { anilistId: 101 } });
    const stream = await resolveEpisodeStream(1, 1, "sub");
    expect(stream).toMatchObject({ status: "ok", site: { name: "D" }, url: "https://cdn.d.test/1.mp4" });
  });

  it("searches AnimeWorld by bare season number as well as by the original title", async () => {
    const entry = (name: string, identifier: string) => ({ name, link: "show", identifier, dub: "0" });
    const found: Record<string, unknown[]> = {
      "Show 3": [entry("Show 3", "a1"), entry("Show 3 Part 2", "a2")],
      "Show 3rd Season": [entry("Show 3 Part 2", "a2"), entry("Show 3 OVA", "a3")],
    };
    vi.stubGlobal("fetch", async (input: string) => {
      const url = new URL(input);
      if (url.hostname !== "a.test") throw new TypeError("fetch failed");
      if (url.pathname === "/") return new Response('<meta id="csrf-token" content="t">');
      return Response.json({ animes: found[url.searchParams.get("keyword")!] ?? [] });
    });
    const results = await searchSources("Show 3rd Season", "sub");
    expect(results.map((r) => r.ref)).toEqual(["show.a1", "show.a2", "show.a3"]);
  });

  it("does not contact disabled sites", async () => {
    const [a, b, c] = listSites();
    setSiteEnabled(a.id, false);
    setSiteEnabled(c.id, false);
    const fetchMock = stubSites({ "a.test": { anilistId: 101 }, "b.test": { anilistId: 101 } });
    expect(await resolveEpisodeStream(1, 1, "sub")).toMatchObject({ status: "ok", site: { id: b.id } });
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("a.test"))).toBe(false);
  });

  it("fails naming the site that is down, and still lets another be searched and chosen", async () => {
    stubSites({ "b.test": { anilistId: 5 } });
    await expect(resolveEpisodeStream(1, 1, "sub")).rejects.toThrow("A non raggiungibile");
    const [result] = await searchSources("show", "sub");
    expect(result).toMatchObject({ site: { name: "B" }, ref: "show.a1" });
    await chooseSource(1, "sub", result.site.id, { ref: result.ref, title: result.title });
    expect(getCurrentSource(getAnimeByMalId(1)!.id, "sub")?.site.name).toBe("B");
    expect(await resolveEpisodeStream(1, 1, "sub")).toMatchObject({ status: "ok", site: { name: "B" } });
  });

  it("makes the chosen site the main one for every anime, even those matched elsewhere", async () => {
    upsertAnime({ ...anime, malId: 2, title: "Other" }, "watching");
    stubSites({ "a.test": { anilistId: 101 }, "b.test": { anilistId: 101 } });
    expect(await resolveEpisodeStream(2, 1, "sub")).toMatchObject({ status: "ok", site: { name: "A" } });

    await chooseSource(1, "sub", listSites()[1].id, { ref: "show.a1", title: "Show" });
    expect(names()).toEqual(["B", "A", "C"]);
    for (const malId of [1, 2]) {
      expect(await resolveEpisodeStream(malId, 1, "sub")).toMatchObject({ status: "ok", site: { name: "B" } });
    }
  });

  it("falls back when the main site lacks the anime, without searching it again each time", async () => {
    const fetchMock = stubSites({ "a.test": { anilistId: 5 }, "b.test": { anilistId: 101 } });
    const searches = () => fetchMock.mock.calls.filter(([u]) => String(u).startsWith("https://a.test/api/search")).length;
    expect(await resolveEpisodeStream(1, 1, "sub")).toMatchObject({ status: "ok", site: { name: "B" } });
    expect(searches()).toBe(1);
    expect(await resolveEpisodeStream(1, 1, "sub")).toMatchObject({ status: "ok", site: { name: "B" } });
    expect(searches()).toBe(1);
  });

  it("does not change the main site when the choice is rejected", async () => {
    stubSites({ "b.test": { anilistId: 101 } });
    await expect(chooseSource(1, "sub", listSites()[1].id, { ref: "gone.x", title: "X" })).rejects.toThrow();
    expect(names()).toEqual(["A", "B", "C"]);
  });

  it("rejects a ref of the wrong format and an unknown site", async () => {
    const fetchMock = stubSites({ "a.test": { anilistId: 101 } });
    await expect(chooseSource(1, "sub", listSites()[0].id, { ref: "../x", title: "X" })).rejects.toThrow("non valido");
    await expect(chooseSource(1, "sub", 999_999, { ref: "show.a1", title: "X" })).rejects.toThrow("non esiste più");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses the new address after an edit", async () => {
    const [a] = listSites();
    stubSites({ "a.test": { anilistId: 101 }, "a2.test": { anilistId: 101 } });
    await resolveEpisodeStream(1, 1, "sub");
    updateSite(a.id, { name: "A", url: "https://a2.test" });
    expect(await resolveEpisodeStream(1, 1, "sub")).toMatchObject({ status: "ok", url: "https://cdn.a2.test/1.mp4" });
  });

  it("asks for a site when none is enabled", async () => {
    for (const s of listSites()) setSiteEnabled(s.id, false);
    await expect(resolveEpisodeStream(1, 1, "sub")).rejects.toThrow("Nessuna fonte attiva");
    await expect(searchSources("show", "sub")).rejects.toThrow("Nessuna fonte attiva");
  });

  it("tests a site", async () => {
    stubSites({ "a.test": { anilistId: 101 } });
    const [a, b] = listSites();
    await expect(testSite(a.id)).resolves.toBeUndefined();
    await expect(testSite(b.id)).rejects.toThrow("B non raggiungibile");
  });
});
