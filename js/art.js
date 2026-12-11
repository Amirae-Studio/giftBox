// Drawing primitives for "tone space" artwork.
// Every panel is drawn on a canvas in millimetres. Grey level = height:
// black (0) leaves the panel flat in the body colour, white (1) is the full
// relief in the lightest filament. Themes draw with ink(i), the tone that
// shows filament i at full strength.

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const tone = (t) => {
  const v = Math.round(Math.max(0, Math.min(1, t)) * 255);
  return `rgb(${v},${v},${v})`;
};

export function radial(ctx, x, y, r0, r1, stops) {
  const g = ctx.createRadialGradient(x, y, r0, x, y, r1);
  for (const [o, t] of stops) g.addColorStop(o, tone(t));
  return g;
}
export function linear(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [o, t] of stops) g.addColorStop(o, tone(t));
  return g;
}

export function paint(ctx, path, fill, stroke, width) {
  ctx.beginPath();
  path(ctx);
  if (fill != null) { ctx.fillStyle = typeof fill === 'number' ? tone(fill) : fill; ctx.fill(); }
  if (stroke != null) {
    ctx.lineWidth = width || 1;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = typeof stroke === 'number' ? tone(stroke) : stroke;
    ctx.stroke();
  }
}

// ---- shapes (path builders; call inside paint) -----------------------------

export const heart = (x, y, s, rot = 0) => (ctx) => {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s / 2, s / 2);
  ctx.moveTo(0, 0.95);
  ctx.bezierCurveTo(-0.15, 0.82, -1.0, 0.3, -1.0, -0.3);
  ctx.bezierCurveTo(-1.0, -0.75, -0.65, -1.0, -0.5, -1.0);
  ctx.bezierCurveTo(-0.25, -1.0, -0.05, -0.85, 0, -0.6);
  ctx.bezierCurveTo(0.05, -0.85, 0.25, -1.0, 0.5, -1.0);
  ctx.bezierCurveTo(0.65, -1.0, 1.0, -0.75, 1.0, -0.3);
  ctx.bezierCurveTo(1.0, 0.3, 0.15, 0.82, 0, 0.95);
  ctx.closePath();
  ctx.restore();
};

export const star = (x, y, r, n = 5, inner = 0.45, rot = -Math.PI / 2) => (ctx) => {
  for (let i = 0; i < n * 2; i++) {
    const rr = i % 2 ? r * inner : r;
    const a = rot + (i * Math.PI) / n;
    i ? ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
};

export const circle = (x, y, r) => (ctx) => { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); };
export const ellipse = (x, y, rx, ry, rot = 0) => (ctx) => { ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); };
export const rect = (x, y, w, h) => (ctx) => ctx.rect(x, y, w, h);
export const roundRect = (x, y, w, h, r) => (ctx) => ctx.roundRect(x, y, w, h, r);

export function snowflake(ctx, x, y, r, t, w = 0.9, rot = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const c = Math.cos(a), s = Math.sin(a);
    ctx.moveTo(0, 0); ctx.lineTo(c * r, s * r);
    for (const f of [0.45, 0.72]) {
      const bx = c * r * f, by = s * r * f, bl = r * (f === 0.45 ? 0.3 : 0.22);
      for (const d of [-1, 1]) {
        const b = a + d * 0.75;
        ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(b) * bl, by + Math.sin(b) * bl);
      }
    }
  }
  ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.strokeStyle = tone(t); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, w * 1.1, 0, Math.PI * 2); ctx.fillStyle = tone(t); ctx.fill();
  ctx.restore();
}

export function sparkle(ctx, x, y, r, t) {
  paint(ctx, (c) => {
    c.moveTo(x, y - r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.quadraticCurveTo(x, y, x, y + r);
    c.quadraticCurveTo(x, y, x - r, y);
    c.quadraticCurveTo(x, y, x, y - r);
    c.closePath();
  }, t);
}

export function balloon(ctx, x, y, r, t, hi, stringT, stringLen) {
  if (stringT != null) {
    paint(ctx, (c) => {
      c.moveTo(x, y + r * 1.2);
      c.bezierCurveTo(x - r * 0.6, y + r * 1.2 + stringLen * 0.35, x + r * 0.6, y + r * 1.2 + stringLen * 0.65, x - r * 0.1, y + r * 1.2 + stringLen);
    }, null, stringT, 0.8);
  }
  paint(ctx, (c) => { c.moveTo(x - r * 0.25, y + r * 1.32); c.lineTo(x + r * 0.25, y + r * 1.32); c.lineTo(x, y + r * 1.1); c.closePath(); }, t);
  paint(ctx, ellipse(x, y, r, r * 1.18), radial(ctx, x - r * 0.35, y - r * 0.45, r * 0.05, r * 1.25, [[0, hi], [0.35, t], [1, t]]));
}

export function bat(ctx, x, y, s, t, rot = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s / 10, s / 10);
  paint(ctx, (c) => {
    c.moveTo(0, -1.6);
    c.lineTo(0.7, -2.6); c.lineTo(1.0, -1.3);
    c.quadraticCurveTo(3, -2.6, 5, -2.8);
    c.quadraticCurveTo(4.6, -0.8, 5.2, 0.6);
    c.quadraticCurveTo(4, -0.2, 3.4, 0.9);
    c.quadraticCurveTo(2.6, 0, 1.8, 1.2);
    c.quadraticCurveTo(1.2, 0.4, 0, 1.8);
    c.quadraticCurveTo(-1.2, 0.4, -1.8, 1.2);
    c.quadraticCurveTo(-2.6, 0, -3.4, 0.9);
    c.quadraticCurveTo(-4, -0.2, -5.2, 0.6);
    c.quadraticCurveTo(-4.6, -0.8, -5, -2.8);
    c.quadraticCurveTo(-3, -2.6, -1.0, -1.3);
    c.lineTo(-0.7, -2.6);
    c.closePath();
  }, t);
  ctx.restore();
}

export function ghost(ctx, x, y, s, t, eyeT) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 10, s / 10);
  paint(ctx, (c) => {
    c.moveTo(-4, 5);
    c.lineTo(-4, -1);
    c.bezierCurveTo(-4, -7, 4, -7, 4, -1);
    c.lineTo(4, 5);
    c.quadraticCurveTo(3, 3.6, 2, 5);
    c.quadraticCurveTo(1, 3.6, 0, 5);
    c.quadraticCurveTo(-1, 3.6, -2, 5);
    c.quadraticCurveTo(-3, 3.6, -4, 5);
    c.closePath();
  }, radial(ctx, -1, -3, 0.5, 8, [[0, Math.min(1, t + 0.05)], [1, t * 0.85]]));
  paint(ctx, ellipse(-1.5, -1.5, 0.8, 1.2), eyeT);
  paint(ctx, ellipse(1.5, -1.5, 0.8, 1.2), eyeT);
  paint(ctx, ellipse(0, 1.2, 0.9, 1.1), eyeT);
  ctx.restore();
}

export function flower(ctx, x, y, r, petalT, tipT, centerT, petals = 6, rot = 0) {
  for (let i = 0; i < petals; i++) {
    const a = rot + (i / petals) * Math.PI * 2;
    const px = x + Math.cos(a) * r * 0.55, py = y + Math.sin(a) * r * 0.55;
    paint(ctx, ellipse(px, py, r * 0.5, r * 0.3, a),
      radial(ctx, x, y, r * 0.15, r * 1.05, [[0, petalT], [0.6, petalT], [1, tipT]]));
  }
  paint(ctx, circle(x, y, r * 0.28), radial(ctx, x - r * 0.08, y - r * 0.08, 0, r * 0.3, [[0, 1], [1, centerT]]));
}

export function leaf(ctx, x, y, len, angle, t, veinT) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
  paint(ctx, (c) => { c.moveTo(0, 0); c.quadraticCurveTo(len * 0.5, -len * 0.38, len, 0); c.quadraticCurveTo(len * 0.5, len * 0.38, 0, 0); c.closePath(); }, t);
  if (veinT != null) paint(ctx, (c) => { c.moveTo(len * 0.1, 0); c.lineTo(len * 0.85, 0); }, null, veinT, Math.max(0.5, len * 0.05));
  ctx.restore();
}

export function cobweb(ctx, cx, cy, r, a0, a1, t, w = 0.6) {
  const spokes = 6;
  ctx.beginPath();
  for (let i = 0; i <= spokes; i++) {
    const a = a0 + ((a1 - a0) * i) / spokes;
    ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  for (let k = 1; k <= 4; k++) {
    const rr = (r * k) / 4.4;
    for (let i = 0; i < spokes; i++) {
      const a = a0 + ((a1 - a0) * i) / spokes, b = a0 + ((a1 - a0) * (i + 1)) / spokes;
      const m = (a + b) / 2;
      const p = [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr];
      const q = [cx + Math.cos(b) * rr, cy + Math.sin(b) * rr];
      if (i === 0) ctx.moveTo(...p);
      ctx.quadraticCurveTo(cx + Math.cos(m) * rr * 0.86, cy + Math.sin(m) * rr * 0.86, ...q);
    }
  }
  ctx.lineWidth = w; ctx.strokeStyle = tone(t); ctx.lineCap = 'round'; ctx.stroke();
}

// Rejection-sampled scatter that avoids given rectangles.
export function scatter(r, W, H, count, minDist, avoid = [], pad = 3) {
  const pts = [];
  for (let tries = 0; tries < count * 40 && pts.length < count; tries++) {
    const p = [pad + r() * (W - 2 * pad), pad + r() * (H - 2 * pad)];
    if (avoid.some(([x, y, w, h]) => p[0] > x && p[0] < x + w && p[1] > y && p[1] < y + h)) continue;
    if (pts.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < minDist)) continue;
    pts.push(p);
  }
  return pts;
}

// Draw text that fits a box. Outline first (in a darker ink) then fill.
export function fitText(ctx, text, cx, cy, maxW, maxH, o) {
  if (!text) return 0;
  const family = o.font || 'sans-serif';
  const weight = o.weight || (/(Pacifico|Creepster|Lobster)/.test(family) ? 400 : 700);
  let size = maxH;
  ctx.font = `${weight} ${size}px ${family}`;
  const w = ctx.measureText(text).width;
  const pad = (o.strokeW || 0) * 1.2;
  if (w > maxW - pad) size = size * ((maxW - pad) / w);
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (o.stroke != null && o.strokeW) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = o.strokeW;
    ctx.strokeStyle = typeof o.stroke === 'number' ? tone(o.stroke) : o.stroke;
    ctx.strokeText(text, cx, cy + size * (o.dy || 0.04));
  }
  ctx.fillStyle = typeof o.fill === 'number' ? tone(o.fill) : o.fill;
  ctx.fillText(text, cx, cy + size * (o.dy || 0.04));
  return size;
}
