// Items are the things you can move: text, stickers and your own SVGs. This file measures,
// draws and hit-tests them. Positions are in item units (see Face.unit).

import { tone, type Ctx } from "./art";
import { cssFont } from "./fonts";
import { hexToRgb } from "./hueforge";
import { STICKERS, type Lv } from "./stickers";
import { rgbHex, type Artwork } from "./upload";
import type { Face, Item, ItemPatch, SvgItem, SvgPart, TextItem, Vec2 } from "./types";

export interface Outline { x0: number; y0: number; x1: number; y1: number }

let scratch: Ctx | null = null;
const measurer = () => (scratch ??= document.createElement("canvas").getContext("2d")!);

/** Text fitted into maxW, split onto two lines when that reads bigger. */
function fitText(it: TextItem) {
  const c = measurer();
  c.font = cssFont(it.font, 100);
  const width = (s: string) => Math.max(0.01, c.measureText(s).width / 100); // per mm of letter size
  const str = it.text.trim() || " ";
  let lines = [str];
  let size = Math.min(it.size, it.maxW / width(str));
  const words = str.split(/\s+/);
  if (it.lines > 1 && words.length > 1 && size < it.size * 0.75) {
    let best = { lines, size: 0 };
    for (let i = 1; i < words.length; i++) {
      const l = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
      const s = Math.min(it.size * 0.82, ...l.map((t) => it.maxW / width(t)));
      if (s > best.size) best = { lines: l, size: s };
    }
    if (best.size > size * 1.15) ({ lines, size } = best);
  }
  return { lines, size, width: Math.max(...lines.map(width)) * size };
}

/** Outline before rotation, relative to the item's position. */
export function outlineOf(it: Item): Outline {
  if (it.kind === "text") {
    const f = fitText(it);
    const left = it.align === "left" ? 0 : it.align === "right" ? -f.width : -f.width / 2;
    const h = f.size * 1.02 * f.lines.length;
    return { x0: left, x1: left + f.width, y0: -h / 2, y1: h / 2 };
  }
  if (it.kind === "svg") return { x0: -it.size / 2, x1: it.size / 2, y0: -it.size / it.ratio / 2, y1: it.size / it.ratio / 2 };
  const [x0, y0, x1, y1] = (STICKERS[it.art] ?? STICKERS.heart).box;
  return { x0: x0 * it.size, y0: y0 * it.size, x1: x1 * it.size, y1: y1 * it.size };
}

/** The point an item turns round, relative to its position. */
function pivot(it: Item, o = outlineOf(it)): Vec2 {
  return it.kind === "text" ? [(o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2] : [0, 0];
}

function place(it: Item, p: Vec2, [px, py]: Vec2): Vec2 {
  const c = Math.cos(it.rot), s = Math.sin(it.rot), dx = p[0] - px, dy = p[1] - py;
  return [it.x + px + dx * c - dy * s, it.y + py + dx * s + dy * c];
}

/** Corners (clockwise from top left) and centre, in item units on the face. */
export function cornersOf(it: Item, pad = 0) {
  const o = outlineOf(it), pv = pivot(it, o);
  const at = (x: number, y: number) => place(it, [x, y], pv);
  return {
    corners: [at(o.x0 - pad, o.y0 - pad), at(o.x1 + pad, o.y0 - pad), at(o.x1 + pad, o.y1 + pad), at(o.x0 - pad, o.y1 + pad)],
    center: at((o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2),
  };
}

/** The item under a point, topmost first. */
export function hitItem(items: Item[], face: string, x: number, y: number, pad = 1.2): Item | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.face !== face) continue;
    const o = outlineOf(it), [px, py] = pivot(it, o);
    const c = Math.cos(-it.rot), s = Math.sin(-it.rot), dx = x - it.x - px, dy = y - it.y - py;
    const lx = px + dx * c - dy * s, ly = py + dx * s + dy * c;
    if (lx >= o.x0 - pad && lx <= o.x1 + pad && ly >= o.y0 - pad && ly <= o.y1 + pad) return it;
  }
  return null;
}

/** Keeps an item's centre on its face. */
export function keepOnFace(it: Item, face: Face, x: number, y: number): Vec2 {
  const { center } = cornersOf(it);
  const cx = center[0] - it.x, cy = center[1] - it.y;
  const { s, ox, oy } = face.unit;
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return [clamp(x + cx, -ox / s, (face.w - ox) / s) - cx, clamp(y + cy, -oy / s, (face.h - oy) / s) - cy];
}

export function scaleItem(it: Item, k: number): ItemPatch {
  const size = Math.min(160, Math.max(3, it.size * k));
  return it.kind === "text" ? { size, maxW: (it.maxW * size) / it.size } : { size };
}

const tones = new Map<string, HTMLCanvasElement>();
/** The SVG with each of its colours swapped for the tone of its filament. */
function tonesOf(it: SvgItem, art: Artwork, lv: Lv) {
  const tone255 = it.parts.map((p) => (p.level < 0 ? -1 : Math.round(lv(p.level) * 255)));
  const key = `${tone255}|${it.svg}`;
  const old = tones.get(key);
  if (old) return old;
  const { x, y, w, h } = art.bbox;
  const k = 900 / Math.max(w, h);
  const cv = document.createElement("canvas");
  const W = (cv.width = Math.max(1, Math.round(w * k))), H = (cv.height = Math.max(1, Math.round(h * k)));
  const c = cv.getContext("2d", { willReadFrequently: true })!;
  c.imageSmoothingEnabled = false;
  c.drawImage(art.img, (art.vb[0] - x) * k, (art.vb[1] - y) * k, art.vb[2] * k, art.vb[3] * k);
  const id = c.getImageData(0, 0, W, H), px = id.data;
  const cols = it.parts.map((p) => hexToRgb(p.color).map((v) => v * 255));
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) { px[i + 3] = 0; continue; }
    let best = 0, bd = Infinity;
    cols.forEach((q, j) => {
      const d = (q[0] - px[i]) ** 2 + (q[1] - px[i + 1]) ** 2 + (q[2] - px[i + 2]) ** 2;
      if (d < bd) { bd = d; best = j; }
    });
    px[i] = px[i + 1] = px[i + 2] = Math.max(0, tone255[best]);
    px[i + 3] = tone255[best] < 0 ? 0 : 255;
  }
  c.putImageData(id, 0, 0);
  if (tones.size > 15) tones.delete(tones.keys().next().value!);
  tones.set(key, cv);
  return cv;
}

function drawText(ctx: Ctx, it: TextItem, lv: Lv) {
  const f = fitText(it);
  ctx.font = cssFont(it.font, f.size);
  ctx.textAlign = it.align;
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  f.lines.forEach((line, i) => {
    const y = (i - (f.lines.length - 1) / 2) * f.size * 1.02 + f.size * 0.05;
    if (it.halo) { ctx.lineWidth = it.halo; ctx.strokeStyle = tone(lv(0)); ctx.strokeText(line, 0, y); }
    ctx.fillStyle = tone(lv(it.level));
    ctx.fillText(line, 0, y);
  });
}

/** ctx is scaled to item units. */
export function drawItem(ctx: Ctx, it: Item, lv: Lv, arts: Map<string, Artwork>) {
  ctx.save();
  const [px, py] = pivot(it);
  ctx.translate(it.x + px, it.y + py);
  ctx.rotate(it.rot);
  ctx.translate(-px, -py);
  if (it.kind === "text") drawText(ctx, it, lv);
  else if (it.kind === "sticker") (STICKERS[it.art] ?? STICKERS.heart).draw(ctx, it.size, (k) => lv(it.map?.[k] ?? k), it.level);
  else {
    const art = arts.get(it.svg);
    if (art) ctx.drawImage(tonesOf(it, art, lv), -it.size / 2, -it.size / it.ratio / 2, it.size, it.size / it.ratio);
  }
  ctx.restore();
}

/** Does this item have one colour the user can pick? */
export const hasOwnColour = (it: Item) => it.kind === "text" || (it.kind === "sticker" && !!STICKERS[it.art]?.single);

// ---- colours of stickers and SVGs ------------------------------------------------------

const MAX_PARTS = 8;
const dist = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]));

/** Matches the colours of an SVG to the box's filaments, each to a different one while they last. */
export function partsFor(art: Artwork, colors: string[]): SvgPart[] {
  const mine = colors.map((c) => hexToRgb(c).map((v) => v * 255));
  const used = new Set<number>();
  const parts = art.colours.slice(0, MAX_PARTS).map(({ rgb }, i) => {
    const near = mine.map((c, level) => ({ level, d: dist(c, rgb) })).sort((a, b) => a.d - b.d);
    // the main colour may not vanish into the box colour
    const { level } = near.find((q) => !used.has(q.level) && (i || q.level)) ?? near[0];
    used.add(level);
    return { color: rgbHex(rgb), level };
  });
  return art.bg ? [...parts, { color: rgbHex(art.bg), level: -1 }] : parts;
}

const slots = new Map<string, number[]>();
/** The colour numbers a sticker is drawn with. */
function slotsOf(art: string) {
  let s = slots.get(art);
  if (!s) {
    const seen = new Set<number>();
    const c = document.createElement("canvas").getContext("2d")!;
    STICKERS[art].draw(c, 10, (k) => { seen.add(k); return 0; }, 1);
    slots.set(art, (s = [...seen].sort()));
  }
  return s;
}

/** The separate colours of an item, or none if it has just one. */
export function coloursOf(it: Item): { color?: string; level: number }[] {
  if (it.kind === "svg") return it.parts;
  if (it.kind === "text" || hasOwnColour(it)) return [];
  return slotsOf(it.art).map((k) => ({ level: it.map?.[k] ?? k }));
}
export function recolour(it: Item, i: number, level: number): ItemPatch {
  if (it.kind === "svg") return { parts: it.parts.map((p, k) => (k === i ? { ...p, level } : p)) };
  if (it.kind !== "sticker") return { level };
  const map = [0, 1, 2, 3].map((k) => it.map?.[k] ?? k);
  map[slotsOf(it.art)[i]] = level;
  return { map };
}
/** Applies a change of colour numbers to everything in an item. */
export function mapLevels<T extends Item>(it: T, f: (level: number) => number): T {
  const g = (l: number) => (l < 0 ? l : f(l));
  return { ...it, level: g(it.level), ...(it.kind === "sticker" && it.map ? { map: it.map.map(g) } : {}), ...(it.kind === "svg" ? { parts: it.parts.map((p) => ({ ...p, level: g(p.level) })) } : {}) };
}
