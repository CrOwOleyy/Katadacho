import type { MascotStyle } from "../../lib/types/settings";
import { type Brush, type Ink, glow, linear, mix, oval, polygon, sparkle, stroke, TAU } from "./paint";
import type { Pose } from "./motion";

const white = "#ffffff";
const honey = "#80411f";

export interface Scene {
  c: Brush;
  model: MascotStyle;
  color: string;
  p: Pose;
  mini: boolean;
  timerProgress?: number;
}

// The hem lags behind the body. The wings of the wave move in opposite directions.
function outline({ model, p }: Scene): Path2D {
  if (model === "origami") {
    return new Path2D("M0 10 L25 20 35 38 38 65 43 99 23 90 0 104 -23 90 -43 99 -38 65 -35 38 -25 20Z");
  }
  const hem = 3.3 * p.strength * Math.sin(p.t * 3);
  const path = new Path2D();
  path.moveTo(-37, 49);
  path.bezierCurveTo(-37, -2, 37, -2, 37, 49);
  if (model === "aurora") {
    path.bezierCurveTo(39, 84, 16, 113, -52, 110 + hem);
    path.bezierCurveTo(-19, 96, -37, 78, -37, 49);
  } else {
    path.bezierCurveTo(37, 65, 50, 119 + hem, 24, 97 + hem);
    path.bezierCurveTo(12, 86 + hem, 13, 104, 0, 104);
    path.bezierCurveTo(-13, 104, -12, 86 - hem, -24, 97 - hem);
    path.bezierCurveTo(-50, 119 - hem, -37, 65, -37, 49);
  }
  return path;
}

function facets(c: Brush, tint: string) {
  const cream = mix(tint, white, 0.6);
  const shadow = (amount: number) => mix(tint, honey, amount);
  polygon(c, cream, -25,20, 0,10, -20,45, -35,38);
  polygon(c, white, -20,45, 0,10, 21,46);
  polygon(c, tint, 0,10, 25,20, 21,46);
  polygon(c, shadow(0.25), 25,20, 35,38, 21,46);
  polygon(c, tint, -35,38, -20,45, -38,65);
  polygon(c, shadow(0.15), 35,38, 21,46, 38,65);
  polygon(c, shadow(0.21), -20,45, -43,99, -38,65);
  polygon(c, tint, -20,45, -43,99, -23,90);
  polygon(c, shadow(0.37), -23,90, -20,45, 0,104);
  polygon(c, shadow(0.25), 23,90, 21,46, 0,104);
  polygon(c, shadow(0.46), 21,46, 43,99, 38,65);
  polygon(c, shadow(0.13), 21,46, 43,99, 23,90);
  polygon(c, cream, 0,104, -20,45, 21,46);
  polygon(c, "#ffffff55", 0,104, 21,46, 0,61);
}

// Keep the fabric attached to the moving surface without rebuilding hundreds of fibers per frame.
let fibers: Path2D | undefined;
function fleece(c: Brush) {
  if (!fibers) {
    fibers = new Path2D();
    let seed = 21;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < 690; i++) {
      const x = random() * 84 - 42;
      const y = random() * 92 + 10;
      const a = random() * 3;
      fibers.moveTo(x + 1.9 * Math.cos(a), y + 1.9 * Math.sin(a));
      fibers.ellipse(x, y, 1.9, 1.4, a, 0, TAU);
    }
  }
  c.save();
  c.translate(0.34, 1);
  c.fillStyle = "#8c451834";
  c.fill(fibers);
  c.restore();
  c.fillStyle = "#fff4d76b";
  c.fill(fibers);
}

function glaze(c: Brush) {
  // A sparse craquelure near the rim keeps the cheeks clear.
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    stroke(c, new Path2D("M36 28 L29 37 31 44 26 48 M29 37 L25 34 21 24 11 19 8 9 M21 24 L28 14"
      + " M38 79 L29 82 24 95 17 102 M29 82 L24 77 19 79 16 75 M24 95 L34 99"), "#86554044", 0.64);
    c.restore();
  }
}

function stars({ c, p, color, mini, timerProgress = 1 }: Scene) {
  const nebula = glow(c, 12, 76, 52, color + "aa", "#6152fe40", "#44227700");
  oval(c, 12, 76, 52, 52, nebula);
  const count = Math.round((mini ? 10 : 52) * timerProgress);
  for (let i = 0; i < count; i++) {
    const x = 35 * Math.sin(i * 54.73);
    const y = 12 + (i * 13.4 + p.t * 2.2) % 93;
    const r = 0.6 + Math.sin(p.t * 3 + i) * 0.38;
    if (i % 5) oval(c, x, y, r, r, "#fffbe4ca");
    else sparkle(c, x, y, r * 2.7, "#fff4bc");
  }
}

function glass({ c, color, p, model, mini }: Scene, shape: Path2D) {
  const warm = model === "mochi";
  const tint = warm ? "#ffb642" : "#7ffbfe";
  const edge = linear(c, -39, 15, 35, 83, white, color, "#fff7e2", tint, "#ffb5cd", white, color);
  stroke(c, shape, edge, mini ? 7 : 4);
  stroke(c, shape, "#ffffffab", 1.1);
  const shine = -18 + Math.sin(p.t * 1.7) * 7 + p.dx * 1.5;
  oval(c, shine, 25, 12, 3.8, "#ffffffb8", -0.5);
  oval(c, shine - 11, 33, 2.4, 2.4, "#ffffffbf");
  oval(c, 29, 47, 2, 13, "#ffffff72", -0.21);
  const light = glow(c, 0, 78, 35, "#fffef9", tint + "48", "#fff4d400");
  oval(c, 0, 78, 36, 36, light);
  for (let i = 0; i < 10 && !mini; i++) {
    const x = (i % 2 ? -1 : 1) * (22 + Math.sin(i * 43) * 8);
    const y = 90 - (p.t * 6 + i * 6.7) % 67;
    const r = 0.75 + i % 3 * 0.55;
    oval(c, x, y, r, r, "#ffffff84");
    oval(c, x, y + 0.45, r * 0.82, r * 0.74, color + "a8");
  }
}

export function ribbons({ c, color, p }: Scene) {
  const drift = Math.sin(p.t * 2.45 - 0.9) * 7 * p.strength;
  const colors = ["#59ecff", color, "#c89cff", "#83ffe2"];
  for (let i = 0; i < 4; i++) {
    const path = new Path2D();
    const y = 97 + i * 3 + drift + 4 * Math.sin(p.t * 3 - i);
    path.moveTo(15 + i * 6, 51);
    path.bezierCurveTo(30, 91, -58, 76 + 4 * i, -49 - drift * 0.5 + i, y + 9);
    path.bezierCurveTo(-46, y - 16 + i, 27 + i*3, 106 + i*6, 35, 54);
    c.fillStyle = linear(c, 0, 58, 0, 119, colors[i] + "00", colors[i] + "b0", colors[i] + "42");
    c.fill(path);
    stroke(c, path, linear(c, 5, 65, -5, 111, color + "00", colors[i]), 1.5);
  }
  for (let i = 0; i < 9; i++) {
    const phase = i * 4.1 + p.t * 2;
    oval(c, -39 + Math.cos(phase) * 11, 94 + Math.sin(phase) * 15, 0.92, 0.92, colors[i % 4]);
  }
  const orbit = new Path2D();
  orbit.ellipse(1, 55, 53, 40, -0.6, 2.8, 6.3);
  stroke(c, orbit, linear(c, -50, 28, 48, 16, "#4be8ff00", "#7efff8", color + "00"), 1);
  sparkle(c, 33 + drift, 10, 3.5, "#b7fffd");
}

function voxelBody({ c, color, mini, p }: Scene) {
  const light = mix(color, white, 0.63);
  const shade = mix(color, honey, 0.32);
  const widths = [2, 4, 5, 5, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6];
  widths.forEach((width, row) => {
    const offset = (row - 6) * 1.12 * p.scatter;
    const y = 14 + row * 6 + offset;
    for (let col = -width; col < width; col++) {
      if (row === 13 && (col === -4 || col === -3 || col === 2 || col === 3)) continue;
      const x = col * (6 + p.scatter * (1.3 + Math.sin(row * 2) * 0.6));
      const side = col === width - 1;
      const top = !row || widths[row - 1] < Math.max(-col, col + 1);
      const flash = Math.max(0, Math.sin(p.t * 3 - col - row * 0.6) * 0.09);
      c.fillStyle = mix(light, color, 0.14 + (col + 6) * 0.038 + row * 0.022 - flash);
      c.fillRect(x, y, 6.2, 6.2);
      if (side || row === 13) polygon(c, shade, x+6,y, x+11,y-3, x+11,y+3, x+6,y+6);
      if (top) polygon(c, light, x,y, x+5,y-3, x+11,y-3, x+6,y);
      if (!mini) {
        c.fillStyle = "#fffbe254";
        c.fillRect(x, y, 6, 0.6);
        c.fillStyle = "#71421614";
        c.fillRect(x, y, 0.6, 6);
      }
    }
  });
}

export function body(scene: Scene) {
  const { c, model, p, color, mini } = scene;
  if (model === "voxel") return voxelBody(scene);
  const shape = outline(scene);
  const border = mix(color, honey, 0.36);
  const ivory = mix(color, white, 0.68);
  let fill: Ink = glow(c, -13, 34, 73, white, ivory, color, border);
  if (model === "cosmos") fill = glow(c, -10, 42, 67, "#0b1033", "#1a1239", mix(color, "#201155", 0.53), color);
  if (model === "opal") fill = glow(c, 1, 53, 56, "#fff5dbff", "#fff9ecc9", color + "9c", "#645bb9d9");
  if (model === "mochi") fill = glow(c, -5, 36, 69, ivory, color + "ed", "#ff9145cd", "#f86c53e8");
  if (model === "visor") fill = glow(c, -16, 28, 76, white, "#edf3fd", "#a9b5c6", "#748899");
  if (model === "aurora") fill = linear(c, -16, 31, 12, 102, white, "#fff5cc", "#a0fff6", color + "66");
  c.fillStyle = fill;
  c.fill(shape);
  c.save();
  c.clip(shape);
  if (model === "origami") facets(c, color);
  else if (model === "opal" || model === "mochi") glass(scene, shape);
  else {
    if (model === "plush" && !mini) fleece(c);
    if (model === "melody" && !mini) glaze(c);
    if (model === "cosmos") stars(scene);
    const rim = model === "cosmos" ? color : "#ffffff";
    stroke(c, shape, linear(c, -34, 18, 30, 90, rim, rim + "00", rim + "4d", rim + "e0"), mini ? 4 : 2.7);
    if (model !== "plush") {
      const x = -17 + 3 * Math.sin(p.t * 1.65);
      oval(c, x, 22, 10, 3, model === "cosmos" ? "#b8bfff45" : "#ffffff9e", -0.48);
    }
    if (model === "visor") {
      c.translate(0, -5);
      stroke(c, shape, color, 2.6);
    }
  }
  c.restore();
  if (model === "plush" && !mini) {
    c.save();
    c.setLineDash([1.2, 2.4]);
    stroke(c, shape, ivory, 2.8);
    c.restore();
  }
}
