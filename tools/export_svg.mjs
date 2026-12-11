// Writes 1:1 millimetre SVG templates of the two flat nets (box body and lid),
// traced from the STLs, for drawing designs by hand in Inkscape / Illustrator /
// Figma / Affinity.
//
//   node tools/export_svg.mjs [outDir]      (default: ../svg)
//
// Layers: Outline (cut shape), Fold lines, Art areas (where colour can go, with
// the "up" direction of each face once folded) and an empty Design layer on top.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { NETS } from '../js/box.js';
import { parseSTL, splitIntoParts, outlineLoops } from '../js/geometry.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const outDir = path.resolve(process.argv[2] || path.join(root, '..', 'svg'));
fs.mkdirSync(outDir, { recursive: true });

const f = (v) => +v.toFixed(3);

// Fold line of each hinged part: its axis, clipped to where the part meets it.
function foldLines(net, parts) {
  const lines = [];
  for (const p of net.parts) {
    if (!p.parent) continue;
    const [[px, py], [dx, dy]] = p.axis;
    const tri = parts[p.id];
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < tri.length; i += 3) {
      const x = tri[i], y = tri[i + 1];
      if (tri[i + 2] < 0.1) continue; // top surfaces only: the bed face is cut along the whole line
      const dist = Math.abs((x - px) * dy - (y - py) * dx);
      if (dist > 0.6) continue;
      const t = (x - px) * dx + (y - py) * dy;
      lo = Math.min(lo, t); hi = Math.max(hi, t);
    }
    if (hi > lo) lines.push({ id: p.id, a: [px + dx * lo, py + dy * lo], b: [px + dx * hi, py + dy * hi] });
  }
  return lines;
}

function svgFor(netId, title) {
  const net = NETS[netId];
  const buf = fs.readFileSync(path.join(root, net.file));
  const tris = parseSTL(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), net.off);
  let maxX = 0, maxY = 0;
  for (let i = 0; i < tris.length; i += 3) { maxX = Math.max(maxX, tris[i]); maxY = Math.max(maxY, tris[i + 1]); }
  const pad = 6;
  const W = maxX + 2 * pad, H = maxY + 2 * pad + 14;
  // flat coords (y up, as seen from above the print bed) -> SVG (y down)
  const P = ([x, y]) => [f(x + pad), f(maxY - y + pad + 14)];

  const loops = outlineLoops(tris);
  const outline = loops.map((l) => 'M' + l.map((p) => P(p).join(',')).join(' L') + ' Z').join(' ');
  const folds = foldLines(net, splitIntoParts(tris, net));

  const panels = net.panels.map((pn) => {
    const at = (u, v) => P([pn.O[0] + u * pn.R[0] + v * pn.U[0], pn.O[1] + u * pn.R[1] + v * pn.U[1]]);
    const corners = [at(0, 0), at(pn.w, 0), at(pn.w, pn.h), at(0, pn.h)];
    const c = at(pn.w / 2, pn.h / 2);
    const angle = f((Math.atan2(-pn.R[1], pn.R[0]) * 180) / Math.PI); // text reads upright from outside
    const arrowTip = at(pn.w / 2, pn.h - 4), arrowBase = at(pn.w / 2, pn.h - 13);
    return { pn, corners, c, angle, arrowTip, arrowBase };
  });

  const id = (s) => s.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  const fs3 = Math.min(4.2, W / 50);
  const out = [];
  out.push(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"
     width="${f(W)}mm" height="${f(H)}mm" viewBox="0 0 ${f(W)} ${f(H)}">
  <title>${title} - flat net, 1:1 mm</title>
  <defs>
    <pattern id="hatch" width="2.5" height="2.5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="2.5" stroke="#b9b2a6" stroke-width="0.35"/>
    </pattern>
    <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 z" fill="#2f6fd0"/>
    </marker>
  </defs>
  <text x="${pad}" y="${pad + 4}" font-family="Helvetica, Arial, sans-serif" font-size="4.5" font-weight="700" fill="#23201c">${title}</text>
  <text x="${pad}" y="${pad + 9.5}" font-family="Helvetica, Arial, sans-serif" font-size="2.6" fill="#7a7166">1:1 mm, seen from above the print bed (outside face up). Draw inside the blue art areas on the Design layer.</text>

  <g inkscape:groupmode="layer" inkscape:label="Outline" id="outline">
    <path d="${outline}" fill="#f6f2ea" fill-rule="evenodd" stroke="#23201c" stroke-width="0.35" stroke-linejoin="round"/>
  </g>

  <g inkscape:groupmode="layer" inkscape:label="Fold lines" id="folds" fill="none" stroke="#d1495b" stroke-width="0.3" stroke-dasharray="2 1.2">
${folds.map((l) => `    <line id="fold-${id(l.id)}" x1="${P(l.a)[0]}" y1="${P(l.a)[1]}" x2="${P(l.b)[0]}" y2="${P(l.b)[1]}"/>`).join('\n')}
  </g>

  <g inkscape:groupmode="layer" inkscape:label="Art areas" id="art-areas" font-family="Helvetica, Arial, sans-serif">
${panels.map(({ pn, corners, c, angle, arrowTip, arrowBase }) => `    <g id="area-${pn.id}">
      <polygon points="${corners.map((q) => q.join(',')).join(' ')}" fill="#2f6fd0" fill-opacity="0.05" stroke="#2f6fd0" stroke-width="0.3" stroke-dasharray="${pn.id === 'bottom' ? '1 1' : '3 1.5'}"/>
      <text x="${c[0]}" y="${c[1]}" transform="rotate(${angle} ${c[0]} ${c[1]})" text-anchor="middle" font-size="${pn.h < 20 ? 3 : fs3}" font-weight="700" fill="#2f6fd0" fill-opacity="0.55">${pn.label}${pn.id === 'bottom' ? ' (optional)' : ''}</text>
      <text x="${c[0]}" y="${f(c[1] + (pn.h < 20 ? 3.6 : 5.5))}" transform="rotate(${angle} ${c[0]} ${c[1]})" text-anchor="middle" font-size="${pn.h < 20 ? 2.2 : 2.6}" fill="#2f6fd0" fill-opacity="0.55">${f(pn.w)} × ${f(pn.h)} mm</text>
${pn.h >= 20 ? `      <line x1="${arrowBase[0]}" y1="${arrowBase[1]}" x2="${arrowTip[0]}" y2="${arrowTip[1]}" stroke="#2f6fd0" stroke-opacity="0.55" stroke-width="0.5" marker-end="url(#arrow)"/>` : ''}
    </g>`).join('\n')}
  </g>

  <g inkscape:groupmode="layer" inkscape:label="Design" id="design">
  </g>
</svg>
`);
  return { svg: out.join(''), loops: loops.length, folds: folds.length, size: [f(maxX), f(maxY)] };
}

for (const [netId, file, title] of [['base', 'box-body.svg', 'Gift box - body'], ['lid', 'box-lid.svg', 'Gift box - lid']]) {
  const r = svgFor(netId, title);
  fs.writeFileSync(path.join(outDir, file), r.svg);
  console.log(`${file}: net ${r.size[0]} × ${r.size[1]} mm, ${r.loops} outline loops, ${r.folds} fold lines`);
}
