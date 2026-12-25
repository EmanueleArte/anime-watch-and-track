import { describe, expect, it } from "vitest";
import { parseEpisodes, parseSearchResponse, parseStreamUrl, toAnimeWorldTitle } from "./external/animeworld.ts";
import * as unity from "./external/animeunity.ts";
import { matchResult } from "./streaming.ts";

describe("parseSearchResponse", () => {
  it("maps AnimeWorld search results", () => {
    const results = parseSearchResponse({
      animes: [
        { name: "Naruto &amp; Co", link: "naruto", identifier: "glnZ0", anilistId: 20, malId: "20", dub: "0", episodes: 220 },
        { name: "Naruto (ITA)", link: "naruto-ita", identifier: "Ab_1", anilistId: "20", dub: "1" },
        { name: "Broken", link: "../evil", identifier: "x" },
      ],
    });
    expect(results).toEqual([
      { ref: "naruto.glnZ0", title: "Naruto & Co", anilistId: 20, malId: 20, dub: false, episodes: "220" },
      { ref: "naruto-ita.Ab_1", title: "Naruto (ITA)", anilistId: 20, malId: null, dub: true, episodes: null },
    ]);
  });

  it("returns nothing for unexpected payloads", () => {
    expect(parseSearchResponse({ error: true })).toEqual([]);
    expect(parseSearchResponse(null)).toEqual([]);
  });
});

describe("toAnimeWorldTitle", () => {
  it.each([
    ["Kusuriya no Hitorigoto 3rd Season", "Kusuriya no Hitorigoto 3"],
    ["Re:ZERO -Starting Life in Another World- Season 4", "Re:ZERO -Starting Life in Another World- 4"],
    ["Tensei shitara Slime Datta Ken 2nd Season Part 2", "Tensei shitara Slime Datta Ken 2 Part 2"],
    ["Nanbaka: Season 2", "Nanbaka 2"],
    ["One Room Second Season", "One Room 2"],
    ["Kingdom 4th", "Kingdom 4"],
    ["Fruits Basket 1st Season", "Fruits Basket"],
    ["Shingeki no Kyojin: The Final Season", "Shingeki no Kyojin: The Final Season"],
    ["Mob Psycho 100 II", "Mob Psycho 100 II"],
  ])("%s -> %s", (title, expected) => expect(toAnimeWorldTitle(title)).toBe(expected));
});

describe("parseEpisodes", () => {
  it("reads episode numbers and player ids", () => {
    const html = `
      <li class="episode">
        <a data-episode-id="1" data-id="p5uzx" data-num="1" href="/play/naruto.glnZ0/p5uzx">1</a>
      </li>
      <li class="episode"><a data-num="12.5" data-id="q9" href="#">12.5</a></li>
      <li class="other"><a data-num="99" data-id="nope">x</a></li>`;
    expect([...parseEpisodes(html)]).toEqual([
      ["1", "p5uzx"],
      ["12.5", "q9"],
    ]);
  });
});

describe("parseStreamUrl", () => {
  it("extracts the video file", () => {
    const html = `<video><source src="https://srv1.sweetpixel.org/DDL/ANIME/Naruto/Naruto_Ep_001_SUB_ITA.mp4" type="video/mp4"></video>`;
    expect(parseStreamUrl(html)).toBe("https://srv1.sweetpixel.org/DDL/ANIME/Naruto/Naruto_Ep_001_SUB_ITA.mp4");
  });

  it("rejects missing or non-http sources", () => {
    expect(parseStreamUrl("<div></div>")).toBeNull();
    expect(parseStreamUrl(`<source src="javascript:alert(1)">`)).toBeNull();
  });
});

describe("matchResult", () => {
  const results = parseSearchResponse({
    animes: [
      { name: "Other", link: "other", identifier: "a", anilistId: 1, dub: "0" },
      { name: "Show", link: "show", identifier: "b", anilistId: 20, dub: "0" },
      { name: "Show (ITA)", link: "show-ita", identifier: "c", anilistId: 20, dub: "1" },
      { name: "Show by MAL", link: "show-mal", identifier: "d", malId: 30, dub: "0" },
    ],
  });

  it("matches by AniList id and audio language", () => {
    expect(matchResult(results, { anilistId: 20, malId: 999 }, "sub")?.ref).toBe("show.b");
    expect(matchResult(results, { anilistId: 20, malId: 999 }, "dub")?.ref).toBe("show-ita.c");
  });

  it("falls back to the MAL id", () => {
    expect(matchResult(results, { anilistId: null, malId: 30 }, "sub")?.ref).toBe("show-mal.d");
  });

  it("returns null without a match", () => {
    expect(matchResult(results, { anilistId: 5, malId: 5 }, "sub")).toBeNull();
  });
});

describe("AnimeUnity", () => {
  it("maps livesearch records", () => {
    const results = unity.parseSearchResponse({
      records: [
        { id: 1469, title: null, title_eng: "Naruto", title_it: null, anilist_id: 20, mal_id: 20, dub: 0, real_episodes_count: 220 },
        { id: 7, title: "Boruto", title_eng: null, anilist_id: null, mal_id: "9", dub: 1, episodes_count: 0 },
        { id: 8, title: null, title_eng: null, title_it: null },
      ],
    });
    expect(results).toEqual([
      { ref: "1469", title: "Naruto", anilistId: 20, malId: 20, dub: false, episodes: "220" },
      { ref: "7", title: "Boruto", anilistId: null, malId: 9, dub: true, episodes: null },
    ]);
    expect(unity.parseSearchResponse({ nope: 1 })).toEqual([]);
  });

  it("reads episode numbers and embed ids", () => {
    expect([...unity.parseEpisodes({ episodes: [{ id: 28546, number: "1" }, { id: 9, number: 12.5 }] })]).toEqual([
      ["1", "28546"],
      ["12.5", "9"],
    ]);
    expect(unity.parseEpisodes({ episodes: "x" }).size).toBe(0);
  });

  it("extracts the video file", () => {
    const html = "<script>window.downloadUrl = 'https://cdn.example.net/1080p.mp4?token=a&expires=1';</script>";
    expect(unity.parseStreamUrl(html)).toBe("https://cdn.example.net/1080p.mp4?token=a&expires=1");
    expect(unity.parseStreamUrl("window.downloadUrl = 'javascript:alert(1)'")).toBeNull();
    expect(unity.parseStreamUrl("<div></div>")).toBeNull();
  });

  it("validates refs", () => {
    expect(unity.animeUnityRefSchema.safeParse("1469").success).toBe(true);
    expect(unity.animeUnityRefSchema.safeParse("../x").success).toBe(false);
  });
});
