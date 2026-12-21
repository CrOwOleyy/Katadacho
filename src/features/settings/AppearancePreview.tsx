import { Maximize2, Minimize2, Pause, SkipBack, SkipForward } from "lucide-react";
import { motion } from "motion/react";
import { useId, useState } from "react";
import { Ghost } from "../../components/mascot/Ghost";
import { useMotionConfig } from "../../hooks/useMotion";
import { islandStyle } from "../../island/appearance";
import { useSettings } from "../../store/SettingsContext";

/** A local backdrop makes transparency and blur visible even on a solid desktop. */
function Landscape() {
  const sky = useId();
  const lake = useId();
  const haze = useId();
  return (
    <svg aria-hidden className="absolute inset-0 h-full w-full" viewBox="0 0 280 164" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id={sky} x2="0" y2="1">
          <stop stopColor="#17234e" />
          <stop offset=".38" stopColor="#625fba" />
          <stop offset=".72" stopColor="var(--accent-color)" />
          <stop offset="1" stopColor="#ffc498" />
        </linearGradient>
        <linearGradient id={lake} x2="0" y2="1">
          <stop stopColor="var(--accent-color)" />
          <stop offset="1" stopColor="#211d47" />
        </linearGradient>
        <radialGradient id={haze}>
          <stop stopColor="#ffdcaa" stopOpacity=".85" />
          <stop offset="1" stopColor="#ffc498" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path fill={`url(#${sky})`} d="M0 0H280V114H0Z" />
      <ellipse cx="198" cy="86" rx="100" ry="71" fill={`url(#${haze})`} />
      <path d="M21 25h1m-6 28h1m24-12h1m73 10h1m8-6h1m18 18h1m32-14h1m43-7h1m16-13h1m23 9h1m-2-22h1" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" opacity=".8" />
      <circle cx="200" cy="75" r="13" fill="#fff1d2" />
      <path fill="#655795" opacity=".7" d="M0 75 28 62 45 67 64 54 89 76 103 72 135 89 151 85 168 91 202 81 222 85 264 60 280 65V115H0Z" />
      <path fill="#403870" d="M0 61 19 75 32 70 61 81 80 77 103 92 126 95 158 109 211 92 228 93 258 76 280 80V115H0Z" />
      <path fill={`url(#${lake})`} d="M0 110H280V164H0Z" />
      <path stroke="#ffe0bd" strokeLinecap="round" opacity=".7" d="M189 112h20m-16 3h7m3 2h11m-34 2h16m-8 5h24m-15 4h6m-20 4h16" />
      <path fill="#25234c" d="M0 73 42 95 77 100 130 113 6 118 0 105ZM280 82 245 96 233 104 213 110 280 114Z" />
      <path fill="#14152f" d="M0 91 23 99 32 106 75 122 111 128 67 135 0 145ZM280 94 259 112 209 125 246 135 280 140Z" />
      <path fill="#0b1025" d="M0 112 44 131 93 145 146 164H0ZM280 113 245 135 216 143 171 164H280Z" />
    </svg>
  );
}

export function AppearancePreview() {
  const { settings: { appearance } } = useSettings();
  const { resize, islandFade } = useMotionConfig();
  const [open, setOpen] = useState(false);
  const Icon = open ? Minimize2 : Maximize2;
  return (
    <button
      type="button"
      aria-label={open ? "Collapse preview" : "Expand preview"}
      aria-expanded={open}
      onClick={() => setOpen(!open)}
      className="relative flex h-[164px] w-full cursor-pointer justify-center overflow-hidden rounded-xl border border-white/10"
    >
      <Landscape />
      <motion.span
        aria-hidden
        initial={false}
        animate={open ? { width: 238, height: 100 } : { width: 180, height: 36 }}
        transition={resize}
        data-frost={appearance.blur > 0 ? "" : undefined}
        style={islandStyle(appearance, open)}
        className="relative flex flex-col overflow-hidden border shadow-2xl"
      >
        <span className="flex h-[34px] shrink-0 items-center justify-between px-3">
          <Ghost size={28} animated={false} />
          <span className="flex h-4 items-center gap-[3px]">
            {[4, 9, 14, 6, 12, 16, 8, 5, 11, 6].map((h, i) => (
              <span key={i} style={{ height: h, background: "var(--waveform-color)" }} className="w-0.5 rounded-full" />
            ))}
          </span>
          <span className="font-mono text-[11px] text-white/85">09:41</span>
        </span>
        {open && (
          <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={islandFade} className="mx-5 mt-2">
            <span className="block h-1 rounded-full bg-white/15"><span className="block h-full w-2/3 rounded-full bg-accent" /></span>
            <span className="mt-3 flex items-center justify-center gap-6">
              <SkipBack size={13} fill="currentColor" />
              <Pause size={15} className="text-accent" fill="currentColor" />
              <SkipForward size={13} fill="currentColor" />
            </span>
          </motion.span>
        )}
      </motion.span>
      <span className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5 rounded-full bg-black/50 px-2.5 py-1 text-[10px] font-medium">
        <Icon size={10} /> {open ? "Collapse" : "Preview"}
      </span>
    </button>
  );
}
