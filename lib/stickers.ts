// Everything you can put on a face besides text. A sticker is drawn round (0, 0)
// at a size in mm; `box` is its outline as a fraction of that size.
//
// lv(k) is the tone of colour k. Drawing a lower colour over a higher one cuts it
// out, which is how details like the stripes on a cane are made.

import { circle, ellipse, heart, paint, rect, roundRect, snowflake, star, type Ctx, type Path } from "./art";

const TAU = Math.PI * 2;
export type Lv = (k: number) => number;
type Box = [x0: number, y0: number, x1: number, y1: number];

export interface Sticker {
  name: string;
  group: "Friends" | "Party" | "Winter" | "Love" | "Shapes" | "Labels";
  box: Box;
  /** One-colour stickers can be given any colour; the others use several. */
  single?: boolean;
  size: number;
  draw: (c: Ctx, s: number, lv: Lv, level: number) => void;
}

const stroke = (c: Ctx, path: Path, t: number, w: number) => paint(c, path, null, t, w);

// ---- friends ------------------------------------------------------------------

function critter(c: Ctx, kind: "bear" | "cat" | "bunny" | "frog", R: number, lv: Lv) {
  const O = lv(1), F = lv(2), C = lv(3), B = lv(0);
  const ol = Math.max(1.4, R * 0.05);
  const both = (f: (sx: number) => Path) => [f(-1), f(1)];
  let ears: Path[] = [], inner: Path[] = [];
  if (kind === "bear") {
    ears = both((sx) => circle(sx * R * 0.72, -R * 0.68, R * 0.32));
    inner = both((sx) => circle(sx * R * 0.72, -R * 0.68, R * 0.15));
  } else if (kind === "cat") {
    ears = both((sx) => (p) => { p.moveTo(sx * R * 0.92, -R * 0.3); p.lineTo(sx * R * 0.7, -R * 1.18); p.lineTo(sx * R * 0.2, -R * 0.88); p.closePath(); });
    inner = both((sx) => (p) => { p.moveTo(sx * R * 0.74, -R * 0.55); p.lineTo(sx * R * 0.7, -R * 1.02); p.lineTo(sx * R * 0.42, -R * 0.82); p.closePath(); });
  } else if (kind === "bunny") {
    ears = both((sx) => ellipse(sx * R * 0.36, -R * 1.2, R * 0.22, R * 0.6, sx * 0.18));
    inner = both((sx) => ellipse(sx * R * 0.36, -R * 1.2, R * 0.1, R * 0.42, sx * 0.18));
  } else ears = both((sx) => circle(sx * R * 0.46, -R * 0.78, R * 0.34));

  for (const e of ears) paint(c, e, O, O, ol * 2);
  paint(c, circle(0, 0, R), O, O, ol * 2);
  for (const e of ears) paint(c, e, F);
  paint(c, circle(0, 0, R), F);
  for (const e of inner) paint(c, e, C);

  if (kind === "frog") {
    for (const sx of [-1, 1]) {
      paint(c, circle(sx * R * 0.46, -R * 0.78, R * 0.2), B, O, ol);
      paint(c, circle(sx * R * 0.46, -R * 0.74, R * 0.09), O);
    }
    stroke(c, (p) => { p.moveTo(-R * 0.5, R * 0.1); p.quadraticCurveTo(0, R * 0.55, R * 0.5, R * 0.1); }, O, ol);
  } else for (const sx of [-1, 1]) paint(c, circle(sx * R * 0.34, -R * 0.06, R * 0.08), O);
  for (const sx of [-1, 1]) paint(c, ellipse(sx * R * 0.58, R * 0.22, R * 0.15, R * 0.09), C);
  if (kind === "bear") {
    paint(c, ellipse(0, R * 0.3, R * 0.3, R * 0.22), B, O, ol);
    paint(c, ellipse(0, R * 0.2, R * 0.1, R * 0.07), O);
    stroke(c, (p) => { p.moveTo(0, R * 0.26); p.lineTo(0, R * 0.36); p.moveTo(-R * 0.1, R * 0.38); p.quadraticCurveTo(0, R * 0.46, R * 0.1, R * 0.38); }, O, ol * 0.8);
  } else if (kind === "cat") {
    paint(c, (p) => { p.moveTo(-R * 0.08, R * 0.14); p.lineTo(R * 0.08, R * 0.14); p.lineTo(0, R * 0.24); p.closePath(); }, O);
    stroke(c, (p) => {
      p.moveTo(-R * 0.14, R * 0.3); p.quadraticCurveTo(-R * 0.07, R * 0.38, 0, R * 0.28); p.quadraticCurveTo(R * 0.07, R * 0.38, R * 0.14, R * 0.3);
      for (const sx of [-1, 1]) for (const dy of [-0.04, 0.08]) { p.moveTo(sx * R * 0.78, R * (0.2 + dy)); p.lineTo(sx * R * 1.05, R * (0.16 + dy * 1.6)); }
    }, O, ol * 0.8);
  } else if (kind === "bunny") {
    paint(c, ellipse(0, R * 0.2, R * 0.08, R * 0.06), C);
    stroke(c, (p) => { p.moveTo(0, R * 0.26); p.lineTo(0, R * 0.34); p.moveTo(-R * 0.1, R * 0.38); p.quadraticCurveTo(0, R * 0.32, R * 0.1, R * 0.38); }, O, ol * 0.8);
  }
}

// ---- winter -------------------------------------------------------------------

export function tree(c: Ctx, x: number, y: number, h: number, t: number) {
  paint(c, rect(x - h * 0.07, y + h * 0.3, h * 0.14, h * 0.2), t);
  paint(c, (p) => {
    p.moveTo(x, y - h * 0.5);
    p.lineTo(x + h * 0.28, y - h * 0.05); p.lineTo(x + h * 0.14, y - h * 0.05);
    p.lineTo(x + h * 0.38, y + h * 0.32); p.lineTo(x - h * 0.38, y + h * 0.32);
    p.lineTo(x - h * 0.14, y - h * 0.05); p.lineTo(x - h * 0.28, y - h * 0.05);
    p.closePath();
  }, t);
}

/** L: length. The foot of the cane is at x = 0. */
export function cane(c: Ctx, L: number, lv: Lv) {
  const w = Math.max(2.4, L * 0.187), r = L * 0.2, cut = w * 0.36;
  stroke(c, (p) => { p.moveTo(0, L / 2); p.lineTo(0, -L / 2 + r); p.arc(r, -L / 2 + r, r, Math.PI, 0); p.lineTo(2 * r, -L / 2 + r * 1.5); }, lv(1), w);
  for (let t = L / 2 - w * 0.57; t > -L / 2 + r; t -= w * 1.14) stroke(c, (p) => { p.moveTo(-w / 2, t + w * 0.32); p.lineTo(w / 2, t - w * 0.32); }, lv(0), cut);
  for (let a = Math.PI + 0.45; a < TAU - 0.2; a += 0.75) {
    stroke(c, (p) => {
      p.moveTo(r + Math.cos(a) * (r - w / 2), -L / 2 + r + Math.sin(a) * (r - w / 2));
      p.lineTo(r + Math.cos(a + 0.25) * (r + w / 2), -L / 2 + r + Math.sin(a + 0.25) * (r + w / 2));
    }, lv(0), cut);
  }
}

export function holly(c: Ctx, s: number, lv: Lv) {
  const spiky = (ang: number): Path => (p) => {
    p.save(); p.rotate(ang);
    const L = 7 * s, n = 3;
    p.moveTo(0, 0);
    for (let i = 1; i <= n; i++) { p.lineTo((L * (i - 0.5)) / n, -2.6 * s); p.lineTo((L * i) / n, -1.2 * s); }
    p.lineTo(L, 0);
    for (let i = n; i >= 1; i--) { p.lineTo((L * (i - 0.5)) / n, 2.6 * s); p.lineTo((L * (i - 1)) / n, 1.2 * s); }
    p.closePath(); p.restore();
  };
  paint(c, spiky(-0.5), lv(2));
  paint(c, spiky(-2.6), lv(2));
  for (const [dx, dy] of [[0, 0], [1.9, 1.2], [-0.4, 2.2]]) { paint(c, circle(dx * s, dy * s, 1.25 * s), lv(1)); paint(c, circle(dx * s, dy * s, 0.6 * s), lv(0)); }
}

// ---- cards and suits ------------------------------------------------------------

export const diamond = (cx: number, cy: number, w: number, h: number): Path => (c) => { c.moveTo(cx, cy - h / 2); c.lineTo(cx + w / 2, cy); c.lineTo(cx, cy + h / 2); c.lineTo(cx - w / 2, cy); c.closePath(); };

export const club = (cx: number, cy: number, s: number): Path => (c) => {
  const r = s * 0.25;
  for (const [dx, dy] of [[0, -0.27], [-0.27, 0.07], [0.27, 0.07]]) { c.moveTo(cx + dx * s + r, cy + dy * s); c.arc(cx + dx * s, cy + dy * s, r, 0, TAU); }
  c.moveTo(cx, cy - s * 0.05);
  c.quadraticCurveTo(cx + s * 0.04, cy + s * 0.32, cx + s * 0.2, cy + s * 0.52);
  c.lineTo(cx - s * 0.2, cy + s * 0.52);
  c.quadraticCurveTo(cx - s * 0.04, cy + s * 0.32, cx, cy - s * 0.05);
  c.closePath();
};

export const spade = (cx: number, cy: number, s: number): Path => (c) => {
  heart(cx, cy - s * 0.02, s * 0.82, Math.PI)(c);
  c.moveTo(cx, cy + s * 0.05);
  c.quadraticCurveTo(cx + s * 0.04, cy + s * 0.34, cx + s * 0.18, cy + s * 0.52);
  c.lineTo(cx - s * 0.18, cy + s * 0.52);
  c.quadraticCurveTo(cx - s * 0.04, cy + s * 0.34, cx, cy + s * 0.05);
  c.closePath();
};

function plaque(c: Ctx, w: number, h: number, lv: Lv) {
  const r = Math.min(w, h) * 0.16;
  const shape = (inset: number): Path => (p) => {
    const x0 = -w / 2 + inset, x1 = w / 2 - inset, y0 = -h / 2 + inset, y1 = h / 2 - inset;
    p.moveTo(x0 + r, y0); p.lineTo(x1 - r, y0); p.arc(x1, y0, r, Math.PI, Math.PI / 2, true);
    p.lineTo(x1, y1 - r); p.arc(x1, y1, r, -Math.PI / 2, Math.PI, true);
    p.lineTo(x0 + r, y1); p.arc(x0, y1, r, 0, -Math.PI / 2, true);
    p.lineTo(x0, y0 + r); p.arc(x0, y0, r, Math.PI / 2, 0, true);
    p.closePath();
  };
  paint(c, shape(0), lv(3));
  paint(c, shape(1.8), lv(0));
  stroke(c, shape(4), lv(1), 0.9);
}

function wavyCard(c: Ctx, w: number, h: number, lv: Lv, level: number) {
  const x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2;
  paint(c, rect(x0, y0, w, h), lv(0));
  stroke(c, (p) => {
    const edge = (ax: number, ay: number, bx: number, by: number) => {
      const L = Math.hypot(bx - ax, by - ay), n = Math.max(2, Math.round(L / 5)), nx = -(by - ay) / L, ny = (bx - ax) / L;
      for (let i = 0; i <= n * 8; i++) {
        const t = i / (n * 8), a = Math.sin(t * n * TAU) * 0.7;
        p.lineTo(ax + (bx - ax) * t + nx * a, ay + (by - ay) * t + ny * a);
      }
    };
    p.moveTo(x0, y0); edge(x0, y0, x1, y0); edge(x1, y0, x1, y1); edge(x1, y1, x0, y1); edge(x0, y1, x0, y0); p.closePath();
  }, lv(level), 1.2);
}

function bow(c: Ctx, s: number, lv: Lv, level: number) {
  const t = lv(level);
  paint(c, (p) => { p.moveTo(0, 0); p.bezierCurveTo(-s, -s * 0.7, -s, s * 0.7, 0, 0); p.bezierCurveTo(s, -s * 0.7, s, s * 0.7, 0, 0); }, t);
  paint(c, (p) => { p.moveTo(-0.6, 0); p.lineTo(-s * 0.5, s * 0.9); p.lineTo(-s * 0.2, s * 0.8); p.lineTo(0, 0.5); p.lineTo(s * 0.2, s * 0.8); p.lineTo(s * 0.5, s * 0.9); p.lineTo(0.6, 0); p.closePath(); }, t);
  paint(c, circle(0, 0, s * 0.18), lv(level === 2 ? 1 : 2));
}

function stamp(c: Ctx, s: number, lv: Lv) {
  paint(c, (p) => {
    const n = 6, r = s / (2 * n);
    p.moveTo(-s / 2, -s / 2);
    for (let i = 0; i < n; i++) p.arc(-s / 2 + r * (2 * i + 1), -s / 2, r, Math.PI, 0, true);
    for (let i = 0; i < n; i++) p.arc(s / 2, -s / 2 + r * (2 * i + 1), r, -Math.PI / 2, Math.PI / 2, true);
    for (let i = 0; i < n; i++) p.arc(s / 2 - r * (2 * i + 1), s / 2, r, 0, Math.PI, true);
    for (let i = 0; i < n; i++) p.arc(-s / 2, s / 2 - r * (2 * i + 1), r, Math.PI / 2, -Math.PI / 2, true);
    p.closePath();
  }, lv(3));
  stroke(c, rect(-s * 0.32, -s * 0.32, s * 0.64, s * 0.64), lv(2), 0.8);
  paint(c, heart(0, 0.4, s * 0.38), lv(2));
}

// ---- the set --------------------------------------------------------------------

const HALF: Box = [-0.5, -0.5, 0.5, 0.5];
const one = (name: string, group: Sticker["group"], path: (s: number) => Path, box: Box = HALF, size = 22): Sticker =>
  ({ name, group, box, size, single: true, draw: (c, s, lv, level) => paint(c, path(s), lv(level)) });
const friend = (name: string, kind: "bear" | "cat" | "bunny" | "frog", top: number): Sticker =>
  ({ name, group: "Friends", box: [-0.55, top, 0.55, 0.53], size: 32, draw: (c, s, lv) => critter(c, kind, s / 2, lv) });

export const STICKERS: Record<string, Sticker> = {
  bear: friend("Bear", "bear", -0.53),
  cat: friend("Cat", "cat", -0.62),
  bunny: friend("Bunny", "bunny", -0.93),
  frog: friend("Frog", "frog", -0.6),
  gift: {
    name: "Gift", group: "Party", box: [-0.46, -0.52, 0.46, 0.5], size: 26,
    draw: (c, s, lv) => {
      paint(c, roundRect(-s * 0.38, -s * 0.1, s * 0.76, s * 0.6, s * 0.04), lv(1));
      paint(c, roundRect(-s * 0.46, -s * 0.22, s * 0.92, s * 0.2, s * 0.04), lv(1));
      stroke(c, (p) => { p.moveTo(-s * 0.46, -s * 0.01); p.lineTo(s * 0.46, -s * 0.01); }, lv(0), Math.max(0.9, s * 0.035));
      paint(c, rect(-s * 0.075, -s * 0.22, s * 0.15, s * 0.72), lv(2));
      for (const sx of [-1, 1]) stroke(c, (p) => { p.moveTo(0, -s * 0.24); p.bezierCurveTo(sx * s * 0.08, -s * 0.52, sx * s * 0.36, -s * 0.5, sx * s * 0.26, -s * 0.3); p.quadraticCurveTo(sx * s * 0.18, -s * 0.22, 0, -s * 0.24); }, lv(2), Math.max(1, s * 0.07));
    },
  },
  balloon: {
    name: "Balloon", group: "Party", box: [-0.3, -0.5, 0.3, 0.5], size: 32, single: true,
    draw: (c, s, lv, level) => {
      stroke(c, (p) => { p.moveTo(0, s * 0.15); p.bezierCurveTo(-s * 0.16, s * 0.28, s * 0.14, s * 0.36, 0, s * 0.48); }, lv(level), Math.max(0.9, s * 0.03));
      paint(c, ellipse(0, -s * 0.18, s * 0.27, s * 0.32), lv(level));
      paint(c, (p) => { p.moveTo(-s * 0.06, s * 0.19); p.lineTo(s * 0.06, s * 0.19); p.lineTo(0, s * 0.1); p.closePath(); }, lv(level));
      stroke(c, (p) => p.arc(0, -s * 0.18, s * 0.17, Math.PI * 1.05, Math.PI * 1.4), lv(0), Math.max(0.9, s * 0.04));
    },
  },
  crown: one("Crown", "Party", (s) => (p) => {
    p.moveTo(-s * 0.4, s * 0.3); p.lineTo(-s * 0.48, -s * 0.22); p.lineTo(-s * 0.22, s * 0.02); p.lineTo(0, -s * 0.34); p.lineTo(s * 0.22, s * 0.02); p.lineTo(s * 0.48, -s * 0.22); p.lineTo(s * 0.4, s * 0.3); p.closePath();
  }, [-0.5, -0.36, 0.5, 0.32]),
  star: one("Star", "Party", (s) => star(0, s * 0.03, s * 0.52)),
  moon: one("Moon", "Party", (s) => (p) => { p.arc(0, 0, s * 0.48, 0.6, Math.PI * 1.75 - 0.25); p.quadraticCurveTo(-s * 0.18, s * 0.04, s * 0.396, s * 0.271); p.closePath(); }, [-0.5, -0.5, 0.42, 0.5]),
  tree: { name: "Tree", group: "Winter", box: [-0.4, -0.5, 0.4, 0.5], size: 28, single: true, draw: (c, s, lv, level) => tree(c, 0, 0, s, lv(level)) },
  snowflake: { name: "Snowflake", group: "Winter", box: HALF, size: 22, single: true, draw: (c, s, lv, level) => snowflake(c, 0, 0, s / 2, lv(level), Math.max(0.9, s * 0.07)) },
  cane: { name: "Candy cane", group: "Winter", box: [-0.32, -0.6, 0.32, 0.6], size: 28, draw: (c, s, lv) => { c.translate(-s * 0.2, 0); cane(c, s, lv); } },
  holly: { name: "Holly", group: "Winter", box: [-0.52, -0.42, 0.52, 0.28], size: 26, draw: (c, s, lv) => holly(c, s / 14, lv) },
  heart: one("Heart", "Love", (s) => heart(0, 0, s)),
  sweetheart: {
    name: "Edged heart", group: "Love", box: [-0.58, -0.58, 0.58, 0.58], size: 22,
    draw: (c, s, lv) => { paint(c, heart(0, 0, s), lv(3), lv(3), s * 0.15); paint(c, heart(0, 0, s), lv(2)); },
  },
  bow: { name: "Bow", group: "Love", box: [-0.52, -0.24, 0.52, 0.62], size: 24, single: true, draw: (c, s, lv, level) => bow(c, s / 1.5, lv, level) },
  stamp: { name: "Stamp", group: "Love", box: HALF, size: 16, draw: (c, s, lv) => stamp(c, s, lv) },
  circle: one("Circle", "Shapes", (s) => circle(0, 0, s / 2)),
  square: one("Square", "Shapes", (s) => roundRect(-s / 2, -s / 2, s, s, s * 0.08)),
  diamond: one("Diamond", "Shapes", (s) => diamond(0, 0, s * 0.93, s), [-0.47, -0.5, 0.47, 0.5]),
  club: one("Club", "Shapes", (s) => club(0, 0, s), [-0.52, -0.52, 0.52, 0.52]),
  spade: one("Spade", "Shapes", (s) => spade(0, 0, s), [-0.42, -0.42, 0.42, 0.52]),
  plaque: { name: "Name plate", group: "Labels", box: [-0.5, -0.285, 0.5, 0.285], size: 56, draw: (c, s, lv) => plaque(c, s, s * 0.57, lv) },
  card: { name: "Wavy card", group: "Labels", box: HALF, size: 50, single: true, draw: (c, s, lv, level) => wavyCard(c, s, s, lv, level) },
  tag: { name: "Wavy tag", group: "Labels", box: [-0.5, -0.24, 0.5, 0.24], size: 48, single: true, draw: (c, s, lv, level) => wavyCard(c, s, s * 0.48, lv, level) },
};
