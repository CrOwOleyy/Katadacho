import type { Point } from "../../lib/gaze";
import type { MascotStyle } from "../../lib/types/settings";
import type { GhostMood } from "./mood";

const { sin, cos, exp, max, min, PI } = Math;

function blinkAt(t: number) {
  return max(0, 1 - Math.abs(t) / 0.085);
}

/** Seconds since the last tap. Damping keeps rapid taps from sending the ghost outside the pill. */
export function impulse(age: number) {
  return age >= 0 && age < 1.4 ? sin(age * 17) * exp(-4.2 * age) : 0;
}

export function poseAt(style: MascotStyle, mood: GhostMood, seconds: number, energy: number,
  gaze: Point | null, tapAge: number, level: number) {
  const strength = min(1.5, max(0, energy / 100));
  const t = strength ? seconds : 0;
  const sleeping = mood === "sleepy";
  const happy = mood === "happy";
  const music = mood === "music";
  const cycle = t % 9;
  const play = mood === "idle" && strength > 0;
  const wave = play && cycle < 1.65 ? sin(PI * cycle / 1.65) * strength : 0;
  const glance = play && cycle > 3 && cycle < 5 ? sin(PI * (cycle - 3) / 2) : 0;
  const dx = strength ? gaze?.x ?? -3 * glance : 0;
  const dy = strength ? gaze?.y ?? -1.5 * glance : 0;
  const press = impulse(tapAge) * strength;
  const breath = sin(t * (sleeping ? 1.5 : 2.45));
  const beat = music && strength ? min(1, level * 1.5 + 0.27 * (1 - cos(t * 10))) : 0;
  const bounce = happy ? Math.abs(sin(t * 5)) : mood === "alert" ? Math.abs(sin(t * 8)) : beat;
  const rhythm = strength * (breath * (sleeping ? 1.7 : 3.1) - 3 * bounce);
  const tilt = sin(t * 1.95) * 0.047 + (music ? sin(t * 5) * 0.075 : 0);
  let y = rhythm + press * 6;
  let angle = strength * (tilt + dx * 0.012) + press * 0.13;
  let squash = strength * (0.012 * breath + 0.025 * bounce) + press * 0.11;
  let arm = happy ? 1.7 : mood === "alert" ? 0.9 : sleeping ? -0.12 : 0.2;
  let salute = 0;
  switch (style) {
    case "vanilla":
      salute = wave * (1.7 + 0.4 * sin(t * 14));
      break;
    case "opal":
      angle += strength * 0.055 * sin(t * 1.5);
      break;
    case "plush":
      arm += 0.25 + 0.44 * strength * sin(t * 2.6) + (happy ? 0.24 * sin(t * 7) : 0);
      squash += 0.03 * strength * cos(t * 2.6);
      break;
    case "cosmos":
      arm += 0.3;
      y += strength * 2 * cos(t * 3);
      break;
    case "visor":
      angle += 0.08 * Math.tanh(5 * sin(t * 1.4)) * strength;
      break;
    case "origami":
      arm += strength * 0.85 * Math.abs(sin(t * 2));
      break;
    case "mochi":
      squash += 0.074 * strength * sin(t * 4.9) + press * 0.12;
      salute = 1.25 + 0.32 * strength * sin(t * 5);
      break;
    case "aurora":
      angle -= 0.125;
      arm += 0.7;
      break;
    case "melody":
      angle += 0.105 * (music ? 1 : 0.5) * strength * sin(t * 4.75);
      break;
    case "voxel":
      y = Math.round((y - wave * 6) / 2) * 2;
      angle = Math.round(angle * 10) / 10;
      squash = 0;
      break;
  }
  const blink = strength ? max(blinkAt(cycle - 2.4), blinkAt(cycle - 6.6), blinkAt(cycle - 6.92)) : 0;
  const scatter = style === "voxel" ? min(1, Math.abs(press) + (happy ? bounce * strength : 0)) : 0;
  return { t, strength, dx, dy, beat, blink, press, arm, salute, squash, angle, scatter, y: max(-8, min(8, y)) };
}

export type Pose = ReturnType<typeof poseAt>;
