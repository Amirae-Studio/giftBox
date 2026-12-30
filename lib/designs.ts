// Box designs. A design is a background for every face plus a set of items (words
// and stickers) laid out on the original box. The items become ordinary items in
// your box, so all of them can be moved, resized, recoloured or removed.

import { circle, heart, paint, rect, snowflake, star, type Ctx, type Path } from "./art";
import { UNIT } from "./box";
import { cane, club, diamond, holly, spade, tree, type Lv } from "./stickers";
import type { Item, StickerItem, Surface, TextItem, Vec2 } from "./types";

const TAU = Math.PI * 2;

/** What a background gets to draw with. */
export interface Art {
  lv: Lv;
  /** Pattern size. */
  s: number;
  /** Random numbers: the same for every face of a strip, so the pattern meets at the corners. */
  r: () => number;
  /** Random numbers for this face alone. */
  rFace: () => number;
  surface: Surface;
  strip?: { x: number; W: number };
}
export interface Design {
  id: string;
  name: string;
  colors: string[];
  background: (ctx: Ctx, W: number, H: number, A: Art) => void;
  items: (n: number) => Item[];
}

// ---- helpers --------------------------------------------------------------------

function wrapAt(W: number, wrap: boolean, x: number, extent: number, fn: (x: number) => void) {
  fn(x);
  if (!wrap) return;
  if (x - extent < 0) fn(x + W);
  if (x + extent > W) fn(x - W);
}

function scatter(r: () => number, W: number, H: number, count: number, minDist: number, wrap: boolean, bleed = 0, accept?: (p: Vec2) => boolean) {
  const pts: Vec2[] = [];
  const x0 = wrap ? 0 : -bleed, x1 = wrap ? W : W + bleed;
  for (let t = 0; t < count * 80 && pts.length < count; t++) {
    const p: Vec2 = [x0 + r() * (x1 - x0), -bleed + r() * (H + 2 * bleed)];
    if (accept && !accept(p)) continue;
    const ok = pts.every((q) => {
      let dx = Math.abs(q[0] - p[0]);
      if (wrap) dx = Math.min(dx, W - dx);
      return Math.hypot(dx, q[1] - p[1]) >= minDist;
    });
    if (ok) pts.push(p);
  }
  return pts;
}

// Runs continuously round the box: walls and lid sides are drawn in strip
// coordinates, so neighbouring faces line up.
function band(ctx: Ctx, W: number, H: number, A: Art, fn: (W: number, H: number, wrap: boolean) => void) {
  if (!A.strip) return fn(W, H, false);
  ctx.save();
  ctx.translate(-A.strip.x, 0);
  fn(A.strip.W, H, true);
  ctx.restore();
}
const stroke = (c: Ctx, path: Path, t: number, w: number) => paint(c, path, null, t, w);

// ---- layout helpers ---------------------------------------------------------------

const L = UNIT.lidTop, W = UNIT.wall, H = UNIT.wall - UNIT.covered, T = UNIT.covered, F = UNIT.bottom;
type TextOpts = Partial<Pick<TextItem, "maxW" | "lines" | "align" | "halo" | "slot" | "rot">>;
const words = (face: string, text: string, x: number, y: number, font: string, size: number, level: number, o: TextOpts = {}): TextItem =>
  ({ id: "", kind: "text", face, text, x, y: face.startsWith("lid") || face === "bottom" ? y : y + T, font, size, level, rot: 0, maxW: 60, lines: 1, align: "center", halo: 0, preset: true, ...o });
const sticker = (face: string, art: string, x: number, y: number, size: number, rot = 0, level = 1): StickerItem =>
  ({ id: "", kind: "sticker", face, art, x, y: face.startsWith("lid") || face === "bottom" ? y : y + T, size, rot, level, preset: true });

// ---- backgrounds --------------------------------------------------------------------

function doodles(ctx: Ctx, w: number, h: number, A: Art, wrap: boolean) {
  const s = A.s, t = A.lv(1), lw = 1.5;
  for (const [x, y] of scatter(A.r, w, h, Math.round((w * h) / (85 * s * s)), 7.5 * s, wrap, 3)) {
    const type = Math.floor(A.r() * 6), rot = A.r() * TAU, z = (3.2 + A.r() * 1.8) * s;
    wrapAt(w, wrap, x, z + 2, (xx) => {
      ctx.save(); ctx.translate(xx, y); ctx.rotate(rot);
      if (type === 0) paint(ctx, circle(0, 0, z * 0.32), t);
      else if (type === 1) stroke(ctx, circle(0, 0, z * 0.55), t, lw);
      else if (type === 2) stroke(ctx, (c) => { c.moveTo(-z * 0.5, -z * 0.5); c.lineTo(z * 0.5, z * 0.5); c.moveTo(z * 0.5, -z * 0.5); c.lineTo(-z * 0.5, z * 0.5); }, t, lw);
      else if (type === 3) stroke(ctx, (c) => { c.moveTo(-z, 0); c.bezierCurveTo(-z * 0.5, -z * 0.9, 0, z * 0.9, z * 0.5, 0); c.quadraticCurveTo(z * 0.8, -z * 0.45, z, -z * 0.1); }, t, lw);
      else if (type === 4) stroke(ctx, (c) => { c.moveTo(-z, z * 0.3); c.lineTo(-z * 0.5, -z * 0.3); c.lineTo(0, z * 0.3); c.lineTo(z * 0.5, -z * 0.3); c.lineTo(z, z * 0.3); }, t, lw);
      else stroke(ctx, (c) => c.arc(0, 0, z * 0.6, 0.3, Math.PI - 0.3), t, lw);
      ctx.restore();
    });
  }
}

function suits(ctx: Ctx, w: number, h: number, A: Art) {
  const n = Math.max(4, Math.round(w / 9)), t = A.lv(1), z = h * 0.6;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * (w / n), k = i % 4;
    if (k === 0) paint(ctx, club(x, h / 2 - z * 0.05, z * 0.95), t);
    else if (k === 1) paint(ctx, diamond(x, h / 2, z * 0.65, z), t);
    else if (k === 2) paint(ctx, spade(x, h / 2 - z * 0.05, z * 0.95), t);
    else paint(ctx, heart(x, h / 2 + z * 0.05, z * 0.9), t);
  }
}

function harlequin(ctx: Ctx, w: number, h: number, A: Art, wrap: boolean) {
  let dw = 14 * A.s;
  if (wrap) dw = w / Math.round(w / dw);
  const dh = dw * 1.45;
  for (let j = -1; j * dh < h + dh; j++) for (let i = -1; i * dw < w + dw; i++) {
    const cx = i * dw, cy = j * dh;
    paint(ctx, diamond(cx, cy, dw, dh), A.lv(1));
    paint(ctx, star(cx, cy, dw * 0.16), A.lv(2));
    paint(ctx, circle(cx + dw / 2, cy, 1.1), A.lv(3));
  }
}

function festiveIcons(ctx: Ctx, w: number, h: number, A: Art, wrap: boolean) {
  const s = A.s;
  for (const [x, y] of scatter(A.r, w, h, Math.round((w * h) / (115 * s * s)), 9 * s, wrap, 3)) {
    const kind = A.r(), v = A.r();
    wrapAt(w, wrap, x, 5 * s, (xx) => {
      if (kind < 0.36) tree(ctx, xx, y, (6 + v * 2) * s, A.lv(1));
      else if (kind < 0.6) paint(ctx, star(xx, y, 2.2 * s, 5, 0.45, v), A.lv(2));
      else if (kind < 0.8) snowflake(ctx, xx, y, 2.6 * s, A.lv(2), 0.9, v);
      else paint(ctx, circle(xx, y, s), A.lv(v < 0.5 ? 1 : 2));
    });
  }
}

function sweets(ctx: Ctx, w: number, h: number, A: Art, wrap: boolean) {
  const s = A.s;
  for (const [x, y] of scatter(A.r, w, h, Math.round((w * h) / (270 * s * s)), 15 * s, wrap, 4)) {
    const k = A.r(), rot = (A.r() - 0.5) * 1.6;
    wrapAt(w, wrap, x, 9 * s, (xx) => {
      ctx.save(); ctx.translate(xx, y); ctx.rotate(k < 0.4 ? rot : rot * 2);
      if (k < 0.4) cane(ctx, 15 * s, A.lv);
      else if (k < 0.75) holly(ctx, s, A.lv);
      else paint(ctx, star(0, 0, 2.4 * s), A.lv(3));
      ctx.restore();
    });
  }
}

function stripes(ctx: Ctx, w: number, h: number, A: Art, wrap: boolean) {
  let p = 7 * A.s;
  if (wrap) p = w / Math.round(w / p);
  for (let x = 0; x < w + p; x += p) paint(ctx, rect(x, -1, p * 0.42, h + 2), A.lv(1));
}

// Hearts gathered at the edges, quiet in the middle.
function sprinkle(ctx: Ctx, w: number, h: number, A: Art, big: boolean) {
  const s = A.s, r = A.rFace;
  const nearEdge = ([x, y]: Vec2) => {
    const d = Math.max(Math.abs(x - w / 2) / (w / 2), Math.abs(y - h / 2) / (h / 2));
    const k = Math.min(1, Math.max(0, (d - 0.3) / 0.6));
    return r() < k * k;
  };
  scatter(r, w, h, Math.round((w * h) / (60 * s * s)), (big ? 8 : 6) * s, false, 6, nearEdge)
    .map(([x, y]) => ({ x, y, size: ((big ? 6 : 4) + r() * (big ? 10 : 7)) * s, k: r() < 0.55 ? 1 : 2, rot: (r() - 0.5) * 1.2 }))
    .sort((a, b) => a.k - b.k)
    .forEach((q) => paint(ctx, heart(q.x, q.y, q.size, q.rot), A.lv(q.k)));
}

// ---- the designs ----------------------------------------------------------------------

export const DESIGNS: Design[] = [
  {
    id: "peekaboo", name: "Peekaboo", colors: ["#fbfaf6", "#23264a", "#8ec5ff", "#ff9bb3"],
    background: (ctx, w, h, A) => {
      if (A.surface === "band") band(ctx, w, h, A, (bw) => { const n = Math.round(bw / 9); for (let i = 0; i < n; i++) paint(ctx, circle((i + 0.5) * (bw / n), h / 2, 1.4), A.lv(2)); });
    },
    items: () => [
      sticker("lidTop", "bear", L * 0.7, L * 0.78, L * 0.6, -0.35),
      words("lidTop", "Emma", 7, 15, "fredoka", 13, 1, { maxW: L * 0.6, align: "left", slot: "big" }),
      words("lidTop", "a little something for you", 7, 25, "fredoka", 5, 1, { maxW: L * 0.5, align: "left", slot: "small" }),
      sticker("front", "cat", W * 0.26, H * 0.84, H * 0.84, 0.25),
      words("front", "Emma", W - 5, 9, "fredoka", 8, 1, { maxW: W * 0.45, align: "right", slot: "big" }),
      sticker("right", "bunny", W * 0.84, H * 0.78, H * 0.76, -0.4),
      sticker("back", "frog", W * 0.5, H * 0.98, H * 0.92),
      sticker("left", "bear", W * 0.14, H * 0.55, H * 0.76, 0.5),
      sticker("bottom", "bear", F / 2, F * 0.58, F * 0.56),
    ],
  },
  {
    id: "doodle", name: "Doodle", colors: ["#36b24a", "#86dc8f", "#ffffff"],
    background: (ctx, w, h, A) => band(ctx, w, h, A, (bw, bh, wrap) => doodles(ctx, bw, bh, A, wrap)),
    items: (n) => [
      words("lidTop", "EMMA", L / 2, L * 0.42, "fredoka", 19, n - 1, { maxW: L - 12, halo: 3.4, lines: 2, slot: "big" }),
      words("lidTop", "HAPPY BIRTHDAY", L / 2, L * 0.7, "fredoka", 6.5, n - 1, { maxW: L - 16, halo: 3, slot: "small" }),
      words("front", "HAPPY BIRTHDAY", W / 2, H / 2, "fredoka", 11, n - 1, { maxW: W - 10, halo: 3.2, lines: 2, slot: "small" }),
    ],
  },
  {
    id: "mystery", name: "Mystery", colors: ["#d62b2b", "#fbf7f0"],
    background: (ctx, w, h, A) => { if (A.surface === "band") band(ctx, w, h, A, (bw, bh) => suits(ctx, bw, bh, A)); },
    items: (n) => {
      const cut = n > 2 ? 2 : 0;
      return [
        sticker("lidTop", "club", L * 0.5, L * 0.46, L * 0.94),
        words("lidTop", "Emma", L * 0.5, L * 0.45, "playfair", 15, cut, { maxW: L * 0.62, slot: "big" }),
        sticker("front", "diamond", W * 0.6, H * 0.5, H * 1.35),
        words("front", "?", W * 0.6, H * 0.5, "playfair", H * 0.45, cut),
        words("front", "open me", 5, H - 6, "playfair", 6, 1, { maxW: W * 0.3, align: "left", slot: "small" }),
        sticker("right", "spade", W * 0.32, H * 0.42, H * 1.3),
        words("right", "?", W * 0.32, H * 0.4, "playfair", H * 0.36, cut),
        sticker("back", "heart", W * 0.58, H * 0.62, H * 1.3, 0.18),
        words("back", "?", W * 0.58, H * 0.52, "playfair", H * 0.36, cut),
        words("left", "?", W * 0.5, H * 0.52, "playfair", H * 1.05, 1),
        words("bottom", "?", F / 2, F / 2, "playfair", F * 0.4, 1),
      ];
    },
  },
  {
    id: "harlequin", name: "Harlequin", colors: ["#f3ead7", "#2f5d3a", "#d9a93b", "#7a1f2b"],
    background: (ctx, w, h, A) => band(ctx, w, h, A, (bw, bh, wrap) => harlequin(ctx, bw, bh, A, wrap)),
    items: () => [
      sticker("lidTop", "plaque", L / 2, L / 2, L * 0.75),
      words("lidTop", "Emma", L / 2, L * 0.46, "dancing", 15, 1, { maxW: L * 0.56, slot: "big" }),
      words("lidTop", "WITH LOVE", L / 2, L * 0.6, "cinzel", 4.8, 3, { maxW: L * 0.5, slot: "small" }),
      sticker("front", "plaque", W / 2, H / 2, W * 0.66),
      words("front", "WITH LOVE", W / 2, H / 2, "cinzel", 6, 3, { maxW: W * 0.48, slot: "small" }),
    ],
  },
  {
    id: "festive", name: "Festive", colors: ["#c8262c", "#1f6b3a", "#f6ecd5"],
    background: (ctx, w, h, A) => band(ctx, w, h, A, (bw, bh, wrap) => festiveIcons(ctx, bw, bh, A, wrap)),
    items: (n) => [
      words("lidTop", "CHRISTMAS BOX", L / 2, L * 0.44, "archivo", 15, n - 1, { maxW: L - 14, halo: 3.4, lines: 2, slot: "big" }),
      words("lidTop", "for Emma", L / 2, L * 0.72, "pacifico", 8, n - 1, { maxW: L * 0.6, halo: 3, slot: "small" }),
      words("front", "for Emma", W / 2, H / 2, "pacifico", 13, n - 1, { maxW: W - 14, halo: 3.2, slot: "small" }),
    ],
  },
  {
    id: "candy", name: "Candy cane", colors: ["#c4161c", "#fbf7f0", "#2e7d32", "#e8b730"],
    background: (ctx, w, h, A) => band(ctx, w, h, A, (bw, bh, wrap) => sweets(ctx, bw, bh, A, wrap)),
    items: () => [
      words("lidTop", "Happy Holidays", L / 2, L * 0.44, "pacifico", 15, 1, { maxW: L - 14, halo: 3.6, lines: 2, slot: "big" }),
      words("lidTop", "Emma", L / 2, L * 0.74, "fredoka", 8, 3, { maxW: L * 0.6, halo: 3, slot: "small" }),
      words("front", "Emma", W / 2, H / 2, "fredoka", 12, 1, { maxW: W - 14, halo: 3.2, slot: "small" }),
    ],
  },
  {
    id: "love", name: "Love letter", colors: ["#fde2e8", "#f5b3c3", "#e1232f", "#ffffff"],
    background: (ctx, w, h, A) => band(ctx, w, h, A, (bw, bh, wrap) => stripes(ctx, bw, bh, A, wrap)),
    items: () => [
      sticker("lidTop", "card", L / 2, L / 2, L - 12, 0, 2),
      sticker("lidTop", "stamp", 17, 17, 12, -0.12),
      sticker("lidTop", "bow", L - 17, 15, 9.75),
      words("lidTop", "Love Box", L / 2, 31, "lobster", 12, 2, { maxW: L - 22, slot: "big" }),
      sticker("lidTop", "sweetheart", L / 2, L * 0.62, 22),
      words("lidTop", "for Emma", L / 2, L - 14, "dancing", 7, 2, { maxW: L * 0.6, slot: "small" }),
      sticker("front", "tag", W / 2, H / 2, W * 0.66, 0, 2),
      words("front", "for Emma", W / 2, H / 2, "dancing", 9, 2, { maxW: W * 0.54, slot: "small" }),
      sticker("right", "bow", W / 2, H * 0.42, 22.5, 0, 2),
      sticker("left", "bow", W / 2, H * 0.42, 22.5, 0, 2),
      sticker("back", "sweetheart", W / 2, H / 2, 18),
    ],
  },
  {
    id: "sprinkle", name: "Sprinkle", colors: ["#fbf7f3", "#f4a6ad", "#e23b3b"],
    background: (ctx, w, h, A) => {
      if (A.surface !== "band") return sprinkle(ctx, w, h, A, A.surface !== "lidTop");
      band(ctx, w, h, A, (bw, bh, wrap) => {
        for (const [x, y] of scatter(A.r, bw, bh, Math.round(bw / 9), 8, wrap, 2)) {
          const size = 4 + A.r() * 5, rot = A.r() - 0.5, k = A.r() < 0.4 ? 2 : 1;
          wrapAt(bw, wrap, x, 6, (xx) => paint(ctx, heart(xx, y, size, rot), A.lv(k)));
        }
      });
    },
    items: (n) => [
      words("lidTop", "EMMA", L / 2, L * 0.47, "playfair", 10, n - 1, { maxW: L * 0.6, slot: "big" }),
      words("lidTop", "with love", L / 2, L * 0.58, "fredoka", 5, 1, { maxW: L * 0.5, slot: "small" }),
    ],
  },
  { id: "plain", name: "Plain", colors: ["#f8f6f1", "#d42a2a"], background: () => {}, items: () => [] },
];

export const designById = (id: string) => DESIGNS.find((d) => d.id === id) ?? DESIGNS[0];
/** A design's items, ready to put in a box. */
export const presetItems = (d: Design) => d.items(d.colors.length).map((it, i) => ({ ...it, id: `${d.id}-${i}` }));

// Friendly filament names for colours (nearest match).
const NAMED: [string, string][] = [
  ["White", "#f8f6f1"], ["Black", "#1d1d1f"], ["Red", "#d42a2a"], ["Pink", "#f5a6b6"], ["Pale pink", "#fde2e8"], ["Orange", "#f07c1a"],
  ["Yellow", "#f7d23b"], ["Gold", "#d9a93b"], ["Green", "#36b24a"], ["Light green", "#86dc8f"], ["Dark green", "#1f6b3a"],
  ["Teal", "#2a9d8f"], ["Sky blue", "#8ec5ff"], ["Blue", "#2f5fd0"], ["Navy", "#23264a"], ["Purple", "#6a3fa0"],
  ["Burgundy", "#7a1f2b"], ["Grey", "#8a8a8a"], ["Brown", "#7a4a2a"], ["Cream", "#f3ead7"], ["Lavender", "#c9b6ef"],
];
export const SWATCHES = NAMED.map(([name, hex]) => ({ name, hex }));
export function colourName(hex: string) {
  const v = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const c = v(hex);
  let best = NAMED[0][0], bd = Infinity;
  for (const [name, h] of NAMED) {
    const d = v(h).reduce((s, x, i) => s + (x - c[i]) ** 2, 0);
    if (d < bd) { bd = d; best = name; }
  }
  return best;
}
