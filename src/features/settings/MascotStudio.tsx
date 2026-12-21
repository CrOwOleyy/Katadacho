import { Check, ChevronLeft, ChevronRight, RotateCcw, Palette } from "lucide-react";
import { useState } from "react";
import { changeDesign, colorFor, designFor, MODELS } from "../../components/mascot/design";
import { Ghost } from "../../components/mascot/Ghost";
import { GHOST_MOODS, type GhostMood } from "../../components/mascot/mood";
import { Slider } from "../../components/ui/Slider";
import { Toggle } from "../../components/ui/Toggle";
import { MASCOT_STYLES, type MascotDesign, type MascotStyle } from "../../lib/types/settings";
import { useSettings } from "../../store/SettingsContext";

const TINTS = ["#ffb386", "#ff8fb7", "#bd9bff", "#7cbdff", "#4de2c0", "#ffdb70"];

export function MascotStudio() {
  const { settings: { mascot, appearance, animations }, update } = useSettings();
  const [mood, setMood] = useState<GhostMood>("idle");
  const [pulse, setPulse] = useState(0);
  const [hover, setHover] = useState<MascotStyle | null>(null);
  const { style } = mascot;
  const design = designFor(mascot);
  const color = colorFor(style, design, appearance.accent);
  const select = (style: MascotStyle) => update((s) => ({ ...s, mascot: { ...s.mascot, style } }));
  const patch = (change: Partial<MascotDesign> | null) =>
    update((s) => ({ ...s, mascot: changeDesign(s.mascot, change) }));
  const cycleMood = (by: number) => {
    const count = GHOST_MOODS.length;
    setMood(GHOST_MOODS[(GHOST_MOODS.indexOf(mood) + by + count) % count]);
  };
  const preview = { model: style, design, mood, pulse, animated: animations.enabled, speed: animations.speed, accent: appearance.accent };
  const paused = !animations.enabled || design.energy === 0;
  return (
    <section aria-label="Mascot studio" className="bento grid grid-cols-[204px_1fr] gap-4 rounded-[18px] p-3.5">
      <div className="flex flex-col gap-2">
        <div className="flex flex-1 flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border border-white/10"
          style={{ background: `radial-gradient(ellipse at 50% 42%, ${color}36, transparent 70%), #0b0c13` }}>
          <button type="button" className="rounded-full" aria-label="Bounce mascot" disabled={paused}
            onClick={() => setPulse((n) => n + 1)}>
            <Ghost size={148} followCursor={mascot.followCursor} {...preview} />
          </button>
          <div className="flex h-9 w-[156px] items-center justify-between rounded-full border border-white/10 bg-[#08080a] px-3">
            <Ghost size={30} {...preview} />
            <span className="text-[11px] font-semibold tabular-nums text-white/85">09:41</span>
          </div>
          <p className="mt-1 text-[10px] text-white/60">{paused ? "Animation off" : "Click the ghost to bounce"}</p>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-black/25 px-1 text-xs">
          <button type="button" className="player-button" aria-label="Previous mood" onClick={() => cycleMood(-1)}>
            <ChevronLeft size={15} />
          </button>
          <select aria-label="Preview mood" value={mood} className="bg-transparent text-center font-medium capitalize"
            onChange={(e) => setMood(e.target.value as GhostMood)}>
            {GHOST_MOODS.map((value) => <option key={value} className="bg-[#171820]" value={value}>{value}</option>)}
          </select>
          <button type="button" className="player-button" aria-label="Next mood" onClick={() => cycleMood(1)}>
            <ChevronRight size={15} />
          </button>
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[14px] font-semibold">{MODELS[style].name}</h2>
          <button type="button" onClick={() => patch(null)}
            className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] text-white/70 hover:bg-white/10 hover:text-white">
            <RotateCcw size={12} /> Reset this design
          </button>
        </div>
        <div role="group" aria-label="Ghost style" className="grid grid-cols-5 gap-1.5">
          {MASCOT_STYLES.map((model) => (
            <button type="button" key={model} aria-pressed={model === style} aria-label={MODELS[model].name}
              onClick={() => select(model)} onPointerEnter={() => setHover(model)} onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(model)} onBlur={() => setHover(null)}
              className={`relative flex flex-col items-center justify-center rounded-xl border py-1 text-[11px] font-medium
                ${model === style ? "border-accent bg-accent/12 text-white" : "border-white/5 bg-black/20 text-white/70 hover:bg-white/5"}`}>
              {model === style && <Check size={12} className="absolute right-1.5 top-1.5 text-accent" />}
              <Ghost size={52} model={model} design={designFor(mascot, model)} accent={appearance.accent}
                animated={animations.enabled && hover === model} speed={animations.speed} />
              {MODELS[model].name}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span>Tint</span>
          <div role="group" aria-label="Tint" className="flex items-center gap-2.5">
            <button type="button" aria-pressed={design.tint === null} onClick={() => patch({ tint: null })}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] ${!design.tint ? "bg-accent/15 text-accent" : "bg-white/5 text-white/75"}`}>
              {style === "aurora" ? "Theme" : "Original"}
            </button>
            {TINTS.map((tint) => (
              <button type="button" key={tint} aria-pressed={design.tint === tint} aria-label={`Tint ${tint}`}
                onClick={() => patch({ tint })}
                className="grid size-5 place-items-center rounded-full text-black" style={{ backgroundColor: tint }}>
                {design.tint === tint && <Check size={13} />}
              </button>
            ))}
            <label className="relative grid size-6 cursor-pointer place-items-center overflow-hidden rounded-full border-2 focus-within:ring-2"
              style={{ borderColor: color }}>
              <Palette size={13} />
              <input type="color" value={color} aria-label="Custom mascot color"
                onChange={(e) => patch({ tint: e.target.value })} className="absolute inset-0 size-full cursor-pointer opacity-0" />
            </label>
          </div>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span>Energy</span>
          <Slider label="Mascot energy" value={design.energy} min={0} max={150} step={5} live onCommit={(energy) => patch({ energy })} />
          <span className="w-10 shrink-0 text-right tabular-nums text-white/70">{design.energy}%</span>
          <span className="ml-1 border-l border-white/10 pl-4">Spring</span>
          <Toggle label="Show mascot spring" checked={design.spring} onChange={(spring) => patch({ spring })} />
        </div>
      </div>
    </section>
  );
}
