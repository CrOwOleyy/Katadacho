import { expect, it } from "vitest";
import { readGuardDay } from "./guardDay";

it("starts the guard counters again every day", () => {
  const saved = JSON.stringify({ day: "2026-01-02", stopped: 4, turnedBack: 3 });
  expect(readGuardDay(saved, "2026-01-02")).toEqual({ day: "2026-01-02", stopped: 4, turnedBack: 3 });
  expect(readGuardDay(saved, "2026-01-03")).toEqual({ day: "2026-01-03", stopped: 0, turnedBack: 0 });
  expect(readGuardDay("", "2026-01-03").stopped).toBe(0);
  expect(readGuardDay("null", "2026-01-03").stopped).toBe(0);
});
