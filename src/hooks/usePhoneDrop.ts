import { getCurrentWebview } from "@tauri-apps/api/webview";
import { useEffect } from "react";
import { ipc } from "../lib/ipc";

/** Files dropped on the island are shared with the paired phones, while the phone link is on. */
export function usePhoneDrop(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let unlisten: (() => void) | undefined;
    let active = true;
    try {
      getCurrentWebview()
        .onDragDropEvent((event) => {
          if (event.payload.type !== "drop" || event.payload.paths.length === 0) return;
          // The PC tells the user what happened, so there is nothing to show from here.
          ipc.phoneShareFiles(event.payload.paths).catch((reason: unknown) => console.error("sharing failed", reason));
        })
        .then((fn) => {
          if (active) unlisten = fn;
          else fn();
        })
        .catch((reason: unknown) => console.error("drag and drop listener failed", reason));
    } catch {
      // Not running inside Tauri (the screenshot page): there is nothing to drop on.
    }
    return () => {
      active = false;
      unlisten?.();
    };
  }, [enabled]);
}
