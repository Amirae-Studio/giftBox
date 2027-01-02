"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties, type DragEvent } from "react";
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Box,
  ChevronDown,
  Copy,
  Download,
  FolderOpen,
  Expand,
  FileText,
  Heart,
  Menu,
  Minus,
  Moon,
  Package,
  Paintbrush,
  PanelLeftClose,
  PanelLeftOpen,
  Palette,
  Play,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  Save,
  Smile,
  Sparkles,
  Square,
  Sun,
  Tag,
  Trash2,
  Undo2,
  Upload,
  X,
  ZoomIn,
} from "lucide-react";
import { PRINTERS } from "@/lib/bambu";
import { unitCenter } from "@/lib/box";
import { allFaces, Builder, type Model } from "@/lib/build";
import { designById } from "@/lib/designs";
import { defaultDoc, MAX_COLOURS, newId, readAdjust, readDoc } from "@/lib/doc";
import { download, exportBambu, exportPart, fileSlug, printGuide } from "@/lib/exports";
import { coloursOf, hasOwnColour, keepOnFace, mapLevels, partsFor, recolour } from "@/lib/items";
import { STICKERS } from "@/lib/stickers";
import { nameFromFiles, patternApi, type PatternMeta } from "@/lib/store";
import { mergeColours, rgbHex } from "@/lib/upload";
import { Viewer, type PlateColour, type Side, type ViewMode } from "@/lib/viewer";
import type { Item, ItemPatch, NetId, OpenPattern, PatternPart } from "@/lib/types";
import {
  ColourPanel,
  DesignPanel,
  LayoutPanel,
  PrintPanel,
  ShapePanel,
  StickerPanel,
  TextPanel,
  type ExportKind,
  type SavedSvg,
} from "./panels";
import { Logo } from "./Logo";
import { Button, ColourDots, cx, Group, IconButton } from "./ui";
import { useDrag } from "./useDrag";
import { useHistory } from "./useHistory";

type Icon = ComponentType<{ size?: number; className?: string }>;
type Tab = "shape" | "design" | "text" | "stickers" | "colours" | "layout" | "print";
const TABS: { id: Tab; label: string; title: string; icon: Icon; head?: Icon }[] = [
  { id: "shape", label: "Box", title: "Box", icon: Package },
  { id: "design", label: "Wrap", title: "Wrapping", icon: Paintbrush, head: Palette },
  { id: "text", label: "Note", title: "Text", icon: FileText },
  { id: "stickers", label: "Tags", title: "Stickers", icon: Tag },
  { id: "colours", label: "Colours", title: "Colours", icon: Palette },
  { id: "layout", label: "Faces", title: "Pattern layout", icon: Smile },
  { id: "print", label: "Print", title: "Print and save", icon: Printer },
];

/** Where the camera goes to show a face. */
const SIDES: { id: Side; face: string }[] = [
  { id: "top", face: "lidTop" },
  { id: "front", face: "front" },
  { id: "right", face: "right" },
  { id: "back", face: "back" },
  { id: "left", face: "left" },
];

const FOLD_STAGES = [
  { label: "Flat", at: 0 },
  { label: "Walls", at: 0.35 },
  { label: "Tabs", at: 0.68 },
  { label: "Sealed", at: 1 },
];

const STORE = "giftbox-lab.";
const UI_ZOOM = 0.84; // must match --ui-zoom in globals.css
const RAIL_W = 118; // tool rail on the left
const DRAWER_W = 366; // open panel beside it
const UNBOX_W = 284; // unbox card on the right
const MAX_SVG = 500_000;

const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(STORE + key, value);
  } catch {
    /* private window, or full */
  }
};
const recall = (key: string) => {
  try {
    return localStorage.getItem(STORE + key);
  } catch {
    return null;
  }
};
const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

const far = (a: string, b: string) => {
  const d = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16));
  return Math.hypot(...d) > 90;
};

const readSvgs = (): SavedSvg[] => {
  try {
    const list: unknown = JSON.parse(recall("svgs") ?? "[]");
    return Array.isArray(list)
      ? list.filter((s) => typeof s?.id === "string" && typeof s.name === "string" && typeof s.svg === "string")
      : [];
  } catch {
    return [];
  }
};

export default function Studio() {
  const { doc, edit, undo, redo, load, canUndo, canRedo } = useHistory(defaultDoc);
  const [name, setName] = useState("my-gift-box");
  const [tab, setTab] = useState<Tab | null>("design");
  const [plate, setPlate] = useState<PlateColour>("black");
  const [controlsOpen, setControlsOpen] = useState(true);
  const [railOpen, setRailOpen] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [face, setFace] = useState("lidTop");
  const [mode, setMode] = useState<ViewMode>("box");
  const [fold, setFold] = useState(0);
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const [printer, setPrinter] = useState("a1");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState("Getting your box ready…");
  const [note, setNote] = useState("");
  const [model, setModel] = useState<Model | null>(null);
  const [draft, setDraft] = useState("");
  const [guide, setGuide] = useState({ x: false, y: false });
  const [focus, setFocus] = useState(0);
  const [saved, setSaved] = useState<PatternMeta[]>([]);
  const [savedError, setSavedError] = useState("");
  const [svgs, setSvgs] = useState<SavedSvg[]>([]);
  const [dragOverStage, setDragOverStage] = useState(false);

  const stage = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const lastTab = useRef<Tab>("design");
  const viewer = useRef<Viewer | null>(null);
  const builder = useRef<Builder | null>(null);
  const run = useRef(0);
  const settled = useRef<Promise<boolean>>(Promise.resolve(true));

  const selected = useMemo(() => doc.items.find((it) => it.id === selectedId) ?? null, [doc.items, selectedId]);
  const faces = useMemo(() => (model ? allFaces(model) : []), [model]);
  const target = faces.some((f) => f.id === face) ? face : "lidTop";

  // ---- editing items
  const patch = useCallback(
    (id: string, p: ItemPatch, key?: string) =>
      edit(
        (d) => ({ ...d, items: d.items.map((it) => (it.id === id ? ({ ...it, ...p, preset: false } as Item) : it)) }),
        key,
      ),
    [edit],
  );
  const remove = useCallback(
    (id: string) => {
      edit((d) => ({ ...d, items: d.items.filter((it) => it.id !== id) }));
      setSelectedId((s) => (s === id ? null : s));
    },
    [edit],
  );
  const select = useCallback(
    (id: string | null) => {
      setSelectedId(id);
      const it = id && doc.items.find((x) => x.id === id);
      if (!it) return;
      setFace(it.face);
      setTab((t) => (t === "text" || t === "stickers" ? (it.kind === "text" ? "text" : "stickers") : t));
    },
    [doc.items],
  );
  const editText = useCallback(() => {
    setTab("text");
    setFocus((n) => n + 1);
  }, []);

  const add = useCallback(
    (make: (id: string, face: string, x: number, y: number) => Item, at?: { face: string; x: number; y: number }, colors?: string[]) => {
      const f = faces.find((q) => q.id === (at?.face ?? target));
      if (!f) return;
      const [x, y] = at ? [at.x, at.y] : unitCenter(f.surface);
      const it = make(newId(), f.id, x, y);
      edit((d) => ({ ...d, colors: colors ?? d.colors, on: { ...d.on, [f.surface]: true }, items: [...d.items, it] }));
      setSelectedId(it.id);
      setFace(f.id);
      if (!at && mode === "box") {
        const side = SIDES.find((s) => s.face === f.id);
        if (side) viewer.current?.look(side.id);
      }
    },
    [edit, faces, mode, target],
  );

  const addText = () => {
    add((id, on, x, y) => ({
      id,
      kind: "text",
      face: on,
      x,
      y,
      rot: 0,
      level: doc.colors.length - 1,
      text: "Your text",
      font: "fredoka",
      size: on.startsWith("lid") && on !== "lidTop" ? 8 : 12,
      maxW: 64,
      lines: 2,
      align: "center",
      halo: doc.pattern || !["peekaboo", "mystery", "plain"].includes(doc.designId) ? 3 : 0,
    }));
    setFocus((n) => n + 1);
  };

  const addSticker = (art: string, at?: { face: string; x: number; y: number }) => {
    if (!(art in STICKERS)) return;
    add(
      (id, on, x, y) => ({
        id,
        kind: "sticker",
        art,
        face: on,
        x,
        y,
        rot: 0,
        level: doc.colors.length > 2 ? 2 : 1,
        size: on.startsWith("lid") && on !== "lidTop" ? Math.min(12, STICKERS[art].size) : STICKERS[art].size,
      }),
      at,
    );
  };

  const addSvg = async (savedItem: SavedSvg, at?: { face: string; x: number; y: number }) => {
    try {
      const art = await builder.current!.readArt(savedItem.name, savedItem.svg);
      const colors = [...doc.colors];
      for (const { rgb } of art.colours) {
        const hex = rgbHex(rgb);
        if (colors.length < MAX_COLOURS && colors.every((c) => far(c, hex))) colors.push(hex);
      }
      const ratio = art.bbox.w / art.bbox.h;
      add(
        (id, on, x, y) => ({
          id,
          kind: "svg",
          name: savedItem.name,
          svg: savedItem.svg,
          parts: partsFor(art, colors),
          ratio,
          face: on,
          x,
          y,
          rot: 0,
          level: 1,
          size: (on.startsWith("lid") && on !== "lidTop" ? 12 : 36) * Math.min(1, ratio),
        }),
        at,
        colors,
      );
    } catch (e) {
      setNote(message(e));
    }
  };

  const uploadSvgs = async (files: File[], at?: { face: string; x: number; y: number }) => {
    const fresh: SavedSvg[] = [];
    for (const f of files) {
      try {
        if (!/\.svg$/i.test(f.name) && f.type !== "image/svg+xml") throw new Error(`${f.name} isn’t an SVG. Only SVG files can be added.`);
        const svg = await f.text();
        if (svg.length > MAX_SVG) throw new Error(`${f.name} is too big. Simplify it to under 500 KB.`);
        const itemName = f.name.replace(/\.svg$/i, "").slice(0, 60) || "SVG";
        await builder.current!.readArt(itemName, svg);
        fresh.push({ id: newId(), name: itemName, svg });
      } catch (e) {
        setNote(message(e));
      }
    }
    if (!fresh.length) return;
    const next = [...fresh, ...svgs.filter((s) => fresh.every((n) => n.svg !== s.svg))].slice(0, 24);
    setSvgs(next);
    remember("svgs", JSON.stringify(next));
    await addSvg(fresh[0], at);
  };

  const forgetSvg = (id: string) => {
    const next = svgs.filter((s) => s.id !== id);
    setSvgs(next);
    remember("svgs", JSON.stringify(next));
  };

  const addColour = (hex: string, i: number) => {
    if (!selected || doc.colors.length >= MAX_COLOURS) return;
    const level = doc.colors.length;
    edit((d) => ({
      ...d,
      colors: [...d.colors, hex],
      items: d.items.map((it) => (it.id === selected.id ? ({ ...it, ...recolour(it, i, level) } as Item) : it)),
    }));
  };

  const reorder = (id: string, front: boolean) =>
    edit((d) => {
      const it = d.items.find((x) => x.id === id);
      if (!it) return d;
      const rest = d.items.filter((x) => x.id !== id);
      return { ...d, items: front ? [...rest, it] : [it, ...rest] };
    });

  const duplicate = useCallback(
    (it: Item) => {
      const id = newId();
      edit((d) => ({
        ...d,
        items: [
          ...d.items,
          { ...it, id, x: it.x + 5, y: it.y + 5, preset: false, ...(it.kind === "text" ? { slot: undefined } : {}) } as Item,
        ],
      }));
      setSelectedId(id);
    },
    [edit],
  );

  // ---- the 3D view
  const { onPointerDown, attach } = useDrag(viewer, {
    items: doc.items,
    selected,
    select,
    patch,
    pickFace: setFace,
    setGuide,
    editText,
    setDraft: (f) => setDraft(f ? [...new Set(f)].sort().join() : ""),
  });

  useEffect(() => {
    let live = true;
    const v = new Viewer(stage.current!, onPointerDown.current);
    const b = new Builder();
    viewer.current = v;
    builder.current = b;
    v.onFold = setFold;
    const isDark = document.documentElement.classList.contains("dark");
    v.setTheme(isDark);
    const detach = attach.current(v.canvas);
    void (async () => {
      try {
        await b.load();
        if (!live) return;
        const project = recall("project");
        if (project) {
          try {
            const p = JSON.parse(project);
            load(readDoc(p.doc));
            if (typeof p.name === "string") setName(p.name);
          } catch {
            /* start fresh */
          }
        }
        if (recall("rail") === "closed") {
          setRailOpen(false);
          setTab(null);
        }
        if (recall("plate") === "blue") {
          setPlate("blue");
          v.setPlate("blue");
        }
        const p = recall("printer");
        if (PRINTERS.some((q) => q.id === p)) setPrinter(p!);
        setSvgs(readSvgs());
        setDark(isDark);
        setReady(true);
      } catch (e) {
        if (live) {
          setBusy("");
          setNote(message(e));
        }
      }
    })();
    return () => {
      live = false;
      detach();
      v.dispose();
      viewer.current = null;
      builder.current = null;
      setReady(false);
    };
  }, [attach, load, onPointerDown]);

  const toggleTheme = (nextDark: boolean) => {
    setDark(nextDark);
    document.documentElement.classList.toggle("dark", nextDark);
    viewer.current?.setTheme(nextDark);
    remember("theme", nextDark ? "dark" : "light");
  };

  const refreshSaved = useCallback(
    () =>
      patternApi.list().then(
        (l) => {
          setSaved(l);
          setSavedError("");
        },
        (e) => setSavedError(message(e)),
      ),
    [],
  );
  useEffect(() => {
    void refreshSaved();
  }, [refreshSaved]);

  const started = useRef(false);
  useEffect(() => {
    const v = viewer.current,
      b = builder.current;
    if (!ready || !v || !b) {
      started.current = false;
      return;
    }
    const mine = ++run.current;
    const late = setTimeout(() => {
      if (mine === run.current) setBusy("Updating gift box…");
    }, 250);
    v.setColors(doc.colors);
    settled.current = b
      .update(
        doc,
        {
          model: (m) => {
            v.setModel(m);
            setModel(m);
          },
          face: (id, r) => v.setFace(id, r),
        },
        () => mine !== run.current || builder.current !== b,
        new Set(draft.split(",").filter(Boolean)),
      )
      .then(
        (done) => {
          if (done && !started.current) {
            started.current = true;
            v.playFold();
          }
          return done;
        },
        (e) => {
          setNote(message(e));
          return false;
        },
      )
      .finally(() => {
        clearTimeout(late);
        if (mine === run.current) setBusy("");
      });
  }, [doc, draft, ready]);

  useEffect(() => {
    viewer.current?.select(selected, guide);
  }, [selected, guide, model]);

  // Optical centering between the tools on the left and the unbox card on the right
  useEffect(() => {
    const fit = () => {
      const w = window.innerWidth;
      const wide = w >= 768;
      if (!wide) {
        viewer.current?.setInset(0, tab ? Math.round((stage.current?.clientHeight ?? 0) * 0.45) : 0);
        return;
      }
      const left = tab ? RAIL_W + DRAWER_W : railOpen ? RAIL_W : 0;
      viewer.current?.setInset(left * UI_ZOOM, 0, w >= 1024 ? UNBOX_W * UI_ZOOM : 0);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [tab, railOpen, ready]);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => remember("project", JSON.stringify({ name, doc })), 500);
    return () => clearTimeout(t);
  }, [doc, name, ready]);

  useEffect(() => {
    panel.current?.scrollTo(0, 0);
  }, [tab, selectedId]);

  // ---- keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.matches("input:not([type=range]):not([type=checkbox]), textarea, select");
      const mod = e.ctrlKey || e.metaKey,
        k = e.key.toLowerCase();
      if (typing) return;
      if (mod && k === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && k === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (!selected) return;
      if (k === "escape") setSelectedId(null);
      else if (k === "delete" || k === "backspace") {
        e.preventDefault();
        remove(selected.id);
      } else if (mod && k === "d") {
        e.preventDefault();
        duplicate(selected);
      } else if (k.startsWith("arrow") && !el.matches("input")) {
        e.preventDefault();
        const f = faces.find((q) => q.id === selected.face),
          step = e.shiftKey ? 5 : 0.5;
        if (!f) return;
        const [x, y] = keepOnFace(
          selected,
          f,
          selected.x + (k === "arrowright" ? step : k === "arrowleft" ? -step : 0),
          selected.y + (k === "arrowdown" ? step : k === "arrowup" ? -step : 0),
        );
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
      ...d,
      pattern,
      colors,
      on: { ...d.on, bottom: d.on.bottom || floor },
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
    } catch (e) {
      setNote(message(e));
    }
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
      const read = await Promise.all(
        files.slice(0, 2).map(async (f) => {
          const svg = await f.text();
          return { part: { name: f.name, svg, adjust: readAdjust(null) }, guess: (await builder.current!.readArt(f.name, svg)).guess };
        }),
      );
      if (read.length === 2 && read[0].guess === read[1].guess) read[1].guess = read[0].guess === "base" ? "lid" : "base";
      const completes = doc.pattern && read.every((r) => !doc.pattern![r.guess]);
      const pattern: OpenPattern = completes ? { ...doc.pattern! } : { id: null, name: nameFromFiles(read.map((r) => r.part.name), saved.length) };
      for (const r of read) pattern[r.guess] = r.part;
      const colours = await putPattern(pattern);
      await storePattern(pattern, colours).catch((e) => setNote(`The pattern is open, but it wasn’t saved. ${message(e)}`));
    } catch (e) {
      setNote(message(e));
    }
  };

  const savePattern = (newName: string) => {
    if (doc.pattern)
      storePattern({ ...doc.pattern, name: newName.trim() || doc.pattern.name }, doc.colors).then(
        () => setNote("Pattern saved."),
        (e) => setNote(message(e)),
      );
  };

  const removePattern = async (m: PatternMeta) => {
    try {
      await patternApi.remove(m.id);
      edit((d) => (d.pattern?.id === m.id ? { ...d, pattern: null } : d));
      await refreshSaved();
    } catch (e) {
      setNote(message(e));
    }
  };

  // ---- files
  const exportAs = async (kind: ExportKind) => {
    const v = viewer.current,
      b = builder.current;
    if (!v || !b || !model) return;
    setNote("");
    setBusy("Preparing your file…");
    try {
      if (!(await settled.current)) throw new Error("The box is still updating. Try again in a moment.");
      const job = { doc, model: b.layout(doc), reliefs: b.reliefs(), name, printer };
      const [what, id] = kind.split("-") as [string, NetId | "both"];
      if (kind === "png") download(await (await fetch(v.snapshot())).blob(), `${fileSlug(name)}.png`);
      else if (kind === "guide") download(new Blob([printGuide(job)], { type: "text/plain" }), `${fileSlug(name)}-print-guide.txt`);
      else if (what === "bambu") setNote((await exportBambu(job, id === "both" ? ["base", "lid"] : [id])).join("\n"));
      else await exportPart(job, id as NetId, what as "stl" | "3mf");
    } catch (e) {
      setNote(message(e));
    } finally {
      setBusy("");
    }
  };

  const saveProject = () =>
    download(
      new Blob([JSON.stringify({ app: "giftbox-lab", version: 1, name, doc })], { type: "application/json" }),
      `${fileSlug(name)}.giftbox.json`,
    );

  const openProject = async (f: File) => {
    try {
      const p = JSON.parse(await f.text());
      load(readDoc(p?.doc));
      setName(typeof p.name === "string" ? p.name.slice(0, 60) : "my-gift-box");
      setSelectedId(null);
    } catch (e) {
      setNote(e instanceof SyntaxError ? "This file isn’t a Giftbox Studio project." : message(e));
    }
  };

  const dropSticker = (e: DragEvent) => {
    setDragOverStage(false);
    const art = e.dataTransfer.getData("application/x-sticker"),
      files = [...e.dataTransfer.files];
    if (!art && !files.length) return;
    e.preventDefault();
    const hit = viewer.current?.pick(e.clientX, e.clientY);
    if (!hit) {
      setNote("Drop it directly onto a face of the gift box.");
      return;
    }
    const { s, ox, oy } = hit.face.unit;
    const at = { face: hit.face.id, x: (hit.x - ox) / s, y: (hit.y - oy) / s };
    if (files.length) return void uploadSvgs(files, at);
    const mine = art.startsWith("svg:") && svgs.find((q) => `svg:${q.id}` === art);
    if (mine) void addSvg(mine, at);
    else addSticker(art, at);
  };

  const itemProps = { doc, edit, faces, face: target, setFace, selected, select, patch, remove };
  useEffect(() => {
    if (tab) lastTab.current = tab;
  }, [tab]);
  const active = TABS.find((t) => t.id === tab);
  const HeadIcon = active?.head ?? active?.icon ?? Package;
  const railShown = railOpen || !!tab; // an open panel always brings its tabs back
  const toggleRail = (show: boolean) => {
    setRailOpen(show);
    if (!show) setTab(null);
    remember("rail", show ? "open" : "closed");
  };
  const foldPct = Math.round(fold * 100);

  return (
    <div className="relative h-dvh w-screen select-none overflow-hidden">
      {/* FULL-BLEED 3D ATELIER STAGE */}
      <main className="stage relative h-full w-full">
        <div
          ref={stage}
          className="absolute inset-0 overflow-hidden"
          onDragOver={(e) => {
            if (e.dataTransfer.types.some((t) => t === "application/x-sticker" || t === "Files")) {
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              if (!dragOverStage) setDragOverStage(true);
            }
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setDragOverStage(false);
          }}
          onDrop={dropSticker}
        />

        {/* Drop-on-box illuminated frame */}
        {dragOverStage && (
          <div className="pointer-events-none absolute inset-4 z-30 flex items-start justify-center rounded-3xl border-2 border-dashed border-gold bg-gold-soft/40 pt-20">
            <span className="glass-pill rounded-full px-5 py-2 text-[13px] font-semibold text-ink">
              Drop onto any face of the gift box
            </span>
          </div>
        )}

        {/* First-load Atelier Curtain */}
        {!ready && (
          <div className="stage absolute inset-0 z-40 flex flex-col items-center justify-center gap-5 px-6 text-center">
            <Logo className="h-24" />
            <div>
              <h1 className="font-display text-3xl font-semibold tracking-tight text-ink">Giftbox Studio</h1>
              <p className="mt-1 text-[13px] font-medium text-ink-2">{busy || "Setting up the wrapping table…"}</p>
            </div>
            <div className="ribbon-loader h-1.5 w-48 overflow-hidden rounded-full bg-sunk-2" />
          </div>
        )}

        {/* Everything floating over the stage; .ui sets its size */}
        <div className="ui">
        {/* NAV BAR */}
        <header className="glass fixed inset-x-3 top-3 z-20 flex h-15 items-center gap-2 rounded-2xl pl-3 pr-2 sm:gap-3 md:inset-x-4 md:top-4 md:h-[74px] md:rounded-3xl md:pl-6 md:pr-5">
          <Logo className="h-10 shrink-0 md:h-13" />
          <span className="whitespace-nowrap text-[17px] font-bold tracking-tight text-ink md:text-[27px]">Giftbox Studio</span>
          <span className="ml-3 flex items-center gap-2 border-l border-line-strong pl-5 text-[15px] font-medium text-tagline max-lg:hidden">
            Design • Wrap • Delight
            <Heart size={18} className="text-(--heart)" aria-hidden />
          </span>
          <div role="group" aria-label="Theme" className="ml-auto flex items-center gap-1 rounded-full border border-line p-1 max-sm:hidden">
            {(
              [
                [false, "Light theme", Sun],
                [true, "Dark theme", Moon],
              ] as const
            ).map(([d, label, Icon]) => (
              <button
                key={label}
                type="button"
                aria-label={label}
                title={label}
                aria-pressed={dark === d}
                onClick={() => toggleTheme(d)}
                className={cx(
                  "grid size-9 place-items-center rounded-full transition-all",
                  dark === d ? (d ? "tab-on" : "bg-gold-soft text-(--sun)") : "text-ink-2 hover:text-ink",
                )}
              >
                <Icon size={19} fill={dark === d ? "currentColor" : "none"} />
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 max-sm:hidden">
            <label
              title="Open saved project"
              className="grid size-9 cursor-pointer place-items-center rounded-full border border-line text-ink-2 transition-colors hover:bg-sunk hover:text-ink focus-within:outline-2 focus-within:outline-accent"
            >
              <FolderOpen size={16} />
              <input
                type="file"
                accept=".json,application/json"
                aria-label="Open saved project"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void openProject(f);
                  e.target.value = "";
                }}
              />
            </label>
            <button
              type="button"
              aria-label="Save project file"
              title="Save project file"
              onClick={saveProject}
              className="grid size-9 place-items-center rounded-full border border-line text-ink-2 transition-colors hover:bg-sunk hover:text-ink"
            >
              <Save size={16} />
            </button>
          </div>
          <button
            type="button"
            className="btn tab-on min-h-10! px-4! text-[14px]! max-sm:ml-auto md:min-h-12! md:px-6! md:text-[16px]!"
            disabled={!model || !!busy}
            onClick={() => exportAs("bambu-both")}
          >
            <Download size={19} />
            <span className="max-sm:hidden">Export 3MF</span>
            <span className="sm:hidden">Export</span>
          </button>
        </header>

        {/* BOX CONTROLS */}
        <aside
          aria-label="Box controls"
          className="glass fixed right-4 top-(--cards-top) z-10 hidden w-[268px] flex-col rounded-[22px] p-4 lg:flex"
        >
          <button
            type="button"
            aria-expanded={controlsOpen}
            onClick={() => setControlsOpen(!controlsOpen)}
            className="flex items-center gap-2.5 rounded-lg px-1 text-[17px] font-bold tracking-tight text-ink"
          >
            <Box size={22} />
            Box Controls
            <ChevronDown size={19} className={cx("ml-auto transition-transform", !controlsOpen && "-rotate-90")} />
          </button>

          {controlsOpen && (
            <div role="group" aria-label="View" className="mt-4 grid grid-cols-2 gap-3">
              {(
                [
                  ["flat", "Flat", Square],
                  ["box", "3D", Box],
                ] as const
              ).map(([m, label, Icon]) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  onClick={() => {
                    setMode(m);
                    viewer.current?.setMode(m);
                    if (m === "box") setFold(1);
                  }}
                  className={cx("btn min-h-10! text-[14px]!", mode === m && "btn-primary")}
                >
                  <Icon size={17} />
                  {label}
                </button>
              ))}
            </div>
          )}

          {controlsOpen && mode === "box" && (
            <>
              <div className="mb-2.5 mt-5 flex items-baseline justify-between px-1 text-[15px] font-semibold text-ink">
                Unbox
                <span className="text-(--percent) tabular-nums">{foldPct}%</span>
              </div>

              <div className="fold-scrubber" style={{ "--p": fold } as CSSProperties}>
                <input
                  type="range"
                  aria-label="Folded amount"
                  min={0}
                  max={1}
                  step={0.01}
                  value={fold}
                  onChange={(e) => {
                    const v = +e.target.value;
                    setFold(v);
                    viewer.current?.setFold(v);
                  }}
                />
              </div>

              <div className="mt-2.5 grid grid-cols-4 gap-0.5">
                {FOLD_STAGES.map((st) => (
                  <button
                    key={st.label}
                    type="button"
                    title={`Jump to ${st.label}`}
                    onClick={() => {
                      setFold(st.at);
                      viewer.current?.setFold(st.at);
                    }}
                    className={cx(
                      "rounded-lg py-1.5 text-[13px] font-medium transition-colors",
                      Math.abs(fold - st.at) < 0.16 ? "bg-chip font-semibold text-on-chip" : "text-ink hover:bg-sunk",
                    )}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  aria-pressed={open}
                  onClick={() => {
                    setOpen(!open);
                    viewer.current?.setLift(open ? 0 : 45);
                  }}
                  className={cx("btn min-h-11! rounded-[14px]! px-0! text-[14px]!", open && "border-accent! text-accent!")}
                >
                  <Upload size={16} />
                  {open ? "Close lid" : "Lift lid"}
                </button>
                <button
                  type="button"
                  onClick={() => viewer.current?.playFold()}
                  className="btn btn-primary min-h-11! rounded-[14px]! px-0! text-[14px]!"
                >
                  <Play size={14} fill="currentColor" />
                  Fold gift
                </button>
              </div>
            </>
          )}

          {/* {controlsOpen && (
            <div role="group" aria-label="Plate colour" className="mt-4 flex items-center gap-2.5 border-t border-line px-1 pt-3.5 text-[14px] font-semibold text-ink">
              <span className="mr-auto">Plate</span>
              {(
                [
                  ["black", "Black", "#1f1f22"],
                  ["blue", "Blue", "#2f62b5"],
                ] as const
              ).map(([id, label, hex]) => (
                <button
                  key={id}
                  type="button"
                  aria-label={`${label} plate`}
                  title={`${label} plate`}
                  aria-pressed={plate === id}
                  onClick={() => {
                    setPlate(id);
                    viewer.current?.setPlate(id);
                    remember("plate", id);
                  }}
                  className={cx(
                    "size-6 rounded-full border border-line-strong ring-offset-2 ring-offset-panel-solid",
                    plate === id && "ring-2 ring-accent",
                  )}
                  style={{ background: hex }}
                />
              ))}
            </div>
          )} */}
        </aside>

        {/* COMPACT MOBILE / TABLET VIEW CONTROLS (< lg) */}
        <div className="fixed left-3 top-[78px] z-10 flex items-center gap-1 md:left-auto md:right-4 md:top-(--cards-top) lg:hidden">
          <div className="glass-pill flex items-center gap-1 rounded-full p-1">
            {(
              [
                ["flat", "Flat", Square],
                ["box", "3D", Box],
              ] as const
            ).map(([m, label, Icon]) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => {
                  setMode(m);
                  viewer.current?.setMode(m);
                  if (m === "box") setFold(1);
                }}
                className={cx(
                  "flex h-8 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold",
                  mode === m ? "bg-raised text-ink shadow-soft" : "text-ink-2",
                )}
              >
                <Icon size={12} />
                {label}
              </button>
            ))}
            <button
              type="button"
              disabled={mode === "flat"}
              aria-pressed={open}
              onClick={() => {
                setOpen(!open);
                viewer.current?.setLift(open ? 0 : 45);
              }}
              className={cx(
                "flex h-8 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold",
                open && mode === "box" ? "bg-accent-soft text-accent" : "text-ink-2",
              )}
            >
              <Upload size={12} />
              Lid
            </button>
            <button
              type="button"
              disabled={mode === "flat"}
              onClick={() => viewer.current?.playFold()}
              className="btn btn-primary min-h-8! px-3! text-[11.5px]!"
            >
              <Play size={11} fill="currentColor" />
              Fold
            </button>
            <IconButton label="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo} className="h-8! min-w-8! md:hidden">
              <Undo2 size={15} />
            </IconButton>
            <IconButton label="Redo (Ctrl+Y)" disabled={!canRedo} onClick={redo} className="h-8! min-w-8! md:hidden">
              <Redo2 size={15} />
            </IconButton>
          </div>
        </div>

        {/* "ATELIER DRAWER" BESIDE THE TOOL RAIL (bottom sheet on phones) */}
        {active && (
          <aside
            aria-label={active.label}
            className="glass sheet-enter fixed z-20 flex flex-col overflow-hidden rounded-3xl max-md:inset-x-2 max-md:bottom-[76px] max-md:max-h-[46%] md:left-[118px] md:top-(--cards-top) md:max-h-(--cards-max) md:w-[352px] md:rounded-[22px]"
          >
            <div className="flex items-center gap-2.5 px-5 pb-1.5 pt-4">
              <HeadIcon size={22} className="text-ink" aria-hidden />
              <h2 className="mr-auto text-[18px] font-bold tracking-tight text-ink">{active.title}</h2>
              <IconButton label="Close panel" onClick={() => setTab(null)} className="-mr-1.5 h-8! min-w-8!">
                <X size={16} />
              </IconButton>
            </div>
            <div ref={panel} className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-2">
              {tab === "shape" && <ShapePanel doc={doc} edit={edit} />}
              {tab === "design" && (
                <DesignPanel
                  doc={doc}
                  edit={edit}
                  saved={saved}
                  savedError={savedError}
                  openPattern={openPattern}
                  upload={upload}
                  removePattern={removePattern}
                  savePattern={savePattern}
                />
              )}
              {tab === "text" && <TextPanel {...itemProps} addText={addText} focus={focus} />}
              {tab === "stickers" && (
                <StickerPanel
                  {...itemProps}
                  addSticker={addSticker}
                  svgs={svgs}
                  uploadSvg={uploadSvgs}
                  addSvg={addSvg}
                  forgetSvg={forgetSvg}
                  addColour={addColour}
                  openColours={() => setTab("colours")}
                />
              )}
              {tab === "colours" && (
                <ColourPanel doc={doc} edit={edit} defaults={doc.pattern ? null : designById(doc.designId).colors} />
              )}
              {tab === "layout" && <LayoutPanel doc={doc} edit={edit} />}
              {tab === "print" && (
                <>
                  <Group title="Project">
                    <input
                      aria-label="Project name"
                      value={name}
                      maxLength={60}
                      onChange={(e) => setName(e.target.value)}
                      className="field mb-2 font-medium"
                    />
                    <select
                      aria-label="Printer"
                      value={printer}
                      onChange={(e) => {
                        setPrinter(e.target.value);
                        remember("printer", e.target.value);
                      }}
                      className="field mb-2 font-medium"
                    >
                      {PRINTERS.map((p) => (
                        <option key={p.id} value={p.id} className="bg-panel-solid text-ink">
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="btn cursor-pointer focus-within:outline-2 focus-within:outline-accent">
                        <FolderOpen size={14} />
                        Open
                        <input
                          type="file"
                          accept=".json,application/json"
                          aria-label="Open saved project"
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void openProject(f);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      <Button onClick={saveProject}>
                        <Save size={14} />
                        Save
                      </Button>
                      <Button
                        className="col-span-2"
                        onClick={() => {
                          edit(defaultDoc);
                          setSelectedId(null);
                        }}
                      >
                        <RotateCcw size={14} />
                        Start over
                      </Button>
                    </div>
                  </Group>
                  <PrintPanel doc={doc} edit={edit} model={model} printer={printer} run={exportAs} busy={!!busy} />
                </>
              )}
            </div>
          </aside>
        )}

        {/* BOTTOM-RIGHT UNDO, REDO & ZOOM */}
        <div className="glass fixed bottom-4 right-4 z-10 flex h-14 items-center gap-1 rounded-[20px] px-3 max-md:hidden">
          <IconButton label="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}>
            <Undo2 size={20} />
          </IconButton>
          <IconButton label="Redo (Ctrl+Y)" disabled={!canRedo} onClick={redo}>
            <Redo2 size={20} />
          </IconButton>
          <span className="mx-2 h-6 w-px bg-line-strong" />
          <IconButton label="Zoom out" onClick={() => viewer.current?.zoomBy(1.25)}>
            <Minus size={20} />
          </IconButton>
          <IconButton label="Fit the box to the screen" onClick={() => viewer.current?.look("home")}>
            <ZoomIn size={21} />
          </IconButton>
          <IconButton label="Zoom in" onClick={() => viewer.current?.zoomBy(0.8)}>
            <Plus size={20} />
          </IconButton>
          <IconButton
            label="Full screen"
            className="ml-2"
            onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})}
          >
            <Expand size={20} />
          </IconButton>
        </div>

        {/* TOOL RAIL: left on wide screens, bottom on phones */}
        {!railShown && (
          <button
            type="button"
            aria-label="Open tools"
            title="Open tools"
            onClick={() => toggleRail(true)}
            className="glass pop-enter fixed left-4 top-(--cards-top) z-20 grid size-11 place-items-center rounded-full text-ink-2 transition-colors hover:text-ink max-md:hidden"
          >
            <Menu size={18} />
          </button>
        )}
        <nav
          aria-label="Tools"
          className={cx(
            !railShown && "md:hidden",
            "glass fixed z-20 flex gap-1 p-1.5 md:gap-1.5 md:p-1.5 max-md:inset-x-2 max-md:bottom-3 max-md:mx-auto max-md:w-fit max-md:max-w-[calc(100%-1rem)] max-md:overflow-x-auto max-md:rounded-full md:left-4 md:top-(--cards-top) md:max-h-(--cards-max) md:w-[88px] md:flex-col md:overflow-y-auto md:rounded-[22px]",
          )}
        >
          {TABS.map(({ id, label, icon: Icon }) => {
            const isOn = tab === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={isOn}
                onClick={() => setTab(isOn ? null : id)}
                className={cx(
                  "relative flex h-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-full px-3.5 text-[12px] font-semibold tracking-tight transition-all md:h-[74px] md:gap-1.5 md:rounded-[17px] md:px-0 md:text-[14px]",
                  isOn
                    ? "tab-on"
                    : "text-ink hover:bg-sunk",
                )}
              >
                <Icon className="size-[18px] md:size-6" />
                <span>{label}</span>
              </button>
            );
          })}
          <button
            type="button"
            aria-label={tab ? "Close panel" : "Open panel"}
            title={tab ? "Close panel" : "Open panel"}
            onClick={() => setTab(tab ? null : lastTab.current)}
            className="grid h-9 shrink-0 place-items-center rounded-2xl text-ink-2 transition-colors hover:bg-sunk hover:text-ink max-md:hidden"
          >
            {tab ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}
          </button>
        </nav>

        {/* CONTEXTUAL SELECTION TOOLBAR */}
        <div
          className={cx(
            "pointer-events-none fixed z-20 flex flex-col items-center gap-2 max-md:inset-x-2 md:bottom-[84px] md:right-4 lg:bottom-4 lg:right-[318px]",
            tab ? "max-md:bottom-[calc(46%+84px)] md:left-[484px]" : "max-md:bottom-[76px] md:left-[118px]",
          )}
        >
          {/* Floating contextual toolbar when an item is selected */}
          {selected && (() => {
            const atTop = doc.items.length < 2 || doc.items[doc.items.length - 1]?.id === selected.id;
            const atBottom = doc.items.length < 2 || doc.items[0]?.id === selected.id;
            const pillBtn =
              "flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-semibold text-ink transition-colors hover:bg-sunk disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent";
            return (
              <div
                role="toolbar"
                aria-label="Selected item"
                className="glass pop-enter pointer-events-auto flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full p-1.5"
              >
                {selected.kind === "text" && (
                  <input
                    aria-label="Text"
                    value={selected.text}
                    maxLength={200}
                    onChange={(e) => patch(selected.id, { text: e.target.value }, `text-${selected.id}`)}
                    className="mr-1 h-8 w-32 min-w-24 rounded-full border border-line bg-sunk px-3 text-[12px] font-semibold text-ink outline-none focus:border-accent"
                  />
                )}
                {hasOwnColour(selected) && (
                  <div className="px-1">
                    <ColourDots size="size-6" colors={doc.colors} value={selected.level} onChange={(level) => patch(selected.id, { level })} />
                  </div>
                )}
                {coloursOf(selected).length > 0 && (
                  <button
                    type="button"
                    title="Edit item colours"
                    onClick={() => setTab("stickers")}
                    className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-sunk px-3 text-[11.5px] font-semibold text-ink transition-colors hover:bg-sunk-2"
                  >
                    <Palette size={14} />
                    <span>Colours</span>
                  </button>
                )}
                <span className="mx-1 h-4 w-px bg-line" />
                <button
                  type="button"
                  disabled={atTop}
                  title="Bring to front (place on top of overlapping items)"
                  onClick={() => reorder(selected.id, true)}
                  className={pillBtn}
                >
                  <ArrowUpToLine size={14} className="text-ink-2" />
                  <span className="max-lg:sr-only">Front</span>
                </button>
                <button
                  type="button"
                  disabled={atBottom}
                  title="Send to back (place behind overlapping items)"
                  onClick={() => reorder(selected.id, false)}
                  className={pillBtn}
                >
                  <ArrowDownToLine size={14} className="text-ink-2" />
                  <span className="max-lg:sr-only">Back</span>
                </button>
                <button
                  type="button"
                  title="Duplicate selected item (Ctrl+D)"
                  onClick={() => duplicate(selected)}
                  className={pillBtn}
                >
                  <Copy size={13.5} className="text-ink-2" />
                  <span className="max-lg:sr-only">Copy</span>
                </button>
                <span className="mx-1 h-4 w-px bg-line" />
                <IconButton label="Delete selected item" className="h-8! min-w-8! text-accent hover:bg-accent-soft!" onClick={() => remove(selected.id)}>
                  <Trash2 size={15} />
                </IconButton>
              </div>
            );
          })()}

          {/* Subtle status / gesture hint when idle (desktop) */}
          {!selected && ready && busy && (
            <p
              aria-live="polite"
              className="glass-pill rounded-full px-4 py-1 text-[11.5px] font-semibold text-ink-2 max-md:hidden"
            >
              {busy}
            </p>
          )}
        </div>

        {/* TOAST NOTIFICATION */}
        {note && (
          <div
            role="status"
            className={cx(
              "glass pop-enter fixed top-[104px] z-30 flex max-w-80 items-start gap-2.5 rounded-2xl py-2.5 pl-4 pr-2 text-[12.5px] max-sm:inset-x-3 sm:right-4 lg:right-[300px]",
            )}
          >
            <Sparkles size={15} className="mt-1 shrink-0 text-gold" aria-hidden />
            <p className="flex-1 whitespace-pre-line py-0.5 font-medium leading-snug text-ink">{note}</p>
            <IconButton label="Dismiss" className="h-7! min-w-7!" onClick={() => setNote("")}>
              <X size={13} />
            </IconButton>
          </div>
        )}
        </div>
      </main>
    </div>
  );
}
