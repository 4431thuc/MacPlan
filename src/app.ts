import { createProps } from './props';
import { createRibbon } from './ribbon';
import { createTree } from './tree';
import { h } from './dom';
import { autosave } from './io';
import { installShortcuts } from './shortcuts';
import { emit, on, S, setAutosave } from './store';
import { applyLayout, root, tabs, views, zoomExtents } from './viewmgr';

/** Panel có nút thu gọn thành thanh hẹp bên trái/phải; nhớ trạng thái. */
function collapsible(el: HTMLElement, side: 'left' | 'right', label: string): HTMLElement {
  const KEY = 'macplan.panels';
  const read = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } };
  const set = (c: boolean) => {
    el.classList.toggle('collapsed', c);
    const st = read(); st[side] = c; try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* bỏ qua */ }
    setTimeout(() => emit('ui'), 220); // chờ transition xong để view đo lại kích thước
  };
  const btn = h('button', { class: 'collapse-btn', title: `Collapse ${label}` }, side === 'left' ? '‹' : '›');
  btn.onclick = () => set(true);
  const rail = h('button', { class: 'rail', title: `Expand ${label}` }, h('span', { class: 'rail-ic' }, side === 'left' ? '›' : '‹'), h('span', { class: 'rail-tx' }, label));
  rail.onclick = () => set(false);
  el.append(btn, rail);
  if (read()[side]) el.classList.add('collapsed');
  return el;
}

export function startApp() {
  const app = document.getElementById('app')!;
  const mq = window.matchMedia('(max-width: 860px)');
  const setMobile = () => { S.ui.mobile = mq.matches; document.body.classList.toggle('mobile', mq.matches); };
  setMobile();
  setAutosave(autosave);

  const ribbon = createRibbon() as HTMLElement & { rerender?: () => void };
  const left = collapsible(h('aside', { class: 'left' }, createTree()), 'left', 'Sheets');
  const right = collapsible(h('aside', { class: 'right' }, createProps()), 'right', 'Properties');
  const drawerBtn = h('button', { class: 'drawer-btn' }, '☰ Sheets');
  drawerBtn.onclick = () => document.body.classList.toggle('drawer');
  const title = h('div', { class: 'topbar' }, drawerBtn, h('b', {}, 'MacPlan'), h('span', { class: 'ptitle' }, S.project.name));
  on('project', () => { title.querySelector('.ptitle')!.textContent = S.project.name; });
  const center = h('main', { class: 'center' }, root, tabs);
  left.addEventListener('click', (e) => { if (S.ui.mobile && (e.target as HTMLElement).closest('.trow .nm')) document.body.classList.remove('drawer'); });
  app.replaceChildren(title, ribbon, h('div', { class: 'body' }, left, center, right));

  mq.addEventListener('change', () => { setMobile(); ribbon.rerender?.(); emit('ui'); applyLayout(); setTimeout(zoomExtents, 60); });
  installShortcuts();
  applyLayout();
  setTimeout(zoomExtents, 120);
  (window as unknown as { macplan: unknown }).macplan = { S, views };
}
