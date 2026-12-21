import { Volume2, VolumeX } from "lucide-react";
import { Slider } from "../../components/ui/Slider";
import type { AudioState } from "../../lib/types/controls";
import { AudioDevicePicker } from "./AudioDevicePicker";

interface VolumeCardProps {
  state: AudioState;
  onVolume: (level: number) => void;
  onToggleMute: () => void;
  onSelectDevice: (deviceId: string) => void;
}

export function VolumeCard({ state, onVolume, onToggleMute, onSelectDevice }: VolumeCardProps) {
  return (
    <section aria-label="Volume" className="bento col-span-6 grid grid-cols-[1fr_38%] items-center gap-5 rounded-[18px] px-4 py-3.5">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={state.muted ? "Unmute" : "Mute"}
          className="card-icon transition-colors hover:text-white"
        >
          {state.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
        <span className="text-[13px] font-semibold">Volume</span>
        <Slider
          value={state.volume}
          label="Main volume"
          onCommit={onVolume}
        />
        <span className="w-10 shrink-0 text-right text-xs font-medium tabular-nums text-white/80">{state.volume}%</span>
      </div>
      <AudioDevicePicker
        devices={state.devices}
        activeId={state.activeDevice?.id}
        onSelect={onSelectDevice}
      />
    </section>
  );
}
