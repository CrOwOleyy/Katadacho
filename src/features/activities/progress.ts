import type { LiveActivity } from "../../lib/types/activities";
import type { IslandSettings } from "../../lib/types/settings";
import { formatSize } from "../settings/phoneFormat";
import { formatClock } from "../timer/format";

export function visibleActivities(activities: LiveActivity[], settings: IslandSettings): LiveActivity[] {
  if (!settings.liveActivities) return [];
  return activities.filter(({ kind }) => {
    if (kind === "download") return settings.watchDownloads;
    if (kind === "build" || kind === "install") return settings.watchBuildsAndInstalls;
    return true;
  });
}

export function progressPercent({ bytes, total }: LiveActivity): number | null {
  if (bytes === null || total === null || total <= 0) return null;
  // Rounding up would announce completion while the last chunks are still in flight.
  return Math.min(100, Math.max(0, Math.floor((bytes * 100) / total)));
}

export function indicator(activity: LiveActivity): string {
  const percent = progressPercent(activity);
  if (percent !== null) return `${percent}%`;
  return activity.bytes !== null ? formatSize(activity.bytes) : formatClock(activity.elapsedSeconds);
}

export function primaryActivity(activities: LiveActivity[], pinned: number | null): LiveActivity | undefined {
  return activities.find((activity) => activity.id === pinned) ?? activities[0];
}
