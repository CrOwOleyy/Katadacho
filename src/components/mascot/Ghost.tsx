import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useCursorGaze } from "../../hooks/useCursorGaze";
import { subscribeLevels } from "../../lib/audioLevels";
import type { Point } from "../../lib/gaze";
import type { MascotDesign, MascotStyle } from "../../lib/types/settings";
import { colorFor, DEFAULT_DESIGN } from "./design";
import { drawGhost, FRAME } from "./drawGhost";
import type { GhostMood } from "./mood";
import { poseAt } from "./motion";

interface GhostProps {
  model?: MascotStyle;
  design?: MascotDesign;
  accent?: string;
  size?: number;
  mood?: GhostMood;
  animated?: boolean;
  speed?: number;
  followCursor?: boolean;
  liveAudio?: boolean;
  pulse?: number;
  timerProgress?: number;
  unfolding?: boolean;
  className?: string;
}

export function Ghost({
  model = "vanilla", design = DEFAULT_DESIGN, accent, size = 64, mood = "idle",
  animated = true, speed = 1, followCursor = false, liveAudio = false, pulse = 0, timerProgress, unfolding, className,
}: GhostProps) {
  const frameRef = useRef<HTMLSpanElement>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(true);
  const moving = animated && design.energy > 0;
  const running = visible && moving;
  const cursor = useCursorGaze(frameRef, running && followCursor && mood !== "sleepy", 0.34);
  const target = useRef<Point | null>(null);
  const level = useRef(0);
  const clock = useRef(0);
  const lastTap = useRef(-10);
  const color = colorFor(model, design, accent);
  const width = Math.round(size * FRAME.width / FRAME.height);
  const pad = size * FRAME.padding / FRAME.height;
  const canvasWidth = width + 2 * pad;
  const canvasHeight = size + 2 * pad;

  useLayoutEffect(() => { target.current = cursor; }, [cursor]);
  useEffect(() => {
    if (pulse > 0) lastTap.current = clock.current;
  }, [pulse]);

  useEffect(() => {
    if (!moving || !frameRef.current) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(frameRef.current);
    return () => observer.disconnect();
  }, [moving]);

  useEffect(() => {
    level.current = 0;
    if (running && liveAudio && mood === "music") {
      return subscribeLevels((value) => { level.current = Math.max(value, level.current); });
    }
  }, [running, liveAudio, mood]);

  useLayoutEffect(() => {
    const canvas = ref.current;
    const c = canvas?.getContext("2d");
    if (!canvas || !c) return;
    const density = Math.max(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(canvasWidth * density);
    canvas.height = Math.round(canvasHeight * density);
    let frame = 0;
    let previous = performance.now();
    const mini = size < 46;
    const interval = 1000 / (mini ? 24 : 30);
    let gaze: Point | null = null;
    const draw = () => {
      const pose = poseAt(model, mood, clock.current, moving ? design.energy : 0,
        gaze, clock.current - lastTap.current, level.current);
      if (unfolding) pose.arm = 1.3 + 0.23 * Math.sin(pose.t * 5);
      drawGhost({ c, model, color, p: pose, mini, timerProgress }, mood, design.spring);
    };
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const delta = now - previous;
      if (delta < interval - 1) return;
      previous = now;
      // Do not jump forward when the window was hidden or the machine slept.
      const dt = Math.min(delta, 80) / 1000;
      clock.current += dt * speed;
      level.current *= Math.exp(-dt * 6);
      if (target.current) {
        const { x, y } = target.current;
        const follow = 1 - Math.exp(-dt * 13);
        gaze = { x: (gaze?.x ?? 0) * (1 - follow) + x * follow, y: (gaze?.y ?? 0) * (1 - follow) + y * follow };
      } else gaze = null;
      draw();
    };
    draw();
    if (running) frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [model, color, mood, canvasWidth, canvasHeight, size, design.energy, design.spring, moving, running, speed, timerProgress, unfolding]);

  return (
    <span ref={frameRef} className={className} style={{ position: "relative", display: "inline-block", flexShrink: 0, width, height: size }}>
      <canvas ref={ref} data-ghost={model} data-mood={mood} aria-label="Ghost mascot" role="img"
        style={{ position: "absolute", pointerEvents: "none", left: -pad, top: -pad, width: canvasWidth, height: canvasHeight }} />
    </span>
  );
}
