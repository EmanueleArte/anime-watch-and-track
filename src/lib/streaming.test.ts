import { describe, expect, it } from "vitest";
import { parseEpisodes, parseSearchResponse, parseStreamUrl } from "./external/animeworld.ts";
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
