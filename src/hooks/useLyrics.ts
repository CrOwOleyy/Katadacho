import { useEffect, useState } from "react";
import { findLyrics, type LyricLine } from "../features/media/lyrics";
import { ipc } from "../lib/ipc";
import type { MediaInfo } from "../lib/types/media";
import { useSettings } from "../store/SettingsContext";

/** Lets the player announce the length of a new song, and skips songs that are only passed over. */
const SETTLE_MS = 1500;

/** Last song looked up, shared by the pill and the media card. */
let last: { song: string; lines: Promise<LyricLine[] | null> } | null = null;

/** Timed lyrics of the current song, or null while there are none. */
export function useLyrics(media: MediaInfo | null): LyricLine[] | null {
  const { settings } = useSettings();
  const title = media?.title ?? "";
  const artist = media?.artist ?? "";
  const enabled = settings.island.showLyrics && title !== "" && artist !== "";
  const song = `${artist}\n${title}`;
  const [found, setFound] = useState<{ song: string; lines: LyricLine[] | null } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const look = async () => {
      if (last?.song !== song) {
        const lines = ipc
          .mediaPosition()
          .catch(() => null)
          .then((position) => findLyrics(title, artist, position?.durationSeconds ?? null));
        last = { song, lines };
      }
      const request = last;
      try {
        const lines = await request.lines;
        if (active) setFound({ song, lines });
      } catch (reason) {
        // Forget it, so that the next play tries again.
        if (last === request) last = null;
        console.error("lyrics failed", reason);
      }
    };
    const timer = window.setTimeout(() => void look(), last?.song === song ? 0 : SETTLE_MS);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [enabled, song, title, artist]);

  return enabled && found?.song === song ? found.lines : null;
}
