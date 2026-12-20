import { Shield } from "lucide-react";
import { BentoCard } from "../../components/ui/BentoCard";
import { Toggle } from "../../components/ui/Toggle";
import type { FocusSettings } from "../../lib/types/settings";
import { useSettings } from "../../store/SettingsContext";
import { SITES } from "../focus/distractions";
import { BlockedApps } from "./BlockedApps";
import { SettingRow } from "./SettingRow";
import { SettingSlider } from "./SettingSlider";

/** Which sites and apps are distracting, and the breathing pause before them. */
export function FocusGuardSetting() {
  const { settings, update } = useSettings();
  const { guard, breathSeconds, sites, words } = settings.focus;
  const change = (patch: Partial<FocusSettings>) => update((s) => ({ ...s, focus: { ...s.focus, ...patch } }));

  return (
    <BentoCard title="Focus guard" icon={<Shield size={14} />}>
      <SettingRow label="Pause before distractions" description="Sets the window aside while you take a breath, then asks if you still want it.">
        <Toggle label="Pause before distractions" checked={guard} onChange={(next) => change({ guard: next })} />
      </SettingRow>
      <SettingSlider
        label="Length of the pause"
        value={breathSeconds}
        min={3}
        max={30}
        format={(value) => `${value} s`}
        onChange={(next) => change({ breathSeconds: next })}
      />
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Distracting sites and apps">
        {SITES.map(({ id, label }) => {
          const on = sites.includes(id);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              onClick={() => change({ sites: on ? sites.filter((site) => site !== id) : [...sites, id] })}
              className={`rounded-full px-3 py-1 text-xs transition-colors ${
                on ? "bg-[color:var(--accent-color)]/30 text-white" : "bg-white/8 text-white/60 hover:text-white"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
      <BlockedApps apps={words} placeholder="Another word (for example Steam)" onChange={(next) => change({ words: next })} />
      <p className="text-[11px] leading-snug text-white/45">
        Only the name of the window in front is read, on this PC. Focus modes use this list too.
      </p>
    </BentoCard>
  );
}
