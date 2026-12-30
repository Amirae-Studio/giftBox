// Relief as straight extrusions.
//
// A panel's artwork is an image of colour levels (0 = box, 1..3 = layers).
// For each level k the region "level >= k" is traced as smooth outlines and
// extruded straight up: vertical walls, flat top. Level k sits on level k-1,
// so the result is a stack of slabs, each printed in one filament.

import earcut from "earcut";
import type { Levels, Panel, Vec2 } from "./types";

type Ring = Vec2[];
interface Poly { outer: Ring; holes: Ring[] }
interface Field { f: Float32Array; PW: number; PH: number }
interface Out { pos: number[]; idx: number[]; lv: number[] }

// ---- 1. smooth field for one level --------------------------------------------

// Coverage of "level >= k" (0..1 per pixel; in-between values at anti-aliased
// edges place the outline with sub-pixel accuracy), lightly blurred, then framed
// with zeros so outlines close at the panel edge.
function levelField(value: Float32Array, W: number, H: number, k: number): Field | null {
  const a = new Float32Array(W * H), b = new Float32Array(W * H);
  let any = false;
  for (let i = 0; i < W * H; i++) {
    const c = value[i] - (k - 1);
    if (c > 0) { a[i] = c > 1 ? 1 : c; if (c > 0.5) any = true; }
  }
  if (!any) return null;
  const pass = (src: Float32Array, dst: Float32Array, step: number, n: number, lines: number) => {
    for (let l = 0; l < lines; l++) {
      const o = step === 1 ? l * W : l;
      for (let i = 0; i < n; i++) {
        const p = src[o + Math.max(0, i - 1) * step], c = src[o + i * step], q = src[o + Math.min(n - 1, i + 1) * step];
        dst[o + i * step] = (p + 2 * c + q) / 4;
      }
    }
  };
  pass(a, b, 1, W, H); pass(b, a, W, H, W);
  const PW = W + 2, PH = H + 2;
  const f = new Float32Array(PW * PH);
  for (let y = 0; y < H; y++) f.set(a.subarray(y * W, y * W + W), (y + 1) * PW + 1);
  return { f, PW, PH };
}

// ---- 2. marching squares ----------------------------------------------------------

// Closed outlines of f > 0.5, in field-node coordinates. Every outline keeps the
// inside on the same side, so rings link up without ambiguity.
function traceRings({ f, PW, PH }: Field): Ring[] {
  const iso = 0.5;
  const next = new Map<number, { to: number; p: Vec2; used?: boolean }>(); // start edge key -> end edge key and start point
  const pt = (edge: number, x: number, y: number): [number, number, number] => {
    // crossing point on one of the cell's four edges (0 top, 1 right, 2 bottom, 3 left)
    const tl = f[y * PW + x], tr = f[y * PW + x + 1], br = f[(y + 1) * PW + x + 1], bl = f[(y + 1) * PW + x];
    const t = (a: number, b: number) => (iso - a) / (b - a);
    if (edge === 0) return [x + t(tl, tr), y, 2 * (y * PW + x)];
    if (edge === 1) return [x + 1, y + t(tr, br), 2 * (y * PW + x + 1) + 1];
    if (edge === 2) return [x + t(bl, br), y + 1, 2 * ((y + 1) * PW + x)];
    return [x, y + t(tl, bl), 2 * (y * PW + x) + 1];
  };
  const corner = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const seg = (x: number, y: number, e0: number, e1: number, c: number, inside: boolean) => {
    let p = pt(e0, x, y), q = pt(e1, x, y);
    const cx = x + corner[c][0], cy = y + corner[c][1];
    const s = (q[0] - p[0]) * (cy - p[1]) - (q[1] - p[1]) * (cx - p[0]);
    if ((inside && s < 0) || (!inside && s > 0)) [p, q] = [q, p];
    next.set(p[2], { to: q[2], p: [p[0], p[1]] });
  };
  for (let y = 0; y < PH - 1; y++) {
    for (let x = 0; x < PW - 1; x++) {
      const tl = f[y * PW + x] > iso, tr = f[y * PW + x + 1] > iso, br = f[(y + 1) * PW + x + 1] > iso, bl = f[(y + 1) * PW + x] > iso;
      const m = (tl ? 1 : 0) | (tr ? 2 : 0) | (br ? 4 : 0) | (bl ? 8 : 0);
      if (m === 0 || m === 15) continue;
      switch (m) {
        case 1: seg(x, y, 3, 0, 0, true); break;
        case 2: seg(x, y, 0, 1, 1, true); break;
        case 4: seg(x, y, 1, 2, 2, true); break;
        case 8: seg(x, y, 2, 3, 3, true); break;
        case 3: seg(x, y, 3, 1, 0, true); break;
        case 6: seg(x, y, 0, 2, 1, true); break;
        case 12: seg(x, y, 1, 3, 2, true); break;
        case 9: seg(x, y, 0, 2, 0, true); break;
        case 14: seg(x, y, 3, 0, 0, false); break;
        case 13: seg(x, y, 0, 1, 1, false); break;
        case 11: seg(x, y, 1, 2, 2, false); break;
        case 7: seg(x, y, 2, 3, 3, false); break;
        default: { // 5 and 10: two diagonal corners; the cell centre decides how they join
          const mid = (f[y * PW + x] + f[y * PW + x + 1] + f[(y + 1) * PW + x + 1] + f[(y + 1) * PW + x]) / 4 > iso;
          if (m === 5) {
            if (mid) { seg(x, y, 0, 1, 1, false); seg(x, y, 2, 3, 3, false); } else { seg(x, y, 3, 0, 0, true); seg(x, y, 1, 2, 2, true); }
          } else if (mid) { seg(x, y, 3, 0, 0, false); seg(x, y, 1, 2, 2, false); } else { seg(x, y, 0, 1, 1, true); seg(x, y, 2, 3, 3, true); }
        }
      }
    }
  }
  const rings: Ring[] = [];
  for (const start of next.keys()) {
    let cur = start, e = next.get(cur);
    if (!e || e.used) continue;
    const ring: Ring = [];
    while (e && !e.used) { e.used = true; ring.push(e.p); cur = e.to; e = next.get(cur); }
    if (cur === start && ring.length >= 3) rings.push(ring);
  }
  return rings;
}

// ---- 3. tidy outlines -----------------------------------------------------------------

// Evens out the pixel-scale ripple left by the grid the art is sampled on.
// Points on the panel border stay put, so edges cut by the panel remain straight.
function smooth(ring: Ring, pinned: boolean[], passes = 3): Ring {
  const n = ring.length;
  if (n < 6) return ring;
  let cur = ring;
  for (let p = 0; p < passes; p++) {
    const nxt: Ring = new Array(n);
    for (let i = 0; i < n; i++) {
      if (pinned[i]) { nxt[i] = cur[i]; continue; }
      const a = cur[(i + n - 1) % n], b = cur[i], c = cur[(i + 1) % n];
      nxt[i] = [(a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4];
    }
    cur = nxt;
  }
  return cur;
}

// Douglas-Peucker on a closed ring: drops points that sit on a straight run.
function simplify(ring: Ring, tol: number): Ring {
  const n = ring.length;
  if (n < 8) return ring;
  let far = 0, fd = -1;
  for (let i = 1; i < n; i++) { const d = (ring[i][0] - ring[0][0]) ** 2 + (ring[i][1] - ring[0][1]) ** 2; if (d > fd) { fd = d; far = i; } }
  const keep = new Uint8Array(n);
  keep[0] = keep[far] = 1;
  const stack: Vec2[] = [[0, far], [far, n]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const A = ring[a], B = ring[b % n];
    const dx = B[0] - A[0], dy = B[1] - A[1], len = Math.hypot(dx, dy) || 1e-9;
    let worst = -1, wd = tol;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((ring[i][0] - A[0]) * dy - (ring[i][1] - A[1]) * dx) / len;
      if (d > wd) { wd = d; worst = i; }
    }
    if (worst > 0) { keep[worst] = 1; stack.push([a, worst], [worst, b]); }
  }
  const out: Ring = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(ring[i]);
  return out;
}

const area = (r: Ring) => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return s / 2; };

function inside(p: Vec2, r: Ring) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  }
  return c;
}

// Outer rings with their holes: [{ outer, holes: [] }]. Outer rings run
// counter-clockwise (seen from above), holes clockwise.
function nest(rings: Ring[]): Poly[] {
  interface Entry { r: Ring; a: number; box: number[]; depth: number; poly: Poly | null }
  const items = rings.map((r): Entry => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return { r, a: area(r), box: [x0, y0, x1, y1], depth: 0, poly: null };
  }).sort((p, q) => Math.abs(q.a) - Math.abs(p.a));
  const polys: Poly[] = [];
  items.forEach((it, i) => {
    // parent = smallest larger ring that contains this one
    let parent: Entry | null = null;
    for (let j = i - 1; j >= 0; j--) {
      const o = items[j], b = o.box, p = it.r[0];
      if (p[0] < b[0] || p[0] > b[2] || p[1] < b[1] || p[1] > b[3]) continue;
      if (inside(p, o.r)) { parent = o; break; }
    }
    it.depth = parent ? parent.depth + 1 : 0;
    const ccw = it.a > 0;
    if (it.depth % 2 === 0) {
      it.poly = { outer: ccw ? it.r : it.r.slice().reverse(), holes: [] };
      polys.push(it.poly);
    } else {
      it.poly = parent!.poly!;
      it.poly.holes.push(ccw ? it.r.slice().reverse() : it.r);
    }
  });
  return polys;
}

// ---- 4. extrude ---------------------------------------------------------------------

function addPrism(out: Out, poly: Poly, z0: number, z1: number, level: number) {
  const rings = [poly.outer, ...poly.holes];
  const flat: number[] = [], holeIdx: number[] = [];
  for (const r of rings) { if (flat.length) holeIdx.push(flat.length / 2); for (const p of r) flat.push(p[0], p[1]); }
  const tris = earcut(flat, holeIdx);
  if (!tris.length) return;
  const n = flat.length / 2, base = out.pos.length / 3;
  for (let i = 0; i < n; i++) out.pos.push(flat[i * 2], flat[i * 2 + 1], z1); // top ring vertices
  for (let i = 0; i < n; i++) out.pos.push(flat[i * 2], flat[i * 2 + 1], z0); // bottom ring vertices
  for (let i = 0; i < 2 * n; i++) out.lv.push(level);
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i];
    let b = tris[i + 1], c = tris[i + 2];
    const s = (flat[b * 2] - flat[a * 2]) * (flat[c * 2 + 1] - flat[a * 2 + 1]) - (flat[b * 2 + 1] - flat[a * 2 + 1]) * (flat[c * 2] - flat[a * 2]);
    if (s < 0) [b, c] = [c, b]; // counter-clockwise = facing up
    out.idx.push(base + a, base + b, base + c); // top cap
    out.idx.push(base + n + a, base + n + c, base + n + b); // bottom cap, facing down
  }
  let start = 0;
  for (const r of rings) { // vertical walls
    for (let i = 0; i < r.length; i++) {
      const a = base + start + i, b = base + start + ((i + 1) % r.length);
      out.idx.push(a, a + n, b + n, a, b + n, b);
    }
    start += r.length;
  }
}

/**
 * panel:  { O, R, U, w, h, plinthFrom? }  (flat mm; R x U = +Z)
 * art:    { value: Float32Array, width, height }  colour level per pixel (0..n-1, fractional
 *         at anti-aliased edges), row 0 at the top
 * opts:   { tops: [z of the top of level 0..n-1], artZ, minArea? }
 * Returns { pos: Float32Array, idx: Uint32Array, lv: Uint8Array (level per vertex) }.
 */
export function buildExtrusion(panel: Panel, art: Levels, opts: { tops: number[]; artZ: number; minArea?: number }) {
  const { value, width: W, height: H } = art;
  const { tops, artZ } = opts;
  const ppm = W / panel.w;
  const tol = 0.25 / ppm + 0.004, minArea = opts.minArea ?? 0.06;
  const [Ox, Oy] = panel.O, [Rx, Ry] = panel.R, [Ux, Uy] = panel.U;
  const toFlat = ([X, Y]: Vec2): Vec2 => { // field node -> flat mm (node X sits at pixel centre X - 0.5)
    const u = Math.min(panel.w, Math.max(0, (X - 0.5) * (panel.w / W)));
    const v = panel.h - Math.min(panel.h, Math.max(0, (Y - 0.5) * (panel.h / H)));
    return [Ox + u * Rx + v * Ux, Oy + u * Ry + v * Uy];
  };
  const out: Out = { pos: [], idx: [], lv: [] };

  if (panel.plinthFrom != null) { // floor: a plain plinth lifts the art to the common art base
    const c = ([[0.5, H + 0.5], [W + 0.5, H + 0.5], [W + 0.5, 0.5], [0.5, 0.5]] as Ring).map(toFlat);
    addPrism(out, { outer: area(c) > 0 ? c : c.reverse(), holes: [] }, panel.plinthFrom, artZ, 0);
  }
  for (let k = 1; k < tops.length; k++) {
    const field = levelField(value, W, H, k);
    if (!field) break; // nothing at this level, so nothing above it either
    const onBorder = ([X, Y]: Vec2) => X <= 0.5 + 1e-6 || Y <= 0.5 + 1e-6 || X >= W + 0.5 - 1e-6 || Y >= H + 0.5 - 1e-6;
    const rings = traceRings(field)
      .map((r) => simplify(smooth(r, r.map(onBorder)).map(toFlat), tol))
      .filter((r) => r.length >= 3 && Math.abs(area(r)) >= minArea);
    const z0 = k === 1 ? artZ - 0.1 : tops[k - 1] - 0.02; // sink a little into what is below
    for (const poly of nest(rings)) addPrism(out, poly, z0, tops[k], k);
  }
  return { pos: new Float32Array(out.pos), idx: new Uint32Array(out.idx), lv: new Uint8Array(out.lv) };
}
