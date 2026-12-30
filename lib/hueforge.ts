// Colour layering: which filament prints at which height.
//
// The print starts in filament 0 (the body). Above the art base (2.0 mm on the
// box, 1.0 mm on the lid) each colour is a band of whole printed layers.
import type { Filament, Swap } from "./types";

export const FIRST_LAYER = 0.2;
/** Layer heights every Bambu profile accepts. */
export const LAYER_HEIGHTS = [0.08, 0.1, 0.12, 0.2];

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Cumulative layer counts: C[i] = top layer of filament i above the art base. */
export function bands(palette: Filament[]) {
  const C = [0];
  for (let i = 1; i < palette.length; i++) C[i] = C[i - 1] + Math.max(1, palette[i].layers);
  return { C, N: C[C.length - 1] };
}

/** First printed layer top at or above the art base, so colour bands are whole layers. */
export function gridBase(artZ: number, lh: number) {
  return +(FIRST_LAYER + Math.ceil((artZ - FIRST_LAYER) / lh - 1e-6) * lh).toFixed(4);
}

export function swapTable(palette: Filament[], lh: number, artZ: number): Swap[] {
  const { C } = bands(palette);
  const base = gridBase(artZ, lh);
  return palette.slice(1).map((f, k) => {
    const z = +(base + (C[k] + 1) * lh).toFixed(4); // top of the first layer in the new colour
    return { index: k + 1, name: f.name, color: f.color, z, layer: Math.round((z - FIRST_LAYER) / lh) + 1 };
  });
}
