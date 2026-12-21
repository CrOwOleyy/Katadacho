import { useEffect, useRef, useState } from "react";
import type { DropAction } from "../features/files/actions";
import { ipc } from "../lib/ipc";
import { notifyIsland } from "../lib/notifyIsland";
import type { FileTray } from "./useFileTray";

type Status = { kind: "working" | "done" | "error"; message: string };

export function useSmartDrop(tray: FileTray, watching: boolean) {
  const latest = useRef({ tray, watching });
  latest.current = { tray, watching };
  const working = useRef(false);
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    if (status?.kind !== "done") return;
    const timeout = window.setTimeout(() => setStatus(null), 4500);
    return () => window.clearTimeout(timeout);
  }, [status]);

  const finish = (kind: "done" | "error", message: string) => {
    setStatus({ kind, message });
    if (!latest.current.watching) {
      notifyIsland({ kind: "system", source: "Smart Drop", title: kind === "error" ? "File action failed" : "Smart Drop", body: message });
    }
  };

  const run = async (action: DropAction, paths: string[]) => {
    if (paths.length === 0) return;
    if (action === "tray" || (working.current && action !== "phone")) {
      latest.current.tray.add(paths);
      return;
    }
    if (action === "phone") {
      try {
        await ipc.phoneShareFiles(paths);
      } catch (reason) {
        finish("error", String(reason));
      }
      return;
    }

    working.current = true;
    const message = action === "archive" ? "Compressing files…" : action === "copyPaths" ? "Copying paths…" : "Converting image…";
    setStatus({ kind: "working", message });
    try {
      const result = await ipc.smartDrop(action, paths);
      if (result !== null) {
        // The user can change the tray or close the menu during a long operation.
        latest.current.tray.add([result]);
        finish("done", "Saved to Downloads/Katadacho and added to the tray.");
      } else {
        finish("done", paths.length === 1 ? "Path copied." : `${paths.length} paths copied.`);
      }
    } catch (reason) {
      finish("error", String(reason));
    } finally {
      working.current = false;
    }
  };

  return { run, status, busy: status?.kind === "working", dismiss: () => setStatus(null) };
}

export type SmartDrop = ReturnType<typeof useSmartDrop>;
