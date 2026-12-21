import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { primaryActivity, visibleActivities } from "../features/activities/progress";
import type { LiveActivity } from "../lib/types/activities";
import type { IslandSettings } from "../lib/types/settings";

export function useLiveActivities(settings: IslandSettings) {
  const [snapshot, setSnapshot] = useState<LiveActivity[]>([]);
  const [pinned, setPinned] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;
    listen<LiveActivity[]>("live-activities", ({ payload }) => {
      if (!active) return;
      setSnapshot(payload);
      setPinned((id) => payload.some((activity) => activity.id === id) ? id : null);
    })
      .then((stop) => {
        if (active) unlisten = stop;
        else stop();
      })
      .catch((reason: unknown) => console.error("Live Activities listener failed", reason));
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  const activities = visibleActivities(snapshot, settings);
  return { activities, primary: primaryActivity(activities, pinned), pinned, setPinned };
}
