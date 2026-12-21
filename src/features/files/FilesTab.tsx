import { open } from "@tauri-apps/plugin-dialog";
import { File, FilePlus, Folder, FolderOpen, Inbox, Smartphone, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import { BentoCard } from "../../components/ui/BentoCard";
import { useAppIcon } from "../../hooks/useAppIcon";
import type { DragPreview } from "../../hooks/useFileDrop";
import type { FileTray } from "../../hooks/useFileTray";
import type { SmartDrop } from "../../hooks/useSmartDrop";
import { ipc } from "../../lib/ipc";
import type { FileInfo } from "../../lib/types/files";
import { useSettings } from "../../store/SettingsContext";
import { formatSize } from "../settings/phoneFormat";
import { fileName } from "./tray";
import { SmartDropPanel } from "./SmartDropPanel";

/** A transparent pixel, dragged when the file has no icon. */
const NO_ICON = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const iconButton = "shrink-0 rounded-md p-1.5 text-white/45 hover:bg-white/10 hover:text-white";

interface RowProps {
  path: string;
  /** Undefined while loading, null when the file is gone. */
  info: FileInfo | null | undefined;
  onSend: (() => void) | null;
  onActions: (() => void) | null;
  onRemove: () => void;
  run: (action: () => Promise<unknown>) => void;
}

function FileRow({ path, info, onSend, onActions, onRemove, run }: RowProps) {
  const icon = useAppIcon(path);
  const name = fileName(path);
  const gone = info === null;
  const Fallback = info?.isFolder ? Folder : File;

  return (
    <li
      draggable={!gone}
      onDragStart={(event) => {
        // The system takes over, so the real file is dragged and not a piece of web page.
        event.preventDefault();
        run(() => ipc.dragFiles([path], icon ?? NO_ICON));
      }}
      className={`flex items-center gap-1 rounded-xl bg-white/5 px-3 py-1.5 ${gone ? "opacity-50" : "cursor-grab hover:bg-white/8"}`}
    >
      <button
        type="button"
        disabled={gone}
        title={path}
        onClick={() => run(() => ipc.launchItem(path, false))}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        {icon ? (
          <img src={`data:image/png;base64,${icon}`} alt="" draggable={false} className="h-6 w-6 object-contain" />
        ) : (
          <Fallback size={20} className="mx-0.5 shrink-0 text-white/50" />
        )}
        <span className="min-w-0 flex-1 truncate text-xs">{name}</span>
        <span className="shrink-0 font-mono text-[10px] text-white/45">
          {gone ? "Moved or deleted" : info && !info.isFolder ? formatSize(info.size) : ""}
        </span>
      </button>
      {onActions && !gone && (
        <button type="button" aria-label={`Smart Drop actions for ${name}`} title="Smart Drop actions" onClick={onActions} className={iconButton}>
          <Sparkles size={14} />
        </button>
      )}
      {onSend && !gone && !info?.isFolder && (
        <button type="button" aria-label={`Send ${name} to the phone`} title="Send to the phone" onClick={onSend} className={iconButton}>
          <Smartphone size={13} />
        </button>
      )}
      {!gone && (
        <button type="button" aria-label={`Show ${name} in its folder`} title="Show in its folder" onClick={() => run(() => ipc.openItemLocation(path))} className={iconButton}>
          <FolderOpen size={13} />
        </button>
      )}
      <button type="button" aria-label={`Take ${name} off the tray`} title="Take off the tray" onClick={onRemove} className={iconButton}>
        <X size={13} />
      </button>
    </li>
  );
}

interface FilesTabProps {
  tray: FileTray;
  dragging: DragPreview | null;
  smartDrop: SmartDrop;
}

/** Files kept aside: dropped here, then opened, dragged out or sent to the phone later. */
export function FilesTab({ tray, dragging, smartDrop }: FilesTabProps) {
  const { settings } = useSettings();
  const [infos, setInfos] = useState<Record<string, FileInfo | null>>({});
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const { paths } = tray;
  const { status } = smartDrop;

  useEffect(() => {
    if (dragging) setSelected(null);
  }, [dragging]);

  useEffect(() => {
    let active = true;
    ipc
      .getFileInfos(paths)
      .then((found) => active && setInfos(Object.fromEntries(paths.map((path, i) => [path, found[i] ?? null]))))
      .catch((reason: unknown) => active && setError(String(reason)));
    return () => {
      active = false;
    };
  }, [paths]);

  const run = (action: () => Promise<unknown>) => {
    setError(null);
    action().catch((reason: unknown) => setError(String(reason)));
  };

  if (dragging || selected) {
    return (
      <SmartDropPanel
        drag={dragging}
        selected={selected}
        phone={settings.phone.enabled}
        smartDrop={smartDrop}
        close={() => setSelected(null)}
      />
    );
  }

  return (
    <BentoCard title="Files" icon={<Inbox size={14} />}>
      {status && (
        <div role={status.kind === "error" ? "alert" : "status"} className={`flex items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-2 text-xs ${
          status.kind === "error" ? "text-red-300" : status.kind === "done" ? "text-teal-300" : "text-accent"
        }`}>
          {status.message}
          {status.kind !== "working" && (
            <button type="button" aria-label="Dismiss Smart Drop message" className={iconButton} onClick={smartDrop.dismiss}><X size={14} /></button>
          )}
        </div>
      )}
      {paths.length === 0 ? (
        <p className="py-10 text-center text-xs text-white/50">
          Drag files over the island to see Smart Drop actions, or drop them here to keep them at hand.
        </p>
      ) : (
        <ul className="flex flex-col gap-1" aria-label="Files in the tray">
          {paths.map((path) => (
            <FileRow
              key={path}
              path={path}
              info={infos[path]}
              onActions={smartDrop.busy ? null : () => setSelected(path)}
              onSend={settings.phone.enabled ? () => run(() => ipc.phoneShareFiles([path])) : null}
              onRemove={() => tray.remove(path)}
              run={run}
            />
          ))}
        </ul>
      )}
      {(error ?? tray.error) && <p className="text-[11px] text-red-400">{error ?? tray.error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() =>
            run(async () => {
              const picked = await open({ multiple: true, directory: false, title: "Keep in the tray" });
              if (picked && picked.length > 0) tray.add(picked);
            })
          }
          className="flex items-center gap-2 rounded-lg bg-[color:var(--accent-color)]/25 px-3 py-1.5 text-xs font-medium hover:bg-[color:var(--accent-color)]/35"
        >
          <FilePlus size={14} />
          Choose files
        </button>
        {paths.length > 0 && (
          <button type="button" onClick={tray.clear} className="rounded-lg bg-white/8 px-3 py-1.5 text-xs text-white/70 hover:bg-white/12 hover:text-white">
            Empty the tray
          </button>
        )}
      </div>
    </BentoCard>
  );
}
