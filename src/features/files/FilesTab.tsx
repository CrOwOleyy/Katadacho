import { open } from "@tauri-apps/plugin-dialog";
import { File, FilePlus, Folder, FolderOpen, Inbox, Smartphone, X } from "lucide-react";
import { useEffect, useState } from "react";
import { BentoCard } from "../../components/ui/BentoCard";
import { useAppIcon } from "../../hooks/useAppIcon";
import type { FileTray } from "../../hooks/useFileTray";
import { ipc } from "../../lib/ipc";
import type { FileInfo } from "../../lib/types/files";
import { useSettings } from "../../store/SettingsContext";
import { formatSize } from "../settings/phoneFormat";
import { fileName } from "./tray";

/** A transparent pixel, dragged when the file has no icon. */
const NO_ICON = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const iconButton = "shrink-0 rounded-md p-1.5 text-white/45 hover:bg-white/10 hover:text-white";

interface RowProps {
  path: string;
  /** Undefined while loading, null when the file is gone. */
  info: FileInfo | null | undefined;
  onSend: (() => void) | null;
  onRemove: () => void;
  run: (action: () => Promise<unknown>) => void;
}

function FileRow({ path, info, onSend, onRemove, run }: RowProps) {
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
  /** True while files are dragged over the island. */
  dragging: boolean;
}

/** Files kept aside: dropped here, then opened, dragged out or sent to the phone later. */
export function FilesTab({ tray, dragging }: FilesTabProps) {
  const { settings } = useSettings();
  const [infos, setInfos] = useState<Record<string, FileInfo | null>>({});
  const [error, setError] = useState<string | null>(null);
  const { paths } = tray;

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

  if (dragging) {
    const zone =
      "flex min-h-72 flex-1 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[color:var(--accent-color)] bg-[color:var(--accent-color)]/10 text-sm font-medium";
    return (
      <div className="flex gap-3">
        <div data-drop="tray" className={zone}>
          <Inbox size={28} className="text-[color:var(--accent-color)]" />
          Keep in the tray
        </div>
        {settings.phone.enabled && (
          <div data-drop="phone" className={zone}>
            <Smartphone size={28} className="text-[color:var(--accent-color)]" />
            Send to the phone
          </div>
        )}
      </div>
    );
  }

  return (
    <BentoCard title="Files" icon={<Inbox size={14} />}>
      {paths.length === 0 ? (
        <p className="py-10 text-center text-xs text-white/50">
          Drop files on the island to keep them at hand. Drag them out again when you need them.
        </p>
      ) : (
        <ul className="flex flex-col gap-1" aria-label="Files in the tray">
          {paths.map((path) => (
            <FileRow
              key={path}
              path={path}
              info={infos[path]}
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
