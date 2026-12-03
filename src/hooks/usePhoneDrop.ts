import { getCurrentWebview } from "@tauri-apps/api/webview";
import { useEffect, useRef, useState } from "react";
import { ipc } from "../lib/ipc";

/**
 * Files dropped on the island are shared with the paired phones, while the phone link is on. Returns true while
 * files are dragged over the island, and calls `onDragEnter` when they arrive, so the island can open.
 */
export function usePhoneDrop(enabled: boolean, onDragEnter?: () => void) {
  const [dragging, setDragging] = useState(false);
  const enter = useRef(onDragEnter);
  enter.current = onDragEnter;

  useEffect(() => {
    if (!enabled) return;
    let unlisten: (() => void) | undefined;
    let active = true;
    try {
      getCurrentWebview()
        .onDragDropEvent((event) => {
          switch (event.payload.type) {
            case "enter":
              setDragging(true);
              enter.current?.();
              break;
            case "leave":
              setDragging(false);
              break;
            case "drop":
              setDragging(false);
              if (event.payload.paths.length === 0) return;
              // The PC tells the user what happened, so there is nothing to show from here.
              ipc.phoneShareFiles(event.payload.paths).catch((reason: unknown) => console.error("sharing failed", reason));
              break;
          }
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
      setDragging(false);
      unlisten?.();
    };
  }, [enabled]);

  return dragging;
}
