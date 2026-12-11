# Gift Box Generator

A browser app that turns the flat-pack box in `../BasicBox` into personalised,
multi-colour gift boxes. It runs entirely client-side, with no build step.

```bash
cd generator && python3 serve.py
```

Then open http://localhost:8765. It has to be served over http because it
`fetch`es the STLs. `serve.py` is the plain Python server plus a no-cache header, so the
browser never mixes old and new script files after an update.

## What it does

- **Designs:** Peekaboo (critters peeking in from the corners), Doodle (scribble
  confetti and a big bold name), Mystery (one giant suit shape or "?" per face),
  Harlequin (diamond grid with a label plate), Festive (little trees and stars with bold
  lettering), Candy cane (canes, holly and stars), Love letter (stripes, wavy frame,
  stamp and bow) and Sprinkle (hearts gathered at the corners around a quiet middle).
  Each face gets its own composition; backgrounds that repeat run continuously round
  the corners.
- **Colours:** 2 to 4 (the box colour plus up to 3 layers). Each colour is a flat
  plateau printed on top of the one before it. Drawing a lower colour over a higher one
  knocks a detail out of it (the "?" in a suit, the stripes on a cane).
- **Text:** a big text and a small text (a name, a message, "Happy Birthday"…), placed
  by each design. The big text's font can be changed.
- **Your own artwork:** upload SVGs drawn on the templates in `../svg/` (one for the box
  body, one for the lid; choose both at once). The drawing is found by what is painted,
  not by the page size, and fitted onto the faces, so exports from Figma, Illustrator or
  Inkscape at any scale line up. The background becomes the box colour and the other
  colours (up to 3) become layers. A fit preview shows the art under the net outline, with
  size and position sliders for fine-tuning.
- **Saved patterns:** every upload is saved to `patterns/` (one folder per pattern:
  `meta.json`, `body.svg`, `lid.svg`, `thumb.png`) and listed under "Your patterns" in
  the design picker, with its colours and fit. The manage page at
  http://localhost:8765/manage lists them all: rename, add / replace / remove a part,
  download the SVGs, open in the generator, or delete. Saving needs `serve.py` (it
  provides the small `/api/patterns` API); a plain static server can still use
  uploads, but only for that session.
- **Layout:** pattern size, shuffle, which faces get the pattern, optional photo on the
  lid (reduced to your colours).
- **Export (Bambu Studio):** a real Bambu project .3mf (box + lid on 2 plates, or either
  alone) for the A1 mini, A1, P1S, X1 Carbon or H2D. It opens with its plates, one
  filament per colour (AMS slot 1 = box colour), the printer preset, 100% infill, the
  chosen layer height, a prime tower placed in an empty corner of the net, and the
  filament changes already on the layer slider. The box net (225 mm) doesn't fit the
  A1 mini, so only the lid can be exported for it.
- **Export (other slicers):** STL per part, a PrusaSlicer 3MF with M600 colour changes,
  and a text print guide listing the swap layers.

## How the colour layering works

The nets print flat with the outside face up. They fold bed-side inward along
the 0.2 mm hinges. The whole net prints in the body (darkest) filament up to the art
base (2.0 mm on the box, 1.0 mm on the lid). Above that, each colour is a band of
equal thickness (0.4–1.0 mm, default 0.6 mm), so the filament changes at fixed heights
and every raised shape shows the colour of its top band.

- The raised colour is true extrusion, not a height grid: for each colour level the
  outline of "this level or higher" is traced as a smooth curve from the artwork and
  extruded straight up, so walls are vertical, tops are flat, and each slab is one
  filament. "Detail" sets the resolution the outlines are traced at (6 / 10 / 14 px per mm).
- Layer heights are 0.08 / 0.10 / 0.12 / 0.20 mm (Bambu's minimum is 0.08), first
  layer 0.20. The relief starts at the first slicer layer top at or above the art base
  (2.04 mm on the box at 0.08 mm), so every colour band is whole printed layers.
- The art on the box walls runs all the way up to the rim, including the strip the lid
  covers. So that the lid still slides on, it is printed slightly larger: wider by twice
  the relief height (1.2 mm for one 0.6 mm colour layer, 3.6 mm for three), with its
  thickness unchanged. Built-in designs run their background to the rim and keep focal
  elements (critters, big shapes, lettering) in the part that stays visible.
- The bottom panel is off by default, which keeps the original logo. When it is
  turned on, the art sits on a plinth that raises it to the shared 2.0 mm art base.

## Files

| File | Purpose |
| --- | --- |
| `js/box.js` | Measured layout of both nets: fold lines, hinge tree, art panels |
| `js/geometry.js` | STL parsing, splitting the net for the fold animation, net outline tracing, STL/3MF writers |
| `js/extrude.js` | Builds the relief: traces each colour level's outline and extrudes it straight up (vertical walls, flat tops) |
| `vendor/earcut.js` | Polygon triangulation (earcut, ISC licence) used for the flat caps |
| `js/hueforge.js` | Colour bands, layer grid, swap table |
| `serve.py` | Local server: static files with no-cache headers, plus the pattern storage API |
| `manage.html`, `js/manage.js` | The manage-patterns page |
| `js/store.js`, `js/netinfo.js` | Pattern API client; net measuring shared by generator and manage page |
| `patterns/` | Your saved patterns |
| `js/upload.js` | SVG upload: background and colour detection, automatic fit to the faces, fit preview |
| `js/designs.js` | The eight designs, text layout and colour names |
| `js/art.js` | Drawing primitives (shapes, paths) |
| `js/viewer.js` | Three.js preview with the fold animation |
| `js/bambu.js` | Bambu Studio project writer: plates, parts, filaments, prime tower, per-layer filament changes |
| `bambu/*.json` | Bambu Studio presets per printer (from the CityGenerator project) |
| `tools/export_svg.mjs` | Writes 1:1 mm SVG templates of both nets to `../svg/` (outline, fold lines, art areas, empty Design layer) |
| `tools/make_test_3mf.mjs` | Builds test Bambu projects for every printer (run before `check_bambu_3mf.py`) |
| `tools/check_bambu_3mf.py` | Verifies exported Bambu 3MFs (structure, arrays, bounds, tower, swap layers) |
| `models/` | Copies of the two base STLs |

## Bambu 3MF layout

Built according to `.claude/skills/bambu-3mf-export`. In addition to the five entries that
skill lists, the file includes `Metadata/custom_gcode_per_layer.xml`: the colours
change by layer, not by part. Every part prints in filament 1, and each swap is
a ToolChange (`type="2"`, the same thing Bambu's "Change filament" on the layer slider
inserts) in `MultiAsSingle` mode.
