import { getCurrentWebview } from "@tauri-apps/api/webview";
import { useEffect, useRef, useState } from "react";

interface FileDropHandlers {
  /** Files arrive over the island. */
  onEnter: () => void;
  /** `target` is the `data-drop` of the closest element under the pointer, if any. */
  onDrop: (paths: string[], target: string | undefined) => void;
}

/** Watches files dragged from the system onto the island. Returns true while they are over it. */
export function useFileDrop(handlers: FileDropHandlers): boolean {
  const [dragging, setDragging] = useState(false);
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let active = true;
    try {
      getCurrentWebview()
        .onDragDropEvent((event) => {
          switch (event.payload.type) {
            case "enter":
              // Dragged text or images have no path: there is nothing to keep.
              if (event.payload.paths.length === 0) return;
              setDragging(true);
              latest.current.onEnter();
              break;
            case "leave":
              setDragging(false);
              break;
            case "drop": {
              setDragging(false);
              if (event.payload.paths.length === 0) return;
              const { x, y } = event.payload.position;
              const under = document.elementFromPoint(x / window.devicePixelRatio, y / window.devicePixelRatio);
              const zone = under?.closest<HTMLElement>("[data-drop]");
              latest.current.onDrop(event.payload.paths, zone?.dataset.drop);
              break;
            }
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
      unlisten?.();
    };
  }, []);

  return dragging;
}
