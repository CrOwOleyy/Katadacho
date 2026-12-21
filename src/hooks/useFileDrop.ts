import { getCurrentWebview } from "@tauri-apps/api/webview";
import { useEffect, useRef, useState } from "react";
import { dropAction, type DropAction } from "../features/files/actions";

interface FileDropHandlers {
  /** Files arrive over the island. */
  onEnter: () => void;
  /** `target` is the `data-drop` of the closest element under the pointer, if any. */
  onDrop: (paths: string[], target: DropAction) => void;
}

export interface DragPreview {
  paths: string[];
  target: DropAction;
}

function targetAt({ x, y }: { x: number; y: number }): DropAction {
  // Tauri reports physical coordinates. DOM hit testing expects CSS pixels.
  const under = document.elementFromPoint(x / window.devicePixelRatio, y / window.devicePixelRatio);
  return dropAction(under?.closest<HTMLElement>("[data-drop]")?.dataset.drop);
}

export function useFileDrop(handlers: FileDropHandlers): DragPreview | null {
  const [dragging, setDragging] = useState<DragPreview | null>(null);
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let active = true;
    try {
      getCurrentWebview()
        .onDragDropEvent((event) => {
          if (!active) return;
          switch (event.payload.type) {
            case "enter":
              // Dragged text or images have no path: there is nothing to keep.
              if (event.payload.paths.length === 0) return;
              setDragging({ paths: event.payload.paths, target: "tray" });
              latest.current.onEnter();
              break;
            case "over": {
              const target = targetAt(event.payload.position);
              setDragging((current) => current && current.target !== target ? { ...current, target } : current);
              break;
            }
            case "leave":
              setDragging(null);
              break;
            case "drop": {
              setDragging(null);
              if (event.payload.paths.length === 0) return;
              latest.current.onDrop(event.payload.paths, targetAt(event.payload.position));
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
