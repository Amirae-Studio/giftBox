// The design document: defaults, reading saved ones, and small edits.

import { colourName, DESIGNS, designById, presetItems, type Design } from "./designs";
import { LAYER_HEIGHTS } from "./hueforge";
import { mapLevels } from "./items";
import { DEFAULT_DIMS, DIM_FIELDS, SHAPES } from "./shapes";
import { STICKERS } from "./stickers";
import type { Adjust, Dims, Doc, Filament, Item, PatternPart, TextItem } from "./types";

export const MAX_COLOURS = 4;
export const DETAIL = [{ v: 6, label: "Draft" }, { v: 10, label: "Normal" }, { v: 14, label: "Fine" }];
export const BANDS = [0.4, 0.6, 0.8, 1];

export function defaultDoc(): Doc {
  const d = DESIGNS[0];
  return {
    shape: "fold", dims: DEFAULT_DIMS, designId: d.id, pattern: null, colors: [...d.colors], items: presetItems(d),
    scale: 1, seed: 7, on: { lidTop: true, band: true, walls: true, bottom: false }, bandMM: 0.6, lh: 0.1, ppm: 10,
  };
}

export const newId = () => `i${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const layersPerColour = (doc: Pick<Doc, "bandMM" | "lh">) => Math.max(1, Math.round(doc.bandMM / doc.lh));
export const palette = (doc: Doc): Filament[] => doc.colors.map((color, i) => ({ name: colourName(color), color, layers: i ? layersPerColour(doc) : 0 }));

/** Switches design. Things you added or changed stay; the old design's own items go. */
export function applyDesign(doc: Doc, design: Design): Doc {
  const typed = (slot: TextItem["slot"]) => doc.items.find((it): it is TextItem => it.kind === "text" && it.slot === slot && !it.preset)?.text;
  const kept = doc.items.filter((it) => !it.preset && !(it.kind === "text" && it.slot));
  const items = presetItems(design).map((it) => {
    const text = it.kind === "text" && it.slot ? typed(it.slot) : undefined;
    return it.kind === "text" && text !== undefined ? { ...it, text, preset: false } : it;
  });
  const top = design.colors.length - 1;
  return { ...doc, designId: design.id, pattern: null, colors: [...design.colors], items: [...items, ...kept.map((it) => mapLevels(it, (l) => Math.min(l, top)))] };
}

/** The words of a design, taken from its largest text. Used in file names. */
export const mainText = (doc: Doc) => doc.items.find((it): it is TextItem => it.kind === "text" && it.slot === "big")?.text ?? doc.items.find((it): it is TextItem => it.kind === "text" && it.text !== "?")?.text ?? "";

// ---- reading saved designs ---------------------------------------------------------

const HEX = /^#[0-9a-f]{6}$/i;
type Loose = Record<string, unknown>;
const obj = (v: unknown): Loose => (v && typeof v === "object" ? (v as Loose) : {});
const num = (v: unknown, fallback: number, lo = -1e4, hi = 1e4) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);

export function readAdjust(v: unknown): Adjust {
  const a = obj(v);
  return { scale: num(a.scale, 1, 0.8, 1.25), dx: num(a.dx, 0, -20, 20), dy: num(a.dy, 0, -20, 20) };
}
function readPart(v: unknown): PatternPart | undefined {
  const p = obj(v);
  return typeof p.svg === "string" ? { name: str(p.name, "pattern.svg"), svg: p.svg, adjust: readAdjust(p.adjust) } : undefined;
}
function readItem(v: unknown): Item | null {
  const o = obj(v);
  const base = { id: str(o.id) || newId(), face: str(o.face, "lidTop"), x: num(o.x, 30), y: num(o.y, 30), rot: num(o.rot, 0), level: num(o.level, 1, 0, MAX_COLOURS - 1), preset: o.preset === true };
  const size = num(o.size, 12, 1, 200);
  if (o.kind === "text") {
    return {
      ...base, kind: "text", text: str(o.text).slice(0, 200), font: str(o.font, "fredoka"), size, maxW: num(o.maxW, 60, 1, 1000), lines: o.lines === 2 ? 2 : 1,
      align: o.align === "left" || o.align === "right" ? o.align : "center", halo: num(o.halo, 0, 0, 10), slot: o.slot === "big" || o.slot === "small" ? o.slot : undefined,
    };
  }
  if (o.kind === "sticker" && str(o.art) in STICKERS) {
    return { ...base, kind: "sticker", art: str(o.art), size, ...(Array.isArray(o.map) ? { map: [0, 1, 2, 3].map((k) => num((o.map as unknown[])[k], k, 0, MAX_COLOURS - 1)) } : {}) };
  }
  if (o.kind === "svg" && typeof o.svg === "string" && Array.isArray(o.parts)) {
    const parts = o.parts.map(obj).filter((p) => HEX.test(str(p.color))).map((p) => ({ color: str(p.color), level: num(p.level, 1, -1, MAX_COLOURS - 1) }));
    if (parts.length) return { ...base, kind: "svg", name: str(o.name, "SVG").slice(0, 80), svg: o.svg, parts, size, ratio: num(o.ratio, 1, 0.02, 50) };
  }
  return null;
}

/** Turns anything read from a file or the browser into a valid design, or throws. */
export function readDoc(v: unknown): Doc {
  const o = obj(v), d = defaultDoc();
  if (!Array.isArray(o.colors) || !Array.isArray(o.items)) throw new Error("This file isn't a Giftbox Studio project.");
  const colors = o.colors.filter((c): c is string => typeof c === "string" && HEX.test(c)).slice(0, MAX_COLOURS);
  const dims = obj(o.dims), on = obj(o.on), p = obj(o.pattern);
  const base = readPart(p.base), lid = readPart(p.lid);
  const flag = (k: keyof Doc["on"]) => (typeof on[k] === "boolean" ? (on[k] as boolean) : d.on[k]);
  return {
    shape: SHAPES.find((s) => s.id === o.shape)?.id ?? "fold",
    dims: Object.fromEntries(Object.entries(DIM_FIELDS).map(([k, f]) => [k, num(dims[k], DEFAULT_DIMS[k as keyof Dims], f.min, f.max)])) as unknown as Dims,
    designId: designById(str(o.designId)).id,
    pattern: base || lid ? { id: typeof p.id === "string" ? p.id : null, name: str(p.name, "Your pattern"), base, lid } : null,
    colors: colors.length > 1 ? colors : d.colors,
    items: o.items.map(readItem).filter((it) => it !== null),
    scale: num(o.scale, 1, 0.5, 2), seed: num(o.seed, 7, 0, 1e9),
    on: { lidTop: flag("lidTop"), band: flag("band"), walls: flag("walls"), bottom: flag("bottom") },
    bandMM: BANDS.includes(o.bandMM as number) ? (o.bandMM as number) : d.bandMM,
    lh: LAYER_HEIGHTS.includes(o.lh as number) ? (o.lh as number) : d.lh,
    ppm: DETAIL.some((q) => q.v === o.ppm) ? (o.ppm as number) : d.ppm,
  };
}
