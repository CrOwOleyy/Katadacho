import { listen } from "@tauri-apps/api/event";
import { ipc } from "./ipc";

const subscribers = new Set<(level: number) => void>();
let stopTimer: number | undefined;
let unlisten: Promise<() => void> | undefined;

/** The native meter is shared by the pill waveform and any visible listening mascots. */
export function subscribeLevels(onLevel: (level: number) => void) {
  window.clearTimeout(stopTimer);
  subscribers.add(onLevel);
  if (!unlisten) {
    unlisten = listen<number>("audio-level", ({ payload }) => {
      for (const receive of subscribers) receive(payload);
    }).catch((reason: unknown) => {
      console.error("audio-level listener failed", reason);
      return () => {};
    });
    ipc.startAudioLevels().catch((reason: unknown) => console.error("start_audio_levels failed", reason));
  }

  return () => {
    subscribers.delete(onLevel);
    if (subscribers.size) return;
    // Keep the existing meter during the transition between the open and closed island.
    stopTimer = window.setTimeout(() => {
      void unlisten?.then((stop) => stop());
      unlisten = undefined;
      ipc.stopAudioLevels().catch((reason: unknown) => console.error("stop_audio_levels failed", reason));
    }, 350);
  };
}
