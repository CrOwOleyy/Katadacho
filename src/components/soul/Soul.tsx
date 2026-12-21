import { createContext, useContext } from "react";
import { useSettings } from "../../store/SettingsContext";
import { designFor } from "../mascot/design";
import { Ghost } from "../mascot/Ghost";
import type { GhostMood } from "../mascot/mood";

export const MascotActivity = createContext<{ timerProgress?: number; dragging: boolean }>({ dragging: false });

interface SoulProps {
  size?: number;
  mood?: GhostMood;
  pulse?: number;
  still?: boolean;
}

/** All live surfaces use the same style, including the small appearance preview. */
export function Soul({ size = 30, mood = "idle", pulse = 0, still = false }: SoulProps) {
  const { settings: { mascot, appearance, animations } } = useSettings();
  const activity = useContext(MascotActivity);
  return (
    <Ghost size={size} mood={mood} model={mascot.style} design={designFor(mascot)}
      accent={appearance.accent} animated={!still && animations.enabled} speed={animations.speed}
      followCursor={mascot.followCursor} liveAudio pulse={pulse}
      timerProgress={!still && mascot.style === "cosmos" ? activity.timerProgress : undefined}
      unfolding={!still && mascot.style === "origami" && activity.dragging} />
  );
}
