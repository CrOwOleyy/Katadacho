import type { Calendar } from "../../hooks/useCalendar";
import { CalendarCard } from "./CalendarCard";
import { WeatherCard } from "./WeatherCard";

/** What the day looks like. */
export function DayTab({ calendar }: { calendar: Calendar }) {
  return (
    <div className="grid grid-cols-2 items-start gap-3">
      <CalendarCard calendar={calendar} />
      <WeatherCard />
    </div>
  );
}
