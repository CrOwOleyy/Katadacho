import { describe, expect, it } from "vitest";
import { GAZE_RANGE_PX, MAX_GAZE_X, MAX_GAZE_Y, gazeToward } from "./gaze";

const eyes = { x: 100, y: 100 };

describe("gazeToward", () => {
  it("looks straight ahead when the pointer is on the face", () => {
    expect(gazeToward(eyes, eyes)).toEqual({ x: 0, y: 0 });
  });

  it("looks fully right when the pointer is far to the right", () => {
    expect(gazeToward(eyes, { x: 100 + GAZE_RANGE_PX * 3, y: 100 })).toEqual({ x: MAX_GAZE_X, y: 0 });
  });

  it("looks fully down when the pointer is far below", () => {
    expect(gazeToward(eyes, { x: 100, y: 100 + GAZE_RANGE_PX * 2 })).toEqual({ x: 0, y: MAX_GAZE_Y });
  });

  it("moves the eyes less when the pointer is close", () => {
    const near = gazeToward(eyes, { x: 100 - GAZE_RANGE_PX / 2, y: 100 });
    expect(near.x).toBeCloseTo(-MAX_GAZE_X / 2, 1);
  });

  it("never leaves the eye along a diagonal", () => {
    const gaze = gazeToward(eyes, { x: 5000, y: -5000 });
    expect(Math.abs(gaze.x)).toBeLessThanOrEqual(MAX_GAZE_X);
    expect(Math.abs(gaze.y)).toBeLessThanOrEqual(MAX_GAZE_Y);
    expect(gaze.x).toBeGreaterThan(0);
    expect(gaze.y).toBeLessThan(0);
  });
});
