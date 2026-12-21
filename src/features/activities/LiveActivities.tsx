import { ArrowDownToLine, ArrowUpFromLine, Download, FileArchive, Hammer, Image, PackageOpen, Pin, RefreshCw, Radio } from "lucide-react";
import { motion } from "motion/react";
import { BentoCard } from "../../components/ui/BentoCard";
import { useMotionConfig } from "../../hooks/useMotion";
import type { LiveActivity } from "../../lib/types/activities";
import { formatSize } from "../settings/phoneFormat";
import { formatClock } from "../timer/format";
import { indicator, progressPercent } from "./progress";

const kinds = {
  archive: { icon: FileArchive, color: "#fcd34d", short: "Compress", label: "Compressing files" },
  convert: { icon: Image, color: "#c4b5fd", short: "Convert", label: "Converting images" },
  receive: { icon: ArrowDownToLine, color: "#5eead4", short: "From phone", label: "Receiving from phone" },
  send: { icon: ArrowUpFromLine, color: "#7dd3fc", short: "To phone", label: "Sending to phone" },
  update: { icon: RefreshCw, color: "#a5b4fc", short: "Update", label: "Downloading Katadacho update" },
  installUpdate: { icon: PackageOpen, color: "#a5b4fc", short: "Updating", label: "Installing Katadacho update" },
  download: { icon: Download, color: "#5eead4", short: "Download", label: "Browser download" },
  build: { icon: Hammer, color: "#c4b5fd", short: "Build", label: "Build" },
  install: { icon: PackageOpen, color: "#fcd34d", short: "Installing", label: "Installer" },
};

function title(activity: LiveActivity) {
  const { label } = kinds[activity.kind];
  return activity.tool ? `${label} · ${activity.tool}` : label;
}

function Bar({ activity }: { activity: LiveActivity }) {
  const percent = progressPercent(activity);
  const { fade } = useMotionConfig();
  if (percent === null) return null;
  return (
    <span role="progressbar" aria-label={title(activity)} aria-valuenow={percent} className="block h-full overflow-hidden rounded-full bg-white/10">
      <motion.span
        className="block h-full rounded-full"
        style={{ backgroundColor: kinds[activity.kind].color }}
        initial={false}
        animate={{ width: `${percent}%` }}
        transition={fade}
      />
    </span>
  );
}

interface ChipProps {
  activity: LiveActivity;
  count: number;
  onOpen: () => void;
}

export function ActivityChip({ activity, count, onOpen }: ChipProps) {
  const { icon: Icon, short, color } = kinds[activity.kind];
  const more = count > 1 ? ` +${count - 1}` : "";
  const summary = `${title(activity)} · ${indicator(activity)}${more}`;
  return (
    <button
      type="button"
      data-live-chip
      aria-label={`Open Live Activities, ${summary}`}
      title={summary}
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
      className="relative flex h-6 w-[166px] shrink-0 items-center gap-1.5 overflow-hidden rounded-full bg-white/[0.08] px-2.5 text-[11px] hover:bg-white/15"
    >
      <Icon aria-hidden size={13} color={color} className="shrink-0" />
      <span className="min-w-0 flex-1 truncate text-left font-medium">{activity.kind === "build" ? activity.tool : short}</span>
      <span className="shrink-0 font-mono" style={{ color }}>{indicator(activity)}</span>
      {more && <span className="text-[10px] text-white/60">{more}</span>}
      <span className="absolute inset-x-2 bottom-0 h-0.5">
        <Bar key={activity.id} activity={activity} />
      </span>
    </button>
  );
}

interface ActivitiesProps {
  activities: LiveActivity[];
  pinned: number | null;
  onPin: (id: number | null) => void;
}

export function ActivitiesTab({ activities, pinned, onPin }: ActivitiesProps) {
  return (
    <BentoCard title="Live Activities" icon={<Radio size={14} />}>
      {activities.length === 0 ? (
        <p className="py-6 text-center text-sm text-white/60">No activities running.</p>
      ) : (
        <ul className="divide-y divide-white/10">
          {activities.map((activity) => {
            const { icon: Icon, color } = kinds[activity.kind];
            const selected = pinned === activity.id;
            const percent = progressPercent(activity);
            const bytes = activity.bytes === null ? null : formatSize(activity.bytes);
            const pinLabel = selected ? "Unpin from the pill" : "Pin to the pill";
            return (
              <li key={activity.id} className="flex items-center gap-4 py-3">
                <div className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ color, backgroundColor: color + "16" }}>
                  <Icon aria-hidden size={19} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate text-sm font-medium">{title(activity)}</span>
                    <span className="font-mono text-sm" style={{ color }}>{indicator(activity)}</span>
                  </div>
                  {percent !== null && <div className="mt-2 h-1"><Bar activity={activity} /></div>}
                  <div className="mt-1.5 flex justify-between text-[11px] text-white/55">
                    {percent !== null && activity.total !== null ? (
                      <span>{bytes} of {formatSize(activity.total)}</span>
                    ) : (
                      <span>{bytes === null ? "Running" : "Total size unknown"}</span>
                    )}
                    {bytes !== null && <span className="font-mono">{formatClock(activity.elapsedSeconds)}</span>}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`${pinLabel}, ${title(activity)}`}
                  aria-pressed={selected}
                  title={pinLabel}
                  onClick={() => onPin(selected ? null : activity.id)}
                  className={`rounded-lg p-2 hover:bg-white/10 ${selected ? "text-accent" : "text-white/50 hover:text-white"}`}
                >
                  <Pin size={15} fill={selected ? "currentColor" : "none"} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </BentoCard>
  );
}
