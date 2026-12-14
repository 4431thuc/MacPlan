import { bounds, kgPerM, prims, rebarLength, SCALES, VIEW_NAMES, type Prim, type ViewKind } from './geom';
import { annotationScale, displayed, redId, S, sheetName } from './store';
import type { RebarObj } from './types';
import { download } from './io';
import { h, modal, toast } from './dom';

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
const COL = { grey: [120, 125, 132], yellow: [214, 150, 0], red: [214, 40, 40] } as const;

export async function exportPdf(kind: ViewKind = 'plan', paper = 'A3'): Promise<boolean> {
  if (kind === '3d') kind = 'plan';
  const layers = displayed().map((d) => ({ d, ps: prims(kind, d.sheet.objects) }));
  const all: Prim[] = layers.flatMap((l) => l.ps);
  const bb = bounds(all);
  if (!bb) { toast('Nothing to export: set a sheet to grey/yellow/red first'); return false; }
  const { jsPDF } = await import('jspdf');
  const [pw, ph] = PAPER[paper];
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [pw, ph] });
  const m = 10, tbH = 28;
  const fw = pw - 2 * m - 30, fh = ph - 2 * m - tbH - 30; // vùng vẽ (chừa chỗ dim/label)
  const w = bb[2] - bb[0] || 1, hh = bb[3] - bb[1] || 1;
  let scale = annotationScale();
  if (w / scale > fw || hh / scale > fh) scale = SCALES.find((s) => w / s <= fw && hh / s <= fh) ?? 1000;
  const ox = m + 15 + (fw - w / scale) / 2, oy = ph - m - tbH - 15 - (fh - hh / scale) / 2; // góc dưới-trái của hình
  const X = (u: number) => ox + (u - bb[0]) / scale, Y = (v: number) => oy - (v - bb[1]) / scale;

  doc.setLineWidth(0.5); doc.setDrawColor(0); doc.rect(m, m, pw - 2 * m, ph - 2 * m);
  for (const { d, ps } of layers) {
    const c = COL[d.state];
    doc.setDrawColor(c[0], c[1], c[2]); doc.setTextColor(c[0], c[1], c[2]);
    for (const p of ps) {
      doc.setLineWidth(p.cls === 'rebar' ? Math.max(0.18, (p.dia ?? 8) / scale) : 0.35);
      const pts = p.pts.map(([u, v]) => [X(u), Y(v)] as const);
      for (let i = 1; i < pts.length; i++) doc.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
      if (p.closed) doc.line(pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1]);
    }
    // nhãn: chữ 2.5 mm trên giấy
    doc.setFontSize(7.1); // 2.5 mm
    for (const o of d.sheet.objects) {
      if (o.type === 'concrete') {
        const p = ps.find((q) => q.obj === o)!; const b = bounds([p])!;
        doc.text(`${o.name} ${Math.round(b[2] - b[0])}×${Math.round(b[3] - b[1])}`, X((b[0] + b[2]) / 2), Y((b[1] + b[3]) / 2), { align: 'center' });
      } else if (o.type === 'rebar') {
        const first = prims(kind, [{ ...o, array: undefined }])[0]; const b = bounds([first])!;
        const n = Math.max(1, o.array?.count ?? 1);
        doc.text(`${o.pos}: ${n}Ø${o.dia}`, X(b[0]), Y(b[3]) - 1.5);
      }
    }
  }
  // khung tên
  doc.setDrawColor(0); doc.setTextColor(0); doc.setLineWidth(0.35);
  const ty = ph - m - tbH;
  doc.rect(m, ty, pw - 2 * m, tbH);
  doc.setFontSize(14); doc.text(S.project.name, m + 4, ty + 10);
  doc.setFontSize(9);
  doc.text(`View: ${VIEW_NAMES[kind]}`, m + 4, ty + 18);
  doc.text(`Sheets: ${layers.map((l) => l.d.id).join(', ')}`, m + 4, ty + 24);
  doc.text(`Scale 1:${scale}`, pw - m - 60, ty + 10);
  doc.text(`Date: ${new Date().toISOString().slice(0, 10)}`, pw - m - 60, ty + 18);
  doc.text(`Paper: ${paper}   Units: mm   Red sheet: ${redId() ?? '-'}`, pw - m - 100, ty + 24);
  doc.save(`${S.project.name.replace(/\W+/g, '_')}_${kind}.pdf`);
  return true;
}
