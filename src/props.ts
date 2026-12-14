import { h } from './dom';
import { rebarRows } from './export';
import { fmtNum, findNode, on, redId, S, sheetName } from './store';

export function createProps(): HTMLElement {
  const el = h('div', { class: 'props' });
  const kv = (k: string, v: string | number) => h('div', { class: 'kv' }, h('span', {}, k), h('b', {}, String(v)));
  function render() {
    const out: Node[] = [h('div', { class: 'panel-title' }, 'Properties')];
    out.push(h('div', { class: 'grp' }, 'Project'), kv('Name', S.project.name), kv('Units', S.ui.units), kv('Annotation scale (default)', '1:' + S.project.annotationScale));
    const r = redId();
    out.push(h('div', { class: 'grp' }, 'Red sheet'), kv('Active', r ? `${r} · ${sheetName(r)}` : 'none (set one sheet to red to edit)'));
    const tn = S.ui.treeSel && findNode(S.ui.treeSel);
    if (tn && tn.node.type === 'sheet') {
      const sh = S.sheets[tn.node.id];
      out.push(h('div', { class: 'grp' }, 'Selected sheet'), kv('ID', tn.node.id), kv('Name', tn.node.name), kv('Type', sh?.kind ?? '?'),
        kv('State', S.project.states[tn.node.id] ?? 'off'), kv('Objects', sh?.objects.length ?? 0), kv('Annotation scale', '1:' + (sh?.annotationScale ?? '-')));
    }
    if (S.sel) {
      const o = S.sheets[S.sel.sheetId]?.objects.find((x) => x.id === S.sel!.objId);
      if (o) {
        out.push(h('div', { class: 'grp' }, `Object ${o.id} (${S.sel.sheetId})`), kv('Type', o.type));
        if (o.type === 'concrete') out.push(kv('Name', o.name), kv('Kind', o.kind), kv('Size', o.size.map(fmtNum).join(' × ')), kv('Grade', o.grade ?? '-'), kv('Exposure', o.exposure ?? '-'));
        if (o.type === 'rebar') out.push(kv('Pos', o.pos), kv('Dia', 'Ø' + o.dia), kv('Grade', o.grade), kv('Cover', o.cover), kv('Host', o.hostId ?? '-'), kv('Count', o.array?.count ?? 1));
        if (o.type === 'line') out.push(kv('A', o.a.map(fmtNum).join(', ')), kv('B', o.b.map(fmtNum).join(', ')));
      }
    }
    const rows = rebarRows();
    out.push(h('div', { class: 'grp' }, 'Rebar (yellow + red)'), kv('Items', rows.length), kv('Total weight', rows.reduce((s, x) => s + x.kg, 0).toFixed(1) + ' kg'));
    el.replaceChildren(...out);
  }
  on(['project', 'sheets', 'states', 'selection', 'tree', 'ui'], render);
  render();
  return el;
}
