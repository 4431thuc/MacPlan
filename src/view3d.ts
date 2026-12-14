import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { h, makeTip } from './dom';
import { describe, linePolylines3D, rebarCopies, secFrame } from './geom';
import { StatusBar } from './statusbar';
import { displayed, isSel, on, S, setSels } from './store';
import { STATE_COLOR } from './view2d';

export class View3D {
  el = h('div', { class: 'view' });
  status = new StatusBar('3d');
  private host = h('div', { class: 'gl' });
  private renderer = new THREE.WebGLRenderer({ antialias: true });
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(40, 1, 10, 200000);
  private ctl: OrbitControls;
  private content = new THREE.Group();
  private raf = 0; private needFit = true;
  private ray = new THREE.Raycaster();
  private tip: ReturnType<typeof makeTip>;
  private hov: { sheetId: string; objId: string } | null = null;
  private down: { x: number; y: number } | null = null;

  constructor() {
    THREE.Object3D.DEFAULT_UP.set(0, 0, 1); // Z hướng lên như Allplan
    this.cam.up.set(0, 0, 1);
    this.scene.background = new THREE.Color(0x14171c);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const d = new THREE.DirectionalLight(0xffffff, 1.4); d.position.set(3000, -4000, 6000); this.scene.add(d);
    const grid = new THREE.GridHelper(20000, 40, 0x4a525c, 0x2c323a); grid.rotation.x = Math.PI / 2; this.scene.add(grid);
    this.scene.add(new THREE.AxesHelper(1000), this.content);
    this.host.append(this.renderer.domElement);
    this.el.append(this.host, h('div', { class: 'vtag' }, '3D'), this.status.el);
    this.tip = makeTip(this.el);
    this.bindPick();
    this.ctl = new OrbitControls(this.cam, this.renderer.domElement);
    this.ctl.enableDamping = false;
    this.ctl.addEventListener('change', () => this.draw());
    new ResizeObserver(() => this.resize()).observe(this.host);
    on(['sheets', 'states', 'tree', 'project'], () => { this.rebuild(); });
    on('selection', () => this.highlight());
    this.rebuild();
  }

  private resize() {
    const r = this.host.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return;
    this.renderer.setPixelRatio(window.devicePixelRatio || 1);
    this.renderer.setSize(r.width, r.height, true);
    this.cam.aspect = r.width / r.height; this.cam.updateProjectionMatrix();
    if (this.needFit && this.content.children.length) { this.needFit = false; this.fit(); } else this.draw();
  }
  fit() {
    const box = new THREE.Box3().setFromObject(this.content);
    if (box.isEmpty()) { this.cam.position.set(4000, -6000, 3000); this.ctl.target.set(0, 0, 0); this.ctl.update(); return this.draw(); }
    const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()).length();
    this.ctl.target.copy(c);
    this.cam.position.copy(c).add(new THREE.Vector3(0.9, -1.3, 0.8).normalize().multiplyScalar(size * 1.5));
    this.cam.near = size / 200; this.cam.far = size * 40; this.cam.updateProjectionMatrix();
    this.ctl.update(); this.draw();
  }
  draw() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.renderer.render(this.scene, this.cam); }); }

  private rebuild() {
    this.content.traverse((o) => {
      const m = o as THREE.Mesh; m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      Array.isArray(mat) ? mat.forEach((x) => x.dispose()) : mat?.dispose();
    });
    this.content.clear();
    const up = new THREE.Vector3(0, 1, 0);
    for (const d of displayed()) {
      const col = new THREE.Color(STATE_COLOR[d.state]);
      for (const o of d.sheet.objects) {
        if (o.type === 'concrete') {
          const g = new THREE.BoxGeometry(o.size[0], o.size[1], o.size[2]);
          const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: col, transparent: true, opacity: d.state === 'grey' ? 0.14 : 0.22, depthWrite: false }));
          m.position.set(o.min[0] + o.size[0] / 2, o.min[1] + o.size[1] / 2, o.min[2] + o.size[2] / 2);
          m.userData = { sheetId: d.id, objId: o.id, concrete: true };
          m.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: col })));
          this.content.add(m);
        } else if (o.type === 'rebar') {
          const mat = new THREE.MeshStandardMaterial({ color: col, metalness: 0.2, roughness: 0.6 });
          for (const c of rebarCopies(o)) for (let i = 1; i < c.length; i++) {
            const a = new THREE.Vector3(...c[i - 1]), b = new THREE.Vector3(...c[i]); const len = a.distanceTo(b); if (len < 0.01) continue;
            const m = new THREE.Mesh(new THREE.CylinderGeometry(o.dia / 2, o.dia / 2, len, 8), mat);
            m.position.copy(a).add(b).multiplyScalar(0.5);
            m.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
            m.userData = { sheetId: d.id, objId: o.id };
            this.content.add(m);
          }
        } else if (o.type === 'section') {
          // hộp section: đường bao khối nhìn, cạnh đứng và mũi tên hướng nhìn
          const f = secFrame(o), P = (u: number, w: number, z: number) => new THREE.Vector3(o.p1[0] + f.u[0] * u + f.w[0] * w, o.p1[1] + f.u[1] * u + f.w[1] * w, z);
          const c = [P(0, 0, o.z0), P(f.W, 0, o.z0), P(f.W, o.depth, o.z0), P(0, o.depth, o.z0), P(0, 0, o.z1), P(f.W, 0, o.z1), P(f.W, o.depth, o.z1), P(0, o.depth, o.z1)];
          const idx = [0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7];
          const g = new THREE.BufferGeometry().setFromPoints(idx.map((i) => c[i]));
          const ln = new THREE.LineSegments(g, new THREE.LineDashedMaterial({ color: isSel(d.id, o.id) ? 0x3db4f2 : col, dashSize: 80, gapSize: 50 }));
          ln.computeLineDistances(); this.content.add(ln);
          const mid = P(f.W / 2, 0, (o.z0 + o.z1) / 2), tip = P(f.W / 2, Math.min(o.depth, 600), (o.z0 + o.z1) / 2);
          this.content.add(new THREE.ArrowHelper(tip.clone().sub(mid).normalize(), mid, tip.distanceTo(mid), isSel(d.id, o.id) ? 0x3db4f2 : col, 120, 80));
        } else {
          for (const pl of linePolylines3D(o)) {
            const vs = pl.pts.map((p) => new THREE.Vector3(...p)); if (pl.closed) vs.push(vs[0].clone());
            this.content.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(vs), new THREE.LineBasicMaterial({ color: isSel(d.id, o.id) ? 0x3db4f2 : col })));
          }
        }
      }
    }
    this.highlight();
    if (this.needFit && this.content.children.length && this.host.clientWidth > 4) { this.needFit = false; this.fit(); } else this.draw();
  }

  /** Tô sáng đối tượng đang hover / đang chọn. */
  private highlight() {
    for (const o of this.content.children) {
      const u = o.userData as { sheetId?: string; objId?: string; concrete?: boolean };
      if (!u.sheetId) continue;
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
      const sel = !!u.sheetId && !!u.objId && isSel(u.sheetId, u.objId);
      const hv = this.hov?.sheetId === u.sheetId && this.hov.objId === u.objId;
      m.emissive.set(sel ? 0x3db4f2 : hv ? 0xffffff : 0x000000); m.emissiveIntensity = sel ? 0.55 : hv ? 0.45 : 0;
      if (u.concrete) m.opacity = sel ? 0.5 : hv ? 0.42 : u.sheetId && S.project.states[u.sheetId] === 'grey' ? 0.14 : 0.22;
    }
    this.draw();
  }
  private hit(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.cam);
    // thép (nhỏ) ưu tiên hơn khối bê tông trong suốt
    const hits = this.ray.intersectObjects(this.content.children.filter((o) => o.userData.sheetId), false);
    const pick = hits.find((x) => !x.object.userData.concrete) ?? hits[0];
    return pick ? { sheetId: pick.object.userData.sheetId as string, objId: pick.object.userData.objId as string } : null;
  }
  private bindPick() {
    const c = this.renderer.domElement;
    c.addEventListener('pointerdown', (e) => { this.down = { x: e.clientX, y: e.clientY }; });
    c.addEventListener('pointermove', (e) => {
      if (e.buttons) { this.tip.hide(); return; }
      const hv = this.hit(e), r = c.getBoundingClientRect();
      if (hv) { const o = S.sheets[hv.sheetId]?.objects.find((q) => q.id === hv.objId); if (o) this.tip.show(describe(o, hv.sheetId), e.clientX - r.left, e.clientY - r.top); } else this.tip.hide();
      c.style.cursor = hv ? 'pointer' : '';
      if (hv?.sheetId !== this.hov?.sheetId || hv?.objId !== this.hov?.objId) { this.hov = hv; this.highlight(); }
    });
    c.addEventListener('pointerleave', () => { this.tip.hide(); if (this.hov) { this.hov = null; this.highlight(); } });
    c.addEventListener('pointerup', (e) => {
      if (!this.down || Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 4) return;
      const h2 = this.hit(e); setSels(e.shiftKey && h2 ? (isSel(h2.sheetId, h2.objId) ? S.sels.filter((q) => !(q.sheetId === h2.sheetId && q.objId === h2.objId)) : [...S.sels, h2]) : h2 ? [h2] : []);
    });
  }
}
