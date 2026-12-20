import { useEffect, useRef, useState } from "react";
import { ipc } from "../lib/ipc";
import type { MediaPosition } from "../lib/types/media";

const POSITION_POLL_MS = 1000;
/** Fréquence de l'interpolation locale entre deux lectures de la position. */
const TICK_MS = 250;

/**
 * Position de lecture : lue côté Rust chaque seconde, puis interpolée localement pour que la barre
 * avance de façon fluide entre deux lectures.
 */
export function usePlaybackPosition(active: boolean) {
  const [position, setPosition] = useState<MediaPosition | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const fetchedAt = useRef(Date.now());

  useEffect(() => {
    if (!active) {
      setPosition(null);
      return;
    }
    let alive = true;

    const poll = () => {
      ipc
        .mediaPosition()
        .then((value) => {
          if (!alive) return;
          fetchedAt.current = Date.now();
          setPosition(value);
        })
        .catch(() => {
          if (alive) setPosition(null);
        });
    };

    poll();
    const pollId = window.setInterval(poll, POSITION_POLL_MS);
    const tickId = window.setInterval(() => setNow(Date.now()), TICK_MS);
    return () => {
      alive = false;
      window.clearInterval(pollId);
      window.clearInterval(tickId);
    };
  }, [active]);

  if (!position) return { position: null, seconds: 0 };

  const elapsed = position.playing ? (now - fetchedAt.current) / 1000 : 0;
  const raw = position.positionSeconds + elapsed;
  const seconds = position.durationSeconds ? Math.min(raw, position.durationSeconds) : raw;
  return { position, seconds };
}
