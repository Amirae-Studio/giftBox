// Bambu Studio project export (.3mf that opens with plates, filaments and
// printer settings instead of as bare one-colour geometry).
//
// Layout follows the bambu-3mf-export skill: meshes inline in 3D/3dmodel.model,
// one <components> object per plate made of its parts, placed by its build
// transform; Metadata/model_settings.config for plates/parts/filaments; and a
// complete Metadata/project_settings.config taken from a preset Bambu Studio
// saved itself (bambu/<printer>.json).
//
// HueForge needs one more thing the per-part approach doesn't: the colours
// change BY LAYER, not by part. Every part prints in filament 1 (the body) and
// Metadata/custom_gcode_per_layer.xml switches the AMS to the next filament at
// each swap height ("Change filament" on Bambu's layer slider = ToolChange).

import { zip } from "./geometry";
import type { Mesh, Vec2 } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a slicer preset: hundreds of loosely typed keys
type Config = Record<string, any>;
interface Profile { config: Config; perFilament: string[] }
interface Rect { x0: number; y0: number; x1: number; y1: number }
type NamedMesh = Mesh & { name: string };
export interface Plate { name: string; parts: NamedMesh[]; swaps: { z: number; filament: number; color: string }[] }

export const PRINTERS = [
  { id: 'a1-mini', name: 'Bambu Lab A1 mini' },
  { id: 'a1', name: 'Bambu Lab A1' },
  { id: 'p1s', name: 'Bambu Lab P1S' },
  { id: 'x1c', name: 'Bambu Lab X1 Carbon' },
  { id: 'h2d', name: 'Bambu Lab H2D' },
];

const BAMBU_VERSION = '02.08.02.60';
const cache = new Map<string, Promise<Profile>>();

export function loadProfile(id: string): Promise<Profile> {
  if (!cache.has(id)) {
    const p = fetch(`/bambu/${encodeURIComponent(id)}.json`).then((r): Promise<Profile> => {
      if (!r.ok) throw new Error(`No Bambu profile for printer "${id}"`);
      return r.json();
    });
    cache.set(id, p);
    p.catch(() => cache.delete(id));
  }
  return cache.get(id)!;
}

export function profileBed(profile: Profile): Vec2 {
  const far: Vec2 | undefined = profile.config.printable_area?.[2]?.split('x').map(Number);
  return far && far.length === 2 && far.every(Number.isFinite) ? far : [256, 256];
}

function excludeRect(cfg: Config): Rect | null {
  const pts = ((cfg.bed_exclude_area || []) as string[]).map((p) => p.split('x').map(Number)).filter((p) => p.length === 2 && p.every(Number.isFinite));
  if (pts.length < 3) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const r = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  return r.x1 > r.x0 && r.y1 > r.y0 ? r : null;
}

// ---- mesh cleanup (weld, drop degenerate/duplicate faces, fix winding) ------

export function cleanMesh(pos: Mesh["pos"], idx: Uint32Array, tol = 1e-3) {
  const inv = 1 / tol;
  const map = new Map<string, number>();
  const out: number[] = [];
  const remap = new Uint32Array(pos.length / 3);
  for (let i = 0; i < pos.length / 3; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const key = `${Math.round(x * inv)}_${Math.round(y * inv)}_${Math.round(z * inv)}`;
    let k = map.get(key);
    if (k === undefined) { k = out.length / 3; map.set(key, k); out.push(x, y, z); }
    remap[i] = k;
  }
  const tris: number[] = [];
  const seen = new Set<string>();
  let vol6 = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = remap[idx[i]], b = remap[idx[i + 1]], c = remap[idx[i + 2]];
    if (a === b || b === c || a === c) continue;
    const ax = out[a * 3], ay = out[a * 3 + 1], az = out[a * 3 + 2];
    const bx = out[b * 3] - ax, by = out[b * 3 + 1] - ay, bz = out[b * 3 + 2] - az;
    const cx = out[c * 3] - ax, cy = out[c * 3 + 1] - ay, cz = out[c * 3 + 2] - az;
    const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx;
    if (nx * nx + ny * ny + nz * nz < 1e-10) continue;
    const s = [a, b, c].sort((p, q) => p - q).join('_');
    if (seen.has(s)) continue;
    seen.add(s);
    tris.push(a, b, c);
    const X = (j: number) => out[j * 3], Y = (j: number) => out[j * 3 + 1], Z = (j: number) => out[j * 3 + 2];
    vol6 += X(a) * (Y(b) * Z(c) - Z(b) * Y(c)) + Y(a) * (Z(b) * X(c) - X(b) * Z(c)) + Z(a) * (X(b) * Y(c) - Y(b) * X(c));
  }
  if (vol6 < 0) for (let i = 0; i < tris.length; i += 3) { const t = tris[i + 1]; tris[i + 1] = tris[i + 2]; tris[i + 2] = t; }
  // compact
  const used = new Int32Array(out.length / 3).fill(-1);
  const fpos: number[] = [];
  const fidx = new Uint32Array(tris.length);
  for (let i = 0; i < tris.length; i++) {
    const v = tris[i];
    if (used[v] < 0) { used[v] = fpos.length / 3; fpos.push(out[v * 3], out[v * 3 + 1], out[v * 3 + 2]); }
    fidx[i] = used[v];
  }
  return { pos: new Float64Array(fpos), idx: fidx };
}

function bounds(parts: Mesh[]) {
  const b = { x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity };
  for (const p of parts) {
    for (let i = 0; i < p.pos.length; i += 3) {
      const x = p.pos[i], y = p.pos[i + 1], z = p.pos[i + 2];
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x;
      if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
      if (z < b.z0) b.z0 = z; if (z > b.z1) b.z1 = z;
    }
  }
  return b;
}

// ---- prime tower placement ---------------------------------------------------
// Occupancy grid (1 mm) of the model footprint in plate coordinates, so the
// tower can sit in the empty corners of the cross-shaped net.

function footprint(parts: Mesh[], shift: Vec2, bed: Vec2) {
  const W = Math.ceil(bed[0]), H = Math.ceil(bed[1]);
  const occ = new Uint8Array(W * H);
  const mark = (x: number, y: number) => { if (x >= 0 && y >= 0 && x < W && y < H) occ[y * W + x] = 1; };
  for (const p of parts) {
    const { pos, idx } = p;
    for (let i = 0; i < idx.length; i += 3) {
      const P = [0, 1, 2].map((k) => [pos[idx[i + k] * 3] + shift[0], pos[idx[i + k] * 3 + 1] + shift[1]]);
      const x0 = Math.floor(Math.min(P[0][0], P[1][0], P[2][0])), x1 = Math.ceil(Math.max(P[0][0], P[1][0], P[2][0]));
      const y0 = Math.floor(Math.min(P[0][1], P[1][1], P[2][1])), y1 = Math.ceil(Math.max(P[0][1], P[1][1], P[2][1]));
      if ((x1 - x0) * (y1 - y0) <= 9) { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) mark(x, y); continue; }
      const [[ax, ay], [bx, by], [cx, cy]] = P;
      const d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(d) < 1e-9) continue;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        // test the cell's 4 corners + centre against the triangle
        for (const [u, v] of [[x + 0.5, y + 0.5], [x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) {
          const l1 = ((bx - u) * (cy - v) - (by - v) * (cx - u)) / d;
          const l2 = ((cx - u) * (ay - v) - (cy - v) * (ax - u)) / d;
          if (l1 >= -1e-6 && l2 >= -1e-6 && 1 - l1 - l2 >= -1e-6) { mark(x, y); break; }
        }
      }
    }
  }
  return { occ, W, H };
}

function placeTower(fp: ReturnType<typeof footprint>, width: number, pad: number, exclude: Rect | null) {
  const { occ, W, H } = fp;
  // summed-area table for O(1) "is this rectangle empty" tests
  const S = new Int32Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    S[(y + 1) * (W + 1) + x + 1] = occ[y * W + x] + S[y * (W + 1) + x + 1] + S[(y + 1) * (W + 1) + x] - S[y * (W + 1) + x];
  }
  const sum = (x0: number, y0: number, x1: number, y1: number) => S[y1 * (W + 1) + x1] - S[y0 * (W + 1) + x1] - S[y1 * (W + 1) + x0] + S[y0 * (W + 1) + x0];
  for (let w = width; w >= 20; w -= 5) {
    const s = Math.ceil(w + 2 * pad);
    let best: { x: number; y: number; w: number; score: number } | null = null;
    for (let y = 1; y + s < H; y += 2) for (let x = 1; x + s < W; x += 2) {
      if (sum(x, y, x + s, y + s)) continue;
      const tx = x + pad, ty = y + pad;
      if (exclude && tx < exclude.x1 + pad && tx + w > exclude.x0 - pad && ty < exclude.y1 + pad && ty + w > exclude.y0 - pad) continue;
      // prefer spots close to the model (shorter travel), i.e. most occupied neighbourhood
      const m = 12, nx0 = Math.max(0, x - m), ny0 = Math.max(0, y - m), nx1 = Math.min(W, x + s + m), ny1 = Math.min(H, y + s + m);
      const score = sum(nx0, ny0, nx1, ny1);
      if (!best || score > best.score) best = { x: tx, y: ty, w, score };
    }
    if (best) return best;
  }
  return null;
}

// ---- project_settings.config -------------------------------------------------

function projectSettings(profile: Profile, colours: string[], opts: { layerHeight: number; firstLayer: number; towerX: string[]; towerY: string[]; towerWidth: number }) {
  const n = Math.max(1, colours.length);
  const src = profile.config;
  const cfg: Config = { ...src };
  for (const k of profile.perFilament) cfg[k] = Array.from({ length: n }, () => src[k]).flat();
  cfg.filament_self_index = Array.from({ length: n }, (_, i) => String(i + 1));
  cfg.filament_colour = colours;
  const nozzles = Math.max(1, src.nozzle_diameter?.length ?? 1);
  const purge = ((src.flush_volumes_matrix || []) as string[]).find((v) => v !== '0') ?? '280';
  cfg.flush_volumes_matrix = Array.from({ length: nozzles * n * n }, (_, k) => {
    const i = Math.floor((k % (n * n)) / n), j = k % n;
    return i === j ? '0' : purge;
  });
  cfg.flush_volumes_vector = Array(2 * n).fill(src.flush_volumes_vector?.[0] ?? '140');

  // HueForge print settings.
  const changed = new Set<string>();
  const set = (k: string, v: string) => { if (String(src[k]) !== String(v)) changed.add(k); cfg[k] = v; };
  set('layer_height', String(opts.layerHeight));
  set('initial_layer_print_height', String(opts.firstLayer));
  set('sparse_infill_density', '100%'); // no infill pattern showing through thin colour layers
  set('ironing_type', 'no ironing');
  cfg.wipe_tower_x = opts.towerX;
  cfg.wipe_tower_y = opts.towerY;
  set('prime_tower_width', String(+opts.towerWidth.toFixed(2)));
  if (opts.towerWidth < Number(src.prime_tower_width)) set('prime_tower_rib_wall', '0');

  // [process, filament 1..n, printer]: which keys differ from the system preset.
  cfg.different_settings_to_system = Array(n + 2).fill('');
  cfg.different_settings_to_system[0] = [...changed].sort().join(';');
  cfg.inherits_group = Array(n + 2).fill('');
  return JSON.stringify(cfg, null, 4);
}

// ---- XML ---------------------------------------------------------------------

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const f4 = (v: number) => {
  const s = v.toFixed(4);
  return s === '-0.0000' ? '0.0000' : s;
};

function meshXML(id: number, part: Mesh, origin: number[], sink: string[]) {
  let s = `  <object id="${id}" type="model">\n   <mesh>\n    <vertices>\n`;
  const { pos, idx } = part;
  for (let i = 0; i < pos.length; i += 3) {
    s += `     <vertex x="${f4(pos[i] - origin[0])}" y="${f4(pos[i + 1] - origin[1])}" z="${f4(pos[i + 2] - origin[2])}"/>\n`;
    if (s.length > 1 << 20) { sink.push(s); s = ''; }
  }
  s += '    </vertices>\n    <triangles>\n';
  for (let i = 0; i < idx.length; i += 3) {
    s += `     <triangle v1="${idx[i]}" v2="${idx[i + 1]}" v3="${idx[i + 2]}"/>\n`;
    if (s.length > 1 << 20) { sink.push(s); s = ''; }
  }
  s += '    </triangles>\n   </mesh>\n  </object>\n';
  sink.push(s);
}

const plateOrigin = (i: number, count: number, bed: Vec2) => {
  const cols = Math.ceil(Math.sqrt(count));
  return [(i % cols) * bed[0] * 1.2, -Math.floor(i / cols) * bed[1] * 1.2];
};

/**
 * plates: [{ name, parts: [{ name, pos, idx }], swaps: [{ z, filament, color }] }]
 *   parts in mm, Z up, any XY origin; every part prints in filament 1.
 * colours: filament colours in slot order (slot 1 = body).
 * Returns { blob, report } or throws with a readable message.
 */
export async function exportBambu3MF({ plates, colours, printerId, layerHeight, firstLayer, title }: {
  plates: Plate[]; colours: string[]; printerId: string; layerHeight: number; firstLayer: number; title: string;
}) {
  const profile = await loadProfile(printerId);
  const bed = profileBed(profile);
  const printer = PRINTERS.find((p) => p.id === printerId)?.name ?? printerId;
  const exclude = excludeRect(profile.config);
  const cfg = profile.config;
  const towerDefault = Number(cfg.prime_tower_width) || 35;
  const pad = Math.max(3, Number(cfg.prime_tower_brim_width) || 0) + 3;
  const filaments = colours.map((c) => c.toUpperCase());

  let nextId = 1;
  const model: string[] = [];
  const items: string[] = [];
  const objCfg: string[] = [];
  const plateCfg: string[] = [];
  const assemble: string[] = [];
  const towers: ReturnType<typeof placeTower>[] = [];
  const report: string[] = [];

  plates.forEach((plate, pi) => {
    const parts = plate.parts.map((p) => ({ name: p.name, ...cleanMesh(p.pos, p.idx) }));
    const b = bounds(parts);
    const w = b.x1 - b.x0, d = b.y1 - b.y0, h = b.z1 - b.z0;
    if (w > bed[0] - 2 || d > bed[1] - 2) {
      throw new Error(`${plate.name} is ${w.toFixed(0)} × ${d.toFixed(0)} mm and does not fit the ${printer} bed (${bed[0]} × ${bed[1]} mm).`);
    }
    // Object origin = XY centre of its bounds, min Z. It sits in the middle of its plate,
    // nudged clear of the printer's no-print corner if needed.
    const origin = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.z0];
    let place: Vec2 = [bed[0] / 2, bed[1] / 2];
    let fp = footprint(parts, [place[0] - origin[0], place[1] - origin[1]], bed);
    if (exclude) {
      const hit = () => { for (let y = Math.floor(exclude.y0); y < Math.ceil(exclude.y1) + 3; y++) for (let x = Math.floor(exclude.x0); x < Math.ceil(exclude.x1) + 3; x++) if (x < fp.W && y < fp.H && fp.occ[y * fp.W + x]) return true; return false; };
      if (hit()) {
        const room = [bed[0] - 1 - (place[0] + w / 2), bed[1] - 1 - (place[1] + d / 2)];
        const dx = Math.min(room[0], exclude.x1 + 3 - (place[0] - w / 2)), dy = Math.min(room[1], exclude.y1 + 3 - (place[1] - d / 2));
        place = dx >= dy ? [place[0] + Math.max(0, dx), place[1]] : [place[0], place[1] + Math.max(0, dy)];
        fp = footprint(parts, [place[0] - origin[0], place[1] - origin[1]], bed);
        if (hit()) report.push(`${plate.name}: overlaps the ${printer}'s no-print corner; move it in Bambu Studio.`);
      }
    }
    const tower = plate.swaps.length ? placeTower(fp, towerDefault, pad, exclude) : null;
    if (plate.swaps.length && !tower) report.push(`${plate.name}: no free spot for the prime tower; Bambu Studio will place it.`);
    towers.push(tower);

    const [ox, oy] = plateOrigin(pi, plates.length, bed);
    const tx = ox + place[0], ty = oy + place[1];

    const ids = parts.map((p) => { const id = nextId++; meshXML(id, p, origin, model); return id; });
    const objectId = nextId++;
    model.push(`  <object id="${objectId}" type="model">\n   <components>\n${ids.map((id) => `    <component objectid="${id}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>\n`).join('')}   </components>\n  </object>\n`);
    const t = `1 0 0 0 1 0 0 0 1 ${f4(tx)} ${f4(ty)} 0`;
    items.push(`  <item objectid="${objectId}" transform="${t}" printable="1"/>\n`);
    objCfg.push(
      `  <object id="${objectId}">\n    <metadata key="name" value="${esc(plate.name)}"/>\n    <metadata key="extruder" value="1"/>\n` +
      parts.map((p, k) =>
        `    <part id="${ids[k]}" subtype="normal_part">\n      <metadata key="name" value="${esc(p.name)}"/>\n` +
        '      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>\n      <metadata key="extruder" value="1"/>\n' +
        `      <mesh_stat face_count="${p.idx.length / 3}" edges_fixed="0" degenerate_facets="0" facets_removed="0" facets_reversed="0" backwards_edges="0"/>\n    </part>\n`).join('') +
      '  </object>\n');
    plateCfg.push(
      `  <plate>\n    <metadata key="plater_id" value="${pi + 1}"/>\n    <metadata key="plater_name" value="${esc(plate.name)}"/>\n    <metadata key="locked" value="false"/>\n` +
      `    <model_instance>\n      <metadata key="object_id" value="${objectId}"/>\n      <metadata key="instance_id" value="0"/>\n      <metadata key="identify_id" value="${1000 + pi}"/>\n    </model_instance>\n  </plate>\n`);
    assemble.push(`   <assemble_item object_id="${objectId}" instance_id="0" transform="${t}" offset="0 0 0"/>\n`);
    report.push(`${plate.name}: plate ${pi + 1}, ${w.toFixed(1)} × ${d.toFixed(1)} × ${h.toFixed(2)} mm, ${plate.swaps.length} filament change${plate.swaps.length === 1 ? "" : "s"}${tower ? `, prime tower at ${tower.x.toFixed(0)},${tower.y.toFixed(0)}` : ''}`);
  });

  const head = '<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">\n' +
    ` <metadata name="Application">BambuStudio-${BAMBU_VERSION}</metadata>\n <metadata name="BambuStudio:3mfVersion">1</metadata>\n <metadata name="Title">${esc(title)}</metadata>\n <resources>\n`;
  const modelParts = [head, ...model, ` </resources>\n <build>\n${items.join('')} </build>\n</model>\n`];

  const settingsXML = `<?xml version="1.0" encoding="UTF-8"?>\n<config>\n${objCfg.join('')}${plateCfg.join('')}  <assemble>\n${assemble.join('')}  </assemble>\n</config>\n`;

  const tw = towers.filter((t) => t !== null);
  const projectJSON = projectSettings(profile, filaments, {
    layerHeight, firstLayer,
    towerX: towers.map((t) => String(+(t?.x ?? cfg.wipe_tower_x?.[0] ?? 15).toFixed(2))),
    towerY: towers.map((t) => String(+(t?.y ?? cfg.wipe_tower_y?.[0] ?? 220).toFixed(2))),
    towerWidth: Math.min(towerDefault, ...tw.map((t) => t.w)),
  });

  // Per-layer filament changes (type 2 = ToolChange, what Bambu's "Change filament" inserts).
  let layersXML = '<?xml version="1.0" encoding="utf-8"?>\n<custom_gcodes_per_layer>\n';
  plates.forEach((plate, pi) => {
    layersXML += `<plate>\n<plate_info id="${pi + 1}"/>\n`;
    for (const s of plate.swaps) layersXML += `<layer top_z="${+s.z.toFixed(4)}" type="2" extruder="${s.filament}" color="${s.color.toUpperCase()}" extra="" gcode="tool_change"/>\n`;
    layersXML += '<mode value="MultiAsSingle"/>\n</plate>\n';
  });
  layersXML += '</custom_gcodes_per_layer>\n';

  const blob = await zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n</Types>\n'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n</Relationships>\n'],
    ['3D/3dmodel.model', modelParts],
    ['Metadata/model_settings.config', settingsXML],
    ['Metadata/project_settings.config', projectJSON],
    ['Metadata/custom_gcode_per_layer.xml', layersXML],
  ]);
  return { blob, report, bed, printer };
}
