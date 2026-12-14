import { h } from './dom';
import { SCALES, type ViewKind } from './geom';
import { annotationScale, emit, fmtNum, on, redId, S, setAnnotationScale, sheetName } from './store';

/** Thanh status của mỗi cửa sổ view. */
export class StatusBar {
  el = h('div', { class: 'status' });
  private coord = h('span', { class: 'st-coord' }, 'X –  Y –');
  private ad = h('span', { class: 'st-ad' }, '∠ –  L –');
  private cmd = h('span', { class: 'st-cmd' });
  private btns: Record<string, HTMLButtonElement> = {};
  private angle = h('input', { class: 'st-angle', type: 'number', min: '0', max: '360', step: '5', title: 'Angle snap (0–360°, 0° = +X, counter-clockwise)' });
  private scale = h('select', { class: 'st-scale', title: 'Annotation scale (text, labels, dimensions) — not the zoom' });

  constructor(kind: ViewKind) {
    const is2d = kind !== '3d';
    const mk = (key: 'ortho' | 'polar' | 'snap' | 'grid', label: string, tip: string) => {
      const b = h('button', { class: 'tog', title: tip }, label);
      b.onclick = () => { S.ui[key] = !S.ui[key]; if (key === 'ortho' && S.ui.ortho) S.ui.polar = false; if (key === 'polar' && S.ui.polar) S.ui.ortho = false; emit('ui'); };
      this.btns[key] = b; return b;
    };
    this.angle.onchange = () => { const v = parseFloat(this.angle.value); if (!isNaN(v)) { S.ui.angle = ((v % 360) + 360) % 360; emit('ui'); } };
    this.scale.onchange = () => {
      if (this.scale.value === 'custom') {
        const v = parseFloat(prompt('Annotation scale 1:?', String(annotationScale())) ?? '');
        if (v > 0) setAnnotationScale(v); else this.sync();
      } else setAnnotationScale(parseFloat(this.scale.value));
    };
    if (is2d) {
      this.el.append(this.coord, this.ad, mk('ortho', 'ORTHO', 'Ortho F8'), mk('polar', 'ANGLE', 'Angle snap'), this.angle,
        mk('snap', 'SNAP', 'Object/grid snap F3'), mk('grid', 'GRID', 'Grid F7'), h('span', { class: 'sp' }), this.cmd,
        h('label', { class: 'st-lbl' }, 'Ann. 1:', this.scale));
    } else this.el.append(h('span', { class: 'sp' }), this.cmd, h('label', { class: 'st-lbl' }, 'Ann. 1:', this.scale));
    this.sync();
    on('ui', () => this.sync());
    on(['states', 'project', 'tree'], () => this.sync());
  }
  setCursor(u: number | null, v: number | null, ang: number | null, len: number | null) {
    this.coord.textContent = u == null ? 'X –  Y –' : `X ${fmtNum(u)}  Y ${fmtNum(v!)}`;
    this.ad.textContent = ang == null ? '∠ –  L –' : `∠ ${ang.toFixed(1)}°  L ${fmtNum(len!)}`;
  }
  sync() {
    for (const k of ['ortho', 'polar', 'snap', 'grid'] as const) this.btns[k]?.classList.toggle('on', S.ui[k]);
    if (document.activeElement !== this.angle) this.angle.value = String(+S.ui.angle.toFixed(2));
    this.angle.disabled = !S.ui.polar;
    const r = redId();
    this.cmd.textContent = `${r ? `● ${r} ${sheetName(r)}` : '○ no red sheet'}  |  ${S.ui.command}`;
    const cur = annotationScale();
    this.scale.replaceChildren(...[...new Set([...SCALES, cur])].sort((a, b) => a - b).map((s) => { const o = h('option', { value: String(s) }, String(s)); if (s === cur) o.selected = true; return o; }), h('option', { value: 'custom' }, 'custom…'));
  }
}
