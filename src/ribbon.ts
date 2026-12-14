import { run } from './commands';
import { h } from './dom';
import { on, S } from './store';
import { keyOf } from './shortcuts';

interface Item { label: string; icon: string; cmd?: string; on?: () => boolean; label2?: () => string }
interface Group { title: string; items: Item[] }
const off = (label: string, icon: string): Item => ({ label, icon });

const TABS: Record<string, Group[]> = {
  File: [
    { title: 'Project', items: [{ label: 'New', icon: '▢', cmd: 'file.new' }, { label: 'Open', icon: '📂', cmd: 'file.open' }, { label: 'Open file', icon: '📄', cmd: 'file.openBundle' }, { label: 'Save', icon: '💾', cmd: 'file.save' }, { label: 'Download', icon: '⬇', cmd: 'file.saveBundle' }, { label: 'Sample', icon: '★', cmd: 'file.sample' }] },
    { title: 'Settings', items: [{ label: 'Shortcuts', icon: '⌨', cmd: 'file.shortcuts' }, { label: 'About', icon: 'ⓘ', cmd: 'help.about' }] },
  ],
  View: [
    { title: 'Windows', items: [{ label: '1', icon: '▭', cmd: 'view.l1', on: () => S.ui.layout === '1' }, { label: '2', icon: '◫', cmd: 'view.l2', on: () => S.ui.layout === '2' }, { label: '3', icon: '◧', cmd: 'view.l3', on: () => S.ui.layout === '3' }, { label: '4', icon: '▦', cmd: 'view.l4', on: () => S.ui.layout === '4' }] },
    { title: 'View', items: [{ label: 'Plan', icon: '⊞', cmd: 'view.plan', on: () => S.ui.active === 'plan' }, { label: 'Section A', icon: '⊟', cmd: 'view.secX', on: () => S.ui.active === 'secX' }, { label: 'Section B', icon: '⊡', cmd: 'view.secY', on: () => S.ui.active === 'secY' }, { label: '3D', icon: '◈', cmd: 'view.3d', on: () => S.ui.active === '3d' }, { label: 'Extents', icon: '⤢', cmd: 'view.extents' }] },
    { title: 'Aids', items: [{ label: 'Grid', icon: '#', cmd: 'view.grid', on: () => S.ui.grid }, { label: 'Snap', icon: '✛', cmd: 'view.snap', on: () => S.ui.snap }, { label: 'Ortho', icon: '⊥', cmd: 'view.ortho', on: () => S.ui.ortho }, { label: 'Angle', icon: '∠', cmd: 'view.polar', on: () => S.ui.polar }, { label: 'Units', icon: 'mm', cmd: 'view.units', label2: () => S.ui.units }] },
  ],
  Draw: [
    { title: 'Tools', items: [{ label: 'Select', icon: '➤', cmd: 'tool.select', on: () => S.ui.tool === 'select' }, { label: 'Line', icon: '╱', cmd: 'tool.line', on: () => S.ui.tool === 'line' }, off('Polyline', '⌇'), off('Arc', '◜')] },
    { title: 'Edit', items: [{ label: 'Undo', icon: '↶', cmd: 'edit.undo' }, { label: 'Redo', icon: '↷', cmd: 'edit.redo' }, { label: 'Delete', icon: '🗑', cmd: 'edit.delete' }, off('Move', '✥')] },
  ],
  Model: [{ title: 'Concrete', items: [off('Beam', '▬'), off('Column', '▮'), off('Slab', '▰'), off('Footing', '◼'), off('Wall', '▯'), off('Stair', '▤'), off('Ramp', '◢')] }],
  Reinforcement: [
    { title: 'Bars', items: [off('Single bar', '─'), off('Bar group', '≡'), off('Stirrup', '▭'), off('Spiral', '@'), off('Mesh', '▦')] },
    { title: 'Connections', items: [off('Coupler', '⊂⊃'), off('End anchor', '⊳'), off('Bar shape', '⌐')] },
  ],
  Layout: [{ title: 'Drawing', items: [off('New layout', '▤'), off('Paper', '▭'), off('Viewport', '▣'), off('Title block', '☰'), off('Scale', '1:')] }],
  Export: [
    { title: 'Drawing', items: [{ label: 'PDF', icon: '⎙', cmd: 'export.pdf' }, off('DXF', '⌗'), off('DWG', '⌗'), off('IFC', '⬡')] },
    { title: 'Rebar', items: [{ label: 'Rebar list', icon: '☰', cmd: 'export.rebar' }, { label: 'CSV', icon: '⇩', cmd: 'export.csv' }, off('Excel', '⊞'), off('Abs', '⌬'), off('Report', '▤')] },
  ],
};
const MOBILE_TABS = ['File', 'View', 'Export'];

export function createRibbon(): HTMLElement {
  const el = h('div', { class: 'ribbon' });
  const strip = h('div', { class: 'rtabs' });
  const panel = h('div', { class: 'rpanel' });
  el.append(strip, panel);
  let cur = 'File';
  const btns: { b: HTMLElement; it: Item }[] = [];
  function render() {
    strip.replaceChildren(); panel.replaceChildren(); btns.length = 0;
    const names = Object.keys(TABS).filter((t) => !S.ui.mobile || MOBILE_TABS.includes(t));
    if (!names.includes(cur)) cur = names[0];
    for (const t of names) {
      const b = h('button', { class: 'rtab' + (t === cur ? ' on' : '') }, t); b.onclick = () => { cur = t; render(); }; strip.append(b);
    }
    for (const g of TABS[cur]) {
      const gi = h('div', { class: 'rgroup' }, h('div', { class: 'ritems' }), h('div', { class: 'rtitle' }, g.title));
      for (const it of g.items) {
        const lbl = h('span', { class: 'rl' }, it.label2?.() ?? it.label);
        const b = h('button', { class: 'rbtn', title: it.cmd ? `${it.label}${keyOf(it.cmd) ? ' (' + keyOf(it.cmd) + ')' : ''}` : `${it.label} — coming in a later phase` }, h('span', { class: 'ri' }, it.icon), lbl);
        if (!it.cmd) (b as HTMLButtonElement).disabled = true; else b.onclick = () => run(it.cmd!);
        gi.firstChild!.appendChild(b); btns.push({ b, it });
      }
      panel.append(gi);
    }
    sync();
  }
  function sync() { for (const { b, it } of btns) { b.classList.toggle('on', !!it.on?.()); if (it.label2) b.querySelector('.rl')!.textContent = it.label2(); } }
  on('ui', sync);
  on('project', sync);
  render();
  (el as HTMLElement & { rerender?: () => void }).rerender = render;
  return el;
}
