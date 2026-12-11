// Your own artwork: an SVG drawn over the box-body / box-lid template.
//
// Exports from Figma, Illustrator or Inkscape rarely keep the template's
// millimetre page, so the page size cannot be trusted. Instead the drawing is
// located by what is actually painted: the area that differs from the
// background is fitted onto the net's faces (the lid top and its four sides,
// or the box floor and its four walls). If the file still is the template page
// (same proportions), that mapping is used directly instead.
//
// Colours are read from the artwork: the background becomes the box colour and
// the other colours (largest area first) become layers 1..3.

const TEMPLATE_PAD = 6, TEMPLATE_TOP = 14; // page margins used by tools/export_svg.mjs
const TEMPLATE_LAYERS = ['outline', 'folds', 'lid-cover', 'art-areas'];
const MAX_LAYERS = 3;

const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
export const rgbHex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
export const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

// Bounding box (flat mm, y up) of the faces a design covers: the root part and its walls.
export function facesBox(net, parts) {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const p of net.parts) {
    if (p.parent && p.stage !== 'wall') continue;
    const t = parts[p.id];
    for (let i = 0; i < t.length; i += 3) {
      b.x0 = Math.min(b.x0, t[i]); b.x1 = Math.max(b.x1, t[i]);
      b.y0 = Math.min(b.y0, t[i + 1]); b.y1 = Math.max(b.y1, t[i + 1]);
    }
  }
  return b;
}

function loadImage(svgText) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml' }));
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This file could not be read as an SVG image.')); };
    img.src = url;
  });
}

// Reads an SVG file and measures it. Nothing here depends on which net it is for.
export async function readPattern(name, text) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) throw new Error(`${name} is not a valid SVG file.`);

  // If the template's own guide layers are still in the file, drop them.
  let hadTemplate = false;
  for (const id of TEMPLATE_LAYERS) { const el = doc.getElementById(id); if (el) { el.remove(); hadTemplate = true; } }
  if (hadTemplate) for (const el of [...root.children]) if (['text', 'title'].includes(el.nodeName.toLowerCase())) el.remove();
  for (const el of doc.querySelectorAll('script, foreignObject')) el.remove();

  let vb = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || vb.some((v) => !Number.isFinite(v)) || vb[2] <= 0 || vb[3] <= 0) {
    const w = parseFloat(root.getAttribute('width')), h = parseFloat(root.getAttribute('height'));
    if (!(w > 0 && h > 0)) throw new Error(`${name} has no size (width/height or viewBox).`);
    vb = [0, 0, w, h];
    root.setAttribute('viewBox', vb.join(' '));
  }
  // Crisp edges: every pixel is exactly one of the artwork's colours, no blends.
  root.setAttribute('shape-rendering', 'crispEdges');
  root.setAttribute('width', vb[2]); root.setAttribute('height', vb[3]);
  root.setAttribute('preserveAspectRatio', 'none');
  const img = await loadImage(new XMLSerializer().serializeToString(doc));

  // Analysis raster.
  const k = 1400 / Math.max(vb[2], vb[3]);
  const W = Math.round(vb[2] * k), H = Math.round(vb[3] * k);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, W, H);
  const px = ctx.getImageData(0, 0, W, H).data;

  // Background = what the page corners show (or nothing, if transparent).
  const corner = (x, y) => { const o = (y * W + x) * 4; return [px[o], px[o + 1], px[o + 2], px[o + 3]]; };
  const corners = [corner(1, 1), corner(W - 2, 1), corner(1, H - 2), corner(W - 2, H - 2)];
  const opaque = corners.filter((c) => c[3] > 200);
  const bg = opaque.length >= 3 ? opaque[0].slice(0, 3) : null;
  const isBg = (o) => (px[o + 3] < 128) || (bg && dist2([px[o], px[o + 1], px[o + 2]], bg) < 900);

  // Colour histogram of the drawing + its bounding box.
  const bins = new Map();
  let x0 = W, y0 = H, x1 = -1, y1 = -1, painted = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      if (isBg(o)) continue;
      painted++;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      const key = ((px[o] >> 3) << 10) | ((px[o + 1] >> 3) << 5) | (px[o + 2] >> 3);
      let b = bins.get(key);
      if (!b) bins.set(key, (b = [0, 0, 0, 0]));
      b[0] += px[o]; b[1] += px[o + 1]; b[2] += px[o + 2]; b[3]++;
    }
  }
  if (!painted) throw new Error(`${name} looks empty: nothing is drawn on it.`);
  const clusters = [];
  for (const b of [...bins.values()].sort((a, c) => c[3] - a[3])) {
    const col = [b[0] / b[3], b[1] / b[3], b[2] / b[3]];
    const near = clusters.find((c) => dist2(c.rgb, col) < 1600);
    if (near) near.count += b[3];
    else clusters.push({ rgb: col, count: b[3] });
  }
  const colours = clusters.filter((c) => c.count / painted > 0.004).sort((a, c) => c.count - a.count);

  // Where is the first painted run along the top edge? Tells a box body (arms a third
  // of the width) from a lid (narrow arms) when the file name doesn't say.
  let tx0 = W;
  const band = Math.max(2, Math.round((y1 - y0) * 0.04));
  for (let y = y0; y < y0 + band; y++) for (let x = x0; x <= x1; x++) if (!isBg((y * W + x) * 4)) { if (x < tx0) tx0 = x; break; }
  const armFrac = (tx0 - x0) / Math.max(1, x1 - x0);

  return {
    name, img, vb, text,
    bg, colours,
    bbox: { x: vb[0] + x0 / k, y: vb[1] + y0 / k, w: (x1 + 1 - x0) / k, h: (y1 + 1 - y0) / k },
    isTemplatePage: hadTemplate,
    guess: /lid|top|cover/i.test(name) ? 'lid' : /body|box|base|bottom/i.test(name) ? 'base' : armFrac > 0.25 ? 'base' : 'lid',
    adjust: { scale: 1, dx: 0, dy: 0 },
  };
}

// One shared colour list for all uploaded files: [box colour, layer 1, ...].
export function mergeColours(patterns, fallbackBody) {
  const all = [];
  for (const p of patterns) {
    for (const c of p.colours) {
      const near = all.find((a) => dist2(a.rgb, c.rgb) < 1600);
      if (near) near.count += c.count; else all.push({ rgb: c.rgb.slice(), count: c.count });
    }
  }
  all.sort((a, b) => b.count - a.count);
  const bg = patterns.find((p) => p.bg)?.bg;
  return {
    source: [bg || null, ...all.slice(0, MAX_LAYERS).map((c) => c.rgb)],
    hex: [bg ? rgbHex(bg) : fallbackBody, ...all.slice(0, MAX_LAYERS).map((c) => rgbHex(c.rgb))],
    dropped: Math.max(0, all.length - MAX_LAYERS),
  };
}

// Placement of the file on the net, in "top view" millimetres (x right, y down from the net's top edge).
// Returns { s: file units per mm, ox, oy: file coordinates of the top-view origin, note }.
export function fitPattern(p, info) {
  const pageW = info.w + 2 * TEMPLATE_PAD, pageH = info.h + 2 * TEMPLATE_PAD + TEMPLATE_TOP;
  const pageLike = Math.abs(p.vb[2] / p.vb[3] - pageW / pageH) < 0.012;
  let s, ox, oy, mode;
  if (p.isTemplatePage || (pageLike && p.vb[2] / p.vb[3] !== 1)) {
    mode = 'template';
    s = p.vb[2] / pageW;
    ox = p.vb[0] + TEMPLATE_PAD * s;
    oy = p.vb[1] + (TEMPLATE_PAD + TEMPLATE_TOP) * s;
  } else {
    // Drawing's bounding box -> faces bounding box, same centre, one uniform scale.
    mode = 'faces';
    const f = info.faces;
    const fw = f.x1 - f.x0, fh = f.y1 - f.y0;
    s = (p.bbox.w / fw + p.bbox.h / fh) / 2;
    const cx = (f.x0 + f.x1) / 2, cy = info.h - (f.y0 + f.y1) / 2; // top-view centre of the faces
    ox = p.bbox.x + p.bbox.w / 2 - cx * s;
    oy = p.bbox.y + p.bbox.h / 2 - cy * s;
    var stretch = Math.abs(p.bbox.w / fw / (p.bbox.h / fh) - 1);
  }
  // manual fine-tuning: scale about the net centre, then shift
  const a = p.adjust;
  const cxm = info.w / 2, cym = info.h / 2;
  const s2 = s / a.scale;
  ox = ox + cxm * s - cxm * s2 - a.dx * s2;
  oy = oy + cym * s - cym * s2 - a.dy * s2;
  return { s: s2, ox, oy, mode, stretch: stretch || 0 };
}

// Rasterises the artwork over the whole net and labels every pixel with a colour level.
export function rasterLevels(p, info, source, res = 12) {
  const fit = fitPattern(p, info);
  const W = Math.ceil(info.w * res), H = Math.ceil(info.h * res);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  const k = res / fit.s; // px per file unit
  ctx.drawImage(p.img, (p.vb[0] - fit.ox) * k, (p.vb[1] - fit.oy) * k, p.vb[2] * k, p.vb[3] * k);
  const px = ctx.getImageData(0, 0, W, H).data;
  const levels = new Uint8Array(W * H);
  const pal = source.map((c) => c || p.bg || [255, 255, 255]);
  for (let i = 0; i < W * H; i++) {
    const o = i * 4;
    if (px[o + 3] < 128) continue;
    let best = 0, bd = Infinity;
    for (let j = 0; j < pal.length; j++) {
      const d = (pal[j][0] - px[o]) ** 2 + (pal[j][1] - px[o + 1]) ** 2 + (pal[j][2] - px[o + 2]) ** 2;
      if (d < bd) { bd = d; best = j; }
    }
    levels[i] = best;
  }
  return { levels, W, H, res, fit, netH: info.h };
}

// Tone image for one art panel, sampled from the net raster. n = number of colours in use.
// Levels are blended between raster pixels, which gives the outline tracer soft
// edges to work with (smooth curves, not the raster's staircase).
export function samplePanel(panel, raster, n, ppm) {
  const W = Math.ceil(panel.w * ppm), H = Math.ceil(panel.h * ppm);
  const data = new Float32Array(W * H);
  const { levels, res, netH } = raster;
  const RW = raster.W, RH = raster.H, top = n - 1;
  const [Ox, Oy] = panel.O, [Rx, Ry] = panel.R, [Ux, Uy] = panel.U;
  const at = (cx, cy) => (cx < 0 || cy < 0 || cx >= RW || cy >= RH ? 0 : Math.min(levels[cy * RW + cx], top));
  let used = 0;
  for (let j = 0; j < H; j++) {
    const v = panel.h - (j + 0.5) / ppm;
    for (let i = 0; i < W; i++) {
      const u = (i + 0.5) / ppm;
      const fx = (Ox + u * Rx + v * Ux) * res - 0.5, fy = (netH - (Oy + u * Ry + v * Uy)) * res - 0.5;
      const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
      const lv = (at(x0, y0) * (1 - ax) + at(x0 + 1, y0) * ax) * (1 - ay) + (at(x0, y0 + 1) * (1 - ax) + at(x0 + 1, y0 + 1) * ax) * ay;
      if (lv > 0) { data[j * W + i] = lv / top; if (lv >= 0.5) used++; }
    }
  }
  return { data, width: W, height: H, used };
}

// Fit check: the artwork as it lands on the net, with the cut outline and art areas on top.
export function drawFitPreview(canvas, raster, info, panels, colours, activeIds) {
  const scale = canvas.width / info.w;
  canvas.height = Math.round(info.h * scale);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(canvas.width, canvas.height);
  const cols = colours.map(hexRgb);
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const sx = Math.min(raster.W - 1, Math.floor((x / scale) * raster.res)), sy = Math.min(raster.H - 1, Math.floor((y / scale) * raster.res));
      const c = cols[Math.min(raster.levels[sy * raster.W + sx], cols.length - 1)];
      const o = (y * canvas.width + x) * 4;
      img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const P = (x, y) => [x * scale, (info.h - y) * scale];
  // dim everything that will not be printed in colour (outside the art areas)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, canvas.width, canvas.height);
  for (const pn of panels) {
    if (!activeIds.has(pn.id)) continue;
    const at = (u, v) => P(pn.O[0] + u * pn.R[0] + v * pn.U[0], pn.O[1] + u * pn.R[1] + v * pn.U[1]);
    const q = [at(0, 0), at(0, pn.h), at(pn.w, pn.h), at(pn.w, 0)];
    ctx.moveTo(...q[0]); q.slice(1).forEach((c) => ctx.lineTo(...c)); ctx.closePath();
  }
  ctx.fillStyle = 'rgba(246,241,232,0.78)';
  ctx.fill('evenodd');
  ctx.restore();
  ctx.beginPath();
  for (const loop of info.loops) { loop.forEach(([x, y], i) => (i ? ctx.lineTo(...P(x, y)) : ctx.moveTo(...P(x, y)))); ctx.closePath(); }
  ctx.strokeStyle = '#23201c'; ctx.lineWidth = 1.2; ctx.stroke();
}

// Small square PNG (data URL) of the art in its colours, cropped to `crop` (flat mm).
export function makeThumb(raster, colours, crop, size = 240) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(size, size);
  const cols = colours.map(hexRgb);
  const w = crop.x1 - crop.x0, h = crop.y1 - crop.y0, side = Math.max(w, h);
  const ox = crop.x0 - (side - w) / 2, oy = crop.y1 + (side - h) / 2; // top-left of the square, flat mm
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = ox + ((x + 0.5) / size) * side, fy = oy - ((y + 0.5) / size) * side;
      const sx = Math.floor(fx * raster.res), sy = Math.floor((raster.netH - fy) * raster.res);
      const inside = fx >= crop.x0 && fx <= crop.x1 && fy >= crop.y0 && fy <= crop.y1 && sx >= 0 && sy >= 0 && sx < raster.W && sy < raster.H;
      const c = cols[inside ? Math.min(raster.levels[sy * raster.W + sx], cols.length - 1) : 0];
      const o = (y * size + x) * 4;
      img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv.toDataURL('image/png');
}
