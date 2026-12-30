// From a design to geometry: lays out the nets, draws every face as a picture of
// colour numbers, and extrudes it. Faces that haven't changed are reused, which is
// what makes dragging feel live.

import { rng, type Ctx } from "./art";
import { FOLD, foldNet, LID_INNER, netSize } from "./box";
import { designById, type Design } from "./designs";
import { palette } from "./doc";
import { buildExtrusion } from "./extrude";
import { loadFont } from "./fonts";
import { parseSTL } from "./geometry";
import { bands, gridBase } from "./hueforge";
import { cornersOf, drawItem } from "./items";
import { shapeNet } from "./shapes";
import { facesBox, makeThumb, mergeColours, rasterLevels, readPattern, samplePanel, type Artwork, type NetInfo, type Raster } from "./upload";
import type { Doc, Face, Item, Levels, Net, NetId, OpenPattern, Relief } from "./types";

export interface Model {
  key: string;
  nets: Record<NetId, Net>;
  /** How much wider the lid is than the original, in mm. */
  growth: number;
}
interface Assets { arts: Map<string, Artwork>; rasters: Partial<Record<NetId, Raster>> }

const NET_IDS: NetId[] = ["lid", "base"];
export const allFaces = (m: Model): Face[] => NET_IDS.flatMap((id) => m.nets[id].faces);

function hashSeed(...parts: (string | number)[]) {
  let h = 2166136261;
  for (const c of parts.join("|")) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}

let canvas: HTMLCanvasElement | null = null;

/** Draws a face as colour numbers: 0 = box colour, 1.. = layers, fractions at soft edges. */
function drawFace(face: Face, o: { design: Design; items: Item[]; colors: string[]; scale: number; seed: number; ppm: number; arts: Assets["arts"]; under?: (ctx: Ctx) => void }): Levels {
  const { ppm } = o, n = o.colors.length;
  const W = Math.round(face.w * ppm), H = Math.round(face.h * ppm);
  const cv = (canvas ??= document.createElement("canvas"));
  cv.width = W; cv.height = H; // also clears it
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  const lv = (k: number) => Math.max(0, Math.min(n - 1, k)) / (n - 1);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  if (o.under) o.under(ctx);
  else {
    ctx.save();
    ctx.scale(ppm * face.bg, ppm * face.bg);
    o.design.background(ctx, face.w / face.bg, face.h / face.bg, {
      lv, s: o.scale, surface: face.surface, strip: face.strip,
      r: rng(hashSeed(o.seed, o.design.id, face.surface)), rFace: rng(hashSeed(o.seed, o.design.id, face.id)),
    });
    ctx.restore();
  }
  const { s, ox, oy } = face.unit;
  ctx.save();
  ctx.setTransform(ppm * s, 0, 0, ppm * s, ppm * ox, ppm * oy);
  for (const it of o.items) if (it.face === face.id) drawItem(ctx, it, lv, o.arts);
  ctx.restore();
  if (face.clip) { // black out what falls outside a round top
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    face.clip.forEach(([x, y], i) => (i ? ctx.lineTo(x * ppm, y * ppm) : ctx.moveTo(x * ppm, y * ppm)));
    ctx.closePath();
    ctx.fillStyle = "#000";
    ctx.fill("evenodd");
  }
  const px = ctx.getImageData(0, 0, W, H).data;
  const value = new Float32Array(W * H);
  for (let i = 0; i < value.length; i++) value[i] = (px[i * 4] / 255) * (n - 1);
  return { value, width: W, height: H };
}

export class Builder {
  private raw!: Record<NetId, Float64Array>;
  private info!: Record<NetId, NetInfo>;
  private model: Model | null = null;
  private art = new Map<string, Promise<Artwork>>();
  private rasters = new Map<string, Raster>();
  private fonts = new Map<string, Promise<void>>();
  /** What each face currently looks like. */
  private faces = new Map<string, { sig: string; reliefs: Relief[] }>();

  async load() {
    const [base, lid] = await Promise.all((["base", "lid"] as const).map(async (id) => {
      const res = await fetch(FOLD[id].file);
      if (!res.ok) throw new Error(`Could not load the ${FOLD[id].name.toLowerCase()} model.`);
      return parseSTL(await res.arrayBuffer(), FOLD[id].off);
    }));
    this.raw = { base, lid };
    const measure = (id: NetId): NetInfo => {
      const [w, h] = netSize(this.raw[id]);
      return { w, h, faces: facesBox(FOLD[id], foldNet(id, this.raw[id]).partTris) };
    };
    this.info = { base: measure("base"), lid: measure("lid") };
  }

  readArt(name: string, svg: string) {
    let p = this.art.get(svg);
    if (!p) { p = readPattern(name, svg); this.art.set(svg, p); p.catch(() => this.art.delete(svg)); }
    return p;
  }

  /** The nets for this box. The lid grows with the relief on the walls, so it still slides on. */
  layout(doc: Doc): Model {
    const relief = doc.on.walls ? bands(palette(doc)).N * doc.lh : 0;
    const key = JSON.stringify([doc.shape, doc.shape === "fold" ? 0 : doc.dims, +relief.toFixed(3), doc.shape === "fold" ? 0 : doc.lh]);
    if (this.model?.key === key) return this.model;
    if (doc.shape === "fold") {
      const f = +(1 + (2 * relief) / LID_INNER).toFixed(4);
      this.model = { key, nets: { base: foldNet("base", this.raw.base), lid: foldNet("lid", this.raw.lid, f) }, growth: (f - 1) * LID_INNER };
    } else {
      const reach = gridBase(2, doc.lh) + relief;
      const pattern = (id: NetId) => ({ size: [this.info[id].w, this.info[id].h] as [number, number], faces: this.info[id].faces });
      this.model = { key, nets: { base: shapeNet("base", doc, reach, pattern("base")), lid: shapeNet("lid", doc, reach, pattern("lid")) }, growth: 0 };
    }
    return this.model;
  }

  /** Loads the fonts, SVGs and pattern files a design uses. */
  private async assets(doc: Doc): Promise<Assets> {
    const jobs: Promise<unknown>[] = [];
    const arts: Assets["arts"] = new Map();
    for (const it of doc.items) {
      if (it.kind === "text") {
        const key = `${it.font}|${[...new Set(it.text)].sort().join("")}`;
        let p = this.fonts.get(key);
        if (!p) { p = loadFont(it.font, it.text); this.fonts.set(key, p); }
        jobs.push(p);
      } else if (it.kind === "svg") {
        jobs.push(this.readArt(it.name, it.svg).then((a) => arts.set(it.svg, a), () => {}));
      }
    }
    await Promise.all(jobs);
    return { arts, rasters: doc.pattern ? await this.patternRasters(doc.pattern) : {} };
  }

  async patternRasters(pattern: OpenPattern) {
    const out: Assets["rasters"] = {};
    const parts = (["base", "lid"] as const).flatMap((id) => (pattern[id] ? [{ id, part: pattern[id] }] : []));
    const arts = await Promise.all(parts.map(({ part }) => this.readArt(part.name, part.svg)));
    const { source } = mergeColours(arts, "#ffffff");
    parts.forEach(({ id, part }, i) => {
      const key = JSON.stringify([id, part.adjust, source, part.svg]);
      let r = this.rasters.get(key);
      if (!r) {
        if (this.rasters.size > 7) this.rasters.delete(this.rasters.keys().next().value!);
        this.rasters.set(key, (r = rasterLevels(arts[i], part.adjust, this.info[id], source)));
      }
      out[id] = r;
    });
    return out;
  }
  /** Is anything drawn on the bottom of the box? */
  async paintsFloor(pattern: OpenPattern, n: number) {
    const { base } = await this.patternRasters(pattern);
    const p = FOLD.base.panels.find((q) => q.id === "bottom")!;
    return !!base && samplePanel({ ...p, face: p.id, faceX: 0 }, base, n, 2, (x, y) => [x, y]).used > 20;
  }
  /** What a pattern's thumbnail shows: the lid top, or every face of the box. */
  private patternArea = (id: NetId) => {
    if (id === "base") return this.info.base.faces;
    const p = FOLD.lid.panels[0];
    return { x0: p.O[0], y0: p.O[1], x1: p.O[0] + p.w, y1: p.O[1] + p.h };
  };

  async patternThumb(pattern: OpenPattern, colors: string[]) {
    const id: NetId = pattern.lid ? "lid" : "base";
    return makeThumb((await this.patternRasters(pattern))[id]!, colors, this.patternArea(id));
  }

  private signature(face: Face, doc: Doc, model: Model, ppm: number) {
    const items = doc.items.filter((it) => it.face === face.id);
    const part = doc.pattern?.[face.net];
    return JSON.stringify([
      model.key, ppm, doc.lh, doc.bandMM, doc.colors.length, items,
      part ? [part.svg.length, part.svg.slice(0, 4000), part.adjust, doc.pattern?.id, doc.pattern?.name] : [doc.designId, doc.scale, doc.seed],
    ]);
  }

  private relief(face: Face, doc: Doc, model: Model, assets: Assets, ppm: number): Relief[] {
    const net = model.nets[face.net], n = doc.colors.length;
    const panels = net.panels.filter((p) => p.face === face.id);
    const raster = assets.rasters[face.net];
    const art = drawFace(face, {
      design: designById(doc.designId), items: doc.items, colors: doc.colors, scale: doc.scale, seed: doc.seed, ppm, arts: assets.arts,
      under: raster && ((ctx) => {
        for (const p of panels) {
          const t = samplePanel(p, raster, n, ppm, net.toPattern);
          const id = ctx.createImageData(t.width, t.height);
          for (let i = 0; i < t.data.length; i++) { id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = Math.round(t.data[i] * 255); id.data[i * 4 + 3] = 255; }
          ctx.putImageData(id, Math.round(p.faceX * ppm), 0);
        }
      }),
    });
    const zBase = gridBase(net.artZ, doc.lh);
    const tops = bands(palette(doc)).C.map((c) => +(zBase + c * doc.lh).toFixed(4));
    return panels.flatMap((panel) => {
      let img = art;
      if (panels.length > 1) { // cut this wall's part out of the face
        const x0 = Math.round(panel.faceX * ppm), W = Math.min(art.width - x0, Math.round(panel.w * ppm));
        const value = new Float32Array(W * art.height);
        for (let y = 0; y < art.height; y++) value.set(art.value.subarray(y * art.width + x0, y * art.width + x0 + W), y * W);
        img = { value, width: W, height: art.height };
      }
      const r = buildExtrusion(panel, img, { tops, artZ: net.artZ });
      return r.idx.length ? [{ ...r, net: face.net, part: panel.part, panel: panel.id, label: face.label }] : [];
    });
  }

  /**
   * Brings the box up to date. `show` is called for the nets and then for each changed
   * face; `stale` lets a newer build take over. Faces in `draft` are traced coarsely.
   */
  async update(doc: Doc, show: { model: (m: Model) => void; face: (id: string, r: Relief[]) => void }, stale: () => boolean, draft?: Set<string>) {
    const assets = await this.assets(doc);
    if (stale()) return false;
    const model = this.layout(doc);
    show.model(model);
    let t = performance.now();
    for (const face of allFaces(model)) {
      const ppm = draft?.has(face.id) ? 5 : doc.ppm;
      const sig = doc.on[face.surface] ? this.signature(face, doc, model, ppm) : "off";
      if (this.faces.get(face.id)?.sig === sig) continue;
      if (performance.now() - t > 30) { // let the page breathe between faces
        await new Promise((r) => setTimeout(r));
        if (stale()) return false;
        t = performance.now();
      }
      const reliefs = sig === "off" ? [] : this.relief(face, doc, model, assets, ppm);
      this.faces.set(face.id, { sig, reliefs });
      show.face(face.id, reliefs);
    }
    return true;
  }

  /** Every piece of raised colour on the box as it stands. */
  reliefs(): Relief[] {
    return this.model ? allFaces(this.model).flatMap((f) => this.faces.get(f.id)?.reliefs ?? []) : [];
  }
  forget() { this.faces.clear(); }
}

// ---- previews ----------------------------------------------------------------------

/** Small picture of a design's lid in its own colours. */
export async function drawDesignThumb(cv: HTMLCanvasElement, design: Design, items: Item[]) {
  await Promise.all(items.map((it) => (it.kind === "text" && it.face === "lidTop" ? loadFont(it.font, it.text) : null)));
  const p = FOLD.lid.panels[0];
  const face: Face = { id: "lidTop", label: "", net: "lid", surface: "lidTop", w: p.w, h: p.h, bg: 1, unit: { s: 1, ox: 0, oy: 0 } };
  const art = drawFace(face, { design, items, colors: design.colors, scale: 1, seed: 3, ppm: 240 / p.w, arts: new Map() });
  paintLevels(cv, art, design.colors);
}

export function paintLevels(cv: HTMLCanvasElement, art: Levels, colors: string[]) {
  cv.width = art.width; cv.height = art.height;
  const ctx = cv.getContext("2d")!;
  const id = ctx.createImageData(art.width, art.height);
  const cols = colors.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  for (let i = 0; i < art.value.length; i++) {
    const v = art.value[i], k = Math.min(cols.length - 1, Math.floor(v)), f = v - k;
    const a = cols[k], b = cols[Math.min(cols.length - 1, k + 1)];
    for (let j = 0; j < 3; j++) id.data[i * 4 + j] = a[j] + (b[j] - a[j]) * f;
    id.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(id, 0, 0);
}

/** Picture of one item on the box colour, for the sticker picker. */
export function drawItemThumb(cv: HTMLCanvasElement, item: Item, colors: string[]) {
  const { corners } = cornersOf(item);
  const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, side = Math.max(w, h) * 1.24;
  const face: Face = { id: item.face, label: "", net: "lid", surface: "lidTop", w: side, h: side, bg: 1, unit: { s: 1, ox: (side - w) / 2 - x0, oy: (side - h) / 2 - y0 } };
  paintLevels(cv, drawFace(face, { design: designById("plain"), items: [item], colors, scale: 1, seed: 1, ppm: 144 / side, arts: new Map() }), colors);
}
