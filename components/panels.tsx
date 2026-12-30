import { useEffect, useRef, useState, type ReactNode } from "react";
import { Box, Circle, Cuboid, Cylinder, Download, Hexagon, Package, Pentagon, Plus, Shuffle, Trash2, Type, Upload, X } from "lucide-react";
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

export interface PanelProps { doc: Doc; edit: Edit }

const SHAPE_ICONS: Record<ShapeId, typeof Box> = { fold: Package, cube: Box, cuboid: Cuboid, cylinder: Cylinder, hex: Hexagon, round: Circle, custom: Pentagon };

export function ShapePanel({ doc, edit }: PanelProps) {
  const uses = SHAPES.find((s) => s.id === doc.shape)!.uses;
  const size = boxSize(doc);
  return (
    <>
      <Group title="Box shape" note={doc.shape === "fold" ? "The original 75 mm box. Its lid locks without glue." : "Walls hinge up from the floor, and glue tabs hold the corners."}>
        <div className="grid grid-cols-3 gap-2.5">
          {SHAPES.map((s) => {
            const Icon = SHAPE_ICONS[s.id];
            return (
              <button key={s.id} type="button" className="tile flex flex-col items-center gap-1.5 px-1 py-3" aria-pressed={s.id === doc.shape} onClick={() => edit((d) => ({ ...d, shape: s.id }))}>
                <Icon size={22} strokeWidth={1.6} />{s.name}
              </button>
            );
          })}
        </div>
      </Group>
      {uses.length > 0 && (
        <Group title="Size" note={`Inside about ${size.w} × ${size.d} × ${size.h} mm.`}>
          {uses.map((k) => {
            const f = DIM_FIELDS[k];
            return <Slider key={k} label={f.label} min={f.min} max={f.max} value={doc.dims[k]} show={(v) => `${k === "h" && doc.shape === "round" ? v / 2 : v} ${f.unit}`} onChange={(v) => edit((d) => ({ ...d, dims: { ...d.dims, [k]: v } }), `dim-${k}`)} />;
          })}
        </Group>
      )}
    </>
  );
}

function DesignTile({ design, on, pick }: { design: Design; on: boolean; pick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (ref.current) void drawDesignThumb(ref.current, design, presetItems(design)); }, [design]);
  return (
    <button type="button" className="tile" aria-pressed={on} onClick={pick}>
      <canvas ref={ref} className="aspect-square w-full bg-sunk" />
      <span className="block px-1 py-2.5">{design.name}</span>
    </button>
  );
}

export function DesignPanel({ doc, edit, saved, savedError, openPattern, upload, removePattern, savePattern }: PanelProps & {
  saved: PatternMeta[]; savedError: string; openPattern: (m: PatternMeta) => void; upload: (files: File[]) => void; removePattern: (m: PatternMeta) => void; savePattern: (name: string) => void;
}) {
  const [over, setOver] = useState(false);
  const p = doc.pattern;
  const meta = p?.id ? saved.find((m) => m.id === p.id) : undefined;
  return (
    <>
      <Group title="Designs" note="Changing the design keeps the words and stickers you added yourself.">
        <div className="grid grid-cols-2 gap-2.5">
          {DESIGNS.map((d) => <DesignTile key={d.id} design={d} on={!p && d.id === doc.designId} pick={() => edit((x) => applyDesign(x, d))} />)}
        </div>
      </Group>
      <Group title="Your patterns" note={savedError || undefined}>
        <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); upload([...e.dataTransfer.files]); }}
          className={cx("mb-3 flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed p-4 text-sm focus-within:outline-2 focus-within:outline-accent", over ? "border-accent bg-accent-soft" : "border-ink-2/40 hover:bg-sunk")}>
          <Upload size={17} className="shrink-0" />
          <span><b className="font-semibold">Upload SVG</b><br /><span className="text-ink-2">One for the box, one for the lid, or both</span></span>
          <input type="file" accept=".svg,image/svg+xml" multiple className="sr-only" onChange={(e) => { upload([...(e.target.files ?? [])]); e.target.value = ""; }} />
        </label>
        {p && (
          <div className="mb-3 rounded-2xl border-2 border-line p-3.5">
            <PatternEditor key={p.id ?? p.name} doc={doc} edit={edit} meta={meta} save={savePattern} remove={removePattern} />
          </div>
        )}
        <div className="grid grid-cols-3 gap-2">
          {saved.map((m) => (
            <button key={m.id} type="button" className="tile" aria-pressed={p?.id === m.id} onClick={() => openPattern(m)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- small local PNGs that change on save */}
              {m.thumb ? <img src={patternApi.thumbUrl(m)} alt="" loading="lazy" className="aspect-square w-full" /> : <span className="block aspect-square bg-sunk" />}
              <span className="block truncate px-1 py-1.5 text-xs">{m.name}</span>
            </button>
          ))}
        </div>
      </Group>
    </>
  );
}

function PatternEditor({ doc, edit, meta, save, remove }: PanelProps & { meta?: PatternMeta; save: (name: string) => void; remove: (m: PatternMeta) => void }) {
  const p = doc.pattern!;
  const [name, setName] = useState(p.name);
  const [sure, setSure] = useState(false);
  const adjust = (id: NetId, patch: object) => edit((d) => {
    const part = d.pattern?.[id];
    return part ? { ...d, pattern: { ...d.pattern!, [id]: { ...part, adjust: { ...part.adjust, ...patch } } } } : d;
  }, `adjust-${id}-${Object.keys(patch)}`);
  return (
    <>
      <input aria-label="Pattern name" className="field mb-3" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      {(["base", "lid"] as const).map((id) => {
        const part = p[id];
        return part && (
          <details key={id} className="mb-2 text-sm">
            <summary className="py-1.5 font-medium">Adjust fit on the {id === "base" ? "box" : "lid"}</summary>
            <Slider label="Size" min={0.9} max={1.1} step={0.002} value={part.adjust.scale} reset={1} show={(v) => `${(v * 100).toFixed(1)}%`} onChange={(scale) => adjust(id, { scale })} />
            <Slider label="Across" min={-8} max={8} step={0.1} value={part.adjust.dx} reset={0} show={(v) => `${v.toFixed(1)} mm`} onChange={(dx) => adjust(id, { dx })} />
            <Slider label="Down" min={-8} max={8} step={0.1} value={part.adjust.dy} reset={0} show={(v) => `${v.toFixed(1)} mm`} onChange={(dy) => adjust(id, { dy })} />
          </details>
        );
      })}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={() => save(name)}>{meta ? "Save changes" : "Save pattern"}</Button>
        <Button onClick={() => edit((d) => ({ ...d, pattern: null }))}>Close</Button>
        {meta && <Button className="text-accent" onClick={() => (sure ? remove(meta) : setSure(true))} onBlur={() => setSure(false)}><Trash2 size={14} />{sure ? "Delete for good?" : "Delete"}</Button>}
      </div>
    </>
  );
}

function FacePicker({ faces, value, onChange }: { faces: Face[]; value: string; onChange: (id: string) => void }) {
  return (
    <label className="mb-3 flex items-center gap-3 text-sm">
      <span className="shrink-0">Put it on</span>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
        {faces.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
      </select>
    </label>
  );
}

export interface ItemPanelProps extends PanelProps {
  faces: Face[]; face: string; setFace: (id: string) => void; selected: Item | null; select: (id: string | null) => void;
  patch: (id: string, patch: ItemPatch, key?: string) => void; remove: (id: string) => void;
}

export function TextPanel({ doc, faces, face, setFace, selected, select, patch, remove, addText, focus }: ItemPanelProps & { addText: () => void; focus: number }) {
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (focus) { input.current?.focus(); input.current?.select(); } }, [focus]);
  const it = selected?.kind === "text" ? selected : null;
  const texts = doc.items.filter((x) => x.kind === "text");
  const label = (id: string) => faces.find((f) => f.id === id)?.label ?? "Hidden face";
  return (
    <>
      <Group title="Add text">
        <FacePicker faces={faces} value={face} onChange={setFace} />
        <Button primary className="w-full" onClick={addText}><Type size={15} />Add text</Button>
      </Group>
      {it && (
        <Group title="Selected text">
          <textarea ref={input} aria-label="Text" className="field mb-3 resize-none" rows={2} maxLength={200} value={it.text} onChange={(e) => patch(it.id, { text: e.target.value.replace(/\n/g, " ") }, `text-${it.id}`)} />
          <div role="group" aria-label="Font" className="mb-4 grid grid-cols-2 gap-2">
            {FONTS.map((f) => (
              <button key={f.id} type="button" className="tile h-12 truncate px-2" aria-pressed={f.id === it.font} style={{ font: cssFont(f.id, 17) }} onClick={() => patch(it.id, { font: f.id })}>{f.name}</button>
            ))}
          </div>
          <Slider label="Size" min={3} max={60} step={0.5} value={Math.min(60, it.size)} show={(v) => `${v.toFixed(1)} mm`} onChange={(v) => patch(it.id, scaleItem(it, v / it.size), `size-${it.id}`)} />
          <Slider label="Max width" min={10} max={120} step={1} value={Math.min(120, it.maxW)} show={(v) => `${Math.round(v)} mm`} onChange={(maxW) => patch(it.id, { maxW }, `maxw-${it.id}`)} />
          <TurnSlider it={it} patch={patch} />
          <Slider label="Outline gap" min={0} max={6} step={0.2} value={it.halo} show={(v) => `${v.toFixed(1)} mm`} onChange={(halo) => patch(it.id, { halo }, `halo-${it.id}`)} />
          <Toggle label="Allow two lines" checked={it.lines === 2} onChange={(v) => patch(it.id, { lines: v ? 2 : 1 })} />
          <p className="mb-2 mt-1 text-sm">Colour</p>
          <ColourDots colors={doc.colors} value={it.level} onChange={(level) => patch(it.id, { level })} />
        </Group>
      )}
      <Group title="All text" note={texts.length ? undefined : "No text yet."}>
        <ul className="space-y-1">
          {texts.map((t) => (
            <li key={t.id} className={cx("flex items-center rounded-xl", t.id === selected?.id ? "bg-accent-soft" : "hover:bg-sunk")}>
              <button type="button" className="min-w-0 flex-1 px-3 py-2 text-left" onClick={() => select(t.id)}>
                <span className="block truncate text-sm font-medium">{t.text || "Empty text"}</span>
                <span className="text-xs text-ink-2">{label(t.face)}</span>
              </button>
              <IconButton label={`Delete “${t.text}”`} onClick={() => remove(t.id)}><X size={14} /></IconButton>
            </li>
          ))}
        </ul>
      </Group>
    </>
  );
}

function TurnSlider({ it, patch }: { it: Item; patch: ItemPanelProps["patch"] }) {
  return <Slider label="Turn" min={-180} max={180} value={Math.round((it.rot * 180) / Math.PI)} reset={0} show={(v) => `${v}°`} onChange={(v) => patch(it.id, { rot: (v * Math.PI) / 180 }, `rot-${it.id}`)} />;
}

function StickerTile({ art, colors, add }: { art: string; colors: string[]; add: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const s = STICKERS[art];
  useEffect(() => {
    if (ref.current) drawItemThumb(ref.current, { id: "", kind: "sticker", art, face: "", x: 0, y: 0, rot: 0, level: colors.length > 2 ? 2 : 1, size: s.size }, colors);
  }, [art, colors, s]);
  return (
    <button type="button" className="tile cursor-grab active:cursor-grabbing" title={s.name} aria-label={`Add ${s.name.toLowerCase()}`} onClick={add}
      draggable onDragStart={(e) => { e.dataTransfer.setData("application/x-sticker", art); e.dataTransfer.effectAllowed = "copy"; if (ref.current) e.dataTransfer.setDragImage(ref.current, 34, 34); }}>
      <canvas ref={ref} className="pointer-events-none aspect-square w-full" />
    </button>
  );
}

/** Which filament each colour of a sticker or SVG prints in. */
function ItemColours({ doc, it, patch, addColour }: { doc: Doc; it: Item; patch: ItemPanelProps["patch"]; addColour: (hex: string, i: number) => void }) {
  const list = coloursOf(it);
  if (!list.length) return hasOwnColour(it) ? <ColourDots colors={doc.colors} value={it.level} onChange={(level) => patch(it.id, { level })} /> : null;
  return (
    <ul className="space-y-1.5">
      {list.map((c, i) => {
        const fresh = c.color && doc.colors.length < MAX_COLOURS && !doc.colors.includes(c.color) ? c.color : null;
        return (
          <li key={i} className="flex items-center justify-between rounded-2xl bg-sunk py-1.5 pl-3 pr-2">
            <span className="flex items-center gap-2 text-sm font-medium">
              <span className={cx("size-6 rounded-lg border border-black/15", c.level < 0 && !c.color && "see-through")} style={{ background: c.color ?? doc.colors[Math.min(c.level, doc.colors.length - 1)] }} />{i + 1}
            </span>
            <span className="flex items-center gap-1.5">
              <ColourDots size="size-7" colors={doc.colors} value={c.level < 0 ? -1 : Math.min(c.level, doc.colors.length - 1)} onChange={(level) => patch(it.id, recolour(it, i, level))} />
              {it.kind === "svg" && (
                <button type="button" aria-label={`Hide colour ${i + 1}`} title="See-through" aria-pressed={c.level < 0} onClick={() => patch(it.id, recolour(it, i, -1))}
                  className={cx("see-through size-7 rounded-full border border-ink-2/40", c.level < 0 && "ring-3 ring-accent ring-offset-2 ring-offset-panel")} />
              )}
              {fresh && <IconButton label={`Add ${colourName(fresh).toLowerCase()} as a filament`} className="min-w-8! h-8!" onClick={() => addColour(fresh, i)}><Plus size={15} /></IconButton>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export interface SavedSvg { id: string; name: string; svg: string }

export function StickerPanel({ doc, faces, face, setFace, selected, patch, addSticker, svgs, uploadSvg, addSvg, forgetSvg, addColour, openColours }: ItemPanelProps & {
  addSticker: (art: string) => void; svgs: SavedSvg[]; uploadSvg: (files: File[]) => void; addSvg: (s: SavedSvg) => void; forgetSvg: (id: string) => void;
  addColour: (hex: string, i: number) => void; openColours: () => void;
}) {
  const [over, setOver] = useState(false);
  const groups = [...new Set(Object.values(STICKERS).map((s) => s.group))];
  const it = selected && selected.kind !== "text" ? selected : null;
  return (
    <>
      {it && (
        <Group title={it.kind === "svg" ? it.name : STICKERS[it.art].name}>
          <Slider label="Size" min={3} max={120} step={0.5} value={Math.min(120, it.size)} show={(v) => `${v.toFixed(1)} mm`} onChange={(v) => patch(it.id, { size: v }, `size-${it.id}`)} />
          <TurnSlider it={it} patch={patch} />
          <h4 className="mb-2 mt-4 flex items-center justify-between text-[13px] font-semibold">Colours<button type="button" className="rounded-lg px-2 py-1 text-sm font-semibold text-accent hover:bg-sunk" onClick={openColours}>Change filaments</button></h4>
          <ItemColours doc={doc} it={it} patch={patch} addColour={addColour} />
        </Group>
      )}
      <Group title="Your SVGs" note={svgs.length ? undefined : "Each colour in the SVG can print in any of your filaments."}>
        <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); uploadSvg([...e.dataTransfer.files]); }}
          className={cx("mb-3 flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed p-4 text-sm focus-within:outline-2 focus-within:outline-accent", over ? "border-accent bg-accent-soft" : "border-ink-2/40 hover:bg-sunk")}>
          <Upload size={19} className="shrink-0 text-accent" />
          <span><b className="text-[13px] font-semibold">Add SVG</b><br /><span className="text-ink-2">Choose a file or drop it here</span></span>
          <input type="file" accept=".svg,image/svg+xml" multiple className="sr-only" onChange={(e) => { uploadSvg([...(e.target.files ?? [])]); e.target.value = ""; }} />
        </label>
        <div className="grid grid-cols-4 gap-2">
          {svgs.map((s) => (
            <div key={s.id} className="group relative">
              <button type="button" className="tile w-full cursor-grab active:cursor-grabbing" title={s.name} aria-label={`Add ${s.name}`} onClick={() => addSvg(s)}
                draggable onDragStart={(e) => { e.dataTransfer.setData("application/x-sticker", `svg:${s.id}`); e.dataTransfer.effectAllowed = "copy"; }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- the user's own SVG, held in the page */}
                <img src={`data:image/svg+xml,${encodeURIComponent(s.svg)}`} alt="" draggable={false} className="aspect-square w-full bg-white object-contain p-1.5" />
              </button>
              <button type="button" aria-label={`Remove ${s.name} from this list`} title="Remove from this list" onClick={() => forgetSvg(s.id)}
                className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-ink text-panel focus-visible:opacity-100 group-hover:opacity-100 pointer-fine:opacity-0"><X size={13} /></button>
            </div>
          ))}
        </div>
      </Group>
      <Group title="Stickers" note="Drag one straight onto the box, or click to add it.">
        <FacePicker faces={faces} value={face} onChange={setFace} />
        {groups.map((g) => (
          <div key={g} className="mb-4">
            <h4 className="mb-1.5 text-sm font-medium text-ink-2">{g}</h4>
            <div className="grid grid-cols-4 gap-2">
              {Object.entries(STICKERS).filter(([, s]) => s.group === g).map(([art]) => <StickerTile key={art} art={art} colors={doc.colors} add={() => addSticker(art)} />)}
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
  const set = (i: number, hex: string) => edit((d) => ({ ...d, colors: d.colors.map((c, k) => (k === i ? hex : c)) }), `colour-${i}`);
  return (
    <>
      <Group title="Filaments" note="Each colour prints on top of the one before it, so the order here is the printing order.">
        <ul className="space-y-1.5">
          {doc.colors.map((c, i) => (
            <li key={i} className={cx("flex items-center rounded-2xl border-2", i === at ? "border-accent bg-accent-soft" : "border-line")}>
              <button type="button" aria-pressed={i === at} className="flex min-w-0 flex-1 items-center gap-3 p-2.5 text-left" onClick={() => setOpen(i)}>
                <span className="spool size-10 shrink-0" style={{ backgroundColor: c }} />
                <span className="text-sm"><b className="block font-semibold">{colourName(c)}</b><span className="text-ink-2">{i ? `Layer ${i}` : "Box colour"}</span></span>
              </button>
              {i > 0 && doc.colors.length > 2 && (
                <IconButton label={`Remove ${colourName(c).toLowerCase()}`} onClick={() => edit((d) => ({ ...d, colors: d.colors.filter((_, k) => k !== i), items: d.items.map((it) => mapLevels(it, (l) => (l >= i && l > 1 ? l - 1 : l))) }))}><X size={14} /></IconButton>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-3 flex gap-2">
          {doc.colors.length < MAX_COLOURS && <Button onClick={() => { edit((d) => ({ ...d, colors: [...d.colors, "#f7d23b"] })); setOpen(doc.colors.length); }}><Plus size={14} />Add colour</Button>}
          {defaults && <Button onClick={() => edit((d) => ({ ...d, colors: defaults }))}>Design colours</Button>}
        </div>
      </Group>
      <Group title={at ? `Layer ${at} colour` : "Box colour"}>
        <Swatches value={doc.colors[at]} onPick={(hex) => set(at, hex)} />
        <label className="mt-3 flex items-center gap-3 text-sm">
          <input type="color" value={doc.colors[at]} onChange={(e) => set(at, e.target.value)} className="h-10 w-14 cursor-pointer rounded-lg border border-line bg-panel p-1" />
          Any other colour
        </label>
      </Group>
    </>
  );
}

const SURFACES: { id: Surface; label: string }[] = [{ id: "lidTop", label: "Lid top" }, { id: "band", label: "Lid sides" }, { id: "walls", label: "Box walls" }, { id: "bottom", label: "Bottom" }];

export function LayoutPanel({ doc, edit }: PanelProps) {
  return (
    <>
      <Group title="Background">
        <Slider label="Pattern size" min={0.6} max={1.8} step={0.05} value={doc.scale} reset={1} show={(v) => `${Math.round(v * 100)}%`} onChange={(scale) => edit((d) => ({ ...d, scale }), "scale")} />
        <Button className="w-full" onClick={() => { const seed = Math.floor(Math.random() * 1e6); edit((d) => ({ ...d, seed })); }}><Shuffle size={14} />Shuffle</Button>
      </Group>
      <Group title="Print colour on" note="Leave the bottom off to keep the original logo on the classic box.">
        <div className="divide-y divide-line">
          {SURFACES.map((s) => <Toggle key={s.id} label={s.label} checked={doc.on[s.id]} onChange={(v) => edit((d) => ({ ...d, on: { ...d.on, [s.id]: v } }))} />)}
        </div>
      </Group>
    </>
  );
}

export type ExportKind = "bambu-both" | "bambu-base" | "bambu-lid" | "stl-base" | "stl-lid" | "3mf-base" | "3mf-lid" | "guide" | "png";

export function PrintPanel({ doc, edit, model, printer, run, busy }: PanelProps & { model: Model | null; printer: string; run: (k: ExportKind) => void; busy: boolean }) {
  const [bed, setBed] = useState<[number, number] | null>(null);
  useEffect(() => {
    let on = true;
    loadProfile(printer).then((p) => { if (on) setBed(profileBed(p)); }, () => {});
    return () => { on = false; };
  }, [printer]);
  const name = PRINTERS.find((p) => p.id === printer)?.name;
  const fits = (id: NetId) => !bed || !model || (model.nets[id].size[0] <= bed[0] - 2 && model.nets[id].size[1] <= bed[1] - 2);
  const both = fits("base") && fits("lid");
  const size = (id: NetId) => model && `${Math.round(model.nets[id].size[0])} × ${Math.round(model.nets[id].size[1])} mm`;
  const row = (id: NetId, title: string): ReactNode => model && (
    <div className="mb-4">
      <h4 className="mb-1 flex justify-between text-sm font-medium">{title}<span className="font-normal text-ink-2">{(gridBase(model.nets[id].artZ, doc.lh) + bands(palette(doc)).N * doc.lh).toFixed(1)} mm tall</span></h4>
      <table className="w-full text-left text-[13px] tabular-nums">
        <thead className="text-ink-2"><tr><th className="py-1 font-normal">Colour</th><th className="text-right font-normal">From layer</th><th className="text-right font-normal">Height</th></tr></thead>
        <tbody>
          {[{ name: palette(doc)[0].name, color: doc.colors[0], layer: 1, z: 0 }, ...swapsFor(doc, model, id)].map((s, i) => (
            <tr key={i} className="border-t border-line"><td className="py-1.5"><span className="mr-2 inline-block size-3 rounded-full border border-black/20 align-[-1px]" style={{ background: s.color }} />{s.name}</td><td className="text-right">{s.layer}</td><td className="text-right">{s.z ? `${s.z.toFixed(2)} mm` : "Start"}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <>
      <Group title="Bambu Studio project" note={both ? "Plates, filaments and colour changes are already set up." : `The ${fits("base") ? "lid" : "box"} is ${size(fits("base") ? "lid" : "base")} flat, too big for the ${name}. Pick a bigger printer or a smaller box.`}>
        <Button primary className="mb-2 w-full" disabled={busy || !both} onClick={() => run("bambu-both")}><Download size={15} />Box and lid</Button>
        <div className="grid grid-cols-2 gap-2">
          <Button disabled={busy || !fits("base")} onClick={() => run("bambu-base")}>Box only</Button>
          <Button disabled={busy || !fits("lid")} onClick={() => run("bambu-lid")}>Lid only</Button>
        </div>
      </Group>
      <Group title="Layers">
        <p className="mb-1.5 text-sm">Layer height (mm)</p>
        <Choice label="Layer height" value={doc.lh} options={LAYER_HEIGHTS.map((v) => ({ v, label: v.toFixed(2) }))} onChange={(lh) => edit((d) => ({ ...d, lh }))} />
        <p className="mb-1.5 mt-4 text-sm">Thickness of each colour (mm)</p>
        <Choice label="Thickness of each colour" value={doc.bandMM} options={BANDS.map((v) => ({ v, label: v.toFixed(1) }))} onChange={(bandMM) => edit((d) => ({ ...d, bandMM }))} />
        <p className="mb-1.5 mt-4 text-sm">Outline detail</p>
        <Choice label="Outline detail" value={doc.ppm} options={DETAIL} onChange={(ppm) => edit((d) => ({ ...d, ppm }))} />
      </Group>
      <Group title="Colour changes">{row("base", "Box")}{row("lid", "Lid")}</Group>
      <Group title="Other files">
        <div className="grid grid-cols-2 gap-2">
          <Button disabled={busy} onClick={() => run("3mf-base")}>Prusa box</Button>
          <Button disabled={busy} onClick={() => run("3mf-lid")}>Prusa lid</Button>
          <Button disabled={busy} onClick={() => run("stl-base")}>STL box</Button>
          <Button disabled={busy} onClick={() => run("stl-lid")}>STL lid</Button>
          <Button disabled={busy} onClick={() => run("guide")}>Print guide</Button>
          <Button disabled={busy} onClick={() => run("png")}>Picture</Button>
        </div>
      </Group>
    </>
  );
}
