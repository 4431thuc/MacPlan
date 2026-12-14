import { bounds, kgPerM, prims, rebarLength, SCALES, type P2, type Prim } from './geom';
import { paintAnnotations, paintSectionMarker, paintSectionView, type Pen, type Style } from './draw';
import { computeSection } from './section';
import { annotationScale, displayed, redId, S, sheetName } from './store';
import type { RebarObj } from './types';
import { download } from './io';
import { h, modal, toast } from './dom';
import type { SheetState } from './types';

// ---------- danh sách thép (abs đơn giản) ----------
export interface RebarRow {
  sheetId: string; sheet: string; host: string; pos: number; dia: number; grade: string; shape: string;
  count: number; len: number; total: number; kg: number;
}
/** Thép của mọi sheet đang vàng + đỏ (theo SPEC); xám chỉ để xem nên không tính. */
export function rebarRows(): RebarRow[] {
  const rows: RebarRow[] = [];
  for (const d of displayed()) {
    if (d.state === 'grey') continue;
    for (const o of d.sheet.objects) if (o.type === 'rebar') {
      const r = o as RebarObj; const n = Math.max(1, r.array?.count ?? 1); const len = rebarLength(r);
      rows.push({
        sheetId: d.id, sheet: sheetName(d.id), host: r.hostId ?? '', pos: r.pos, dia: r.dia, grade: r.grade,
        shape: r.points.length <= 2 ? 'Straight' : 'Bent', count: n, len, total: (len * n) / 1000,
        kg: (len / 1000) * n * kgPerM(r.dia),
      });
    }
  }
  return rows.sort((a, b) => a.sheetId.localeCompare(b.sheetId) || a.pos - b.pos);
}
const f1 = (v: number) => v.toFixed(1), f2 = (v: number) => v.toFixed(2);

export function rebarCsv(): string {
  const rows = rebarRows();
  const head = ['Sheet', 'Host', 'Pos', 'Dia (mm)', 'Grade', 'Shape', 'Count', 'Length each (mm)', 'Total length (m)', 'Weight (kg)'];
  const lines = [head.join(';')];
  for (const r of rows) lines.push([r.sheetId, r.host, r.pos, r.dia, r.grade, r.shape, r.count, f1(r.len), f2(r.total), f2(r.kg)].join(';'));
  const sum = new Map<number, number>();
  for (const r of rows) sum.set(r.dia, (sum.get(r.dia) ?? 0) + r.kg);
  lines.push('', 'Summary by diameter', 'Dia (mm);Weight (kg)');
  for (const d of [...sum.keys()].sort((a, b) => a - b)) lines.push(`${d};${f2(sum.get(d)!)}`);
  lines.push(`Total;${f2(rows.reduce((s, r) => s + r.kg, 0))}`);
  return '﻿' + lines.join('\r\n');
}
export function exportCsv() {
  if (!rebarRows().length) return toast('No rebar in yellow/red sheets');
  download(`${S.project.name.replace(/\W+/g, '_')}_rebar_list.csv`, rebarCsv(), 'text/csv;charset=utf-8');
}
export function showRebarList() {
  const rows = rebarRows();
  const tb = h('table', { class: 'tbl' });
  tb.append(h('tr', {}, ...['Sheet', 'Host', 'Pos', 'Ø', 'Grade', 'Shape', 'Qty', 'Length mm', 'Total m', 'kg'].map((t) => h('th', {}, t))));
  for (const r of rows) tb.append(h('tr', {}, ...[r.sheetId, r.host, r.pos, r.dia, r.grade, r.shape, r.count, f1(r.len), f2(r.total), f2(r.kg)].map((t) => h('td', {}, String(t)))));
  const total = rows.reduce((s, r) => s + r.kg, 0);
  tb.append(h('tr', { class: 'sum' }, h('td', { colspan: '9' }, 'Total weight'), h('td', {}, f2(total))));
  const wrap = h('div', { class: 'tbl-wrap' }, rows.length ? tb : h('p', {}, 'No rebar in yellow/red sheets. Set a rebar sheet to yellow or red in the sheet panel.'));
  modal('Rebar list', wrap, [{ label: 'Export CSV', run: exportCsv }]);
}

// ---------- PDF vector ----------
const PAPER: Record<string, [number, number]> = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] };
const COL: Record<SheetState, [number, number, number]> = { grey: [120, 125, 132], yellow: [214, 150, 0], red: [214, 40, 40] };
const hex = (c: string): [number, number, number] => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export interface PdfOpts { paper: string; orient: 'landscape' | 'portrait' }
const OPT_KEY = 'macplan.pdf';
export const loadPdfOpts = (): PdfOpts => { try { return { paper: 'A3', orient: 'landscape', ...JSON.parse(localStorage.getItem(OPT_KEY) ?? '{}') }; } catch { return { paper: 'A3', orient: 'landscape' }; } };

/** In bản vẽ plan (kèm các view section đặt trong plan) ra PDF vector: có dim và nhãn thép. */
export async function exportPdf(opts: PdfOpts = loadPdfOpts()): Promise<boolean> {
  const layers = displayed().map((d) => ({ d, ps: prims(d.sheet.objects) }));
  const bb = bounds(layers.flatMap((l) => l.ps));
  if (!bb) { toast('Nothing to export: set a sheet to grey/yellow/red first'); return false; }
  const { jsPDF } = await import('jspdf');
  const [a, b] = PAPER[opts.paper] ?? PAPER.A3; const [pw, ph] = opts.orient === 'landscape' ? [a, b] : [b, a];
  const doc = new jsPDF({ orientation: opts.orient, unit: 'mm', format: [pw, ph] });
  const m = 10, tbH = 28, pad = 14;
  const fw = pw - 2 * m - 2 * pad, fh = ph - 2 * m - tbH - 2 * pad;
  const w = bb[2] - bb[0] || 1, hh = bb[3] - bb[1] || 1;
  let scale = annotationScale();
  if (w / scale > fw || hh / scale > fh) scale = SCALES.find((s) => w / s <= fw && hh / s <= fh) ?? 1000;
  const ox = m + pad + (fw - w / scale) / 2, oy = ph - m - tbH - pad - (fh - hh / scale) / 2;
  const X = (u: number) => ox + (u - bb[0]) / scale, Y = (v: number) => oy - (v - bb[1]) / scale;

  const setS = (st: Style) => {
    const c = hex(st.color); doc.setDrawColor(c[0], c[1], c[2]); doc.setFillColor(c[0], c[1], c[2]);
    doc.setLineWidth(typeof st.lw === 'number' ? Math.max(0.18, st.lw / scale) : st.lw === 'thin' ? 0.13 : st.lw === 'norm' ? 0.25 : 0.5);
    doc.setLineDashPattern(st.dash ? [1.5, 1] : [], 0);
  };
  const pen: Pen = {
    ann: scale,
    poly(pts: P2[], closed, st) { setS(st); for (let i = 1; i < pts.length; i++) doc.line(X(pts[i - 1][0]), Y(pts[i - 1][1]), X(pts[i][0]), Y(pts[i][1])); if (closed && pts.length > 2) doc.line(X(pts[pts.length - 1][0]), Y(pts[pts.length - 1][1]), X(pts[0][0]), Y(pts[0][1])); doc.setLineDashPattern([], 0); },
    dot(c, r, filled, st) { setS(st); doc.circle(X(c[0]), Y(c[1]), Math.max(0.3, r / scale), filled ? 'F' : 'S'); },
    fillPoly(pts, color) { const c = hex(color); doc.setFillColor(c[0], c[1], c[2]); const xs = pts.map((p) => X(p[0])), ys = pts.map((p) => Y(p[1])); doc.lines(pts.slice(1).map((_, i) => [xs[i + 1] - xs[i], ys[i + 1] - ys[i]] as [number, number]).concat([[xs[0] - xs[pts.length - 1], ys[0] - ys[pts.length - 1]]]), xs[0], ys[0], [1, 1], 'F', true); },
    text(p, t, o) { const c = hex(o.color); doc.setTextColor(c[0], c[1], c[2]); doc.setFontSize((o.size ?? 2.5) * 2.835); doc.text(t, X(p[0]), Y(p[1]), { align: o.align ?? 'left', baseline: o.base ?? 'bottom', angle: o.rot ? 90 : 0 }); },
  };

  doc.setLineWidth(0.5); doc.setDrawColor(0); doc.rect(m, m, pw - 2 * m, ph - 2 * m);
  const colorOfSheet = (id: string) => { const l = layers.find((q) => q.d.id === id); const c = COL[l?.d.state ?? 'grey']; return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join(''); };
  const secLayers = layers.map((l) => ({ sheetId: l.d.id, state: l.d.state, objs: l.d.sheet.objects }));
  for (const { d, ps } of layers) {
    const col = colorOfSheet(d.id);
    for (const p of ps) {
      if (p.cls === 'section' || p.cls === 'secbox' || p.cls === 'secview') continue;
      setS({ color: col, lw: p.cls === 'rebar' ? (p as Prim).dia ?? 8 : 'norm' });
      for (let i = 1; i < p.pts.length; i++) doc.line(X(p.pts[i - 1][0]), Y(p.pts[i - 1][1]), X(p.pts[i][0]), Y(p.pts[i][1]));
      if (p.closed) doc.line(X(p.pts[p.pts.length - 1][0]), Y(p.pts[p.pts.length - 1][1]), X(p.pts[0][0]), Y(p.pts[0][1]));
    }
    paintAnnotations(pen, d.sheet.objects.filter((o) => o.type !== 'section'), col);
    for (const o of d.sheet.objects) if (o.type === 'section') {
      paintSectionMarker(pen, o, col);
      paintSectionView(pen, o, computeSection(o, secLayers), colorOfSheet, col);
    }
  }
  // khung tên
  doc.setDrawColor(0); doc.setTextColor(0); doc.setLineWidth(0.35); doc.setLineDashPattern([], 0);
  const ty = ph - m - tbH;
  doc.rect(m, ty, pw - 2 * m, tbH);
  doc.setFontSize(14); doc.text(S.project.name, m + 4, ty + 10);
  doc.setFontSize(9);
  doc.text(`Plan with ${layers.flatMap((l) => l.d.sheet.objects).filter((o) => o.type === 'section').length} section view(s)`, m + 4, ty + 18);
  doc.text(`Sheets: ${layers.map((l) => l.d.id).join(', ')}`, m + 4, ty + 24);
  doc.text(`Scale 1:${scale}`, pw - m - 60, ty + 10);
  doc.text(`Date: ${new Date().toISOString().slice(0, 10)}`, pw - m - 60, ty + 18);
  doc.text(`Paper: ${opts.paper} ${opts.orient}   Red sheet: ${redId() ?? '-'}`, pw - m - 100, ty + 24);
  doc.save(`${S.project.name.replace(/\W+/g, '_')}_plan.pdf`);
  return true;
}

export function showPdfDialog() {
  const o = loadPdfOpts();
  const paper = h('select', {}, ...Object.keys(PAPER).map((k) => { const op = h('option', { value: k }, k); if (k === o.paper) op.selected = true; return op; }));
  const orient = h('select', {}, ...(['landscape', 'portrait'] as const).map((k) => { const op = h('option', { value: k }, k); if (k === o.orient) op.selected = true; return op; }));
  const info = h('p', { class: 'dim' }, `Scale follows the annotation scale (1:${annotationScale()}); it is raised automatically if the drawing does not fit the paper. Section views placed in the plan are included.`);
  const form = h('div', { class: 'newform' }, h('label', {}, 'Paper', paper), h('label', {}, 'Orientation', orient));
  const body = h('div', {}, form, info);
  let close = () => {};
  close = modal('Export drawing PDF', body, [{
    label: 'Export PDF', run: () => {
      const opts: PdfOpts = { paper: paper.value, orient: orient.value as PdfOpts['orient'] };
      try { localStorage.setItem(OPT_KEY, JSON.stringify(opts)); } catch { /* bỏ qua */ }
      close(); exportPdf(opts).then((ok) => ok && toast('PDF exported')).catch((e) => toast(String(e?.message ?? e)));
    },
  }]);
}
