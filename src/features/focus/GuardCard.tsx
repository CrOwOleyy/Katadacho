import { motion } from "motion/react";
import { useEffect, useState } from "react";
import type { FocusGuard, GuardStop } from "../../hooks/useFocusGuard";
import { useMotionConfig } from "../../hooks/useMotion";
import type { FocusModeId } from "../../lib/types/settings";
import { focusModeLabel } from "./modes";

const ALLOW_MINUTES = [5, 15, 30];
const button = "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors";
const quietButton = `${button} bg-white/10 hover:bg-white/15 disabled:opacity-35 disabled:hover:bg-white/10`;

interface GuardCardProps {
  stop: GuardStop;
  guard: FocusGuard;
  mode: FocusModeId | null;
  onEndMode: () => void;
}

/** A breathing pause in place of the distracting window. Going on is only possible once it is over. */
export function GuardCard({ stop, guard, mode, onEndMode }: GuardCardProps) {
  const { enabled: animated } = useMotionConfig();
  const [now, setNow] = useState(() => Date.now());
  const secondsLeft = Math.max(0, Math.ceil((stop.readyAt - now) / 1000));
  const breathing = secondsLeft > 0;

  useEffect(() => {
    if (!breathing) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [breathing]);

  return (
    <div
      role="dialog"
      aria-label={`${stop.name} can wait`}
      onClick={(event) => event.stopPropagation()}
      className="flex h-full w-full items-center gap-5 px-6"
    >
      <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
        <motion.span
          aria-hidden="true"
          animate={breathing && animated ? { scale: [0.6, 1, 0.6] } : { scale: 1 }}
          transition={breathing && animated ? { duration: 5, repeat: Infinity, ease: "easeInOut" } : { duration: 0 }}
          className="absolute inset-0 rounded-full bg-[color:var(--accent-color)]/30"
        />
        <span className="relative font-mono text-lg">{breathing ? secondsLeft : ""}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div>
          <p className="truncate text-sm font-medium">
            {breathing ? "Breathe in, breathe out" : `Do you still want ${stop.name}?`}
          </p>
          <p className="truncate text-[11px] text-white/50">
            {stop.strict && mode ? `${stop.name} is set aside during ${focusModeLabel(mode)}.` : `You opened ${stop.name}.`}{" "}
            Today: {guard.today.stopped} {guard.today.stopped === 1 ? "pause" : "pauses"}, {guard.today.turnedBack} turned back.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={guard.turnBack} className={`${button} bg-[color:var(--accent-color)] text-black`}>
            Turn back
          </button>
          {stop.strict ? (
            <button type="button" disabled={breathing} onClick={onEndMode} className={quietButton}>
              End {mode ? focusModeLabel(mode) : "focus"}
            </button>
          ) : (
            ALLOW_MINUTES.map((minutes) => (
              <button key={minutes} type="button" disabled={breathing} onClick={() => guard.allow(minutes)} className={quietButton}>
                {minutes} min
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
