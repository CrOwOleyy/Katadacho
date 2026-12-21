import { Ghost } from "../../components/mascot/Ghost";
import type { GhostMood } from "../../components/mascot/mood";
import { useSettings } from "../../store/SettingsContext";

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
  const { settings } = useSettings();
  const { enabled, speed } = settings.animations;

  return (
    <section className="mascot-space bento relative isolate col-span-2 flex flex-col items-center justify-center gap-2 overflow-hidden rounded-[20px] p-3">
      <div aria-hidden="true" className="orbit" />
      <Ghost size={GHOST_SIZE} mood={mood} animated={enabled} speed={speed} followCursor={settings.mascot.followCursor} />
      <p className="flex items-center gap-1.5 text-xs font-medium text-white/80">
        <span className="size-1.5 rounded-full bg-accent" />{CAPTION[mood]}
      </p>
    </section>
  );
}
