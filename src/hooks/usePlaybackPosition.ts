import { useEffect, useRef, useState } from "react";
import { ipc } from "../lib/ipc";
import type { MediaInfo, MediaPosition } from "../lib/types/media";
import { playbackSeconds } from "../features/media/playback";

const POSITION_POLL_MS = 1000;

interface Sample {
  track: string;
  position: MediaPosition;
  time: number;
}

/** Poll without overlapping IPC calls. A seek supersedes any sample still in flight. */
export function usePlaybackPosition(media: MediaInfo | null, syncedLyrics = false) {
  const track = media ? JSON.stringify([media.spotify, media.artist, media.title]) : null;
  const playing = media?.playing;
  const [sample, setSample] = useState<Sample | null>(null);
  const [now, setNow] = useState(() => performance.now());
  const revision = useRef(0);

  useEffect(() => {
    if (!track) return;
    let active = true;
    let pollId: number;
    const poll = async () => {
      const request = revision.current;
      const position = await ipc.mediaPosition().catch(() => null);
      if (!active) return;
      if (request === revision.current) {
        const time = performance.now();
        setNow(time);
        setSample(position && { track, position, time });
      }
      pollId = window.setTimeout(poll, POSITION_POLL_MS);
    };
    void poll();
    const tickId = playing ? window.setInterval(() => setNow(performance.now()), syncedLyrics ? 100 : 250) : undefined;
    return () => {
      active = false;
      revision.current++;
      window.clearTimeout(pollId);
      window.clearInterval(tickId);
    };
  }, [track, playing, syncedLyrics]);

  const current = sample?.track === track ? sample : null;
  const position = current?.position ?? null;
  const seconds = current ? playbackSeconds(current.position, now - current.time) : 0;

  async function seek(target: number) {
    if (!track || !position) return;
    const request = ++revision.current;
    await ipc.mediaSeek(target);
    if (request !== revision.current) return;
    const time = performance.now();
    setNow(time);
    setSample({ track, position: { ...position, positionSeconds: target }, time });
  }

  return { position, seconds, seek };
}
