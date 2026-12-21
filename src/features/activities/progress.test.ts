import { describe, expect, it } from "vitest";
import type { LiveActivity } from "../../lib/types/activities";
import { FALLBACK } from "../../store/SettingsContext";
import { indicator, primaryActivity, progressPercent, visibleActivities } from "./progress";

const transfer: LiveActivity = { id: 1, kind: "receive", bytes: 2048, total: 4096, tool: null, elapsedSeconds: 3 };
const file: LiveActivity = { ...transfer, id: 2, kind: "download", total: null };
const build: LiveActivity = { ...file, id: 3, kind: "build", tool: "Rust", bytes: null, elapsedSeconds: 65 };
const installer: LiveActivity = { ...build, id: 4, kind: "install", tool: "Setup" };
const update: LiveActivity = { ...installer, id: 5, kind: "installUpdate", tool: null };
const activities = [transfer, file, build, installer, update];

describe("Live Activities", () => {
  it("only reports a percentage for measurable work", () => {
    expect(indicator(transfer)).toBe("50%");
    expect(indicator({ ...transfer, bytes: 29, total: 100 })).toBe("29%");
    expect(indicator({ ...transfer, bytes: 4095 })).toBe("99%");
    expect(indicator({ ...transfer, bytes: 4096 })).toBe("100%");
    expect(progressPercent({ ...transfer, total: 0 })).toBeNull();
    expect(indicator(file)).toBe("2 KB");
    expect(indicator(build)).toBe("01:05");
  });

  it("respects each opt-in immediately, including while a settings save is pending", () => {
    const defaults = FALLBACK.island;
    expect(visibleActivities(activities, defaults)).toEqual([transfer, update]);
    expect(visibleActivities(activities, { ...defaults, watchDownloads: true })).toEqual([transfer, file, update]);
    const tools = { ...defaults, watchBuildsAndInstalls: true };
    expect(visibleActivities(activities, tools)).toEqual([transfer, build, installer, update]);
    expect(visibleActivities(activities, { ...tools, liveActivities: false })).toEqual([]);
  });

  it("keeps a pinned activity in the pill until it disappears", () => {
    expect(primaryActivity(activities, null)).toBe(transfer);
    expect(primaryActivity(activities, build.id)).toBe(build);
    expect(primaryActivity([transfer], build.id)).toBe(transfer);
    expect(primaryActivity([], null)).toBeUndefined();
  });
});
