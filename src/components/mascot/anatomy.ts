import type { Scene } from "./materials";
import type { GhostMood } from "./mood";
import { box, glow, linear, mix, oval, polygon, stroke } from "./paint";

export function spring({ c, color, model, mini, p }: Scene) {
  const tint = ["aurora", "visor", "opal"].includes(model) ? color : "#e4a65f";
  const metal = linear(c, -16, 0, 16, 0, mix(tint, "#30102a", 0.4), tint, "#fffad9", tint, "#99572f");
  // The foot stays planted while the length of the helix follows the body.
  const spacing = (32 - p.y) / 3;
  const wire = mini ? 5.4 : 3.7;
  for (let i = 3; i >= 0; i--) {
    const r = 17.5 - i * 3.4;
    const h = Math.max(2.6, spacing * 0.41);
    c.save();
    c.translate(-p.angle * (3 - i) * 7, 99 + p.y + spacing * i);
    const back = new Path2D();
    const front = new Path2D();
    back.moveTo(-r, 0);
    front.moveTo(-r, 0);
    if (model === "origami") {
      back.lineTo(1,-h);
      front.lineTo(-1,h);
    } else if (model === "voxel") {
      back.rect(-r, -h, r * 2, h * 2);
      front.moveTo(-r, h);
      front.lineTo(r, h);
    } else {
      back.bezierCurveTo(-r,-h*1.35, r,-h*1.35, r,0);
      front.bezierCurveTo(-r,h*1.35, r,h*1.35, r,0);
    }
    back.lineTo(r, 0);
    front.lineTo(r, 0);
    stroke(c, back, mix(tint, "#30102a", 0.38), wire);
    stroke(c, front, metal, wire);
    c.translate(0, -0.75);
    stroke(c, front, "#fffde6ab", 0.96);
    c.restore();
  }
}

export function arms({ c, model, p, color, mini }: Scene, mood: GhostMood) {
  const base = model === "cosmos" ? mix(color, "#110d32", 0.67)
    : model === "visor" ? "#e1ecfd" : model === "aurora" ? "#ffedc9" : color;
  for (const side of [-1, 1]) {
    const touching = model === "melody" && mood === "music";
    c.save();
    c.scale(side, 1);
    c.translate(32, 63 + 1.8 * p.strength * Math.sin(p.t * 3 + side));
    const arm = p.arm + (side < 0 ? p.salute : 0) + p.press * 0.65;
    c.rotate(touching ? -2.52 : -0.38 - arm - p.strength * 0.09 * Math.sin(3 * p.t + side));
    if (model === "voxel") {
      box(c, -5, 0, 14, 17, 0, mix(base, "#fffef3", 0.6));
      polygon(c, mix(base, "#8c4312", 0.35), 9,0, 14,-3, 14,14, 9,17);
    } else if (model === "origami") {
      polygon(c, mix(base, "#86430d", 0.25), -5,1, 6,-3, 13,11, 6,23, -5,15);
      polygon(c, mix(base, "#ffffff", 0.57), -5,1, 6,-3, 13,11, 6,18);
      polygon(c, base, -5,1, 6,18, 6,23, -5,15);
    } else {
      const rim = mix(base, "#3c1b15", 0.39);
      const shine = model === "cosmos" ? color : mix(base, "#ffffff", 0.85);
      oval(c, 1, 11, 10.1, 13.4, "#3d18142b");
      oval(c, 2, 9, 10, 13.6, glow(c, 5, 4, 20, shine, base, rim));
      if (!mini && ["mochi", "opal", "cosmos"].includes(model)) {
        oval(c, 7, 5, 1.5, 4.6, "#ffffffc2", 0.21);
      }
    }
    c.restore();
  }
}

export function headphones({ c, model, color, p, mini }: Scene, music: boolean) {
  const copper = model === "melody" ? color : "#93a9ff";
  const band = new Path2D("M-41 53 C-45 -10 45 -10 41 53");
  stroke(c, band, "#271e31", mini ? 9 : 6);
  stroke(c, band, linear(c, -42, 0, 42, 0, copper, "#534258", "#a8938a", "#423451", copper), 3);
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    c.translate(40 + (music || side < 0 ? 0 : 3 + p.strength * 2 * Math.sin(p.t * 3)), 50);
    c.rotate(0.13);
    const metal = linear(c, 0, -14, 0, 14, copper, "#fff4d8", copper, "#623944", copper);
    box(c, -6,-19, 13,35, 6, "#170f20");
    box(c, -4,-18, 10,32, 5, linear(c, -4,0, 7,0, "#2a2433", "#5b4b55", "#211722"));
    box(c, 3,-14, 9,25, 4, metal);
    oval(c, 10,-1, 4.7,10, "#362b3b");
    oval(c, 10,-1, 2.2,5 + p.beat * 3, copper);
    c.restore();
  }
}

export function accessories({ c, p, mini }: Scene, mood: GhostMood) {
  c.save();
  const { t } = p;
  if (mood === "focus") {
    stroke(c, new Path2D("M-32 27 Q0 19 32 27"), "#e54646", mini ? 8 : 5);
    polygon(c, "#fe6858", 28,25, 46,16, 43,24, 49,31, 31,28);
  } else if (mood === "watching") {
    polygon(c, "#ef515b", -17,77, 17,77, 12,101, -12,101);
    for (const x of [-10, 0, 10]) polygon(c, "#fff3dd", x-2,77, x+2,77, x*0.7+2,101, x*0.7-2,101);
    for (let i = -3; i <= 3; i++) oval(c, i*4.5, 76 - (i%2 === 0 ? 3 : 0) + Math.sin(t*5+i), 5, 5, "#ffdd87");
  } else if (mood === "thinking") {
    for (let i = 0; i < 3; i++) oval(c, 34 + i*7, 20 - i*5 + 2*Math.sin(t*4-i), 2+i, 2+i, "#ffedbf");
  } else if (mood === "happy") {
    const paints = ["#ff715f", "#ffcb28", "#5df5bd", "#729cff"];
    for (let i = 0; i < 12; i++) {
      const x = (i%2 ? 1 : -1) * (31 + i*2.4);
      const y = 8 + (t*25 + 15*i)%64;
      box(c, x,y, 3.1,5, 1, paints[i%4]);
    }
  } else if (mood === "alert") {
    const y = 10 + Math.sin(t*8)*3;
    box(c, 37, y, 5, 13, 2, "#ff6c5e");
    oval(c, 39.5, y+18, 2.8, 2.8, "#ff6c5e");
  } else if (mood === "sleepy") {
    for (let i = 0; i < 2; i++) {
      const y = 24 - i*12 - Math.cos(t*2+i)*3;
      c.translate(30+i*10, y);
      stroke(c, new Path2D("M0 0 H7 L0 7 H7"), "#fff1bd", 2.6);
      c.translate(-30-i*10, -y);
    }
  } else if (mood === "music" && !mini) {
    for (const side of [-1, 1]) {
      const y = 17 + 5*Math.sin(4*t+side);
      c.translate(side*49, y);
      stroke(c, new Path2D("M0 0 V-10 L5 -8"), "#ffdc8a", 2.2);
      oval(c, -2, 0, 3.3, 2.6, "#ffdc8a");
      c.translate(-side*49, -y);
    }
  }
  c.restore();
}
