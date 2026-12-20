import { describe, expect, it } from "vitest";
import { describeSky, readForecast } from "./weather";

describe("weather", () => {
  it("names the sky", () => {
    const labels = [0, 2, 3, 48, 55, 61, 66, 75, 81, 86, 99].map((code) => describeSky(code).label);
    expect(labels).toEqual([
      "Clear", "Partly cloudy", "Cloudy", "Fog", "Drizzle", "Rain", "Rain", "Snow", "Rain", "Snow", "Thunderstorm",
    ]);
    expect(describeSky(0, false).icon).not.toBe(describeSky(0, true).icon);
  });

  it("reads a forecast", () => {
    const weather = readForecast({
      current: { temperature_2m: 9.6, weather_code: 3, is_day: 0 },
      daily: { time: ["2026-01-31"], weather_code: [61], temperature_2m_max: [11.2], temperature_2m_min: [-0.8] },
    });
    expect(weather).toEqual({
      temperature: 10,
      code: 3,
      isDay: false,
      days: [{ date: "2026-01-31", code: 61, max: 11, min: -1 }],
    });
  });
});
