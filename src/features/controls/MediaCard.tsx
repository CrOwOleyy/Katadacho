import { Music, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { useState, type MouseEvent } from "react";
import { BentoCard } from "../../components/ui/BentoCard";
import { useLyrics } from "../../hooks/useLyrics";
import { useMedia } from "../../hooks/useMedia";
import { usePlaybackPosition } from "../../hooks/usePlaybackPosition";
import { ipc } from "../../lib/ipc";
import { LyricsView } from "../media/LyricsView";

function formatTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function MediaCard() {
  const media = useMedia();
  const lyrics = useLyrics(media);
  const { position, seconds } = usePlaybackPosition(media !== null);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    try {
      await action();
      setError(null);
    } catch (reason) {
      setError(String(reason));
    }
  };

  const seek = (event: MouseEvent<HTMLDivElement>) => {
    const duration = position?.durationSeconds;
    if (!duration) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
    void run(() => ipc.mediaSeek(fraction * duration));
  };

  if (!media) {
    return (
      <BentoCard title="Media" icon={<Music size={14} />} className="col-span-4">
        <p className="text-sm text-white/45">Nothing is playing</p>
      </BentoCard>
    );
  }

  const duration = position?.durationSeconds ?? null;
  const progress = duration ? (seconds / duration) * 100 : 0;
  const playing = position?.playing ?? media.playing;

  return (
    <BentoCard title="Media" icon={<Music size={14} />} className="col-span-4">
      <div className="flex items-center gap-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/10">
          {media.coverBase64 ? (
            <img
              src={`data:${media.coverMime ?? "image/jpeg"};base64,${media.coverBase64}`}
              alt=""
              className="h-full w-full object-cover"
            />
          ) : (
            <Music size={24} className="text-white/40" />
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{media.title || "Titre inconnu"}</p>
            <p className="truncate text-xs text-white/50">{media.artist || "Artiste inconnu"}</p>
          </div>

          <div className="flex items-center gap-2">
            <span className="w-9 text-right font-mono text-[10px] text-white/50">{formatTime(seconds)}</span>
            <div
              role="slider"
              aria-label="Track position"
              aria-valuemin={0}
              aria-valuemax={duration ?? 0}
              aria-valuenow={Math.floor(seconds)}
              onClick={seek}
              className={`relative h-1.5 flex-1 overflow-hidden rounded-full bg-white/10 ${duration ? "cursor-pointer" : ""}`}
            >
              <div
                className="h-full rounded-full bg-[color:var(--accent-color)] transition-[width] duration-200 ease-linear"
                style={{ width: `${progress}%` }}
              />
            </div>
            <span className="w-9 font-mono text-[10px] text-white/50">{duration ? formatTime(duration) : "--:--"}</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous track"
              onClick={() => void run(ipc.mediaPrevious)}
              className="rounded-full p-1.5 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
            >
              <SkipBack size={14} />
            </button>
            <button
              type="button"
              aria-label={playing ? "Pause" : "Play"}
              onClick={() => void run(ipc.mediaTogglePlayPause)}
              className="rounded-full bg-white p-2 text-black transition-transform hover:scale-105"
            >
              {playing ? <Pause size={14} className="fill-current" /> : <Play size={14} className="fill-current" />}
            </button>
            <button
              type="button"
              aria-label="Next track"
              onClick={() => void run(ipc.mediaNext)}
              className="rounded-full p-1.5 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
            >
              <SkipForward size={14} />
            </button>
          </div>
        </div>
      </div>
      {lyrics && <LyricsView lines={lyrics} seconds={seconds} />}
      {error &&<p className="truncate text-[10px] text-red-400">{error}</p>}
    </BentoCard>
  );
}
