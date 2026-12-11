// Layout of the two flat-pack nets in BasicBox/, measured from the STLs.
// All numbers are taken in the STL's own coordinates and shifted so the
// model's min corner sits at (0,0). Units are mm.
//
// Both nets fold with the bed side inward (the 0.2 mm living hinges sit on
// the bed), so the top printed surface is the OUTSIDE of the finished box.
// That is what makes HueForge-style face-up colour layering work here.

const BASE_OFF = [528.0567626953125, -3786.182373046875];
const LID_OFF = [441.6759033203125, -5463.0859375];

const bx = (x) => x - BASE_OFF[0];
const by = (y) => y - BASE_OFF[1];
const lx = (x) => x - LID_OFF[0];
const ly = (y) => y - LID_OFF[1];

// ---- base (75 x 75 x 75 mm cube, 2 mm walls, 0.8 mm floor) --------------
const B = { x0: bx(603.2), x1: bx(678.35), y0: by(-3711.05), y1: by(-3635.9) };
const TAB_SPLIT = 20; // wall-side tabs are within 20 mm of a fold line

// The art on the box walls runs all the way up to the rim, including the part
// the lid covers. So that the lid still slides on over the raised colour, the
// lid net is printed slightly larger (see scaleNet / LID_INNER below).

function classifyBase(x, y) {
  const inX = x >= B.x0 && x <= B.x1;
  const inY = y >= B.y0 && y <= B.y1;
  if (inX && inY) return 'floor';
  if (inY) return x < B.x0 ? 'wallW' : 'wallE';
  if (inX) return y < B.y0 ? 'wallS' : 'wallN';
  const west = x < B.x0;
  const north = y > B.y1;
  const dy = north ? y - B.y1 : B.y0 - y;
  if (dy < TAB_SPLIT) return (west ? 'tabW' : 'tabE') + (north ? 'N' : 'S');
  return (north ? 'tabN' : 'tabS') + (west ? 'W' : 'E');
}

const baseParts = [
  { id: 'floor', parent: null },
  { id: 'wallW', parent: 'floor', axis: [[B.x0, 0], [0, 1]], ref: [B.x0 - 30, B.y0 + 30], angle: 90, stage: 'wall' },
  { id: 'wallE', parent: 'floor', axis: [[B.x1, 0], [0, 1]], ref: [B.x1 + 30, B.y0 + 30], angle: 90, stage: 'wall' },
  { id: 'wallS', parent: 'floor', axis: [[0, B.y0], [1, 0]], ref: [B.x0 + 30, B.y0 - 30], angle: 90, stage: 'wall' },
  { id: 'wallN', parent: 'floor', axis: [[0, B.y1], [1, 0]], ref: [B.x0 + 30, B.y1 + 30], angle: 90, stage: 'wall' },
  { id: 'tabWN', parent: 'wallW', axis: [[0, B.y1], [1, 0]], ref: [B.x0 - 30, B.y1 + 4], angle: 90, stage: 'tab' },
  { id: 'tabWS', parent: 'wallW', axis: [[0, B.y0], [1, 0]], ref: [B.x0 - 30, B.y0 - 4], angle: 90, stage: 'tab' },
  { id: 'tabEN', parent: 'wallE', axis: [[0, B.y1], [1, 0]], ref: [B.x1 + 30, B.y1 + 4], angle: 90, stage: 'tab' },
  { id: 'tabES', parent: 'wallE', axis: [[0, B.y0], [1, 0]], ref: [B.x1 + 30, B.y0 - 4], angle: 90, stage: 'tab' },
  { id: 'tabNW', parent: 'wallN', axis: [[B.x0, 0], [0, 1]], ref: [B.x0 - 4, B.y1 + 40], angle: 90, stage: 'tab' },
  { id: 'tabNE', parent: 'wallN', axis: [[B.x1, 0], [0, 1]], ref: [B.x1 + 4, B.y1 + 40], angle: 90, stage: 'tab' },
  { id: 'tabSW', parent: 'wallS', axis: [[B.x0, 0], [0, 1]], ref: [B.x0 - 4, B.y0 - 40], angle: 90, stage: 'tab' },
  { id: 'tabSE', parent: 'wallS', axis: [[B.x1, 0], [0, 1]], ref: [B.x1 + 4, B.y0 - 40], angle: 90, stage: 'tab' },
];

// Art panels. O = art origin (bottom-left as seen from outside, box upright),
// R = viewer's right, U = viewer's up. All are right-handed (R x U = +Z).
// Walls (and the lid's sides) form one continuous strip around the box, so a
// pattern can run across the corners: `stripX` is where the panel's art starts
// along that strip, going front -> right -> back -> left.
const m = 1.2;
const wallLen = 75.0;
const artH = wallLen - 2 * m;
export const BOX_PITCH = 75.04 + 2.0; // wall length + wall thickness at the corner
const wall = (id, label, part, O, R, U, i) => ({ id, label, part, O, R, U, w: 75 - 2 * m, h: artH, surface: 'walls', stripX: i * BOX_PITCH + m, stripW: 4 * BOX_PITCH });
const basePanels = [
  wall('front', 'Front', 'wallS', [bx(678.25) - m, by(-3711.1) - m], [-1, 0], [0, -1], 0),
  wall('right', 'Right side', 'wallW', [bx(603.1) - m, by(-3711.0) + m], [0, 1], [-1, 0], 1),
  wall('back', 'Back', 'wallN', [bx(603.25) + m, by(-3635.8) + m], [1, 0], [0, 1], 2),
  wall('left', 'Left side', 'wallE', [bx(678.4) + m, by(-3636.0) - m], [0, -1], [1, 0], 3),
  // The floor is 0.8 mm; its art sits on a plinth up to the common 2.0 mm art base.
  { id: 'bottom', label: 'Bottom', part: 'floor', O: [bx(603.3) + 2.5, by(-3711.0) + 2.5], R: [1, 0], U: [0, 1], w: 70, h: 70, plinthFrom: 0.7, surface: 'bottom' },
];

// ---- lid (80.8 mm inner, 17.4 mm walls, tuck flaps) ----------------------
const L = { x0: lx(459.2), x1: lx(540.03), y0: ly(-5427.22), y1: ly(-5346.47), fy0: ly(-5444.8), fy1: ly(-5328.87) };

function classifyLid(x, y) {
  const inX = x >= L.x0 && x <= L.x1;
  const inY = y >= L.y0 && y <= L.y1;
  if (inX && inY) return 'top';
  if (inY) return x < L.x0 ? 'wallW' : 'wallE';
  if (inX) {
    if (y > L.y1) return y < L.fy1 ? 'wallN' : 'flapN';
    return y > L.fy0 ? 'wallS' : 'flapS';
  }
  return (x < L.x0 ? 'tabW' : 'tabE') + (y > L.y1 ? 'N' : 'S');
}

const lidParts = [
  { id: 'top', parent: null },
  { id: 'wallW', parent: 'top', axis: [[L.x0, 0], [0, 1]], ref: [L.x0 - 8, L.y0 + 30], angle: 90, stage: 'wall' },
  { id: 'wallE', parent: 'top', axis: [[L.x1, 0], [0, 1]], ref: [L.x1 + 8, L.y0 + 30], angle: 90, stage: 'wall' },
  { id: 'wallS', parent: 'top', axis: [[0, L.y0], [1, 0]], ref: [L.x0 + 30, L.y0 - 8], angle: 90, stage: 'wall' },
  { id: 'wallN', parent: 'top', axis: [[0, L.y1], [1, 0]], ref: [L.x0 + 30, L.y1 + 8], angle: 90, stage: 'wall' },
  { id: 'tabWN', parent: 'wallW', axis: [[0, L.y1], [1, 0]], ref: [L.x0 - 8, L.y1 + 6], angle: 90, stage: 'tab' },
  { id: 'tabWS', parent: 'wallW', axis: [[0, L.y0], [1, 0]], ref: [L.x0 - 8, L.y0 - 6], angle: 90, stage: 'tab' },
  { id: 'tabEN', parent: 'wallE', axis: [[0, L.y1], [1, 0]], ref: [L.x1 + 8, L.y1 + 6], angle: 90, stage: 'tab' },
  { id: 'tabES', parent: 'wallE', axis: [[0, L.y0], [1, 0]], ref: [L.x1 + 8, L.y0 - 6], angle: 90, stage: 'tab' },
  { id: 'flapN', parent: 'wallN', axis: [[0, L.fy1], [1, 0]], ref: [L.x0 + 30, L.fy1 + 8], angle: 178, stage: 'flap' },
  { id: 'flapS', parent: 'wallS', axis: [[0, L.fy0], [1, 0]], ref: [L.x0 + 30, L.fy0 - 8], angle: 178, stage: 'flap' },
];

const lm = 1.0;
const lidTopW = lx(539.9) - lx(459.3);
export const LID_PITCH = lidTopW + 1.2;
const band = (id, label, part, O, R, U, i, h) => ({ id, label, part, O, R, U, w: lidTopW - 2 * lm, h: h - 2 * lm, surface: 'band', stripX: i * LID_PITCH + lm, stripW: 4 * LID_PITCH });
const lidPanels = [
  { id: 'lidTop', label: 'Lid top', part: 'top', O: [lx(459.3) + 1, ly(-5427.15) + 1], R: [1, 0], U: [0, 1], w: lidTopW - 2, h: lidTopW - 2, surface: 'lidTop' },
  band('lidFront', 'Lid front', 'wallS', [lx(459.3) + lm, ly(-5444.7) + lm], [1, 0], [0, 1], 0, 17.4),
  band('lidRight', 'Lid right', 'wallE', [lx(557.5) - lm, ly(-5427.15) + lm], [0, 1], [-1, 0], 1, 17.4),
  band('lidBack', 'Lid back', 'wallN', [lx(539.9) - lm, ly(-5329.0) - lm], [-1, 0], [0, -1], 2, 17.4),
  band('lidLeft', 'Lid left', 'wallW', [lx(441.68) + lm, ly(-5346.55) - lm], [0, -1], [1, 0], 3, 17.4),
];

export const NETS = {
  base: {
    id: 'base', name: 'Box', file: 'models/base.stl', off: BASE_OFF, artZ: 2.0,
    classify: classifyBase, cut: { x: [B.x0, B.x1], y: [B.y0 - TAB_SPLIT, B.y0, B.y1, B.y1 + TAB_SPLIT] },
    parts: baseParts, panels: basePanels, root: 'floor',
    center: [(B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2], floorThickness: 0.8, height: 75,
  },
  lid: {
    id: 'lid', name: 'Lid', file: 'models/lid.stl', off: LID_OFF, artZ: 1.0,
    classify: classifyLid, cut: { x: [L.x0, L.x1], y: [L.fy0, L.y0, L.y1, L.fy1] },
    parts: lidParts, panels: lidPanels, root: 'top',
    center: [(L.x0 + L.x1) / 2, (L.y0 + L.y1) / 2],
  },
};

export const STRIPS = { walls: 4 * BOX_PITCH, band: 4 * LID_PITCH };

// Inside width of the folded lid (hinge to hinge). The box is 79.1 mm outside,
// so the original lid has about 0.8 mm of play per side.
export const LID_INNER = L.x1 - L.x0;

// A copy of a net enlarged by f in X and Y (thickness unchanged). Used to grow
// the lid by twice the relief height so it clears the pattern on the box walls.
export function scaleNet(net, f) {
  if (f === 1) return net;
  const s = (p) => [p[0] * f, p[1] * f];
  return {
    ...net,
    scale: f,
    classify: (x, y) => net.classify(x / f, y / f),
    cut: { x: net.cut.x.map((v) => v * f), y: net.cut.y.map((v) => v * f) },
    parts: net.parts.map((p) => (p.parent ? { ...p, axis: [s(p.axis[0]), p.axis[1]], ref: s(p.ref) } : p)),
    panels: net.panels.map((p) => ({ ...p, O: s(p.O), w: p.w * f, h: p.h * f, ...(p.stripX != null ? { stripX: p.stripX * f, stripW: p.stripW * f } : {}) })),
    center: s(net.center),
  };
}
