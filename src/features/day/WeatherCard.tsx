import { CloudSun } from "lucide-react";
import { useState, type FormEvent } from "react";
import { BentoCard } from "../../components/ui/BentoCard";
import { useWeather } from "../../hooks/useWeather";
import { useSettings } from "../../store/SettingsContext";
import { describeSky, searchCities, type City } from "./weather";

const smallButton = "rounded-lg bg-white/8 px-3 py-1 text-xs text-white/70 hover:bg-white/12 hover:text-white";

function CityPicker({ onPick, onCancel }: { onPick: (city: City) => void; onCancel: (() => void) | null }) {
  const [name, setName] = useState("");
  const [cities, setCities] = useState<City[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const search = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setError(null);
    try {
      setCities(await searchCities(name.trim(), AbortSignal.timeout(10_000)));
    } catch (reason) {
      console.error("city search failed", reason);
      setError("Could not look for this city. Check your connection.");
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <form onSubmit={(event) => void search(event)} className="flex gap-2">
        <input
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-label="City"
          placeholder="Your city"
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs outline-none placeholder:text-white/35 focus:border-[color:var(--accent-color)]"
        />
        <button type="submit" className={smallButton}>
          Search
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className={smallButton}>
            Cancel
          </button>
        )}
      </form>
      {cities?.length === 0 && <p className="text-[11px] text-white/50">No city with this name.</p>}
      {cities?.map((city) => (
        <button key={city.id} type="button" onClick={() => onPick(city)} className="truncate rounded-lg px-2 py-1 text-left text-xs hover:bg-white/10">
          {city.name} <span className="text-white/45">{city.area}</span>
        </button>
      ))}
      {error && <p className="text-[11px] text-red-400">{error}</p>}
      <p className="text-[10px] text-white/35">Weather by Open-Meteo.com. Only the city is sent.</p>
    </div>
  );
}

/** Weather now and for the next days, in the chosen city. */
export function WeatherCard() {
  const { settings, update } = useSettings();
  const { city } = settings.weather;
  const { weather, error } = useWeather();
  const [choosing, setChoosing] = useState(false);

  if (!city || choosing) {
    return (
      <BentoCard title="Weather" icon={<CloudSun size={14} />}>
        <CityPicker
          onPick={({ name, latitude, longitude }) => {
            update((s) => ({ ...s, weather: { city: name, latitude, longitude } }));
            setChoosing(false);
          }}
          onCancel={city ? () => setChoosing(false) : null}
        />
      </BentoCard>
    );
  }

  const now = weather && describeSky(weather.code, weather.isDay);

  return (
    <BentoCard title="Weather" icon={<CloudSun size={14} />}>
      {weather && now && (
        <>
          <div className="flex items-center gap-3">
            <now.icon size={34} className="shrink-0 text-[color:var(--accent-color)]" />
            <span className="text-3xl font-semibold">{weather.temperature}°</span>
            <span className="text-xs text-white/55">{now.label}</span>
          </div>
          <ul className="grid grid-cols-5 gap-1" aria-label="Next days">
            {weather.days.map((day, index) => {
              const sky = describeSky(day.code);
              // Noon, so that no time zone can move the date to the day before.
              const name = new Date(`${day.date}T12:00`).toLocaleDateString("en", { weekday: "short" });
              return (
                <li key={day.date} title={sky.label} className="flex flex-col items-center gap-1 rounded-lg bg-white/5 py-1.5">
                  <span className="text-[10px] text-white/50">{index === 0 ? "Today" : name}</span>
                  <sky.icon size={16} className="text-white/75" />
                  <span className="font-mono text-[10px]">
                    {day.max}° <span className="text-white/40">{day.min}°</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {error && <p className="text-[11px] text-red-400">{error}</p>}
      <button type="button" onClick={() => setChoosing(true)} title="Change city" className="self-start text-[11px] text-white/45 hover:text-white">
        {city}
      </button>
    </BentoCard>
  );
}
