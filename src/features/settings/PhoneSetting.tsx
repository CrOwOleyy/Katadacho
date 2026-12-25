import { FolderOpen, QrCode, Smartphone, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BentoCard } from "../../components/ui/BentoCard";
import { Toggle } from "../../components/ui/Toggle";
import { usePhoneStatus } from "../../hooks/usePhoneStatus";
import { ipc } from "../../lib/ipc";
import type { PairingCode } from "../../lib/types/phone";
import { useSettings } from "../../store/SettingsContext";
import { formatLastSeen, formatLimit, formatSize } from "./phoneFormat";
import { PhoneDeckSetting } from "./PhoneDeckSetting";
import { SettingRow } from "./SettingRow";
import { SettingSlider } from "./SettingSlider";

const smallButton = "rounded-lg bg-white/8 px-3 py-1 text-xs text-white/70 hover:bg-white/12 hover:text-white";

/** Turns the phone link on, pairs phones with a QR code, and lists the phones and files shared with them. */
export function PhoneSetting() {
  const { settings, update } = useSettings();
  const { enabled, maxFileMb } = settings.phone;
  const { status, refresh } = usePhoneStatus();
  const [code, setCode] = useState<PairingCode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const deviceCount = useRef(0);

  const devices = status?.devices ?? [];
  const running = enabled && status?.running === true;

  // A new phone was paired: the QR code has done its job.
  useEffect(() => {
    if (devices.length > deviceCount.current) setCode(null);
    deviceCount.current = devices.length;
  }, [devices.length]);

  // The QR code stops working after a while, so stop showing it too.
  useEffect(() => {
    if (!code) return;
    const timer = window.setTimeout(() => setCode(null), code.expiresInSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [code]);

  // Turning the link off also hides a QR code that no longer works.
  useEffect(() => {
    if (!running) setCode(null);
  }, [running]);

  const showCode = async () => {
    setError(null);
    try {
      setCode(await ipc.phoneStartPairing());
    } catch (reason) {
      setError(String(reason));
    }
  };

  const hideCode = () => {
    setCode(null);
    void ipc.phoneCancelPairing();
  };

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      await refresh();
    } catch (reason) {
      setError(String(reason));
    }
  };

  const shownError = error ?? status?.error ?? null;

  return (
    <BentoCard title="Phone" icon={<Smartphone size={14} />}>
      <SettingRow label="Phone link" description="Send files between this PC and your phone on the same Wi-Fi.">
        <Toggle
          label="Turn the phone link on"
          checked={enabled}
          onChange={(next) => update((s) => ({ ...s, phone: { ...s.phone, enabled: next } }))}
        />
      </SettingRow>

      {enabled && !running && !shownError && <p className="text-[11px] text-white/55">Starting…</p>}

      {running && (
        <>
          <p className="text-[11px] leading-snug text-white/45">
            Visible as {status?.pcName} on the local network. Only phones you approve can connect.
          </p>

          {code ? (
            <div className="flex flex-col items-center gap-2 rounded-xl bg-white/5 p-3">
              <img
                alt="QR code to pair a phone"
                className="h-44 w-44 rounded-lg bg-white"
                src={`data:image/svg+xml;utf8,${encodeURIComponent(code.svg)}`}
              />
              <p className="text-center text-[11px] leading-snug text-white/55">
                Scan it with the Katadacho app on your phone. It works for {Math.round(code.expiresInSeconds / 60)} minutes.
              </p>
              <button type="button" onClick={hideCode} className={smallButton}>
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void showCode()}
              className="flex items-center justify-center gap-2 rounded-lg bg-[color:var(--accent-color)]/25 px-3 py-1.5 text-xs font-medium hover:bg-[color:var(--accent-color)]/35"
            >
              <QrCode size={14} />
              Pair a phone
            </button>
          )}

          {devices.length > 0 && (
            <ul className="flex flex-col gap-1.5" aria-label="Paired phones">
              {devices.map((device) => (
                <li key={device.id} className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-3 py-1.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium">{device.name}</p>
                    <p className="text-[10px] text-white/45">{formatLastSeen(device.lastSeenMs, Date.now())}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void run(() => ipc.phoneRemoveDevice(device.id))}
                    className="shrink-0 rounded-md px-2 py-1 text-[11px] text-white/55 hover:bg-white/10 hover:text-red-300"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}

          {(status?.outbox.length ?? 0) > 0 && (
            <div className="flex flex-col gap-1.5">
              <p className="text-[10px] font-medium uppercase tracking-wider text-white/45">Waiting for your phone</p>
              <ul className="flex flex-col gap-1" aria-label="Files shared with phones">
                {status?.outbox.map((file) => (
                  <li key={file.id} className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-3 py-1">
                    <span className="min-w-0 truncate text-xs">{file.name}</span>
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
          <p className="text-[11px] leading-snug text-white/45">Drop a file on the island to send it to your phone.</p>

          <SettingSlider
            label="Largest file"
            description="Bigger files from a phone are refused."
            value={maxFileMb}
            min={50}
            max={10240}
            step={50}
            format={formatLimit}
            onChange={(next) => update((s) => ({ ...s, phone: { ...s.phone, maxFileMb: next } }))}
          />
          <button
            type="button"
            onClick={() => void run(() => ipc.phoneOpenInbox())}
            className={`flex items-center justify-center gap-2 ${smallButton}`}
          >
            <FolderOpen size={13} />
            Open received files
          </button>
          <SettingRow label="Shared clipboard" description="Your phones can send a text here, and take the last text you copied. Passwords stay out.">
            <Toggle
              label="Share the clipboard with paired phones"
              checked={settings.phone.clipboardEnabled}
              onChange={(next) => update((s) => ({ ...s, phone: { ...s.phone, clipboardEnabled: next } }))}
            />
          </SettingRow>
          <PhoneDeckSetting />
        </>
      )}

      {shownError && (
        <p className="line-clamp-3 text-[11px] leading-snug text-red-400" title={shownError}>
          {shownError}
        </p>
      )}
    </BentoCard>
  );
}
