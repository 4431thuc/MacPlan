import { run } from './commands';
import { h } from './dom';
import { icon } from './icons';
import { on, S } from './store';
import { keyOf } from './shortcuts';

interface Item { label: string; icon: string; cmd?: string; on?: () => boolean; label2?: () => string }
interface Group { title: string; items: Item[] }
const ric = (n: string) => { const s = h('span', { class: 'ri' }); s.innerHTML = icon(n, 22); return s; };
const off = (label: string, icon: string): Item => ({ label, icon });

const TABS: Record<string, Group[]> = {
  File: [
    { title: 'Project', items: [{ label: 'Projects', icon: 'projects', cmd: 'file.projects' }, { label: 'New', icon: 'new', cmd: 'file.new' }, { label: 'Open', icon: 'open', cmd: 'file.open' }, { label: 'Open file', icon: 'file', cmd: 'file.openBundle' }, { label: 'Save', icon: 'save', cmd: 'file.save' }, { label: 'Download', icon: 'download', cmd: 'file.saveBundle' }, { label: 'Sample', icon: 'star', cmd: 'file.sample' }] },
    { title: 'Settings', items: [{ label: 'Shortcuts', icon: 'keyboard', cmd: 'file.shortcuts' }, { label: 'About', icon: 'info', cmd: 'help.about' }] },
  ],
  View: [
    { title: 'Windows', items: [{ label: '1 window', icon: 'win1', cmd: 'view.l1', on: () => S.ui.layout === '1' }, { label: 'Plan + 3D', icon: 'win2', cmd: 'view.l2', on: () => S.ui.layout === '2' }] },
    { title: 'View', items: [{ label: 'Plan', icon: 'plan', cmd: 'view.plan', on: () => S.ui.active === 'plan' }, { label: '3D', icon: 'cube', cmd: 'view.3d', on: () => S.ui.active === '3d' }, { label: 'Extents', icon: 'extents', cmd: 'view.extents' }] },
    { title: 'Aids', items: [{ label: 'Grid', icon: 'grid', cmd: 'view.grid', on: () => S.ui.grid }, { label: 'Snap', icon: 'snap', cmd: 'view.snap', on: () => S.ui.snap }, { label: 'Ortho', icon: 'ortho', cmd: 'view.ortho', on: () => S.ui.ortho }, { label: 'Angle', icon: 'angle', cmd: 'view.polar', on: () => S.ui.polar }, { label: 'Units', icon: 'units', cmd: 'view.units', label2: () => S.ui.units }] },
  ],
  Draw: [
    { title: 'Select', items: [{ label: 'Select', icon: 'select', cmd: 'tool.select', on: () => S.ui.tool === 'select' }] },
    { title: 'Draw', items: [{ label: 'Line', icon: 'line', cmd: 'tool.line', on: () => S.ui.tool === 'line' }, { label: 'Polyline', icon: 'polyline', cmd: 'tool.polyline', on: () => S.ui.tool === 'polyline' }, { label: 'Rectangle', icon: 'rect', cmd: 'tool.rect', on: () => S.ui.tool === 'rect' }, { label: 'Circle', icon: 'circle', cmd: 'tool.circle', on: () => S.ui.tool === 'circle' }, { label: 'Arc', icon: 'arc', cmd: 'tool.arc', on: () => S.ui.tool === 'arc' }, { label: 'Section', icon: 'section', cmd: 'tool.section', on: () => S.ui.tool === 'section' }] },
    { title: 'Modify', items: [{ label: 'Move', icon: 'move', cmd: 'tool.move', on: () => S.ui.tool === 'move' }, { label: 'Copy', icon: 'copy', cmd: 'tool.copy', on: () => S.ui.tool === 'copy' }, { label: 'Rotate', icon: 'rotate', cmd: 'tool.rotate', on: () => S.ui.tool === 'rotate' }, { label: 'Trim', icon: 'trim', cmd: 'tool.trim', on: () => S.ui.tool === 'trim' }, { label: 'Extend', icon: 'extend', cmd: 'tool.extend', on: () => S.ui.tool === 'extend' }, { label: 'Offset', icon: 'offset', cmd: 'tool.offset', on: () => S.ui.tool === 'offset' }] },
    { title: 'Edit', items: [{ label: 'Undo', icon: 'undo', cmd: 'edit.undo' }, { label: 'Redo', icon: 'redo', cmd: 'edit.redo' }, { label: 'Delete', icon: 'trash', cmd: 'edit.delete' }] },
  ],
  Model: [{ title: 'Concrete', items: [off('Beam', 'beam'), off('Column', 'column'), off('Slab', 'slab'), off('Footing', 'footing'), off('Wall', 'wall'), off('Stair', 'stair'), off('Ramp', 'ramp')] }],
  Reinforcement: [
    { title: 'Bars', items: [off('Single bar', 'bar'), off('Bar group', 'group'), off('Stirrup', 'stirrup'), off('Spiral', 'spiral'), off('Mesh', 'grid')] },
    { title: 'Connections', items: [off('Coupler', 'coupler'), off('End anchor', 'anchor'), off('Bar shape', 'shape')] },
  ],
  Layout: [{ title: 'Drawing', items: [off('New layout', 'layout'), off('Paper', 'paper'), off('Viewport', 'viewport'), off('Title block', 'report'), off('Scale', 'scale')] }],
  Export: [
    { title: 'Drawing', items: [{ label: 'PDF', icon: 'pdf', cmd: 'export.pdf' }, off('DXF', 'dxf'), off('DWG', 'dxf'), off('IFC', 'cube')] },
    { title: 'Rebar', items: [{ label: 'Rebar list', icon: 'list', cmd: 'export.rebar' }, { label: 'CSV', icon: 'csv', cmd: 'export.csv' }, off('Excel', 'grid'), off('Abs', 'abs'), off('Report', 'report')] },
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
        const b = h('button', { class: 'rbtn', title: it.cmd ? `${it.label}${keyOf(it.cmd) ? ' (' + keyOf(it.cmd) + ')' : ''}` : `${it.label} — coming in a later phase` }, ric(it.icon), lbl);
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
