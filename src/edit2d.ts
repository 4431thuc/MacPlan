import { distSeg, type P2 } from './geom';
import type { LineObj, Obj, V3 } from './types';

const sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];

/** Giao điểm hai đường thẳng p→q và r→s: t trên pq, u trên rs (không giới hạn 0..1). */
export function intersect(p: P2, q: P2, r: P2, s: P2): { t: number; u: number } | null {
  const d1 = sub(q, p), d2 = sub(s, r), den = d1[0] * d2[1] - d1[1] * d2[0];
  if (Math.abs(den) < 1e-12) return null;
  const w = sub(r, p);
  return { t: (w[0] * d2[1] - w[1] * d2[0]) / den, u: (w[0] * d1[1] - w[1] * d1[0]) / den };
}

export type Seg = [P2, P2];
export function segsOf(pts: P2[], closed: boolean): Seg[] {
  const o: Seg[] = [];
  for (let i = 0; i + 1 < pts.length; i++) o.push([pts[i], pts[i + 1]]);
  if (closed && pts.length > 2) o.push([pts[pts.length - 1], pts[0]]);
  return o;
}
export function distToPoly(pt: P2, pts: P2[], closed: boolean): { d: number; i: number } {
  let best = Infinity, bi = 0;
  segsOf(pts, closed).forEach(([a, b], i) => { const d = distSeg(pt[0], pt[1], a[0], a[1], b[0], b[1]); if (d < best) { best = d; bi = i; } });
  return { d: best, i: bi };
}
const left = (a: P2, b: P2): P2 => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; };

/** Offset đường gấp khúc về phía trái một khoảng d (d âm = phía phải), nối góc kiểu miter. */
export function offsetPoly(pts: P2[], closed: boolean, d: number): P2[] {
  const segs = segsOf(pts, closed);
  const lines = segs.map(([a, b]) => { const n = left(a, b); return [[a[0] + n[0] * d, a[1] + n[1] * d], [b[0] + n[0] * d, b[1] + n[1] * d]] as Seg; });
  const out: P2[] = [];
  const n = lines.length;
  if (!n) return pts;
  if (!closed) out.push(lines[0][0]);
  for (let i = closed ? 0 : 1; i < n; i++) {
    const prev = lines[(i - 1 + n) % n], cur = lines[i];
    const x = intersect(prev[0], prev[1], cur[0], cur[1]);
    out.push(x && Math.abs(x.t) < 1e6 ? [prev[0][0] + (prev[1][0] - prev[0][0]) * x.t, prev[0][1] + (prev[1][1] - prev[0][1]) * x.t] : cur[0]);
  }
  if (!closed) out.push(lines[n - 1][1]);
  return out;
}

/** Offset một đối tượng nét; `cursor` quyết định phía, `dist` là khoảng cách. Trả về bản sao hoặc null. */
export function offsetObj(o: Obj, cursor: P2, dist: number): Obj | null {
  const cl = JSON.parse(JSON.stringify(o)) as Obj;
  if (cl.type === 'circle' || cl.type === 'arc') {
    const inside = Math.hypot(cursor[0] - cl.c[0], cursor[1] - cl.c[1]) < cl.r;
    const r = cl.r + (inside ? -dist : dist); if (r <= 0.01) return null; cl.r = r; return cl;
  }
  const pts: P2[] = cl.type === 'line' ? [[cl.a[0], cl.a[1]], [cl.b[0], cl.b[1]]] : cl.type === 'poly' ? cl.pts.map((p) => [p[0], p[1]] as P2) : [];
  if (!pts.length) return null;
  const closed = cl.type === 'poly' && cl.closed;
  const { i } = distToPoly(cursor, pts, closed);
  const [a, b] = segsOf(pts, closed)[i], n = left(a, b);
  const sign = (cursor[0] - a[0]) * n[0] + (cursor[1] - a[1]) * n[1] >= 0 ? 1 : -1;
  const res = offsetPoly(pts, closed, sign * dist);
  const z = (idx: number): number => (cl.type === 'line' ? (idx ? cl.b[2] : cl.a[2]) : cl.type === 'poly' ? cl.pts[Math.min(idx, cl.pts.length - 1)][2] : 0);
  if (cl.type === 'line') { cl.a = [res[0][0], res[0][1], z(0)]; cl.b = [res[1][0], res[1][1], z(1)]; }
  else if (cl.type === 'poly') cl.pts = res.map((p, k) => [p[0], p[1], z(k)] as V3);
  return cl;
}

const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Trim: bỏ đoạn của line chứa điểm `click` giữa hai giao điểm gần nhất với các cạnh cắt. */
export function trimLine(o: LineObj, click: P2, cutters: Seg[]): { keep: [V3, V3][] } | null {
  const a: P2 = [o.a[0], o.a[1]], b: P2 = [o.b[0], o.b[1]];
  const ts: number[] = [];
  for (const [r, s] of cutters) { const x = intersect(a, b, r, s); if (x && x.t > 1e-6 && x.t < 1 - 1e-6 && x.u >= -1e-9 && x.u <= 1 + 1e-9) ts.push(x.t); }
  if (!ts.length) return null;
  const d = sub(b, a), l2 = d[0] * d[0] + d[1] * d[1] || 1;
  const tc = Math.max(0, Math.min(1, ((click[0] - a[0]) * d[0] + (click[1] - a[1]) * d[1]) / l2));
  const lo = Math.max(...ts.filter((t) => t <= tc), -1), hi = Math.min(...ts.filter((t) => t >= tc), 2);
  const keep: [V3, V3][] = [];
  if (lo > 0) keep.push([o.a, lerp3(o.a, o.b, lo)]);
  if (hi < 1) keep.push([lerp3(o.a, o.b, hi), o.b]);
  return { keep };
}

/** Extend: kéo dài đầu gần `click` của line tới cạnh cắt gần nhất theo hướng của line. */
export function extendLine(o: LineObj, click: P2, cutters: Seg[]): LineObj | null {
  const a: P2 = [o.a[0], o.a[1]], b: P2 = [o.b[0], o.b[1]];
  const nearB = Math.hypot(click[0] - b[0], click[1] - b[1]) < Math.hypot(click[0] - a[0], click[1] - a[1]);
  let best: number | null = null;
  for (const [r, s] of cutters) {
    const x = intersect(a, b, r, s); if (!x || x.u < -1e-9 || x.u > 1 + 1e-9) continue;
    if (nearB && x.t > 1 + 1e-6 && (best === null || x.t < best)) best = x.t;
    if (!nearB && x.t < -1e-6 && (best === null || x.t > best)) best = x.t;
  }
  if (best === null) return null;
  const cl = JSON.parse(JSON.stringify(o)) as LineObj;
  const p = lerp3(o.a, o.b, best);
  if (nearB) cl.b = p; else cl.a = p;
  return cl;
}
