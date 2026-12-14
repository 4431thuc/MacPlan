import { commands, run } from './commands';
import { download } from './io';
import { h, modal, toast } from './dom';

export const DEFAULTS: Record<string, string> = {
  'file.save': 'Ctrl+S', 'file.open': 'Ctrl+O', 'file.new': 'Ctrl+Alt+N',
  'edit.undo': 'Ctrl+Z', 'edit.redo': 'Ctrl+Y', 'edit.delete': 'Delete', 'edit.cancel': 'Escape',
  'tool.select': 'V', 'tool.line': 'L', 'tool.polyline': 'P', 'tool.rect': 'R', 'tool.circle': 'C', 'tool.arc': 'A', 'tool.section': 'S',
  'tool.move': 'M', 'tool.copy': 'K', 'tool.rotate': 'Q', 'tool.trim': 'T', 'tool.extend': 'X', 'tool.offset': 'O', 'edit.selectAll': 'Ctrl+A',
  'view.extents': 'Z',
  'view.ortho': 'F8', 'view.snap': 'F3', 'view.grid': 'F7', 'view.polar': 'F10',
  'view.l1': 'Alt+1', 'view.l2': 'Alt+2',
  'export.pdf': 'Ctrl+P',
};
const LS = 'macplan.shortcuts';
let map: Record<string, string> = { ...DEFAULTS };
try { Object.assign(map, JSON.parse(localStorage.getItem(LS) ?? '{}')); } catch { /* bỏ qua */ }
const persist = () => { try { localStorage.setItem(LS, JSON.stringify(map)); } catch { /* bỏ qua */ } };
export const keyOf = (id: string) => map[id] ?? '';

export function combo(e: KeyboardEvent): string | null {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return null;
  const p: string[] = [];
  if (e.ctrlKey || e.metaKey) p.push('Ctrl'); if (e.altKey) p.push('Alt'); if (e.shiftKey && e.key.length > 1) p.push('Shift');
  p.push(e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key);
  return p.join('+');
}

export function installShortcuts() {
  window.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest?.('input,select,textarea,[contenteditable]') && !(e.ctrlKey || e.metaKey)) return;
    if (document.body.classList.contains('recording')) return;
    const c = combo(e); if (!c) return;
    const id = Object.keys(map).find((k) => map[k] === c);
    if (id && commands[id]) { e.preventDefault(); run(id); }
  });
}

export function showShortcuts() {
  const tb = h('table', { class: 'tbl' });
  const render = () => {
    tb.replaceChildren(h('tr', {}, h('th', {}, 'Command'), h('th', {}, 'Id'), h('th', {}, 'Shortcut'), h('th', {}, '')));
    for (const id of Object.keys(DEFAULTS).concat(Object.keys(map).filter((k) => !(k in DEFAULTS)))) {
      const b = h('button', { class: 'btn key' }, map[id] || '—');
      b.onclick = () => {
        b.textContent = 'press key… (Esc cancel)'; document.body.classList.add('recording');
        const h2 = (e: KeyboardEvent) => {
          e.preventDefault(); e.stopPropagation(); const c = combo(e); if (!c) return;
          window.removeEventListener('keydown', h2, true); setTimeout(() => document.body.classList.remove('recording'), 0);
          if (c !== 'Escape') {
            const other = Object.keys(map).find((k) => map[k] === c && k !== id);
            if (other) { map[other] = ''; toast(`"${c}" was used by ${other}, now unassigned`); }
            map[id] = c; persist();
          }
          render();
        };
        window.addEventListener('keydown', h2, true);
      };
      const r = h('button', { class: 'btn' }, 'Reset'); r.onclick = () => { map[id] = DEFAULTS[id] ?? ''; persist(); render(); };
      tb.append(h('tr', {}, h('td', {}, commands[id]?.label ?? id), h('td', { class: 'dim' }, id), h('td', {}, b), h('td', {}, r)));
    }
  };
  render();
  const exp = h('button', { class: 'btn' }, 'Export JSON'); exp.onclick = () => download('macplan-shortcuts.json', JSON.stringify(map, null, 1), 'application/json');
  const imp = h('button', { class: 'btn' }, 'Import JSON');
  imp.onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json'; i.onchange = async () => { try { map = { ...DEFAULTS, ...JSON.parse(await i.files![0].text()) }; persist(); render(); } catch { toast('Invalid file'); } }; i.click(); };
  const rst = h('button', { class: 'btn' }, 'Reset all'); rst.onclick = () => { map = { ...DEFAULTS }; persist(); render(); };
  modal('Settings › Keyboard shortcuts', h('div', {}, h('div', { class: 'row-btns' }, exp, imp, rst), h('div', { class: 'tbl-wrap' }, tb)), []);
}
