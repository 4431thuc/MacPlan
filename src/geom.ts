import type { ArcObj, CircleObj, Obj, RebarObj, SectionObj, V3 } from './types';

export type ViewKind = 'plan' | '3d';
export const VIEW_NAMES: Record<ViewKind, string> = { plan: 'Plan', '3d': '3D' };
export const SCALES = [1, 5, 10, 20, 25, 50, 100, 200, 500];
export type P2 = [number, number];
export const xy = (p: V3): P2 => [p[0], p[1]];

// ---------- thép ----------
export function rebarCopies(r: RebarObj): V3[][] {
  const n = Math.max(1, r.array?.count ?? 1);
  const st = r.array?.step ?? [0, 0, 0];
  const out: V3[][] = [];
  for (let i = 0; i < n; i++) out.push(r.points.map((p) => [p[0] + st[0] * i, p[1] + st[1] * i, p[2] + st[2] * i] as V3));
  return out;
}
export function polyLen(pts: V3[]): number {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
  return s;
}
export const rebarLength = (r: RebarObj) => polyLen(r.points);
/** kg/m của thép tròn đường kính d (mm), khối lượng riêng 7850 kg/m³ */
export const kgPerM = (d: number) => (Math.PI / 4) * d * d * 1e-6 * 7850;
export const rebarWeight = (r: RebarObj) => (rebarLength(r) / 1000) * kgPerM(r.dia) * Math.max(1, r.array?.count ?? 1);

// ---------- cung / tròn ----------
export function arcPoints(c: V3, r: number, a0: number, a1: number): V3[] {
  let sweep = a1 - a0; while (sweep <= 0) sweep += 360;
  const n = Math.max(8, Math.ceil(sweep / 5));
  const out: V3[] = [];
  for (let i = 0; i <= n; i++) { const a = ((a0 + (sweep * i) / n) * Math.PI) / 180; out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a), c[2]]); }
  return out;
}
export const circlePoints = (o: CircleObj): V3[] => arcPoints(o.c, o.r, 0, 360).slice(0, -1);
export const arcObjPoints = (o: ArcObj): V3[] => arcPoints(o.c, o.r, o.a0, o.a1);

/** Đường gấp khúc 3D của các đối tượng "nét" (line/poly/circle/arc), dùng cho 3D và xuất. */
export function linePolylines3D(o: Obj): { pts: V3[]; closed: boolean }[] {
  if (o.type === 'line') return [{ pts: [o.a, o.b], closed: false }];
  if (o.type === 'poly') return [{ pts: o.pts, closed: o.closed }];
  if (o.type === 'circle') return [{ pts: circlePoints(o), closed: true }];
  if (o.type === 'arc') return [{ pts: arcObjPoints(o), closed: false }];
  return [];
}

// ---------- section ----------
export function secFrame(s: SectionObj) {
  const dx = s.p2[0] - s.p1[0], dy = s.p2[1] - s.p1[1];
  const W = Math.hypot(dx, dy) || 1;
  const u: P2 = [dx / W, dy / W];
  const w: P2 = [-u[1] * s.side, u[0] * s.side]; // hướng nhìn (ngang)
  return { u, w, W, H: s.z1 - s.z0 };
}

// ---------- hình chiếu 2D trên plan ----------
export interface Prim {
  pts: P2[]; closed: boolean; cls: 'concrete' | 'rebar' | 'line' | 'section' | 'secbox' | 'secview'; obj: Obj; dia?: number; snaps?: P2[];
}
export function prims(objs: Obj[]): Prim[] {
  const out: Prim[] = [];
  for (const o of objs) {
    if (o.type === 'concrete') {
      const x0 = o.min[0], y0 = o.min[1], x1 = x0 + o.size[0], y1 = y0 + o.size[1];
      out.push({ pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], closed: true, cls: 'concrete', obj: o });
    } else if (o.type === 'rebar') {
      for (const c of rebarCopies(o)) out.push({ pts: c.map(xy), closed: false, cls: 'rebar', obj: o, dia: o.dia });
    } else if (o.type === 'section') {
      const f = secFrame(o);
      const e: P2 = [o.p2[0] + f.w[0] * o.depth, o.p2[1] + f.w[1] * o.depth], s: P2 = [o.p1[0] + f.w[0] * o.depth, o.p1[1] + f.w[1] * o.depth];
      out.push({ pts: [o.p1, o.p2], closed: false, cls: 'section', obj: o });
      out.push({ pts: [o.p1, o.p2, e, s], closed: true, cls: 'secbox', obj: o });
      const [px, py] = o.place;
      out.push({ pts: [[px, py], [px + f.W, py], [px + f.W, py + f.H], [px, py + f.H]], closed: true, cls: 'secview', obj: o });
    } else {
      for (const pl of linePolylines3D(o)) {
        const pts = pl.pts.map(xy);
        const snaps: P2[] = [];
        if (o.type === 'circle' || o.type === 'arc') {
          snaps.push([o.c[0], o.c[1]]);
          if (o.type === 'circle') for (const a of [0, 90, 180, 270]) snaps.push([o.c[0] + o.r * Math.cos((a * Math.PI) / 180), o.c[1] + o.r * Math.sin((a * Math.PI) / 180)]);
        }
        out.push({ pts, closed: pl.closed, cls: 'line', obj: o, snaps });
      }
    }
  }
  return out;
}

export function bounds(ps: Prim[]): [number, number, number, number] | null {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of ps) for (const [u, v] of p.pts) { a = Math.min(a, u); b = Math.min(b, v); c = Math.max(c, u); d = Math.max(d, v); }
  return a === Infinity ? null : [a, b, c, d];
}

export function distSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function describe(o: Obj, sheetId: string): string {
  switch (o.type) {
    case 'concrete': return `${o.name} · ${o.kind} · ${o.size.join('×')} · ${o.grade ?? ''}  [${sheetId}]`;
    case 'rebar': return `Pos ${o.pos} · ${Math.max(1, o.array?.count ?? 1)}Ø${o.dia} ${o.grade}${o.hostId ? ' · host ' + o.hostId : ''}  [${sheetId}]`;
    case 'section': return `Section ${o.name}-${o.name} · depth ${o.depth}  [${sheetId}]`;
    default: return `${o.type[0].toUpperCase() + o.type.slice(1)} ${o.id}  [${sheetId}]`;
  }
}

// ---------- biến đổi đối tượng (move / copy / rotate trong plan) ----------
export interface Xf { pt: (p: V3) => V3; vec: (v: V3) => V3; rotDeg: number }
export const xfMove = (d: V3): Xf => ({ pt: (p) => [p[0] + d[0], p[1] + d[1], p[2] + d[2]], vec: (v) => v, rotDeg: 0 });
export function xfRot(c: P2, deg: number): Xf {
  const r = (deg * Math.PI) / 180, co = Math.cos(r), si = Math.sin(r);
  const v = (p: V3): V3 => [p[0] * co - p[1] * si, p[0] * si + p[1] * co, p[2]];
  return { pt: (p) => { const q = v([p[0] - c[0], p[1] - c[1], p[2]]); return [q[0] + c[0], q[1] + c[1], q[2]]; }, vec: v, rotDeg: deg };
}
const x2 = (f: Xf, p: P2): P2 => { const q = f.pt([p[0], p[1], 0]); return [q[0], q[1]]; };
/** Trả về bản sao đã biến đổi, hoặc null nếu không làm được (hộp bê tông chỉ xoay bội số 90°). */
export function xformObj(o: Obj, f: Xf): Obj | null {
  const cl = JSON.parse(JSON.stringify(o)) as Obj;
  switch (cl.type) {
    case 'concrete': {
      { const m = ((f.rotDeg % 90) + 90) % 90; if (m > 1e-6 && 90 - m > 1e-6) return null; }
      const cs = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => f.pt([cl.min[0] + a * cl.size[0], cl.min[1] + b * cl.size[1], cl.min[2]]));
      const xs = cs.map((c) => c[0]), ys = cs.map((c) => c[1]);
      const z = f.pt([0, 0, cl.min[2]])[2];
      cl.min = [Math.min(...xs), Math.min(...ys), z]; cl.size = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), cl.size[2]];
      return cl;
    }
    case 'rebar': cl.points = cl.points.map((p) => f.pt(p)); if (cl.array) cl.array.step = f.vec(cl.array.step); return cl;
    case 'line': cl.a = f.pt(cl.a); cl.b = f.pt(cl.b); return cl;
    case 'poly': cl.pts = cl.pts.map((p) => f.pt(p)); return cl;
    case 'circle': cl.c = f.pt(cl.c); return cl;
    case 'arc': cl.c = f.pt(cl.c); cl.a0 += f.rotDeg; cl.a1 += f.rotDeg; return cl;
    case 'section': cl.p1 = x2(f, cl.p1); cl.p2 = x2(f, cl.p2); return cl;
  }
}
