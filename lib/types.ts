// Shared types. Lengths are millimetres unless a comment says otherwise.

export type Vec2 = [number, number];
export type NetId = "base" | "lid";
export type Surface = "lidTop" | "band" | "walls" | "bottom";
export type ShapeId = "fold" | "cube" | "cuboid" | "cylinder" | "hex" | "round" | "custom";

export interface Part {
  id: string;
  parent: string | null;
  /** Hinge line in flat coordinates: a point on it and its direction. */
  axis?: [Vec2, Vec2];
  /** A point on the moving side of the hinge. */
  ref?: Vec2;
  angle?: number;
  stage?: "wall" | "tab" | "flap";
}

/** A flat rectangle of the net that carries raised colour. R x U = +Z. */
export interface Panel {
  id: string;
  part: string;
  O: Vec2;
  R: Vec2;
  U: Vec2;
  w: number;
  h: number;
  /** Raised plinth under the art (box floor only). */
  plinthFrom?: number;
  /** The face this panel shows, and where it starts on that face. */
  face: string;
  faceX: number;
}

/** What you see as one side of the box. A round box shows one face over several panels. */
export interface Face {
  id: string;
  label: string;
  net: NetId;
  surface: Surface;
  w: number;
  h: number;
  /** Position on the band that runs round the box, so backgrounds meet at the corners. */
  strip?: { x: number; W: number };
  /** Scale the background is drawn at (the lid grows a little with the relief). */
  bg: number;
  /** Item units to face mm: mm = o + s * unit. */
  unit: { s: number; ox: number; oy: number };
  /** Outline the art is cut to, in face mm (x right, y down). */
  clip?: Vec2[];
}

export interface Net {
  id: NetId;
  name: string;
  /** Height of the plain body; the colour layers start here. */
  artZ: number;
  parts: Part[];
  panels: Panel[];
  faces: Face[];
  root: string;
  center: Vec2;
  size: Vec2;
  floorThickness: number;
  height: number;
  tris: Float64Array;
  partTris: Record<string, Float32Array>;
  /** Flat mm of this net to flat mm of the original net (uploaded patterns are drawn on that one). */
  toPattern: (x: number, y: number) => Vec2;
}

interface ItemBase {
  id: string;
  face: string;
  /** Position in item units: x right, y down from the face's top-left corner. */
  x: number;
  y: number;
  /** Radians, clockwise. */
  rot: number;
  /** Colour number: 0 = box colour, 1.. = layers. */
  level: number;
  /** Came with a design and hasn't been changed; replaced when the design changes. */
  preset?: boolean;
}
export interface TextItem extends ItemBase {
  kind: "text";
  text: string;
  font: string;
  /** Wanted letter size; the text shrinks to stay inside maxW. */
  size: number;
  maxW: number;
  lines: 1 | 2;
  align: "left" | "center" | "right";
  /** Clear band round the letters, so a busy background doesn't touch them. */
  halo: number;
  slot?: "big" | "small";
}
export interface StickerItem extends ItemBase {
  kind: "sticker";
  art: string;
  size: number;
  /** For stickers with several colours: which filament to use for each one. */
  map?: number[];
}
/** One colour of an SVG and the filament it prints in (-1 = see-through). */
export interface SvgPart { color: string; level: number }
export interface SvgItem extends ItemBase {
  kind: "svg";
  name: string;
  svg: string;
  parts: SvgPart[];
  /** Width; the height follows from the ratio (w / h). */
  size: number;
  ratio: number;
}
export type Item = TextItem | StickerItem | SvgItem;
/** A partial change to any kind of item. */
export type ItemPatch = Partial<Omit<TextItem, "kind">> & Partial<Pick<StickerItem, "map">> & Partial<Pick<SvgItem, "parts">>;

export interface Adjust { scale: number; dx: number; dy: number }
export interface PatternPart { name: string; svg: string; adjust: Adjust }
export interface OpenPattern { id: string | null; name: string; base?: PatternPart; lid?: PatternPart }

export interface Dims { s: number; w: number; d: number; h: number; n: number }

/** Everything that makes up a design. Undo, autosave and project files all store this. */
export interface Doc {
  shape: ShapeId;
  dims: Dims;
  designId: string;
  pattern: OpenPattern | null;
  colors: string[];
  items: Item[];
  scale: number;
  seed: number;
  on: Record<Surface, boolean>;
  /** Thickness of one colour. */
  bandMM: number;
  /** Layer height. */
  lh: number;
  /** Outline detail, pixels per mm. */
  ppm: number;
}

export interface Filament { name: string; color: string; layers: number }
export interface Swap { index: number; name: string; color: string; z: number; layer: number }
export interface Mesh { pos: Float32Array | Float64Array; idx: Uint32Array }
/** Raised colour on one panel, with the colour number of every vertex. */
export interface Relief extends Mesh { pos: Float32Array; lv: Uint8Array; net: NetId; part: string; panel: string; label: string }
export interface Levels { value: Float32Array; width: number; height: number }
