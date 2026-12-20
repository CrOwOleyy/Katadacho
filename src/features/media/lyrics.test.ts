import { describe, expect, it } from "vitest";
import { chooseLyrics, lineAt, parseLrc } from "./lyrics";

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
