import { Check, Copy, FileArchive, Image, Inbox, Smartphone, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { DragPreview } from "../../hooks/useFileDrop";
import type { SmartDrop } from "../../hooks/useSmartDrop";
import { ipc } from "../../lib/ipc";
import type { FileInfo } from "../../lib/types/files";
import { formatSize } from "../settings/phoneFormat";
import { dropActions, type DropAction } from "./actions";
import { fileName } from "./tray";

const tiles = {
  tray: { icon: Inbox, color: "#97b0ff", title: "Keep in the tray", detail: "Drag out later" },
  copyPaths: { icon: Copy, color: "#67e8f9", title: "Copy path", detail: "Full path to clipboard" },
  archive: { icon: FileArchive, color: "#fcd34d", title: "Compress to ZIP", detail: "Create a new archive" },
  png: { icon: Image, color: "#c4b5fd", title: "Convert to PNG", detail: "Save a lossless copy" },
  jpeg: { icon: Image, color: "#c4b5fd", title: "Convert to JPEG", detail: "White background" },
  phone: { icon: Smartphone, color: "#5eead4", title: "Send to phone", detail: "Share with paired phones" },
};

interface Props {
  drag: DragPreview | null;
  selected: string | null;
  phone: boolean;
  smartDrop: SmartDrop;
  close: () => void;
}

export function SmartDropPanel({ drag, selected, phone, smartDrop, close }: Props) {
  const dropped = drag?.paths;
  const paths = useMemo(() => dropped ?? (selected ? [selected] : []), [dropped, selected]);
  const [files, setFiles] = useState<{ paths: string[]; infos: (FileInfo | null)[] } | null>(null);
  useEffect(() => {
    let active = true;
    ipc.getFileInfos(paths)
      .then((infos) => { if (active) setFiles({ paths, infos }); })
      .catch(() => { if (active) setFiles({ paths, infos: [] }); });
    return () => { active = false; };
  }, [paths]);

  const infos = files?.paths === paths ? files.infos : [];
  const multiple = paths.length > 1;
  const actions = dropActions(paths, infos, phone).filter((action) => {
    if (smartDrop.busy) return action === "tray";
    return drag !== null || action !== "tray";
  });
  const ready = infos.length === paths.length && infos.every((file) => file && !file.isFolder);
  const bytes = infos.reduce((total, file) => total + (file?.size ?? 0), 0);
  const choose = (action: DropAction) => {
    if (drag) return;
    close();
    void smartDrop.run(action, paths);
  };

  return (
    <section aria-label="Smart Drop" className="flex flex-col gap-3">
      <header className="flex h-11 items-center gap-3 px-1">
        <h2 className="flex shrink-0 items-center gap-2 text-sm font-semibold">
          <Sparkles size={16} className="text-accent" /> Smart Drop
        </h2>
        <span className="h-4 w-px bg-white/15" />
        <span className="min-w-0 flex-1 truncate text-xs text-white/75">{multiple ? `${paths.length} items` : fileName(paths[0])}</span>
        {ready && <span className="font-mono text-[11px] text-white/45">{formatSize(bytes)}</span>}
        {!drag && <button type="button" aria-label="Back to files" onClick={close} className="rounded-md p-1.5 hover:bg-white/10"><X size={15} /></button>}
      </header>
      <div className="grid grid-cols-2 gap-3">
        {actions.map((action) => {
          const { icon: Icon, color, title, detail } = tiles[action];
          const active = drag?.target === action;
          const plural = multiple && action === "copyPaths";
          return (
            <button
              key={action}
              type="button"
              data-drop={drag ? action : undefined}
              onClick={() => choose(action)}
              style={active ? { borderColor: color, backgroundColor: color + "1c" } : undefined}
              className={`relative flex h-[82px] min-w-0 items-center gap-3 rounded-2xl border px-4 text-left ${action === "tray" || actions.length === 1 ? "col-span-2" : ""}
                ${drag && !active ? "border-dashed" : ""} border-white/15 bg-white/[0.045] hover:bg-white/[0.09]`}
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ backgroundColor: color + "18", color }}>
                <Icon size={20} />
              </span>
              <span>
                <span className="block text-sm font-medium">{plural ? "Copy paths" : title}</span>
                <span className="block text-[11px] text-white/55">{plural ? "One path per line" : detail}</span>
              </span>
              {active && <Check className="ml-auto" size={16} color={color} />}
            </button>
          );
        })}
      </div>
      <p className="px-1 text-[11px] text-white/50">
        {smartDrop.busy ? "Another action is running. Drop to keep these files in the tray."
          : actions.includes("archive") ? "New files go to Downloads/Katadacho and the tray. Originals stay in place."
          : "Files and folders can be kept in the tray or copied as paths."}
      </p>
    </section>
  );
}
