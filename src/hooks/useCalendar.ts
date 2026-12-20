import { useEffect, useRef, useState } from "react";
import { addDays, readEvents, type CalendarEvent } from "../features/day/calendar";
import { ipc } from "../lib/ipc";
import { notifyIsland } from "../lib/notifyIsland";
import { useSettings } from "../store/SettingsContext";

const REFRESH_MS = 15 * 60_000;
const RETRY_MS = 60_000;
const REMINDER_TICK_MS = 15_000;
const REMIND_BEFORE_MS = 10 * 60_000;

export interface Calendar {
  /** The downloaded iCal file, or null before the first download. */
  ics: string | null;
  error: string | null;
}

/** Keeps the calendar up to date and announces events shortly before they start. */
export function useCalendar(): Calendar {
  const { settings } = useSettings();
  const { url, remind } = settings.calendar;
  const [ics, setIcs] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const upcoming = useRef<CalendarEvent[]>([]);
  const reminded = useRef(new Set<string>());

  useEffect(() => {
    setIcs(null);
    setError(null);
    upcoming.current = [];
    if (!url) return;
    let active = true;
    let timer: number | undefined;
    const load = async () => {
      let next = REFRESH_MS;
      try {
        const text = await ipc.fetchCalendar(url);
        // shortcut: read on the interface thread, move it to a worker if a huge calendar makes the island stutter.
        const soon = readEvents(text, new Date(), addDays(new Date(), 1));
        if (!active) return;
        upcoming.current = soon;
        setIcs(text);
        setError(null);
      } catch (reason) {
        if (!active) return;
        setError(String(reason));
        next = RETRY_MS;
      }
      timer = window.setTimeout(() => void load(), next);
    };
    void load();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [url]);

  useEffect(() => {
    if (!remind || !url) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      for (const event of upcoming.current) {
        const wait = event.start.getTime() - now;
        if (event.allDay || wait <= 0 || wait > REMIND_BEFORE_MS || reminded.current.has(event.id)) continue;
        reminded.current.add(event.id);
        const time = event.start.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
        notifyIsland({
          kind: "calendar",
          source: "Calendar",
          title: event.title,
          body: [`In ${Math.ceil(wait / 60_000)} min, at ${time}`, event.location].filter(Boolean).join(" · "),
        });
      }
    }, REMINDER_TICK_MS);
    return () => window.clearInterval(id);
  }, [remind, url]);

  return { ics, error };
}
