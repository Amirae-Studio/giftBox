import { useEffect, useRef, type RefObject } from "react";
import { cornersOf, hitItem, keepOnFace, scaleItem } from "@/lib/items";
import type { FacePoint, Viewer } from "@/lib/viewer";
import type { Item, ItemPatch, Vec2 } from "@/lib/types";

export interface DragHost {
  items: Item[];
  selected: Item | null;
  select: (id: string | null) => void;
  patch: (id: string, patch: ItemPatch, key: string) => void;
  /** A face was pressed where there is no item. */
  pickFace: (faceId: string) => void;
  /** Faces to trace coarsely while the pointer is down; null when it is released. */
  setDraft: (faces: string[] | null) => void;
  setGuide: (g: { x: boolean; y: boolean }) => void;
  editText: () => void;
}

const near = (p: Vec2, e: PointerEvent, r: number) => Math.hypot(p[0] - e.clientX, p[1] - e.clientY) < r;
const toUnits = (p: FacePoint): Vec2 => [(p.x - p.face.unit.ox) / p.face.unit.s, (p.y - p.face.unit.oy) / p.face.unit.s];

/**
 * Moving items on the 3D box: press an item and drag it anywhere, over the edges to
 * other faces too. Corners resize, the knob on top turns. Elsewhere the drag turns the box.
 */
export function useDrag(viewerRef: RefObject<Viewer | null>, host: DragHost) {
  const latest = useRef(host);
  useEffect(() => { latest.current = host; });
  const gestures = useRef(0);

  const onPointerDown = useRef((e: PointerEvent) => {
    const viewer = viewerRef.current;
    if (!viewer || e.button !== 0 || !e.isPrimary) return;
    const h = latest.current;
    const key = `drag${++gestures.current}`;
    const reach = e.pointerType === "touch" ? 24 : 13;

    const track = (move: (e: PointerEvent) => void, done?: (e: PointerEvent) => void) => {
      let frame = 0, last: PointerEvent | null = null;
      const el = viewer.canvas;
      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        last = ev;
        frame ||= requestAnimationFrame(() => { frame = 0; if (last) move(last); });
      };
      const end = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        cancelAnimationFrame(frame);
        if (last && ev.type === "pointerup") move(last);
        el.removeEventListener("pointermove", onMove);
        el.removeEventListener("pointerup", end);
        el.removeEventListener("pointercancel", end);
        viewer.controls.enabled = true;
        latest.current.setDraft(null);
        latest.current.setGuide({ x: false, y: false });
        done?.(ev);
      };
      el.addEventListener("pointermove", onMove);
      el.addEventListener("pointerup", end);
      el.addEventListener("pointercancel", end);
    };
    const grab = () => { viewer.controls.enabled = false; viewer.canvas.setPointerCapture(e.pointerId); };

    // ---- handles of the selected item
    const handles = h.selected && viewer.handles();
    if (h.selected && handles) {
      const it = h.selected, c = handles.center;
      if (near(handles.knob, e, reach)) {
        const a0 = Math.atan2(e.clientY - c[1], e.clientX - c[0]);
        grab();
        track((ev) => {
          let rot = it.rot + Math.atan2(ev.clientY - c[1], ev.clientX - c[0]) - a0;
          rot = Math.atan2(Math.sin(rot), Math.cos(rot));
          const step = Math.PI / (ev.shiftKey ? 12 : 2), snapped = Math.round(rot / step) * step;
          if (ev.shiftKey || Math.abs(rot - snapped) < 0.06) rot = snapped;
          h.setDraft([it.face]);
          h.patch(it.id, { rot }, key);
        });
        return;
      }
      if (handles.corners.some((p) => near(p, e, reach))) {
        const d0 = Math.max(6, Math.hypot(e.clientX - c[0], e.clientY - c[1]));
        grab();
        track((ev) => {
          h.setDraft([it.face]);
          h.patch(it.id, scaleItem(it, Math.hypot(ev.clientX - c[0], ev.clientY - c[1]) / d0), key);
        });
        return;
      }
    }

    // ---- an item, or the box itself
    const at = viewer.pick(e.clientX, e.clientY);
    const start = at && toUnits(at);
    const hit = at && start && hitItem(h.items, at.face.id, start[0], start[1]);
    const still = (ev: PointerEvent) => Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4;
    if (!hit || !start) {
      track(() => {}, (ev) => { if (still(ev)) { h.select(null); if (at) h.pickFace(at.face.id); } });
      return;
    }
    h.select(hit.id);
    grab();
    const offset: Vec2 = [hit.x - start[0], hit.y - start[1]];
    const { center } = cornersOf(hit);
    const mid: Vec2 = [center[0] - hit.x, center[1] - hit.y];
    let moving = false, face = hit.face;
    track((ev) => {
      if (!moving && still(ev)) return;
      moving = true;
      const p = viewer.pick(ev.clientX, ev.clientY);
      if (!p) return;
      const u = toUnits(p), { s, ox, oy } = p.face.unit;
      let x = u[0] + offset[0], y = u[1] + offset[1];
      const cx = (p.face.w / 2 - ox) / s, cy = (p.face.h / 2 - oy) / s, snap = ev.altKey ? 0 : 1.3 / s;
      const guide = { x: Math.abs(x + mid[0] - cx) < snap, y: Math.abs(y + mid[1] - cy) < snap };
      if (guide.x) x = cx - mid[0];
      if (guide.y) y = cy - mid[1];
      [x, y] = keepOnFace(hit, p.face, x, y);
      h.setGuide(guide);
      h.setDraft([face, p.face.id]);
      face = p.face.id;
      h.patch(hit.id, { x, y, face }, key);
    });
  });

  // cursor and double click
  const attach = useRef((el: HTMLCanvasElement) => {
    let frame = 0;
    const hover = (e: PointerEvent) => {
      if (e.buttons || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const viewer = viewerRef.current, h = latest.current;
        if (!viewer) return;
        const handles = h.selected && viewer.handles();
        if (handles && near(handles.knob, e, 13)) { el.style.cursor = "grab"; return; }
        if (handles && handles.corners.some((p) => near(p, e, 13))) { el.style.cursor = "nwse-resize"; return; }
        const at = viewer.pick(e.clientX, e.clientY);
        el.style.cursor = at && hitItem(h.items, at.face.id, ...toUnits(at)) ? "move" : "default";
      });
    };
    const dbl = () => { if (latest.current.selected?.kind === "text") latest.current.editText(); };
    el.addEventListener("pointermove", hover);
    el.addEventListener("dblclick", dbl);
    return () => { cancelAnimationFrame(frame); el.removeEventListener("pointermove", hover); el.removeEventListener("dblclick", dbl); };
  });

  return { onPointerDown, attach };
}
