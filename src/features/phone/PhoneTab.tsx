import { open } from "@tauri-apps/plugin-dialog";
import { FilePlus, FileUp, FolderOpen, Smartphone, X } from "lucide-react";
import { useState } from "react";
import { BentoCard } from "../../components/ui/BentoCard";
import { usePhoneStatus } from "../../hooks/usePhoneStatus";
import { ipc } from "../../lib/ipc";
import { useSettings } from "../../store/SettingsContext";
import { formatLastSeen, formatSize } from "../settings/phoneFormat";

const smallButton = "rounded-lg bg-white/8 px-3 py-1 text-xs text-white/70 hover:bg-white/12 hover:text-white";

interface PhoneTabProps {
  /** True while files are dragged over the island. */
  dragging: boolean;
}

/** Sends files to the paired phones and shows what waits for them. The island stays open on this tab. */
export function PhoneTab({ dragging }: PhoneTabProps) {
  const { settings, update } = useSettings();
  const { status, refresh } = usePhoneStatus();
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      await refresh();
    } catch (reason) {
      setError(String(reason));
    }
  };

  const chooseFiles = () =>
    run(async () => {
      const picked = await open({ multiple: true, directory: false, title: "Send to your phone" });
      if (picked && picked.length > 0) await ipc.phoneShareFiles(picked);
    });

  if (!settings.phone.enabled) {
    return (
      <BentoCard title="Phone" icon={<Smartphone size={14} />}>
        <p className="text-xs leading-snug text-white/60">
          The phone link is off. Turn it on to send files between this PC and your phone on the same Wi-Fi.
        </p>
        <button
          type="button"
          onClick={() => update((s) => ({ ...s, phone: { ...s.phone, enabled: true } }))}
          className="self-start rounded-lg bg-[color:var(--accent-color)]/25 px-3 py-1.5 text-xs font-medium hover:bg-[color:var(--accent-color)]/35"
        >
          Turn on the phone link
        </button>
      </BentoCard>
    );
  }

  const devices = status?.devices ?? [];
  const outbox = status?.outbox ?? [];
  const shownError = error ?? status?.error ?? null;

  return (
    <div className="grid grid-cols-[1.4fr_1fr] gap-3">
      <div
        className={`flex min-h-48 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-4 text-center transition-colors ${
          dragging
            ? "border-[color:var(--accent-color)] bg-[color:var(--accent-color)]/15"
            : "border-white/15 bg-white/[0.03]"
        }`}
      >
        <FileUp size={28} className={dragging ? "text-[color:var(--accent-color)]" : "text-white/40"} />
        <p className="text-sm font-medium">{dragging ? "Drop to send" : "Drop files here"}</p>
        <p className="max-w-64 text-[11px] leading-snug text-white/50">
          {devices.length === 0
            ? "Pair a phone in Settings first. Files dropped now wait for it."
            : "They wait here until your phone downloads them from the Katadacho app."}
        </p>
        <button
          type="button"
          onClick={() => void chooseFiles()}
          className="mt-1 flex items-center gap-2 rounded-lg bg-[color:var(--accent-color)]/25 px-3 py-1.5 text-xs font-medium hover:bg-[color:var(--accent-color)]/35"
        >
          <FilePlus size={14} />
          Choose files
        </button>
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        <BentoCard title="Phones" icon={<Smartphone size={14} />}>
          {devices.length === 0 ? (
            <p className="text-[11px] text-white/50">No phone yet. Pair one in Settings.</p>
          ) : (
            <ul className="flex flex-col gap-1" aria-label="Paired phones">
              {devices.map((device) => (
                <li key={device.id} className="min-w-0">
                  <p className="truncate text-xs font-medium">{device.name}</p>
                  <p className="text-[10px] text-white/45">{formatLastSeen(device.lastSeenMs, Date.now())}</p>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={() => void run(() => ipc.phoneOpenInbox())}
            className={`flex items-center justify-center gap-2 ${smallButton}`}
          >
            <FolderOpen size={13} />
            Open received files
          </button>
        </BentoCard>

        {shownError && (
          <p className="line-clamp-3 text-[11px] leading-snug text-red-400" title={shownError}>
            {shownError}
          </p>
        )}
      </div>

      {outbox.length > 0 && (
        <div className="col-span-2 flex flex-col gap-1.5">
          <p className="text-[10px] font-medium uppercase tracking-wider text-white/45">Waiting for your phone</p>
          <ul className="flex flex-col gap-1" aria-label="Files shared with phones">
            {outbox.map((file) => (
              <li key={file.id} className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-3 py-1">
                <span className="min-w-0 flex-1 truncate text-xs">{file.name}</span>
                <span className="shrink-0 font-mono text-[10px] text-white/45">{formatSize(file.size)}</span>
                <button
                  type="button"
                  aria-label={`Stop sharing ${file.name}`}
                  onClick={() => void run(() => ipc.phoneCancelShare(file.id))}
                  className="shrink-0 rounded-md p-1 text-white/45 hover:bg-white/10 hover:text-white"
                >
                  <X size={12} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
