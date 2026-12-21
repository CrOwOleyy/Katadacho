import { expect, it } from "vitest";
import { playbackSeconds } from "./playback";
import { lineAt, parseLrc } from "./lyrics";

it("advances lyrics between updates, freezes on pause and follows backward seeks", () => {
  const lines = parseLrc("[00:05] A\n[00:10.20] B");
  const sample = { positionSeconds: 10, durationSeconds: 12, playing: true };
  expect(lineAt(lines, playbackSeconds(sample, 250))).toBe(1);
  expect(lineAt(lines, playbackSeconds({ ...sample, playing: false }, 700))).toBe(0);
  expect(lineAt(lines, playbackSeconds({ ...sample, positionSeconds: 1 }, 100))).toBe(-1);
  expect(playbackSeconds(sample, -100)).toBe(10);
  expect(playbackSeconds(sample, 3000)).toBe(12);
});
