// Mesh helpers: STL parsing, splitting a net into foldable parts, outline
// tracing of a net, and STL / 3MF writers. (The relief itself is built in extrude.js.)

import type { Mesh, Net, Swap, Vec2 } from "./types";

type P3 = [number, number, number];
/** Loose triangles, or an indexed mesh. */
export type Solid = { tris: Float64Array } | Mesh;

export function parseSTL(buffer: ArrayBuffer, off: Vec2 = [0, 0]) {
  const dv = new DataView(buffer);
  const n = dv.getUint32(80, true);
  if (84 + n * 50 !== buffer.byteLength) throw new Error('Only binary STL is supported');
  const tris = new Float64Array(n * 9);
  for (let i = 0; i < n; i++) {
    const o = 84 + i * 50 + 12;
    for (let k = 0; k < 9; k++) {
      let v = dv.getFloat32(o + k * 4, true);
      if (k % 3 === 0) v -= off[0];
      else if (k % 3 === 1) v -= off[1];
      tris[i * 9 + k] = v;
    }
  }
  return tris;
}

// Split polygon (array of [x,y,z]) by axis-aligned line; returns [below, above].
function splitPoly(poly: P3[], axis: number, c: number): P3[][] {
  const a: P3[] = [], b: P3[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const pv = p[axis] - c, qv = q[axis] - c;
    if (pv <= 0) a.push(p);
    if (pv >= 0) b.push(p);
    if ((pv < 0 && qv > 0) || (pv > 0 && qv < 0)) {
      const t = pv / (pv - qv);
      const r: P3 = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
      a.push(r); b.push(r);
    }
  }
  return [a, b];
}

// Cut every triangle along the fold lines so each piece belongs to exactly one
// part, then group the pieces (for the folding preview only — export uses the
// original, untouched mesh).
export function splitIntoParts(tris: Float64Array, net: Pick<Net, "parts" | "root"> & { classify: (x: number, y: number) => string; cut: { x: number[]; y: number[] } }) {
  const out: Record<string, number[]> = {};
  for (const p of net.parts) out[p.id] = [];
  const n = tris.length / 9;
  for (let i = 0; i < n; i++) {
    const o = i * 9;
    let polys: P3[][] = [[
      [tris[o], tris[o + 1], tris[o + 2]],
      [tris[o + 3], tris[o + 4], tris[o + 5]],
      [tris[o + 6], tris[o + 7], tris[o + 8]],
    ]];
    for (const c of net.cut.x) polys = polys.flatMap((p) => splitPoly(p, 0, c)).filter((p) => p.length >= 3);
    for (const c of net.cut.y) polys = polys.flatMap((p) => splitPoly(p, 1, c)).filter((p) => p.length >= 3);
    for (const poly of polys) {
      let cx = 0, cy = 0;
      for (const p of poly) { cx += p[0]; cy += p[1]; }
      cx /= poly.length; cy /= poly.length;
      const id = net.classify(cx, cy);
      const arr = out[id] || out[net.root];
      for (let k = 1; k < poly.length - 1; k++) arr.push(...poly[0], ...poly[k], ...poly[k + 1]);
    }
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, new Float32Array(v)]));
}

// Boundary loops of the bed-side (z = 0) faces = the cut outline, holes included.
export function outlineLoops(tris: Float64Array): Vec2[][] {
  const key = (x: number, y: number) => `${x.toFixed(3)},${y.toFixed(3)}`;
  const pts = new Map<string, Vec2>();
  const count = new Map<string, number>();
  const directed: [string, string, string][] = [];
  for (let i = 0; i < tris.length; i += 9) {
    const z = [tris[i + 2], tris[i + 5], tris[i + 8]];
    if (Math.max(...z.map(Math.abs)) > 1e-3) continue;
    const ux = tris[i + 3] - tris[i], uy = tris[i + 4] - tris[i + 1];
    const vx = tris[i + 6] - tris[i], vy = tris[i + 7] - tris[i + 1];
    if (ux * vy - uy * vx >= 0) continue; // only the downward-facing bottom
    const k = [0, 1, 2].map((j) => {
      const kk = key(tris[i + j * 3], tris[i + j * 3 + 1]);
      pts.set(kk, [tris[i + j * 3], tris[i + j * 3 + 1]]);
      return kk;
    });
    for (let j = 0; j < 3; j++) {
      const a = k[j], b = k[(j + 1) % 3];
      const u = a < b ? `${a}|${b}` : `${b}|${a}`;
      count.set(u, (count.get(u) || 0) + 1);
      directed.push([a, b, u]);
    }
  }
  const next = new Map<string, string>();
  for (const [a, b, u] of directed) if (count.get(u) === 1) next.set(a, b);
  const loops: Vec2[][] = [];
  const seen = new Set<string>();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop: Vec2[] = [];
    let cur: string | undefined = start;
    while (cur && !seen.has(cur)) { seen.add(cur); loop.push(pts.get(cur)!); cur = next.get(cur); }
    if (loop.length > 2) loops.push(loop);
  }
  return loops;
}

// ---- writers ---------------------------------------------------------------

function triNormal([ax, ay, az, bx, by, bz, cx, cy, cz]: number[]) {
  const ux = bx - ax, uy = by - ay, uz = bz - az;
  const vx = cx - ax, vy = cy - ay, vz = cz - az;
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

export function writeSTL(meshes: Solid[], name = 'giftbox') {
  let n = 0;
  for (const m of meshes) n += 'tris' in m ? m.tris.length / 9 : m.idx.length / 3;
  const buf = new ArrayBuffer(84 + n * 50);
  const dv = new DataView(buf);
  const header = `Giftbox Studio - ${name}`.slice(0, 79);
  for (let i = 0; i < header.length; i++) dv.setUint8(i, header.charCodeAt(i));
  dv.setUint32(80, n, true);
  let o = 84;
  const put = (a: number[]) => {
    const nrm = triNormal(a);
    for (const v of nrm) { dv.setFloat32(o, v, true); o += 4; }
    for (const v of a) { dv.setFloat32(o, v, true); o += 4; }
    dv.setUint16(o, 0, true); o += 2;
  };
  for (const m of meshes) {
    if ('tris' in m) {
      for (let i = 0; i < m.tris.length; i += 9) put(Array.from(m.tris.subarray(i, i + 9)));
    } else {
      const { pos, idx } = m;
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
        put([pos[a], pos[a + 1], pos[a + 2], pos[b], pos[b + 1], pos[b + 2], pos[c], pos[c + 1], pos[c + 2]]);
      }
    }
  }
  return buf;
}

// Convert loose triangles into an indexed mesh (for 3MF).
export function indexTris(tris: Float64Array): Mesh {
  const map = new Map<string, number>();
  const pos: number[] = [];
  const idx = new Uint32Array(tris.length / 3);
  for (let i = 0; i < tris.length; i += 3) {
    const key = `${tris[i].toFixed(4)},${tris[i + 1].toFixed(4)},${tris[i + 2].toFixed(4)}`;
    let k = map.get(key);
    if (k === undefined) { k = pos.length / 3; map.set(key, k); pos.push(tris[i], tris[i + 1], tris[i + 2]); }
    idx[i / 3] = k;
  }
  return { pos: new Float32Array(pos), idx };
}

const enc = new TextEncoder();

// 3MF with one object per shell group, plus colour-change metadata that
// PrusaSlicer reads (Metadata/Prusa_Slicer_custom_gcode_per_print_z.xml).
export async function write3MF(meshes: Mesh[], swaps: Swap[], title: string) {
  const parts: string[] = [];
  parts.push('<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n');
  parts.push(`<metadata name="Title">${escapeXml(title)}</metadata>\n<metadata name="Application">Giftbox Studio</metadata>\n<resources>\n<object id="1" type="model" name="${escapeXml(title)}"><mesh><vertices>\n`);
  let base = 0;
  const offsets: number[] = [];
  for (const m of meshes) {
    offsets.push(base);
    const { pos } = m;
    let chunk = '';
    for (let i = 0; i < pos.length; i += 3) {
      chunk += `<vertex x="${+pos[i].toFixed(4)}" y="${+pos[i + 1].toFixed(4)}" z="${+pos[i + 2].toFixed(4)}"/>\n`;
      if (chunk.length > 1 << 20) { parts.push(chunk); chunk = ''; }
    }
    parts.push(chunk);
    base += pos.length / 3;
  }
  parts.push('</vertices><triangles>\n');
  meshes.forEach((m, mi) => {
    const o = offsets[mi];
    const { idx } = m;
    let chunk = '';
    for (let i = 0; i < idx.length; i += 3) {
      chunk += `<triangle v1="${idx[i] + o}" v2="${idx[i + 1] + o}" v3="${idx[i + 2] + o}"/>\n`;
      if (chunk.length > 1 << 20) { parts.push(chunk); chunk = ''; }
    }
    parts.push(chunk);
  });
  parts.push('</triangles></mesh></object>\n</resources>\n<build><item objectid="1"/></build>\n</model>\n');

  const prusa = ['<?xml version="1.0" encoding="utf-8"?>\n<custom_gcodes_per_print_z>\n'];
  for (const s of swaps) prusa.push(`<code print_z="${s.z.toFixed(2)}" type="0" extruder="1" color="${s.color}" extra="" gcode="M600"/>\n`);
  prusa.push('<mode value="SingleExtruder"/>\n</custom_gcodes_per_print_z>\n');

  const files: [string, string | string[]][] = [
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="xml" ContentType="application/xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'],
    ['3D/3dmodel.model', parts],
    ['Metadata/Prusa_Slicer_custom_gcode_per_print_z.xml', prusa],
  ];
  return zip(files);
}

function escapeXml(s: string) {
  return s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// ---- tiny zip writer (deflate via CompressionStream when available) -------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes: Uint8Array, crc = 0xffffffff) {
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return crc;
}

async function deflate(bytes: Uint8Array<ArrayBuffer>) {
  if (typeof CompressionStream === 'undefined') return null;
  const cs = new CompressionStream('deflate-raw');
  const stream = new Blob([bytes]).stream().pipeThrough(cs);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function zip(files: [string, string | string[]][]) {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const [name, content] of files) {
    const parts = Array.isArray(content) ? content : [content];
    const raw = await new Blob(parts).arrayBuffer().then((b) => new Uint8Array(b));
    const crc = (crc32(raw) ^ 0xffffffff) >>> 0;
    const def = await deflate(raw);
    const method = def ? 8 : 0;
    const data = def || raw;
    const nameBytes = enc.encode(name);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0, true);
    lh.setUint16(8, method, true); lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, raw.length, true);
    lh.setUint16(26, nameBytes.length, true); lh.setUint16(28, 0, true);
    chunks.push(new Uint8Array(lh.buffer), nameBytes, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
    ch.setUint16(8, 0, true); ch.setUint16(10, method, true); ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, raw.length, true);
    ch.setUint16(28, nameBytes.length, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const cSize = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cSize, true); end.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, new Uint8Array(end.buffer)], { type: 'model/3mf' });
}