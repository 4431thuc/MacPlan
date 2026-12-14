import { bounds, prims, secFrame, type P2 } from './geom';
import { fmtNum } from './store';
import { hatchLines, type SecGeom } from './section';
import type { Obj, SectionObj } from './types';

/** Bút vẽ trừu tượng: canvas màn hình và PDF dùng chung nội dung bản vẽ. Toạ độ = mm model (trên plan). */
export type LW = 'thin' | 'norm' | 'thick' | number; // số = bề rộng thật (mm model), vd Ø thép
export interface Style { color: string; lw: LW; dash?: boolean }
export interface Pen {
  /** 1 mm trên giấy = ann đơn vị model */
  ann: number;
  poly(pts: P2[], closed: boolean, st: Style): void;
  dot(c: P2, rModel: number, filled: boolean, st: Style): void;
  fillPoly(pts: P2[], color: string, alpha: number): void;
  text(p: P2, t: string, o: { color: string; size?: number; rot?: boolean; align?: 'left' | 'center' | 'right'; base?: 'bottom' | 'middle' | 'top' }): void;
}

function dim(pen: Pen, a: P2, b: P2, val: number, vertical: boolean, color: string) {
  const t = 1.2 * pen.ann; // nửa độ dài vạch chéo 1.2 mm giấy
  pen.poly([a, b], false, { color, lw: 'thin' });
  for (const p of [a, b]) pen.poly([[p[0] - t, p[1] - t], [p[0] + t, p[1] + t]], false, { color, lw: 'thin' });
  const m: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  pen.text([m[0], m[1] + (vertical ? 0 : 0.5 * pen.ann)], fmtNum(val), { color, rot: vertical, align: 'center', base: 'bottom' });
}

/** Nhãn + kích thước bê tông + nhãn thép của một sheet (cỡ chữ 2.5 mm giấy). */
export function paintAnnotations(pen: Pen, objs: Obj[], color: string) {
  const off = 6 * pen.ann;
  for (const o of objs) {
    if (o.type === 'concrete') {
      const b = bounds(prims([o]))!;
      pen.text([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], `${o.name}${o.grade ? '  ' + o.grade : ''}`, { color, align: 'center', base: 'middle' });
      dim(pen, [b[0], b[1] - off], [b[2], b[1] - off], b[2] - b[0], false, color);
      dim(pen, [b[2] + off, b[1]], [b[2] + off, b[3]], b[3] - b[1], true, color);
    } else if (o.type === 'rebar') {
      const b = bounds(prims([{ ...o, array: undefined }]))!;
      pen.text([(b[0] + b[2]) / 2, b[3] + 1 * pen.ann], `${o.pos}: ${Math.max(1, o.array?.count ?? 1)}Ø${o.dia}`, { color, align: 'center', base: 'bottom' });
    }
  }
}

/** Ký hiệu section trên plan: đường cắt, hộp nhìn, mũi tên hướng nhìn, tên. */
export function paintSectionMarker(pen: Pen, s: SectionObj, color: string) {
  const f = secFrame(s), a = pen.ann;
  const end = (p: P2): P2 => [p[0] + f.w[0] * s.depth, p[1] + f.w[1] * s.depth];
  pen.poly([s.p1, s.p2, end(s.p2), end(s.p1)], true, { color, lw: 'thin', dash: true });
  pen.poly([s.p1, s.p2], false, { color, lw: 'thick' });
  for (const p of [s.p1, s.p2]) {
    const len = 8 * a, hw = 1.6 * a, tip: P2 = [p[0] + f.w[0] * len, p[1] + f.w[1] * len];
    pen.poly([p, tip], false, { color, lw: 'norm' });
    pen.fillPoly([tip, [tip[0] - f.w[0] * 2.5 * a + f.u[0] * hw, tip[1] - f.w[1] * 2.5 * a + f.u[1] * hw], [tip[0] - f.w[0] * 2.5 * a - f.u[0] * hw, tip[1] - f.w[1] * 2.5 * a - f.u[1] * hw]], color, 1);
    pen.text([p[0] - f.w[0] * 2.5 * a, p[1] - f.w[1] * 2.5 * a], s.name, { color, size: 3.5, align: 'center', base: 'middle' });
  }
}

/** Khung view section đặt trong không gian plan: hatch, cạnh thấy/khuất, thép cắt/thấy. */
export function paintSectionView(pen: Pen, s: SectionObj, g: SecGeom, colorOf: (sheetId: string) => string, frameColor: string) {
  const [px, py] = s.place;
  const T = (p: P2): P2 => [px + p[0], py + (p[1] - g.z0)];
  const a = pen.ann;
  pen.poly([[px, py], [px + g.W, py], [px + g.W, py + g.H], [px, py + g.H]], true, { color: frameColor, lw: 'thin', dash: true });
  pen.text([px + g.W / 2, py - 2 * a], `Section ${s.name}-${s.name}   1:${a}`, { color: frameColor, size: 3.5, align: 'center', base: 'top' });
  // mặt cắt bê tông + hatch
  for (const c of g.cuts) {
    const col = colorOf(c.sheetId);
    for (const [p, q] of hatchLines(c.pts, 3 * a)) pen.poly([T(p), T(q)], false, { color: col, lw: 'thin' });
    pen.poly(c.pts.map(T), true, { color: col, lw: 'thick' });
  }
  for (const e of g.edges) pen.poly([T(e.a), T(e.b)], false, { color: colorOf(e.sheetId), lw: 'thin', dash: e.hidden });
  for (const l of g.lines) pen.poly(l.pts.map(T), false, { color: colorOf(l.sheetId), lw: 'thin' });
  for (const b of g.bars) {
    const col = colorOf(b.sheetId);
    if (b.kind === 'dot') pen.dot(T(b.pts[0]), b.dia / 2, true, { color: col, lw: 'norm' });
    else if (b.kind === 'end') pen.dot(T(b.pts[0]), b.dia / 2, false, { color: col, lw: 'thin' });
    else if (b.kind === 'inplane') pen.poly(b.pts.map(T), false, { color: col, lw: b.dia });
    else pen.poly(b.pts.map(T), false, { color: col, lw: 'thin' });
  }
}
