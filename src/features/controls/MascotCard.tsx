import { useState } from "react";
import { Soul } from "../../components/soul/Soul";
import { useSettings } from "../../store/SettingsContext";
import { designFor } from "../../components/mascot/design";
import type { GhostMood } from "../../components/mascot/mood";

/** Ce que la mascotte est en train de faire, en quelques mots. */
const CAPTION: Record<GhostMood, string> = {
  idle: "Resting",
  thinking: "Thinking",
  alert: "New notification",
  music: "Listening",
  focus: "Focused",
  sleepy: "Taking a break",
  happy: "Well done",
  sad: "Oops",
  watching: "Watching",
};

const GHOST_SIZE = 108;

export function MascotCard({ mood }: { mood: GhostMood }) {
  const [pulse, setPulse] = useState(0);
  const { settings: { mascot, animations } } = useSettings();

  return (
    <section className="mascot-space bento relative isolate col-span-2 flex flex-col items-center justify-center gap-2 overflow-hidden rounded-[20px] p-3">
      <div aria-hidden="true" className="orbit" />
      <button type="button" className="rounded-full" aria-label="Play with the mascot"
        disabled={!animations.enabled || designFor(mascot).energy === 0} onClick={() => setPulse((n) => n + 1)}>
        <Soul size={GHOST_SIZE} mood={mood} pulse={pulse} />
      </button>
      <p className="flex items-center gap-1.5 text-xs font-medium text-white/80">
        <span className="size-1.5 rounded-full bg-accent" />{CAPTION[mood]}
      </p>
    </section>
  );
}
