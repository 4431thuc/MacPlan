import { h, toast } from './dom';
import { rebarRows } from './export';
import { describe } from './geom';
import { canEdit, findNode, on, redId, S, selObjs, sheetName, transact, UNIT_F } from './store';
import type { Obj, V3 } from './types';

const GRADES = ['C16/20', 'C20/25', 'C25/30', 'C30/37', 'C35/45', 'C40/50', 'C45/55', 'C50/60'];
const EXPOSURE = ['X0', 'XC1', 'XC2', 'XC3', 'XC4', 'XD1', 'XD2', 'XD3', 'XS1', 'XS2', 'XS3'];
const DIAS = [6, 8, 10, 12, 14, 16, 20, 25, 28, 32, 40];
const STEEL = ['B500A', 'B500B', 'B500C'];

export function createProps(): HTMLElement {
  const el = h('div', { class: 'props' });
  const kv = (k: string, v: string | number) => h('div', { class: 'kv' }, h('span', {}, k), h('b', {}, String(v)));
  const grp = (t: string) => h('div', { class: 'grp' }, t);

  /** Một dòng nhập: nhãn + các ô; commit khi đổi giá trị. */
  const row = (label: string, ...inputs: HTMLElement[]) => h('div', { class: 'pf' }, h('span', {}, label), h('div', { class: 'pf-in' }, ...inputs));
  const fmtIn = (mm: number, len: boolean) => (len ? String(+(mm / UNIT_F[S.ui.units]).toFixed(S.ui.units === 'mm' ? 2 : 4)) : String(+mm.toFixed(3)));
  const numIn = (v: number, set: (n: number) => void, ro: boolean, len = true) => {
    const i = h('input', { type: 'text', inputmode: 'decimal', value: fmtIn(v, len) });
    i.disabled = ro;
    i.onchange = () => { const n = parseFloat(i.value.replace(',', '.')); if (isNaN(n)) { i.value = fmtIn(v, len); return; } set(len ? n * UNIT_F[S.ui.units] : n); };
    i.onkeydown = (e) => { if (e.key === 'Enter') i.blur(); };
    return i;
  };
  const strIn = (v: string, set: (s: string) => void, ro: boolean, list?: string) => {
    const i = h('input', { type: 'text', value: v }); i.disabled = ro; if (list) i.setAttribute('list', list);
    i.onchange = () => set(i.value.trim()); i.onkeydown = (e) => { if (e.key === 'Enter') i.blur(); };
    return i;
  };
  const selIn = (v: string, opts: [string, string][], set: (s: string) => void, ro: boolean) => {
    const s = h('select', {}, ...opts.map(([val, lab]) => { const o = h('option', { value: val }, lab); if (val === v) o.selected = true; return o; }));
    if (!opts.some(([val]) => val === v)) s.prepend(h('option', { value: v, selected: 'true' }, v));
    s.disabled = ro; s.onchange = () => set(s.value); return s;
  };
  const vec3 = (label: string, v: V3, set: (n: V3) => void, ro: boolean) =>
    row(label, ...[0, 1, 2].map((k) => numIn(v[k], (n) => { const c = [...v] as V3; c[k] = n; set(c); }, ro)));

  function editor(sheetId: string, o: Obj): HTMLElement[] {
    const ro = !canEdit(sheetId);
    const ed = (fn: (x: any) => void) => { if (!transact([sheetId], () => fn(S.sheets[sheetId].objects.find((q) => q.id === o.id)))) toast('Set the sheet to yellow/red to edit'); }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const out: HTMLElement[] = [];
    if (o.type === 'concrete') {
      out.push(row('Name', strIn(o.name, (s) => ed((x) => (x.name = s)), ro)),
        row('Kind', selIn(o.kind, [['beam', 'Beam'], ['column', 'Column'], ['slab', 'Slab'], ['footing', 'Footing']], (s) => ed((x) => (x.kind = s)), ro)),
        vec3('Position', o.min, (v) => ed((x) => (x.min = v)), ro), vec3('Size', o.size, (v) => ed((x) => (x.size = v.map((q) => Math.max(1, q)))), ro),
        row('Concrete', selIn(o.grade ?? 'C30/37', GRADES.map((g) => [g, g]), (s) => ed((x) => (x.grade = s)), ro)),
        row('Exposure', selIn(o.exposure ?? 'XC1', EXPOSURE.map((g) => [g, g]), (s) => ed((x) => (x.exposure = s)), ro)));
    } else if (o.type === 'rebar') {
      const hosts = new Set<string>(); for (const sh of Object.values(S.sheets)) for (const q of sh.objects) if (q.type === 'concrete') hosts.add(q.id);
      const dl = h('datalist', { id: 'hostlist' }, ...[...hosts].map((x) => h('option', { value: x })));
      out.push(dl, row('Pos', numIn(o.pos, (n) => ed((x) => (x.pos = Math.max(1, Math.round(n)))), ro, false)),
        row('Dia Ø', selIn(String(o.dia), DIAS.map((d) => [String(d), 'Ø' + d]), (s) => ed((x) => (x.dia = +s)), ro)),
        row('Steel', selIn(o.grade, STEEL.map((g) => [g, g]), (s) => ed((x) => (x.grade = s)), ro)),
        row('Cover', numIn(o.cover, (n) => ed((x) => (x.cover = Math.max(0, n))), ro)),
        row('Host id', strIn(o.hostId ?? '', (s) => ed((x) => (x.hostId = s || undefined)), ro, 'hostlist')),
        row('Count', numIn(o.array?.count ?? 1, (n) => ed((x) => { const c = Math.max(1, Math.round(n)); x.array = c > 1 ? { count: c, step: x.array?.step ?? [0, 100, 0] } : undefined; }), ro, false)));
      if (o.array) out.push(vec3('Step', o.array.step, (v) => ed((x) => { if (x.array) x.array.step = v; }), ro));
      out.push(grp('Points'), ...pointsEditor(o.points, (pts) => ed((x) => (x.points = pts)), ro, 2));
    } else if (o.type === 'line') out.push(vec3('Start', o.a, (v) => ed((x) => (x.a = v)), ro), vec3('End', o.b, (v) => ed((x) => (x.b = v)), ro));
    else if (o.type === 'poly') {
      const cl = h('input', { type: 'checkbox' }); cl.checked = o.closed; cl.disabled = ro; cl.onchange = () => ed((x) => (x.closed = cl.checked));
      out.push(row('Closed', cl), grp('Points'), ...pointsEditor(o.pts, (pts) => ed((x) => (x.pts = pts)), ro, 2));
    } else if (o.type === 'circle') out.push(vec3('Center', o.c, (v) => ed((x) => (x.c = v)), ro), row('Radius', numIn(o.r, (n) => ed((x) => (x.r = Math.max(0.1, n))), ro)));
    else if (o.type === 'arc') out.push(vec3('Center', o.c, (v) => ed((x) => (x.c = v)), ro), row('Radius', numIn(o.r, (n) => ed((x) => (x.r = Math.max(0.1, n))), ro)),
      row('Angles °', numIn(o.a0, (n) => ed((x) => (x.a0 = n)), ro, false), numIn(o.a1, (n) => ed((x) => (x.a1 = n)), ro, false)));
    else if (o.type === 'section') {
      out.push(row('Name', strIn(o.name, (s) => ed((x) => (x.name = s || x.name)), ro)),
        row('Start xy', numIn(o.p1[0], (n) => ed((x) => (x.p1 = [n, x.p1[1]])), ro), numIn(o.p1[1], (n) => ed((x) => (x.p1 = [x.p1[0], n])), ro)),
        row('End xy', numIn(o.p2[0], (n) => ed((x) => (x.p2 = [n, x.p2[1]])), ro), numIn(o.p2[1], (n) => ed((x) => (x.p2 = [x.p2[0], n])), ro)),
        row('View side', selIn(String(o.side), [['1', 'Left of start→end'], ['-1', 'Right of start→end']], (s) => ed((x) => (x.side = +s)), ro)),
        row('Depth', numIn(o.depth, (n) => ed((x) => (x.depth = Math.max(1, n))), ro)),
        row('Z from / to', numIn(o.z0, (n) => ed((x) => (x.z0 = n)), ro), numIn(o.z1, (n) => ed((x) => (x.z1 = n)), ro)),
        row('View place', numIn(o.place[0], (n) => ed((x) => (x.place = [n, x.place[1]])), ro), numIn(o.place[1], (n) => ed((x) => (x.place = [x.place[0], n])), ro)));
    }
    return out;
  }
  function pointsEditor(pts: V3[], set: (p: V3[]) => void, ro: boolean, min: number): HTMLElement[] {
    const out: HTMLElement[] = [];
    pts.forEach((p, i) => {
      const del = h('button', { class: 'mini', title: 'Delete point' }, '✕'); del.disabled = ro || pts.length <= min;
      del.onclick = () => set(pts.filter((_, k) => k !== i));
      out.push(h('div', { class: 'pf pt' }, h('span', {}, String(i + 1)), h('div', { class: 'pf-in' }, ...[0, 1, 2].map((k) => numIn(p[k], (n) => { const c = pts.map((q) => [...q] as V3); c[i][k] = n; set(c); }, ro)), del)));
    });
    const add = h('button', { class: 'btn sm' }, '+ point'); add.disabled = ro;
    add.onclick = () => { const l = pts[pts.length - 1]; set([...pts, [l[0] + 100, l[1], l[2]]]); };
    out.push(h('div', { class: 'pf' }, h('span', {}), add));
    return out;
  }
  /** Sửa hàng loạt khi chọn nhiều đối tượng cùng loại. */
  function bulk(items: ReturnType<typeof selObjs>): HTMLElement[] {
    const ok = items.filter((x) => canEdit(x.sheetId)); const ro = !ok.length;
    const ed = (fn: (o: any) => void) => { if (!transact(ok.map((x) => x.sheetId), () => ok.forEach((x) => fn(S.sheets[x.sheetId].objects.find((q) => q.id === x.obj.id))))) toast('Selected objects are not editable'); }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const types = new Set(items.map((x) => x.obj.type)); const out: HTMLElement[] = [];
    if (types.size === 1 && types.has('rebar')) {
      out.push(row('Dia Ø', selIn('', [['', '—'], ...DIAS.map((d) => [String(d), 'Ø' + d] as [string, string])], (s) => s && ed((x) => (x.dia = +s)), ro)),
        row('Steel', selIn('', [['', '—'], ...STEEL.map((g) => [g, g] as [string, string])], (s) => s && ed((x) => (x.grade = s)), ro)),
        row('Cover', numIn(0, (n) => ed((x) => (x.cover = Math.max(0, n))), ro)));
    }
    if (types.size === 1 && types.has('concrete')) {
      out.push(row('Concrete', selIn('', [['', '—'], ...GRADES.map((g) => [g, g] as [string, string])], (s) => s && ed((x) => (x.grade = s)), ro)),
        row('Exposure', selIn('', [['', '—'], ...EXPOSURE.map((g) => [g, g] as [string, string])], (s) => s && ed((x) => (x.exposure = s)), ro)));
    }
    return out;
  }

  function render() {
    const out: Node[] = [h('div', { class: 'panel-title' }, 'Properties')];
    const items = selObjs();
    if (items.length === 1) {
      const { sheetId, obj } = items[0];
      out.push(grp(`${obj.type} ${obj.id} · ${sheetId}`));
      if (!canEdit(sheetId)) out.push(h('div', { class: 'note' }, 'Read only: set this sheet to yellow or red (cell in the sheet panel) to edit.'));
      out.push(...editor(sheetId, obj));
    } else if (items.length > 1) {
      const counts: Record<string, number> = {}; for (const x of items) counts[x.obj.type] = (counts[x.obj.type] ?? 0) + 1;
      out.push(grp(`${items.length} objects selected`), ...Object.entries(counts).map(([k, v]) => kv(k, v)), ...bulk(items));
      out.push(h('div', { class: 'note' }, 'Use Move / Copy / Rotate on the whole selection, or Delete.'));
    }
    out.push(grp('Project'), kv('Name', S.project.name), kv('Units', S.ui.units), kv('Annotation scale (default)', '1:' + S.project.annotationScale));
    const r = redId();
    out.push(grp('Red sheet'), kv('Active', r ? `${r} · ${sheetName(r)}` : 'none (set one sheet to red to create objects)'));
    const tn = S.ui.treeSel && findNode(S.ui.treeSel);
    if (tn && tn.node.type === 'sheet') {
      const sh = S.sheets[tn.node.id];
      out.push(grp('Selected sheet'), kv('ID', tn.node.id), kv('Name', tn.node.name), kv('Type', sh?.kind ?? '?'),
        kv('State', S.project.states[tn.node.id] ?? 'off'), kv('Objects', sh?.objects.length ?? 0), kv('Annotation scale', '1:' + (sh?.annotationScale ?? '-')));
    }
    const rows = rebarRows();
    out.push(grp('Rebar (yellow + red)'), kv('Items', rows.length), kv('Total weight', rows.reduce((s, x) => s + x.kg, 0).toFixed(1) + ' kg'));
    if (items.length === 1) out.push(h('div', { class: 'note dim' }, describe(items[0].obj, items[0].sheetId)));
    el.replaceChildren(...out);
  }
  on(['project', 'sheets', 'states', 'selection', 'tree'], render);
  on('ui', () => { if (!el.contains(document.activeElement)) render(); });
  render();
  return el;
}
