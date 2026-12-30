"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import {
  Box, BringToFront, Copy, Download, FolderOpen, LayoutGrid, Moon, Package, Palette, Play, Printer, Redo2, RotateCcw, Save, SendToBack, Shapes, Sparkles, Square, Sticker, Sun, Trash2, Type, Undo2, UnfoldVertical, X,
} from "lucide-react";
import { PRINTERS } from "@/lib/bambu";
import { unitCenter } from "@/lib/box";
import { allFaces, Builder, type Model } from "@/lib/build";
import { colourName, designById } from "@/lib/designs";
import { defaultDoc, MAX_COLOURS, newId, readAdjust, readDoc } from "@/lib/doc";
import { download, exportBambu, exportPart, fileSlug, printGuide } from "@/lib/exports";
import { coloursOf, hasOwnColour, keepOnFace, mapLevels, partsFor, recolour } from "@/lib/items";
import { boxSize } from "@/lib/shapes";
import { STICKERS } from "@/lib/stickers";
import { nameFromFiles, patternApi, type PatternMeta } from "@/lib/store";
import { mergeColours, rgbHex } from "@/lib/upload";
import { Viewer, type Side, type ViewMode } from "@/lib/viewer";
import type { Item, ItemPatch, NetId, OpenPattern, PatternPart } from "@/lib/types";
import { ColourPanel, DesignPanel, LayoutPanel, PrintPanel, ShapePanel, StickerPanel, TextPanel, type ExportKind, type SavedSvg } from "./panels";
import { Button, ColourDots, cx, IconButton, Slider } from "./ui";
import { useDrag } from "./useDrag";
import { useHistory } from "./useHistory";

type Tab = "shape" | "design" | "text" | "stickers" | "colours" | "layout" | "print";
const TABS: { id: Tab; label: string; icon: typeof Package; group?: string }[] = [
  { id: "shape", label: "Box", icon: Package, group: "Basic" },
  { id: "design", label: "Designs", icon: LayoutGrid },
  { id: "text", label: "Text", icon: Type },
  { id: "stickers", label: "Stickers", icon: Sticker },
  { id: "colours", label: "Colours", icon: Palette, group: "Finish" },
  { id: "layout", label: "Layout", icon: Shapes },
  { id: "print", label: "Print", icon: Printer },
];
const SIDES: { id: Side; label: string; face?: string }[] = [
  { id: "top", label: "Lid", face: "lidTop" }, { id: "front", label: "Front", face: "front" }, { id: "right", label: "Right", face: "right" }, { id: "back", label: "Back", face: "back" }, { id: "left", label: "Left", face: "left" },
];
const STORE = "giftbox-lab.";
const PANEL_SPACE = 324;
const MAX_SVG = 500_000; // characters; a design with a few of these still fits in the browser's storage

const remember = (key: string, value: string) => { try { localStorage.setItem(STORE + key, value); } catch { /* private window, or full */ } };
const recall = (key: string) => { try { return localStorage.getItem(STORE + key); } catch { return null; } };
const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

const far = (a: string, b: string) => {
  const d = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16));
  return Math.hypot(...d) > 90;
};
const readSvgs = (): SavedSvg[] => {
  try {
    const list: unknown = JSON.parse(recall("svgs") ?? "[]");
    return Array.isArray(list) ? list.filter((s) => typeof s?.id === "string" && typeof s.name === "string" && typeof s.svg === "string") : [];
  } catch { return []; }
};

export default function Studio() {
  const { doc, edit, undo, redo, load, canUndo, canRedo } = useHistory(defaultDoc);
  const [name, setName] = useState("my-gift-box");
  const [tab, setTab] = useState<Tab | null>("design");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [face, setFace] = useState("lidTop");
  const [mode, setMode] = useState<ViewMode>("box");
  const [fold, setFold] = useState(0);
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const [printer, setPrinter] = useState("a1");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState("Loading the box…");
  const [note, setNote] = useState("");
  const [model, setModel] = useState<Model | null>(null);
  const [draft, setDraft] = useState("");
  const [guide, setGuide] = useState({ x: false, y: false });
  const [focus, setFocus] = useState(0);
  const [saved, setSaved] = useState<PatternMeta[]>([]);
  const [savedError, setSavedError] = useState("");
  const [svgs, setSvgs] = useState<SavedSvg[]>([]);

  const stage = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const builder = useRef<Builder | null>(null);
  const run = useRef(0);
  const settled = useRef<Promise<boolean>>(Promise.resolve(true));

  const selected = useMemo(() => doc.items.find((it) => it.id === selectedId) ?? null, [doc.items, selectedId]);
  const faces = useMemo(() => (model ? allFaces(model) : []), [model]);
  const target = faces.some((f) => f.id === face) ? face : "lidTop";

  // ---- editing items
  const patch = useCallback((id: string, p: ItemPatch, key?: string) =>
    edit((d) => ({ ...d, items: d.items.map((it) => (it.id === id ? ({ ...it, ...p, preset: false } as Item) : it)) }), key), [edit]);
  const remove = useCallback((id: string) => { edit((d) => ({ ...d, items: d.items.filter((it) => it.id !== id) })); setSelectedId((s) => (s === id ? null : s)); }, [edit]);
  const select = useCallback((id: string | null) => {
    setSelectedId(id);
    const it = id && doc.items.find((x) => x.id === id);
    if (!it) return;
    setFace(it.face);
    // follow the selection between the two item panels, but leave other panels open
    setTab((t) => (t === "text" || t === "stickers" ? (it.kind === "text" ? "text" : "stickers") : t));
  }, [doc.items]);
  const editText = useCallback(() => { setTab("text"); setFocus((n) => n + 1); }, []);

  const add = useCallback((make: (id: string, face: string, x: number, y: number) => Item, at?: { face: string; x: number; y: number }, colors?: string[]) => {
    const f = faces.find((q) => q.id === (at?.face ?? target));
    if (!f) return;
    const [x, y] = at ? [at.x, at.y] : unitCenter(f.surface);
    const it = make(newId(), f.id, x, y);
    // a face that is switched off would hide the new item
    edit((d) => ({ ...d, colors: colors ?? d.colors, on: { ...d.on, [f.surface]: true }, items: [...d.items, it] }));
    setSelectedId(it.id);
    setFace(f.id);
    if (!at && mode === "box") {
      const side = SIDES.find((s) => s.face === f.id);
      if (side) viewer.current?.look(side.id);
    }
  }, [edit, faces, mode, target]);

  const addText = () => {
    add((id, on, x, y) => ({
      id, kind: "text", face: on, x, y, rot: 0, level: doc.colors.length - 1, text: "Your text", font: "fredoka", size: on.startsWith("lid") && on !== "lidTop" ? 8 : 12, maxW: 64, lines: 2, align: "center",
      halo: doc.pattern || !["peekaboo", "mystery", "plain"].includes(doc.designId) ? 3 : 0,
    }));
    setFocus((n) => n + 1);
  };
  const addSticker = (art: string, at?: { face: string; x: number; y: number }) => {
    if (!(art in STICKERS)) return;
    add((id, on, x, y) => ({ id, kind: "sticker", art, face: on, x, y, rot: 0, level: doc.colors.length > 2 ? 2 : 1, size: on.startsWith("lid") && on !== "lidTop" ? Math.min(12, STICKERS[art].size) : STICKERS[art].size }), at);
  };
  const addSvg = async (saved: SavedSvg, at?: { face: string; x: number; y: number }) => {
    try {
      const art = await builder.current!.readArt(saved.name, saved.svg);
      // free filament slots go to colours the box doesn't have yet
      const colors = [...doc.colors];
      for (const { rgb } of art.colours) {
        const hex = rgbHex(rgb);
        if (colors.length < MAX_COLOURS && colors.every((c) => far(c, hex))) colors.push(hex);
      }
      const ratio = art.bbox.w / art.bbox.h;
      add((id, on, x, y) => ({
        id, kind: "svg", name: saved.name, svg: saved.svg, parts: partsFor(art, colors), ratio, face: on, x, y, rot: 0, level: 1,
        size: (on.startsWith("lid") && on !== "lidTop" ? 12 : 36) * Math.min(1, ratio),
      }), at, colors);
    } catch (e) { setNote(message(e)); }
  };
  const uploadSvgs = async (files: File[], at?: { face: string; x: number; y: number }) => {
    const fresh: SavedSvg[] = [];
    for (const f of files) {
      try {
        if (!/\.svg$/i.test(f.name) && f.type !== "image/svg+xml") throw new Error(`${f.name} isn’t an SVG. Only SVG files can be added.`);
        const svg = await f.text();
        if (svg.length > MAX_SVG) throw new Error(`${f.name} is too big. Simplify it to under 500 KB.`);
        const name = f.name.replace(/\.svg$/i, "").slice(0, 60) || "SVG";
        await builder.current!.readArt(name, svg);
        fresh.push({ id: newId(), name, svg });
      } catch (e) { setNote(message(e)); }
    }
    if (!fresh.length) return;
    const next = [...fresh, ...svgs.filter((s) => fresh.every((n) => n.svg !== s.svg))].slice(0, 24);
    setSvgs(next);
    remember("svgs", JSON.stringify(next));
    await addSvg(fresh[0], at);
  };
  const forgetSvg = (id: string) => { const next = svgs.filter((s) => s.id !== id); setSvgs(next); remember("svgs", JSON.stringify(next)); };
  /** Loads one of an item's own colours as a new filament and prints that part in it. */
  const addColour = (hex: string, i: number) => {
    if (!selected || doc.colors.length >= MAX_COLOURS) return;
    const level = doc.colors.length;
    edit((d) => ({ ...d, colors: [...d.colors, hex], items: d.items.map((it) => (it.id === selected.id ? ({ ...it, ...recolour(it, i, level) } as Item) : it)) }));
  };
  const reorder = (id: string, front: boolean) => edit((d) => {
    const it = d.items.find((x) => x.id === id);
    if (!it) return d;
    const rest = d.items.filter((x) => x.id !== id);
    return { ...d, items: front ? [...rest, it] : [it, ...rest] };
  });
  const duplicate = useCallback((it: Item) => {
    const id = newId();
    edit((d) => ({ ...d, items: [...d.items, { ...it, id, x: it.x + 5, y: it.y + 5, preset: false, ...(it.kind === "text" ? { slot: undefined } : {}) } as Item] }));
    setSelectedId(id);
  }, [edit]);

  // ---- the 3D view
  const { onPointerDown, attach } = useDrag(viewer, {
    items: doc.items, selected, select, patch, pickFace: setFace, setGuide, editText,
    setDraft: (f) => setDraft(f ? [...new Set(f)].sort().join() : ""),
  });

  useEffect(() => {
    let live = true;
    const v = new Viewer(stage.current!, onPointerDown.current);
    const b = new Builder();
    viewer.current = v;
    builder.current = b;
    v.onFold = setFold;
    const detach = attach.current(v.canvas);
    void (async () => {
      try {
        await b.load();
        if (!live) return;
        const project = recall("project");
        if (project) {
          try { const p = JSON.parse(project); load(readDoc(p.doc)); if (typeof p.name === "string") setName(p.name); } catch { /* start fresh */ }
        }
        const p = recall("printer");
        if (PRINTERS.some((q) => q.id === p)) setPrinter(p!);
        setSvgs(readSvgs());
        setDark(document.documentElement.classList.contains("dark"));
        setReady(true);
      } catch (e) { if (live) { setBusy(""); setNote(message(e)); } }
    })();
    return () => { live = false; detach(); v.dispose(); viewer.current = null; builder.current = null; setReady(false); };
  }, [attach, load, onPointerDown]);

  const refreshSaved = useCallback(() => patternApi.list().then((l) => { setSaved(l); setSavedError(""); }, (e) => setSavedError(message(e))), []);
  useEffect(() => { void refreshSaved(); }, [refreshSaved]);

  const started = useRef(false);
  useEffect(() => {
    const v = viewer.current, b = builder.current;
    if (!ready || !v || !b) { started.current = false; return; }
    const mine = ++run.current;
    const late = setTimeout(() => { if (mine === run.current) setBusy("Updating…"); }, 250);
    v.setColors(doc.colors);
    settled.current = b.update(doc, { model: (m) => { v.setModel(m); setModel(m); }, face: (id, r) => v.setFace(id, r) }, () => mine !== run.current || builder.current !== b, new Set(draft.split(",").filter(Boolean)))
      .then((done) => {
        if (done && !started.current) { started.current = true; v.playFold(); }
        return done;
      }, (e) => { setNote(message(e)); return false; })
      .finally(() => { clearTimeout(late); if (mine === run.current) setBusy(""); });
  }, [doc, draft, ready]);

  useEffect(() => { viewer.current?.select(selected, guide); }, [selected, guide, model]);
  useEffect(() => {
    const fit = () => {
      const wide = window.innerWidth >= 768;
      viewer.current?.setInset(tab && wide ? PANEL_SPACE : 0, tab && !wide ? Math.round((stage.current?.clientHeight ?? 0) * 0.46) : 0);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [tab, ready]);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => remember("project", JSON.stringify({ name, doc })), 500);
    return () => clearTimeout(t);
  }, [doc, name, ready]);

  // the selected item's settings are at the top of its panel
  useEffect(() => { panel.current?.scrollTo(0, 0); }, [tab, selectedId]);

  // ---- keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.matches("input:not([type=range]):not([type=checkbox]), textarea, select");
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (typing) return;
      if (mod && k === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && k === "y") { e.preventDefault(); redo(); return; }
      if (!selected) return;
      if (k === "escape") setSelectedId(null);
      else if (k === "delete" || k === "backspace") { e.preventDefault(); remove(selected.id); }
      else if (mod && k === "d") { e.preventDefault(); duplicate(selected); }
      else if (k.startsWith("arrow") && !el.matches("input")) {
        e.preventDefault();
        const f = faces.find((q) => q.id === selected.face), step = e.shiftKey ? 5 : 0.5;
        if (!f) return;
        const [x, y] = keepOnFace(selected, f, selected.x + (k === "arrowright" ? step : k === "arrowleft" ? -step : 0), selected.y + (k === "arrowdown" ? step : k === "arrowup" ? -step : 0));
        patch(selected.id, { x, y }, `nudge-${selected.id}`);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [duplicate, faces, patch, redo, remove, selected, undo]);

  // ---- patterns
  const putPattern = async (pattern: OpenPattern, colours?: string[]) => {
    const b = builder.current!;
    const parts = [pattern.base, pattern.lid].filter((p): p is PatternPart => !!p);
    const merged = mergeColours(await Promise.all(parts.map((p) => b.readArt(p.name, p.svg))), doc.colors[0]);
    let colors = colours?.length === merged.hex.length ? colours : merged.hex;
    if (colors.length < 2) colors = [colors[0], "#1d1d1f"];
    const floor = await b.paintsFloor(pattern, colors.length);
    edit((d) => ({
      ...d, pattern, colors, on: { ...d.on, bottom: d.on.bottom || floor },
      items: d.items.filter((it) => !it.preset).map((it) => mapLevels(it, (l) => Math.min(l, colors.length - 1))),
    }));
    if (merged.dropped) setNote(`The artwork uses more than 4 colours, so the ${merged.dropped} smallest were merged into the nearest one.`);
    return colors;
  };
  const openPattern = async (m: PatternMeta) => {
    try {
      const pattern: OpenPattern = { id: m.id, name: m.name };
      for (const id of ["base", "lid"] as const) {
        if (m.parts[id]) pattern[id] = { name: m.files?.[id] ?? `${id}.svg`, svg: await patternApi.svg(m.id, id), adjust: readAdjust(m.adjust?.[id]) };
      }
      if (!pattern.base && !pattern.lid) throw new Error("This pattern has no SVG files left.");
      await putPattern(pattern, m.colours);
    } catch (e) { setNote(message(e)); }
  };
  const storePattern = async (pattern: OpenPattern, colours: string[]) => {
    const thumb = await builder.current!.patternThumb(pattern, colours);
    const data: Record<string, unknown> = { name: pattern.name, colours, thumb, adjust: { base: pattern.base?.adjust, lid: pattern.lid?.adjust } };
    for (const id of ["base", "lid"] as const) if (pattern[id]) data[id] = { name: pattern[id].name, svg: pattern[id].svg };
    const m = pattern.id ? await patternApi.update(pattern.id, data) : await patternApi.create(data);
    edit((d) => (d.pattern ? { ...d, pattern: { ...d.pattern, id: m.id, name: m.name } } : d), "pattern-saved");
    await refreshSaved();
  };
  const upload = async (files: File[]) => {
    if (!files.length) return;
    try {
      const read = await Promise.all(files.slice(0, 2).map(async (f) => {
        const svg = await f.text();
        return { part: { name: f.name, svg, adjust: readAdjust(null) }, guess: (await builder.current!.readArt(f.name, svg)).guess };
      }));
      if (read.length === 2 && read[0].guess === read[1].guess) read[1].guess = read[0].guess === "base" ? "lid" : "base";
      // a file for the part the open pattern is missing completes it; anything else starts a new one
      const completes = doc.pattern && read.every((r) => !doc.pattern![r.guess]);
      const pattern: OpenPattern = completes ? { ...doc.pattern! } : { id: null, name: nameFromFiles(read.map((r) => r.part.name), saved.length) };
      for (const r of read) pattern[r.guess] = r.part;
      const colours = await putPattern(pattern);
      await storePattern(pattern, colours).catch((e) => setNote(`The pattern is open, but it wasn’t saved. ${message(e)}`));
    } catch (e) { setNote(message(e)); }
  };
  const savePattern = (newName: string) => { if (doc.pattern) storePattern({ ...doc.pattern, name: newName.trim() || doc.pattern.name }, doc.colors).then(() => setNote("Pattern saved."), (e) => setNote(message(e))); };
  const removePattern = async (m: PatternMeta) => {
    try {
      await patternApi.remove(m.id);
      edit((d) => (d.pattern?.id === m.id ? { ...d, pattern: null } : d));
      await refreshSaved();
    } catch (e) { setNote(message(e)); }
  };

  // ---- files
  const exportAs = async (kind: ExportKind) => {
    const v = viewer.current, b = builder.current;
    if (!v || !b || !model) return;
    setNote("");
    setBusy("Writing the file…");
    try {
      if (!(await settled.current)) throw new Error("The box is still updating. Try again in a moment.");
      const job = { doc, model: b.layout(doc), reliefs: b.reliefs(), name, printer };
      const [what, id] = kind.split("-") as [string, NetId | "both"];
      if (kind === "png") download(await (await fetch(v.snapshot())).blob(), `${fileSlug(name)}.png`);
      else if (kind === "guide") download(new Blob([printGuide(job)], { type: "text/plain" }), `${fileSlug(name)}-print-guide.txt`);
      else if (what === "bambu") setNote((await exportBambu(job, id === "both" ? ["base", "lid"] : [id])).join("\n"));
      else await exportPart(job, id as NetId, what as "stl" | "3mf");
    } catch (e) { setNote(message(e)); } finally { setBusy(""); }
  };
  const saveProject = () => download(new Blob([JSON.stringify({ app: "giftbox-lab", version: 1, name, doc })], { type: "application/json" }), `${fileSlug(name)}.giftbox.json`);
  const openProject = async (f: File) => {
    try {
      const p = JSON.parse(await f.text());
      load(readDoc(p?.doc));
      setName(typeof p.name === "string" ? p.name.slice(0, 60) : "my-gift-box");
      setSelectedId(null);
    } catch (e) { setNote(e instanceof SyntaxError ? "This file isn’t a Giftbox Lab project." : message(e)); }
  };

  const dropSticker = (e: DragEvent) => {
    const art = e.dataTransfer.getData("application/x-sticker"), files = [...e.dataTransfer.files];
    if (!art && !files.length) return;
    e.preventDefault();
    const hit = viewer.current?.pick(e.clientX, e.clientY);
    if (!hit) { setNote("Drop it on the box."); return; }
    const { s, ox, oy } = hit.face.unit;
    const at = { face: hit.face.id, x: (hit.x - ox) / s, y: (hit.y - oy) / s };
    if (files.length) return void uploadSvgs(files, at);
    const mine = art.startsWith("svg:") && svgs.find((q) => `svg:${q.id}` === art);
    if (mine) void addSvg(mine, at);
    else addSticker(art, at);
  };

  const size = boxSize(doc);
  const itemProps = { doc, edit, faces, face: target, setFace, selected, select, patch, remove };
  const active = TABS.find((t) => t.id === tab);

  return (
    <div className="flex h-dvh select-none flex-col overflow-hidden">
      <header className="z-20 flex h-17 shrink-0 items-center gap-1 border-b border-line bg-panel px-3 sm:gap-2.5 sm:px-5">
        <h1 className="mr-2 flex items-center gap-2.5 whitespace-nowrap font-display text-2xl font-semibold tracking-tight">
          <Box size={24} strokeWidth={2.2} className="text-accent max-sm:hidden" aria-hidden />Giftbox Lab
        </h1>
        <input aria-label="Project name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className="hidden h-11 w-44 rounded-xl px-3 text-base font-medium hover:bg-sunk md:block" />
        <span className="mx-1 hidden h-8 w-px bg-line md:block" />
        <IconButton label="Undo" disabled={!canUndo} onClick={undo}><Undo2 size={17} /></IconButton>
        <IconButton label="Redo" disabled={!canRedo} onClick={redo}><Redo2 size={17} /></IconButton>
        <IconButton label="Start over" className="max-sm:hidden" onClick={() => { edit(defaultDoc); setSelectedId(null); }}><RotateCcw size={17} /></IconButton>
        <div className="flex-1" />
        <div role="group" aria-label="Theme" className="hidden rounded-full bg-sunk p-1 sm:flex">
          {([[false, "Light theme", Sun], [true, "Dark theme", Moon]] as const).map(([d, label, Icon]) => (
            <button key={label} type="button" aria-label={label} title={label} aria-pressed={dark === d} className={cx("grid size-8.5 place-items-center rounded-full", dark === d ? "bg-panel shadow-card" : "text-ink-2")}
              onClick={() => { setDark(d); document.documentElement.classList.toggle("dark", d); remember("theme", d ? "dark" : "light"); }}><Icon size={15} /></button>
          ))}
        </div>
        <label className="hidden items-center rounded-xl pl-3 hover:bg-sunk lg:flex">
          <Printer size={17} className="text-ink-2" aria-hidden />
          <select aria-label="Printer" value={printer} onChange={(e) => { setPrinter(e.target.value); remember("printer", e.target.value); }} className="h-11 bg-transparent px-2 text-[13px] font-medium">
            {PRINTERS.map((p) => <option key={p.id} value={p.id} className="bg-panel">{p.name}</option>)}
          </select>
        </label>
        <label className="btn max-md:hidden focus-within:outline-2 focus-within:outline-accent"><FolderOpen size={15} />Open<input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void openProject(f); e.target.value = ""; }} /></label>
        <Button className="max-md:hidden" onClick={saveProject}><Save size={15} />Save</Button>
        <Button primary disabled={!model || !!busy} onClick={() => exportAs("bambu-both")}><Download size={16} />Export 3MF</Button>
      </header>

      <div className="relative flex min-h-0 flex-1 max-md:flex-col-reverse">
        <nav aria-label="Tools" className="z-20 flex shrink-0 gap-1 border-line bg-panel px-2 py-2.5 max-md:overflow-x-auto max-md:border-t md:w-22 md:flex-col md:gap-2 md:overflow-y-auto md:overflow-x-hidden md:border-r md:py-3">
          {TABS.map(({ id, label, icon: Icon, group }, i) => (
            <Fragment key={id}>
              {group && <p className={cx("text-center text-sm font-medium text-ink-2 max-md:hidden", i > 0 && "-mx-2 mt-1.5 border-t border-line pt-3")}>{group}</p>}
              <button type="button" aria-pressed={tab === id} onClick={() => setTab(tab === id ? null : id)} className={cx("group flex min-w-18 flex-col items-center gap-1.5 rounded-2xl text-sm font-semibold", tab === id ? "text-ink" : "text-ink-2 hover:text-ink")}>
                <span className="key mt-0.5 grid h-12 w-14 place-items-center rounded-2xl md:w-15"><Icon size={20} strokeWidth={1.9} /></span>{label}
              </button>
            </Fragment>
          ))}
        </nav>

        <main className="stage relative min-h-0 min-w-0 flex-1">
          <div ref={stage} className="absolute inset-0 overflow-hidden" onDragOver={(e) => { if (e.dataTransfer.types.some((t) => t === "application/x-sticker" || t === "Files")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }} onDrop={dropSticker} />

          {active && (
            <aside aria-label={active.label} className="absolute z-10 flex flex-col overflow-hidden rounded-3xl bg-panel shadow-card max-md:inset-x-2 max-md:bottom-2 max-md:max-h-[46%] md:bottom-4 md:left-4 md:top-4 md:w-[296px]">
              <div className="flex items-center justify-between border-b border-line py-3 pl-6 pr-3">
                <h2 className="font-display text-lg font-semibold">{active.label}</h2>
                <IconButton label="Close panel" onClick={() => setTab(null)}><X size={17} /></IconButton>
              </div>
              <div ref={panel} className="min-h-0 flex-1 overflow-y-auto p-5">
                {tab === "shape" && <ShapePanel doc={doc} edit={edit} />}
                {tab === "design" && <DesignPanel doc={doc} edit={edit} saved={saved} savedError={savedError} openPattern={openPattern} upload={upload} removePattern={removePattern} savePattern={savePattern} />}
                {tab === "text" && <TextPanel {...itemProps} addText={addText} focus={focus} />}
                {tab === "stickers" && <StickerPanel {...itemProps} addSticker={addSticker} svgs={svgs} uploadSvg={uploadSvgs} addSvg={addSvg} forgetSvg={forgetSvg} addColour={addColour} openColours={() => setTab("colours")} />}
                {tab === "colours" && <ColourPanel doc={doc} edit={edit} defaults={doc.pattern ? null : designById(doc.designId).colors} />}
                {tab === "layout" && <LayoutPanel doc={doc} edit={edit} />}
                {tab === "print" && <PrintPanel doc={doc} edit={edit} model={model} printer={printer} run={exportAs} busy={!!busy} />}
              </div>
            </aside>
          )}

          {/* view controls */}
          <div className="absolute right-2 top-2 flex flex-col items-end gap-2 md:right-4 md:top-4">
            <div className="flex items-center gap-1 rounded-2xl bg-panel p-1.5 shadow-card">
              {([["flat", "Flat", Square], ["box", "3D", Box]] as const).map(([m, label, Icon]) => (
                <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); viewer.current?.setMode(m); if (m === "box") setFold(1); }}
                  className={cx("icon-btn flex items-center gap-1.5 px-3 text-[13px] font-semibold", mode === m ? "bg-sunk ring-[1.5px] ring-edge" : "text-ink-2")}><Icon size={15} className="max-sm:hidden" />{label}</button>
              ))}
              <span className="mx-1 h-6 w-px bg-line max-sm:hidden" />
              <button type="button" disabled={mode === "flat"} aria-pressed={open} onClick={() => { setOpen(!open); viewer.current?.setLift(open ? 0 : 45); }} className={cx("icon-btn flex items-center gap-1.5 px-3 text-[13px] font-semibold", open && mode === "box" ? "bg-accent-soft text-accent" : "text-ink-2")}><UnfoldVertical size={15} className="max-sm:hidden" />Lift lid</button>
              <button type="button" disabled={mode === "flat"} onClick={() => viewer.current?.playFold()} className="btn btn-primary ml-1 min-h-10! px-4!"><Play size={14} fill="currentColor" />Fold</button>
            </div>
            {mode === "box" && (
              <div className="flex rounded-2xl bg-panel p-1 shadow-card max-sm:hidden">
                {SIDES.filter((s) => !faces.length || faces.some((f) => f.id === s.face)).map((s) => <button key={s.id} type="button" className="h-9 rounded-xl px-3.5 text-sm font-semibold text-ink-2 hover:bg-sunk hover:text-ink" onClick={() => { viewer.current?.look(s.id); if (s.face) setFace(s.face); }}>{s.label}</button>)}
              </div>
            )}
            {mode === "box" && (
              <div className="w-76 rounded-[18px] bg-panel p-1 shadow-card max-sm:hidden">
                <Slider label="Folded" min={0} max={1} step={0.01} value={fold} show={(v) => `${Math.round(v * 100)} %`} onChange={(v) => { setFold(v); viewer.current?.setFold(v); }} />
              </div>
            )}
          </div>

          {/* bottom row */}
          <div className={cx("pointer-events-none absolute inset-x-2 flex flex-col items-center gap-2 md:bottom-4 md:right-4 xl:right-[232px]", tab ? "max-md:bottom-[calc(46%+1rem)] md:left-[324px]" : "bottom-2 md:left-4")}>
            {selected && (
              <div role="toolbar" aria-label="Selected item" className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-2xl bg-panel p-1.5 shadow-card">
                {selected.kind === "text" && <input aria-label="Text" value={selected.text} maxLength={200} onChange={(e) => patch(selected.id, { text: e.target.value }, `text-${selected.id}`)} className="h-10 w-32 min-w-24 rounded-xl bg-sunk px-3 text-[13px] font-medium" />}
                {hasOwnColour(selected) && <div className="px-1.5"><ColourDots size="size-7" colors={doc.colors} value={selected.level} onChange={(level) => patch(selected.id, { level })} /></div>}
                {coloursOf(selected).length > 0 && <IconButton label="Change its colours" className="flex! items-center gap-1.5 px-3 text-sm font-semibold" onClick={() => setTab("stickers")}><Palette size={16} />Colours</IconButton>}
                <IconButton label="Bring to front" onClick={() => reorder(selected.id, true)}><BringToFront size={16} /></IconButton>
                <IconButton label="Send to back" onClick={() => reorder(selected.id, false)}><SendToBack size={16} /></IconButton>
                <IconButton label="Duplicate" onClick={() => duplicate(selected)}><Copy size={16} /></IconButton>
                <IconButton label="Delete" className="text-accent" onClick={() => remove(selected.id)}><Trash2 size={16} /></IconButton>
              </div>
            )}
            <div className="flex w-full items-end justify-center gap-2 max-md:hidden">
              <p aria-live="polite" className="rounded-full bg-panel px-5 py-2.5 text-[13px] font-semibold text-ink-2 shadow-card">
                {busy || (selected ? "Drag to move it, even to another side" : <><span className="font-num">{size.w} × {size.d} × {size.h}</span> mm<span className="mx-3 border-l border-line" />{doc.colors.length} colours</>)}
              </p>
            </div>
          </div>
          <section aria-label="Filaments to load" className="absolute bottom-4 right-4 rounded-2xl bg-panel px-5 py-4 shadow-card max-xl:hidden">
            <h2 className="mb-3 text-[13px] font-semibold text-ink-2">Load these filaments</h2>
            <ol className="flex gap-4">
              {doc.colors.map((c, i) => <li key={i} className="flex flex-col items-center gap-1.5 font-num text-sm font-medium text-ink-2" title={colourName(c)}><span className="spool size-11" style={{ backgroundColor: c }} />{i + 1}</li>)}
            </ol>
          </section>
          {note && (
            <div role="status" className="absolute right-2 top-52 z-20 flex max-w-80 items-start gap-2 rounded-2xl bg-panel py-2 pl-4 pr-1.5 text-sm shadow-card md:right-4">
              <Sparkles size={16} className="mt-2.5 shrink-0 text-accent" aria-hidden />
              <p className="whitespace-pre-line py-2 font-medium">{note}</p>
              <IconButton label="Dismiss" onClick={() => setNote("")}><X size={14} /></IconButton>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
