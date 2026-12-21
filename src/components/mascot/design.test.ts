import { describe, expect, it } from "vitest";
import { MASCOT_STYLES, type MascotSettings } from "../../lib/types/settings";
import { changeDesign, colorFor, DEFAULT_DESIGN, designFor, MODELS } from "./design";
import { GHOST_MOODS } from "./mood";
import { impulse, poseAt } from "./motion";

const initial: MascotSettings = {
  style: "mochi", designs: {}, followCursor: false, happyOnTasks: true, watchVideos: true,
  focusOnFullscreen: true, sleepAtNight: true, nightStartHour: 22, nightEndHour: 7,
};

describe("mascot customization", () => {
  it("keeps the other looks and behavior intact when changing or resetting one design", () => {
    const first = changeDesign(initial, { energy: 55, spring: false });
    const second = changeDesign({ ...first, style: "cosmos" }, { tint: "#dd8866" });
    expect(designFor(second, "mochi")).toEqual({ energy: 55, spring: false, tint: null });
    expect(designFor(second)).toEqual({ energy: 100, spring: true, tint: "#dd8866" });
    expect(changeDesign(second, null)).toEqual({ ...first, style: "cosmos" });
    expect(initial.designs).toEqual({});
  });

  it("lets Aurora follow the theme until a custom tint is set", () => {
    expect(colorFor("aurora", DEFAULT_DESIGN, "#de1234")).toBe("#de1234");
    expect(colorFor("aurora", { ...DEFAULT_DESIGN, tint: "#ff8800" }, "#de1234")).toBe("#ff8800");
    expect(colorFor("opal", DEFAULT_DESIGN, "#de1234")).toBe(MODELS.opal.color);
  });
});

describe("procedural motion", () => {
  it("draws every mood without time, cursor, or meter motion at zero energy", () => {
    for (const style of MASCOT_STYLES) {
      for (const mood of GHOST_MOODS) {
        const pose = poseAt(style, mood, 0, 0, null, 2, 0);
        const still = poseAt(style, mood, 2.4, 0, { x: 2, y: 1 }, 0.1, 0.9);
        expect(JSON.stringify(still)).toBe(JSON.stringify(pose));
      }
    }
  });

  it("keeps jumps bounded at maximum energy, including during a tap", () => {
    for (const style of MASCOT_STYLES) {
      for (const mood of GHOST_MOODS) {
        for (let i = 0; i < 50; i++) {
          const pose = poseAt(style, mood, i * 0.19, 150, { x: 3, y: -2 }, i * 0.04, 1);
          if (Object.values(pose).some((n) => !Number.isFinite(n)) || Math.abs(pose.y) > 8) {
            throw new Error(`Invalid pose for ${style} in ${mood}`);
          }
        }
      }
    }
    expect(impulse(0.1)).toBeGreaterThan(0);
    expect(impulse(0.3)).toBeLessThan(0);
    expect(impulse(1.5)).toBe(0);
  });

  it("reacts to sound in music mode only and preserves the voxel shape", () => {
    const play = (level: number) => poseAt("melody", "music", 0.55, 100, null, 2, level);
    expect(play(0.7).beat).toBeGreaterThan(play(0).beat);
    const voxel = poseAt("voxel", "happy", 0.4, 100, null, 0.15, 1);
    expect(voxel.beat).toBe(0);
    expect(voxel.squash).toBe(0);
    expect(voxel.scatter).toBeGreaterThan(0);
  });
});
