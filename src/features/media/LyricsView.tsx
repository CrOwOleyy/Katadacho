import { usePlaybackPosition } from "../../hooks/usePlaybackPosition";
import { lineAt, type LyricLine } from "./lyrics";

/** The line being sung, for the pill. */
export function CurrentLyric({ lines }: { lines: LyricLine[] }) {
  const { seconds } = usePlaybackPosition(true);
  const text = lines[lineAt(lines, seconds)]?.text;
  return <span className="min-w-0 flex-1 truncate text-center text-xs text-white/80">{text || "♪"}</span>;
}

/** The line being sung, with the one before and the one after. */
export function LyricsView({ lines, seconds }: { lines: LyricLine[]; seconds: number }) {
  const current = lineAt(lines, seconds);
  return (
    <div className="flex flex-col gap-0.5 text-center text-xs" aria-label="Lyrics">
      {[current - 1, current, current + 1].map((index) => (
        <p key={index} className={`min-h-4 truncate ${index === current ? "text-sm font-medium" : "text-white/40"}`}>
          {lines[index]?.text || (index === current ? "♪" : "")}
        </p>
      ))}
    </div>
  );
}
