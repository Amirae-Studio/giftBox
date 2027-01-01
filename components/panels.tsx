import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Box,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  CloudUpload,
  Cuboid,
  Cylinder,
  Download,
  FileText,
  Hexagon,
  Image as ImageIcon,
  Layers,
  Package,
  Pentagon,
  Plus,
  Trash2,
  Type,
  Upload,
  X,
} from "lucide-react";
import { loadProfile, PRINTERS, profileBed } from "@/lib/bambu";
import { drawDesignThumb, drawItemThumb, type Model } from "@/lib/build";
import { colourName, DESIGNS, presetItems, type Design } from "@/lib/designs";
import { applyDesign, BANDS, DETAIL, MAX_COLOURS, palette } from "@/lib/doc";
import { swapsFor } from "@/lib/exports";
import { cssFont, FONTS } from "@/lib/fonts";
import { bands, gridBase, LAYER_HEIGHTS } from "@/lib/hueforge";
import { coloursOf, hasOwnColour, mapLevels, recolour, scaleItem } from "@/lib/items";
import { boxSize, DIM_FIELDS, SHAPES } from "@/lib/shapes";
import { STICKERS } from "@/lib/stickers";
import { patternApi, type PatternMeta } from "@/lib/store";
import type { Doc, Face, Item, ItemPatch, NetId, ShapeId, Surface } from "@/lib/types";
import type { Edit } from "./useHistory";
import { Button, Choice, ColourDots, cx, Group, IconButton, Slider, Swatches, Toggle } from "./ui";

export interface PanelProps {
  doc: Doc;
  edit: Edit;
}

const SHAPE_ICONS: Record<ShapeId, typeof Box> = {
  fold: Package,
  cube: Box,
  cuboid: Cuboid,
  cylinder: Cylinder,
  hex: Hexagon,
  round: Circle,
  custom: Pentagon,
};

function ActiveCheck() {
  return (
    <span className="absolute right-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-accent text-on-accent shadow-soft">
      <Check size={11} strokeWidth={3} />
    </span>
  );
}

export function ShapePanel({ doc, edit }: PanelProps) {
  const uses = SHAPES.find((s) => s.id === doc.shape)!.uses;
  const size = boxSize(doc);
  return (
    <>
      <Group
        title="Shape"
        note={
          doc.shape === "fold"
            ? "The signature 75 mm fold-flat gift box. Its lid locks cleanly without glue."
            : "Walls hinge smoothly up from the floor, with tuck tabs to hold the corners."
        }
      >
        <div className="grid grid-cols-3 gap-2">
          {SHAPES.map((s) => {
            const Icon = SHAPE_ICONS[s.id];
            const on = s.id === doc.shape;
            return (
              <button
                key={s.id}
                type="button"
                className="tile flex flex-col items-center gap-1.5 px-1.5 py-3.5"
                aria-pressed={on}
                onClick={() => edit((d) => ({ ...d, shape: s.id }))}
              >
                {on && <ActiveCheck />}
                <Icon size={21} strokeWidth={1.65} className={on ? "text-accent" : "text-ink-2"} />
                <span>{s.name}</span>
              </button>
            );
          })}
        </div>
      </Group>

      <Group title="Size">
        <div className="mb-3 flex items-center justify-between rounded-xl border border-line bg-sunk px-3.5 py-2.5">
          <span className="text-[12px] font-medium text-ink-2">Inside</span>
          <span className="whitespace-nowrap font-num text-[12px] font-semibold text-ink">
            {size.w} × {size.d} × {size.h} <span className="font-sans text-[11px] text-ink-3">mm</span>
          </span>
        </div>
        {uses.length > 0 ? (
          uses.map((k) => {
            const f = DIM_FIELDS[k];
            return (
              <Slider
                key={k}
                label={f.label}
                min={f.min}
                max={f.max}
                value={doc.dims[k]}
                show={(v) => `${k === "h" && doc.shape === "round" ? v / 2 : v} ${f.unit}`}
                onChange={(v) => edit((d) => ({ ...d, dims: { ...d.dims, [k]: v } }), `dim-${k}`)}
              />
            );
          })
        ) : (
          <p className="text-[12px] leading-relaxed text-ink-2">
            The classic fold-flat box uses fixed precision tolerances. Switch to Cube, Cuboid, Cylinder, Hex, or Round to adjust size.
          </p>
        )}
      </Group>
    </>
  );
}

function DesignTile({ design, on, pick }: { design: Design; on: boolean; pick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) void drawDesignThumb(ref.current, design, presetItems(design));
  }, [design]);
  return (
    <button type="button" className="tile pic-tile" aria-pressed={on} onClick={pick}>
      {on && <ActiveCheck />}
      <canvas ref={ref} />
      <span className="pic-name">{design.name}</span>
    </button>
  );
}

export function DesignPanel({
  doc,
  edit,
  saved,
  savedError,
  openPattern,
  upload,
  removePattern,
  savePattern,
}: PanelProps & {
  saved: PatternMeta[];
  savedError: string;
  openPattern: (m: PatternMeta) => void;
  upload: (files: File[]) => void;
  removePattern: (m: PatternMeta) => void;
  savePattern: (name: string) => void;
}) {
  const p = doc.pattern;
  const [view, setView] = useState<"ready" | "yours">(p ? "yours" : "ready");
  const meta = p?.id ? saved.find((m) => m.id === p.id) : undefined;
  const add = (files: File[]) => {
    upload(files);
    setView("yours");
  };
  const tile = (m: PatternMeta) => (
    <button
      key={m.id}
      type="button"
      className="tile pic-tile"
      aria-pressed={p?.id === m.id}
      onClick={() => {
        openPattern(m);
        setView("yours");
      }}
    >
      {p?.id === m.id && <ActiveCheck />}
      {/* eslint-disable-next-line @next/next/no-img-element -- small local PNGs that change on save */}
      {m.thumb ? <img src={patternApi.thumbUrl(m)} alt="" loading="lazy" /> : <span className="pic bg-sunk" />}
      <span className="pic-name">{m.name}</span>
    </button>
  );
  return (
    <>
      <div role="group" aria-label="Designs" className="mb-4 flex gap-2.5">
        {(
          [
            ["ready", "Ready Designs"],
            ["yours", "Your Designs"],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => setView(v)}
            className={cx("btn min-h-10! px-4! text-[14px]!", view === v && "btn-primary")}
          >
            {label}
          </button>
        ))}
      </div>

      {view === "ready" ? (
        <>
          <div className="grid grid-cols-3 gap-2.5">
            {DESIGNS.map((d) => (
              <DesignTile key={d.id} design={d} on={!p && d.id === doc.designId} pick={() => edit((x) => applyDesign(x, d))} />
            ))}
          </div>
          <button
            type="button"
            onClick={() => setView("yours")}
            className="my-3 flex w-full items-center justify-between border-y border-line px-1 py-3 text-[14px] font-semibold text-ink hover:text-accent"
          >
            More Patterns
            <ChevronRight size={19} />
          </button>
          <PatternDrop upload={add} />
          <div className="mt-3 grid grid-cols-3 gap-2.5">{saved.slice(0, 3).map(tile)}</div>
        </>
      ) : (
        <>
          <PatternDrop upload={add} />
          {p && (
            <div className="mt-3 rounded-2xl border border-line-strong bg-sunk/50 p-3.5">
              <PatternEditor key={p.id ?? p.name} doc={doc} edit={edit} meta={meta} save={savePattern} remove={removePattern} />
            </div>
          )}
          <div className="mt-3 grid grid-cols-3 gap-2.5">{saved.map(tile)}</div>
        </>
      )}
      {savedError && <p className="mt-3 text-[12.5px] text-ink-2">{savedError}</p>}
    </>
  );
}

function PatternDrop({ upload }: { upload: (files: File[]) => void }) {
  const [over, setOver] = useState(false);
  return (
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        upload([...e.dataTransfer.files]);
      }}
      className={cx(
        "flex cursor-pointer items-center justify-center gap-4 rounded-2xl border border-dashed p-4 transition-colors focus-within:outline-2 focus-within:outline-accent",
        over ? "border-accent bg-accent-soft" : "border-fill bg-sunk/60 hover:border-accent",
      )}
    >
      <CloudUpload size={30} strokeWidth={1.8} className="shrink-0 text-ink" />
      <span>
        <b className="block text-[14px] font-semibold text-ink">Upload SVG pattern</b>
        <span className="text-[12px] text-ink-2">Box, lid, or drop both files</span>
      </span>
      <input
        type="file"
        accept=".svg,image/svg+xml"
        multiple
        className="sr-only"
        onChange={(e) => {
          upload([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
    </label>
  );
}

function PatternEditor({
  doc,
  edit,
  meta,
  save,
  remove,
}: PanelProps & {
  meta?: PatternMeta;
  save: (name: string) => void;
  remove: (m: PatternMeta) => void;
}) {
  const p = doc.pattern!;
  const [name, setName] = useState(p.name);
  const [sure, setSure] = useState(false);
  const adjust = (id: NetId, patch: object) =>
    edit(
      (d) => {
        const part = d.pattern?.[id];
        return part ? { ...d, pattern: { ...d.pattern!, [id]: { ...part, adjust: { ...part.adjust, ...patch } } } } : d;
      },
      `adjust-${id}-${Object.keys(patch)}`,
    );
  return (
    <>
      <input aria-label="Pattern name" className="field mb-3" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      {(["base", "lid"] as const).map((id) => {
        const part = p[id];
        return (
          part && (
            <details key={id} className="mb-2 text-[12.5px]">
              <summary className="py-1 font-semibold text-ink">Adjust fit on the {id === "base" ? "box" : "lid"}</summary>
              <div className="pt-2">
                <Slider
                  label="Size"
                  min={0.9}
                  max={1.1}
                  step={0.002}
                  value={part.adjust.scale}
                  reset={1}
                  show={(v) => `${(v * 100).toFixed(1)}%`}
                  onChange={(scale) => adjust(id, { scale })}
                />
                <Slider
                  label="Across"
                  min={-8}
                  max={8}
                  step={0.1}
                  value={part.adjust.dx}
                  reset={0}
                  show={(v) => `${v.toFixed(1)} mm`}
                  onChange={(dx) => adjust(id, { dx })}
                />
                <Slider
                  label="Down"
                  min={-8}
                  max={8}
                  step={0.1}
                  value={part.adjust.dy}
                  reset={0}
                  show={(v) => `${v.toFixed(1)} mm`}
                  onChange={(dy) => adjust(id, { dy })}
                />
              </div>
            </details>
          )
        );
      })}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Button onClick={() => save(name)}>{meta ? "Save changes" : "Save pattern"}</Button>
        <Button onClick={() => edit((d) => ({ ...d, pattern: null }))}>Close</Button>
        {meta && (
          <Button
            className="text-accent hover:bg-accent-soft!"
            onClick={() => (sure ? remove(meta) : setSure(true))}
            onBlur={() => setSure(false)}
          >
            <Trash2 size={13} />
            {sure ? "Confirm?" : "Delete"}
          </Button>
        )}
      </div>
    </>
  );
}

function FacePicker({ faces, value, onChange }: { faces: Face[]; value: string; onChange: (id: string) => void }) {
  return (
    <label className="mb-3 flex items-center gap-2.5 text-[12.5px]">
      <span className="shrink-0 font-medium text-ink-2">Target face</span>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
        {faces.map((f) => (
          <option key={f.id} value={f.id} className="bg-panel-solid text-ink">
            {f.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export interface ItemPanelProps extends PanelProps {
  faces: Face[];
  face: string;
  setFace: (id: string) => void;
  selected: Item | null;
  select: (id: string | null) => void;
  patch: (id: string, patch: ItemPatch, key?: string) => void;
  remove: (id: string) => void;
}

export function TextPanel({
  doc,
  faces,
  face,
  setFace,
  selected,
  select,
  patch,
  remove,
  addText,
  focus,
}: ItemPanelProps & { addText: () => void; focus: number }) {
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (focus) {
      input.current?.focus();
      input.current?.select();
    }
  }, [focus]);
  const it = selected?.kind === "text" ? selected : null;
  const texts = doc.items.filter((x) => x.kind === "text");
  const label = (id: string) => faces.find((f) => f.id === id)?.label ?? "Hidden face";
  return (
    <>
      <Group title="Add text">
        <FacePicker faces={faces} value={face} onChange={setFace} />
        <Button primary className="w-full" onClick={addText}>
          <Type size={14} />
          Add message to box
        </Button>
      </Group>

      {it && (
        <Group title="Edit typography">
          <textarea
            ref={input}
            aria-label="Text"
            className="field mb-3 resize-none font-medium"
            rows={2}
            maxLength={200}
            value={it.text}
            onChange={(e) => patch(it.id, { text: e.target.value.replace(/\n/g, " ") }, `text-${it.id}`)}
          />
          <div role="group" aria-label="Font" className="mb-3.5 grid grid-cols-2 gap-1.5">
            {FONTS.map((f) => (
              <button
                key={f.id}
                type="button"
                className="tile h-11 truncate px-2"
                aria-pressed={f.id === it.font}
                style={{ font: cssFont(f.id, 16) }}
                onClick={() => patch(it.id, { font: f.id })}
              >
                {f.name}
              </button>
            ))}
          </div>
          <Slider
            label="Size"
            min={3}
            max={60}
            step={0.5}
            value={Math.min(60, it.size)}
            show={(v) => `${v.toFixed(1)} mm`}
            onChange={(v) => patch(it.id, scaleItem(it, v / it.size), `size-${it.id}`)}
          />
          <Slider
            label="Max width"
            min={10}
            max={120}
            step={1}
            value={Math.min(120, it.maxW)}
            show={(v) => `${Math.round(v)} mm`}
            onChange={(maxW) => patch(it.id, { maxW }, `maxw-${it.id}`)}
          />
          <TurnSlider it={it} patch={patch} />
          <Slider
            label="Outline gap"
            min={0}
            max={6}
            step={0.2}
            value={it.halo}
            show={(v) => `${v.toFixed(1)} mm`}
            onChange={(halo) => patch(it.id, { halo }, `halo-${it.id}`)}
          />
          <div className="mt-1 border-t border-line pt-1">
            <Toggle label="Allow two lines" checked={it.lines === 2} onChange={(v) => patch(it.id, { lines: v ? 2 : 1 })} />
          </div>
          <p className="mb-2 mt-1 text-[12px] font-semibold text-ink-2">Filament colour</p>
          <ColourDots colors={doc.colors} value={it.level} onChange={(level) => patch(it.id, { level })} />
        </Group>
      )}

      <Group title="All text" note={texts.length ? undefined : "No text placed on the box yet."}>
        <ul className="space-y-1">
          {texts.map((t) => (
            <li
              key={t.id}
              className={cx(
                "flex items-center rounded-xl border transition-colors",
                t.id === selected?.id ? "border-accent bg-accent-soft" : "border-transparent hover:bg-sunk",
              )}
            >
              <button type="button" className="min-w-0 flex-1 px-3 py-2 text-left" onClick={() => select(t.id)}>
                <span className="block truncate text-[12.5px] font-semibold text-ink">{t.text || "Empty text"}</span>
                <span className="text-[11px] text-ink-2">{label(t.face)}</span>
              </button>
              <IconButton label={`Delete “${t.text}”`} className="mr-1 h-7! min-w-7!" onClick={() => remove(t.id)}>
                <X size={13} />
              </IconButton>
            </li>
          ))}
        </ul>
      </Group>
    </>
  );
}

function TurnSlider({ it, patch }: { it: Item; patch: ItemPanelProps["patch"] }) {
  return (
    <Slider
      label="Rotation"
      min={-180}
      max={180}
      value={Math.round((it.rot * 180) / Math.PI)}
      reset={0}
      show={(v) => `${v}°`}
      onChange={(v) => patch(it.id, { rot: (v * Math.PI) / 180 }, `rot-${it.id}`)}
    />
  );
}

function StickerTile({ art, colors, add }: { art: string; colors: string[]; add: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const s = STICKERS[art];
  useEffect(() => {
    if (ref.current)
      drawItemThumb(
        ref.current,
        { id: "", kind: "sticker", art, face: "", x: 0, y: 0, rot: 0, level: colors.length > 2 ? 2 : 1, size: s.size },
        colors,
      );
  }, [art, colors, s]);
  return (
    <button
      type="button"
      className="tile cursor-grab active:cursor-grabbing"
      title={s.name}
      aria-label={`Add ${s.name.toLowerCase()}`}
      onClick={add}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("application/x-sticker", art);
        e.dataTransfer.effectAllowed = "copy";
        if (ref.current) e.dataTransfer.setDragImage(ref.current, 34, 34);
      }}
    >
      <canvas ref={ref} className="pointer-events-none aspect-square w-full" />
    </button>
  );
}

function ItemColours({
  doc,
  it,
  patch,
  addColour,
}: {
  doc: Doc;
  it: Item;
  patch: ItemPanelProps["patch"];
  addColour: (hex: string, i: number) => void;
}) {
  const list = coloursOf(it);
  if (!list.length)
    return hasOwnColour(it) ? <ColourDots colors={doc.colors} value={it.level} onChange={(level) => patch(it.id, { level })} /> : null;
  return (
    <ul className="space-y-1.5">
      {list.map((c, i) => {
        const fresh = c.color && doc.colors.length < MAX_COLOURS && !doc.colors.includes(c.color) ? c.color : null;
        return (
          <li key={i} className="flex items-center justify-between rounded-xl border border-line bg-sunk py-1.5 pl-2.5 pr-1.5">
            <span className="flex items-center gap-2 text-[12px] font-semibold">
              <span
                className={cx("size-5 rounded-md border border-black/15", c.level < 0 && !c.color && "see-through")}
                style={{ background: c.color ?? doc.colors[Math.min(c.level, doc.colors.length - 1)] }}
              />
              #{i + 1}
            </span>
            <span className="flex items-center gap-1.5">
              <ColourDots
                size="size-6"
                colors={doc.colors}
                value={c.level < 0 ? -1 : Math.min(c.level, doc.colors.length - 1)}
                onChange={(level) => patch(it.id, recolour(it, i, level))}
              />
              {it.kind === "svg" && (
                <button
                  type="button"
                  aria-label={`Hide colour ${i + 1}`}
                  title="See-through"
                  aria-pressed={c.level < 0}
                  onClick={() => patch(it.id, recolour(it, i, -1))}
                  className={cx(
                    "see-through size-6 rounded-full border border-ink-3/50",
                    c.level < 0 && "ring-2 ring-accent ring-offset-2 ring-offset-panel-solid",
                  )}
                />
              )}
              {fresh && (
                <IconButton
                  label={`Add ${colourName(fresh).toLowerCase()} as a filament`}
                  className="h-7! min-w-7!"
                  onClick={() => addColour(fresh, i)}
                >
                  <Plus size={14} />
                </IconButton>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export interface SavedSvg {
  id: string;
  name: string;
  svg: string;
}

export function StickerPanel({
  doc,
  faces,
  face,
  setFace,
  selected,
  patch,
  addSticker,
  svgs,
  uploadSvg,
  addSvg,
  forgetSvg,
  addColour,
  openColours,
}: ItemPanelProps & {
  addSticker: (art: string) => void;
  svgs: SavedSvg[];
  uploadSvg: (files: File[]) => void;
  addSvg: (s: SavedSvg) => void;
  forgetSvg: (id: string) => void;
  addColour: (hex: string, i: number) => void;
  openColours: () => void;
}) {
  const [over, setOver] = useState(false);
  const groups = [...new Set(Object.values(STICKERS).map((s) => s.group))];
  const it = selected && selected.kind !== "text" ? selected : null;
  return (
    <>
      {it && (
        <Group
          title={it.kind === "svg" ? it.name : STICKERS[it.art].name}
          action={
            <button
              type="button"
              className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-accent hover:bg-accent-soft"
              onClick={openColours}
            >
              Edit spools
            </button>
          }
        >
          <Slider
            label="Size"
            min={3}
            max={120}
            step={0.5}
            value={Math.min(120, it.size)}
            show={(v) => `${v.toFixed(1)} mm`}
            onChange={(v) => patch(it.id, { size: v }, `size-${it.id}`)}
          />
          <TurnSlider it={it} patch={patch} />
          <div className="mt-3">
            <p className="mb-2 text-[12px] font-semibold text-ink-2">Map colours to spools</p>
            <ItemColours doc={doc} it={it} patch={patch} addColour={addColour} />
          </div>
        </Group>
      )}

      <Group title="Your SVGs" note={svgs.length ? undefined : "Each colour inside an SVG can print on any spool."}>
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            uploadSvg([...e.dataTransfer.files]);
          }}
          className={cx(
            "mb-3 flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed p-3.5 text-[12.5px] transition-all focus-within:outline-2 focus-within:outline-accent",
            over ? "border-gold bg-gold-soft" : "border-fill bg-sunk/60 hover:border-gold hover:bg-sunk",
          )}
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-panel-solid text-accent shadow-soft">
            <Upload size={16} />
          </span>
          <span>
            <b className="block font-semibold text-ink">Add SVG sticker</b>
            <span className="text-[11.5px] text-ink-2">Click or drop straight onto the box</span>
          </span>
          <input
            type="file"
            accept=".svg,image/svg+xml"
            multiple
            className="sr-only"
            onChange={(e) => {
              uploadSvg([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </label>
        <div className="grid grid-cols-4 gap-2">
          {svgs.map((s) => (
            <div key={s.id} className="group relative">
              <button
                type="button"
                className="tile w-full cursor-grab active:cursor-grabbing"
                title={s.name}
                aria-label={`Add ${s.name}`}
                onClick={() => addSvg(s)}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("application/x-sticker", `svg:${s.id}`);
                  e.dataTransfer.effectAllowed = "copy";
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- the user's own SVG, held in the page */}
                <img
                  src={`data:image/svg+xml,${encodeURIComponent(s.svg)}`}
                  alt=""
                  draggable={false}
                  className="aspect-square w-full bg-white object-contain p-1.5"
                />
              </button>
              <button
                type="button"
                aria-label={`Remove ${s.name} from this list`}
                title="Remove from this list"
                onClick={() => forgetSvg(s.id)}
                className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-ink text-panel-solid transition-opacity focus-visible:opacity-100 group-hover:opacity-100 pointer-fine:opacity-0"
              >
                <X size={11} />
              </button>
            </div>
          ))}
        </div>
      </Group>

      <Group title="Stickers" note="Drag any tag straight onto the 3D gift box, or click to stamp.">
        <FacePicker faces={faces} value={face} onChange={setFace} />
        {groups.map((g) => (
          <div key={g} className="mb-4 last:mb-0">
            <h4 className="ribbon-eyebrow mb-2">{g}</h4>
            <div className="grid grid-cols-4 gap-2">
              {Object.entries(STICKERS)
                .filter(([, s]) => s.group === g)
                .map(([art]) => (
                  <StickerTile key={art} art={art} colors={doc.colors} add={() => addSticker(art)} />
                ))}
            </div>
          </div>
        ))}
      </Group>
    </>
  );
}

export function ColourPanel({ doc, edit, defaults }: PanelProps & { defaults: string[] | null }) {
  const [open, setOpen] = useState(0);
  const at = Math.min(open, doc.colors.length - 1);
  const set = (i: number, hex: string) =>
    edit((d) => ({ ...d, colors: d.colors.map((c, k) => (k === i ? hex : c)) }), `colour-${i}`);
  return (
    <>
      <Group
        title="Print order"
        note="Colours stack upward in this order during multi-colour printing."
      >
        <ul className="space-y-1.5">
          {doc.colors.map((c, i) => {
            const on = i === at;
            return (
              <li
                key={i}
                className={cx(
                  "flex items-center rounded-2xl border transition-all",
                  on ? "border-accent bg-accent-soft shadow-soft" : "border-line-strong bg-panel-solid hover:border-gold",
                )}
              >
                <button
                  type="button"
                  aria-pressed={on}
                  className="flex min-w-0 flex-1 items-center gap-2.5 p-2 text-left"
                  onClick={() => setOpen(i)}
                >
                  <span className="spool size-7 shrink-0" style={{ backgroundColor: c }} />
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-[13px] font-semibold text-ink">{colourName(c)}</b>
                    <span className="text-[11px] font-medium text-ink-2">{i ? `Raised layer ${i}` : "Base box body"}</span>
                  </span>
                  <span className="rounded-full bg-sunk px-2 py-0.5 font-num text-[10.5px] font-bold text-ink-2">
                    #{i + 1}
                  </span>
                </button>
                {i > 0 && doc.colors.length > 2 && (
                  <IconButton
                    label={`Remove ${colourName(c).toLowerCase()}`}
                    className="mr-1.5 h-7! min-w-7!"
                    onClick={() =>
                      edit((d) => ({
                        ...d,
                        colors: d.colors.filter((_, k) => k !== i),
                        items: d.items.map((it) => mapLevels(it, (l) => (l >= i && l > 1 ? l - 1 : l))),
                      }))
                    }
                  >
                    <X size={13} />
                  </IconButton>
                )}
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex gap-2">
          {doc.colors.length < MAX_COLOURS && (
            <Button
              onClick={() => {
                edit((d) => ({ ...d, colors: [...d.colors, "#d4a64a"] }));
                setOpen(doc.colors.length);
              }}
            >
              <Plus size={14} />
              Add spool
            </Button>
          )}
          {defaults && (
            <Button onClick={() => edit((d) => ({ ...d, colors: defaults }))}>Reset palette</Button>
          )}
        </div>
      </Group>

      <Group title={at ? `Layer ${at} colour` : "Base box colour"}>
        <Swatches value={doc.colors[at]} onPick={(hex) => set(at, hex)} />
        <label className="mt-3.5 flex items-center gap-3 rounded-xl border border-line bg-sunk px-3 py-2 text-[12.5px] font-medium text-ink">
          <input
            type="color"
            value={doc.colors[at]}
            onChange={(e) => set(at, e.target.value)}
            className="h-7 w-10 cursor-pointer rounded-md border border-line-strong bg-panel-solid p-0.5"
          />
          <span className="flex-1">Custom hex shade</span>
          <span className="font-num text-[11.5px] uppercase text-ink-2">{doc.colors[at]}</span>
        </label>
      </Group>
    </>
  );
}

const SURFACES: { id: Surface; label: string }[] = [
  { id: "lidTop", label: "Lid top" },
  { id: "band", label: "Lid sides" },
  { id: "walls", label: "Box walls" },
  { id: "bottom", label: "Bottom" },
];

export function LayoutPanel({ doc, edit }: PanelProps) {
  return (
    <>
      <Group title="Background pattern">
        <Slider
          label="Pattern scale"
          min={0.6}
          max={1.8}
          step={0.05}
          value={doc.scale}
          reset={1}
          show={(v) => `${Math.round(v * 100)}%`}
          onChange={(scale) => edit((d) => ({ ...d, scale }), "scale")}
        />
      </Group>
      <Group
        title="Print artwork on"
        note="Leave Bottom off to preserve the clean original underside mark on the classic box."
      >
        <div className="divide-y divide-line">
          {SURFACES.map((s) => (
            <Toggle
              key={s.id}
              label={s.label}
              checked={doc.on[s.id]}
              onChange={(v) => edit((d) => ({ ...d, on: { ...d.on, [s.id]: v } }))}
            />
          ))}
        </div>
      </Group>
    </>
  );
}

export type ExportKind =
  | "bambu-both"
  | "bambu-base"
  | "bambu-lid"
  | "stl-base"
  | "stl-lid"
  | "3mf-base"
  | "3mf-lid"
  | "guide"
  | "png";

export function PrintPanel({
  doc,
  edit,
  model,
  printer,
  run,
  busy,
}: PanelProps & { model: Model | null; printer: string; run: (k: ExportKind) => void; busy: boolean }) {
  const [bed, setBed] = useState<[number, number] | null>(null);
  useEffect(() => {
    let on = true;
    loadProfile(printer).then(
      (p) => {
        if (on) setBed(profileBed(p));
      },
      () => {},
    );
    return () => {
      on = false;
    };
  }, [printer]);

  const printerName = PRINTERS.find((p) => p.id === printer)?.name ?? "selected printer";
  const fits = (id: NetId) =>
    !bed || !model || (model.nets[id].size[0] <= bed[0] - 2 && model.nets[id].size[1] <= bed[1] - 2);
  const both = fits("base") && fits("lid");
  const size = (id: NetId) => model && `${Math.round(model.nets[id].size[0])} × ${Math.round(model.nets[id].size[1])} mm`;

  const row = (id: NetId, title: string): ReactNode =>
    model && (
      <div className="mb-3.5 rounded-2xl border border-line bg-sunk/50 p-3 last:mb-0">
        <div className="mb-2 flex items-center justify-between">
          <h4 className="flex items-center gap-1.5 text-[12.5px] font-bold text-ink">
            <Layers size={13} className="text-gold" />
            {title}
          </h4>
          <span className="font-num text-[11px] font-semibold text-ink-2">
            {(gridBase(model.nets[id].artZ, doc.lh) + bands(palette(doc)).N * doc.lh).toFixed(1)} mm tall
          </span>
        </div>
        <table className="w-full text-left text-[12px] tabular-nums">
          <thead className="text-[10.5px] uppercase tracking-wider text-ink-3">
            <tr>
              <th className="pb-1.5 font-semibold">Filament</th>
              <th className="pb-1.5 text-right font-semibold">Layer</th>
              <th className="pb-1.5 text-right font-semibold">Z</th>
            </tr>
          </thead>
          <tbody>
            {[{ name: palette(doc)[0].name, color: doc.colors[0], layer: 1, z: 0 }, ...swapsFor(doc, model, id)].map((s, i) => (
              <tr key={i} className="border-t border-line">
                <td className="py-1.5 font-medium text-ink">
                  <span
                    className="mr-2 inline-block size-3 rounded-full border border-black/20 align-[-1.5px]"
                    style={{ background: s.color }}
                  />
                  {s.name}
                </td>
                <td className="text-right font-num text-ink-2">{s.layer}</td>
                <td className="text-right font-num text-ink-2">{s.z ? `${s.z.toFixed(2)}` : "Start"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );

  return (
    <>
      <Group title="Ready-to-slice project">
        {/* Live printer bed fit badge */}
        <div
          className={cx(
            "mb-3 flex items-start gap-2.5 rounded-2xl border p-3 text-[12px] leading-snug",
            both ? "border-ok/30 bg-ok-soft text-ink" : "border-accent/30 bg-accent-soft text-ink",
          )}
        >
          {both ? (
            <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-ok" />
          ) : (
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-accent" />
          )}
          <span>
            {both ? (
              <>
                <b className="font-semibold">Fits {printerName} bed.</b> Plates, filaments, and colour swaps are pre-configured.
              </>
            ) : (
              <>
                <b className="font-semibold">Too wide for {printerName}.</b> The {fits("base") ? "lid" : "box"} is{" "}
                {size(fits("base") ? "lid" : "base")} flat. Pick a larger printer or reduce box size.
              </>
            )}
          </span>
        </div>

        <Button primary className="mb-2 w-full" disabled={busy || !both} onClick={() => run("bambu-both")}>
          <Download size={14} />
          Export Box & Lid (.3mf)
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button disabled={busy || !fits("base")} onClick={() => run("bambu-base")}>
            Box only
          </Button>
          <Button disabled={busy || !fits("lid")} onClick={() => run("bambu-lid")}>
            Lid only
          </Button>
        </div>
      </Group>

      <Group title="Layers & detail">
        <p className="mb-1.5 text-[12px] font-semibold text-ink-2">Layer height (mm)</p>
        <Choice
          label="Layer height"
          value={doc.lh}
          options={LAYER_HEIGHTS.map((v) => ({ v, label: v.toFixed(2) }))}
          onChange={(lh) => edit((d) => ({ ...d, lh }))}
        />
        <p className="mb-1.5 mt-3.5 text-[12px] font-semibold text-ink-2">Colour thickness (mm)</p>
        <Choice
          label="Thickness of each colour"
          value={doc.bandMM}
          options={BANDS.map((v) => ({ v, label: v.toFixed(1) }))}
          onChange={(bandMM) => edit((d) => ({ ...d, bandMM }))}
        />
        <p className="mb-1.5 mt-3.5 text-[12px] font-semibold text-ink-2">Outline detail</p>
        <Choice label="Outline detail" value={doc.ppm} options={DETAIL} onChange={(ppm) => edit((d) => ({ ...d, ppm }))} />
      </Group>

      <Group title="Colour changes">
        {row("base", "Box base")}
        {row("lid", "Gift lid")}
      </Group>

      <Group title="Other exports">
        <div className="grid grid-cols-2 gap-2">
          <Button disabled={busy} onClick={() => run("3mf-base")}>
            Prusa box
          </Button>
          <Button disabled={busy} onClick={() => run("3mf-lid")}>
            Prusa lid
          </Button>
          <Button disabled={busy} onClick={() => run("stl-base")}>
            STL box
          </Button>
          <Button disabled={busy} onClick={() => run("stl-lid")}>
            STL lid
          </Button>
          <Button disabled={busy} onClick={() => run("guide")}>
            <FileText size={13} />
            Print guide
          </Button>
          <Button disabled={busy} onClick={() => run("png")}>
            <ImageIcon size={13} />
            Snapshot
          </Button>
        </div>
      </Group>
    </>
  );
}
