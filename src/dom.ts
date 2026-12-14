export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string | null | undefined)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) k === 'class' ? (e.className = v) : e.setAttribute(k, v);
  for (const c of kids) if (c != null) e.append(c);
  return e;
}

export function toast(msg: string, ms = 2600) {
  let box = document.getElementById('toasts');
  if (!box) { box = h('div', { id: 'toasts' }); document.body.append(box); }
  const t = h('div', { class: 'toast' }, msg);
  box.append(t);
  setTimeout(() => t.remove(), ms);
}

export function modal(title: string, body: Node, buttons: { label: string; run?: () => void }[] = []): () => void {
  const back = h('div', { class: 'modal-back' });
  const close = () => back.remove();
  const head = h('div', { class: 'modal-head' }, h('b', {}, title));
  const x = h('button', { class: 'btn' }, '✕'); x.onclick = close; head.append(x);
  const foot = h('div', { class: 'modal-foot' });
  for (const b of buttons) { const bt = h('button', { class: 'btn' }, b.label); bt.onclick = () => { b.run?.(); }; foot.append(bt); }
  back.append(h('div', { class: 'modal' }, head, h('div', { class: 'modal-body' }, body), foot));
  back.addEventListener('pointerdown', (e) => { if (e.target === back) close(); });
  document.body.append(back);
  return close;
}

/** Menu nổi tại vị trí (x,y); đóng khi bấm ra ngoài. */
export function popup(x: number, y: number, items: { label: string; cls?: string; run: () => void }[]) {
  document.querySelector('.popup')?.remove();
  const p = h('div', { class: 'popup' });
  for (const it of items) { const b = h('button', { class: 'popup-item ' + (it.cls ?? '') }, it.label); b.onclick = () => { p.remove(); it.run(); }; p.append(b); }
  document.body.append(p);
  const r = p.getBoundingClientRect();
  p.style.left = Math.min(x, innerWidth - r.width - 4) + 'px';
  p.style.top = Math.min(y, innerHeight - r.height - 4) + 'px';
  const away = (e: Event) => { if (!p.contains(e.target as Node)) { p.remove(); document.removeEventListener('pointerdown', away, true); } };
  setTimeout(() => document.addEventListener('pointerdown', away, true), 0);
}

/** Tooltip nhỏ bám theo con trỏ trong một view. */
export function makeTip(host: HTMLElement) {
  const el = h('div', { class: 'tip' }); el.style.display = 'none'; host.append(el);
  return {
    show(text: string, x: number, y: number) {
      el.textContent = text; el.style.display = '';
      el.style.left = Math.min(x + 14, host.clientWidth - el.offsetWidth - 6) + 'px'; el.style.top = Math.max(4, y - 30) + 'px';
    },
    hide() { el.style.display = 'none'; },
  };
}
