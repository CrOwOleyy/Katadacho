import { cursorPosition, getCurrentWindow } from "@tauri-apps/api/window";
import { type RefObject, useEffect, useState } from "react";
import { type Point, gazeToward } from "../lib/gaze";

/** How often the pointer is read outside the window. */
const POLL_MS = 100;
/** After this long without the pointer moving, the eyes are free again for idle glances. */
const IDLE_MS = 4000;
/** A pointer event this recent wins over the screen-wide position, which can lag or be missing. */
const LOCAL_PRIORITY_MS = 300;

function sameGaze(a: Point | null, b: Point | null) {
  return a === b || (a !== null && b !== null && a.x === b.x && a.y === b.y);
}

/**
 * Where the eyes of the element in `ref` should look so they follow the mouse.
 * The pointer is followed over the whole screen on Windows and X11. Under Wayland the system
 * only shares it over the island, so the eyes follow it there and keep the last spot otherwise.
 * `eyeRatio` is the height of the eyes in the element, from 0 (top) to 1 (bottom).
 * Returns `null` while the pointer rests, so the mascot can look around on its own.
 */
export function useCursorGaze(ref: RefObject<Element | null>, enabled: boolean, eyeRatio: number): Point | null {
  const [gaze, setGaze] = useState<Point | null>(null);

  useEffect(() => {
    if (!enabled) {
      setGaze(null);
      return;
    }
    let pointer: Point | null = null;
    let movedAt = 0;
    let localAt = 0;
    let frame = 0;
    let polling = true;

    const refresh = () => {
      const element = ref.current;
      if (!element || !pointer || Date.now() - movedAt > IDLE_MS) {
        setGaze((current) => (current === null ? current : null));
        return;
      }
      const rect = element.getBoundingClientRect();
      const next = gazeToward({ x: rect.left + rect.width / 2, y: rect.top + rect.height * eyeRatio }, pointer);
      setGaze((current) => (sameGaze(current, next) ? current : next));
    };

    const onPointerMove = (event: PointerEvent) => {
      pointer = { x: event.clientX, y: event.clientY };
      movedAt = localAt = Date.now();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(refresh);
    };

    const poll = async () => {
      if (document.hidden || Date.now() - localAt < LOCAL_PRIORITY_MS) return;
      try {
        // Inside the try: outside Tauri (screenshot page) there is no window to ask.
        const appWindow = getCurrentWindow();
        const [screen, origin, scale] = await Promise.all([
          cursorPosition(),
          appWindow.innerPosition(),
          appWindow.scaleFactor(),
        ]);
        const next = { x: (screen.x - origin.x) / scale, y: (screen.y - origin.y) / scale };
        if (!pointer || Math.abs(next.x - pointer.x) > 1 || Math.abs(next.y - pointer.y) > 1) {
          pointer = next;
          movedAt = Date.now();
        }
      } catch {
        // No screen-wide position here: the pointer events over the island are enough.
        polling = false;
      }
    };

    const timer = window.setInterval(() => {
      if (polling) void poll().then(refresh);
      else refresh();
    }, POLL_MS);
    window.addEventListener("pointermove", onPointerMove);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pointermove", onPointerMove);
      cancelAnimationFrame(frame);
    };
  }, [ref, enabled, eyeRatio]);

  return gaze;
}
