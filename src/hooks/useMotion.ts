import type { Transition } from "motion/react";
import { useMemo } from "react";
import type { AppearanceSettings } from "../lib/types/settings";
import { useSettings } from "../store/SettingsContext";

const BASE_STIFFNESS = 400;
const BASE_DAMPING = 30;
const INSTANT: Transition = { duration: 0 };

export interface MotionConfig {
  resize: Transition;
  islandFade: Transition;
  /** Ressort à utiliser pour les changements de taille et de position. */
  spring: Transition;
  /** Transition courte pour les fondus (changement d'onglet, apparition de contenu). */
  fade: Transition;
  /** Durée du fondu entre onglets, en secondes. */
  tabSeconds: number;
  enabled: boolean;
}

/**
 * Traduit les réglages d'animation en transitions Motion. Multiplier la vitesse par `s` multiplie
 * la raideur par s² et l'amortissement par s : même ressenti, en plus rapide ou plus lent.
 */
export function motionConfig(
  enabled: boolean, speed: number, tabTransitionMs: number, motion: AppearanceSettings["motion"],
): MotionConfig {
  const spring: Transition = enabled
    ? { type: "spring", stiffness: BASE_STIFFNESS * speed * speed, damping: BASE_DAMPING * speed }
    : INSTANT;
  const fade = enabled ? { duration: 0.15 / speed } : INSTANT;
  const instant = !enabled || motion === "instant";
  return {
    spring,
    fade,
    enabled,
    tabSeconds: enabled ? tabTransitionMs / 1000 : 0,
    resize: instant ? INSTANT : motion === "smooth"
      ? { type: "tween", duration: 0.32 / speed, ease: [0.22, 1, 0.36, 1] }
      : spring,
    islandFade: instant ? INSTANT : fade,
  };
}

export function useMotionConfig(): MotionConfig {
  const { settings } = useSettings();
  const { enabled, speed, tabTransitionMs } = settings.animations;
  const { motion } = settings.appearance;
  return useMemo(() => motionConfig(enabled, speed, tabTransitionMs, motion), [enabled, speed, tabTransitionMs, motion]);
}
