// Box designs. Each design composes every face on its own (lid top, front,
// right, back, left, lid sides, bottom) instead of tiling one motif.
//
// Drawing is in "level space": level 0 is the box itself, level 1 is printed
// on top of it, level 2 on top of that... (max 3, i.e. 4 colours). A.lv(k)
// gives the tone for level k. Drawing a lower level over a higher one cuts it
// out, which is how the knock-out details (a "?" in a suit, stripes on a cane)
// are made.

import { paint, heart, star, circle, ellipse, rect, roundRect, snowflake, leaf, tone } from './art.js';

const TAU = Math.PI * 2;

// ---- helpers -------------------------------------------------------------------

function wrapAt(W, wrap, x, extent, fn) {
  fn(x);
  if (!wrap) return;
  if (x - extent < 0) fn(x + W);
  if (x + extent > W) fn(x - W);
}

function scatter(r, W, H, count, minDist, wrap, bleed = 0, accept = null) {
  const pts = [];
  const x0 = wrap ? 0 : -bleed, x1 = wrap ? W : W + bleed;
  for (let t = 0; t < count * 80 && pts.length < count; t++) {
    const p = [x0 + r() * (x1 - x0), -bleed + r() * (H + 2 * bleed)];
    if (accept && !accept(p)) continue;
    const ok = pts.every((q) => {
      let dx = Math.abs(q[0] - p[0]);
      if (wrap) dx = Math.min(dx, W - dx);
      return Math.hypot(dx, q[1] - p[1]) >= minDist;
    });
    if (ok) pts.push(p);
  }
  return pts;
}

// Background that runs continuously round the box: on wall and lid-side faces
// it is drawn in strip coordinates, so neighbouring faces line up.
function bg(ctx, W, H, A, fn) {
  if (A.layer === 'focal') return;
  if (A.strip) {
    ctx.save();
    ctx.translate(-A.strip.x, 0);
    fn(ctx, A.strip.W, H, true);
    ctx.restore();
  } else fn(ctx, W, H, false);
}

const weightFor = (font) => (/(Pacifico|Lobster|Creepster|Archivo Black)/.test(font) ? 400 : 700);

// Text fitted into maxW x maxH, split onto two lines when that reads bigger.
// halo: clears a band round the letters to the box colour so busy backgrounds
// don't touch the text.
function text(ctx, A, str, x, y, o) {
  if (!str) return;
  const font = o.font;
  const weight = o.weight || weightFor(font);
  const set = (size) => { ctx.font = `${weight} ${size}px ${font}`; };
  const width = (s, size) => { set(size); return ctx.measureText(s).width; };
  let lines = [str];
  let size = Math.min(o.size, (o.size * o.maxW) / width(str, o.size));
  const words = str.trim().split(/\s+/);
  if ((o.lines || 1) > 1 && words.length > 1 && size < o.size * 0.75) {
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const l = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
      const s = Math.min(o.size * 0.82, ...l.map((t) => (o.size * o.maxW) / width(t, o.size)));
      if (!best || s > best.s) best = { l, s };
    }
    if (best.s > size * 1.15) { lines = best.l; size = best.s; }
  }
  set(size);
  ctx.textAlign = o.align || 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const lh = size * 1.02;
  lines.forEach((line, i) => {
    const ly = y + (i - (lines.length - 1) / 2) * lh + size * 0.05;
    if (o.halo) { ctx.lineWidth = o.halo; ctx.strokeStyle = tone(A.lv(0)); ctx.strokeText(line, x, ly); }
    if (o.outline != null) { ctx.lineWidth = o.outlineW || 1.6; ctx.strokeStyle = tone(o.outline); ctx.strokeText(line, x, ly); }
    ctx.fillStyle = tone(o.fill);
    ctx.fillText(line, x, ly);
  });
  return size * lines.length;
}

// ---- shapes ------------------------------------------------------------------------

const diamond = (cx, cy, w, h) => (c) => { c.moveTo(cx, cy - h / 2); c.lineTo(cx + w / 2, cy); c.lineTo(cx, cy + h / 2); c.lineTo(cx - w / 2, cy); c.closePath(); };

const club = (cx, cy, s) => (c) => {
  const r = s * 0.25;
  for (const [dx, dy] of [[0, -0.27], [-0.27, 0.07], [0.27, 0.07]]) { c.moveTo(cx + dx * s + r, cy + dy * s); c.arc(cx + dx * s, cy + dy * s, r, 0, TAU); }
  c.moveTo(cx, cy - s * 0.05);
  c.quadraticCurveTo(cx + s * 0.04, cy + s * 0.32, cx + s * 0.2, cy + s * 0.52);
  c.lineTo(cx - s * 0.2, cy + s * 0.52);
  c.quadraticCurveTo(cx - s * 0.04, cy + s * 0.32, cx, cy - s * 0.05);
  c.closePath();
};

const spade = (cx, cy, s) => (c) => {
  heart(cx, cy - s * 0.02, s * 0.82, Math.PI)(c);
  c.moveTo(cx, cy + s * 0.05);
  c.quadraticCurveTo(cx + s * 0.04, cy + s * 0.34, cx + s * 0.18, cy + s * 0.52);
  c.lineTo(cx - s * 0.18, cy + s * 0.52);
  c.quadraticCurveTo(cx - s * 0.04, cy + s * 0.34, cx, cy + s * 0.05);
  c.closePath();
};

function tree(ctx, x, y, h, t) {
  paint(ctx, rect(x - h * 0.07, y + h * 0.3, h * 0.14, h * 0.2), t);
  paint(ctx, (c) => {
    c.moveTo(x, y - h * 0.5);
    c.lineTo(x + h * 0.28, y - h * 0.05); c.lineTo(x + h * 0.14, y - h * 0.05);
    c.lineTo(x + h * 0.38, y + h * 0.32); c.lineTo(x - h * 0.38, y + h * 0.32);
    c.lineTo(x - h * 0.14, y - h * 0.05); c.lineTo(x - h * 0.28, y - h * 0.05);
    c.closePath();
  }, t);
}

function stroke(ctx, path, t, w) { paint(ctx, path, null, t, w); }

// ---- 1. Peekaboo: a big friendly critter peeks in from a corner of each face --------

function critter(ctx, A, kind, cx, cy, R, rot) {
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
  const O = A.lv(1), F = A.lv(2), C = A.lv(3), B = A.lv(0);
  const ol = Math.max(1.4, R * 0.05);
  let ears = [], inner = [];
  if (kind === 'bear') {
    ears = [circle(-R * 0.72, -R * 0.68, R * 0.32), circle(R * 0.72, -R * 0.68, R * 0.32)];
    inner = [circle(-R * 0.72, -R * 0.68, R * 0.15), circle(R * 0.72, -R * 0.68, R * 0.15)];
  } else if (kind === 'cat') {
    const tri = (sx) => (c) => { c.moveTo(sx * R * 0.92, -R * 0.3); c.lineTo(sx * R * 0.7, -R * 1.18); c.lineTo(sx * R * 0.2, -R * 0.88); c.closePath(); };
    ears = [tri(-1), tri(1)];
    const t2 = (sx) => (c) => { c.moveTo(sx * R * 0.74, -R * 0.55); c.lineTo(sx * R * 0.7, -R * 1.02); c.lineTo(sx * R * 0.42, -R * 0.82); c.closePath(); };
    inner = [t2(-1), t2(1)];
  } else if (kind === 'bunny') {
    ears = [ellipse(-R * 0.36, -R * 1.2, R * 0.22, R * 0.6, -0.18), ellipse(R * 0.36, -R * 1.2, R * 0.22, R * 0.6, 0.18)];
    inner = [ellipse(-R * 0.36, -R * 1.2, R * 0.1, R * 0.42, -0.18), ellipse(R * 0.36, -R * 1.2, R * 0.1, R * 0.42, 0.18)];
  } else if (kind === 'frog') {
    ears = [circle(-R * 0.46, -R * 0.78, R * 0.34), circle(R * 0.46, -R * 0.78, R * 0.34)];
  }
  for (const e of ears) paint(ctx, e, O, O, ol * 2);
  paint(ctx, circle(0, 0, R), O, O, ol * 2);
  for (const e of ears) paint(ctx, e, F);
  paint(ctx, circle(0, 0, R), F);
  for (const e of inner) paint(ctx, e, C);

  if (kind === 'frog') {
    for (const sx of [-1, 1]) {
      paint(ctx, circle(sx * R * 0.46, -R * 0.78, R * 0.2), B, O, ol);
      paint(ctx, circle(sx * R * 0.46, -R * 0.74, R * 0.09), O);
    }
    stroke(ctx, (c) => { c.moveTo(-R * 0.5, R * 0.1); c.quadraticCurveTo(0, R * 0.55, R * 0.5, R * 0.1); }, O, ol);
  } else {
    for (const sx of [-1, 1]) paint(ctx, circle(sx * R * 0.34, -R * 0.06, R * 0.08), O);
  }
  for (const sx of [-1, 1]) paint(ctx, ellipse(sx * R * 0.58, R * 0.22, R * 0.15, R * 0.09), C);
  if (kind === 'bear') {
    paint(ctx, ellipse(0, R * 0.3, R * 0.3, R * 0.22), B, O, ol);
    paint(ctx, ellipse(0, R * 0.2, R * 0.1, R * 0.07), O);
    stroke(ctx, (c) => { c.moveTo(0, R * 0.26); c.lineTo(0, R * 0.36); c.moveTo(-R * 0.1, R * 0.38); c.quadraticCurveTo(0, R * 0.46, R * 0.1, R * 0.38); }, O, ol * 0.8);
  } else if (kind === 'cat') {
    paint(ctx, (c) => { c.moveTo(-R * 0.08, R * 0.14); c.lineTo(R * 0.08, R * 0.14); c.lineTo(0, R * 0.24); c.closePath(); }, O);
    stroke(ctx, (c) => {
      c.moveTo(-R * 0.14, R * 0.3); c.quadraticCurveTo(-R * 0.07, R * 0.38, 0, R * 0.28); c.quadraticCurveTo(R * 0.07, R * 0.38, R * 0.14, R * 0.3);
      for (const sx of [-1, 1]) for (const dy of [-0.04, 0.08]) { c.moveTo(sx * R * 0.78, R * (0.2 + dy)); c.lineTo(sx * R * 1.05, R * (0.16 + dy * 1.6)); }
    }, O, ol * 0.8);
  } else if (kind === 'bunny') {
    paint(ctx, ellipse(0, R * 0.2, R * 0.08, R * 0.06), C);
    stroke(ctx, (c) => { c.moveTo(0, R * 0.26); c.lineTo(0, R * 0.34); c.moveTo(-R * 0.1, R * 0.38); c.quadraticCurveTo(0, R * 0.32, R * 0.1, R * 0.38); }, O, ol * 0.8);
  }
  ctx.restore();
}

const peekaboo = {
  id: 'peekaboo', name: 'Peekaboo',
  colors: ['#fbfaf6', '#23264a', '#8ec5ff', '#ff9bb3'],
  texts: { big: 'Emma', small: 'a little something for you' },
  fonts: { big: '"Fredoka", sans-serif', small: '"Fredoka", sans-serif' },
  draw(ctx, face, W, H, A) {
    if (A.layer === 'bg') return;
    const f = A.fonts;
    if (face === 'lidTop') {
      critter(ctx, A, 'bear', W * 0.7, H * 0.78, W * 0.3, -0.35);
      text(ctx, A, A.texts.big, 7, 15, { font: f.big, size: 13, maxW: W * 0.6, fill: A.lv(1), align: 'left' });
      text(ctx, A, A.texts.small, 7, 25, { font: f.small, size: 5, maxW: W * 0.5, fill: A.lv(1), align: 'left' });
    } else if (face === 'front') {
      critter(ctx, A, 'cat', W * 0.26, H * 0.84, H * 0.42, 0.25);
      text(ctx, A, A.texts.big, W - 5, 9, { font: f.big, size: 8, maxW: W * 0.45, fill: A.lv(1), align: 'right' });
    } else if (face === 'right') critter(ctx, A, 'bunny', W * 0.84, H * 0.78, H * 0.38, -0.4);
    else if (face === 'back') critter(ctx, A, 'frog', W * 0.5, H * 0.98, H * 0.46, 0);
    else if (face === 'left') critter(ctx, A, 'bear', W * 0.14, H * 0.55, H * 0.38, 0.5);
    else if (face === 'bottom') critter(ctx, A, 'bear', W / 2, H * 0.58, W * 0.28, 0);
    else bg(ctx, W, H, A, (c, w, h) => { const n = Math.round(w / 9); for (let i = 0; i < n; i++) paint(c, circle((i + 0.5) * (w / n), h / 2, 1.4), A.lv(2)); });
  },
};

// ---- 2. Doodle: playful scribbles on a bright box with a big bold name ---------------

function doodles(ctx, W, H, A, wrap) {
  const s = A.s;
  const pts = scatter(A.r, W, H, Math.round((W * H) / (85 * s * s)), 7.5 * s, wrap, 3);
  const lw = 1.5;
  for (const [x, y] of pts) {
    const type = Math.floor(A.r() * 6), rot = A.r() * TAU, z = (3.2 + A.r() * 1.8) * s;
    wrapAt(W, wrap, x, z + 2, (xx) => {
      ctx.save(); ctx.translate(xx, y); ctx.rotate(rot);
      const t = A.lv(1);
      if (type === 0) paint(ctx, circle(0, 0, z * 0.32), t);
      else if (type === 1) stroke(ctx, circle(0, 0, z * 0.55), t, lw);
      else if (type === 2) stroke(ctx, (c) => { c.moveTo(-z * 0.5, -z * 0.5); c.lineTo(z * 0.5, z * 0.5); c.moveTo(z * 0.5, -z * 0.5); c.lineTo(-z * 0.5, z * 0.5); }, t, lw);
      else if (type === 3) stroke(ctx, (c) => { c.moveTo(-z, 0); c.bezierCurveTo(-z * 0.5, -z * 0.9, 0, z * 0.9, z * 0.5, 0); c.quadraticCurveTo(z * 0.8, -z * 0.45, z, -z * 0.1); }, t, lw);
      else if (type === 4) stroke(ctx, (c) => { c.moveTo(-z, z * 0.3); c.lineTo(-z * 0.5, -z * 0.3); c.lineTo(0, z * 0.3); c.lineTo(z * 0.5, -z * 0.3); c.lineTo(z, z * 0.3); }, t, lw);
      else stroke(ctx, (c) => c.arc(0, 0, z * 0.6, 0.3, Math.PI - 0.3), t, lw);
      ctx.restore();
    });
  }
}

const doodle = {
  id: 'doodle', name: 'Doodle',
  colors: ['#36b24a', '#86dc8f', '#ffffff'],
  texts: { big: 'EMMA', small: 'HAPPY BIRTHDAY' },
  fonts: { big: '"Fredoka", sans-serif', small: '"Fredoka", sans-serif' },
  draw(ctx, face, W, H, A) {
    bg(ctx, W, H, A, (c, w, h, wrap) => doodles(c, w, h, A, wrap));
    if (A.layer === 'bg') return;
    const top = A.lv(A.n - 1);
    if (face === 'lidTop') {
      text(ctx, A, A.texts.big.toUpperCase(), W / 2, H * 0.42, { font: A.fonts.big, size: 19, maxW: W - 12, fill: top, halo: 3.4, lines: 2 });
      text(ctx, A, A.texts.small.toUpperCase(), W / 2, H * 0.7, { font: A.fonts.small, size: 6.5, maxW: W - 16, fill: top, halo: 3 });
    } else if (face === 'front') {
      text(ctx, A, A.texts.small.toUpperCase(), W / 2, H / 2, { font: A.fonts.small, size: 11, maxW: W - 10, fill: top, halo: 3.2, lines: 2 });
    }
  },
};

// ---- 3. Mystery: one giant shape per face, cropped by the edges, with a "?" -------------

const mystery = {
  id: 'mystery', name: 'Mystery',
  colors: ['#d62b2b', '#fbf7f0'],
  texts: { big: 'Emma', small: 'open me' },
  fonts: { big: '"Playfair Display", serif', small: '"Playfair Display", serif' },
  draw(ctx, face, W, H, A) {
    if (A.layer === 'bg') return;
    const S = A.lv(1), cut = A.n > 2 ? A.lv(2) : A.lv(0);
    const q = (x, y, size) => text(ctx, A, '?', x, y, { font: '"Playfair Display", serif', size, maxW: size, fill: cut });
    if (face === 'lidTop') {
      paint(ctx, club(W * 0.5, H * 0.44, W * 1.0), S);
      text(ctx, A, A.texts.big, W * 0.5, H * 0.43, { font: A.fonts.big, size: 15, maxW: W * 0.62, fill: cut });
    } else if (face === 'front') {
      paint(ctx, diamond(W * 0.6, H * 0.5, W * 0.95, H * 1.35), S);
      q(W * 0.6, H * 0.52, H * 0.45);
      text(ctx, A, A.texts.small, 5, H - 6, { font: A.fonts.small, size: 6, maxW: W * 0.3, fill: S, align: 'left' });
    } else if (face === 'right') {
      paint(ctx, spade(W * 0.32, H * 0.42, H * 1.3), S);
      q(W * 0.32, H * 0.4, H * 0.36);
    } else if (face === 'back') {
      paint(ctx, heart(W * 0.58, H * 0.62, H * 1.3, 0.18), S);
      q(W * 0.58, H * 0.52, H * 0.36);
    } else if (face === 'left') {
      text(ctx, A, '?', W * 0.5, H * 0.52, { font: '"Playfair Display", serif', size: H * 1.05, maxW: H, fill: S });
    } else if (face === 'bottom') {
      text(ctx, A, '?', W / 2, H / 2, { font: '"Playfair Display", serif', size: H * 0.4, maxW: H, fill: S });
    } else {
      bg(ctx, W, H, A, (c, w, h) => {
        const n = Math.round(w / 9), shapes = [club, diamond, spade, null];
        for (let i = 0; i < n; i++) {
          const x = (i + 0.5) * (w / n), k = i % 4, sz = h * 0.6;
          if (k === 1) paint(c, diamond(x, h / 2, sz * 0.65, sz), S);
          else if (k === 3) paint(c, heart(x, h / 2 + sz * 0.05, sz * 0.9), S);
          else paint(c, shapes[k](x, h / 2 - sz * 0.05, sz * 0.95), S);
        }
      });
    }
  },
};

// ---- 4. Harlequin: diamond grid with little stars and a label plate -------------------

function harlequin(ctx, W, H, A, wrap) {
  let dw = 14 * A.s;
  if (wrap) dw = W / Math.round(W / dw);
  const dh = dw * 1.45;
  for (let j = -1; j * dh < H + dh; j++) {
    for (let i = -1; i * dw < W + dw; i++) {
      const cx = i * dw, cy = j * dh;
      paint(ctx, diamond(cx, cy, dw, dh), A.lv(1));
      paint(ctx, star(cx, cy, dw * 0.16, 5, 0.45), A.lv(2));
      paint(ctx, circle(cx + dw / 2, cy, 1.1), A.lv(3));
    }
  }
}

function plaque(ctx, A, cx, cy, w, h) {
  const notch = Math.min(w, h) * 0.16;
  const shape = (inset) => (c) => {
    const x0 = cx - w / 2 + inset, x1 = cx + w / 2 - inset, y0 = cy - h / 2 + inset, y1 = cy + h / 2 - inset, r = notch;
    c.moveTo(x0 + r, y0); c.lineTo(x1 - r, y0); c.arc(x1, y0, r, Math.PI, Math.PI / 2, true);
    c.lineTo(x1, y1 - r); c.arc(x1, y1, r, -Math.PI / 2, Math.PI, true);
    c.lineTo(x0 + r, y1); c.arc(x0, y1, r, 0, -Math.PI / 2, true);
    c.lineTo(x0, y0 + r); c.arc(x0, y0, r, Math.PI / 2, 0, true);
    c.closePath();
  };
  paint(ctx, shape(-1.8), A.lv(3));
  paint(ctx, shape(0), A.lv(0));
  stroke(ctx, shape(2.2), A.lv(1), 0.9);
}

const harlequinDesign = {
  id: 'harlequin', name: 'Harlequin',
  colors: ['#f3ead7', '#2f5d3a', '#d9a93b', '#7a1f2b'],
  texts: { big: 'Emma', small: 'WITH LOVE' },
  fonts: { big: '"Dancing Script", cursive', small: '"Cinzel Decorative", serif' },
  draw(ctx, face, W, H, A) {
    bg(ctx, W, H, A, (c, w, h, wrap) => harlequin(c, w, h, A, wrap));
    if (A.layer === 'bg') return;
    if (face === 'lidTop') {
      plaque(ctx, A, W / 2, H / 2, W * 0.7, H * 0.4);
      text(ctx, A, A.texts.big, W / 2, H * 0.46, { font: A.fonts.big, size: 15, maxW: W * 0.56, fill: A.lv(1) });
      text(ctx, A, A.texts.small, W / 2, H * 0.6, { font: A.fonts.small, size: 4.8, maxW: W * 0.5, fill: A.lv(3) });
    } else if (face === 'front' && A.texts.small) {
      plaque(ctx, A, W / 2, H / 2, W * 0.66, H * 0.3);
      text(ctx, A, A.texts.small, W / 2, H / 2, { font: A.fonts.small, size: 6, maxW: W * 0.5, fill: A.lv(3) });
    }
  },
};

// ---- 5. Festive: a sprinkle of little trees and stars with bold lettering -------------

function festiveIcons(ctx, W, H, A, wrap) {
  const s = A.s;
  for (const [x, y] of scatter(A.r, W, H, Math.round((W * H) / (115 * s * s)), 9 * s, wrap, 3)) {
    const kind = A.r();
    wrapAt(W, wrap, x, 5 * s, (xx) => {
      if (kind < 0.36) tree(ctx, xx, y, (6 + A.r() * 2) * s, A.lv(1));
      else if (kind < 0.6) paint(ctx, star(xx, y, 2.2 * s, 5, 0.45, A.r()), A.lv(2));
      else if (kind < 0.8) snowflake(ctx, xx, y, 2.6 * s, A.lv(2), 0.9, A.r());
      else paint(ctx, circle(xx, y, 1.0 * s), A.lv(A.r() < 0.5 ? 1 : 2));
    });
  }
}

const festive = {
  id: 'festive', name: 'Festive',
  colors: ['#c8262c', '#1f6b3a', '#f6ecd5'],
  texts: { big: 'Christmas Box', small: 'for Emma' },
  fonts: { big: '"Archivo Black", sans-serif', small: '"Pacifico", cursive' },
  draw(ctx, face, W, H, A) {
    bg(ctx, W, H, A, (c, w, h, wrap) => festiveIcons(c, w, h, A, wrap));
    if (A.layer === 'bg') return;
    const top = A.lv(A.n - 1);
    if (face === 'lidTop') {
      text(ctx, A, A.texts.big.toUpperCase(), W / 2, H * 0.44, { font: A.fonts.big, size: 15, maxW: W - 14, fill: top, halo: 3.4, lines: 2 });
      text(ctx, A, A.texts.small, W / 2, H * 0.72, { font: A.fonts.small, size: 8, maxW: W * 0.6, fill: top, halo: 3 });
    } else if (face === 'front') {
      text(ctx, A, A.texts.small, W / 2, H / 2, { font: A.fonts.small, size: 13, maxW: W - 14, fill: top, halo: 3.2 });
    }
  },
};

// ---- 6. Candy cane: canes, holly and gold stars ----------------------------------------

function cane(ctx, A, x, y, L, rot) {
  const w = 2.8, r = L * 0.2;
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  const path = (c) => { c.moveTo(0, L / 2); c.lineTo(0, -L / 2 + r); c.arc(r, -L / 2 + r, r, Math.PI, 0); c.lineTo(2 * r, -L / 2 + r * 1.5); };
  stroke(ctx, path, A.lv(1), w);
  // diagonal stripes cut back to the box colour
  for (let t = L / 2 - 1.6; t > -L / 2 + r; t -= 3.2) stroke(ctx, (c) => { c.moveTo(-w / 2, t + 0.9); c.lineTo(w / 2, t - 0.9); }, A.lv(0), 1.0);
  for (let a = Math.PI + 0.45; a < TAU - 0.2; a += 0.75) {
    const ci = [r + Math.cos(a) * (r - w / 2), -L / 2 + r + Math.sin(a) * (r - w / 2)];
    const co = [r + Math.cos(a + 0.25) * (r + w / 2), -L / 2 + r + Math.sin(a + 0.25) * (r + w / 2)];
    stroke(ctx, (c) => { c.moveTo(...ci); c.lineTo(...co); }, A.lv(0), 1.0);
  }
  ctx.restore();
}

function holly(ctx, A, x, y, s, rot) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  const spiky = (ang) => (c) => {
    c.save(); c.rotate(ang);
    const L = 7 * s, n = 3;
    c.moveTo(0, 0);
    for (let i = 1; i <= n; i++) c.lineTo((L * (i - 0.5)) / n, -2.6 * s), c.lineTo((L * i) / n, -1.2 * s);
    c.lineTo(L, 0);
    for (let i = n; i >= 1; i--) c.lineTo((L * (i - 0.5)) / n, 2.6 * s), c.lineTo((L * (i - 1)) / n, 1.2 * s);
    c.closePath(); c.restore();
  };
  paint(ctx, spiky(-0.5), A.lv(2));
  paint(ctx, spiky(-2.6), A.lv(2));
  for (const [dx, dy] of [[0, 0], [1.9, 1.2], [-0.4, 2.2]]) { paint(ctx, circle(dx * s, dy * s, 1.25 * s), A.lv(1)); paint(ctx, circle(dx * s, dy * s, 0.6 * s), A.lv(0)); }
  ctx.restore();
}

const candy = {
  id: 'candy', name: 'Candy cane',
  colors: ['#c4161c', '#fbf7f0', '#2e7d32', '#e8b730'],
  texts: { big: 'Happy Holidays', small: 'Emma' },
  fonts: { big: '"Pacifico", cursive', small: '"Fredoka", sans-serif' },
  draw(ctx, face, W, H, A) {
    bg(ctx, W, H, A, (c, w, h, wrap) => {
      const s = A.s;
      for (const [x, y] of scatter(A.r, w, h, Math.round((w * h) / (270 * s * s)), 15 * s, wrap, 4)) {
        const k = A.r(), rot = (A.r() - 0.5) * 1.6;
        wrapAt(w, wrap, x, 9 * s, (xx) => {
          if (k < 0.4) cane(c, A, xx, y, 15 * s, rot);
          else if (k < 0.75) holly(c, A, xx, y, s, rot * 2);
          else paint(c, star(xx, y, 2.4 * s, 5, 0.45, rot), A.lv(3));
        });
      }
    });
    if (A.layer === 'bg') return;
    if (face === 'lidTop') {
      text(ctx, A, A.texts.big, W / 2, H * 0.44, { font: A.fonts.big, size: 15, maxW: W - 14, fill: A.lv(1), halo: 3.6, lines: 2 });
      text(ctx, A, A.texts.small, W / 2, H * 0.74, { font: A.fonts.small, size: 8, maxW: W * 0.6, fill: A.lv(3), halo: 3 });
    } else if (face === 'front') {
      text(ctx, A, A.texts.small, W / 2, H / 2, { font: A.fonts.small, size: 12, maxW: W - 14, fill: A.lv(1), halo: 3.2 });
    }
  },
};

// ---- 7. Love letter: candy stripes, a wavy frame, stamp and bow -----------------------

function stripes(ctx, W, H, A, wrap) {
  let p = 7 * A.s;
  if (wrap) p = W / Math.round(W / p);
  for (let x = 0; x < W + p; x += p) paint(ctx, rect(x, -1, p * 0.42, H + 2), A.lv(1));
}

function wavyRect(x0, y0, x1, y1, amp, period) {
  return (c) => {
    const edge = (ax, ay, bx, by) => {
      const L = Math.hypot(bx - ax, by - ay), n = Math.max(2, Math.round(L / period)), nx = -(by - ay) / L, ny = (bx - ax) / L;
      for (let i = 0; i <= n * 8; i++) {
        const t = i / (n * 8), w = Math.sin(t * n * TAU) * amp;
        c.lineTo(ax + (bx - ax) * t + nx * w, ay + (by - ay) * t + ny * w);
      }
    };
    c.moveTo(x0, y0); edge(x0, y0, x1, y0); edge(x1, y0, x1, y1); edge(x1, y1, x0, y1); edge(x0, y1, x0, y0); c.closePath();
  };
}

function bow(ctx, A, x, y, s, t) {
  paint(ctx, (c) => { c.moveTo(x, y); c.bezierCurveTo(x - s, y - s * 0.7, x - s, y + s * 0.7, x, y); c.bezierCurveTo(x + s, y - s * 0.7, x + s, y + s * 0.7, x, y); }, t);
  paint(ctx, (c) => { c.moveTo(x - 0.6, y); c.lineTo(x - s * 0.5, y + s * 0.9); c.lineTo(x - s * 0.2, y + s * 0.8); c.lineTo(x, y + 0.5); c.lineTo(x + s * 0.2, y + s * 0.8); c.lineTo(x + s * 0.5, y + s * 0.9); c.lineTo(x + 0.6, y); c.closePath(); }, t);
  paint(ctx, circle(x, y, s * 0.18), A.lv(2));
}

function stamp(ctx, A, x, y, s, rot) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  paint(ctx, (c) => {
    const n = 6, r = s / (2 * n);
    c.moveTo(-s / 2, -s / 2);
    for (let i = 0; i < n; i++) c.arc(-s / 2 + r * (2 * i + 1), -s / 2, r, Math.PI, 0, true);
    for (let i = 0; i < n; i++) c.arc(s / 2, -s / 2 + r * (2 * i + 1), r, -Math.PI / 2, Math.PI / 2, true);
    for (let i = 0; i < n; i++) c.arc(s / 2 - r * (2 * i + 1), s / 2, r, 0, Math.PI, true);
    for (let i = 0; i < n; i++) c.arc(-s / 2, s / 2 - r * (2 * i + 1), r, Math.PI / 2, -Math.PI / 2, true);
    c.closePath();
  }, A.lv(3));
  stroke(ctx, rect(-s * 0.32, -s * 0.32, s * 0.64, s * 0.64), A.lv(2), 0.8);
  paint(ctx, heart(0, 0.4, s * 0.38), A.lv(2));
  ctx.restore();
}

const loveLetter = {
  id: 'love', name: 'Love letter',
  colors: ['#fde2e8', '#f5b3c3', '#e1232f', '#ffffff'],
  texts: { big: 'Love Box', small: 'for Emma' },
  fonts: { big: '"Lobster", cursive', small: '"Dancing Script", cursive' },
  draw(ctx, face, W, H, A) {
    bg(ctx, W, H, A, (c, w, h, wrap) => stripes(c, w, h, A, wrap));
    if (A.layer === 'bg') return;
    if (face === 'lidTop') {
      const m = 6;
      paint(ctx, rect(m, m, W - 2 * m, H - 2 * m), A.lv(0));
      stroke(ctx, wavyRect(m, m, W - m, H - m, 0.8, 5), A.lv(2), 1.2);
      stamp(ctx, A, 17, 17, 12, -0.12);
      bow(ctx, A, W - 17, 15, 6.5, A.lv(1));
      text(ctx, A, A.texts.big, W / 2, 31, { font: A.fonts.big, size: 12, maxW: W - 22, fill: A.lv(2) });
      paint(ctx, heart(W / 2, H * 0.62, 22), A.lv(3), A.lv(3), 3.2);
      paint(ctx, heart(W / 2, H * 0.62, 22), A.lv(2));
      text(ctx, A, A.texts.small, W / 2, H - 14, { font: A.fonts.small, size: 7, maxW: W * 0.6, fill: A.lv(2) });
    } else if (face === 'front') {
      paint(ctx, roundRect(W * 0.18, H * 0.3, W * 0.64, H * 0.4, 5), A.lv(0));
      stroke(ctx, wavyRect(W * 0.18, H * 0.3, W * 0.82, H * 0.7, 0.6, 4.5), A.lv(2), 1.1);
      text(ctx, A, A.texts.small, W / 2, H / 2, { font: A.fonts.small, size: 9, maxW: W * 0.54, fill: A.lv(2) });
    } else if (face === 'right' || face === 'left') {
      bow(ctx, A, W / 2, H * 0.42, 15, A.lv(2));
    } else if (face === 'back') {
      paint(ctx, heart(W / 2, H / 2, 18), A.lv(3), A.lv(3), 3);
      paint(ctx, heart(W / 2, H / 2, 18), A.lv(2));
    }
  },
};

// ---- 8. Sprinkle: hearts gathered at the corners, quiet middle for a name -------------

function sprinkle(ctx, W, H, A, big) {
  const s = A.s;
  A = { ...A, r: A.rFace }; // every face gets its own arrangement
  const edgeness = ([x, y]) => {
    const d = Math.max(Math.abs(x - W / 2) / (W / 2), Math.abs(y - H / 2) / (H / 2));
    const k = Math.min(1, Math.max(0, (d - 0.3) / 0.6));
    return A.r() < k * k;
  };
  const pts = scatter(A.r, W, H, Math.round((W * H) / (60 * s * s)), (big ? 8 : 6) * s, false, 6, edgeness);
  const items = pts.map(([x, y]) => ({ x, y, size: ((big ? 6 : 4) + A.r() * (big ? 10 : 7)) * s, k: A.r() < 0.55 ? 1 : 2, rot: (A.r() - 0.5) * 1.2 }));
  items.sort((a, b) => a.k - b.k);
  for (const h of items) paint(ctx, heart(h.x, h.y, h.size, h.rot), A.lv(h.k));
}

const sprinkleDesign = {
  id: 'sprinkle', name: 'Sprinkle',
  colors: ['#fbf7f3', '#f4a6ad', '#e23b3b'],
  texts: { big: 'EMMA', small: 'with love' },
  fonts: { big: '"Playfair Display", serif', small: '"Fredoka", sans-serif' },
  draw(ctx, face, W, H, A) {
    if (face === 'lidTop') {
      sprinkle(ctx, W, H, A, false);
      text(ctx, A, A.texts.big, W / 2, H * 0.47, { font: A.fonts.big, size: 10, maxW: W * 0.6, fill: A.lv(A.n - 1) });
      text(ctx, A, A.texts.small, W / 2, H * 0.58, { font: A.fonts.small, size: 5, maxW: W * 0.5, fill: A.lv(1) });
    } else if (A.strip && face.startsWith('lid')) {
      bg(ctx, W, H, A, (c, w, h, wrap) => {
        for (const [x, y] of scatter(A.r, w, h, Math.round(w / 9), 8, wrap, 2)) wrapAt(w, wrap, x, 6, (xx) => paint(c, heart(xx, y, 4 + A.r() * 5, (A.r() - 0.5)), A.lv(1 + (A.r() < 0.4))));
      });
    } else if (A.layer !== 'focal') sprinkle(ctx, W, H, A, true);
  },
};

// On the box walls the lid covers the top strip (A.top mm). The background runs over
// the whole wall, right up to the rim; the focal composition (critter, big shape,
// lettering) is laid out in the part that stays visible below the lid.
function belowLid(design) {
  return {
    ...design,
    draw(ctx, face, W, H, A) {
      const T = A.top || 0;
      if (!T) return design.draw(ctx, face, W, H, A);
      design.draw(ctx, face, W, H, { ...A, layer: 'bg' });
      ctx.save();
      ctx.translate(0, T);
      design.draw(ctx, face, W, H - T, { ...A, layer: 'focal' });
      ctx.restore();
    },
  };
}

export const DESIGNS = [peekaboo, doodle, mystery, harlequinDesign, festive, candy, loveLetter, sprinkleDesign].map(belowLid);

// Friendly filament names for colours (nearest match).
const NAMED = [
  ['White', '#f8f6f1'], ['Black', '#1d1d1f'], ['Red', '#d42a2a'], ['Pink', '#f5a6b6'], ['Pale pink', '#fde2e8'], ['Orange', '#f07c1a'],
  ['Yellow', '#f7d23b'], ['Gold', '#d9a93b'], ['Green', '#36b24a'], ['Light green', '#86dc8f'], ['Dark green', '#1f6b3a'],
  ['Teal', '#2a9d8f'], ['Sky blue', '#8ec5ff'], ['Blue', '#2f5fd0'], ['Navy', '#23264a'], ['Purple', '#6a3fa0'],
  ['Burgundy', '#7a1f2b'], ['Grey', '#8a8a8a'], ['Brown', '#7a4a2a'], ['Cream', '#f3ead7'], ['Lavender', '#c9b6ef'],
];
export function colourName(hex) {
  const v = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const c = v(hex);
  let best = NAMED[0], bd = Infinity;
  for (const n of NAMED) {
    const d = v(n[1]).reduce((s, x, i) => s + (x - c[i]) ** 2, 0);
    if (d < bd) { bd = d; best = n; }
  }
  return best[0];
}
