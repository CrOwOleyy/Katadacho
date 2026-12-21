import type { MediaPosition } from "../../lib/types/media";

/** Interpolate from the latest system reading, including after a backward seek. */
export function playbackSeconds(position: MediaPosition, elapsedMs: number): number {
  const elapsed = position.playing ? Math.max(0, elapsedMs) / 1000 : 0;
  const seconds = Math.max(0, position.positionSeconds + elapsed);
  return position.durationSeconds ? Math.min(seconds, position.durationSeconds) : seconds;
}

export function formatTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  return Math.floor(safe / 60) + ":" + String(safe % 60).padStart(2, "0");
}
