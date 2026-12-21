import { Sun } from "lucide-react";
import { BentoCard } from "../../components/ui/BentoCard";
import { Slider } from "../../components/ui/Slider";

interface BrightnessCardProps {
  level: number | null;
  onCommit: (level: number) => void;
}

export function BrightnessCard({ level, onCommit }: BrightnessCardProps) {
  return (
    <BentoCard title="Brightness" icon={<Sun size={14} />} className="col-span-2">
      {level === null ? (
        <span className="text-sm text-white/50">Brightness cannot be adjusted on this screen</span>
      ) : (
        <div className="flex items-center gap-3">
          <Slider value={level} label="Brightness" onCommit={onCommit} />
          <span className="shrink-0 text-xs tabular-nums text-white/75">{level}%</span>
        </div>
      )}
    </BentoCard>
  );
}
