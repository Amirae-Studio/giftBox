import { NETS, LID_INNER, scaleNet } from './box.js';
import { parseSTL, splitIntoParts, writeSTL, write3MF, indexTris, outlineLoops } from './geometry.js';
import { buildExtrusion } from './extrude.js';
import { readPattern, mergeColours, rasterLevels, samplePanel, drawFitPreview, facesBox, makeThumb } from './upload.js';
import { api, PART_LABEL, nameFromFiles } from './store.js';
import { thumbCrop } from './netinfo.js';
import { bands, swapTable, hexToRgb, FIRST_LAYER, gridBase, LAYER_HEIGHTS } from './hueforge.js';
import { PRINTERS, exportBambu3MF, loadProfile, profileBed } from './bambu.js';
import { DESIGNS, colourName } from './designs.js';
import { rng } from './art.js';
import { Viewer } from './viewer.js?v=2'; // ?v=2: skips copies cached before serve.py sent no-store

const MAX_COLOURS = 4;

const FONTS = [
  ['auto', 'Design default'],
  ['"Fredoka", sans-serif', 'Fredoka'],
  ['"Archivo Black", sans-serif', 'Archivo Black'],
  ['"Playfair Display", serif', 'Playfair Display'],
  ['"Pacifico", cursive', 'Pacifico'],
  ['"Lobster", cursive', 'Lobster'],
  ['"Dancing Script", cursive', 'Dancing Script'],
  ['"Cinzel Decorative", serif', 'Cinzel'],
  ['"Mountains of Christmas", serif', 'Mountains of Christmas'],
  ['"Creepster", cursive', 'Creepster'],
];

// The nets in use. The lid is a scaled copy of NETS.lid (see syncLidSize).
const nets = { base: NETS.base, lid: NETS.lid };
const panelList = () => [
  ...nets.lid.panels.map((p) => ({ ...p, net: 'lid' })),
  ...nets.base.panels.map((p) => ({ ...p, net: 'base' })),
];
let ALL_PANELS = panelList();

const state = {
  designId: DESIGNS[0].id,
  colors: [...DESIGNS[0].colors],
  texts: { ...DESIGNS[0].texts },
  font: 'auto',
  edited: { big: false, small: false },
  scale: 1,
  seed: 7,
  on: { lidTop: true, band: true, walls: true, bottom: false },
  photo: null,
  bandMM: 0.6,
  lh: 0.1,
  ppm: 10, // artwork resolution the outlines are traced from, pixels per mm
  printer: localStorage.getItem('giftbox.printer') || 'a1',
};

const $ = (s, el = document) => el.querySelector(s);
const design = () => DESIGNS.find((d) => d.id === state.designId);
const pattern = design;
const layersPerColour = () => Math.max(1, Math.round(state.bandMM / state.lh));
const palette = () => state.colors.map((color, i) => ({ name: colourName(color), color, layers: i ? layersPerColour() : 0 }));

let viewer, baseTris, lidTris, lidTrisRaw;
let lidScale = 1;
let built = { reliefs: [] };

// Your own artwork, per net (null = use the selected design).
const uploads = { base: null, lid: null };
const netInfo = {}; // { w, h, faces, loops } per net, in flat mm
let uploadSource = null; // colours of the uploaded art, as drawn: [background, layer 1, ...]
const hasUploads = () => !!(uploads.base || uploads.lid);

// ---------------------------------------------------------------- art -------

// What a design gets to draw with.
function artContext(panel, n, d = design(), texts = state.texts, seed = state.seed) {
  const fonts = { ...d.fonts };
  if (state.font !== 'auto' && d === design()) fonts.big = state.font;
  return {
    n, lv: levels(n), s: state.scale, texts, fonts,
    // same seed for every face of a strip so the background lines up round corners
    r: rng(hashSeed(seed, d.id, panel.surface)),
    rFace: rng(hashSeed(seed, d.id, panel.id)),
    strip: panel.stripX != null ? { x: panel.stripX, W: panel.stripW } : null,
    // strip of each box wall that the lid hides (lid walls are 17.5 mm, scaled with the lid)
    top: panel.surface === 'walls' ? 17.5 * lidScale + 0.3 : 0,
  };
}

function hashSeed(...parts) {
  let h = 2166136261;
  for (const c of parts.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}

function levels(n) {
  return (k) => Math.max(0, Math.min(n - 1, k)) / (n - 1);
}

// Draws one panel in level space. Returns a tone image (0..1) or null when off.
function renderTone(panel, opts = {}) {
  const surf = panel.surface;
  if (!state.on[surf]) return null;
  if (uploads[panel.net]) return samplePanel(panel, uploads[panel.net].raster, state.colors.length, state.ppm);
  const PPM = state.ppm;
  const W = Math.ceil(panel.w * PPM), H = Math.ceil(panel.h * PPM);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  const n = state.colors.length;
  ctx.save();
  ctx.scale(PPM, PPM);
  if (surf === 'lidTop' && state.photo) {
    ctx.restore();
    drawPhoto(ctx, W, H, state.photo, n);
  } else {
    design().draw(ctx, panel.id, panel.w, panel.h, artContext(panel, n));
    ctx.restore();
  }

  if (opts.canvas) return cv;
  const px = ctx.getImageData(0, 0, W, H).data;
  const data = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) data[i] = px[i * 4] / 255;
  return { data, width: W, height: H };
}

// A photo is reduced to the box colours: each pixel takes the nearest one.
function drawPhoto(ctx, W, H, img, n) {
  const s = Math.max(W / img.width, H / img.height);
  ctx.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
  const id = ctx.getImageData(0, 0, W, H);
  const cols = state.colors.map(hexToRgb).map((c) => c.map((v) => v * 255));
  for (let i = 0; i < W * H; i++) {
    const p = [id.data[i * 4], id.data[i * 4 + 1], id.data[i * 4 + 2]];
    let best = 0, bd = Infinity;
    cols.forEach((c, k) => { const d = (c[0] - p[0]) ** 2 * 0.3 + (c[1] - p[1]) ** 2 * 0.59 + (c[2] - p[2]) ** 2 * 0.11; if (d < bd) { bd = d; best = k; } });
    const v = Math.round((best / (n - 1)) * 255);
    id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v;
  }
  ctx.putImageData(id, 0, 0);
}

function setNetInfo(id, tris, parts) {
  let w = 0, h = 0;
  for (let i = 0; i < tris.length; i += 3) { w = Math.max(w, tris[i]); h = Math.max(h, tris[i + 1]); }
  netInfo[id] = { w, h, faces: facesBox(nets[id], parts), loops: outlineLoops(tris) };
}

// The pattern on the box walls runs under the lid, so the lid has to clear it:
// it is enlarged by twice the relief height (thickness and wall proportions kept).
const lidGrowth = () => (lidScale - 1) * LID_INNER;
function syncLidSize(relief) {
  const f = +(1 + (2 * relief) / LID_INNER).toFixed(4);
  if (f === lidScale) return;
  lidScale = f;
  nets.lid = scaleNet(NETS.lid, f);
  lidTris = new Float64Array(lidTrisRaw.length);
  for (let i = 0; i < lidTrisRaw.length; i++) lidTris[i] = lidTrisRaw[i] * (i % 3 === 2 ? 1 : f);
  const parts = splitIntoParts(lidTris, nets.lid);
  setNetInfo('lid', lidTris, parts);
  viewer.replaceLid(nets.lid, parts);
  ALL_PANELS = panelList();
  if (uploads.lid) uploads.lid.raster = rasterLevels(uploads.lid, netInfo.lid, uploadSource);
  if (hasUploads()) renderUploads();
}

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

function rebuild() {
  const t0 = performance.now();
  const pal = palette();
  const { C, N } = bands(pal);
  syncLidSize(state.on.walls ? N * state.lh : 0);
  const linear = pal.map((f) => hexToRgb(f.color).map(toLinear));
  const n = pal.length;
  const reliefs = [];
  for (const panel of ALL_PANELS) {
    const toneImg = renderTone(panel);
    if (!toneImg) continue;
    const net = nets[panel.net];
    // tone image -> colour level per pixel (fractional at soft edges); each level is
    // then traced as an outline and extruded straight up
    const value = toneImg.data;
    for (let i = 0; i < value.length; i++) value[i] *= n - 1;
    const zBase = gridBase(net.artZ, state.lh);
    const r = buildExtrusion(panel, { value, width: toneImg.width, height: toneImg.height }, {
      tops: C.map((c) => +(zBase + c * state.lh).toFixed(4)), artZ: net.artZ,
    });
    if (!r.idx.length) continue;
    const colors = new Float32Array(r.pos.length);
    for (let k = 0; k < r.lv.length; k++) colors.set(linear[Math.min(r.lv[k], n - 1)], k * 3);
    reliefs.push({ ...r, colors, net: panel.net, part: panel.part, panel: panel.id });
  }
  built = { reliefs };
  viewer.setBodyColor(pal[0].color);
  viewer.setReliefs(reliefs);
  queueSave();
  renderGuide();
  const tris = reliefs.reduce((s, r) => s + r.idx.length / 3, 0);
  $('#stats').textContent = `${designLabel()} · ${state.colors.length} colours · ${(tris / 1000).toFixed(0)}k triangles · ${Math.round(performance.now() - t0)} ms`;
}

let timer = null;
function schedule(delay = 160) {
  clearTimeout(timer);
  $('#stats').textContent = 'Updating…';
  timer = setTimeout(rebuild, delay);
}

// ------------------------------------------------------------- guide --------

const swapsFor = (netId) => swapTable(palette(), state.lh, nets[netId].artZ);
const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

function renderGuide() {
  const pal = palette();
  const block = (netId, title) => {
    const rows = swapsFor(netId).map((s) => `<tr><td><span class="sw" style="background:${s.color}"></span>${esc(s.name)}</td><td class="num">${s.layer}</td><td class="num">${s.z.toFixed(2)}</td></tr>`).join('');
    const top = gridBase(nets[netId].artZ, state.lh) + bands(pal).N * state.lh;
    return `<div class="guide-block"><h4>${title}<small>${top.toFixed(1)} mm tall flat</small></h4>
      <table><thead><tr><th>Colour</th><th>From layer</th><th>Z (mm)</th></tr></thead>
      <tbody><tr><td><span class="sw" style="background:${pal[0].color}"></span>${esc(pal[0].name)}</td><td class="num">1</td><td class="num">start</td></tr>${rows}</tbody></table></div>`;
  };
  const grow = lidGrowth();
  $('#guide').innerHTML = block('base', 'Box') + block('lid', 'Lid') +
    (grow > 0.01 ? `<p class="hint">The pattern runs up to the rim, so the lid is made ${grow.toFixed(1)} mm wider (${((lidScale - 1) * 100).toFixed(1)}%) to slide over it.</p>` : '');
}

function guideText() {
  const pal = palette();
  const L = [];
  L.push('GIFT BOX - PRINT GUIDE');
  L.push(`Pattern: ${pattern().name}${state.texts.big ? `   Text: ${state.texts.big}` : ''}`);
  L.push('');
  L.push(`Layer height ${state.lh.toFixed(2)} mm, first layer ${FIRST_LAYER.toFixed(2)} mm, each colour ${(layersPerColour() * state.lh).toFixed(2)} mm thick.`);
  L.push('Print flat as exported (outside face up), 100% infill.');
  L.push('');
  L.push(`BAMBU STUDIO: open the Bambu 3MF (set up for the ${PRINTERS.find((p) => p.id === state.printer)?.name}).`);
  L.push('  Put the colours in the AMS in this order; the filament changes are already on the layer slider.');
  L.push('OTHER SLICERS / NO AMS: add a filament change (M600 / pause) at each layer below.');
  L.push('');
  for (const [id, label] of [['base', 'BOX'], ['lid', 'LID']]) {
    L.push(label);
    L.push(`  Start with   ${pal[0].name}  ${pal[0].color}`);
    for (const s of swapsFor(id)) L.push(`  Layer ${String(s.layer).padStart(3)}  (Z ${s.z.toFixed(2)} mm)  -> ${s.name}  ${s.color}`);
    L.push('');
  }
  L.push('ASSEMBLY');
  L.push('  1. Let the print cool, peel it off the plate.');
  L.push('  2. Fold the walls down along the thin hinges (printed side stays outside).');
  L.push('     A few seconds of warm air on a hinge makes PLA fold without cracking.');
  L.push('  3. Box: tuck or glue the corner tabs inside the neighbouring walls.');
  L.push('  4. Lid: fold the corner tabs in, then fold the end flaps over them to lock.');
  L.push(`  The pattern runs to the rim of the box, so the lid is printed ${lidGrowth().toFixed(1)} mm wider than the original to fit over it.`);
  return L.join('\n');
}

// ------------------------------------------------------------- export -------

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const designLabel = () => { const own = active ? active.name : 'Your artwork'; return uploads.base && uploads.lid ? own : hasUploads() ? `${own} + ${design().name}` : design().name; };
const slug = () => `${hasUploads() ? (active ? active.id.replace(/-[0-9a-f]{6}$/, '') : 'custom') : state.designId}-giftbox${state.texts.big ? '-' + state.texts.big.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : ''}`;

function bambuPlate(netId) {
  const tris = netId === 'base' ? baseTris : lidTris;
  const parts = [{ name: netId === 'base' ? 'Box net' : 'Lid net', pos: tris, idx: new Uint32Array(tris.length / 3).map((_, i) => i) }];
  for (const r of built.reliefs.filter((x) => x.net === netId)) {
    parts.push({ name: `${ALL_PANELS.find((p) => p.id === r.panel).label} pattern`, pos: r.pos, idx: r.idx });
  }
  return {
    name: netId === 'base' ? 'Gift box' : 'Lid',
    parts,
    swaps: swapsFor(netId).map((s) => ({ z: s.z, filament: s.index + 1, color: s.color })),
  };
}

async function exportBambu(netIds) {
  const which = netIds.length > 1 ? 'box-and-lid' : netIds[0] === 'base' ? 'box' : 'lid';
  setBusy(true, 'Writing Bambu Studio project…');
  await new Promise((r) => setTimeout(r, 30));
  try {
    const { blob, report } = await exportBambu3MF({
      plates: netIds.map(bambuPlate),
      colours: state.colors,
      printerId: state.printer,
      layerHeight: state.lh,
      firstLayer: FIRST_LAYER,
      title: `${designLabel()} gift box${state.texts.big ? ` - ${state.texts.big}` : ''}`,
    });
    download(blob, `${slug()}-${which}-bambu.3mf`);
    $('#export-note').textContent = report.join(' · ');
  } catch (e) {
    console.error(e);
    $('#export-note').textContent = e.message;
  } finally {
    setBusy(false);
  }
}

async function exportNet(netId, fmt) {
  const tris = netId === 'base' ? baseTris : lidTris;
  const reliefs = built.reliefs.filter((r) => r.net === netId);
  const name = `${slug()}-${netId === 'base' ? 'box' : 'lid'}`;
  setBusy(true, `Writing ${fmt.toUpperCase()}…`);
  await new Promise((r) => setTimeout(r, 30));
  try {
    if (fmt === 'stl') download(new Blob([writeSTL([{ tris }, ...reliefs], name)], { type: 'model/stl' }), `${name}.stl`);
    else download(await write3MF([indexTris(tris), ...reliefs], swapsFor(netId), name), `${name}-prusaslicer.3mf`);
  } finally {
    setBusy(false);
  }
}

async function updatePrinterFit() {
  const [bx, by] = profileBed(await loadProfile(state.printer));
  const boxFits = bx >= 228 && by >= 228;
  for (const id of ['#dl-box-bambu', '#dl-both-bambu']) $(id).disabled = !boxFits;
  $('#printer-note').textContent = boxFits ? '' : `The ${bx} mm bed is too small for the box (225 mm flat). Only the lid can be exported for this printer.`;
}

function setBusy(on, text) {
  document.body.classList.toggle('busy', on);
  if (text) $('#busy-text').textContent = text;
}

// ----------------------------------------------------- saved patterns -------
// An uploaded pattern (a body SVG and/or a lid SVG) is saved on disk through
// serve.py as soon as it is uploaded, and from then on is listed next to the
// built-in designs. Renaming and deleting happen on the /manage page.

const NET_LABEL = PART_LABEL;
let saved = []; // saved patterns (metadata) from the server
let active = null; // the saved pattern that is open, if any
let storeOk = true; // false when the page is not served by serve.py
let saveTimer = null;
let lastSaved = '';

const uploadList = () => Object.values(uploads).filter(Boolean);
const saveSig = () => JSON.stringify([active?.id, state.colors, uploads.base?.adjust, uploads.lid?.adjust]);

function rasterUploads() {
  for (const id of ['base', 'lid']) if (uploads[id]) uploads[id].raster = rasterLevels(uploads[id], netInfo[id], uploadSource);
}

function refreshUploads() {
  rasterUploads();
  renderUploads();
  schedule(0);
}

function thumbNow() {
  const part = uploads.lid ? 'lid' : 'base';
  return makeThumb(uploads[part].raster, state.colors, thumbCrop(part, nets[part], netInfo[part]));
}

// Art drawn on the floor? Then switch the bottom face on.
function checkBottom() {
  if (!uploads.base) return;
  const bottom = ALL_PANELS.find((p) => p.id === 'bottom');
  if (samplePanel(bottom, uploads.base.raster, state.colors.length, 2).used > 20) {
    state.on.bottom = true;
    document.querySelector('[data-on="bottom"]').checked = true;
  }
}

async function loadSaved() {
  try { saved = await api.list(); storeOk = true; } catch (e) { saved = []; storeOk = false; }
  renderSaved();
}

function renderSaved() {
  const wrap = $('#saved');
  document.body.classList.toggle('pattern-open', hasUploads());
  if (!storeOk) {
    wrap.innerHTML = '<p class="hint">Uploaded patterns can\'t be saved right now. Start the generator with <code>python3 serve.py</code> to keep them.</p>';
    return;
  }
  wrap.innerHTML = `<div class="saved-head"><strong>Your patterns</strong><a href="/manage">Manage patterns</a></div>${saved.length ? '<div class="patterns" id="saved-grid"></div>' : '<p class="hint">None yet. Upload your SVGs below and they are saved here.</p>'}`;
  const grid = $('#saved-grid');
  for (const meta of saved) {
    const b = document.createElement('button');
    b.className = 'pattern' + (active && active.id === meta.id ? ' active' : '');
    b.title = meta.name;
    b.innerHTML = `${meta.thumb ? `<img src="${api.thumbUrl(meta)}" alt="">` : '<div class="no-thumb"></div>'}<span>${esc(meta.name)}</span>`;
    b.onclick = () => openSaved(meta).catch((e) => { $('#upload-note').textContent = e.message; });
    grid.appendChild(b);
  }
}

async function openSaved(meta) {
  $('#upload-note').textContent = '';
  const parts = {};
  for (const part of ['base', 'lid']) {
    if (!meta.parts[part]) continue;
    const p = await readPattern(meta.files?.[part] || `${part}.svg`, await api.svgText(meta.id, part));
    p.adjust = { scale: 1, dx: 0, dy: 0, ...(meta.adjust?.[part] || {}) };
    parts[part] = p;
  }
  uploads.base = parts.base || null;
  uploads.lid = parts.lid || null;
  if (!hasUploads()) throw new Error('This pattern has no SVG files left. Delete it on the Manage page.');
  active = meta;
  const merged = mergeColours(uploadList(), state.colors[0]);
  uploadSource = merged.source;
  state.colors = meta.colours?.length === merged.hex.length ? [...meta.colours] : merged.hex;
  buildColours();
  rasterUploads();
  checkBottom();
  lastSaved = meta.thumb ? saveSig() : '';
  renderUploads();
  renderSaved();
  schedule(0);
}

function closePattern() {
  uploads.base = uploads.lid = null;
  active = null;
  uploadSource = null;
  clearTimeout(saveTimer);
  state.colors = [...design().colors];
  buildColours();
  renderUploads();
  renderSaved();
}

async function addUploads(files) {
  const note = $('#upload-note');
  note.textContent = '';
  const read = [];
  for (const f of files) {
    try { read.push(await readPattern(f.name, await f.text())); } catch (e) { note.textContent = e.message; }
  }
  if (!read.length) return;
  // Which part is each file for? File name first, then the shape of the drawing.
  if (read.length === 2 && read[0].guess === read[1].guess) read[1].guess = read[0].guess === 'base' ? 'lid' : 'base';
  // A file for the part the open pattern is still missing completes that pattern;
  // anything else starts a new one.
  const completes = active && read.every((p) => !uploads[p.guess]);
  if (!completes) { uploads.base = uploads.lid = null; active = null; }
  for (const p of read.slice(0, 2)) { p.dirty = true; uploads[p.guess] = p; }
  const merged = mergeColours(uploadList(), state.colors[0]);
  uploadSource = merged.source;
  state.colors = merged.hex;
  if (merged.dropped) note.textContent = `The artwork uses more than 4 colours; the ${merged.dropped} smallest were merged into the nearest colour.`;
  buildColours();
  rasterUploads();
  checkBottom();
  if (storeOk) {
    try {
      if (active) await saveActive();
      else {
        const data = { name: nameFromFiles(read.map((p) => p.name), saved.length), colours: state.colors, adjust: {}, thumb: thumbNow() };
        for (const part of ['base', 'lid']) if (uploads[part]) { data[part] = { name: uploads[part].name, svg: uploads[part].text }; data.adjust[part] = uploads[part].adjust; }
        active = await api.create(data);
        saved.push(active);
        uploadList().forEach((p) => { p.dirty = false; });
        lastSaved = saveSig();
      }
    } catch (e) { note.textContent = `Not saved: ${e.message}`; }
  }
  renderUploads();
  renderSaved();
  schedule(0);
}

// Keeps the open pattern's colours, fit and files up to date on disk.
function queueSave() {
  if (!active || !storeOk) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveActive().catch((e) => { $('#upload-note').textContent = `Not saved: ${e.message}`; }), 700);
}

async function saveActive() {
  if (!active || !storeOk || !hasUploads()) return;
  const data = { colours: state.colors, adjust: {} };
  let filesChanged = false;
  for (const part of ['base', 'lid']) {
    const p = uploads[part];
    if (p) {
      data.adjust[part] = p.adjust;
      if (p.dirty) { data[part] = { name: p.name, svg: p.text }; filesChanged = true; }
    } else if (active.parts[part]) { data[part] = null; filesChanged = true; }
  }
  const sig = saveSig();
  if (sig === lastSaved && !filesChanged) return;
  data.thumb = thumbNow();
  const id = active.id;
  const meta = await api.update(id, data);
  if (!active || active.id !== id) return; // closed or switched while saving
  active = meta;
  saved = saved.map((m) => (m.id === id ? meta : m));
  uploadList().forEach((p) => { p.dirty = false; });
  lastSaved = sig;
  renderSaved();
}

function renderUploads() {
  const wrap = $('#upload-list');
  wrap.innerHTML = '';
  if (hasUploads()) {
    const head = document.createElement('div');
    head.className = 'active-pattern';
    head.innerHTML = `<div><small>${active ? 'Open pattern' : 'Not saved'}</small><strong>${esc(active ? active.name : 'Your artwork')}</strong></div><button class="ghost small">Close</button>`;
    head.querySelector('button').onclick = () => { closePattern(); schedule(0); };
    wrap.appendChild(head);
  }
  for (const id of ['base', 'lid']) {
    const p = uploads[id];
    if (!p) continue;
    const fit = p.raster.fit;
    const row = document.createElement('div');
    row.className = 'upload-row';
    row.innerHTML = `
      <canvas width="${id === 'base' ? 300 : 220}" height="10"></canvas>
      <div class="upload-info">
        <strong>${NET_LABEL[id]}</strong>
        <small title="${esc(p.name)}">${esc(p.name)}</small>
        <small>${fit.mode === 'template' ? 'Placed by the template page' : 'Drawing fitted to the faces'}${fit.stretch > 0.02 ? ' · proportions differ, check the fit' : ''}</small>
        <div class="row-btns">
          <button class="ghost small" data-act="swap">Use as ${NET_LABEL[id === 'base' ? 'lid' : 'base'].toLowerCase()}</button>
        </div>
      </div>
      <details>
          <summary>Adjust fit</summary>
          <label>Size <input type="range" min="0.9" max="1.1" step="0.002" value="${p.adjust.scale}" data-adj="scale"><output>${Math.round(p.adjust.scale * 1000) / 10}%</output></label>
          <label>Left / right <input type="range" min="-8" max="8" step="0.1" value="${p.adjust.dx}" data-adj="dx"><output>${p.adjust.dx.toFixed(1)} mm</output></label>
          <label>Up / down <input type="range" min="-8" max="8" step="0.1" value="${p.adjust.dy}" data-adj="dy"><output>${p.adjust.dy.toFixed(1)} mm</output></label>
          <button class="ghost small" data-act="reset">Reset</button>
      </details>
`;
    const cv = row.querySelector('canvas');
    const shown = new Set(nets[id].panels.filter((pn) => state.on[pn.surface]).map((pn) => pn.id));
    const redraw = () => drawFitPreview(cv, p.raster, netInfo[id], nets[id].panels, state.colors, shown);
    redraw();
    row.querySelector('[data-act="swap"]').onclick = () => {
      const other = id === 'base' ? 'lid' : 'base';
      [uploads[id], uploads[other]] = [uploads[other], uploads[id]];
      uploadList().forEach((x) => { x.dirty = true; });
      refreshUploads();
    };
    row.querySelector('[data-act="reset"]').onclick = () => { p.adjust = { scale: 1, dx: 0, dy: 0 }; refreshUploads(); };
    row.querySelectorAll('[data-adj]').forEach((inp) => {
      inp.oninput = () => {
        p.adjust[inp.dataset.adj] = parseFloat(inp.value);
        inp.nextElementSibling.textContent = inp.dataset.adj === 'scale' ? `${Math.round(p.adjust.scale * 1000) / 10}%` : `${parseFloat(inp.value).toFixed(1)} mm`;
        p.raster = rasterLevels(p, netInfo[id], uploadSource);
        redraw();
        schedule();
      };
    });
    wrap.appendChild(row);
  }
  document.body.classList.toggle('has-uploads', hasUploads());
}

// ----------------------------------------------------------------- UI -------

function patternTile(d) {
  // Small preview of the design's lid in its own colours.
  const lid = ALL_PANELS.find((p) => p.id === 'lidTop');
  const cv = document.createElement('canvas');
  cv.width = cv.height = 160;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 160, 160);
  const n = d.colors.length;
  ctx.save();
  ctx.scale(160 / lid.w, 160 / lid.h);
  d.draw(ctx, 'lidTop', lid.w, lid.h, artContext(lid, n, d, d.texts, 3));
  ctx.restore();
  const id = ctx.getImageData(0, 0, 160, 160);
  const cols = d.colors.map(hexToRgb);
  for (let i = 0; i < id.data.length; i += 4) {
    const c = cols[Math.round((id.data[i] / 255) * (n - 1))];
    id.data[i] = c[0] * 255; id.data[i + 1] = c[1] * 255; id.data[i + 2] = c[2] * 255;
  }
  ctx.putImageData(id, 0, 0);
  return cv;
}

function buildPatterns() {
  const wrap = $('#patterns');
  wrap.innerHTML = '';
  for (const p of DESIGNS) {
    const b = document.createElement('button');
    b.className = 'pattern' + (p.id === state.designId ? ' active' : '');
    b.title = p.name;
    b.appendChild(patternTile(p));
    const label = document.createElement('span');
    label.textContent = p.name;
    b.appendChild(label);
    b.onclick = () => {
      // choosing a built-in design closes an open pattern
      if (hasUploads()) { uploads.base = uploads.lid = null; active = null; uploadSource = null; clearTimeout(saveTimer); renderUploads(); renderSaved(); }
      state.designId = p.id;
      state.colors = [...p.colors];
      state.texts = { ...p.texts, ...keepTexts(p) };
      syncTexts();
      wrap.querySelectorAll('.pattern').forEach((x) => x.classList.toggle('active', x === b));
      buildColours(); schedule(0);
    };
    wrap.appendChild(b);
  }
}

function buildColours() {
  const wrap = $('#colours');
  wrap.innerHTML = '';
  state.colors.forEach((color, i) => {
    const row = document.createElement('div');
    row.className = 'colour-row';
    row.innerHTML = `
      <label class="swatch" style="background:${color}"><input type="color" value="${color}"></label>
      <div><strong>${esc(colourName(color))}</strong><small>${i === 0 ? 'Box colour' : `Layer ${i}, on top of ${esc(colourName(state.colors[i - 1]))}`}</small></div>
      ${i > 0 && state.colors.length > 2 ? '<button class="x" title="Remove colour">×</button>' : ''}`;
    row.querySelector('input').oninput = (e) => {
      state.colors[i] = e.target.value;
      row.querySelector('.swatch').style.background = e.target.value;
      row.querySelector('strong').textContent = colourName(e.target.value);
      schedule();
    };
    row.querySelector('input').onchange = () => buildColours();
    const x = row.querySelector('.x');
    if (x) x.onclick = () => { state.colors.splice(i, 1); buildColours(); schedule(0); };
    wrap.appendChild(row);
  });
  $('#add-colour').hidden = state.colors.length >= MAX_COLOURS;
}

// Texts the user typed survive switching designs; untouched ones take the new design's defaults.
function keepTexts() {
  const out = {};
  for (const k of ['big', 'small']) if (state.edited[k]) out[k] = state.texts[k];
  return out;
}
function syncTexts() {
  $('#big').value = state.texts.big;
  $('#small').value = state.texts.small;
}

function bind() {
  syncTexts();
  $('#big').oninput = (e) => { state.texts.big = e.target.value; state.edited.big = true; schedule(); };
  $('#small').oninput = (e) => { state.texts.small = e.target.value; state.edited.small = true; schedule(); };
  const fontSel = $('#font');
  fontSel.innerHTML = FONTS.map(([v, l]) => `<option value='${v}'>${l}</option>`).join('');
  fontSel.onchange = () => { state.font = fontSel.value; schedule(0); };

  $('#svg-files').onchange = (e) => { addUploads([...e.target.files]); e.target.value = ''; };
  const drop = $('#drop');
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); addUploads([...e.dataTransfer.files].filter((f) => /\.svg$/i.test(f.name))); };

  $('#scale').oninput = (e) => { state.scale = parseFloat(e.target.value); schedule(); };
  $('#shuffle').onclick = () => { state.seed = Math.floor(Math.random() * 1e6); schedule(0); };
  document.querySelectorAll('[data-on]').forEach((cb) => {
    cb.checked = state.on[cb.dataset.on];
    cb.onchange = () => { state.on[cb.dataset.on] = cb.checked; if (hasUploads()) renderUploads(); schedule(0); };
  });
  $('#photo').onchange = (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const img = new Image();
    img.onload = () => { state.photo = img; $('#photo-clear').hidden = false; schedule(0); };
    img.src = URL.createObjectURL(f);
  };
  $('#photo-clear').onclick = () => { state.photo = null; $('#photo').value = ''; $('#photo-clear').hidden = true; schedule(0); };

  $('#add-colour').onclick = () => {
    if (state.colors.length >= MAX_COLOURS) return;
    state.colors.push('#f5f2ec');
    buildColours(); schedule(0);
  };
  $('#reset-colours').onclick = () => { state.colors = hasUploads() ? mergeColours(uploadList(), state.colors[0]).hex : [...pattern().colors]; buildColours(); schedule(0); };

  const lhSel = $('#lh');
  lhSel.innerHTML = LAYER_HEIGHTS.map((v) => `<option value="${v}">${v.toFixed(2)} mm${v === 0.1 ? ' (recommended)' : ''}</option>`).join('');
  lhSel.value = String(state.lh);
  lhSel.onchange = () => { state.lh = parseFloat(lhSel.value); schedule(0); };
  $('#band').value = String(state.bandMM);
  $('#band').onchange = (e) => { state.bandMM = parseFloat(e.target.value); schedule(0); };
  $('#res').value = String(state.ppm);
  $('#res').onchange = (e) => { state.ppm = parseFloat(e.target.value); schedule(0); };
  const printerSel = $('#printer');
  printerSel.innerHTML = PRINTERS.map((p) => `<option value="${p.id}">${p.name}</option>`).join('');
  printerSel.value = state.printer;
  printerSel.onchange = () => { state.printer = printerSel.value; localStorage.setItem('giftbox.printer', state.printer); updatePrinterFit(); };
  updatePrinterFit();

  $('#dl-both-bambu').onclick = () => exportBambu(['base', 'lid']);
  $('#dl-box-bambu').onclick = () => exportBambu(['base']);
  $('#dl-lid-bambu').onclick = () => exportBambu(['lid']);
  $('#dl-box-stl').onclick = () => exportNet('base', 'stl');
  $('#dl-lid-stl').onclick = () => exportNet('lid', 'stl');
  $('#dl-box-3mf').onclick = () => exportNet('base', '3mf');
  $('#dl-lid-3mf').onclick = () => exportNet('lid', '3mf');
  $('#dl-guide').onclick = () => download(new Blob([guideText()], { type: 'text/plain' }), `${slug()}-print-guide.txt`);
  $('#dl-png').onclick = () => { const a = document.createElement('a'); a.href = viewer.snapshot(); a.download = `${slug()}-preview.png`; a.click(); };

  document.querySelectorAll('[data-view]').forEach((b) => {
    b.onclick = () => {
      document.querySelectorAll('[data-view]').forEach((x) => x.classList.toggle('on', x === b));
      viewer.setMode(b.dataset.view);
      $('#fold-wrap').hidden = b.dataset.view !== 'assembled';
      if (b.dataset.view === 'assembled') animateFold();
    };
  });
  $('#fold').oninput = (e) => viewer.setFold(parseFloat(e.target.value));
  $('#lift').oninput = (e) => viewer.setLidLift(parseFloat(e.target.value));
  $('#replay').onclick = () => { viewer.mode = 'assembled'; viewer.animateFold(0, 1, 2200, (t) => ($('#fold').value = t)); };
}

function animateFold() {
  viewer.animateFold(0, 1, 2000, (t) => ($('#fold').value = t));
}

async function loadFonts() {
  try {
    await Promise.race([
      Promise.all(FONTS.filter(([f]) => f !== 'auto').flatMap(([f]) => [document.fonts.load(`400 40px ${f}`), document.fonts.load(`700 40px ${f}`)])),
      new Promise((r) => setTimeout(r, 4000)),
    ]);
  } catch (e) { /* offline: system fonts */ }
}

async function init() {
  viewer = new Viewer($('#viewer'));
  bind();
  buildColours();
  const [bBuf, lBuf] = await Promise.all([NETS.base.file, NETS.lid.file].map((f) => fetch(f).then((r) => {
    if (!r.ok) throw new Error(`Could not load ${r.url}`);
    return r.arrayBuffer();
  })));
  baseTris = parseSTL(bBuf, NETS.base.off);
  lidTrisRaw = parseSTL(lBuf, NETS.lid.off);
  lidTris = lidTrisRaw;
  const baseParts = splitIntoParts(baseTris, NETS.base), lidParts = splitIntoParts(lidTris, NETS.lid);
  setNetInfo('base', baseTris, baseParts);
  setNetInfo('lid', lidTris, lidParts);
  viewer.setNets(NETS.base, baseParts, NETS.lid, lidParts);
  await loadFonts();
  buildPatterns();
  rebuild();
  await loadSaved();
  const wanted = new URLSearchParams(location.search).get('pattern');
  const meta = wanted && saved.find((m) => m.id === wanted);
  if (meta) await openSaved(meta).catch((e) => { $('#upload-note').textContent = e.message; });
  animateFold();
  document.body.classList.remove('loading');
}

init().catch((e) => {
  console.error(e);
  const hint = location.protocol === 'file:'
    ? 'Open it through the local server: python3 serve.py (see README).'
    : 'Try a hard refresh (Cmd+Shift+R) in case the browser is holding an old copy of a file.';
  $('#stats').textContent = `Error: ${e.message}. ${hint}`;
});

window.__giftbox = {
  state, rebuild: () => rebuild(), built: () => built, viewer: () => viewer, uploads, netInfo, addUploads, saved: () => saved, active: () => active, openSaved,
  setDesign: (id) => [...document.querySelectorAll('.pattern')][DESIGNS.findIndex((p) => p.id === id)].click(),
};
