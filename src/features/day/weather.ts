import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Moon, Sun } from "lucide-react";
import type { ComponentType } from "react";

export interface City {
  id: number;
  name: string;
  /** Region and country, to tell apart cities with the same name. */
  area: string;
  latitude: number;
  longitude: number;
}

export interface DayForecast {
  /** Local date, 2026-01-31. */
  date: string;
  code: number;
  max: number;
  min: number;
}

export interface Weather {
  temperature: number;
  code: number;
  isDay: boolean;
  days: DayForecast[];
}

interface Sky {
  label: string;
  icon: ComponentType<{ size?: number; className?: string }>;
}

/** Plain words for a WMO weather code. */
export function describeSky(code: number, isDay = true): Sky {
  if (code === 0) return { label: "Clear", icon: isDay ? Sun : Moon };
  if (code <= 2) return { label: "Partly cloudy", icon: isDay ? CloudSun : Cloud };
  if (code === 3) return { label: "Cloudy", icon: Cloud };
  if (code === 45 || code === 48) return { label: "Fog", icon: CloudFog };
  if (code >= 51 && code <= 57) return { label: "Drizzle", icon: CloudDrizzle };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: "Snow", icon: CloudSnow };
  if (code >= 95) return { label: "Thunderstorm", icon: CloudLightning };
  return { label: "Rain", icon: CloudRain };
}

async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`The weather service answered ${response.status}.`);
  return (await response.json()) as T;
}

export async function searchCities(name: string, signal: AbortSignal): Promise<City[]> {
  const query = new URLSearchParams({ name, count: "5", language: "en" });
  const { results = [] } = await getJson<{
    results?: { id: number; name: string; admin1?: string; country?: string; latitude: number; longitude: number }[];
  }>(`https://geocoding-api.open-meteo.com/v1/search?${query}`, signal);
  return results.map(({ id, name, admin1, country, latitude, longitude }) => ({
    id,
    name,
    area: [admin1, country].filter(Boolean).join(", "),
    latitude,
    longitude,
  }));
}

interface ForecastAnswer {
  current: { temperature_2m: number; weather_code: number; is_day: number };
  daily: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[] };
}

export function readForecast({ current, daily }: ForecastAnswer): Weather {
  return {
    temperature: Math.round(current.temperature_2m),
    code: current.weather_code,
    isDay: current.is_day === 1,
    days: daily.time.map((date, i) => ({
      date,
      code: daily.weather_code[i],
      max: Math.round(daily.temperature_2m_max[i]),
      min: Math.round(daily.temperature_2m_min[i]),
    })),
  };
}

export async function fetchWeather(latitude: number, longitude: number, signal: AbortSignal): Promise<Weather> {
  const query = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current: "temperature_2m,weather_code,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min",
    forecast_days: "5",
    timezone: "auto",
  });
  return readForecast(await getJson(`https://api.open-meteo.com/v1/forecast?${query}`, signal));
}
