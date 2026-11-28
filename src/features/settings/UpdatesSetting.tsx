import { getVersion } from "@tauri-apps/api/app";
import { listen } from "@tauri-apps/api/event";
import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import { BentoCard } from "../../components/ui/BentoCard";
import { Toggle } from "../../components/ui/Toggle";
import { ipc } from "../../lib/ipc";
import type { UpdateChannel } from "../../lib/types/settings";
import type { UpdateInfo, UpdateProgress } from "../../lib/types/updates";
import { useSettings } from "../../store/SettingsContext";
import { SettingRow } from "./SettingRow";

type Status =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "latest" }
  | { kind: "available"; info: UpdateInfo }
  | { kind: "installing"; progress: UpdateProgress | null }
  | { kind: "error"; message: string };

const CHANNELS: { id: UpdateChannel; label: string }[] = [
  { id: "stable", label: "Stable" },
  { id: "beta", label: "Beta" },
];

function percent(progress: UpdateProgress | null) {
  if (!progress?.total) return "";
  return ` ${Math.round((progress.downloaded / progress.total) * 100)} %`;
}

/** Update channel, automatic checks, and a button to check and install by hand. */
export function UpdatesSetting() {
  const { settings, update } = useSettings();
  const { channel, autoCheck } = settings.updates;
  const [version, setVersion] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  useEffect(() => {
    getVersion()
      .then(setVersion)
      .catch(() => setVersion(null));
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let active = true;
    listen<UpdateProgress>("update-progress", (event) => setStatus({ kind: "installing", progress: event.payload }))
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      })
      .catch((reason: unknown) => console.error("update-progress listener failed", reason));
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  const check = async () => {
    setStatus({ kind: "checking" });
    try {
      const info = await ipc.checkForUpdate();
      setStatus(info ? { kind: "available", info } : { kind: "latest" });
    } catch (reason) {
      setStatus({ kind: "error", message: String(reason) });
    }
  };

  const install = async () => {
    setStatus({ kind: "installing", progress: null });
    try {
      await ipc.installUpdate();
    } catch (reason) {
      setStatus({ kind: "error", message: String(reason) });
    }
  };

  const setChannel = (next: UpdateChannel) => {
    setStatus({ kind: "idle" });
    void update((s) => ({ ...s, updates: { ...s.updates, channel: next } }));
  };

  const busy = status.kind === "checking" || status.kind === "installing";

  return (
    <BentoCard title="Updates" icon={<Download size={14} />}>
      <SettingRow
        label="Channel"
        description={channel === "beta" ? "Test versions first. They may have bugs." : "Official releases only."}
      >
        <div className="flex rounded-lg bg-white/8 p-0.5" role="radiogroup" aria-label="Update channel">
          {CHANNELS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={channel === item.id}
              disabled={busy}
              onClick={() => setChannel(item.id)}
              className={`rounded-md px-2.5 py-1 text-xs transition-colors ${
                channel === item.id ? "bg-[color:var(--accent-color)]/30 text-white" : "text-white/55 hover:text-white"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </SettingRow>
      <SettingRow label="Check automatically" description="At startup, then every 6 hours.">
        <Toggle
          label="Check for updates automatically"
          checked={autoCheck}
          onChange={(next) => update((s) => ({ ...s, updates: { ...s.updates, autoCheck: next } }))}
        />
      </SettingRow>
      <div className="flex items-center justify-between gap-3 pt-1">
        <p className="min-w-0 line-clamp-2 text-[11px] leading-snug text-white/55">
          {status.kind === "checking" && "Checking…"}
          {status.kind === "latest" && `Up to date${version ? ` (${version})` : ""}.`}
          {status.kind === "available" && `Version ${status.info.version} is available.`}
          {status.kind === "installing" && `Installing…${percent(status.progress)}`}
          {status.kind === "error" && (
            <span className="text-red-400" title={status.message}>
              {status.message}
            </span>
          )}
          {status.kind === "idle" && (version ? `Version ${version}` : "")}
        </p>
        {status.kind === "available" ? (
          <button
            type="button"
            onClick={() => void install()}
            className="shrink-0 rounded-lg bg-[color:var(--accent-color)]/25 px-3 py-1 text-xs font-medium hover:bg-[color:var(--accent-color)]/35"
          >
            Install and restart
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => void check()}
            className="shrink-0 rounded-lg bg-white/8 px-3 py-1 text-xs text-white/70 hover:bg-white/12 hover:text-white disabled:opacity-50"
          >
            Check now
          </button>
        )}
      </div>
    </BentoCard>
  );
}
