import { CalendarDays, ChevronLeft, ChevronRight, Settings2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { BentoCard } from "../../components/ui/BentoCard";
import { Toggle } from "../../components/ui/Toggle";
import type { Calendar } from "../../hooks/useCalendar";
import { useSettings } from "../../store/SettingsContext";
import { SettingRow } from "../settings/SettingRow";
import { addDays, eventsOn, monthGrid, readEvents, startOfDay, type CalendarEvent } from "./calendar";

const smallButton = "rounded-lg bg-white/8 px-3 py-1 text-xs text-white/70 hover:bg-white/12 hover:text-white";
const iconButton = "rounded-md p-1 text-white/55 hover:bg-white/10 hover:text-white";
const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

const clock = (date: Date) => date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

function CalendarLink({ onDone }: { onDone: () => void }) {
  const { settings, update } = useSettings();
  const [url, setUrl] = useState(settings.calendar.url);

  const save = (event: FormEvent) => {
    event.preventDefault();
    update((s) => ({ ...s, calendar: { ...s.calendar, url: url.trim() } }));
    onDone();
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-2">
      <p className="text-[11px] leading-snug text-white/55">
        Paste the secret iCal link of your calendar. In Google Calendar: Settings, your calendar, Integrate calendar, Secret
        address in iCal format. Outlook and iCloud have one too.
      </p>
      <input
        type="password"
        autoComplete="off"
        value={url}
        onChange={(event) => setUrl(event.target.value)}
        aria-label="Secret iCal link"
        placeholder="https://..."
        className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs outline-none placeholder:text-white/35 focus:border-[color:var(--accent-color)]"
      />
      <SettingRow label="Remind me" description="10 minutes before an event.">
        <Toggle
          label="Remind me before events"
          checked={settings.calendar.remind}
          onChange={(remind) => update((s) => ({ ...s, calendar: { ...s.calendar, remind } }))}
        />
      </SettingRow>
      <button type="submit" className={`self-start ${smallButton}`}>
        Save
      </button>
      <p className="text-[10px] text-white/35">The link stays on this PC. Katadacho can only read the calendar.</p>
    </form>
  );
}

/** A month to choose a day from, and the events of that day. */
export function CalendarCard({ calendar }: { calendar: Calendar }) {
  const { settings } = useSettings();
  const [editing, setEditing] = useState(false);
  const [day, setDay] = useState(() => startOfDay(new Date()));
  const [month, setMonth] = useState(() => new Date(day.getFullYear(), day.getMonth(), 1));
  const { ics, error } = calendar;

  const days = useMemo(() => monthGrid(month), [month]);
  const { events, readError } = useMemo((): { events: CalendarEvent[]; readError: string | null } => {
    if (!ics) return { events: [], readError: null };
    try {
      return { events: readEvents(ics, days[0], addDays(days[41], 1)), readError: null };
    } catch (reason) {
      return { events: [], readError: String(reason) };
    }
  }, [ics, days]);

  if (!settings.calendar.url || editing) {
    return (
      <BentoCard title="Calendar" icon={<CalendarDays size={14} />}>
        <CalendarLink onDone={() => setEditing(false)} />
      </BentoCard>
    );
  }

  const today = startOfDay(new Date()).getTime();
  const shown = eventsOn(events, day);
  const move = (months: number) => {
    const next = new Date(month.getFullYear(), month.getMonth() + months, 1);
    setMonth(next);
    setDay(next);
  };

  return (
    <BentoCard title="Calendar" icon={<CalendarDays size={14} />}>
      <div className="flex items-center gap-1">
        <p className="flex-1 text-sm font-medium">{month.toLocaleDateString("en", { month: "long", year: "numeric" })}</p>
        <button type="button" aria-label="Previous month" onClick={() => move(-1)} className={iconButton}>
          <ChevronLeft size={14} />
        </button>
        <button type="button" aria-label="Next month" onClick={() => move(1)} className={iconButton}>
          <ChevronRight size={14} />
        </button>
        <button type="button" aria-label="Calendar settings" onClick={() => setEditing(true)} className={iconButton}>
          <Settings2 size={14} />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-0.5 text-center text-[11px]">
        {WEEKDAYS.map((name, i) => (
          <span key={i} aria-hidden="true" className="text-[10px] text-white/35">
            {name}
          </span>
        ))}
        {days.map((date) => {
          const count = eventsOn(events, date).length;
          const selected = date.getTime() === day.getTime();
          return (
            <button
              key={date.getTime()}
              type="button"
              aria-pressed={selected}
              aria-label={`${date.toLocaleDateString("en", { day: "numeric", month: "long" })}, ${count} ${count === 1 ? "event" : "events"}`}
              onClick={() => setDay(date)}
              className={`relative rounded-md py-1 ${
                selected ? "bg-[color:var(--accent-color)]/35" : "hover:bg-white/10"
              } ${date.getMonth() === month.getMonth() ? "" : "text-white/30"} ${
                date.getTime() === today ? "font-bold text-[color:var(--accent-color)]" : ""
              }`}
            >
              {date.getDate()}
              {count > 0 && (
                <span className="absolute bottom-0.5 left-1/2 h-[3px] w-[3px] -translate-x-1/2 rounded-full bg-current" />
              )}
            </button>
          );
        })}
      </div>

      <div className="border-t border-white/10 pt-2">
        <p className="pb-1 text-[10px] uppercase tracking-wider text-white/45">
          {day.toLocaleDateString("en", { weekday: "long", day: "numeric", month: "long" })}
        </p>
        {shown.length === 0 ? (
          <p className="text-xs text-white/45">{ics === null && !error ? "Loading…" : "Nothing planned"}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {shown.map((event) => (
              <li key={event.id} className="flex gap-2 text-xs">
                <span className="w-20 shrink-0 font-mono text-[10px] leading-4 text-white/50">
                  {event.allDay ? "All day" : `${clock(event.start)}-${clock(event.end)}`}
                </span>
                <span className="min-w-0 flex-1 truncate" title={[event.title, event.location].filter(Boolean).join("\n")}>
                  {event.title}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {(error ?? readError) && <p className="line-clamp-2 text-[11px] text-red-400">{error ?? readError}</p>}
    </BentoCard>
  );
}
