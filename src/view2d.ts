import { h, makeTip, toast } from './dom';
import { paintAnnotations, paintSectionMarker, paintSectionView, type Pen, type Style } from './draw';
import { extendLine, offsetObj, segsOf, trimLine, distToPoly, type Seg } from './edit2d';
import { arcPoints, bounds, describe, distSeg, prims, secFrame, xformObj, xfMove, xfRot, type Prim, type P2, type ViewKind } from './geom';
import { computeSection, type SecGeom } from './section';
import { StatusBar } from './statusbar';
import {
  annotationScale, canEdit, displayed, editRed, emit, fmtNum, isSel, newObjId, on, redId, S, selObjs, setSels, transact, UNIT_F, type Sel, type Tool,
} from './store';
import type { Obj, SectionObj, SheetState, V3 } from './types';

export const STATE_COLOR: Record<SheetState, string> = { grey: '#9aa3ad', yellow: '#f2c230', red: '#ff5a4f' };
type Layer = { id: string; state: SheetState; ps: Prim[]; objs: Obj[] };
type Cur = { raw: P2; pt: P2; snap: string | null; ray: number | null };
const SNAP_PX = 12;
const DRAW_TOOLS: Tool[] = ['line', 'polyline', 'rect', 'circle', 'arc', 'section'];
const XF_TOOLS: Tool[] = ['move', 'copy', 'rotate'];
const PROMPTS: Record<string, string[]> = {
  line: ['Line: first point', 'Line: next point (Esc to end)'],
  polyline: ['Polyline: first point', 'Polyline: next point (Enter / right-click to finish)'],
  rect: ['Rectangle: first corner', 'Rectangle: opposite corner'],
  circle: ['Circle: center', 'Circle: radius point'],
  arc: ['Arc: center', 'Arc: start point', 'Arc: end angle'],
  section: ['Section: first point of the cut line', 'Section: second point', 'Section: click the viewing side (sets depth)'],
  move: ['Move: select objects, Enter to continue', 'Move: base point', 'Move: target point'],
  copy: ['Copy: select objects, Enter to continue', 'Copy: base point', 'Copy: target point (Esc to end)'],
  rotate: ['Rotate: select objects, Enter to continue', 'Rotate: center', 'Rotate: reference direction', 'Rotate: new direction'],
  offset: ['Offset: pick an object', 'Offset: click the side (or type distance)'],
  trim: ['Trim: click the part of a line to remove'],
  extend: ['Extend: click near the end of a line'],
  select: ['Select'],
};

export class View2D {
  el = h('div', { class: 'view' });
  canvas = h('canvas');
  ctx = this.canvas.getContext('2d')!;
  status: StatusBar;
  s = 0.15; ox = 0; oy = 0; w = 0; hgt = 0; dpr = 1;
  private needFit = true; private layers: Layer[] | null = null; private geoms = new Map<string, SecGeom>(); private raf = 0;
  private cur: Cur | null = null;
  private pts: P2[] = [];
  private phase: 'pick' | 'run' = 'run';
  private target: Sel | null = null;
  private lastTool: Tool = 'select';
  private hover = false;
  private hov: Sel | null = null;
  private tip!: ReturnType<typeof makeTip>;
  private ptrs = new Map<number, { x: number; y: number }>();
  private down: { x: number; y: number; button: number; shift: boolean; mode: 'pan' | 'box' | 'frame' | 'click'; hit: ReturnType<View2D['pick']> } | null = null;
  private moved = 0; private pinch = 0;
  private box: { x0: number; y0: number; x1: number; y1: number } | null = null;
  private dragPlace: { id: string; p: P2 } | null = null;
  private dyn = h('div', { class: 'dyn' });
  private dynL = h('input', { type: 'text', placeholder: 'Length', inputmode: 'decimal' });
  private dynA = h('input', { type: 'text', placeholder: 'Angle°', inputmode: 'decimal' });
  private dynLl = h('label', {}); private dynAl = h('label', {});

  constructor(public kind: ViewKind) {
    this.status = new StatusBar(kind);
    const tag = h('div', { class: 'vtag' }, 'Plan');
    this.dynLl.append('L ', this.dynL); this.dynAl.append('∠ ', this.dynA);
    this.dyn.append(this.dynLl, this.dynAl); this.dyn.style.display = 'none';
    this.el.append(this.canvas, tag, this.dyn, this.status.el);
    this.tip = makeTip(this.el);
    new ResizeObserver(() => this.resize()).observe(this.el);
    on(['sheets', 'states', 'tree', 'project'], () => { this.layers = null; this.geoms.clear(); this.draw(); });
    on('selection', () => this.draw());
    on('ui', () => { this.toolChanged(); this.draw(); });
    this.bind();
  }

  // ---------- toạ độ ----------
  toS = (u: number, v: number): P2 => [this.ox + u * this.s, this.oy - v * this.s];
  toW = (x: number, y: number): P2 => [(x - this.ox) / this.s, (this.oy - y) / this.s];

  private getLayers(): Layer[] {
    return (this.layers ??= displayed().map((d) => ({ id: d.id, state: d.state, ps: prims(d.sheet.objects), objs: d.sheet.objects })));
  }
  private sections(): { sec: SectionObj; sheetId: string; state: SheetState }[] {
    const out: { sec: SectionObj; sheetId: string; state: SheetState }[] = [];
    for (const l of this.getLayers()) for (const o of l.objs) if (o.type === 'section') out.push({ sec: o, sheetId: l.id, state: l.state });
    return out;
  }
  private geomOf(sec: SectionObj): SecGeom {
    const key = sec.id + JSON.stringify([sec.p1, sec.p2, sec.side, sec.depth, sec.z0, sec.z1]);
    let g = this.geoms.get(key);
    if (!g) { g = computeSection(sec, this.getLayers().map((l) => ({ sheetId: l.id, state: l.state, objs: l.objs }))); this.geoms.set(key, g); }
    return g;
  }
  private colorOfSheet = (id: string) => STATE_COLOR[this.getLayers().find((l) => l.id === id)?.state ?? 'grey'];

  fit() {
    const bb = bounds(this.getLayers().flatMap((l) => l.ps));
    const W = this.w || 600, H = this.hgt || 400;
    if (!bb) { this.s = 0.1; this.ox = W / 2; this.oy = H / 2; return this.draw(); }
    const bw = Math.max(bb[2] - bb[0], 200), bh = Math.max(bb[3] - bb[1], 200);
    this.s = Math.min((W - 90) / bw, (H - 110) / bh);
    this.ox = W / 2 - ((bb[0] + bb[2]) / 2) * this.s; this.oy = H / 2 + ((bb[1] + bb[3]) / 2) * this.s;
    this.draw();
  }
  private resize() {
    const r = this.el.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return;
    const st = this.status.el.getBoundingClientRect().height;
    this.w = r.width; this.hgt = Math.max(10, r.height - st); this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.w * this.dpr); this.canvas.height = Math.round(this.hgt * this.dpr);
    this.canvas.style.width = this.w + 'px'; this.canvas.style.height = this.hgt + 'px';
    if (this.needFit) { this.needFit = false; this.fit(); } else this.draw();
  }

  // ---------- công cụ: trạng thái ----------
  get drawing() { return this.pts.length > 0 || this.target !== null; }
  private tool = () => S.ui.tool;
  private prompt() {
    const t = this.tool(); const arr = PROMPTS[t] ?? [t];
    let i = this.pts.length;
    if (XF_TOOLS.includes(t)) i = this.phase === 'pick' ? 0 : this.pts.length + 1;
    else if (t === 'offset') i = this.target ? 1 : 0;
    const text = arr[Math.min(i, arr.length - 1)];
    if (S.ui.command !== text) { S.ui.command = text; emit('ui'); }
  }
  private toolChanged() {
    const t = this.tool();
    if (t === this.lastTool) return;
    this.lastTool = t; this.pts = []; this.target = null; this.hideDyn(); this.box = null;
    this.phase = XF_TOOLS.includes(t) && S.sels.length === 0 ? 'pick' : 'run';
    this.canvas.style.cursor = t === 'select' ? 'default' : 'crosshair';
    if (t === 'trim' || t === 'extend') this.phase = 'run';
    queueMicrotask(() => this.prompt());
  }
  cancel() {
    if (this.pts.length || this.target) { this.pts = []; this.target = null; this.hideDyn(); this.prompt(); this.draw(); return true; }
    return false;
  }
  /** Điểm gốc để khóa góc / thước (ortho, angle snap). */
  private get base(): P2 | null {
    const t = this.tool(), p = this.pts;
    if (t === 'line' || t === 'polyline') return p.length ? p[p.length - 1] : null;
    if (t === 'rect' || t === 'circle' || t === 'arc' || t === 'rotate' || t === 'move' || t === 'copy') return p.length ? p[0] : null;
    if (t === 'section') return p.length === 1 ? p[0] : null;
    return null;
  }

  // ---------- snap ----------
  private gridStep(): number {
    const target = 40 / this.s; const p = Math.pow(10, Math.floor(Math.log10(target)));
    return [1, 2, 5, 10].map((m) => m * p).find((v) => v >= target) ?? p * 10;
  }
  private compute(raw: P2, x: number, y: number): Cur {
    const res: Cur = { raw, pt: raw, snap: null, ray: null };
    const b = this.base;
    if (b && (S.ui.ortho || S.ui.polar)) {
      const angs = S.ui.ortho ? [0, 90, 180, 270] : [S.ui.angle, S.ui.angle + 180];
      const a = Math.atan2(raw[1] - b[1], raw[0] - b[0]) * 180 / Math.PI;
      let best = angs[0], bd = 1e9;
      for (const c of angs) { const d = Math.abs((((a - c) % 360) + 540) % 360 - 180); if (d < bd) { bd = d; best = c; } }
      const rad = best * Math.PI / 180, dx = Math.cos(rad), dy = Math.sin(rad);
      let L = Math.max(0, (raw[0] - b[0]) * dx + (raw[1] - b[1]) * dy);
      if (S.ui.snap) L = Math.round(L / this.gridStep()) * this.gridStep();
      res.pt = [b[0] + L * dx, b[1] + L * dy]; res.ray = ((best % 360) + 360) % 360; res.snap = 'ang';
      return res;
    }
    if (S.ui.snap) {
      let bestD = SNAP_PX, bp: P2 | null = null, bk = '';
      const test = (p: P2, k: string) => { const [sx, sy] = this.toS(p[0], p[1]); const d = Math.hypot(sx - x, sy - y); if (d < bestD) { bestD = d; bp = p; bk = k; } };
      for (const l of this.getLayers()) for (const pr of l.ps) {
        if (pr.cls === 'secview' || pr.cls === 'secbox') continue;
        const n = pr.pts.length;
        for (let i = 0; i < n; i++) {
          test(pr.pts[i], 'end');
          const j = i + 1 < n ? i + 1 : pr.closed ? 0 : -1;
          if (j >= 0) test([(pr.pts[i][0] + pr.pts[j][0]) / 2, (pr.pts[i][1] + pr.pts[j][1]) / 2], 'mid');
        }
        for (const sp of pr.snaps ?? []) test(sp, 'cen');
      }
      if (bp) { res.pt = bp; res.snap = bk; return res; }
      const g = this.gridStep(); res.pt = [Math.round(raw[0] / g) * g, Math.round(raw[1] / g) * g]; res.snap = 'grid';
    }
    return res;
  }

  // ---------- chọn ----------
  private pick(x: number, y: number): { sel: Sel; prim: Prim } | null {
    const [u, v] = this.toW(x, y); const tol = 7 / this.s;
    for (const l of [...this.getLayers()].reverse()) {
      for (const p of [...l.ps].reverse()) {
        const n = p.pts.length;
        for (let i = 0; i + 1 < n + (p.closed ? 1 : 0); i++) {
          const a = p.pts[i], b = p.pts[(i + 1) % n];
          if (distSeg(u, v, a[0], a[1], b[0], b[1]) <= tol) return { sel: { sheetId: l.id, objId: p.obj.id }, prim: p };
        }
      }
    }
    return null;
  }
  private boxSelect(b: { x0: number; y0: number; x1: number; y1: number }, shift: boolean) {
    const crossing = b.x1 < b.x0;
    const [ua, va] = this.toW(b.x0, b.y0), [ub, vb] = this.toW(b.x1, b.y1);
    const x0 = Math.min(ua, ub), x1 = Math.max(ua, ub), y0 = Math.min(va, vb), y1 = Math.max(va, vb);
    const inside = (p: P2) => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1;
    const hitSeg = (a: P2, c: P2) => {
      if (inside(a) || inside(c)) return true;
      const edges: Seg[] = [[[x0, y0], [x1, y0]], [[x1, y0], [x1, y1]], [[x1, y1], [x0, y1]], [[x0, y1], [x0, y0]]];
      return edges.some(([p, q]) => {
        const d1: P2 = [c[0] - a[0], c[1] - a[1]], d2: P2 = [q[0] - p[0], q[1] - p[1]], den = d1[0] * d2[1] - d1[1] * d2[0];
        if (Math.abs(den) < 1e-12) return false;
        const t = ((p[0] - a[0]) * d2[1] - (p[1] - a[1]) * d2[0]) / den, u = ((p[0] - a[0]) * d1[1] - (p[1] - a[1]) * d1[0]) / den;
        return t >= 0 && t <= 1 && u >= 0 && u <= 1;
      });
    };
    const found = new Map<string, Sel>();
    for (const l of this.getLayers()) {
      const byObj = new Map<string, Prim[]>();
      for (const p of l.ps) { if (p.cls === 'secbox' || p.cls === 'secview') continue; (byObj.get(p.obj.id) ?? byObj.set(p.obj.id, []).get(p.obj.id)!).push(p); }
      for (const [id, ps] of byObj) {
        const ok = crossing
          ? ps.some((p) => segsOf(p.pts, p.closed).some(([a, c]) => hitSeg(a, c)) || p.pts.some(inside))
          : ps.every((p) => p.pts.every(inside));
        if (ok) found.set(l.id + '/' + id, { sheetId: l.id, objId: id });
      }
    }
    const list = shift ? [...S.sels] : [];
    for (const f of found.values()) if (!list.some((x) => x.sheetId === f.sheetId && x.objId === f.objId)) list.push(f);
    setSels(list);
  }

  // ---------- tạo / sửa đối tượng ----------
  private newId(prefix: string, sheetId: string) { return newObjId(S.sheets[sheetId], prefix); }
  private add(objs: (id: string) => Obj[], prefix: string): boolean {
    const rid = redId();
    if (!rid) { toast('Set a sheet to RED (create + edit) in the sheet panel first'); return false; }
    return editRed((list) => { for (const o of objs(prefix)) { list.push(o); } });
  }
  private zRange(): [number, number] {
    let lo = Infinity, hi = -Infinity;
    for (const l of this.getLayers()) for (const o of l.objs) {
      if (o.type === 'concrete') { lo = Math.min(lo, o.min[2]); hi = Math.max(hi, o.min[2] + o.size[2]); }
      else if (o.type === 'rebar') for (const p of o.points) { lo = Math.min(lo, p[2]); hi = Math.max(hi, p[2]); }
    }
    return lo === Infinity ? [0, 3000] : [Math.floor(lo - 200), Math.ceil(hi + 200)];
  }
  private nextSectionName(): string {
    const used = new Set(this.sections().map((s) => s.sec.name));
    for (let i = 0; i < 26; i++) { const n = String.fromCharCode(65 + i); if (!used.has(n)) return n; }
    return 'S' + (used.size + 1);
  }
  private createSection(p1: P2, p2: P2, side: 1 | -1, depth: number) {
    const [z0, z1] = this.zRange();
    const bb = bounds(this.getLayers().flatMap((l) => l.ps));
    const H = z1 - z0, ann = annotationScale();
    const place: P2 = bb ? [bb[0], bb[1] - H - 14 * ann] : [0, -H - 14 * ann];
    const name = this.nextSectionName();
    const ok = this.add((pfx) => [{ id: this.newId(pfx, redId()!), type: 'section', name, p1, p2, side, depth, z0, z1, place }], 'sec');
    if (ok) toast(`Section ${name} created — its view is placed below the model in the plan`);
  }
  private createObjs(t: Tool, pts: P2[], pt: P2): boolean {
    const v3 = (p: P2): V3 => [p[0], p[1], 0];
    const rid = redId(); if (!rid) { toast('Set a sheet to RED (create + edit) in the sheet panel first'); return false; }
    const id = (p: string) => this.newId(p, rid);
    if (t === 'line') return this.add(() => [{ id: id('ln'), type: 'line', a: v3(pts[0]), b: v3(pt) }], 'ln');
    if (t === 'polyline') return this.add(() => [{ id: id('pl'), type: 'poly', pts: [...pts, pt].map(v3), closed: false }], 'pl');
    if (t === 'rect') {
      const [a, b] = [pts[0], pt]; if (Math.abs(a[0] - b[0]) < 0.5 || Math.abs(a[1] - b[1]) < 0.5) return false;
      return this.add(() => [{ id: id('rc'), type: 'poly', pts: [[a[0], a[1], 0], [b[0], a[1], 0], [b[0], b[1], 0], [a[0], b[1], 0]], closed: true }], 'rc');
    }
    if (t === 'circle') { const r = Math.hypot(pt[0] - pts[0][0], pt[1] - pts[0][1]); return r > 0.5 && this.add(() => [{ id: id('ci'), type: 'circle', c: v3(pts[0]), r }], 'ci'); }
    return false;
  }
  private polylineFinish() {
    if (this.tool() !== 'polyline' || this.pts.length < 2) { this.cancel(); return; }
    const pts = this.pts, closed = pts.length > 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-6;
    const rid = redId(); if (!rid) return void toast('Set a sheet to RED first');
    const list = closed ? pts.slice(0, -1) : pts;
    if (this.add(() => [{ id: this.newId('pl', rid), type: 'poly', pts: list.map((p) => [p[0], p[1], 0] as V3), closed }], 'pl')) { this.pts = []; this.prompt(); }
    this.draw();
  }
  private applyXf(xf: ReturnType<typeof xfMove>, copy: boolean): boolean {
    const sel = selObjs().filter((x) => canEdit(x.sheetId));
    if (!sel.length) { toast('Selected objects are not in a yellow/red sheet'); return false; }
    let skipped = 0;
    const ok = transact(sel.map((x) => x.sheetId), () => {
      const created: Sel[] = [];
      for (const x of sel) {
        const t = xformObj(x.obj, xf); if (!t) { skipped++; continue; }
        const sh = S.sheets[x.sheetId];
        if (copy) {
          t.id = newObjId(sh, 'cp');
          if (t.type === 'section') t.name = this.nextSectionName();
          sh.objects.push(t); created.push({ sheetId: x.sheetId, objId: t.id });
        } else sh.objects[sh.objects.findIndex((o) => o.id === x.obj.id)] = t;
      }
      if (copy && created.length) S.sels = created;
    });
    if (skipped) toast('Concrete boxes only rotate in 90° steps (skipped ' + skipped + ')');
    if (ok && copy) emit('selection');
    return ok;
  }
  private cutters(exclude: Obj): Seg[] {
    const out: Seg[] = [];
    for (const l of this.getLayers()) for (const p of l.ps) if ((p.cls === 'concrete' || p.cls === 'line') && p.obj !== exclude && p.obj.id !== exclude.id) out.push(...segsOf(p.pts, p.closed));
    return out;
  }
  private offsetDist(o: Obj, cursor: P2): number {
    if (o.type === 'circle' || o.type === 'arc') return Math.abs(Math.hypot(cursor[0] - o.c[0], cursor[1] - o.c[1]) - o.r);
    const pr = prims([o])[0]; return distToPoly(cursor, pr.pts, pr.closed).d;
  }

  // ---------- click ----------
  private click(pt: P2, x: number, y: number, button: number, shift: boolean) {
    const t = this.tool();
    if (button === 2) { if (t === 'polyline') this.polylineFinish(); else if (!this.cancel() && t !== 'select') { /* giữ công cụ */ } return; }
    if (t === 'select' || (XF_TOOLS.includes(t) && this.phase === 'pick')) {
      const h2 = this.pick(x, y);
      if (!h2) { if (!shift) setSels([]); }
      else if (shift) setSels(isSel(h2.sel.sheetId, h2.sel.objId) ? S.sels.filter((q) => !(q.sheetId === h2.sel.sheetId && q.objId === h2.sel.objId)) : [...S.sels, h2.sel]);
      else setSels([h2.sel]);
      return;
    }
    const c = this.cur ?? this.compute(this.toW(x, y), x, y); pt = c.pt;
    if (DRAW_TOOLS.includes(t)) {
      if (!redId()) return void toast('Set a sheet to RED (create + edit) in the sheet panel first');
      if (t === 'line') { if (!this.pts.length) this.pts = [pt]; else if (this.dist(this.pts[0], pt) > 0.5 && this.createObjs('line', this.pts, pt)) this.pts = [pt]; }
      else if (t === 'polyline') {
        if (!this.pts.length) this.pts = [pt];
        else if (this.dist(this.pts[this.pts.length - 1], pt) > 0.5) { this.pts.push(pt); if (this.pts.length > 2 && this.dist(this.pts[0], pt) < 1e-6) this.polylineFinish(); }
      } else if (t === 'rect' || t === 'circle') { if (!this.pts.length) this.pts = [pt]; else if (this.createObjs(t, this.pts, pt)) this.pts = []; }
      else if (t === 'arc') {
        if (this.pts.length === 0) this.pts = [pt];
        else if (this.pts.length === 1) { if (this.dist(this.pts[0], pt) > 0.5) this.pts.push(pt); }
        else this.finishArc(this.angleOf(this.pts[0], pt));
      } else if (t === 'section') {
        if (this.pts.length < 2) { if (!this.pts.length || this.dist(this.pts[0], pt) > 0.5) this.pts.push(pt); }
        else this.finishSection(pt);
      }
    } else if (t === 'move' || t === 'copy') {
      if (!this.pts.length) this.pts = [pt];
      else { const d = this.pts.length ? [pt[0] - this.pts[0][0], pt[1] - this.pts[0][1], 0] as V3 : [0, 0, 0] as V3; if (this.applyXf(xfMove(d), t === 'copy') && t === 'move') this.pts = []; }
    } else if (t === 'rotate') {
      if (this.pts.length === 0) this.pts = [pt];
      else if (this.pts.length === 1) { if (this.dist(this.pts[0], pt) > 0.5) this.pts.push(pt); }
      else { const a = this.angleOf(this.pts[0], pt) - this.angleOf(this.pts[0], this.pts[1]); if (this.applyXf(xfRot(this.pts[0], a), false)) this.pts = []; }
    } else if (t === 'offset') {
      if (!this.target) {
        const h2 = this.pick(x, y);
        if (!h2 || !['line', 'poly', 'circle', 'arc'].includes(h2.sel.sheetId && h2.prim.obj.type)) return void toast('Pick a line, polyline, rectangle, circle or arc');
        if (!canEdit(h2.sel.sheetId)) return void toast('That object is in a grey sheet. Set its sheet to yellow/red first.');
        this.target = h2.sel;
      } else this.commitOffset(this.offsetDist(this.targetObj()!, pt), pt);
    } else if (t === 'trim' || t === 'extend') this.trimExtend(t, x, y, pt);
    this.prompt(); this.draw();
  }
  private dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  private angleOf = (c: P2, p: P2) => (Math.atan2(p[1] - c[1], p[0] - c[0]) * 180) / Math.PI;
  private finishArc(a1: number) {
    const c = this.pts[0], s = this.pts[1], r = this.dist(c, s), a0 = this.angleOf(c, s);
    const rid = redId(); if (!rid) return;
    if (this.add(() => [{ id: this.newId('ar', rid), type: 'arc', c: [c[0], c[1], 0], r, a0, a1 }], 'ar')) this.pts = [];
  }
  private finishSection(pt: P2) {
    const [p1, p2] = this.pts; const f = secFrame({ p1, p2, side: 1 } as SectionObj);
    const n: P2 = [-f.u[1], f.u[0]], d = (pt[0] - p1[0]) * n[0] + (pt[1] - p1[1]) * n[1];
    if (Math.abs(d) < 10) return void toast('Click farther from the cut line to set the viewing depth');
    this.createSection(p1, p2, d >= 0 ? 1 : -1, Math.round(Math.abs(d)));
    this.pts = [];
  }
  private targetObj(): Obj | null { return this.target ? S.sheets[this.target.sheetId]?.objects.find((o) => o.id === this.target!.objId) ?? null : null; }
  private commitOffset(dist: number, cursor: P2) {
    const o = this.targetObj(), t = this.target; if (!o || !t || dist < 0.5) return;
    const r = offsetObj(o, cursor, dist); if (!r) return void toast('Cannot offset that way');
    transact([t.sheetId], () => { r.id = newObjId(S.sheets[t.sheetId], 'of'); S.sheets[t.sheetId].objects.push(r); });
  }
  private trimExtend(t: Tool, x: number, y: number, pt: P2) {
    const h2 = this.pick(x, y); const click = this.toW(x, y); void pt;
    if (!h2) return;
    const o = S.sheets[h2.sel.sheetId]?.objects.find((q) => q.id === h2.sel.objId);
    if (!o || o.type !== 'line') return void toast('Trim / Extend work on lines');
    if (!canEdit(h2.sel.sheetId)) return void toast('That line is in a grey sheet. Set its sheet to yellow/red first.');
    const cuts = this.cutters(o);
    if (t === 'trim') {
      const r = trimLine(o, click, cuts); if (!r) return void toast('No cutting edge crosses this line');
      transact([h2.sel.sheetId], () => {
        const sh = S.sheets[h2.sel.sheetId]; const i = sh.objects.findIndex((q) => q.id === o.id); sh.objects.splice(i, 1);
        r.keep.forEach(([a, b]) => sh.objects.push({ id: newObjId(sh, 'ln'), type: 'line', a, b }));
      });
      setSels([]);
    } else {
      const r = extendLine(o, click, cuts); if (!r) return void toast('No edge to extend to');
      transact([h2.sel.sheetId], () => { const sh = S.sheets[h2.sel.sheetId]; sh.objects[sh.objects.findIndex((q) => q.id === o.id)] = r; });
    }
  }

  // ---------- dynamic input ----------
  private dynSpec(): { l?: string; a?: string } | null {
    const t = this.tool(), n = this.pts.length;
    if (t === 'line' || t === 'polyline') return n ? { l: 'Length', a: 'Angle' } : null;
    if (t === 'rect') return n ? { l: 'Width', a: 'Height' } : null;
    if (t === 'circle') return n ? { l: 'Radius' } : null;
    if (t === 'arc') return n === 1 ? { l: 'Radius', a: 'Angle' } : n === 2 ? { a: 'End angle' } : null;
    if (t === 'section') return n === 1 ? { l: 'Length', a: 'Angle' } : n === 2 ? { l: 'Depth' } : null;
    if (t === 'move' || t === 'copy') return n ? { l: 'Distance', a: 'Angle' } : null;
    if (t === 'rotate') return n ? { a: 'Rotation' } : null;
    if (t === 'offset') return this.target ? { l: 'Distance' } : null;
    return null;
  }
  private hideDyn() { this.dyn.style.display = 'none'; this.dynL.value = ''; this.dynA.value = ''; }
  private showDyn(first: string) {
    const sp = this.dynSpec(); if (!sp) return;
    this.dynLl.style.display = sp.l ? '' : 'none'; this.dynAl.style.display = sp.a ? '' : 'none';
    this.dynL.placeholder = sp.l ?? ''; this.dynA.placeholder = sp.a ?? '';
    const cp = this.cur ? this.toS(this.cur.pt[0], this.cur.pt[1]) : [this.w / 2, this.hgt / 2];
    this.dyn.style.display = 'flex'; this.dyn.style.left = Math.min(cp[0] + 18, this.w - 190) + 'px'; this.dyn.style.top = cp[1] + 18 + 'px';
    const inp = sp.l ? this.dynL : this.dynA; inp.value = first; inp.focus();
  }
  private commitDyn() {
    const t = this.tool(), f = UNIT_F[S.ui.units];
    const num = (el: HTMLInputElement) => (el.value.trim() ? parseFloat(el.value.replace(',', '.')) : NaN);
    const Lv = num(this.dynL), Av = num(this.dynA);
    const b = this.base ?? this.pts[0];
    const cur = this.cur?.pt ?? b;
    const curL = b ? this.dist(b, cur) : 0, curA = b ? this.angleOf(b, cur) : 0;
    const L = isNaN(Lv) ? curL : Lv * f, A = isNaN(Av) ? curA : Av, rad = (A * Math.PI) / 180;
    const polar = (): P2 => [b[0] + L * Math.cos(rad), b[1] + L * Math.sin(rad)];
    if (t === 'line' || t === 'polyline') { if (!(L > 0)) return; const pt = polar(); if (t === 'line') { if (this.createObjs('line', this.pts, pt)) this.pts = [pt]; } else this.pts.push(pt); }
    else if (t === 'rect') { const w = isNaN(Lv) ? Math.abs(cur[0] - b[0]) : Lv * f, hh = isNaN(Av) ? Math.abs(cur[1] - b[1]) : Av * f; const sx = cur[0] >= b[0] ? 1 : -1, sy = cur[1] >= b[1] ? 1 : -1; if (this.createObjs('rect', this.pts, [b[0] + sx * w, b[1] + sy * hh])) this.pts = []; }
    else if (t === 'circle') { if (L > 0 && this.createObjs('circle', this.pts, [b[0] + L, b[1]])) this.pts = []; }
    else if (t === 'arc') { if (this.pts.length === 1) { if (L > 0) this.pts.push(polar()); } else this.finishArc(isNaN(Av) ? curA : Av); }
    else if (t === 'section') { if (this.pts.length === 1) { if (L > 0) this.pts.push(polar()); } else if (L > 0) { const [p1, p2] = this.pts; const f2 = secFrame({ p1, p2, side: 1 } as SectionObj); const n: P2 = [-f2.u[1], f2.u[0]]; const sd = this.cur && (this.cur.pt[0] - p1[0]) * n[0] + (this.cur.pt[1] - p1[1]) * n[1] < 0 ? -1 : 1; this.createSection(p1, p2, sd, Math.round(L)); this.pts = []; } }
    else if (t === 'move' || t === 'copy') { if (L > 0 && this.applyXf(xfMove([L * Math.cos(rad), L * Math.sin(rad), 0]), t === 'copy') && t === 'move') this.pts = []; }
    else if (t === 'rotate') { if (!isNaN(Av) && this.applyXf(xfRot(this.pts[0], Av), false)) this.pts = []; }
    else if (t === 'offset') { if (L > 0) this.commitOffset(L, cur); }
    this.hideDyn(); this.prompt(); this.draw();
  }

  // ---------- sự kiện ----------
  private bind() {
    const c = this.canvas;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerenter', () => (this.hover = true));
    c.addEventListener('pointerleave', () => { this.hover = false; this.setHover(null, 0, 0); if (this.ptrs.size === 0) { this.cur = null; this.status.setCursor(null, null, null, null); this.draw(); } });
    c.addEventListener('wheel', (e) => { e.preventDefault(); const r = c.getBoundingClientRect(); this.zoomAt(e.clientX - r.left, e.clientY - r.top, Math.pow(1.0015, -e.deltaY)); }, { passive: false });
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      this.ptrs.set(e.pointerId, { x, y }); this.moved = 0;
      if (this.ptrs.size === 2) { const [a, b] = [...this.ptrs.values()]; this.pinch = Math.hypot(a.x - b.x, a.y - b.y); }
      const t = this.tool(), selectLike = t === 'select' || (XF_TOOLS.includes(t) && this.phase === 'pick');
      let mode: 'pan' | 'box' | 'frame' | 'click' = 'click'; let hit: ReturnType<View2D['pick']> = null;
      if (e.button === 1 || e.button === 2 || e.pointerType === 'touch') mode = 'pan';
      else if (e.button === 0 && selectLike) {
        hit = this.pick(x, y);
        mode = hit && hit.prim.cls === 'secview' && t === 'select' && canEdit(hit.sel.sheetId) ? 'frame' : 'box';
        if (mode === 'box' && hit) mode = 'click'; // bấm lên đối tượng = chọn, không kéo khung
      }
      this.down = { x, y, button: e.button, shift: e.shiftKey, mode, hit };
      e.preventDefault();
    });
    c.addEventListener('pointermove', (e) => {
      const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      const prev = this.ptrs.get(e.pointerId);
      if (prev && this.down) {
        const dx = x - prev.x, dy = y - prev.y; this.moved += Math.abs(dx) + Math.abs(dy);
        if (this.ptrs.size === 2) {
          this.ptrs.set(e.pointerId, { x, y });
          const [a, b] = [...this.ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (this.pinch > 0) this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / this.pinch);
          this.pinch = d; this.ox += dx / 2; this.oy += dy / 2; this.draw(); return;
        }
        this.ptrs.set(e.pointerId, { x, y });
        if (this.moved > 4) {
          if (this.down.mode === 'pan') { this.ox += dx; this.oy += dy; this.draw(); return; }
          if (this.down.mode === 'box') { this.box = { x0: this.down.x, y0: this.down.y, x1: x, y1: y }; this.draw(); return; }
          if (this.down.mode === 'frame' && this.down.hit) {
            const o = this.down.hit.prim.obj as SectionObj; const [u0, v0] = this.toW(this.down.x, this.down.y), [u1, v1] = this.toW(x, y);
            this.dragPlace = { id: o.id, p: [o.place[0] + u1 - u0, o.place[1] + v1 - v0] }; this.draw(); return;
          }
        }
      }
      if (!prev && this.ptrs.size === 0) this.setHover(this.tool() === 'select' || this.phase === 'pick' ? this.pick(x, y)?.sel ?? null : null, x, y);
      const raw = this.toW(x, y); this.cur = this.compute(raw, x, y);
      const p = this.cur.pt, b = this.base; let ang: number | null = null, len: number | null = null;
      if (b) { len = this.dist(b, p); ang = (this.angleOf(b, p) + 360) % 360; }
      this.status.setCursor(p[0], p[1], ang, len);
      if (this.dyn.style.display !== 'none') { this.dyn.style.left = Math.min(x + 18, this.w - 190) + 'px'; this.dyn.style.top = y + 18 + 'px'; }
      this.draw();
    });
    const up = (e: PointerEvent) => {
      const had = this.ptrs.delete(e.pointerId); const d = this.down;
      if (this.ptrs.size < 2) this.pinch = 0;
      if (!had || !d || this.ptrs.size) return;
      this.down = null;
      const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (this.moved > 4) {
        if (d.mode === 'box' && this.box) { this.boxSelect(this.box, d.shift); this.box = null; }
        else if (d.mode === 'frame' && this.dragPlace) {
          const o = d.hit!.prim.obj as SectionObj, p = this.dragPlace.p, sid = d.hit!.sel.sheetId;
          transact([sid], () => { (S.sheets[sid].objects.find((q) => q.id === o.id) as SectionObj).place = [Math.round(p[0]), Math.round(p[1])]; });
          this.dragPlace = null; setSels([d.hit!.sel]);
        }
        this.draw(); return;
      }
      this.click(this.cur?.pt ?? this.toW(x, y), x, y, d.button, d.shift);
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', (e) => { this.ptrs.delete(e.pointerId); this.down = null; this.box = null; this.dragPlace = null; });
    c.addEventListener('dblclick', () => { if (this.tool() === 'polyline') return this.polylineFinish(); if (this.tool() === 'select') this.fit(); });
    window.addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement;
      if (t === this.dynL || t === this.dynA) {
        if (e.key === 'Tab') { e.preventDefault(); (t === this.dynL && this.dynAl.style.display !== 'none' ? this.dynA : this.dynL).focus(); }
        else if (e.key === 'Enter') { e.preventDefault(); this.commitDyn(); }
        else if (e.key === 'Escape') { e.stopPropagation(); this.cancel(); }
        return;
      }
      if (!this.hover && this.pts.length === 0) return;
      if (t.tagName === 'INPUT' || t.tagName === 'SELECT') return;
      if (e.key === 'Enter') {
        if (this.tool() === 'polyline') { e.preventDefault(); this.polylineFinish(); }
        else if (XF_TOOLS.includes(this.tool()) && this.phase === 'pick') { e.preventDefault(); if (S.sels.length) { this.phase = 'run'; this.pts = []; this.prompt(); this.draw(); } else toast('Select at least one object'); }
        return;
      }
      if (this.dynSpec() && /^[0-9.,]$/.test(e.key) && !e.ctrlKey && !e.metaKey) { e.preventDefault(); this.showDyn(e.key); }
    }, true);
  }
  private setHover(h2: Sel | null, x: number, y: number) {
    const same = h2?.sheetId === this.hov?.sheetId && h2?.objId === this.hov?.objId;
    if (h2) { const o = S.sheets[h2.sheetId]?.objects.find((q) => q.id === h2.objId); if (o) this.tip.show(describe(o, h2.sheetId), x, y); } else this.tip.hide();
    if (same) return;
    this.hov = h2; this.canvas.style.cursor = h2 ? 'pointer' : this.tool() === 'select' ? 'default' : 'crosshair'; this.draw();
  }
  private zoomAt(x: number, y: number, f: number) {
    const ns = Math.min(50, Math.max(0.002, this.s * f)); f = ns / this.s;
    this.ox = x - (x - this.ox) * f; this.oy = y - (y - this.oy) * f; this.s = ns; this.draw();
  }

  // ---------- vẽ ----------
  draw() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.paint(); }); }
  private pen(g: CanvasRenderingContext2D): Pen {
    const view = this, ann = annotationScale();
    const setStyle = (st: Style) => {
      g.strokeStyle = st.color; g.fillStyle = st.color; g.setLineDash(st.dash ? [6, 4] : []);
      g.lineWidth = typeof st.lw === 'number' ? Math.min(8, Math.max(1.4, st.lw * view.s)) : st.lw === 'thin' ? 1 : st.lw === 'norm' ? 1.5 : 2.6;
    };
    return {
      ann,
      poly(pts, closed, st) { setStyle(st); g.beginPath(); pts.forEach(([u, v], i) => { const [x, y] = view.toS(u, v); i ? g.lineTo(x, y) : g.moveTo(x, y); }); if (closed) g.closePath(); g.stroke(); g.setLineDash([]); },
      dot(c, r, filled, st) { setStyle(st); const [x, y] = view.toS(c[0], c[1]); g.beginPath(); g.arc(x, y, Math.max(2, r * view.s), 0, Math.PI * 2); filled ? g.fill() : g.stroke(); g.setLineDash([]); },
      fillPoly(pts, color, alpha) { g.fillStyle = color; g.globalAlpha = alpha; g.beginPath(); pts.forEach(([u, v], i) => { const [x, y] = view.toS(u, v); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.fill(); g.globalAlpha = 1; },
      text(p, t, o) {
        const px = (o.size ?? 2.5) * ann * view.s; if (px < 4) return;
        const [x, y] = view.toS(p[0], p[1]); g.save(); g.translate(x, y); if (o.rot) g.rotate(-Math.PI / 2);
        g.font = `${px}px system-ui, sans-serif`; g.fillStyle = o.color; g.textAlign = o.align ?? 'left'; g.textBaseline = o.base ?? 'bottom'; g.fillText(t, 0, 0); g.restore();
      },
    };
  }
  private paint() {
    if (!this.w) return;
    const g = this.ctx; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = '#14171c'; g.fillRect(0, 0, this.w, this.hgt);
    if (S.ui.grid) this.paintGrid(g);
    const pen = this.pen(g);
    for (const l of this.getLayers()) {
      const col = STATE_COLOR[l.state];
      for (const p of l.ps) {
        if (p.cls === 'section' || p.cls === 'secbox' || p.cls === 'secview') continue; // vẽ bởi ký hiệu section
        const sel = isSel(l.id, p.obj.id), hv = this.hov?.sheetId === l.id && this.hov.objId === p.obj.id;
        g.strokeStyle = sel ? '#4cc9f0' : hv ? '#ffffff' : col; g.globalAlpha = l.state === 'grey' && !hv ? 0.85 : 1;
        g.lineWidth = (sel ? 2.5 : p.cls === 'rebar' ? Math.min(6, Math.max(1.2, (p.dia ?? 8) * this.s)) : 1.3) + (hv ? 1.5 : 0);
        g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath();
        p.pts.forEach(([u, v], i) => { const [x, y] = this.toS(u, v); i ? g.lineTo(x, y) : g.moveTo(x, y); });
        if (p.closed) g.closePath();
        if (hv && p.closed) { g.fillStyle = 'rgba(255,255,255,.08)'; g.fill(); }
        g.stroke();
      }
      g.globalAlpha = 1;
      paintAnnotations(pen, l.objs.filter((o) => o.type !== 'section'), col);
    }
    // section: ký hiệu trên plan + khung view đặt trong plan
    for (const { sec, sheetId, state } of this.sections()) {
      const col = STATE_COLOR[state], selc = isSel(sheetId, sec.id) ? '#4cc9f0' : this.hov?.objId === sec.id ? '#ffffff' : col;
      const shown = this.dragPlace?.id === sec.id ? { ...sec, place: this.dragPlace.p } : sec;
      paintSectionMarker(pen, sec, selc);
      paintSectionView(pen, shown, this.geomOf(sec), this.colorOfSheet, selc);
    }
    this.paintOverlay(g, pen);
    if (this.box) {
      const b = this.box; g.setLineDash(b.x1 < b.x0 ? [5, 4] : []); g.strokeStyle = '#4cc9f0'; g.fillStyle = b.x1 < b.x0 ? 'rgba(61,242,150,.08)' : 'rgba(61,180,242,.1)';
      g.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); g.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); g.setLineDash([]);
    }
  }
  private paintGrid(g: CanvasRenderingContext2D) {
    const st = this.gridStep(), [u0, v1] = this.toW(0, 0), [u1, v0] = this.toW(this.w, this.hgt);
    g.lineWidth = 1;
    for (let k = 0; k < 2; k++) {
      const step = k ? st * 5 : st; g.strokeStyle = k ? 'rgba(255,255,255,.10)' : 'rgba(255,255,255,.04)'; g.beginPath();
      for (let u = Math.ceil(u0 / step) * step; u <= u1; u += step) { const x = Math.round(this.ox + u * this.s) + .5; g.moveTo(x, 0); g.lineTo(x, this.hgt); }
      for (let v = Math.ceil(v0 / step) * step; v <= v1; v += step) { const y = Math.round(this.oy - v * this.s) + .5; g.moveTo(0, y); g.lineTo(this.w, y); }
      g.stroke();
    }
    g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,90,79,.45)'; g.beginPath(); g.moveTo(0, this.oy); g.lineTo(this.w, this.oy); g.stroke();
    g.strokeStyle = 'rgba(80,220,120,.45)'; g.beginPath(); g.moveTo(this.ox, 0); g.lineTo(this.ox, this.hgt); g.stroke();
  }
  /** Xem trước thao tác đang làm (đường tạm, bóng đối tượng khi move/copy/rotate...). */
  private paintOverlay(g: CanvasRenderingContext2D, pen: Pen) {
    const c = this.cur; if (!c || this.ptrs.size > 1) return;
    const t = this.tool(), pt = c.pt, p = this.pts;
    const red = STATE_COLOR.red, st: Style = { color: red, lw: 'norm' }, ghost: Style = { color: '#6ee7b7', lw: 'norm', dash: true };
    const base = this.base;
    if (base && c.ray != null) {
      const [bx, by] = this.toS(base[0], base[1]), r = c.ray * Math.PI / 180, L = this.w + this.hgt;
      g.strokeStyle = 'rgba(110,231,183,.55)'; g.setLineDash([6, 5]); g.lineWidth = 1; g.beginPath();
      g.moveTo(bx - Math.cos(r) * L, by + Math.sin(r) * L); g.lineTo(bx + Math.cos(r) * L, by - Math.sin(r) * L); g.stroke(); g.setLineDash([]);
    }
    if (t === 'line' && p.length) pen.poly([p[0], pt], false, st);
    else if (t === 'polyline' && p.length) pen.poly([...p, pt], false, st);
    else if (t === 'rect' && p.length) pen.poly([p[0], [pt[0], p[0][1]], pt, [p[0][0], pt[1]]], true, st);
    else if (t === 'circle' && p.length) { pen.poly(arcPoints([p[0][0], p[0][1], 0], this.dist(p[0], pt), 0, 360).map((q) => [q[0], q[1]] as P2), true, st); pen.poly([p[0], pt], false, ghost); }
    else if (t === 'arc' && p.length) {
      if (p.length === 1) { pen.poly(arcPoints([p[0][0], p[0][1], 0], this.dist(p[0], pt), 0, 360).map((q) => [q[0], q[1]] as P2), true, ghost); pen.poly([p[0], pt], false, st); }
      else pen.poly(arcPoints([p[0][0], p[0][1], 0], this.dist(p[0], p[1]), this.angleOf(p[0], p[1]), this.angleOf(p[0], pt)).map((q) => [q[0], q[1]] as P2), false, st);
    } else if (t === 'section' && p.length) {
      if (p.length === 1) pen.poly([p[0], pt], false, { color: red, lw: 'thick' });
      else {
        const f = secFrame({ p1: p[0], p2: p[1], side: 1 } as SectionObj), n: P2 = [-f.u[1], f.u[0]], d = (pt[0] - p[0][0]) * n[0] + (pt[1] - p[0][1]) * n[1];
        const o = { id: '', type: 'section', name: '?', p1: p[0], p2: p[1], side: d >= 0 ? 1 : -1, depth: Math.abs(d), z0: 0, z1: 0, place: [0, 0] } as SectionObj;
        pen.poly([o.p1, o.p2], false, { color: red, lw: 'thick' });
        const fr = secFrame(o); pen.poly([o.p1, o.p2, [o.p2[0] + fr.w[0] * o.depth, o.p2[1] + fr.w[1] * o.depth], [o.p1[0] + fr.w[0] * o.depth, o.p1[1] + fr.w[1] * o.depth]], true, ghost);
      }
    } else if ((t === 'move' || t === 'copy') && p.length && this.phase === 'run') {
      this.paintGhost(pen, xfMove([pt[0] - p[0][0], pt[1] - p[0][1], 0]), ghost); pen.poly([p[0], pt], false, st);
    } else if (t === 'rotate' && this.phase === 'run' && p.length) {
      if (p.length === 1) pen.poly([p[0], pt], false, ghost);
      else { pen.poly([p[0], p[1]], false, ghost); pen.poly([p[0], pt], false, st); this.paintGhost(pen, xfRot(p[0], this.angleOf(p[0], pt) - this.angleOf(p[0], p[1])), ghost); }
    } else if (t === 'offset' && this.target) {
      const o = this.targetObj(); if (o) { const r = offsetObj(o, c.raw, this.offsetDist(o, c.raw)); if (r) for (const q of prims([r])) pen.poly(q.pts, q.closed, ghost); }
    }
    // dấu snap + con trỏ chữ thập
    const [x, y] = this.toS(pt[0], pt[1]);
    if (base) {
      const L = this.dist(base, pt), A = (this.angleOf(base, pt) + 360) % 360;
      g.font = '12px system-ui, sans-serif'; g.fillStyle = '#e8eaed'; g.textAlign = 'left'; g.textBaseline = 'top';
      g.fillText(`${fmtNum(L)}  ∠${A.toFixed(1)}°`, x + 14, y + 12);
    }
    g.strokeStyle = c.snap === 'end' ? '#7CFC00' : c.snap === 'mid' ? '#00e5ff' : c.snap === 'cen' ? '#ff9f1c' : '#e8eaed'; g.lineWidth = 1.4;
    if (c.snap === 'end') g.strokeRect(x - 5, y - 5, 10, 10);
    else if (c.snap === 'mid') { g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 6, y + 5); g.lineTo(x - 6, y + 5); g.closePath(); g.stroke(); }
    else if (c.snap === 'cen') { g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.stroke(); }
    g.beginPath(); g.moveTo(x - 9, y); g.lineTo(x + 9, y); g.moveTo(x, y - 9); g.lineTo(x, y + 9); g.stroke();
  }
  private paintGhost(pen: Pen, xf: ReturnType<typeof xfMove>, st: Style) {
    for (const { obj } of selObjs()) { const t = xformObj(obj, xf); if (t) for (const q of prims([t])) pen.poly(q.pts, q.closed, st); }
  }
}
