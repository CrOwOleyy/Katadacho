import type { IslandSettings } from "../../lib/types/settings";
import type { MediaInfo } from "../../lib/types/media";

export function lyricsEnabled(
  settings: Pick<IslandSettings, "showLyrics" | "lyricsSpotifyOnly">,
  media: Pick<MediaInfo, "spotify"> | null,
) {
  return settings.showLyrics && !!media && (!settings.lyricsSpotifyOnly || media.spotify === true);
}

export interface LyricLine {
  /** Seconds from the start of the song. */
  at: number;
  text: string;
}

interface Match {
  duration: number;
  syncedLyrics: string | null;
}

/** Another version of the song (live, remix) has other timings. */
const MAX_DURATION_GAP = 5;

/** Lines of an LRC text ("[01:02.50] words"), in order. A repeated line may carry several times. */
export function parseLrc(text: string): LyricLine[] {
  // LRC positive offsets bring the words forward in time.
  const offset = Number(text.match(/\[offset:\s*([+-]?\d+)\]/i)?.[1] ?? 0) / 1000;
  return text
    .split("\n")
    .flatMap((line) => {
      const tags = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
      const words = line.replace(/\[[^\]]*\]|<\d+:\d+(?:\.\d+)?>/g, "").trim();
      return tags.map(([, minutes, seconds]) => ({ at: Math.max(0, Number(minutes) * 60 + Number(seconds) - offset), text: words }));
    })
    .sort((a, b) => a.at - b.at);
}

/** Index of the line being sung, or -1 before the first one. */
export function lineAt(lines: LyricLine[], seconds: number): number {
  let start = 0;
  let end = lines.length;
  while (start < end) {
    const mid = Math.floor((start + end) / 2);
    if (lines[mid].at <= seconds) start = mid + 1;
    else end = mid;
  }
  return start - 1;
}

/** The timed lyrics closest to this length, or null. Without a known length, the first ones are used. */
export function chooseLyrics(matches: Match[], duration: number | null): string | null {
  const gap = (match: Match) => (duration ? Math.abs(match.duration - duration) : 0);
  const [best] = matches
    .filter((match) => match.syncedLyrics?.trim() && gap(match) <= MAX_DURATION_GAP)
    .sort((a, b) => gap(a) - gap(b));
  return best?.syncedLyrics ?? null;
}

/** Timed lyrics of a song from lrclib.net, or null when it has none. */
export async function findLyrics(
  title: string, artist: string, duration: number | null, signal: AbortSignal,
): Promise<LyricLine[] | null> {
  const query = new URLSearchParams({
    track_name: title.replace(/\s+[\[(](?:feat\.?|ft\.?|featuring)\s+.+[\])]$/i, ""),
    artist_name: artist.split(/\s*;\s*|\s+(?:feat\.?|ft\.?|featuring)\s+/i)[0] || artist,
  });
  const response = await fetch(`https://lrclib.net/api/search?${query}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  });
  if (!response.ok) throw new Error(`lrclib answered ${response.status}`);
  const text = chooseLyrics((await response.json()) as Match[], duration);
  const lines = text ? parseLrc(text) : [];
  return lines.some((line) => line.text) ? lines : null;
}
