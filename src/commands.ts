import { exportCsv, exportPdf, showRebarList } from './export';
import { forgetFolder, hasFSA, loadSample, openBundleFile, openFolder, saveFolder, downloadBundle } from './io';
import { showStart } from './startup';
import type { Bundle } from './types';
import { h, modal, toast } from './dom';
import { blankProject, editRed, emit, redo, S, setProject, setUnits, undo } from './store';
import { cancelDrawing, visibleKinds, zoomExtents } from './viewmgr';
import type { LayoutMode } from './store';
import type { ViewKind } from './geom';
import { showShortcuts } from './shortcuts';

export interface Cmd { id: string; label: string; run: () => unknown }
const list: Cmd[] = [];
const add = (id: string, label: string, run: () => unknown) => list.push({ id, label, run });
const guard = (p: Promise<unknown>) => p.catch((e) => { if (e?.name !== 'AbortError') toast(String(e?.message ?? e)); });
const confirmLose = () => !S.dirty || confirm('Unsaved changes will be replaced. Continue?');
const setTool = (t: 'select' | 'line') => { cancelDrawing(); S.ui.tool = t; S.ui.command = t === 'line' ? 'Line' : 'Select'; emit('ui'); };
const flag = (k: 'ortho' | 'polar' | 'snap' | 'grid') => () => { S.ui[k] = !S.ui[k]; if (S.ui[k] && k === 'ortho') S.ui.polar = false; if (S.ui[k] && k === 'polar') S.ui.ortho = false; emit('ui'); };
const lay = (m: LayoutMode) => () => { S.ui.layout = m; emit('ui'); setTimeout(zoomExtents, 60); };
const act = (k: ViewKind) => () => { S.ui.active = k; emit('ui'); };

const load = (b: Bundle) => { setProject(b); S.ui.units = S.project.units ?? 'mm'; setTimeout(zoomExtents, 50); };
add('file.projects', 'Projects (start screen)', () => showStart({ closable: true, onLoaded: (b) => { if (confirmLose()) load(b); } }));
add('file.new', 'New project', () => { if (!confirmLose()) return; forgetFolder(); load(blankProject()); });
add('file.open', 'Open project folder', () => guard((hasFSA() ? openFolder() : openBundleFile()).then((b) => confirmLose() && load(b))));
add('file.openBundle', 'Open project file (.json)', () => guard(openBundleFile().then((b) => confirmLose() && load(b))));
add('file.save', 'Save', () => guard(saveFolder().then((r) => toast(r === 'folder' ? 'Saved to project folder' : 'Downloaded project file'))));
add('file.saveBundle', 'Download project file', () => { downloadBundle(); toast('Downloaded project file'); });
add('file.sample', 'Load sample project', () => { if (!confirmLose()) return; guard(loadSample().then(load)); });
add('file.shortcuts', 'Settings: keyboard shortcuts', showShortcuts);
add('edit.undo', 'Undo (red sheet)', undo);
add('edit.redo', 'Redo (red sheet)', redo);
add('edit.delete', 'Delete selected', () => {
  const s = S.sel; if (!s) return;
  if (!editRed((objs) => { const i = objs.findIndex((o) => o.id === s.objId); if (i >= 0 && S.sel?.sheetId === s.sheetId) objs.splice(i, 1); })) toast('Only the RED sheet can be edited');
  S.sel = null; emit('selection');
});
add('edit.cancel', 'Cancel / Select tool', () => { if (!cancelDrawing()) setTool('select'); });
add('tool.select', 'Select', () => setTool('select'));
add('tool.line', 'Line', () => { if (S.ui.mobile) return toast('Drawing is available on desktop'); setTool('line'); });
add('view.l1', 'Layout: 1 window', lay('1')); add('view.l2', 'Layout: 2 windows', lay('2'));
add('view.l3', 'Layout: 3 windows', lay('3')); add('view.l4', 'Layout: 4 windows', lay('4'));
add('view.plan', 'Plan', act('plan')); add('view.secX', 'Section A', act('secX'));
add('view.secY', 'Section B', act('secY')); add('view.3d', '3D', act('3d'));
add('view.extents', 'Zoom extents', zoomExtents);
add('view.grid', 'Grid', flag('grid')); add('view.snap', 'Snap', flag('snap'));
add('view.ortho', 'Ortho', flag('ortho')); add('view.polar', 'Angle snap', flag('polar'));
add('view.units', 'Units mm/cm/m', () => setUnits(S.ui.units === 'mm' ? 'cm' : S.ui.units === 'cm' ? 'm' : 'mm'));
add('export.pdf', 'Export drawing PDF', () => {
  const k = visibleKinds().find((x) => x !== '3d') ?? 'plan'; const kind = S.ui.active !== '3d' ? S.ui.active : k;
  guard(exportPdf(kind).then((ok) => ok && toast('PDF exported')));
});
add('export.rebar', 'Rebar list', showRebarList);
add('export.csv', 'Rebar list CSV', exportCsv);
add('help.about', 'About', () => modal('MacPlan', h('p', {}, 'Phase 1 MVP: sheet tree, sheet states, 2D/3D views, line drawing, PDF + rebar list export.'), []));

export const commands: Record<string, Cmd> = Object.fromEntries(list.map((c) => [c.id, c]));
export const run = (id: string) => commands[id]?.run();
