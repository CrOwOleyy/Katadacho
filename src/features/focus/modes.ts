import { BookOpen, Briefcase, Gamepad2, Moon } from "lucide-react";
import type { ComponentType } from "react";
import type { FocusModeId } from "../../lib/types/settings";

export const FOCUS_MODES: { id: FocusModeId; label: string; icon: ComponentType<{ size?: number }> }[] = [
  { id: "work", label: "Work", icon: Briefcase },
  { id: "study", label: "Study", icon: BookOpen },
  { id: "sleep", label: "Sleep", icon: Moon },
  { id: "game", label: "Game", icon: Gamepad2 },
];

export const focusModeLabel = (id: FocusModeId) => FOCUS_MODES.find((mode) => mode.id === id)?.label ?? id;
