import type { Scene } from "./materials";
import type { GhostMood } from "./mood";
import { box, glow, linear, mix, oval, polygon, sparkle, stroke } from "./paint";

const ink = "#271922";
const coral = "#ff5357";

export function jewel({ c, model, mini, p }: Scene) {
  c.save();
  c.translate(p.dx * 0.6, 79 + Math.sin(p.t * 3) * p.strength * 0.8);
  const flash = 0.5 + 0.5 * Math.sin(p.t * 2.8);
  const scale = (mini ? 1.27 : 1) + p.beat * 0.13;
  c.scale(scale, scale);
  const colors = ["#389cff", "#ff493f", "#1ab278", "#ffcb28"];
  if (model === "voxel") {
    for (let y = -3; y < 3; y++) {
      for (let x = -3; x < 3; x++) {
        if (Math.abs(x + 0.5) + Math.abs(y + 0.5) > 3) continue;
        c.fillStyle = colors[(x >= 0 ? 1 : 0) + (y >= 0 ? 2 : 0)];
        c.fillRect(x * 3, y * 4, 3.2, 4.2);
      }
    }
  } else {
    oval(c, 0, 2, 14, 17, glow(c, 0, 2, 15, "#63321168", "#64381300"));
    polygon(c, linear(c, -12, -9, 10, 4, "#fff7bd", "#b57533", "#fffbe9"), 0,-15, 12,0, 0,15, -12,0);
    for (let i = 0; i < 4; i++) {
      const x = i % 2 ? 10.5 : -10.5;
      const y = i < 2 ? -13 : 13;
      polygon(c, linear(c, 0, y, x * 0.6, 0, mix(colors[i], "#ffffff", 0.3), colors[i]), 0,y, x,0, 0,0);
      if (!mini) polygon(c, "#ffffff36", 0,y, x,0, x*0.42,y*0.29);
    }
    if (!mini && model !== "plush") sparkle(c, -4, -8, 0.7 + 2.3 * flash, "#ffffff");
  }
  c.restore();
}

function heart({ c, p, mini, model }: Scene) {
  c.save();
  c.translate(23 + p.dx * 0.35, 54 + p.dy * 0.35);
  const scale = (mini ? 1.26 : 1) + 0.16 * p.beat + 0.22 * p.press;
  c.scale(scale, scale);
  if (model === "voxel") {
    c.fillStyle = coral;
    c.fillRect(-6,-3,12,6);
    c.fillRect(-5,-5,4,2);
    c.fillRect(1,-5,4,2);
    c.fillRect(-3,3,6,3);
  } else {
    const path = new Path2D("M0 5.5 C-13 -2 -5 -9 0 -4 C5 -9 13 -2 0 5.5");
    c.fillStyle = linear(c, -3, -5, 0, 6, "#ff9178", coral, "#e82d3e");
    c.fill(path);
    if (!mini) oval(c, -3, -3, 1.4, 0.7, "#ffffff88", -0.5);
  }
  c.restore();
}

function visorPanel({ c, color, p }: Scene) {
  box(c, -34, 26, 68, 38, 17, linear(c, 0, 25, 0, 63, "#758694", "#ffffff"));
  box(c, -33, 27, 66, 35, 16, linear(c, 0, 26, 0, 60, "#293144", "#080e1a", "#142527"));
  oval(c, -12, 31, 14, 1.8, "#ffffff33", -0.09);
  const y = 31 + (p.t * 12) % 28;
  box(c, -26, y, 52, 1.4, 0.6, color + "40");
}

export function expression(scene: Scene, mood: GhostMood) {
  const { c, p, mini, model, color } = scene;
  const dark = model === "cosmos";
  const visor = model === "visor";
  const pixels = model === "voxel";
  const face = dark ? "#fff6cb" : visor ? mix(color, "#bcffee", 0.4) : ink;
  const resting = mood === "sleepy" || (mood === "music" && model === "melody");
  const delighted = mood === "happy" || (mood === "idle" && ["mochi", "cosmos", "visor"].includes(model));
  c.save();
  c.translate(p.dx * 0.6, p.dy * 0.6);
  if (visor) visorPanel(scene);
  if (!dark && !visor && !pixels) {
    for (const x of [-21, 21]) oval(c, x, 54, 10, 7, glow(c, x, 54, 9, "#ff735d75", "#ff735d00"));
  }
  c.save();
  if (dark || visor) {
    c.shadowBlur = mini ? 2 : 5;
    c.shadowColor = dark ? "#ffae6c" : face;
  }
  c.translate(p.dx * 0.65, p.dy * 0.65);
  const weight = mini ? 4.8 : 3.2;
  for (const side of [-1, 1]) {
    const x = side * 13.3;
    c.save();
    c.translate(x, 44);
    if (mood === "focus" || mood === "sad") {
      const slope = side * (mood === "sad" ? 1 : -1);
      const brow = new Path2D();
      brow.moveTo(-6, -10 - 2.4 * slope);
      brow.lineTo(6, -10 + 2.4 * slope);
      stroke(c, brow, face, weight);
    }
    c.scale(1, Math.max(0.13, 1 - p.blink));
    if (resting || delighted) {
      const arc = new Path2D(resting ? "M-5 0 Q0 6 5 0" : "M-5 2 Q0 -7 5 2");
      stroke(c, arc, face, weight);
    } else if (visor && mood === "music") {
      for (let j = -1; j <= 1; j++) {
        const h = 3 + (3 + 9 * p.beat) * Math.abs(Math.sin(j + p.t * 6));
        box(c, j * 4 - 1.3, -h / 2, 2.7, h, 1, face);
      }
    } else if (pixels || visor) {
      box(c, -3.6, -6.5, 7.2, 13, visor ? 3.6 : 0, face);
    } else {
      if (mood === "alert") oval(c, 0, 0, 8, 9, "#ffffff");
      const rx = mini ? 5.4 : 4.4;
      oval(c, 0, 0, rx, rx * 1.38, dark ? face : linear(c, -3,-6, 3,5, "#573732", "#180f17", ink));
      if (!mini && !dark) {
        oval(c, -1.6, -2.6, 1.5, 1.65, "#fff9ec");
        oval(c, 1.55, 2.9, 0.76, 0.76, "#ffc797a6");
      }
    }
    c.restore();
  }
  if (mood === "happy" || (model === "melody" && mood === "music")) {
    const smile = new Path2D("M-8 52 Q0 56 8 52 C7 65 -7 65 -8 52Z");
    c.fillStyle = ink;
    c.fill(smile);
    oval(c, 0, 59, 4, 1.9, coral);
  } else if (mood === "alert" || mood === "thinking") {
    oval(c, 0, 55, 3.1, mood === "alert" ? 5 : 3.5, face);
  } else if (mood === "focus") {
    box(c, -5, 54, 10, weight, 1, face);
  } else if (pixels && mood !== "sad") {
    box(c, -5, 56, 10, 3, 0, face);
    for (const x of [-8, 5]) box(c, x, 53, 3, 3, 0, face);
  } else {
    const mouth = new Path2D(mood === "sad" ? "M-6 58 Q0 51 6 58" : "M-6 53 Q0 60 6 53");
    stroke(c, mouth, face, weight * 0.83);
  }
  c.restore();
  heart(scene);
  if (mood === "sad") {
    const y = 52 + (p.t * 9) % 15;
    oval(c, -16, y, 2.7, 4.3, "#63cbff");
    oval(c, -17, y-1, 1, 1, "#ffffff");
  }
  c.restore();
}
