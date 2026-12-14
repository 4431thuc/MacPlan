import { linePolylines3D, rebarCopies, secFrame, type P2 } from './geom';
import type { Obj, SectionObj, SheetState, V3 } from './types';

export interface SecLayer { sheetId: string; state: SheetState; objs: Obj[] }
export interface SecGeom {
  W: number; H: number; z0: number;
  cuts: { pts: P2[]; sheetId: string }[];                         // mặt cắt bê tông (đa giác lồi) → nét dày + hatch
  edges: { a: P2; b: P2; hidden: boolean; sheetId: string }[];    // cạnh thấy phía sau / khuất (nét đứt)
  bars: { kind: 'dot' | 'end' | 'inplane' | 'behind'; pts: P2[]; dia: number; sheetId: string }[];
  lines: { pts: P2[]; sheetId: string }[];
}
type V = V3;
const EPS = 1e-6;
const lerp = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Cắt đoạn 3D theo hộp [lo,hi] (Liang–Barsky). */
function clipSeg(a: V, b: V, lo: V, hi: V): [V, V] | null {
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 3; i++) {
    const d = b[i] - a[i];
    if (Math.abs(d) < 1e-9) { if (a[i] < lo[i] - EPS || a[i] > hi[i] + EPS) return null; continue; }
    let ta = (lo[i] - a[i]) / d, tb = (hi[i] - a[i]) / d; if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) return null;
  }
  return [lerp(a, b, t0), lerp(a, b, t1)];
}
function hull(pts: P2[]): P2[] {
  const p = [...pts].sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  if (p.length < 3) return p;
  const cr = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: P2[] = [], up: P2[] = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of [...p].reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  lo.pop(); up.pop(); return lo.concat(up);
}
/** Sutherland–Hodgman: cắt đa giác lồi theo hình chữ nhật. */
function clipRect(poly: P2[], x0: number, y0: number, x1: number, y1: number): P2[] {
  const edges: [(p: P2) => number][] = [[(p) => p[0] - x0], [(p) => x1 - p[0]], [(p) => p[1] - y0], [(p) => y1 - p[1]]];
  let out = poly;
  for (const [f] of edges) {
    const inp = out; out = [];
    for (let i = 0; i < inp.length; i++) {
      const a = inp[i], b = inp[(i + 1) % inp.length], fa = f(a), fb = f(b);
      if (fa >= 0) out.push(a);
      if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    if (!out.length) return [];
  }
  return out;
}
const EDGES: [number, number][] = [];
for (let k = 0; k < 8; k++) for (const bit of [1, 2, 4]) if (!(k & bit)) EDGES.push([k, k | bit]);

interface Solid { L: V[]; hull: P2[]; c: V; e: V[]; h: number[]; id: string; cut: boolean }

/** [vào, ra] của tia dọc w tại (u,v) qua khối (đã cắt bỏ phần w<0). null nếu không giao. */
function rayInterval(s: Solid, u: number, v: number): [number, number] | null {
  let lo = 0, hi = Infinity;
  for (let i = 0; i < 3; i++) {
    const e = s.e[i], s0 = (u - s.c[0]) * e[0] + (v - s.c[1]) * e[1] + (0 - s.c[2]) * e[2], d = e[2];
    if (Math.abs(d) < 1e-12) { if (Math.abs(s0) > s.h[i] + EPS) return null; continue; }
    let a = (-s.h[i] - s0) / d, b = (s.h[i] - s0) / d; if (a > b) [a, b] = [b, a];
    lo = Math.max(lo, a); hi = Math.min(hi, b); if (lo > hi) return null;
  }
  return [lo, hi];
}

export function computeSection(sec: SectionObj, layers: SecLayer[]): SecGeom {
  const f = secFrame(sec);
  const loc = (p: V): V => { const dx = p[0] - sec.p1[0], dy = p[1] - sec.p1[1]; return [dx * f.u[0] + dy * f.u[1], p[2], dx * f.w[0] + dy * f.w[1]]; };
  const lo: V = [0, sec.z0, 0], hi: V = [f.W, sec.z1, sec.depth];
  const G: SecGeom = { W: f.W, H: f.H, z0: sec.z0, cuts: [], edges: [], bars: [], lines: [] };
  const inside2 = (u: number, v: number) => u >= -EPS && u <= f.W + EPS && v >= sec.z0 - EPS && v <= sec.z1 + EPS;

  // ----- khối bê tông -----
  const solids: Solid[] = [];
  const meta: { solid: Solid; sheetId: string }[] = [];
  for (const l of layers) for (const o of l.objs) if (o.type === 'concrete') {
    const L: V[] = [];
    for (let k = 0; k < 8; k++) L.push(loc([o.min[0] + (k & 1 ? o.size[0] : 0), o.min[1] + (k & 2 ? o.size[1] : 0), o.min[2] + (k & 4 ? o.size[2] : 0)]));
    // trục khối trong hệ local
    const e: V[] = [[f.u[0], 0, f.w[0]], [f.u[1], 0, f.w[1]], [0, 1, 0]];
    const c: V = [0, 1, 2].map((i) => (L[0][i] + L[7][i]) / 2) as V;
    const h = [o.size[0] / 2, o.size[1] / 2, o.size[2] / 2];
    // đa giác bóng (phần w ≥ 0)
    const pts: P2[] = [];
    for (const p of L) if (p[2] >= -EPS) pts.push([p[0], p[1]]);
    let cutPts: P2[] = [];
    for (const [i, j] of EDGES) {
      const a = L[i], b = L[j];
      if (Math.abs(a[2]) < EPS) cutPts.push([a[0], a[1]]);
      if (Math.abs(b[2]) < EPS) cutPts.push([b[0], b[1]]);
      if (a[2] * b[2] < -EPS * EPS) { const t = a[2] / (a[2] - b[2]); pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); cutPts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    if (L.every((p) => p[2] < -EPS)) continue; // hoàn toàn phía trước mặt cắt
    const s: Solid = { L, hull: hull(pts), c, e, h, id: o.id, cut: false };
    // mặt cắt
    cutPts = hull(cutPts.filter((p, i, a) => a.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6) === i));
    if (cutPts.length >= 3) {
      s.cut = true;
      const poly = clipRect(cutPts, 0, sec.z0, f.W, sec.z1);
      if (poly.length >= 3) G.cuts.push({ pts: poly, sheetId: l.sheetId });
    }
    solids.push(s); meta.push({ solid: s, sheetId: l.sheetId });
  }
  // cạnh thấy / khuất
  const wAt = (a: V, b: V, t: number) => a[2] + (b[2] - a[2]) * t;
  for (const { solid, sheetId } of meta) {
    for (const [i, j] of EDGES) {
      const a = solid.L[i], b = solid.L[j];
      if (Math.abs(a[2]) < EPS && Math.abs(b[2]) < EPS) continue; // nằm trong mặt cắt: đã có viền mặt cắt
      const seg = clipSeg(a, b, lo, hi); if (!seg) continue;
      const [p, q] = seg;
      const bp = new Set<number>([0, 1]);
      for (const o of solids) {
        if (o === solid) continue;
        for (let k = 0; k < o.hull.length; k++) {
          const c = o.hull[k], d = o.hull[(k + 1) % o.hull.length];
          const rx = q[0] - p[0], ry = q[1] - p[1], sx = d[0] - c[0], sy = d[1] - c[1], den = rx * sy - ry * sx;
          if (Math.abs(den) < 1e-12) continue;
          const t = ((c[0] - p[0]) * sy - (c[1] - p[1]) * sx) / den, w = ((c[0] - p[0]) * ry - (c[1] - p[1]) * rx) / den;
          if (t > 1e-9 && t < 1 - 1e-9 && w >= -1e-9 && w <= 1 + 1e-9) bp.add(t);
        }
      }
      const ts = [...bp].sort((x, y) => x - y);
      for (let k = 0; k + 1 < ts.length; k++) {
        const tm = (ts[k] + ts[k + 1]) / 2, m = lerp(p, q, tm), wm = wAt(p, q, tm);
        let hidden = false;
        for (const o of solids) {
          if (o === solid) continue;
          const iv = rayInterval(o, m[0], m[1]);
          if (iv && iv[0] < wm - 1e-3) { hidden = true; break; }
        }
        const A = lerp(p, q, ts[k]), B = lerp(p, q, ts[k + 1]);
        G.edges.push({ a: [A[0], A[1]], b: [B[0], B[1]], hidden, sheetId });
      }
    }
  }

  // ----- thép -----
  for (const l of layers) for (const o of l.objs) {
    if (o.type === 'rebar') {
      for (const copy of rebarCopies(o)) for (let i = 1; i < copy.length; i++) {
        const a = loc(copy[i - 1]), b = loc(copy[i]);
        const dia = o.dia;
        if (Math.abs(a[2]) < EPS && Math.abs(b[2]) < EPS) {
          const s = clipSeg(a, b, lo, hi); if (s) G.bars.push({ kind: 'inplane', pts: [[s[0][0], s[0][1]], [s[1][0], s[1][1]]], dia, sheetId: l.sheetId });
        } else if (Math.abs(a[0] - b[0]) < EPS && Math.abs(a[1] - b[1]) < EPS) {
          const w0 = Math.min(a[2], b[2]), w1 = Math.max(a[2], b[2]);
          if (!inside2(a[0], a[1])) continue;
          if (w0 <= EPS && w1 >= -EPS) G.bars.push({ kind: 'dot', pts: [[a[0], a[1]]], dia, sheetId: l.sheetId });
          else if (w0 > 0 && w0 <= sec.depth) G.bars.push({ kind: 'end', pts: [[a[0], a[1]]], dia, sheetId: l.sheetId });
        } else {
          const s = clipSeg(a, b, lo, hi); if (s) G.bars.push({ kind: 'behind', pts: [[s[0][0], s[0][1]], [s[1][0], s[1][1]]], dia, sheetId: l.sheetId });
        }
      }
    } else if (o.type === 'line' || o.type === 'poly' || o.type === 'circle' || o.type === 'arc') {
      for (const pl of linePolylines3D(o)) {
        const pts = pl.closed ? [...pl.pts, pl.pts[0]] : pl.pts;
        for (let i = 1; i < pts.length; i++) {
          const s = clipSeg(loc(pts[i - 1]), loc(pts[i]), lo, hi);
          if (s) G.lines.push({ pts: [[s[0][0], s[0][1]], [s[1][0], s[1][1]]], sheetId: l.sheetId });
        }
      }
    }
  }
  return G;
}

/** Nét hatch 45° (khoảng cách vuông góc `d`) trong đa giác lồi. */
export function hatchLines(poly: P2[], d: number): [P2, P2][] {
  const out: [P2, P2][] = [];
  const cs = poly.map((p) => p[0] + p[1]);
  const step = d * Math.SQRT2;
  const c0 = Math.ceil(Math.min(...cs) / step) * step, c1 = Math.max(...cs);
  if ((c1 - c0) / step > 4000) return out;
  for (let c = c0; c <= c1; c += step) {
    const hit: P2[] = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], fp = p[0] + p[1] - c, fq = q[0] + q[1] - c;
      if (fp === 0) hit.push(p);
      else if (fp * fq < 0) { const t = fp / (fp - fq); hit.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
    if (hit.length >= 2) { hit.sort((a, b) => a[0] - b[0]); out.push([hit[0], hit[hit.length - 1]]); }
  }
  return out;
}
