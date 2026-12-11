// Loads both nets and measures them: size, the faces a design covers, and the
// cut outline. Enough to fit artwork and draw previews without the 3D viewer.

import { NETS } from './box.js';
import { parseSTL, splitIntoParts, outlineLoops } from './geometry.js';
import { facesBox } from './upload.js';

export function measureNet(net, tris, parts) {
  let w = 0, h = 0;
  for (let i = 0; i < tris.length; i += 3) { w = Math.max(w, tris[i]); h = Math.max(h, tris[i + 1]); }
  return { w, h, faces: facesBox(net, parts), loops: outlineLoops(tris) };
}

export async function loadNets() {
  const out = { info: {}, nets: NETS };
  await Promise.all(['base', 'lid'].map(async (id) => {
    const res = await fetch(`/${NETS[id].file}`);
    if (!res.ok) throw new Error(`Could not load ${NETS[id].file}`);
    const tris = parseSTL(await res.arrayBuffer(), NETS[id].off);
    out.info[id] = measureNet(NETS[id], tris, splitIntoParts(tris, NETS[id]));
  }));
  return out;
}

// Area shown in a pattern's thumbnail: the lid top if there is a lid, else all box faces.
export function thumbCrop(part, net, info) {
  if (part === 'lid') {
    const p = net.panels.find((x) => x.id === 'lidTop');
    return { x0: p.O[0], y0: p.O[1], x1: p.O[0] + p.w, y1: p.O[1] + p.h };
  }
  return info.faces;
}
