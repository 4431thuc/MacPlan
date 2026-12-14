import { h, makeTip, toast } from './dom';
import { bounds, describe, distSeg, prims, unproj, type Prim, type ViewKind } from './geom';
import { StatusBar } from './statusbar';
import { annotationScale, displayed, editRed, emit, fmtNum, newObjId, on, redId, S, UNIT_F } from './store';
import type { SheetState } from './types';

export const STATE_COLOR: Record<SheetState, string> = { grey: '#8d949c', yellow: '#f2c230', red: '#ff5a4f' };
type Layer = { id: string; state: SheetState; ps: Prim[]; objs: import('./types').Obj[] };
type P2 = [number, number];
const SNAP_PX = 12;

export class View2D {
  el = h('div', { class: 'view' });
  canvas = h('canvas');
  ctx = this.canvas.getContext('2d')!;
  status: StatusBar;
  s = 0.15; ox = 0; oy = 0; w = 0; hgt = 0; dpr = 1;
  private needFit = true; private layers: Layer[] | null = null; private raf = 0;
  private cur: { raw: P2; pt: P2; snap: string | null; ray: number | null } | null = null;
  private base: P2 | null = null;
  private hover = false;
  private hov: { sheetId: string; objId: string } | null = null;
  private tip!: ReturnType<typeof makeTip>;
  private ptrs = new Map<number, { x: number; y: number }>();
  private moved = 0; private panning = false; private pinch = 0;
  private dyn = h('div', { class: 'dyn' });
  private dynL = h('input', { type: 'text', placeholder: 'Length', inputmode: 'decimal' });
  private dynA = h('input', { type: 'text', placeholder: 'Angle°', inputmode: 'decimal' });

  constructor(public kind: ViewKind) {
    this.status = new StatusBar(kind);
    const tag = h('div', { class: 'vtag' }, kind === 'plan' ? 'Plan' : kind === 'secX' ? 'Section A (XZ)' : 'Section B (YZ)');
    this.dyn.append(h('label', {}, 'L ', this.dynL), h('label', {}, '∠ ', this.dynA)); this.dyn.style.display = 'none';
    this.el.append(this.canvas, tag, this.dyn, this.status.el);
    this.tip = makeTip(this.el);
    new ResizeObserver(() => this.resize()).observe(this.el);
    on(['sheets', 'states', 'tree', 'project'], () => { this.layers = null; this.draw(); });
    on(['ui', 'selection'], () => { if (S.ui.tool !== 'line') this.base = null; this.canvas.style.cursor = S.ui.tool === 'line' ? 'crosshair' : 'default'; this.draw(); });
    this.bind();
  }

  // ---------- hệ tọa độ ----------
  toS = (u: number, v: number): P2 => [this.ox + u * this.s, this.oy - v * this.s];
  toW = (x: number, y: number): P2 => [(x - this.ox) / this.s, (this.oy - y) / this.s];

  private getLayers(): Layer[] {
    return (this.layers ??= displayed().map((d) => ({ id: d.id, state: d.state, ps: prims(this.kind, d.sheet.objects), objs: d.sheet.objects })));
  }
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

  // ---------- snap ----------
  private gridStep(): number {
    const target = 40 / this.s; const p = Math.pow(10, Math.floor(Math.log10(target)));
    return [1, 2, 5, 10].map((m) => m * p).find((v) => v >= target) ?? p * 10;
  }
  private compute(raw: P2, x: number, y: number): NonNullable<View2D['cur']> {
    const res = { raw, pt: raw, snap: null as string | null, ray: null as number | null };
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
        const n = pr.pts.length;
        for (let i = 0; i < n; i++) {
          test(pr.pts[i], 'end');
          const j = i + 1 < n ? i + 1 : pr.closed ? 0 : -1;
          if (j >= 0) test([(pr.pts[i][0] + pr.pts[j][0]) / 2, (pr.pts[i][1] + pr.pts[j][1]) / 2], 'mid');
        }
      }
      if (bp) { res.pt = bp; res.snap = bk; return res; }
      const g = this.gridStep(); res.pt = [Math.round(raw[0] / g) * g, Math.round(raw[1] / g) * g]; res.snap = 'grid';
    }
    return res;
  }

  // ---------- thao tác ----------
  private pick(x: number, y: number) {
    const [u, v] = this.toW(x, y); const tol = 7 / this.s;
    for (const l of [...this.getLayers()].reverse()) {
      for (const p of l.ps) {
        const n = p.pts.length;
        for (let i = 0; i + 1 < n + (p.closed ? 1 : 0); i++) {
          const a = p.pts[i], b = p.pts[(i + 1) % n];
          if (distSeg(u, v, a[0], a[1], b[0], b[1]) <= tol) return { sheetId: l.id, objId: p.obj.id };
        }
      }
    }
    return null;
  }
  private setHover(h2: { sheetId: string; objId: string } | null, x: number, y: number) {
    const same = h2?.sheetId === this.hov?.sheetId && h2?.objId === this.hov?.objId;
    if (h2) {
      const o = S.sheets[h2.sheetId]?.objects.find((q) => q.id === h2.objId);
      if (o) this.tip.show(describe(o, h2.sheetId), x, y);
    } else this.tip.hide();
    if (same) return;
    this.hov = h2; this.canvas.style.cursor = h2 ? 'pointer' : S.ui.tool === 'line' ? 'crosshair' : 'default'; this.draw();
  }
  private addLine(a: P2, b: P2): boolean {
    const id = redId();
    if (!id) { toast('Set a sheet to RED (create + edit) in the sheet panel first'); return false; }
    editRed((objs) => objs.push({ id: newObjId(S.sheets[id], 'ln'), type: 'line', a: unproj(this.kind, a[0], a[1]), b: unproj(this.kind, b[0], b[1]) }));
    return true;
  }
  get drawing() { return this.base !== null; }
  cancel() { this.base = null; this.hideDyn(); this.draw(); }
  private hideDyn() { this.dyn.style.display = 'none'; this.dynL.value = ''; this.dynA.value = ''; }
  private click(x: number, y: number, button: number) {
    if (button === 2) { if (this.base) this.cancel(); return; }
    if (S.ui.tool === 'line') {
      const c = this.cur ?? this.compute(this.toW(x, y), x, y);
      if (!this.base) { if (!redId()) return void toast('Set a sheet to RED (create + edit) in the sheet panel first'); this.base = c.pt; }
      else if (Math.hypot(c.pt[0] - this.base[0], c.pt[1] - this.base[1]) > 0.5) { if (this.addLine(this.base, c.pt)) this.base = c.pt; }
      this.draw();
    } else { S.sel = this.pick(x, y); emit('selection'); }
  }
  private commitDyn() {
    if (!this.base) return;
    const f = UNIT_F[S.ui.units];
    const cur = this.cur?.pt ?? this.base;
    const curL = Math.hypot(cur[0] - this.base[0], cur[1] - this.base[1]);
    const curA = Math.atan2(cur[1] - this.base[1], cur[0] - this.base[0]) * 180 / Math.PI;
    const L = this.dynL.value.trim() ? parseFloat(this.dynL.value.replace(',', '.')) * f : curL;
    const A = (this.dynA.value.trim() ? parseFloat(this.dynA.value.replace(',', '.')) : curA) * Math.PI / 180;
    if (!(L > 0) || isNaN(A)) return;
    const pt: P2 = [this.base[0] + L * Math.cos(A), this.base[1] + L * Math.sin(A)];
    if (this.addLine(this.base, pt)) this.base = pt;
    this.hideDyn(); this.draw();
  }

  private bind() {
    const c = this.canvas;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerenter', () => (this.hover = true));
    c.addEventListener('pointerleave', () => { this.hover = false; this.setHover(null, 0, 0); if (this.ptrs.size === 0) { this.cur = null; this.status.setCursor(null, null, null, null); this.draw(); } });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      this.zoomAt(x, y, Math.pow(1.0015, -e.deltaY));
    }, { passive: false });
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      const r = c.getBoundingClientRect();
      this.ptrs.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top });
      this.moved = 0; this.panning = e.button === 1 || e.button === 2 || (e.pointerType === 'touch') || (e.button === 0 && S.ui.tool === 'select');
      if (this.ptrs.size === 2) { const [a, b] = [...this.ptrs.values()]; this.pinch = Math.hypot(a.x - b.x, a.y - b.y); }
      e.preventDefault();
    });
    c.addEventListener('pointermove', (e) => {
      const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      const prev = this.ptrs.get(e.pointerId);
      if (prev) {
        const dx = x - prev.x, dy = y - prev.y; this.moved += Math.abs(dx) + Math.abs(dy);
        if (this.ptrs.size === 2) {
          this.ptrs.set(e.pointerId, { x, y });
          const [a, b] = [...this.ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (this.pinch > 0) this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / this.pinch);
          this.pinch = d; this.ox += dx / 2; this.oy += dy / 2; this.draw(); return;
        }
        if (this.panning && this.moved > 4) { this.ox += dx; this.oy += dy; this.ptrs.set(e.pointerId, { x, y }); this.draw(); return; }
        this.ptrs.set(e.pointerId, { x, y });
      }
      if (!prev) this.setHover(S.ui.tool === 'select' ? this.pick(x, y) : null, x, y);
      const raw = this.toW(x, y); this.cur = this.compute(raw, x, y);
      const p = this.cur.pt; let ang: number | null = null, len: number | null = null;
      if (this.base) { len = Math.hypot(p[0] - this.base[0], p[1] - this.base[1]); ang = ((Math.atan2(p[1] - this.base[1], p[0] - this.base[0]) * 180 / Math.PI) + 360) % 360; }
      this.status.setCursor(p[0], p[1], ang, len);
      if (this.dyn.style.display !== 'none') { this.dyn.style.left = Math.min(x + 18, this.w - 190) + 'px'; this.dyn.style.top = y + 18 + 'px'; }
      this.draw();
    });
    const up = (e: PointerEvent) => {
      const had = this.ptrs.delete(e.pointerId);
      if (this.ptrs.size < 2) this.pinch = 0;
      if (had && this.moved <= 4 && this.ptrs.size === 0) { const r = c.getBoundingClientRect(); this.click(e.clientX - r.left, e.clientY - r.top, e.button); }
    };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', (e) => { this.ptrs.delete(e.pointerId); });
    c.addEventListener('dblclick', () => { if (S.ui.tool === 'select') this.fit(); });
    // nhập số: dynamic input
    window.addEventListener('keydown', (e) => {
      if (!this.base || S.ui.tool !== 'line' || !(this.hover || this.dyn.style.display !== 'none')) return;
      const t = e.target as HTMLElement;
      if (t === this.dynL || t === this.dynA) {
        if (e.key === 'Tab') { e.preventDefault(); (t === this.dynL ? this.dynA : this.dynL).focus(); }
        else if (e.key === 'Enter') { e.preventDefault(); this.commitDyn(); }
        else if (e.key === 'Escape') { e.stopPropagation(); this.cancel(); }
        return;
      }
      if (t.tagName === 'INPUT' || t.tagName === 'SELECT') return;
      if (/^[0-9.,]$/.test(e.key) && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        const cp = this.cur ? this.toS(this.cur.pt[0], this.cur.pt[1]) : [this.w / 2, this.hgt / 2];
        this.dyn.style.display = 'flex'; this.dyn.style.left = Math.min(cp[0] + 18, this.w - 190) + 'px'; this.dyn.style.top = cp[1] + 18 + 'px';
        this.dynL.value = e.key; this.dynL.focus();
      }
    }, true);
  }
  private zoomAt(x: number, y: number, f: number) {
    const ns = Math.min(50, Math.max(0.002, this.s * f)); f = ns / this.s;
    this.ox = x - (x - this.ox) * f; this.oy = y - (y - this.oy) * f; this.s = ns; this.draw();
  }

  // ---------- vẽ ----------
  draw() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.paint(); }); }
  private paint() {
    if (!this.w) return;
    const g = this.ctx; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = '#14171c'; g.fillRect(0, 0, this.w, this.hgt);
    if (S.ui.grid) this.paintGrid(g);
    const ann = annotationScale();
    const layers = this.getLayers();
    for (const l of layers) {
      const col = STATE_COLOR[l.state];
      for (const p of l.ps) {
        const sel = S.sel?.sheetId === l.id && S.sel.objId === p.obj.id;
        const hv = this.hov?.sheetId === l.id && this.hov.objId === p.obj.id;
        g.strokeStyle = sel ? '#4cc9f0' : hv ? '#ffffff' : col; g.globalAlpha = l.state === 'grey' && !hv ? 0.85 : 1;
        g.lineWidth = (sel ? 2.5 : p.cls === 'rebar' ? Math.min(6, Math.max(1.2, (p.dia ?? 8) * this.s)) : 1.3) + (hv ? 1.5 : 0);
        g.lineJoin = 'round'; g.lineCap = 'round';
        g.beginPath();
        p.pts.forEach(([u, v], i) => { const [x, y] = this.toS(u, v); i ? g.lineTo(x, y) : g.moveTo(x, y); });
        if (p.closed) g.closePath();
        if (hv && p.closed) { g.fillStyle = 'rgba(255,255,255,.08)'; g.fill(); }
        g.stroke();
      }
      g.globalAlpha = 1; g.fillStyle = col; g.strokeStyle = col;
      this.paintAnnotations(g, l, ann);
    }
    this.paintOverlay(g);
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
  /** Chữ, nhãn, kích thước: cỡ trên giấy 2.5 mm × tỉ lệ annotation (không phụ thuộc kiểu zoom nào khác ngoài s). */
  private paintAnnotations(g: CanvasRenderingContext2D, l: Layer, ann: number) {
    const px = 2.5 * ann * this.s; if (px < 4) return;
    g.font = `${px}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.lineWidth = 1;
    const off = 6 * ann; // 6 mm trên giấy
    for (const o of l.objs) {
      if (o.type === 'concrete') {
        const p = prims(this.kind, [o])[0]; const b = bounds([p])!;
        const [cx, cy] = this.toS((b[0] + b[2]) / 2, (b[1] + b[3]) / 2);
        g.textBaseline = 'middle'; g.fillText(`${o.name}${o.grade ? '  ' + o.grade : ''}`, cx, cy); g.textBaseline = 'bottom';
        this.dim(g, b[0], b[1] - off, b[2], b[1] - off, b[2] - b[0], px, false);
        this.dim(g, b[2] + off, b[1], b[2] + off, b[3], b[3] - b[1], px, true);
      } else if (o.type === 'rebar') {
        const b = bounds(prims(this.kind, [{ ...o, array: undefined }]))!;
        const [x, y] = this.toS((b[0] + b[2]) / 2, b[3]);
        g.fillText(`${o.pos}: ${Math.max(1, o.array?.count ?? 1)}Ø${o.dia}`, x, y - px * 0.4);
      }
    }
  }
  private dim(g: CanvasRenderingContext2D, u0: number, v0: number, u1: number, v1: number, val: number, px: number, vertical: boolean) {
    const [x0, y0] = this.toS(u0, v0), [x1, y1] = this.toS(u1, v1);
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1);
    const t = px * 0.5;
    for (const [x, y] of [[x0, y0], [x1, y1]]) { g.moveTo(x - t, y + t); g.lineTo(x + t, y - t); }
    g.stroke();
    g.save(); g.translate((x0 + x1) / 2, (y0 + y1) / 2);
    if (vertical) { g.rotate(-Math.PI / 2); }
    g.textBaseline = 'bottom'; g.fillText(fmtNum(val), 0, -px * 0.2); g.restore();
  }
  private paintOverlay(g: CanvasRenderingContext2D) {
    const c = this.cur; if (!c || (this.ptrs.size > 1)) return;
    const [x, y] = this.toS(c.pt[0], c.pt[1]);
    if (this.base) {
      const [bx, by] = this.toS(this.base[0], this.base[1]);
      if (c.ray != null) {
        const r = c.ray * Math.PI / 180, L = this.w + this.hgt;
        g.strokeStyle = 'rgba(110,231,183,.55)'; g.setLineDash([6, 5]); g.lineWidth = 1; g.beginPath();
        g.moveTo(bx - Math.cos(r) * L, by + Math.sin(r) * L); g.lineTo(bx + Math.cos(r) * L, by - Math.sin(r) * L); g.stroke(); g.setLineDash([]);
      }
      g.strokeStyle = STATE_COLOR.red; g.lineWidth = 1.6; g.beginPath(); g.moveTo(bx, by); g.lineTo(x, y); g.stroke();
      const L = Math.hypot(c.pt[0] - this.base[0], c.pt[1] - this.base[1]), A = ((Math.atan2(c.pt[1] - this.base[1], c.pt[0] - this.base[0]) * 180 / Math.PI) + 360) % 360;
      g.font = '12px system-ui, sans-serif'; g.fillStyle = '#e8eaed'; g.textAlign = 'left'; g.textBaseline = 'top';
      g.fillText(`${fmtNum(L)}  ∠${A.toFixed(1)}°`, x + 14, y + 12);
    }
    g.strokeStyle = c.snap === 'end' ? '#7CFC00' : c.snap === 'mid' ? '#00e5ff' : '#e8eaed'; g.lineWidth = 1.4;
    if (c.snap === 'end') g.strokeRect(x - 5, y - 5, 10, 10);
    else if (c.snap === 'mid') { g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 6, y + 5); g.lineTo(x - 6, y + 5); g.closePath(); g.stroke(); }
    g.beginPath(); g.moveTo(x - 9, y); g.lineTo(x + 9, y); g.moveTo(x, y - 9); g.lineTo(x, y + 9); g.stroke();
  }
}
