import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { h } from './dom';
import { rebarCopies } from './geom';
import { StatusBar } from './statusbar';
import { displayed, on } from './store';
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

  constructor() {
    THREE.Object3D.DEFAULT_UP.set(0, 0, 1); // Z hướng lên như Allplan
    this.cam.up.set(0, 0, 1);
    this.scene.background = new THREE.Color(0x1b1f24);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const d = new THREE.DirectionalLight(0xffffff, 1.4); d.position.set(3000, -4000, 6000); this.scene.add(d);
    const grid = new THREE.GridHelper(20000, 40, 0x4a525c, 0x2c323a); grid.rotation.x = Math.PI / 2; this.scene.add(grid);
    this.scene.add(new THREE.AxesHelper(1000), this.content);
    this.host.append(this.renderer.domElement);
    this.el.append(this.host, h('div', { class: 'vtag' }, '3D'), this.status.el);
    this.ctl = new OrbitControls(this.cam, this.renderer.domElement);
    this.ctl.enableDamping = false;
    this.ctl.addEventListener('change', () => this.draw());
    new ResizeObserver(() => this.resize()).observe(this.host);
    on(['sheets', 'states', 'tree', 'project'], () => { this.rebuild(); });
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
          m.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: col })));
          this.content.add(m);
        } else if (o.type === 'rebar') {
          const mat = new THREE.MeshStandardMaterial({ color: col, metalness: 0.2, roughness: 0.6 });
          for (const c of rebarCopies(o)) for (let i = 1; i < c.length; i++) {
            const a = new THREE.Vector3(...c[i - 1]), b = new THREE.Vector3(...c[i]); const len = a.distanceTo(b); if (len < 0.01) continue;
            const m = new THREE.Mesh(new THREE.CylinderGeometry(o.dia / 2, o.dia / 2, len, 8), mat);
            m.position.copy(a).add(b).multiplyScalar(0.5);
            m.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
            this.content.add(m);
          }
        } else {
          const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...o.a), new THREE.Vector3(...o.b)]);
          this.content.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: col })));
        }
      }
    }
    if (this.needFit && this.content.children.length && this.host.clientWidth > 4) { this.needFit = false; this.fit(); } else this.draw();
  }
}
