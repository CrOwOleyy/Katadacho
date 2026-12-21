import { afterEach, describe, expect, it, vi } from "vitest";
import { chooseLyrics, findLyrics, lineAt, lyricsEnabled, parseLrc } from "./lyrics";

describe("lyrics", () => {
  const lines = parseLrc("[ar:Someone]\n[00:10.50] first\n[01:00.00][00:20] again\n[00:30.00] \n");

  it("reads the times, even several on one line", () => {
    expect(lines).toEqual([
      { at: 10.5, text: "first" },
      { at: 20, text: "again" },
      { at: 30, text: "" },
      { at: 60, text: "again" },
    ]);
  });

  it("finds the line being sung", () => {
    expect([0, 10.5, 25, 99].map((seconds) => lineAt(lines, seconds))).toEqual([-1, 0, 1, 3]);
  });

  it("takes the version with the same length", () => {
    const matches = [
      { duration: 367, syncedLyrics: "long" },
      { duration: 320, syncedLyrics: null },
      { duration: 322, syncedLyrics: "close" },
      { duration: 320.4, syncedLyrics: "same" },
    ];
    expect(chooseLyrics(matches, 320)).toBe("same");
    expect(chooseLyrics(matches, 200)).toBeNull();
    expect(chooseLyrics(matches, null)).toBe("long");
  });
});

describe("timed lyric lookup", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("requires opt-in and filters browser sessions in Spotify-only mode", () => {
    const spotifyOnly = { showLyrics: true, lyricsSpotifyOnly: true };
    expect(lyricsEnabled({ ...spotifyOnly, showLyrics: false }, { spotify: true })).toBe(false);
    expect(lyricsEnabled(spotifyOnly, null)).toBe(false);
    expect(lyricsEnabled(spotifyOnly, { spotify: false })).toBe(false);
    expect(lyricsEnabled(spotifyOnly, { spotify: true })).toBe(true);
    expect(lyricsEnabled({ ...spotifyOnly, lyricsSpotifyOnly: false }, { spotify: false })).toBe(true);
  });

  it("applies millisecond offsets and removes inline word timings", () => {
    expect(parseLrc("[offset:+500]\n[00:00.10] <00:00.10>First\n[00:05] Next")).toEqual([
      { at: 0, text: "First" }, { at: 4.5, text: "Next" },
    ]);
    expect(parseLrc("[offset:-250]\n[00:10] Wait")[0].at).toBe(10.25);
  });

  it("sends only song and artist, and ignores results with no words", async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json([{ duration: 183, syncedLyrics: "[00:15.10] " }]));
    vi.stubGlobal("fetch", fetch);
    const controller = new AbortController();
    expect(await findLyrics("Night (feat. Guest)", "Band; Guest", 183, controller.signal)).toBeNull();
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0][0]).toBe("https://lrclib.net/api/search?track_name=Night&artist_name=Band");
    controller.abort();
    expect(fetch.mock.calls[0][1].signal?.aborted).toBe(true);
  });
});
