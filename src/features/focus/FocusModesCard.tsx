import { Focus, Play, Square } from "lucide-react";
import { useState } from "react";
import { BentoCard } from "../../components/ui/BentoCard";
import { Toggle } from "../../components/ui/Toggle";
import type { FocusModeState } from "../../hooks/useFocusMode";
import type { FocusMode, FocusModeId } from "../../lib/types/settings";
import { useSettings } from "../../store/SettingsContext";
import { SettingRow } from "../settings/SettingRow";
import { SettingSlider } from "../settings/SettingSlider";
import { SITES } from "./distractions";
import { FOCUS_MODES, focusModeLabel } from "./modes";

/** Work, Study, Sleep and Game: each one sets the timer, the distractions, the notifications and the music. */
export function FocusModesCard({ focus }: { focus: FocusModeState }) {
  const { settings, update } = useSettings();
  const [chosen, setChosen] = useState<FocusModeId>(focus.active ?? "work");
  const [error, setError] = useState<string | null>(null);
  const shown = focus.active ?? chosen;
  const mode = settings.focus[shown];

  const change = (patch: Partial<FocusMode>) =>
    update((s) => ({ ...s, focus: { ...s.focus, [shown]: { ...s.focus[shown], ...patch } } }));

  const run = (action: () => Promise<void>) => {
    setError(null);
    action().catch((reason: unknown) => setError(String(reason)));
  };

  const blocked = SITES.filter((site) => settings.focus.sites.includes(site.id)).map((site) => site.label);

  return (
    <BentoCard title="Focus modes" icon={<Focus size={14} />}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-1 rounded-xl bg-white/5 p-1">
          {FOCUS_MODES.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={shown === id}
              disabled={focus.active !== null}
              onClick={() => setChosen(id)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed ${
                shown === id ? "bg-white/15 text-white" : "text-white/50 hover:text-white disabled:opacity-40"
              }`}
            >
              <Icon size={13} />
              {label}
            </button>
          ))}
        </div>
        {focus.active ? (
          <button
            type="button"
            onClick={() => run(focus.end)}
            className="flex items-center gap-1.5 rounded-xl bg-white px-4 py-1.5 text-xs font-medium text-black"
          >
            <Square size={12} className="fill-current" />
            End {focusModeLabel(focus.active)}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => run(() => focus.start(shown))}
            className="flex items-center gap-1.5 rounded-xl bg-[color:var(--accent-color)] px-4 py-1.5 text-xs font-medium text-black"
          >
            <Play size={12} className="fill-current" />
            Start {focusModeLabel(shown)}
          </button>
        )}
      </div>
      <div>
        {!focus.active && (
          <SettingSlider
            label="Length"
            description="0 = until you end it."
            value={mode.minutes}
            min={0}
            max={180}
            step={5}
            format={(value) => (value === 0 ? "No timer" : `${value} min`)}
            onChange={(minutes) => change({ minutes })}
          />
        )}
        <SettingRow
          label="Set distractions aside"
          description={blocked.length > 0 ? `${blocked.join(", ")}. Choose them in Settings.` : "None chosen yet, see Settings."}
        >
          <Toggle label="Set distractions aside" checked={mode.blockDistractions} onChange={(blockDistractions) => change({ blockDistractions })} />
        </SettingRow>
        <SettingRow label="Only Claude can reach you" description="Other notifications wait in the notification centre.">
          <Toggle label="Only Claude can reach you" checked={mode.onlyClaude} onChange={(onlyClaude) => change({ onlyClaude })} />
        </SettingRow>
        <SettingRow label="Keep my music on">
          <Toggle label="Keep my music on" checked={mode.keepMusic} onChange={(keepMusic) => change({ keepMusic })} />
        </SettingRow>
      </div>
      {error && <p className="text-[11px] text-red-400">{error}</p>}
    </BentoCard>
  );
}
