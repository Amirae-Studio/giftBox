# Giftbox Studio

Design a printable, foldable gift box in the browser and export it for a multi-colour 3D printer.
Next.js + React version of the plain-JS `giftBox` project.

## Run

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Moving things on the box

- Drag any text, sticker or SVG to move it. Drag it over an edge to put it on another side or on the lid.
- Corner dots resize, the top dot rotates.
- Drag an empty part of the box to turn it.
- Double-click text to edit it. Arrow keys nudge, Delete removes, Ctrl+D copies, Ctrl+Z undoes.
- Stickers > Add SVG takes your own artwork. Each of its colours can print in any filament, or be see-through.
- Items snap to the centre of a side. Hold Alt to turn that off.

## Where things are

| Path | What it does |
| --- | --- |
| `components/Studio.tsx` | Main screen and state |
| `components/panels.tsx` | Box, Designs, Text, Stickers, Colours, Layout and Print panels |
| `components/useDrag.ts` | Dragging, resizing and rotating on the 3D box |
| `lib/viewer.ts` | Three.js scene: folding, camera, picking |
| `lib/box.ts`, `lib/shapes.ts` | The classic box and the other box shapes |
| `lib/designs.ts`, `lib/stickers.ts`, `lib/fonts.ts` | Ready-made designs, stickers and fonts |
| `lib/build.ts`, `lib/hueforge.ts`, `lib/extrude.ts` | Turn the artwork into raised colour layers |
| `lib/exports.ts`, `lib/bambu.ts` | Bambu 3MF, Prusa 3MF, STL and print guide |
| `app/api/patterns` | Lists, saves and deletes the SVG patterns in `patterns/` |

## Saved patterns

Uploaded SVG patterns are stored in `patterns/`. Saving and deleting work in `npm run dev`.
In production they are read-only unless you set `GIFTBOX_PATTERN_WRITES=1`. That setting has no
login, so only use it where everyone who can reach the site may change the patterns.
