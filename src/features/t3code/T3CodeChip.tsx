import { Bot } from "lucide-react";
import type { T3Thread } from "../../lib/types/t3code";
import { needsUser } from "./news";

/** Agents at work, in the closed pill. It turns amber when one waits for the user. */
export function T3CodeChip({ threads }: { threads: T3Thread[] }) {
  const waiting = threads.filter(needsUser).length;
  const working = threads.filter((thread) => thread.status === "working").length;
  const label = waiting > 0 ? `${waiting} waiting for you in T3 Code` : `${working} working in T3 Code`;

  return (
    <div
      role="img"
      aria-label={label}
      title={label}
      className={`flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 ${waiting > 0 ? "text-amber-300" : "text-sky-300"}`}
    >
      <Bot size={12} className={waiting > 0 ? undefined : "motion-safe:animate-pulse"} />
      <span className="font-mono text-[11px] text-white">{waiting || working}</span>
    </div>
  );
}
