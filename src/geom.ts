import type { Obj, RebarObj, V3 } from './types';

export type ViewKind = 'plan' | 'secX' | 'secY' | '3d';
export const VIEW_NAMES: Record<ViewKind, string> = {
  plan: 'Plan', secX: 'Section A (XZ)', secY: 'Section B (YZ)', '3d': '3D',
};
export const SCALES = [1, 5, 10, 20, 25, 50, 100, 200, 500];

export function proj(k: ViewKind, p: V3): [number, number] {
  return k === 'plan' ? [p[0], p[1]] : k === 'secX' ? [p[0], p[2]] : [p[1], p[2]];
}
export function unproj(k: ViewKind, u: number, v: number): V3 {
  return k === 'plan' ? [u, v, 0] : k === 'secX' ? [u, 0, v] : [0, u, v];
}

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
/** kg/m của thép tròn, đường kính d (mm), khối lượng riêng 7850 kg/m³ */
export const kgPerM = (d: number) => (Math.PI / 4) * d * d * 1e-6 * 7850;
export const rebarWeight = (r: RebarObj) => (rebarLength(r) / 1000) * kgPerM(r.dia) * Math.max(1, r.array?.count ?? 1);

export interface Prim {
  pts: [number, number][]; closed: boolean; cls: 'concrete' | 'rebar' | 'line'; obj: Obj; dia?: number;
}
/** Chiếu hình học sheet xuống mặt phẳng 2D của view (dùng chung cho canvas và PDF). */
export function prims(kind: ViewKind, objs: Obj[]): Prim[] {
  const out: Prim[] = [];
  for (const o of objs) {
    if (o.type === 'concrete') {
      const [u0, v0] = proj(kind, o.min);
      const [u1, v1] = proj(kind, [o.min[0] + o.size[0], o.min[1] + o.size[1], o.min[2] + o.size[2]]);
      out.push({ pts: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], closed: true, cls: 'concrete', obj: o });
    } else if (o.type === 'rebar') {
      for (const c of rebarCopies(o)) out.push({ pts: c.map((p) => proj(kind, p)), closed: false, cls: 'rebar', obj: o, dia: o.dia });
    } else out.push({ pts: [proj(kind, o.a), proj(kind, o.b)], closed: false, cls: 'line', obj: o });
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
  if (o.type === 'concrete') return `${o.name} · ${o.kind} · ${o.size.join('×')} · ${o.grade ?? ''}  [${sheetId}]`;
  if (o.type === 'rebar') return `Pos ${o.pos} · ${Math.max(1, o.array?.count ?? 1)}Ø${o.dia} ${o.grade}${o.hostId ? ' · host ' + o.hostId : ''}  [${sheetId}]`;
  return `Line ${o.id}  [${sheetId}]`;
}
