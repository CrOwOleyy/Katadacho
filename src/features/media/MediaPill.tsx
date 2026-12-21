import { Music } from "lucide-react";
import type { ReactNode } from "react";
import type { GhostMood } from "../../components/mascot/mood";
import { Soul } from "../../components/soul/Soul";
import type { MediaInfo } from "../../lib/types/media";
import { CurrentLyric } from "./LyricsView";
import type { LyricLine } from "./lyrics";
import { Waveform } from "./Waveform";

interface MediaPillProps {
  media: MediaInfo | null;
  time: string;
  /** Status chips for activities, agents and timers. */
  timerChip?: ReactNode;
  mood?: GhostMood;
  /** Lyrics of the song, shown while it plays. */
  lyrics?: LyricLine[] | null;
}

export function MediaPill({ media, time, timerChip, mood = "idle", lyrics = null }: MediaPillProps) {
  const label = media ? [media.title, media.artist].filter(Boolean).join(" · ") : undefined;

  return (
    <div className="relative flex h-full w-full items-center justify-between gap-2.5 px-3" title={label}
      data-spotify={media?.spotify || undefined}>
      <Soul mood={mood} />

      {media && (
        <>
          <div className="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white/10 shadow-md ring-1 ring-white/15">
            {media.coverBase64 ? (
              <img
                src={`data:${media.coverMime ?? "image/jpeg"};base64,${media.coverBase64}`}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              <Music size={14} className="text-white/60" />
            )}
          </div>
          {lyrics ? <CurrentLyric media={media} lines={lyrics} /> : media.spotify && (
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[12px] font-semibold">{media.title || "Spotify"}</p>
              <p className="truncate text-[11px] text-white/60">{media.artist}</p>
            </div>
          )}
          <Waveform active={media.playing} width={lyrics ? 32 : media.spotify ? 46 : 72} />
        </>
      )}

      {timerChip}
      <span className="shrink-0 text-[13px] font-semibold tabular-nums text-white/85">{time}</span>
    </div>
  );
}
