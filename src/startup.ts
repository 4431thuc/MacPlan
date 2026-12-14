import { h, toast } from './dom';
import { icon } from './icons';
import { hasFSA, loadAutosave, loadSample, openBundleFile, openFolder } from './io';
import { blankProject } from './store';
import type { Bundle, Units } from './types';

export interface StartCtx {
  closable: boolean;
  /** Nhận dự án đã chọn. Trả về (hoặc resolve) xong thì popup đóng lại. */
  onLoaded: (b: Bundle) => void | Promise<void>;
}

const ago = (t: number) => {
  if (!t) return 'time unknown';
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString();
};

/** Popup chọn dự án: mở trang chưa tải gì, chỉ tải khi người dùng chọn. */
export async function showStart(ctx: StartCtx): Promise<void> {
  document.querySelector('.start-back')?.remove();
  const back = h('div', { class: 'start-back' });
  const card = h('div', { class: 'start' });
  const close = () => back.remove();
  const busy = (on: boolean, msg = '') => { card.classList.toggle('busy', on); card.querySelector('.start-msg')!.textContent = msg; };
  const go = (label: string, p: Promise<Bundle>) => {
    busy(true, label);
    p.then(async (b) => { await ctx.onLoaded(b); close(); })
      .catch((e) => { busy(false); if (e?.name !== 'AbortError') toast(String(e?.message ?? e)); });
  };
  const opt = (ic: string, title: string, desc: string, run: () => void, cls = '') => {
    const b = h('button', { class: 'opt ' + cls });
    b.innerHTML = `<span class="opt-ic">${icon(ic, 26)}</span><span class="opt-tx"><b></b><small></small></span>`;
    b.querySelector('b')!.textContent = title; b.querySelector('small')!.textContent = desc; b.onclick = run; return b;
  };

  const head = h('div', { class: 'start-head' });
  head.innerHTML = '<div class="logo">MacPlan</div><div class="sub">Rebar detailing in the browser — choose a project to start</div>';
  const grid = h('div', { class: 'opts' });
  const form = h('div', { class: 'newform' }); form.style.display = 'none';

  // 1) tiếp tục phiên gần nhất (nếu có autosave)
  const saved = await loadAutosave();
  if (saved) {
    const n = Object.keys(saved.bundle.sheets).length;
    grid.append(opt('restore', 'Continue last session', `${saved.bundle.project.name} · ${n} sheets · saved ${ago(saved.at)}`, () => go('Restoring…', Promise.resolve(saved.bundle)), 'primary'));
  }
  // 2) dự án mẫu
  grid.append(opt('star', 'Sample project', 'Beam B1, column C1, footing F1 with rebar sheets', () => go('Loading sample…', loadSample())));
  // 3) mở thư mục / file
  if (hasFSA()) grid.append(opt('open', 'Open project folder', 'Pick a folder with project.json (Chrome / Edge)', () => go('Opening…', openFolder())));
  grid.append(opt('file', 'Open project file', 'A .macplan.json file (phone, Firefox, Safari)', () => go('Opening…', openBundleFile())));
  // 4) dự án trống
  const nameI = h('input', { type: 'text', value: 'New Project', maxlength: '80' });
  const unitS = h('select', {}, ...(['mm', 'cm', 'm'] as Units[]).map((u) => h('option', { value: u }, u)));
  const scaleS = h('select', {}, ...[20, 25, 50, 100, 200].map((s) => { const o = h('option', { value: String(s) }, '1:' + s); if (s === 50) o.selected = true; return o; }));
  const create = h('button', { class: 'btn accent' }, 'Create project');
  create.onclick = () => {
    const b = blankProject();
    b.project.name = nameI.value.trim() || 'New Project'; b.project.tree[0].name = b.project.name;
    b.project.units = unitS.value as Units; b.project.annotationScale = parseFloat(scaleS.value);
    go('Creating…', Promise.resolve(b));
  };
  form.append(h('label', {}, 'Name', nameI), h('label', {}, 'Units', unitS), h('label', {}, 'Annotation scale', scaleS), create);
  grid.append(opt('blank', 'New blank project', 'Name, units and default annotation scale', () => { form.style.display = form.style.display ? '' : 'none'; nameI.focus(); nameI.select(); }));

  card.append(head, grid, form, h('div', { class: 'start-msg' }));
  if (ctx.closable) {
    const x = h('button', { class: 'start-x', title: 'Close' }, '✕'); x.onclick = close; card.append(x);
    back.addEventListener('pointerdown', (e) => { if (e.target === back) close(); });
  }
  back.append(card);
  document.body.append(back);
  (grid.querySelector('.primary, .opt') as HTMLElement)?.focus();
}
