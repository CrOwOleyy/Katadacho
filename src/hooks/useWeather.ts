import { useEffect, useState } from "react";
import { fetchWeather, type Weather } from "../features/day/weather";
import { useSettings } from "../store/SettingsContext";

const REFRESH_MS = 30 * 60_000;
/** After a failure (no network yet, for example). */
const RETRY_MS = 60_000;

/** Weather of the chosen city, or null while there is none. */
export function useWeather() {
  const { settings } = useSettings();
  const { city, latitude, longitude } = settings.weather;
  const [weather, setWeather] = useState<Weather | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setWeather(null);
    setError(null);
    if (!city) return;
    const abort = new AbortController();
    let timer: number | undefined;
    const load = async () => {
      let next = REFRESH_MS;
      try {
        const loaded = await fetchWeather(latitude, longitude, abort.signal);
        if (abort.signal.aborted) return;
        setWeather(loaded);
        setError(null);
      } catch (reason) {
        if (abort.signal.aborted) return;
        console.error("weather failed", reason);
        setError("The weather is not available right now.");
        next = RETRY_MS;
      }
      timer = window.setTimeout(() => void load(), next);
    };
    void load();
    return () => {
      abort.abort();
      window.clearTimeout(timer);
    };
  }, [city, latitude, longitude]);

  return { weather, error };
}
