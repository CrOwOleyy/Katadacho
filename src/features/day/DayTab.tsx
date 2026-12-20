import { WeatherCard } from "./WeatherCard";

/** What the day looks like. */
export function DayTab() {
  return (
    <div className="grid grid-cols-2 items-start gap-3">
      <WeatherCard />
    </div>
  );
}
