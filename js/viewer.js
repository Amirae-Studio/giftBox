import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';

const smooth = (a, b, t) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};

// One foldable net (box or lid) as a hierarchy of hinged groups.
class NetView {
  constructor(net, partTris, bodyMat) {
    this.net = net;
    this.parts = {};
    this.root = new THREE.Group();
    for (const p of net.parts) {
      const content = new THREE.Group();
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(partTris[p.id], 3));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, bodyMat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      content.add(mesh);
      const entry = { def: p, content, pivot: null, reliefs: new THREE.Group() };
      content.add(entry.reliefs);
      if (p.parent) {
        const [[px, py], [dx, dy]] = p.axis;
        const pivot = new THREE.Group();
        pivot.position.set(px, py, 0);
        const inner = new THREE.Group();
        inner.position.set(-px, -py, 0);
        pivot.add(inner);
        inner.add(content);
        entry.pivot = pivot;
        entry.axis = new THREE.Vector3(dx, dy, 0).normalize();
        const rx = p.ref[0] - px, ry = p.ref[1] - py;
        const cross = dx * ry - dy * rx;
        entry.sign = cross > 0 ? -1 : 1;
      }
      this.parts[p.id] = entry;
    }
    for (const p of net.parts) {
      const e = this.parts[p.id];
      if (p.parent) this.parts[p.parent].content.add(e.pivot);
      else this.root.add(e.content);
    }
  }
  setFold(t) {
    for (const id in this.parts) {
      const e = this.parts[id];
      if (!e.pivot) continue;
      const st = e.def.stage;
      const k = st === 'wall' ? smooth(0, 0.6, t) : st === 'tab' ? smooth(0.45, 0.85, t) : smooth(0.65, 1, t);
      e.pivot.quaternion.setFromAxisAngle(e.axis, e.sign * THREE.MathUtils.degToRad(e.def.angle) * k);
    }
  }
  setRelief(partId, mesh) {
    this.parts[partId].reliefs.add(mesh);
  }
  clearReliefs() {
    for (const id in this.parts) {
      const g = this.parts[id].reliefs;
      for (const c of [...g.children]) { c.geometry.dispose(); g.remove(c); }
    }
  }
}

export class Viewer {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#f8ecf1');
    this.camera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.49;

    this.scene.add(new THREE.HemisphereLight('#fffaf0', '#8a7f72', 1.4));
    const key = new THREE.DirectionalLight('#ffffff', 2.2);
    key.position.set(-120, 260, 180);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -260, right: 260, top: 260, bottom: -260, near: 10, far: 900 });
    key.shadow.bias = -0.0004;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight('#ffe8d0', 0.7);
    rim.position.set(200, 120, -200);
    this.scene.add(rim);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.ShadowMaterial({ opacity: 0.18 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // build plate under the box
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(440, 440), new THREE.MeshBasicMaterial({ color: '#43233a', toneMapped: false }));
    plate.rotation.x = -Math.PI / 2;
    plate.position.y = -1.2;
    const grid = new THREE.GridHelper(400, 20, '#7a4a68', '#633653');
    grid.position.y = -0.8;
    this.scene.add(plate, grid);

    // Model space is Z-up mm; world is Y-up.
    this.world = new THREE.Group();
    this.world.rotation.x = -Math.PI / 2;
    this.scene.add(this.world);

    this.bodyMat = new THREE.MeshStandardMaterial({ color: '#333', roughness: 0.72, metalness: 0 });
    // flat shading: the relief is straight extrusions (flat tops, vertical walls), so edges stay crisp
    this.reliefMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0, flatShading: true });
    this.mode = 'assembled';
    this.fold = 1;
    this.lidLift = 0;
    this.anim = null;

    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    const loop = () => {
      requestAnimationFrame(loop);
      if (this.anim) this.anim();
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setNets(baseNet, baseParts, lidNet, lidParts) {
    this.base = new NetView(baseNet, baseParts, this.bodyMat);
    this.lid = new NetView(lidNet, lidParts, this.bodyMat);
    this.baseHolder = new THREE.Group();
    this.lidHolder = new THREE.Group();
    this.baseHolder.add(this.base.root);
    this.lidHolder.add(this.lid.root);
    this.world.add(this.baseHolder, this.lidHolder);
    this.applyPose();
    this.frame();
  }

  // Swap in a resized lid net (the lid grows with the relief height).
  replaceLid(lidNet, lidParts) {
    if (this.lid) {
      this.lidHolder.remove(this.lid.root);
      this.lid.root.traverse((o) => o.geometry && o.geometry.dispose());
    }
    this.lid = new NetView(lidNet, lidParts, this.bodyMat);
    this.lidHolder.add(this.lid.root);
    this.applyPose();
  }

  setBodyColor(hex) { this.bodyMat.color.set(hex); }

  setReliefs(list) {
    this.base.clearReliefs();
    this.lid.clearReliefs();
    for (const r of list) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(r.pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(r.colors, 3));
      geo.setIndex(new THREE.BufferAttribute(r.idx, 1));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, this.reliefMat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      (r.net === 'base' ? this.base : this.lid).setRelief(r.part, mesh);
    }
  }

  setMode(mode, animate = true) {
    this.mode = mode;
    if (mode === 'assembled' && animate) this.animateFold(0, 1, 1800);
    else { this.applyPose(); }
    this.frame();
  }

  animateFold(from, to, ms, onTick) {
    const t0 = performance.now();
    this.anim = () => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      this.fold = from + (to - from) * k;
      this.applyPose();
      onTick && onTick(this.fold);
      if (k >= 1) this.anim = null;
    };
  }

  setFold(t) { this.anim = null; this.fold = t; this.applyPose(); }
  setLidLift(v) { this.lidLift = v; this.applyPose(); }

  applyPose() {
    if (!this.base) return;
    const bc = this.base.net.center, lc = this.lid.net.center;
    if (this.mode === 'layout') {
      this.base.setFold(0); this.lid.setFold(0);
      this.base.root.position.set(-bc[0], -bc[1], 0);
      this.baseHolder.rotation.set(0, 0, 0);
      this.baseHolder.position.set(-70, 0, 0);
      this.lid.root.position.set(-lc[0], -lc[1], 0);
      this.lidHolder.position.set(115, 0, 0);
      this.lidHolder.rotation.set(0, 0, 0);
      return;
    }
    const t = this.fold;
    this.base.setFold(t); this.lid.setFold(t);
    // Box printed outside-up; flip it so it stands on its floor.
    this.base.root.position.set(-bc[0], -bc[1], 0);
    this.baseHolder.rotation.set(0, Math.PI, 0);
    this.baseHolder.position.set(0, 0, this.base.net.floorThickness);
    this.lid.root.position.set(-lc[0], -lc[1], 0);
    this.lidHolder.rotation.set(0, 0, 0);
    const rest = this.base.net.height + this.base.net.floorThickness + 0.15;
    const hover = (1 - smooth(0.7, 1, t)) * 70;
    this.lidHolder.position.set(0, 0, rest + hover + this.lidLift);
  }

  frame() {
    if (this.mode === 'layout') {
      const a = this.camera.aspect;
      const d = a < 1.2 ? 640 / Math.max(a, 0.6) : 470;
      this.camera.position.set(0, d * 0.88, d * 0.5);
      this.controls.target.set(0, 0, 10);
    } else {
      this.camera.position.set(150, 150, 210);
      this.controls.target.set(0, 42, 0);
    }
    this.controls.update();
  }

  snapshot() { return this.renderer.domElement.toDataURL('image/png'); }
}