export type Brush = CanvasRenderingContext2D;
export type Ink = string | CanvasGradient;
export const TAU = Math.PI * 2;

export function mix(a: string, b: string, amount: number): string {
  const first = parseInt(a.slice(1), 16);
  const last = parseInt(b.slice(1), 16);
  const channel = (shift: number) =>
    Math.round(((first >> shift) & 255) * (1 - amount) + ((last >> shift) & 255) * amount);
  return "#" + ((channel(16) << 16) | (channel(8) << 8) | channel(0)).toString(16).padStart(6, "0");
}

function stops(gradient: CanvasGradient, colors: string[]) {
  colors.forEach((value, i) => gradient.addColorStop(i / (colors.length - 1), value));
  return gradient;
}

export function linear(c: Brush, x: number, y: number, u: number, v: number, ...colors: string[]) {
  return stops(c.createLinearGradient(x, y, u, v), colors);
}

export function glow(c: Brush, x: number, y: number, radius: number, ...colors: string[]) {
  return stops(c.createRadialGradient(x, y, 0, x, y, radius), colors);
}

export function oval(c: Brush, x: number, y: number, rx: number, ry: number, fill: Ink, angle = 0) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, angle, 0, TAU);
  c.fillStyle = fill;
  c.fill();
}

export function box(c: Brush, x: number, y: number, w: number, h: number, radius: number, fill: Ink) {
  c.fillStyle = fill;
  c.beginPath();
  c.roundRect(x, y, w, h, radius);
  c.fill();
}

export function polygon(c: Brush, fill: Ink, ...coords: number[]) {
  c.beginPath();
  for (let i = 0; i < coords.length; i += 2) c.lineTo(coords[i], coords[i + 1]);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
}

export function stroke(c: Brush, path: Path2D, color: Ink, width: number) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke(path);
}

export function sparkle(c: Brush, x: number, y: number, radius: number, color: string) {
  c.save();
  c.translate(x, y);
  c.scale(radius, radius);
  polygon(c, color, 0, -1.3, 0.22, -0.2, 1, 0, 0.22, 0.2, 0, 1.3, -0.22, 0.2, -1, 0, -0.22, -0.2);
  c.restore();
}
