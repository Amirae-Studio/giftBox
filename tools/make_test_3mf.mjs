// Writes Bambu Studio test projects for every printer, built the same way the
// app builds them (full-height wall art, lid enlarged by twice the relief), so
// tools/check_bambu_3mf.py can verify the export without a browser.
//
//   node tools/make_test_3mf.mjs <outDir>
//   python3 tools/check_bambu_3mf.py <outDir>
//
// The artwork is a synthetic blob per panel; only geometry and file structure
// are under test here.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..') + '/';
globalThis.fetch = async (u) => {
  const f = ROOT + u;
  return { ok: fs.existsSync(f), json: async () => JSON.parse(fs.readFileSync(f, 'utf8')) };
};
const { NETS, LID_INNER, scaleNet } = await import(ROOT + 'js/box.js');
const { parseSTL } = await import(ROOT + 'js/geometry.js');
const { buildExtrusion } = await import(ROOT + 'js/extrude.js');
const { swapTable, bands, gridBase, FIRST_LAYER } = await import(ROOT + 'js/hueforge.js');
const { exportBambu3MF } = await import(ROOT + 'js/bambu.js');

const out = process.argv[2];
if (!out) { console.error('usage: node tools/make_test_3mf.mjs <outDir>'); process.exit(1); }
fs.mkdirSync(out, { recursive: true });

const palettes = {
  2: [{ name: 'White', color: '#ffffff' }, { name: 'Orange', color: '#f69525', layers: 6 }],
  4: [{ name: 'Cream', color: '#f3ead7' }, { name: 'Green', color: '#2f5d3a', layers: 6 }, { name: 'Gold', color: '#d9a93b', layers: 6 }, { name: 'Burgundy', color: '#7a1f2b', layers: 6 }],
};
const W = 200, H = 150, data = new Float32Array(W * H);
// concentric rings with a hole in the middle and a blob cut by the edge: outer rings, holes and edge-clipped shapes
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const d = Math.hypot(x - W / 2, y - H / 2);
  const ring = d < 12 ? 0 : Math.max(0, 1 - d / 95);
  const corner = Math.max(0, 1 - Math.hypot(x - 8, y - 8) / 40);
  data[y * W + x] = Math.max(ring, corner);
}

function plate(id, lh, pal) {
  const { N, C } = bands(pal);
  const f = id === 'lid' ? +(1 + (2 * N * lh) / LID_INNER).toFixed(4) : 1; // lid clears the relief
  const net = scaleNet(NETS[id], f);
  const buf = fs.readFileSync(ROOT + net.file);
  const raw = parseSTL(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), net.off);
  const tris = Float64Array.from(raw, (v, i) => (i % 3 === 2 ? v : v * f));
  const parts = [{ name: id + ' net', pos: tris, idx: new Uint32Array(tris.length / 3).map((_, i) => i) }];
  for (const p of net.panels) {
    if (p.id === 'bottom') continue;
    // rings of every colour level, as the app would get from a design
    const value = Float32Array.from(data, (t) => Math.round(t * (pal.length - 1)));
    const zBase = gridBase(net.artZ, lh);
    const r = buildExtrusion(p, { value, width: W, height: H }, { tops: C.map((c) => +(zBase + c * lh).toFixed(4)), artZ: net.artZ });
    parts.push({ name: p.label + ' art', pos: r.pos, idx: r.idx });
  }
  return { name: id === 'base' ? 'Gift box' : 'Lid', parts, swaps: swapTable(pal, lh, net.artZ).map((s) => ({ z: s.z, filament: s.index + 1, color: s.color })) };
}

const cases = [['a1', 0.1, ['base', 'lid'], 2], ['p1s', 0.08, ['base', 'lid'], 4], ['x1c', 0.1, ['base', 'lid'], 4], ['h2d', 0.12, ['base', 'lid'], 2], ['a1-mini', 0.1, ['lid'], 4], ['a1-mini', 0.1, ['base'], 2]];
for (const [printer, lh, nets, n] of cases) {
  const name = `${printer}_${lh}_${nets.join('+')}_${n}col`;
  const pal = palettes[n];
  try {
    const { blob, report } = await exportBambu3MF({ plates: nets.map((id) => plate(id, lh, pal)), colours: pal.map((f) => f.color), printerId: printer, layerHeight: lh, firstLayer: FIRST_LAYER, title: 'Test & "box"' });
    fs.writeFileSync(`${out}/${name}.3mf`, Buffer.from(await blob.arrayBuffer()));
    fs.writeFileSync(`${out}/${name}.json`, JSON.stringify({ printer, lh, nets }));
    console.log('OK  ', name, '|', report.join(' | '));
  } catch (e) { console.log('ERR ', name, '|', e.message); }
}
