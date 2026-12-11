// Manage patterns: every uploaded pattern, with rename, replace / remove a
// part, download, open in the generator and delete.

import { api, PART_FILE, PART_LABEL, nameFromFiles } from './store.js';
import { loadNets, thumbCrop } from './netinfo.js';
import { readPattern, mergeColours, rasterLevels, makeThumb } from './upload.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const other = (part) => (part === 'base' ? 'lid' : 'base');
const FALLBACK_BODY = '#f5f2ec';

let patterns = [];
let nets = null;

function say(msg) { $('#note').textContent = msg || ''; }

// Colours and thumbnail for a set of parts ({ base?, lid? } of readPattern results).
function analyse(parts) {
  const list = Object.values(parts).filter(Boolean);
  const merged = mergeColours(list, FALLBACK_BODY);
  const part = parts.lid ? 'lid' : 'base';
  const raster = rasterLevels(parts[part], nets.info[part], merged.source);
  return { colours: merged.hex, thumb: makeThumb(raster, merged.hex, thumbCrop(part, nets.nets[part], nets.info[part])), dropped: merged.dropped };
}

async function loadPart(meta, part) {
  const p = await readPattern(meta.files?.[part] || PART_FILE[part], await api.svgText(meta.id, part));
  p.adjust = { scale: 1, dx: 0, dy: 0, ...(meta.adjust?.[part] || {}) };
  return p;
}

async function refresh() {
  patterns = await api.list();
  render();
}

function render() {
  const list = $('#list');
  list.innerHTML = '';
  $('#empty').hidden = patterns.length > 0;
  for (const meta of [...patterns].reverse()) list.appendChild(card(meta));
}

function card(meta) {
  const el = document.createElement('article');
  el.className = 'card';
  const date = new Date(meta.created || Date.now()).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const onlyOne = Object.values(meta.parts).filter(Boolean).length <= 1;
  const partRow = (part) => {
    const has = meta.parts[part];
    return `<div class="part">
      <div class="who"><b>${PART_LABEL[part]}</b><span class="file${has ? '' : ' missing'}" title="${esc(meta.files?.[part] || '')}">${has ? esc(meta.files?.[part] || PART_FILE[part]) : 'not added'}</span></div>
      <span class="acts">
        ${has ? `<a href="${api.svgUrl(meta.id, part)}" download="${esc(meta.files?.[part] || PART_FILE[part])}">Download</a>` : ''}
        <label>${has ? 'Replace' : 'Add'}<input type="file" accept=".svg,image/svg+xml" data-replace="${part}"></label>
        ${has && !onlyOne ? `<button data-remove="${part}">Remove</button>` : ''}
      </span>
    </div>`;
  };
  el.innerHTML = `
    ${meta.thumb ? `<img class="thumb" src="${api.thumbUrl(meta)}" alt="">` : '<div class="thumb"></div>'}
    <div class="body">
      <input class="name" value="${esc(meta.name)}" maxlength="60" aria-label="Pattern name">
      <div class="meta">
        ${(meta.colours || []).map((c) => `<span class="sw" style="background:${c}" title="${c}"></span>`).join('')}
        <span>${(meta.colours || []).length} colour${(meta.colours || []).length === 1 ? '' : 's'}</span>
        <span class="gap"></span><span>Added ${date}</span>
      </div>
      <div class="parts">${partRow('base')}${partRow('lid')}</div>
      <div class="foot">
        <a class="open" href="/?pattern=${meta.id}">Open in generator</a>
        <span class="gap"></span>
        <button class="danger" data-delete>Delete</button>
      </div>
    </div>`;

  const busy = async (fn) => {
    say('');
    el.classList.add('busy');
    try { await fn(); } catch (e) { say(e.message); } finally { el.classList.remove('busy'); }
  };

  const name = $('.name', el);
  name.onchange = () => busy(async () => {
    const value = name.value.trim() || meta.name;
    await api.update(meta.id, { name: value });
    await refresh();
  });
  name.onkeydown = (e) => { if (e.key === 'Enter') name.blur(); };

  el.querySelectorAll('[data-replace]').forEach((inp) => {
    inp.onchange = () => busy(async () => {
      const file = inp.files[0];
      if (!file) return;
      const part = inp.dataset.replace;
      const fresh = await readPattern(file.name, await file.text());
      const parts = { [part]: fresh };
      if (meta.parts[other(part)]) parts[other(part)] = await loadPart(meta, other(part));
      const a = analyse(parts);
      await api.update(meta.id, { [part]: { name: file.name, svg: fresh.text }, colours: a.colours, adjust: { [part]: { scale: 1, dx: 0, dy: 0 } }, thumb: a.thumb });
      await refresh();
    });
  });

  el.querySelectorAll('[data-remove]').forEach((btn) => {
    btn.onclick = () => busy(async () => {
      const part = btn.dataset.remove;
      const a = analyse({ [other(part)]: await loadPart(meta, other(part)) });
      await api.update(meta.id, { [part]: null, colours: a.colours, thumb: a.thumb });
      await refresh();
    });
  });

  // Delete asks once more on the button itself.
  const del = $('[data-delete]', el);
  let armed = null;
  del.onclick = () => {
    if (!armed) {
      del.textContent = 'Delete for good?';
      del.classList.add('sure');
      armed = setTimeout(() => { del.textContent = 'Delete'; del.classList.remove('sure'); armed = null; }, 4000);
      return;
    }
    clearTimeout(armed);
    busy(async () => { await api.remove(meta.id); await refresh(); });
  };
  return el;
}

async function addFiles(files) {
  say('');
  const read = [];
  for (const f of files) {
    try { read.push(await readPattern(f.name, await f.text())); } catch (e) { say(e.message); }
  }
  if (!read.length) return;
  if (read.length > 2) say('Only the first two files were used: one pattern is a body and a lid.');
  const pair = read.slice(0, 2);
  if (pair.length === 2 && pair[0].guess === pair[1].guess) pair[1].guess = other(pair[0].guess);
  const parts = {};
  for (const p of pair) parts[p.guess] = p;
  const a = analyse(parts);
  const data = { name: nameFromFiles(pair.map((p) => p.name), patterns.length), colours: a.colours, thumb: a.thumb, adjust: {} };
  for (const part of Object.keys(parts)) data[part] = { name: parts[part].name, svg: parts[part].text };
  await api.create(data);
  if (a.dropped) say(`The artwork uses more than 4 colours; the ${a.dropped} smallest were merged into the nearest colour.`);
  await refresh();
}

async function init() {
  const drop = $('#drop');
  $('#files').onchange = (e) => { addFiles([...e.target.files]).catch((err) => say(err.message)); e.target.value = ''; };
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); addFiles([...e.dataTransfer.files].filter((f) => /\.svg$/i.test(f.name))).catch((err) => say(err.message)); };
  try {
    nets = await loadNets();
    await refresh();
  } catch (e) {
    say(`${e.message}. This page needs the generator's own server: python3 serve.py`);
  }
}

init();
window.__manage = { addFiles, refresh, patterns: () => patterns };
