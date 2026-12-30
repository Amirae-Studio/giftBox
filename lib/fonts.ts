// Fonts for the lettering on the box. They are drawn on a canvas, so each one is
// known by a short key and loaded when a text first uses it.
import {
  Archivo_Black, Baloo_Thambi_2, Cinzel_Decorative, Creepster, Dancing_Script, Fredoka, Lobster,
  Mountains_of_Christmas, Pacifico, Playfair_Display,
} from "next/font/google";

const fredoka = Fredoka({ subsets: ["latin"], weight: "700", preload: false });
const archivo = Archivo_Black({ subsets: ["latin"], weight: "400", preload: false });
const playfair = Playfair_Display({ subsets: ["latin"], weight: "700", preload: false });
const pacifico = Pacifico({ subsets: ["latin"], weight: "400", preload: false });
const lobster = Lobster({ subsets: ["latin"], weight: "400", preload: false });
const dancing = Dancing_Script({ subsets: ["latin"], weight: "700", preload: false });
const cinzel = Cinzel_Decorative({ subsets: ["latin"], weight: "700", preload: false });
const mountains = Mountains_of_Christmas({ subsets: ["latin"], weight: "700", preload: false, adjustFontFallback: false });
const creepster = Creepster({ subsets: ["latin"], weight: "400", preload: false });
const baloo = Baloo_Thambi_2({ subsets: ["latin", "tamil"], weight: "700", preload: false });

export const FONTS = [
  { id: "fredoka", name: "Fredoka", weight: 700, family: fredoka.style.fontFamily },
  { id: "archivo", name: "Archivo Black", weight: 400, family: archivo.style.fontFamily },
  { id: "playfair", name: "Playfair", weight: 700, family: playfair.style.fontFamily },
  { id: "pacifico", name: "Pacifico", weight: 400, family: pacifico.style.fontFamily },
  { id: "lobster", name: "Lobster", weight: 400, family: lobster.style.fontFamily },
  { id: "dancing", name: "Dancing Script", weight: 700, family: dancing.style.fontFamily },
  { id: "cinzel", name: "Cinzel", weight: 700, family: cinzel.style.fontFamily },
  { id: "mountains", name: "Christmas", weight: 700, family: mountains.style.fontFamily },
  { id: "creepster", name: "Creepster", weight: 400, family: creepster.style.fontFamily },
  { id: "baloo", name: "Baloo தமிழ்", weight: 700, family: baloo.style.fontFamily },
];

export function cssFont(id: string, size: number) {
  const f = FONTS.find((x) => x.id === id) ?? FONTS[0];
  return `${f.weight} ${size}px ${f.family}`;
}

/** Loads a font for these letters. Offline, the canvas uses the fallback font. */
export async function loadFont(id: string, text: string) {
  try {
    await Promise.race([document.fonts.load(cssFont(id, 40), text || "A"), new Promise((r) => setTimeout(r, 4000))]);
  } catch { /* fallback font */ }
}
