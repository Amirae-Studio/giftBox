// Drawing primitives. Panels are drawn in millimetres; the grey level is the
// colour number (black = box colour, white = top layer).
export type Ctx = CanvasRenderingContext2D;
export type Path = (c: Ctx) => void;

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const tone = (t: number) => {
  const v = Math.round(Math.max(0, Math.min(1, t)) * 255);
  return `rgb(${v},${v},${v})`;
};

export function paint(ctx: Ctx, path: Path, fill: number | null, stroke?: number | null, width = 1) {
  ctx.beginPath();
  path(ctx);
  if (fill != null) { ctx.fillStyle = tone(fill); ctx.fill(); }
  if (stroke != null) {
    ctx.lineWidth = width;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = tone(stroke);
    ctx.stroke();
  }
}

// ---- shapes (path builders; call inside paint) -----------------------------

export const heart = (x: number, y: number, s: number, rot = 0): Path => (ctx) => {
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

export const star = (x: number, y: number, r: number, n = 5, inner = 0.45, rot = -Math.PI / 2): Path => (ctx) => {
  for (let i = 0; i < n * 2; i++) {
    const rr = i % 2 ? r * inner : r;
    const a = rot + (i * Math.PI) / n;
    if (i) ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
};

export const circle = (x: number, y: number, r: number): Path => (ctx) => { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); };
export const ellipse = (x: number, y: number, rx: number, ry: number, rot = 0): Path => (ctx) => { ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); };
export const rect = (x: number, y: number, w: number, h: number): Path => (ctx) => ctx.rect(x, y, w, h);
export const roundRect = (x: number, y: number, w: number, h: number, r: number): Path => (ctx) => ctx.roundRect(x, y, w, h, r);

export function snowflake(ctx: Ctx, x: number, y: number, r: number, t: number, w = 0.9, rot = 0) {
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

