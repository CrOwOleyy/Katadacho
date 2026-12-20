import { useEffect, useRef, useState } from "react";
import { findDistraction } from "../features/focus/distractions";
import { readGuardDay, type GuardDay } from "../features/focus/guardDay";
import { ipc } from "../lib/ipc";
import { useSettings } from "../store/SettingsContext";
import { useDocument } from "./useDocument";

const POLL_MS = 1500;

export interface GuardStop {
  /** What was opened, for example "YouTube". */
  name: string;
  /** Opened during a focus mode that blocks distractions: no "5 more minutes". */
  strict: boolean;
  /** When the breathing pause is over. */
  readyAt: number;
}

export interface FocusGuard {
  stop: GuardStop | null;
  today: GuardDay;
  /** Leaves the window set aside. */
  turnBack: () => void;
  /** Brings the window back and leaves it alone for a while. */
  allow: (minutes: number) => void;
}

/**
 * Looks at the name of the window in front. A distracting one is minimized and replaced by a breathing pause.
 * `strict` is true during a focus mode that blocks distractions.
 */
export function useFocusGuard(strict: boolean): FocusGuard {
  const { settings } = useSettings();
  const { guard, breathSeconds, sites, words } = settings.focus;
  const watching = guard || strict;
  const [stop, setStop] = useState<GuardStop | null>(null);
  const stopped = useRef<string | null>(null);
  const allowedUntil = useRef(new Map<string, number>());
  const { value, change } = useDocument("guard-day");
  const today = readGuardDay(value ?? "", new Date().toDateString());
  const count = useRef((_: "stopped" | "turnedBack") => {});
  count.current = (key) => {
    if (value !== null) change(JSON.stringify({ ...today, [key]: today[key] + 1 }));
  };

  const close = () => {
    stopped.current = null;
    setStop(null);
  };

  // Starting or ending a focus mode changes the rules: forget the pause in progress.
  useEffect(close, [watching, strict]);

  useEffect(() => {
    if (!watching) return;
    let active = true;
    const poll = async () => {
      const app = await ipc.getForegroundApp();
      const name = active && app ? findDistraction(app, sites, words) : null;
      if (!app || !name) return;
      if (!strict && (allowedUntil.current.get(name) ?? 0) > Date.now()) return;
      await ipc.setAsideWindow(app.title);
      // Reopened during the pause: the pause goes on, it does not start again.
      if (!active || stopped.current === name) return;
      stopped.current = name;
      setStop({ name, strict, readyAt: Date.now() + breathSeconds * 1000 });
      count.current("stopped");
    };
    const id = window.setInterval(() => {
      poll().catch((reason: unknown) => console.error("focus guard failed", reason));
    }, POLL_MS);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [watching, strict, breathSeconds, sites, words]);

  return {
    stop,
    today,
    turnBack: () => {
      count.current("turnedBack");
      close();
    },
    allow: (minutes) => {
      if (stop) allowedUntil.current.set(stop.name, Date.now() + minutes * 60_000);
      close();
      ipc.bringBackWindow().catch((reason: unknown) => console.error("bring back failed", reason));
    },
  };
}
