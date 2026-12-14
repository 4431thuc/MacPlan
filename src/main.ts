import './style.css';
import { createProps } from './props';
import { createRibbon } from './ribbon';
import { createTree } from './tree';
import { h, toast } from './dom';
import { autosave, loadAutosave, loadSample } from './io';
import { installShortcuts } from './shortcuts';
import { emit, on, S, setAutosave, setProject } from './store';
import { applyLayout, root, tabs, zoomExtents } from './viewmgr';

async function boot() {
  const app = document.getElementById('app')!;
  const mq = window.matchMedia('(max-width: 860px)');
  const setMobile = () => { S.ui.mobile = mq.matches; document.body.classList.toggle('mobile', mq.matches); };
  setMobile();

  const saved = await loadAutosave();
  const bundle = saved ?? (await loadSample());
  setProject(bundle);
  S.ui.units = S.project.units ?? 'mm';
  setAutosave(autosave);
  if (saved) toast('Restored your last session (File › Sample to reload the sample project)', 4200);

  const ribbon = createRibbon();
  const left = h('aside', { class: 'left' }, createTree());
  const right = h('aside', { class: 'right' }, createProps());
  const drawerBtn = h('button', { class: 'drawer-btn' }, '☰ Sheets');
  drawerBtn.onclick = () => document.body.classList.toggle('drawer');
  const title = h('div', { class: 'topbar' }, drawerBtn, h('b', {}, 'MacPlan'), h('span', { class: 'ptitle' }, S.project.name));
  on('project', () => { title.querySelector('.ptitle')!.textContent = S.project.name; });
  const center = h('main', { class: 'center' }, root, tabs);
  left.addEventListener('click', (e) => { if (S.ui.mobile && (e.target as HTMLElement).closest('.trow .nm')) document.body.classList.remove('drawer'); });
  app.append(title, ribbon, h('div', { class: 'body' }, left, center, right));

  mq.addEventListener('change', () => { setMobile(); (ribbon as HTMLElement & { rerender?: () => void }).rerender?.(); emit('ui'); applyLayout(); setTimeout(zoomExtents, 60); });
  installShortcuts();
  applyLayout();
  setTimeout(zoomExtents, 120);
  (window as unknown as { macplan: unknown }).macplan = { S };
}
boot().catch((e) => { document.body.textContent = 'Failed to start: ' + e; console.error(e); });
