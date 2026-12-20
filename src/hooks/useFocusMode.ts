import { useEffect, useRef, useState } from "react";
import { ipc } from "../lib/ipc";
import type { FocusModeId } from "../lib/types/settings";
import type { TimerStatus } from "../lib/types/timer";
import { useSettings } from "../store/SettingsContext";

export interface FocusModeState {
  active: FocusModeId | null;
  start: (id: FocusModeId) => Promise<void>;
  end: () => Promise<void>;
}

/** The focus mode in progress. A mode with a length uses the timer, and ends with it. */
export function useFocusMode(timerStatus: TimerStatus, musicPlaying: boolean): FocusModeState {
  const { settings } = useSettings();
  const [current, setCurrent] = useState<{ id: FocusModeId; timed: boolean } | null>(null);
  const active = current?.id ?? null;
  const quiet = active !== null && settings.focus[active].onlyClaude;

  useEffect(() => {
    ipc.setNotificationsQuiet(quiet).catch((reason: unknown) => console.error("quiet mode failed", reason));
  }, [quiet]);

  // The timer finished or was reset.
  const previousStatus = useRef(timerStatus);
  useEffect(() => {
    if (previousStatus.current !== "idle" && timerStatus === "idle") setCurrent((mode) => (mode?.timed ? null : mode));
    previousStatus.current = timerStatus;
  }, [timerStatus]);

  return {
    active,
    start: async (id) => {
      const { minutes, keepMusic } = settings.focus[id];
      if (minutes > 0) await ipc.timerStartCountdown(minutes * 60);
      // Coming from a timed mode: its countdown must not go on under the new one.
      else if (current?.timed) await ipc.timerReset();
      setCurrent({ id, timed: minutes > 0 });
      if (!keepMusic && musicPlaying) await ipc.mediaTogglePlayPause();
    },
    end: async () => {
      setCurrent(null);
      if (current?.timed) await ipc.timerReset();
    },
  };
}
