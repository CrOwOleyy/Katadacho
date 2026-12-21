import type { GhostMood } from "./mood";
import { arms, accessories, headphones, spring } from "./anatomy";
import { body, ribbons, type Scene } from "./materials";
import { expression, jewel } from "./expression";
import { glow, oval } from "./paint";

// Keep room for the moving ribbons, musical notes and confetti outside the resting silhouette.
export const FRAME = { width: 128, height: 144, padding: 24 };

export function drawGhost(scene: Scene, mood: GhostMood, showSpring: boolean) {
  const { c, p, model } = scene;
  const music = mood === "music";
  const headset = music || model === "melody";
  const w = FRAME.width + 2 * FRAME.padding;
  const h = FRAME.height + 2 * FRAME.padding;
  c.setTransform(c.canvas.width / w, 0, 0, c.canvas.height / h, 0, 0);
  c.clearRect(0, 0, w, h);
  c.save();
  c.lineCap = "round";
  c.lineJoin = "round";
  c.translate(FRAME.width / 2 + FRAME.padding, 4 + FRAME.padding);
  if (showSpring) spring(scene);
  else {
    c.translate(0, 9);
    c.scale(1.05, 1.08);
  }
  // Reserve headroom for the band and keep a strong squash from clipping the hands.
  c.translate(p.dx * 0.62, 54 + p.y + (headset ? 3.5 : 0));
  c.rotate(p.angle);
  const width = model === "mochi" ? 1.08 : 1;
  const height = model === "mochi" ? 0.91 : 1;
  c.scale(width * (1 + Math.min(p.squash, 0.12)), height / (1 + Math.max(p.squash, -0.075)));
  c.translate(0, -54);
  body(scene);
  if (model === "aurora") ribbons(scene);
  if (headset) headphones(scene, music);
  arms(scene, mood);
  if (model === "opal" && mood === "alert") {
    const radius = 30 + 7 * Math.sin(p.t * 6);
    oval(c, 0, 76, radius, radius, glow(c, 0, 76, radius, "#fffcd8", "#fff49100"));
  }
  if (mood !== "watching") jewel(scene);
  expression(scene, mood);
  accessories(scene, mood);
  c.restore();
}
