// Boxes made from sizes instead of the STLs: cube, cuboid, cylinder, hexagon,
// round tin and a custom prism. Each is a flat net like the fold-flat box (a
// floor, hinged walls and glue tabs), so it folds, prints and takes art the same way.

import { netSize, UNIT } from "./box";
import type { Dims, Doc, Face, Net, NetId, Panel, Part, ShapeId, Vec2 } from "./types";

export const SHAPES: { id: ShapeId; name: string; uses: (keyof Dims)[] }[] = [
  { id: "fold", name: "Classic", uses: [] },
  { id: "cube", name: "Cube", uses: ["s"] },
  { id: "cuboid", name: "Cuboid", uses: ["w", "d", "h"] },
  { id: "cylinder", name: "Cylinder", uses: ["w", "h"] },
  { id: "hex", name: "Hexagon", uses: ["w", "h"] },
  { id: "round", name: "Round tin", uses: ["w", "h"] },
  { id: "custom", name: "Custom", uses: ["w", "h", "n"] },
];
export const DIM_FIELDS: Record<keyof Dims, { label: string; min: number; max: number; unit: string }> = {
  s: { label: "Side", min: 40, max: 180, unit: "mm" },
  w: { label: "Width", min: 40, max: 180, unit: "mm" },
  d: { label: "Depth", min: 40, max: 180, unit: "mm" },
  h: { label: "Height", min: 20, max: 180, unit: "mm" },
  n: { label: "Sides", min: 3, max: 12, unit: "" },
};
export const DEFAULT_DIMS: Dims = { s: 75, w: 80, d: 60, h: 60, n: 5 };

const GAP = 1.2; // hinge strip between the floor and a wall
const HINGE = 0.4; // its thickness
const EDGE = 0.5; // art stays this far from the fold and the rim

type SizedDoc = Pick<Doc, "shape" | "dims">;

export function boxSize({ shape, dims }: SizedDoc) {
  if (shape === "fold") return { w: 79.1, d: 79.1, h: 75.8 };
  if (shape === "cube") return { w: dims.s, d: dims.s, h: dims.s };
  return { w: dims.w, d: shape === "cuboid" ? dims.d : dims.w, h: shape === "round" ? dims.h / 2 : dims.h };
}

const isRect = (shape: ShapeId) => shape === "cube" || shape === "cuboid";
const sides = ({ shape, dims }: SizedDoc) => (isRect(shape) ? 4 : shape === "hex" ? 6 : shape === "custom" ? dims.n : 12);

/** Floor outline moved out by `off`, anticlockwise, with the front wall centred on -y. */
function outline(doc: SizedDoc, off: number): Vec2[] {
  const { w, d } = boxSize(doc);
  if (isRect(doc.shape)) {
    const x = w / 2 + off, y = d / 2 + off;
    return [[-x, -y], [x, -y], [x, y], [-x, y]];
  }
  const n = sides(doc), step = (2 * Math.PI) / n;
  const r = w / 2 + off / Math.cos(Math.PI / n);
  const start = -Math.PI / 2 - (Math.floor(n / 8) + 0.5) * step;
  return Array.from({ length: n }, (_, i) => [r * Math.cos(start + step * i), r * Math.sin(start + step * i)]);
}

/** Straight prism over a convex, anticlockwise outline. */
function prism(out: number[], ring: Vec2[], z0: number, z1: number) {
  const n = ring.length;
  for (let i = 1; i < n - 1; i++) {
    out.push(...ring[0], z1, ...ring[i], z1, ...ring[i + 1], z1);
    out.push(...ring[0], z0, ...ring[i + 1], z0, ...ring[i], z0);
  }
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    out.push(...a, z0, ...b, z0, ...b, z1, ...a, z0, ...b, z1, ...a, z1);
  }
}

// Names of the faces round the box, starting at the front and going to the viewer's right.
function faceNames(count: number): [string, string][] {
  const back = Math.round(count / 2);
  return Array.from({ length: count }, (_, k) =>
    k === 0 ? ["front", "Front"] : k === 1 ? ["right", "Right"] : k === back ? ["back", "Back"] : k === count - 1 ? ["left", "Left"] : [`side${k + 1}`, `Side ${k + 1}`]);
}

/** reach: how far the box walls and their colour stand out from the floor outline. */
export function shapeNet(id: NetId, doc: SizedDoc, reach: number, pattern: { size: Vec2; faces: { x0: number; y0: number; x1: number; y1: number } }): Net {
  const isLid = id === "lid";
  const boxH = boxSize(doc).h;
  const lidH = Math.min(17, boxH * 0.3);
  const h = isLid ? lidH : boxH;
  const T = isLid ? 1 : 2;
  const off = isLid ? reach + 0.4 : 0;
  const ring = outline(doc, off), N = ring.length;
  const root = isLid ? "top" : "floor";
  const parts: Part[] = [{ id: root, parent: null }];
  const solids: Record<string, number[]> = { [root]: [] };
  const panels: Panel[] = [];
  const faces: Face[] = [];
  prism(solids[root], ring, 0, T);

  const edges = ring.map((a, i) => {
    const b = ring[(i + 1) % N], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { a, len, t: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] as Vec2 };
  });

  // ---- floor or lid top
  const cut = outline(doc, off - 1);
  const xs = cut.map((p) => p[0]), ys = cut.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const flat = isLid ? { id: "lidTop", label: "Lid top", unit: UNIT.lidTop } : { id: "bottom", label: "Bottom", unit: UNIT.bottom };
  const room = isRect(doc.shape) ? 1 : (doc.shape === "custom" ? Math.cos(Math.PI / N) : 1) * 0.74;
  const s = (Math.min(x1 - x0, y1 - y0) * room) / flat.unit;
  panels.push({ id: flat.id, part: root, O: [x0, y0], R: [1, 0], U: [0, 1], w: x1 - x0, h: y1 - y0, face: flat.id, faceX: 0 });
  faces.push({
    id: flat.id, label: flat.label, net: id, surface: isLid ? "lidTop" : "bottom", w: x1 - x0, h: y1 - y0, bg: 1,
    unit: { s, ox: -x0 - (flat.unit * s) / 2, oy: y1 - (flat.unit * s) / 2 },
    clip: isRect(doc.shape) ? undefined : cut.map(([x, y]) => [x - x0, y1 - y]),
  });

  // ---- walls, in the order you see them going right from the front
  const front = isRect(doc.shape) ? 0 : Math.floor(N / 8);
  const edgeAt = (o: number) => (((front + (isLid ? o : -o)) % N) + N) % N;
  const per = Math.max(1, Math.floor(N / 4)); // walls per face, so words never break over a corner of a round box
  const lead = Math.floor((per - 1) / 2);
  const around = edges.reduce((t, e) => t + e.len, 0);
  const artH = h - 2 * EDGE;
  let along = 0;
  faceNames(Math.ceil(N / per)).forEach(([name, label], k) => {
    const faceId = isLid ? `lid${name[0].toUpperCase()}${name.slice(1)}` : name;
    const count = Math.min(per, N - k * per);
    let w = 0;
    for (let j = 0; j < count; j++) {
      const e = edgeAt(k * per - lead + j), { a, len, t } = edges[e];
      const n: Vec2 = [t[1], -t[0]];
      const at = (u: number, v: number): Vec2 => [a[0] + t[0] * u + n[0] * v, a[1] + t[1] * u + n[1] * v];
      const wall = `wall${e}`, tab = `tab${e}`;
      const body: number[] = (solids[wall] = []);
      prism(solids[root], [at(0, -0.1), at(0, GAP / 2), at(len, GAP / 2), at(len, -0.1)], 0, HINGE);
      prism(body, [at(0, GAP / 2), at(0, GAP + 0.1), at(len, GAP + 0.1), at(len, GAP / 2)], 0, HINGE);
      prism(body, [at(0, GAP), at(0, GAP + h), at(len, GAP + h), at(len, GAP)], 0, T);
      parts.push({ id: wall, parent: root, axis: [at(0, GAP / 2), t], ref: at(len / 2, GAP + h / 2), angle: 90, stage: "wall" });
      // glue tab, tapered so neighbouring tabs never touch in the flat net
      const slope = Math.tan(Math.min(1.2, (2 * Math.PI) / N)) * 0.7;
      const reachAt = (v: number) => Math.min(7, v * slope);
      const lo = Math.min(3, h / 4), hi = h - lo;
      prism((solids[tab] = []), [at(len - 0.1, GAP + lo), at(len - 0.1, GAP + hi), at(len + reachAt(hi), GAP + hi), at(len + reachAt(lo), GAP + lo)], 0, HINGE);
      parts.push({ id: tab, parent: wall, axis: [at(len, GAP), n], ref: at(len + 3, GAP + h / 2), angle: 360 / N, stage: "tab" });
      // upright as seen from outside: the box's rim is up, the lid's rim is down
      panels.push({
        id: `${faceId}.${j}`, part: wall, face: faceId, faceX: w, w: len, h: artH,
        O: isLid ? at(0, GAP + h - EDGE) : at(len, GAP + EDGE),
        R: isLid ? t : [-t[0], -t[1]], U: isLid ? [-n[0], -n[1]] : n,
      });
      w += len;
    }
    // Lay items out on the part of the wall the lid leaves visible.
    const hidden = isLid ? 0 : lidH + 0.3, hiddenUnit = isLid ? 0 : UNIT.covered;
    const uw = isLid ? UNIT.lidTop : UNIT.wall, uh = isLid ? UNIT.lidBand : UNIT.wall - UNIT.covered;
    const us = Math.min(w / uw, (artH - hidden) / uh);
    faces.push({
      id: faceId, label: isLid ? `Lid ${label.toLowerCase()}` : label, net: id, surface: isLid ? "band" : "walls", w, h: artH, bg: 1,
      strip: { x: along, W: around },
      unit: { s: us, ox: (w - uw * us) / 2, oy: hidden + (artH - hidden - uh * us) / 2 - hiddenUnit * us },
    });
    along += w;
  });

  const tris = new Float64Array(Object.values(solids).flat());
  const span = 2 * Math.max(...ring.map((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])))) + 2 * (h + GAP);
  const pf = pattern.faces;
  return {
    id, name: isLid ? "Lid" : "Box", artZ: T, parts, panels, faces, root, center: [0, 0], tris,
    size: netSize(tris).map((v) => v * 2) as Vec2, floorThickness: T, height: h + GAP / 2,
    partTris: Object.fromEntries(Object.entries(solids).map(([k, v]) => [k, new Float32Array(v)])),
    // an uploaded pattern is stretched over the whole net
    toPattern: (x, y) => [pf.x0 + (x / span + 0.5) * (pf.x1 - pf.x0), pf.y0 + (y / span + 0.5) * (pf.y1 - pf.y0)],
  };
}
