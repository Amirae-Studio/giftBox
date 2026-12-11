// HueForge-style colour layering.
//
// The print starts in filament 0 (the "body": box walls, hinges, inside).
// Above the art base (2.0 mm on the box, 1.0 mm on the lid) every extra
// layer of relief is printed in a progressively lighter filament. Because
// thin PLA is translucent, a pixel's colour is the blend of the layers
// stacked under it, so luminance in the artwork becomes height in the model.

export const FIRST_LAYER = 0.2;

export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
export function rgbToHex([r, g, b]) {
  const c = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}
export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Cumulative layer counts. C[i] = top layer index of filament i above art base.
export function bands(palette) {
  const C = [0];
  for (let i = 1; i < palette.length; i++) C[i] = C[i - 1] + Math.max(1, palette[i].layers | 0);
  const N = C[C.length - 1] || 1;
  return { C, N, ink: (i) => C[Math.max(0, Math.min(C.length - 1, Math.round(i)))] / N };
}

// Colour for each possible layer count q = 0..N. Colours are printed as
// solid layers, so a pixel simply shows the filament of its top layer.
export function colorLUT(palette) {
  const { C, N } = bands(palette);
  const lut = new Float32Array((N + 1) * 3);
  for (let q = 0; q <= N; q++) {
    let i = 0;
    while (i < C.length - 1 && C[i] < q) i++;
    const c = hexToRgb(palette[i].color);
    lut.set(c, q * 3);
  }
  return lut;
}

// Filament swap list for one print.
// The slicer's layer tops are FIRST_LAYER + k*lh. The relief is built on the
// first layer top at or above the art base, so every colour band lines up with
// whole printed layers even when the art base (2.0 / 1.0 mm) is not on the grid
// (e.g. 0.08 mm layers on the 2.0 mm box walls -> relief starts at 2.04 mm).
export function gridBase(artZ, lh) {
  return +(FIRST_LAYER + Math.ceil((artZ - FIRST_LAYER) / lh - 1e-6) * lh).toFixed(4);
}

export function swapTable(palette, lh, artZ) {
  const { C } = bands(palette);
  const base = gridBase(artZ, lh);
  const out = [];
  for (let i = 1; i < palette.length; i++) {
    const z = +(base + (C[i - 1] + 1) * lh).toFixed(4); // top of the first layer in the new colour
    out.push({
      index: i, name: palette[i].name, color: palette[i].color, z,
      layer: Math.round((z - FIRST_LAYER) / lh) + 1,
      fromZ: base + C[i - 1] * lh,
    });
  }
  return out;
}

// Layer heights every Bambu profile accepts (min 0.08, max 0.28).
export const LAYER_HEIGHTS = [0.08, 0.1, 0.12, 0.2];

// Pick band thicknesses from each filament's TD so a full band is ~75% opaque.
export function autoLayers(palette, lh) {
  return palette.map((f, i) => {
    if (i === 0) return f;
    const mm = Math.min(0.8, Math.max(0.3, f.td * 0.45));
    return { ...f, layers: Math.max(2, Math.round(mm / lh)) };
  });
}

// Make sure the palette runs dark -> light (required for HueForge mapping).
export function sortByLuminance(palette) {
  const [body, ...rest] = palette;
  return [body, ...rest.sort((a, b) => luminance(a.color) - luminance(b.color))];
}
