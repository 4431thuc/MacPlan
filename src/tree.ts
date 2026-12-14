import { h, toast } from './dom';
import {
  addFolder, addSheet, duplicateNode, emit, findNode, moveNode, on, removeNode, renameNode, S, setState, toggleFlag,
} from './store';
import type { SheetState, TreeNode } from './types';

let query = '', filter = '';
const stOf = (id: string): SheetState | '' => S.project.states[id] ?? '';
const STL: Record<string, string> = { red: 'Red · create + edit', yellow: 'Yellow · edit', grey: 'Grey · view only', '': 'Off' };

function visible(n: TreeNode): boolean {
  const q = query.trim().toLowerCase();
  if (n.type === 'sheet') {
    if (filter && (filter === 'off' ? stOf(n.id) !== '' : stOf(n.id) !== filter)) return false;
    return !q || (n.name + ' ' + n.id).toLowerCase().includes(q);
  }
  return (!q && !filter) || n.children!.some(visible) || (!filter && n.name.toLowerCase().includes(q));
}

export function createTree(): HTMLElement {
  const el = h('div', { class: 'tree' });
  const list = h('div', { class: 'tree-list' });
  const sel = () => (S.ui.treeSel ? findNode(S.ui.treeSel) : null);
  const parentForNew = () => { const f = sel(); return f ? (f.node.type === 'folder' ? f.node.id : f.parent?.id) : undefined; };
  const btn = (t: string, tip: string, fn: () => void) => { const b = h('button', { class: 'btn sm', title: tip }, t); b.onclick = fn; return b; };
  const search = h('input', { class: 'search', placeholder: 'Search sheets…', type: 'search' });
  search.oninput = () => { query = search.value; render(); };
  const fsel = h('select', { class: 'fsel', title: 'Filter by state' },
    ...[['', 'All'], ['red', 'Red'], ['yellow', 'Yellow'], ['grey', 'Grey'], ['off', 'Off']].map(([v, l]) => h('option', { value: v }, l)));
  fsel.onchange = () => { filter = fsel.value; render(); };
  const bar = h('div', { class: 'tree-bar' },
    btn('+ Folder', 'New folder in the selected folder', () => { const n = addFolder(parentForNew()); S.ui.treeSel = n.id; emit('tree'); }),
    btn('+ Model', 'New model sheet', () => { const n = addSheet(parentForNew(), 'model'); S.ui.treeSel = n.id; emit('tree'); }),
    btn('+ Layout', 'New layout sheet', () => { const n = addSheet(parentForNew(), 'layout'); S.ui.treeSel = n.id; emit('tree'); }),
    btn('Copy', 'Duplicate selected sheet', () => { if (S.ui.treeSel) duplicateNode(S.ui.treeSel); }),
    btn('Delete', 'Delete selected', () => {
      const f = sel(); if (!f) return;
      if (confirm(`Delete "${f.node.name}"${f.node.type === 'folder' ? ' and everything inside' : ''}?`)) { removeNode(f.node.id); S.ui.treeSel = ''; emit('tree'); }
    }));
  el.append(h('div', { class: 'panel-title' }, 'Sheets'), bar, h('div', { class: 'tree-filter' }, search, fsel), list);

  function row(n: TreeNode, depth: number): HTMLElement {
    const st = n.type === 'sheet' ? stOf(n.id) : '';
    const r = h('div', { class: 'trow' + (S.ui.treeSel === n.id ? ' sel' : '') + (n.hidden ? ' hid' : '') });
    r.draggable = true; r.dataset.id = n.id; r.style.paddingLeft = 6 + depth * 14 + 'px';
    if (n.type === 'folder') {
      const c = h('span', { class: 'caret' }, n.open || query || filter ? '▾' : '▸');
      c.onclick = (e) => { e.stopPropagation(); n.open = !n.open; emit('tree'); };
      r.append(c, h('span', { class: 'ico' }, '▣'));
    } else {
      // 3 ô màu nhanh: đỏ · vàng · xám. Bấm ô chưa chọn = đặt trạng thái; bấm lại ô đang chọn = tắt (Off).
      const tri = h('span', { class: 'tri' });
      for (const v of ['grey', 'yellow', 'red'] as const) {
        const dis = !!n.locked && v !== 'grey';
        const c = h('button', { class: `cell c-${v}${st === v ? ' on' : ''}${dis ? ' dis' : ''}`, title: `${STL[v]}${st === v ? ' — click again to turn off' : ''}${dis ? ' (locked)' : ''}` });
        c.onclick = (e) => {
          e.stopPropagation();
          if (S.sheets[n.id]?.kind === 'layout' && v !== 'grey') return toast('Layout editing comes in phase 4');
          const err = setState(n.id, st === v ? null : v); if (err) toast(err);
        };
        tri.append(c);
      }
      r.append(tri, h('span', { class: 'idtag' }, n.id));
    }
    const name = h('span', { class: 'nm' }, n.name);
    name.ondblclick = (e) => {
      e.stopPropagation();
      const i = h('input', { class: 'rename', value: n.name }); name.replaceWith(i); i.focus(); i.select();
      const done = (ok: boolean) => { if (ok) renameNode(n.id, i.value); else render(); };
      i.onkeydown = (ev) => { if (ev.key === 'Enter') done(true); if (ev.key === 'Escape') done(false); };
      i.onblur = () => done(true);
    };
    r.append(name);
    const hb = h('button', { class: 'mini', title: n.hidden ? 'Show' : 'Hide' }, n.hidden ? '◌' : '◉'); hb.onclick = (e) => { e.stopPropagation(); toggleFlag(n.id, 'hidden'); };
    const lb = h('button', { class: 'mini' + (n.locked ? ' on' : ''), title: n.locked ? 'Unlock' : 'Lock' }, n.locked ? '🔒' : '🔓'); lb.onclick = (e) => { e.stopPropagation(); toggleFlag(n.id, 'locked'); };
    if (n.type === 'sheet') r.append(hb, lb);
    r.onclick = () => { S.ui.treeSel = n.id; emit('tree'); };
    // kéo thả
    r.ondragstart = (e) => { e.dataTransfer?.setData('text/plain', n.id); };
    r.ondragover = (e) => { e.preventDefault(); r.classList.add('over'); };
    r.ondragleave = () => r.classList.remove('over');
    r.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); r.classList.remove('over'); const id = e.dataTransfer?.getData('text/plain'); if (id && id !== n.id) moveNode(id, n.id, n.type === 'folder'); };
    return r;
  }
  function rec(nodes: TreeNode[], depth: number, out: HTMLElement[]) {
    for (const n of nodes) {
      if (!visible(n)) continue;
      out.push(row(n, depth));
      if (n.type === 'folder' && (n.open || query || filter)) rec(n.children!, depth + 1, out);
    }
  }
  function render() {
    const rows: HTMLElement[] = []; rec(S.project.tree, 0, rows); list.replaceChildren(...rows);
    if (!rows.length) list.append(h('div', { class: 'empty' }, S.project.tree.length ? 'No sheets match.' : 'Empty project. Add a folder or sheet with the buttons above.'));
  }
  list.ondragover = (e) => e.preventDefault();
  list.ondrop = (e) => { const id = e.dataTransfer?.getData('text/plain'); if (id) moveNode(id, null, false); };
  on(['tree', 'project', 'states'], render);
  render();
  return el;
}
