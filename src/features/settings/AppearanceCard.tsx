import { Check, Palette, RotateCcw } from "lucide-react";
import { useState } from "react";
import { Slider } from "../../components/ui/Slider";
import { CLASSIC, hexColor, readableColors, themeName, THEMES } from "../../island/appearance";
import type { AppearanceSettings } from "../../lib/types/settings";
import { useSettings } from "../../store/SettingsContext";
import { AppearancePreview } from "./AppearancePreview";

interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

function ColorField({ label, value, onChange }: ColorFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const invalid = draft !== null && !hexColor(draft);
  return (
    <div className="flex items-center justify-between gap-1">
      <span className="text-xs text-white/80">{label}</span>
      <div className={`flex items-center gap-2 rounded-lg border bg-black/15 px-2 py-1.5 ${
        invalid ? "border-red-400" : "border-white/10 focus-within:border-accent"
      }`}>
        <span className="relative size-5 overflow-hidden rounded-md border border-white/25" style={{ backgroundColor: value }}>
          <input
            type="color"
            aria-label={`Pick ${label.toLowerCase()} color`}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </span>
        <input
          type="text"
          aria-label={`${label} hex color`}
          aria-invalid={invalid}
          spellCheck={false}
          placeholder="#RRGGBB"
          maxLength={7}
          value={draft ?? value.toUpperCase()}
          className="w-[61px] bg-transparent font-mono text-xs uppercase text-white/90 outline-none"
          onFocus={(event) => event.target.select()}
          onChange={(event) => {
            const next = event.target.value;
            setDraft(next);
            const color = hexColor(next);
            if (color) onChange(color);
          }}
          onBlur={() => setDraft(null)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
      </div>
    </div>
  );
}

interface ChoiceProps<T extends string> {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
}

function Choice<T extends string>({ label, options, value, onChange }: ChoiceProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex items-center justify-between gap-3">
      <span className="text-xs text-white/80">{label}</span>
      <div className="grid w-[260px] grid-cols-3 gap-1 rounded-xl bg-black/25 p-1">
        {options.map((option) => (
          <button
            type="button"
            key={option}
            aria-pressed={option === value}
            onClick={() => onChange(option)}
            className={`rounded-lg py-1.5 text-xs font-medium capitalize ${
              option === value ? "bg-accent/20 text-accent" : "text-white/60 hover:bg-white/10 hover:text-white"
            }`}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}

const SLIDERS = [
  { key: "opacity", label: "Opacity", min: 60, max: 100, unit: "%" },
  { key: "blur", label: "Blur", min: 0, max: 24, unit: " px" },
  { key: "glow", label: "Edge glow", min: 0, max: 100, unit: "%" },
] as const;

export function AppearanceCard() {
  const { settings: { appearance: look, animations }, update } = useSettings();
  const patch = (change: Partial<AppearanceSettings>) =>
    update((s) => ({ ...s, appearance: { ...s.appearance, ...change } }));
  const name = themeName(look);
  const colors = readableColors(look);
  const adjusted = colors.accent !== look.accent.toLowerCase() || colors.surface !== look.surface.toLowerCase();

  return (
    <section aria-label="Appearance" className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
      <header className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-white/60">
          <Palette size={15} className="text-accent" /> Appearance
        </h2>
        <button
          type="button"
          onClick={() => patch(CLASSIC)}
          className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] text-white/65 hover:bg-white/10 hover:text-white"
        >
          <RotateCcw size={12} /> Reset appearance
        </button>
      </header>

      <div className="grid grid-cols-[280px_minmax(0,1fr)] gap-6">
        <div>
          <AppearancePreview />
          <div className="mb-2 mt-3 flex items-center justify-between">
            <span className="text-xs font-medium text-white/75">Themes</span>
            <span className="text-[11px] font-medium text-accent">{name}</span>
          </div>
          <div role="group" aria-label="Themes" className="flex justify-between">
            {Object.entries(THEMES).map(([title, preset]) => (
              <button
                key={title}
                type="button"
                aria-label={`Apply ${title} theme`}
                aria-pressed={name === title}
                title={title}
                onClick={() => patch(preset)}
                style={{
                  background: `linear-gradient(135deg, ${preset.accent} 0%, ${preset.accent} 46%, ${preset.surface} 48%)`,
                  outlineColor: preset.accent,
                }}
                className={`grid size-9 place-items-center rounded-full border border-white/15 hover:border-white/70 ${
                  name === title ? "outline-2 outline-offset-2" : ""
                }`}
              >
                {name === title && <Check size={16} strokeWidth={3} className="drop-shadow-[0_1px_2px_black]" />}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-2">
          <div className="grid grid-cols-2 gap-4">
            <ColorField label="Surface" value={look.surface} onChange={(surface) => patch({ surface })} />
            <ColorField label="Accent" value={look.accent} onChange={(accent) => patch({ accent })} />
          </div>
          <div className="space-y-1">
            {SLIDERS.map(({ key, label, min, max, unit }) => (
              <div key={key} className="grid h-7 grid-cols-[1fr_200px_48px] items-center gap-3">
                <span className="text-xs text-white/80">{label}</span>
                <Slider live label={label} value={look[key]} min={min} max={max} onCommit={(value) => patch({ [key]: value })} />
                <span className="text-right font-mono text-[11px] text-white/65">{look[key]}{unit}</span>
              </div>
            ))}
          </div>
          <Choice
            label="Shape" options={["pill", "rounded", "notch"] as const}
            value={look.shape} onChange={(shape) => patch({ shape })}
          />
          <Choice
            label="Opening" options={["spring", "smooth", "instant"] as const}
            value={look.motion} onChange={(motion) => patch({ motion })}
          />
        </div>
      </div>
      {(adjusted || !animations.enabled) && (
        <p role="status" className="mt-3 text-[11px] text-white/60">
          {adjusted && "Colors adjusted for text contrast. "}
          {!animations.enabled && "Animations are disabled. Enable them below to use opening effects."}
        </p>
      )}
    </section>
  );
}
