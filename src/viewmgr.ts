import { h } from './dom';
import { VIEW_NAMES, type ViewKind } from './geom';
import { emit, on, S, type LayoutMode } from './store';
import { View2D } from './view2d';
import { View3D } from './view3d';

export const views = { plan: new View2D('plan'), '3d': new View3D() };
const KINDS: ViewKind[] = ['plan', '3d'];
const SETS: Record<LayoutMode, ViewKind[]> = { '1': [], '2': ['plan', '3d'] };
let cf = 0.62;

export const root = h('div', { class: 'views' });
export const tabs = h('div', { class: 'vtabs' });
const split = { v: h('div', { class: 'split v' }) };
root.append(...KINDS.map((k) => views[k].el), split.v);

for (const k of KINDS) {
  views[k].el.addEventListener('pointerdown', () => { if (S.ui.active !== k) { S.ui.active = k; emit('ui'); } }, true);
  const b = h('button', { class: 'vtab', 'data-k': k }, VIEW_NAMES[k]); b.onclick = () => { S.ui.active = k; emit('ui'); };
  tabs.append(b);
}

export function visibleKinds(): ViewKind[] {
  const mode = S.ui.mobile ? '1' : S.ui.layout;
  return mode === '1' ? [S.ui.active] : SETS[mode];
}
export function applyLayout() {
  const mode: LayoutMode = S.ui.mobile ? '1' : S.ui.layout;
  const vis = visibleKinds();
  for (const k of KINDS) {
    const el = views[k].el; el.style.display = vis.includes(k) ? '' : 'none';
    el.classList.toggle('active', k === S.ui.active && vis.length > 1);
  }
  tabs.querySelectorAll<HTMLElement>('.vtab').forEach((b) => b.classList.toggle('on', b.dataset.k === S.ui.active));
  const g = root.style;
  g.gridTemplateColumns = '1fr'; g.gridTemplateRows = '1fr';
  const place = (k: ViewKind, area: string) => (views[k].el.style.gridArea = area);
  if (mode === '1') place(S.ui.active, '1 / 1 / 2 / 2');
  if (mode === '2') { g.gridTemplateColumns = `${cf}fr ${1 - cf}fr`; place('plan', '1 / 1 / 2 / 2'); place('3d', '1 / 2 / 2 / 3'); }
  split.v.style.display = mode === '1' ? 'none' : '';
  split.v.style.left = `calc(${cf * 100}% - 3px)`;
}
function drag(el: HTMLElement) {
  el.addEventListener('pointerdown', (e) => {
    el.setPointerCapture(e.pointerId);
    const mv = (ev: PointerEvent) => {
      const r = root.getBoundingClientRect();
      cf = Math.min(0.85, Math.max(0.15, (ev.clientX - r.left) / r.width));
      applyLayout();
    };
    const end = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', end); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', end);
  });
}
drag(split.v);
on('ui', applyLayout);

export function zoomExtents() { for (const k of visibleKinds()) views[k].fit(); }
export function cancelDrawing(): boolean {
  let any = false;
  if (views.plan.cancel()) any = true;
  return any;
}
