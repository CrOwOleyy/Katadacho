import { AudioLines, Music2 } from "lucide-react";
import { motion } from "motion/react";
import { useMotionConfig } from "../../hooks/useMotion";
import { usePlaybackPosition } from "../../hooks/usePlaybackPosition";
import type { MediaInfo } from "../../lib/types/media";
import { lineAt, type LyricLine } from "./lyrics";
import { formatTime } from "./playback";

export function CurrentLyric({ media, lines }: { media: MediaInfo; lines: LyricLine[] }) {
  const { position, seconds } = usePlaybackPosition(media, true);
  const { fade } = useMotionConfig();
  const index = position ? lineAt(lines, seconds) : -1;
  const text = lines[index]?.text || media.title;
  return (
    <span className="relative min-w-0 flex-1 text-center text-[13px] font-medium leading-[17px]">
      <motion.span
        key={index}
        initial={{ y: 4, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={fade}
        title={text}
        dir="auto"
        className="line-clamp-2 text-balance [overflow-wrap:anywhere]"
      >
        {text}
      </motion.span>
    </span>
  );
}

interface LyricsProps {
  lines: LyricLine[];
  seconds: number;
  onSeek: (seconds: number) => void;
}

export function LyricsView({ lines, seconds, onSeek }: LyricsProps) {
  const current = lineAt(lines, seconds);
  const { spring } = useMotionConfig();
  return (
    <section aria-label="Synced lyrics" className="lyric-pane">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-white/75">
        <AudioLines size={14} /> Synced lyrics
        <span className="ml-auto text-[10px] font-normal text-white/60">LRCLIB</span>
      </div>
      <div className="flex flex-1 flex-col justify-center gap-2 overflow-hidden">
        {[current - 1, current, current + 1].map((index) => {
          const line = lines[index];
          const active = current === index;
          return (
            <motion.button
              type="button"
              layout="position"
              layoutDependency={current}
              transition={spring}
              key={index}
              aria-current={active ? "true" : undefined}
              disabled={!line?.text}
              onClick={() => onSeek(line.at)}
              title={line?.text ? `Jump to ${formatTime(line.at)} · ${line.text}` : undefined}
              className={`min-h-4 text-left enabled:hover:text-white ${active
                ? "text-[17px] font-bold leading-[21px] tracking-[-0.025em] text-white"
                : "text-[12px] font-medium leading-4 text-white/55"}`}
            >
              <span dir="auto" className={active ? "line-clamp-3 [overflow-wrap:anywhere]" : "block truncate"}>
                {line?.text || (active && <Music2 size={18} aria-label="Instrumental" />)}
              </span>
            </motion.button>
          );
        })}
      </div>
    </section>
  );
}
