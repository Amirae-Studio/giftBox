// Three.js preview: two foldable nets on a build plate, plus the outline and
// handles of the selected item.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { cornersOf } from "./items";
import type { Model } from "./build";
import type { Face, Item, Net, NetId, Panel, Part, Relief, Vec2 } from "./types";

export type ViewMode = "box" | "flat";
export type Side = "front" | "right" | "back" | "left" | "top" | "bottom" | "home";
/** A point on a face, in face mm from its top-left corner. */
export interface FacePoint { face: Face; x: number; y: number }

const smooth = (a: number, b: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
const ease = (t: number) => 1 - (1 - t) ** 3;

interface Hinged { def: Part; content: THREE.Group; pivot?: THREE.Group; axis?: THREE.Vector3; sign: number }

// One net as a tree of hinged groups. Everything inside `content` is in flat mm.
class NetView {
  parts: Record<string, Hinged> = {};
  root = new THREE.Group();

  constructor(public net: Net, body: THREE.Material) {
    for (const p of net.parts) {
      const content = new THREE.Group();
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(net.partTris[p.id], 3));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, body);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData = { net: net.id, part: p.id };
      content.add(mesh);
      const entry: Hinged = { def: p, content, sign: 1 };
      if (p.axis && p.ref) {
        const [[px, py], [dx, dy]] = p.axis;
        const pivot = new THREE.Group(), inner = new THREE.Group();
        pivot.position.set(px, py, 0);
        inner.position.set(-px, -py, 0);
        pivot.add(inner);
        inner.add(content);
        entry.pivot = pivot;
        entry.axis = new THREE.Vector3(dx, dy, 0).normalize();
        entry.sign = dx * (p.ref[1] - py) - dy * (p.ref[0] - px) > 0 ? -1 : 1;
      }
      this.parts[p.id] = entry;
    }
    for (const e of Object.values(this.parts)) {
      if (e.def.parent && e.pivot) this.parts[e.def.parent].content.add(e.pivot);
      else this.root.add(e.content);
    }
  }
  setFold(t: number) {
    for (const e of Object.values(this.parts)) {
      if (!e.pivot || !e.axis) continue;
      const k = e.def.stage === "wall" ? smooth(0, 0.6, t) : e.def.stage === "tab" ? smooth(0.45, 0.85, t) : smooth(0.65, 1, t);
      e.pivot.quaternion.setFromAxisAngle(e.axis, e.sign * THREE.MathUtils.degToRad(e.def.angle ?? 90) * k);
    }
  }
}

function dispose(o: THREE.Object3D) {
  o.traverse((c) => { if (c instanceof THREE.Mesh || c instanceof THREE.Line) c.geometry.dispose(); });
}

export type PlateColour = "black" | "blue";
const PLATES: Record<PlateColour, { rim: string; sheet: string; grid: string; edge: string }> = {
  black: { rim: "#4a4a4e", sheet: "#262629", grid: "#3f3f44", edge: "#a3a5ae" },
  blue: { rim: "#3c6fc0", sheet: "#1d4384", grid: "#3560a8", edge: "#c3d8fb" },
};

export class Viewer {
  private renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1, 5, 6000);
  readonly controls: OrbitControls;
  private world = new THREE.Group(); // model space is Z up, the scene is Y up
  private holders: Record<NetId, THREE.Group> = { base: new THREE.Group(), lid: new THREE.Group() };
  private views: Partial<Record<NetId, NetView>> = {};
  private reliefs = new Map<string, THREE.Mesh[]>();
  private bodyMat = new THREE.MeshStandardMaterial({ color: "#fff", roughness: 0.72, side: THREE.DoubleSide });
  // flat shading: the relief is straight extrusions, so edges stay crisp
  private reliefMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, flatShading: true });
  private colors: THREE.Color[] = [new THREE.Color("#fff")];
  private plate = new THREE.Group();
  private plateMats: THREE.MeshStandardMaterial[] = [];
  private plateUnder = false;
  private overlay = new THREE.Group();
  private outline = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: "#a10f38", toneMapped: false, depthTest: false }));
  private guides = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: "#a10f38", toneMapped: false, depthTest: false }));
  private ringMat = new THREE.MeshBasicMaterial({ color: "#a10f38", toneMapped: false, depthTest: false, transparent: true });
  private dark = false;
  private plateColour: PlateColour = "black";
  private knobs: THREE.Mesh[] = [];
  private selected: { item: Item; guide: { x: boolean; y: boolean } } | null = null;
  private fold = 0;
  private lift = 0;
  private mode: ViewMode = "box";
  private inset = 0; // covered by the panel: from the left on wide screens,
  private insetBottom = 0; // from the bottom on phones
  private insetRight = 0; // and from the right
  private anims = new Map<string, (now: number) => boolean>();
  private dirty = true;
  private raf = 0;
  private observer: ResizeObserver;
  model: Model | null = null;
  onFold?: (t: number) => void;

  constructor(private container: HTMLElement, onPointerDown: (e: PointerEvent) => void) {
    const el = this.renderer.domElement;
    // Registered before the orbit controls, so a press on an item can switch them off first.
    el.addEventListener("pointerdown", onPointerDown);
    el.style.touchAction = "none";
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    container.appendChild(el);

    this.controls = new OrbitControls(this.camera, el);
    this.controls.enableDamping = true;
    this.controls.minPolarAngle = 0;
    this.controls.maxPolarAngle = Math.PI;
    this.controls.minDistance = 60;
    this.controls.maxDistance = 2500;
    this.controls.addEventListener("change", () => { this.dirty = true; });
    this.controls.addEventListener("start", () => this.anims.delete("camera"));

    this.scene.add(new THREE.HemisphereLight("#ffffff", "#e5e5e5", 1.85));
    const key = new THREE.DirectionalLight("#ffffff", 2.1);
    key.position.set(-160, 320, 240);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -420, right: 420, top: 420, bottom: -420, near: 10, far: 1200 });
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.4;
    const rim = new THREE.DirectionalLight("#f5f5f5", 0.8);
    rim.position.set(240, 140, -220);
    const bottomFill = new THREE.DirectionalLight("#f2f2f2", 0.75);
    bottomFill.position.set(80, -260, 140);
    this.scene.add(key, rim, bottomFill, this.plate, this.world, this.overlay);
    this.world.rotation.x = -Math.PI / 2;
    this.world.add(this.holders.base, this.holders.lid);

    const knobMat = new THREE.MeshBasicMaterial({ color: "#fffaf5", toneMapped: false, depthTest: false, transparent: true });
    for (let i = 0; i < 5; i++) { // four corners and the rotate knob
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), knobMat);
      const ring = new THREE.Mesh(new THREE.SphereGeometry(1.38, 16, 12), this.ringMat);
      ring.renderOrder = 11;
      m.renderOrder = 12;
      m.add(ring);
      this.knobs.push(m);
    }
    this.overlay.add(this.outline, this.guides, ...this.knobs);
    this.outline.renderOrder = this.guides.renderOrder = 10;
    this.outline.frustumCulled = this.guides.frustumCulled = false;
    this.overlay.visible = false;

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      for (const [k, step] of this.anims) { if (step(now)) this.anims.delete(k); this.dirty = true; }
      this.controls.update();
      if (!this.dirty) return;
      this.dirty = false;
      const under = this.camera.position.y < 0;
      if (under !== this.plateUnder && this.plateMats.length === 2) {
        this.plateUnder = under;
        const [slabMat, sheetMat] = this.plateMats;
        slabMat.transparent = sheetMat.transparent = under;
        slabMat.depthWrite = sheetMat.depthWrite = !under;
        slabMat.opacity = under ? 0.1 : 1;
        sheetMat.opacity = under ? 0.16 : 1;
        slabMat.needsUpdate = sheetMat.needsUpdate = true;
      }
      this.drawOverlay();
      this.renderer.render(this.scene, this.camera);
    };
    this.raf = requestAnimationFrame(loop);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    this.controls.dispose();
    dispose(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  get canvas() { return this.renderer.domElement; }

  private resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // shift the picture into the part of the stage the side panel doesn't cover
    this.camera.setViewOffset(w, h, (this.insetRight - this.inset) / 2, this.insetBottom / 2, w, h);
    this.dirty = true;
  }
  setInset(left: number, bottom = 0, right = 0) {
    if (left === this.inset && bottom === this.insetBottom && right === this.insetRight) return;
    const l0 = this.inset, b0 = this.insetBottom, r0 = this.insetRight;
    this.tween("inset", 260, (k) => { this.inset = l0 + (left - l0) * k; this.insetBottom = b0 + (bottom - b0) * k; this.insetRight = r0 + (right - r0) * k; this.resize(); },
      bottom !== b0 ? () => this.look(null) : undefined); // the free height changed, so fit the box to it again
  }

  private tween(name: string, ms: number, step: (k: number) => void, done?: () => void) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) ms = 1;
    const t0 = performance.now();
    this.anims.set(name, (now) => {
      const k = Math.min(1, Math.max(0, (now - t0) / ms));
      step(k);
      if (k >= 1) done?.();
      return k >= 1;
    });
  }

  // ---- content ----------------------------------------------------------------------

  setModel(model: Model) {
    if (this.model === model) return;
    const first = !this.model;
    const shape = JSON.stringify(model.nets.base.size);
    const resized = !first && JSON.stringify(this.model!.nets.base.size) !== shape;
    this.model = model;
    this.reliefs.clear();
    for (const id of ["base", "lid"] as const) {
      const old = this.views[id];
      if (old) { this.holders[id].remove(old.root); dispose(old.root); }
      const view = (this.views[id] = new NetView(model.nets[id], this.bodyMat));
      this.holders[id].add(view.root);
    }
    this.pose();
    if (first || resized) { this.buildPlate(); this.look("home", !first); }
  }

  setTheme(dark: boolean) {
    if (this.dark === dark) return;
    this.dark = dark;
    const accent = dark ? "#ff6385" : "#a10f38";
    const guide = dark ? "#f0c078" : "#a10f38";
    (this.outline.material as THREE.LineBasicMaterial).color.set(accent);
    (this.guides.material as THREE.LineBasicMaterial).color.set(guide);
    this.ringMat.color.set(accent);
    this.dirty = true;
  }

  setPlate(colour: PlateColour) {
    if (this.plateColour === colour) return;
    this.plateColour = colour;
    if (this.model) this.buildPlate();
    this.dirty = true;
  }

  setColors(hex: string[]) {
    this.colors = hex.map((h) => new THREE.Color(h));
    this.bodyMat.color.copy(this.colors[0]);
    for (const list of this.reliefs.values()) for (const m of list) this.paint(m);
    this.dirty = true;
  }
  private paint(m: THREE.Mesh) {
    const lv = m.userData.lv as Uint8Array;
    const c = new Float32Array(lv.length * 3);
    for (let i = 0; i < lv.length; i++) this.colors[Math.min(lv[i], this.colors.length - 1)].toArray(c, i * 3);
    m.geometry.setAttribute("color", new THREE.BufferAttribute(c, 3));
  }

  setFace(faceId: string, list: Relief[]) {
    for (const m of this.reliefs.get(faceId) ?? []) { m.removeFromParent(); m.geometry.dispose(); }
    this.reliefs.set(faceId, list.map((r) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(r.pos, 3));
      geo.setIndex(new THREE.BufferAttribute(r.idx, 1));
      const mesh = new THREE.Mesh(geo, this.reliefMat);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData = { net: r.net, part: r.part, lv: r.lv };
      this.paint(mesh);
      this.views[r.net]!.parts[r.part].content.add(mesh);
      return mesh;
    }));
    this.dirty = true;
  }

  private buildPlate() {
    dispose(this.plate);
    this.plate.clear();
    const { base, lid } = this.model!.nets;
    const flat = this.mode === "flat";
    const w = flat ? base.size[0] + lid.size[0] + 50 : 256, d = flat ? Math.max(base.size[1], lid.size[1]) + 30 : 256;
    const W = Math.max(w, 256), D = Math.max(d, 256), r = 12;
    const shape = new THREE.Shape();
    shape.moveTo(-W / 2 + r, -D / 2); shape.lineTo(W / 2 - r, -D / 2); shape.quadraticCurveTo(W / 2, -D / 2, W / 2, -D / 2 + r);
    shape.lineTo(W / 2, D / 2 - r); shape.quadraticCurveTo(W / 2, D / 2, W / 2 - r, D / 2);
    shape.lineTo(-W / 2 + r, D / 2); shape.quadraticCurveTo(-W / 2, D / 2, -W / 2, D / 2 - r);
    shape.lineTo(-W / 2, -D / 2 + r); shape.quadraticCurveTo(-W / 2, -D / 2, -W / 2 + r, -D / 2);
    // Solid dark-slate Bambu-style plate from above; turns transparent when orbiting underneath
    const tone = PLATES[this.plateColour];
    const under = this.camera.position.y < 0;
    this.plateUnder = under;
    const slabMat = new THREE.MeshStandardMaterial({
      color: tone.rim,
      roughness: 0.8,
      transparent: under,
      opacity: under ? 0.1 : 1,
      depthWrite: !under,
      side: THREE.DoubleSide,
    });
    const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 5, bevelEnabled: false }), slabMat);
    slab.rotation.x = -Math.PI / 2;
    slab.position.y = -5.8;

    const sheetMat = new THREE.MeshStandardMaterial({
      color: tone.sheet,
      roughness: 0.95,
      transparent: under,
      opacity: under ? 0.16 : 1,
      depthWrite: !under,
      side: THREE.DoubleSide,
    });
    const sheet = new THREE.Mesh(new THREE.ShapeGeometry(shape), sheetMat);
    sheet.rotation.x = -Math.PI / 2;
    sheet.scale.set((W - 9) / W, (D - 9) / D, 1);
    sheet.position.y = -0.5;
    slab.receiveShadow = sheet.receiveShadow = true;
    this.plateMats = [slabMat, sheetMat];

    const lineSet = (points: number[], color: string, dashed = false) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
      const l = new THREE.LineSegments(
        g,
        dashed ? new THREE.LineDashedMaterial({ color, dashSize: 5, gapSize: 3 }) : new THREE.LineBasicMaterial({ color }),
      );
      if (dashed) l.computeLineDistances();
      l.position.y = -0.3;
      return l;
    };
    const ex = W / 2 - 11, ez = D / 2 - 11;
    const grid: number[] = [], corners: number[] = [];
    for (let x = Math.ceil(-ex / 20) * 20; x <= ex; x += 20) grid.push(x, 0, -ez, x, 0, ez);
    for (let z = Math.ceil(-ez / 20) * 20; z <= ez; z += 20) grid.push(-ex, 0, z, ex, 0, z);
    const edge = [-ex, 0, -ez, ex, 0, -ez, ex, 0, -ez, ex, 0, ez, ex, 0, ez, -ex, 0, ez, -ex, 0, ez, -ex, 0, -ez];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * (ex - 4), z = sz * (ez - 4);
      corners.push(x, 0, z, x - sx * 14, 0, z, x, 0, z, x, 0, z - sz * 14);
    }
    this.plate.add(
      slab,
      sheet,
      lineSet(grid, tone.grid),
      lineSet(edge, tone.edge, true),
      lineSet(corners, "#d7d8de"),
    );
  }

  // ---- pose ---------------------------------------------------------------------------

  private pose() {
    const { base, lid } = this.views;
    if (!base || !lid) return;
    const flat = this.mode === "flat", t = flat ? 0 : this.fold;
    base.setFold(t);
    lid.setFold(t);
    base.root.position.set(-base.net.center[0], -base.net.center[1], 0);
    lid.root.position.set(-lid.net.center[0], -lid.net.center[1], 0);
    if (flat) {
      const total = base.net.size[0] + lid.net.size[0] + 14;
      this.holders.base.rotation.set(0, 0, 0);
      this.holders.base.position.set(-total / 2 + base.net.size[0] / 2, 0, 0);
      this.holders.lid.position.set(total / 2 - lid.net.size[0] / 2, 0, 0);
    } else { // printed outside-up, so the box is turned over to stand on its floor
      this.holders.base.rotation.set(0, Math.PI, 0);
      this.holders.base.position.set(0, 0, base.net.floorThickness);
      const rest = base.net.height + base.net.floorThickness + 0.15;
      this.holders.lid.position.set(0, 0, rest + (1 - smooth(0.7, 1, t)) * 70 + this.lift);
    }
    this.dirty = true;
  }

  setMode(mode: ViewMode) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.anims.delete("fold");
    if (mode === "box") this.fold = 1;
    this.pose();
    if (this.model) { this.buildPlate(); this.look("home", true); }
  }
  setFold(t: number) { this.anims.delete("fold"); this.fold = t; this.pose(); }
  playFold(ms = 2000) {
    this.tween("fold", ms, (k) => { this.fold = k; this.pose(); this.onFold?.(k); });
  }
  setLift(mm: number) {
    const from = this.lift;
    this.look(null, true, mm); // same angle, reframed so the raised lid stays in view
    this.tween("lift", 420, (k) => { this.lift = from + (mm - from) * ease(k); this.pose(); });
  }

  /** Turns the camera to one side of the box. */
  look(side: Side | null, animate = true, lift = this.lift) {
    if (!this.model) return;
    const { base, lid } = this.model.nets;
    const flat = this.mode === "flat";
    const H = base.height, W = flat ? base.size[0] + lid.size[0] : Math.max(60, base.size[0] - 2 * base.height);
    const target = new THREE.Vector3(0, flat ? 0 : (H + lift) / 2, 0);
    const dirs: Record<Side, [number, number, number]> = {
      home: flat ? [0, 1, 0.32] : [0.52, 0.55, 0.8], front: [0.1, 0.22, 1], right: [1, 0.22, 0.1], back: [-0.1, 0.22, -1], left: [-1, 0.22, -0.1], top: [0, 1, 0.22], bottom: [0, -1, 0.22],
    };
    const full = Math.max(1, this.container.clientHeight), free = Math.max(1, full - this.insetBottom);
    const usable = Math.max(0.35, (this.container.clientWidth - this.inset - this.insetRight) / free);
    const reach = flat ? Math.max(W * 0.62 / usable, base.size[1] * 0.62) : Math.hypot(W, W, H + lift) * 0.96 * Math.max(1, 1 / usable);
    const dist = (reach * full) / free / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const now = this.camera.position.clone().sub(this.controls.target);
    const from = new THREE.Spherical().setFromVector3(now);
    const to = new THREE.Spherical().setFromVector3((side ? new THREE.Vector3(...dirs[side]) : now.clone()).setLength(dist));
    const t0 = this.controls.target.clone();
    let turn = to.theta - from.theta;
    turn = ((turn + Math.PI * 3) % (Math.PI * 2)) - Math.PI; // the short way round
    const step = (k: number) => {
      const e = ease(k);
      this.controls.target.lerpVectors(t0, target, e);
      const s = new THREE.Spherical(from.radius + (to.radius - from.radius) * e, from.phi + (to.phi - from.phi) * e, from.theta + turn * e);
      this.camera.position.setFromSpherical(s).add(this.controls.target);
      this.camera.lookAt(this.controls.target);
    };
    if (animate) this.tween("camera", 520, step);
    else { step(1); this.dirty = true; }
  }

  /** Moves the camera nearer (below 1) or further away (above 1). */
  zoomBy(factor: number) {
    const from = this.camera.position.clone().sub(this.controls.target);
    const d0 = from.length(), d1 = THREE.MathUtils.clamp(d0 * factor, this.controls.minDistance, this.controls.maxDistance);
    this.tween("camera", 200, (k) => {
      this.camera.position.copy(from).setLength(d0 + (d1 - d0) * ease(k)).add(this.controls.target);
    });
  }

  // ---- picking ---------------------------------------------------------------------------

  private ray = new THREE.Raycaster();
  private ndc(clientX: number, clientY: number) {
    const r = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  }

  /** The point on the outside of the box under the pointer. */
  pick(clientX: number, clientY: number): FacePoint | null {
    if (!this.model) return null;
    this.scene.updateMatrixWorld();
    this.ray.setFromCamera(this.ndc(clientX, clientY), this.camera);
    const hit = this.ray.intersectObject(this.world, true)[0];
    if (!hit) return null;
    const { net: netId, part } = hit.object.userData as { net: NetId; part: string };
    const net = this.model.nets[netId];
    const p = this.views[netId]!.parts[part].content.worldToLocal(hit.point.clone());
    if (p.z < net.artZ * 0.6) return null; // the inside of the box
    const panel = net.panels.find((q) => q.part === part);
    const face = panel && net.faces.find((f) => f.id === panel.face);
    if (!panel || !face) return null;
    const dx = p.x - panel.O[0], dy = p.y - panel.O[1];
    const u = dx * panel.R[0] + dy * panel.R[1], v = dx * panel.U[0] + dy * panel.U[1];
    return { face, x: panel.faceX + Math.min(panel.w, Math.max(0, u)), y: panel.h - Math.min(panel.h, Math.max(0, v)) };
  }

  /** Item units on a face to a point in the scene, `up` mm above the surface. */
  private toScene(net: Net, face: Face, panels: Panel[], [ux, uy]: Vec2, up: number) {
    const x = face.unit.ox + ux * face.unit.s, y = face.unit.oy + uy * face.unit.s;
    const panel = panels.find((p) => x < p.faceX + p.w) ?? panels[panels.length - 1];
    const u = x - panel.faceX, v = panel.h - y;
    const p = new THREE.Vector3(panel.O[0] + u * panel.R[0] + v * panel.U[0], panel.O[1] + u * panel.R[1] + v * panel.U[1], net.artZ + up);
    return this.views[net.id]!.parts[panel.part].content.localToWorld(p);
  }

  select(item: Item | null, guide = { x: false, y: false }) {
    this.selected = item && { item, guide };
    this.dirty = true;
  }

  private handlePoints() {
    if (!this.selected || !this.model) return null;
    const { item } = this.selected;
    const net = Object.values(this.model.nets).find((n) => n.faces.some((f) => f.id === item.face));
    const face = net?.faces.find((f) => f.id === item.face);
    if (!net || !face) return null;
    this.world.updateWorldMatrix(true, true);
    const panels = net.panels.filter((p) => p.face === face.id);
    const { corners, center } = cornersOf(item, 1.4);
    const [a, b, , d] = corners;
    const up: Vec2 = [a[0] - d[0], a[1] - d[1]], len = Math.hypot(...up) || 1;
    const top: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const knob: Vec2 = [top[0] + (up[0] / len) * 7, top[1] + (up[1] / len) * 7];
    const at = (p: Vec2) => this.toScene(net, face, panels, p, 1.2);
    return { net, face, corners, center, top, knob, at };
  }

  private drawOverlay() {
    const h = this.handlePoints();
    // drawn over the relief, so hide it when the item is on a side facing away
    this.overlay.visible = !!h && !!this.handles();
    if (!h || !this.overlay.visible) return;
    const pts: THREE.Vector3[] = [];
    const run = (p: Vec2, q: Vec2) => { // in steps, so it follows the walls of a round box
      for (let i = 0; i <= 12; i++) pts.push(h.at([p[0] + ((q[0] - p[0]) * i) / 12, p[1] + ((q[1] - p[1]) * i) / 12]));
    };
    h.corners.forEach((c, i) => run(c, h.corners[(i + 1) % 4]));
    run(h.corners[0], h.top);
    run(h.top, h.knob);
    this.outline.geometry.dispose();
    this.outline.geometry = new THREE.BufferGeometry().setFromPoints(pts);
    [...h.corners, h.knob].forEach((c, i) => {
      const k = this.knobs[i];
      k.position.copy(h.at(c));
      k.scale.setScalar((this.camera.position.distanceTo(k.position) * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 2 * 4.5) / Math.max(1, this.container.clientHeight));
    });
    const { s, ox, oy } = h.face.unit, { w, h: fh } = h.face, g: THREE.Vector3[] = [];
    const { guide } = this.selected!;
    const X = (mm: number) => (mm - ox) / s, Y = (mm: number) => (mm - oy) / s;
    if (guide.x) g.push(h.at([X(w / 2), Y(0)]), h.at([X(w / 2), Y(fh)]));
    if (guide.y) for (let i = 0; i < 12; i++) g.push(h.at([X((w * i) / 12), Y(fh / 2)]), h.at([X((w * (i + 1)) / 12), Y(fh / 2)]));
    this.guides.geometry.dispose();
    this.guides.geometry = new THREE.BufferGeometry().setFromPoints(g);
  }

  /** Screen positions of the selected item's handles; null when it faces away. */
  handles() {
    const h = this.handlePoints();
    if (!h) return null;
    const c = h.at(h.center);
    // facing the camera? compare the winding of three corners on screen
    const r = this.canvas.getBoundingClientRect();
    const px = (v: THREE.Vector3): Vec2 => { const q = v.clone().project(this.camera); return [r.left + ((q.x + 1) / 2) * r.width, r.top + ((1 - q.y) / 2) * r.height]; };
    const corners = h.corners.map((p) => px(h.at(p)));
    const [a, b, , d] = corners;
    if ((b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) <= 0) return null;
    return { corners, center: px(c), knob: px(h.at(h.knob)) };
  }

  snapshot() {
    const was = this.overlay.visible, sel = this.selected;
    this.selected = null;
    this.overlay.visible = false;
    this.renderer.render(this.scene, this.camera);
    const url = this.canvas.toDataURL("image/png");
    this.selected = sel;
    this.overlay.visible = was;
    this.dirty = true;
    return url;
  }
}
