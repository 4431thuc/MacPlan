import { run } from './commands';
import { h } from './dom';
import { icon } from './icons';
import { on, S } from './store';
import { keyOf } from './shortcuts';

interface Item { label: string; icon: string; cmd?: string; on?: () => boolean; label2?: () => string }
interface Group { title: string; items: Item[] }
const ric = (n: string) => { const s = h('span', { class: 'ri' }); s.innerHTML = icon(n, 18); return s; };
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
/** Hướng dẫn nhanh hiện trong tooltip, theo tên nút. */
const TIPS: Record<string, string> = {
  Projects: 'Open the project picker', New: 'Start an empty project', Open: 'Open a project folder', 'Open file': 'Open a single-file bundle',
  Save: 'Save to the project folder', Download: 'Download the project as one bundle file', Sample: 'Load the sample project',
  Shortcuts: 'View and change keyboard shortcuts', About: 'Version and phase info',
  '1 window': 'Show one view window', 'Plan + 3D': 'Plan and 3D side by side', Plan: 'Make Plan the active view', '3D': 'Make 3D the active view',
  Extents: 'Zoom to fit everything', Grid: 'Toggle grid', Snap: 'Snap to endpoints, midpoints, intersections', Ortho: 'Lock to horizontal / vertical',
  Angle: 'Snap cursor to the preset angle', Units: 'Switch drawing units',
  Select: 'Click, Shift+click or drag a box. Left→right = window, right→left = crossing',
  Line: 'Click points, type a length then Tab for angle', Polyline: 'Connected segments; Enter to finish', Rectangle: 'Two opposite corners',
  Circle: 'Center, then radius', Arc: 'Start, middle, end point', Section: 'Drag a section box; its result is placed in Plan',
  Move: 'Base point, then target', Copy: 'Base point, then targets (repeats)', Rotate: 'Base point, then angle',
  Trim: 'Pick cutting edges, then parts to remove', Extend: 'Pick boundary, then lines to extend', Offset: 'Type distance, pick object, then side',
  Undo: 'Undo the last change', Redo: 'Redo the undone change', Delete: 'Delete the selection',
  PDF: 'Vector PDF at annotation scale; pick paper size', 'Rebar list': 'Show the rebar schedule', CSV: 'Export the rebar list as CSV',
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
        const b = h('button', { class: 'rbtn', 'aria-label': it.label }, ric(it.icon));
        if (it.label2) b.append(h('span', { class: 'rl' }, it.label2()));
        if (!it.cmd) { b.classList.add('off'); b.setAttribute('aria-disabled', 'true'); } else b.onclick = () => { hideTip(); run(it.cmd!); };
        b.onmouseenter = () => showTip(b, it); b.onmouseleave = hideTip; b.onfocus = () => showTip(b, it, 0); b.onblur = hideTip;
        gi.firstChild!.appendChild(b); btns.push({ b, it });
      }
      panel.append(gi);
    }
    sync();
  }
  function sync() { for (const { b, it } of btns) { b.classList.toggle('on', !!it.on?.()); if (it.label2) b.querySelector('.rl')!.textContent = it.label2(); } }
  el.addEventListener('mouseleave', hideTip);
  on('ui', sync);
  on('project', sync);
  render();
  (el as HTMLElement & { rerender?: () => void }).rerender = render;
  return el;
}

let tip: HTMLElement | null = null;
let timer = 0;
function hideTip() { clearTimeout(timer); tip?.remove(); tip = null; }
function showTip(b: HTMLElement, it: Item, delay = 350) {
  hideTip();
  timer = window.setTimeout(() => {
    const k = it.cmd ? keyOf(it.cmd) : '';
    const desc = it.cmd ? TIPS[it.label] : 'Coming in a later phase';
    tip = h('div', { class: 'rtip' }, h('div', { class: 'rtip-h' }, h('b', {}, it.label), k ? h('kbd', {}, k) : null), desc ? h('div', { class: 'rtip-d' }, desc) : null);
    document.body.append(tip);
    const r = b.getBoundingClientRect(), w = tip.offsetWidth;
    tip.style.left = Math.max(6, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 6)) + 'px';
    tip.style.top = r.bottom + 6 + 'px';
  }, delay);
}
