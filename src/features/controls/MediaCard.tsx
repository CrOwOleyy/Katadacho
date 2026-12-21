import { AudioLines, Disc3, Mic2, Music2, Pause, Play, RotateCw, SkipBack, SkipForward, X } from "lucide-react";
import { useMemo, useState } from "react";
import type { GhostMood } from "../../components/mascot/mood";
import type { LyricsState } from "../../hooks/useLyrics";
import { usePlaybackPosition } from "../../hooks/usePlaybackPosition";
import { ipc } from "../../lib/ipc";
import type { MediaInfo } from "../../lib/types/media";
import { useSettings } from "../../store/SettingsContext";
import { LyricsView } from "../media/LyricsView";
import { formatTime } from "../media/playback";
import { MascotCard } from "./MascotCard";

interface Props {
  mood: GhostMood;
  media: MediaInfo | null;
  lyrics: LyricsState;
}

function LyricsPrompt({ enable, close }: { enable: (spotifyOnly: boolean) => void; close: () => void }) {
  return (
    <section className="lyric-pane justify-center gap-3" aria-label="Enable lyrics">
      <div className="flex items-center justify-between text-sm font-semibold">
        Live lyrics
        <button type="button" className="player-button" onClick={close} aria-label="Cancel lyric setup">
          <X size={15} />
        </button>
      </div>
      <p className="text-xs leading-[1.55] text-white/75">
        Send track titles and artists to lrclib.net for synced lyrics. Choose which players to include.
      </p>
      <div className="flex gap-2">
        <button type="button" className="player-chip selected" onClick={() => enable(true)}>Spotify only</button>
        <button type="button" className="player-chip" onClick={() => enable(false)}>All players</button>
      </div>
    </section>
  );
}

export function MediaCard({ mood, media, lyrics }: Props) {
  const { update } = useSettings();
  const { position, seconds, seek } = usePlaybackPosition(media, lyrics.lines !== null);
  const [setup, setSetup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const art = useMemo(() => media?.coverBase64
    ? `data:${media.coverMime ?? "image/jpeg"};base64,${media.coverBase64}` : null, [media]);

  const run = async (action: () => Promise<void>) => {
    try {
      await action();
      setError(null);
    } catch (reason) {
      setError(String(reason));
    }
  };

  const enable = (lyricsSpotifyOnly: boolean) => {
    update((s) => ({ ...s, island: { ...s.island, showLyrics: true, lyricsSpotifyOnly } }));
    setSetup(false);
  };

  if (!media) {
    return (
      <>
        <section className="player col-span-4 flex items-center justify-center gap-5">
          <Disc3 size={68} strokeWidth={1} className="text-accent" />
          <div>
            <h2 className="font-semibold">Nothing playing</h2>
            <p className="mt-1 text-xs text-white/60">Play a song in Spotify or another player.</p>
          </div>
        </section>
        <MascotCard mood={mood} />
      </>
    );
  }

  const duration = position?.durationSeconds;
  const playing = position?.playing ?? media.playing;
  const { status, lines } = lyrics;
  const showPane = Boolean(setup || lines);
  const current = drag ?? seconds;
  const jump = (at: number) => void run(() => seek(duration ? Math.min(at, duration) : at));
  const toggleLyrics = () => {
    if (status === "off") return setSetup(!setup);
    update((s) => ({ ...s, island: { ...s.island, showLyrics: false } }));
    setSetup(false);
  };

  return (
    <>
      <section aria-label="Media" className={`player grid ${showPane ? "col-span-6 grid-cols-[55%_45%]" : "col-span-4"}`}>
        {art && <img alt="" className="album-light" src={art} />}
        <div className="flex min-w-0 flex-col justify-center gap-3 p-4">
          <div className="flex min-w-0 items-center gap-4">
            <div className="album-art">
              {art ? <img src={art} alt="" className="size-full object-cover" /> : <Music2 size={38} />}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-white/75">
                <AudioLines size={15} className={media.spotify ? "text-[#63ef9e]" : "text-accent"} />
                {media.spotify && "Spotify · "}{playing ? "Now playing" : "Paused"}
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-[20px] font-bold leading-6 tracking-[-0.035em]" title={media.title}>
                  {media.title || "Unknown track"}
                </h2>
                <p className="mt-0.5 truncate text-[13px] text-white/70" title={media.artist}>
                  {media.artist || "Unknown artist"}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" className="player-button" aria-label="Previous track" onClick={() => void run(ipc.mediaPrevious)}>
                  <SkipBack size={16} fill="currentColor" />
                </button>
                <button type="button" className="player-button play" aria-label={playing ? "Pause" : "Play"}
                  onClick={() => void run(ipc.mediaTogglePlayPause)}>
                  {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
                </button>
                <button type="button" className="player-button" aria-label="Next track" onClick={() => void run(ipc.mediaNext)}>
                  <SkipForward size={16} fill="currentColor" />
                </button>
                <button type="button" aria-label="Live lyrics" aria-pressed={status !== "off"}
                  title={status === "off" ? "Set up live lyrics" : "Turn off live lyrics"}
                  className={`player-chip ml-auto ${status !== "off" || setup ? "selected" : ""}`} onClick={toggleLyrics}>
                  <Mic2 size={13} /> Lyrics
                </button>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2.5 text-[11px] font-medium tabular-nums text-white/70">
            <span>{formatTime(current)}</span>
            <input
              type="range"
              aria-label="Track position"
              aria-valuetext={formatTime(current)}
              min={0} max={duration || Math.max(1, current)} step="any"
              disabled={!duration}
              value={current}
              onPointerDown={() => setDrag(seconds)}
              onPointerCancel={() => setDrag(null)}
              onPointerUp={(event) => {
                if (drag !== null) jump(event.currentTarget.valueAsNumber);
                setDrag(null);
              }}
              onChange={(event) => drag === null ? jump(event.target.valueAsNumber) : setDrag(event.target.valueAsNumber)}
              className="track-range min-w-0 flex-1"
              style={{ backgroundSize: `${duration ? current / duration * 100 : 0}% 4px, 100% 4px` }}
            />
            <span>{duration ? formatTime(duration) : "--:--"}</span>
          </div>
          {(error || (status !== "ready" && status !== "off")) && (
            <div className="flex items-center gap-2 text-[11px] text-white/75" role="status">
              {error ? <span className="truncate text-red-200" title={error}>{error}</span>
                : status === "missing" ? "Waiting for a title and artist"
                : status === "loading" ? "Finding lyrics…"
                : status === "error" ? "Could not load lyrics"
                : "No synced lyrics for this track"}
              {!error && (status === "empty" || status === "error") && (
                <button type="button" className="flex items-center gap-1 font-semibold text-white" onClick={lyrics.retry}>
                  <RotateCw size={11} /> Retry
                </button>
              )}
            </div>
          )}
        </div>
        {setup ? <LyricsPrompt enable={enable} close={() => setSetup(false)} />
          : lines && (position ? <LyricsView lines={lines} seconds={current} onSeek={jump} />
            : <p className="lyric-pane justify-center text-xs text-white/70">Waiting for the playback position…</p>)}
      </section>
      {!showPane && <MascotCard mood={mood} />}
    </>
  );
}
