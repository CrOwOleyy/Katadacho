import type { CSSProperties } from "react";
import type { AppearanceSettings } from "../lib/types/settings";

export const CLASSIC: AppearanceSettings = {
  surface: "#08080a", accent: "#7c9cff", opacity: 100, blur: 0, glow: 0, shape: "pill", motion: "spring",
};

export const THEMES: Record<string, AppearanceSettings> = {
  Classic: CLASSIC,
  Lagoon: { surface: "#072829", accent: "#5eead4", opacity: 88, blur: 14, glow: 36, shape: "pill", motion: "smooth" },
  Iris: { surface: "#20162e", accent: "#c5a1ff", opacity: 90, blur: 18, glow: 66, shape: "notch", motion: "spring" },
  Ember: { surface: "#291512", accent: "#ffab77", opacity: 96, blur: 6, glow: 48, shape: "rounded", motion: "smooth" },
  Rose: { surface: "#2b1122", accent: "#ff92b9", opacity: 90, blur: 16, glow: 55, shape: "pill", motion: "spring" },
  Glacier: { surface: "#102338", accent: "#86d9ff", opacity: 78, blur: 22, glow: 24, shape: "rounded", motion: "smooth" },
};

export function themeName(look: AppearanceSettings): string {
  return Object.keys(THEMES).find((name) =>
    (Object.keys(CLASSIC) as (keyof AppearanceSettings)[]).every((key) => look[key] === THEMES[name][key]),
  ) ?? "Custom";
}

export function hexColor(value: string): string | null {
  const match = /^#?([a-f0-9]{6})$/i.exec(value.trim());
  return match ? "#" + match[1].toLowerCase() : null;
}

function rgb(hex: string) {
  return [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
}

function hex(channels: number[]) {
  return "#" + channels.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("");
}

function luminance(channels: number[]) {
  const [r, g, b] = channels.map((byte) => {
    const n = byte / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The interface uses white text and accent-colored labels on a dark surface. */
export function readableColors(look: AppearanceSettings) {
  const base = rgb(hexColor(look.surface) ?? CLASSIC.surface);
  const factor = Math.min(1, 68 / Math.max(...base));
  const surface = base.map((value) => Math.round(value * factor));
  const background = luminance(surface);
  let accent = rgb(hexColor(look.accent) ?? CLASSIC.accent);
  while ((luminance(accent) + 0.05) / (background + 0.05) < 4.5) {
    accent = accent.map((value) => Math.ceil(value + 0.08 * (255 - value)));
  }
  return { accent: hex(accent), surface: hex(surface) };
}

function corners(shape: AppearanceSettings["shape"], expanded: boolean) {
  if (shape === "notch") return expanded ? "0 0 28px 28px" : "0 0 16px 16px";
  if (shape === "rounded") return expanded ? "16px" : "10px";
  return expanded ? "28px" : "9999px";
}

type SurfaceStyle = CSSProperties & Record<`--${string}`, string>;

/** The preview and the island use the same style. Transparency only applies to the background. */
export function islandStyle(look: AppearanceSettings, expanded: boolean, visible = true): SurfaceStyle {
  const { accent, surface } = readableColors(look);
  const glow = visible ? look.glow / 100 : 0;
  const blur = visible ? look.blur : 0;
  const channel = rgb(accent).join(", ");
  const glass = blur ? `blur(${blur}px) saturate(135%)` : undefined;
  return {
    "--accent-color": accent,
    "--color-accent": accent,
    "--color-island": surface,
    "--waveform-color": themeName(look) === "Classic" ? "#ef4444" : accent,
    "--island-blur": `${blur}px`,
    "--island-light": `rgba(${channel}, ${blur / 120})`,
    borderRadius: visible ? corners(look.shape, expanded) : "9999px",
    backgroundImage: visible
      ? `radial-gradient(ellipse at 12% 0%, rgba(${channel}, 0.095), transparent 68%), linear-gradient(165deg, #ffffff08, transparent 56%)`
      : undefined,
    backgroundColor: visible ? `rgba(${rgb(surface).join(", ")}, ${look.opacity / 100})` : `rgba(${channel}, 0.5)`,
    borderColor: glow ? `rgba(${channel}, ${0.18 + glow * 0.82})` : "rgba(255, 255, 255, 0.1)",
    boxShadow: glow
      ? `0 0 ${6 + 25 * glow}px rgba(${channel}, ${glow * 0.56}), inset 0 0 ${4 + 16 * glow}px rgba(${channel}, ${glow * 0.18}), 0 25px 50px -12px #0004`
      : undefined,
    backdropFilter: glass,
    WebkitBackdropFilter: glass,
  };
}
