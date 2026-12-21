import type { MascotDesign, MascotSettings, MascotStyle } from "../../lib/types/settings";

export const DEFAULT_DESIGN: MascotDesign = { tint: null, energy: 100, spring: true };

export const MODELS: Record<MascotStyle, { name: string; color: string }> = {
  vanilla: { name: "Vanilla", color: "#ffe0b6" },
  opal: { name: "Opal", color: "#9bcfff" },
  plush: { name: "Plush", color: "#f4ce98" },
  cosmos: { name: "Cosmos", color: "#ad7dff" },
  visor: { name: "Visor", color: "#58ffca" },
  origami: { name: "Origami", color: "#ffe0af" },
  mochi: { name: "Mochi", color: "#ff9069" },
  aurora: { name: "Aurora", color: "#83aaff" },
  melody: { name: "Melody", color: "#ffbf89" },
  voxel: { name: "Voxel", color: "#ffd896" },
};

export function designFor(mascot: MascotSettings, style = mascot.style): MascotDesign {
  return mascot.designs[style] ?? DEFAULT_DESIGN;
}

export function changeDesign(mascot: MascotSettings, patch: Partial<MascotDesign> | null): MascotSettings {
  const designs = { ...mascot.designs };
  if (patch) designs[mascot.style] = { ...designFor(mascot), ...patch };
  else delete designs[mascot.style];
  return { ...mascot, designs };
}

export function colorFor(style: MascotStyle, design: MascotDesign, accent?: string): string {
  return design.tint ?? (style === "aurora" ? accent : undefined) ?? MODELS[style].color;
}
