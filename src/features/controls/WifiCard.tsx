import { Wifi, Signal } from "lucide-react";
import { BentoCard } from "../../components/ui/BentoCard";
import { Toggle } from "../../components/ui/Toggle";
import type { NetworkBluetoothState } from "../../lib/types/controls";

interface WifiCardProps {
  state: NetworkBluetoothState;
  onToggle: (enable: boolean) => void;
}

export function WifiCard({ state, onToggle }: WifiCardProps) {
  const connected = state.wifiSsid !== null;

  return (
    <BentoCard title="Wi-Fi" icon={<Wifi size={14} />} className="col-span-2">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-medium">
          {connected ? state.wifiSsid : state.wifiEnabled === false ? "Off" : "Not connected"}
        </span>
        {connected && state.wifiSignal !== null && (
          <span className="ml-auto flex items-center gap-1 text-[11px] tabular-nums text-white/65">
            <Signal size={13} />{state.wifiSignal}%
          </span>
        )}
        <Toggle
          checked={state.wifiEnabled}
          label="Turn Wi-Fi on"
          onChange={onToggle}
        />
      </div>
    </BentoCard>
  );
}
