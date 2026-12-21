import { useEffect, useState } from "react";
import { findLyrics, lyricsEnabled, type LyricLine } from "../features/media/lyrics";
import { ipc } from "../lib/ipc";
import type { MediaInfo } from "../lib/types/media";
import { useSettings } from "../store/SettingsContext";

/** Skip tracks the user is passing over and let the player publish its duration. */
const SETTLE_MS = 900;

interface Result {
  song: string;
  lines: LyricLine[] | null;
  failed: boolean;
}

export type LyricsState = ReturnType<typeof useLyrics>;

/** One lookup for both views. The clock stays inside the visible player. */
export function useLyrics(media: MediaInfo | null, visible: boolean) {
  const { settings: { island } } = useSettings();
  const title = media?.title.trim() ?? "";
  const artist = media?.artist.trim() ?? "";
  const enabled = lyricsEnabled(island, media);
  const song = enabled && title && artist ? JSON.stringify([artist, title]) : null;
  const [result, setResult] = useState<Result | null>(null);
  const found = result?.song === song ? result : null;

  useEffect(() => {
    if (!song || !visible || found) return;
    const controller = new AbortController();
    const { signal } = controller;
    const look = async () => {
      const position = await ipc.mediaPosition().catch(() => null);
      if (signal.aborted) return;
      try {
        const lines = await findLyrics(title, artist, position?.durationSeconds ?? null, signal);
        if (!signal.aborted) setResult({ song, lines, failed: false });
      } catch {
        if (!signal.aborted) setResult({ song, lines: null, failed: true });
      }
    };
    const timer = window.setTimeout(() => void look(), SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [song, visible, found, title, artist]);

  const status = !enabled ? "off"
    : !song ? "missing"
    : !found ? "loading"
    : found.failed ? "error"
    : found.lines ? "ready" : "empty";
  return { status, lines: found?.lines ?? null, retry: () => setResult(null) } as const;
}
