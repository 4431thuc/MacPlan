import './style.css';
import { h } from './dom';
import { showStart } from './startup';
import { S, setProject } from './store';

// Trang mở lên chỉ có popup chọn dự án. Phần nặng (three.js, ribbon, view, jsPDF) chỉ tải sau khi chọn.
let started = false;
showStart({
  closable: false,
  onLoaded: async (b) => {
    setProject(b);
    S.ui.units = S.project.units ?? 'mm';
    if (!started) {
      const app = document.getElementById('app')!;
      app.replaceChildren(h('div', { class: 'boot' }, 'Loading editor…'));
      const m = await import('./app');
      started = true; m.startApp();
    }
  },
});
