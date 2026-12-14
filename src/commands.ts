import { exportCsv, showPdfDialog, showRebarList } from './export';
import { forgetFolder, hasFSA, loadSample, openBundleFile, openFolder, saveFolder, downloadBundle } from './io';
import { showStart } from './startup';
import type { Bundle } from './types';
import { h, modal, toast } from './dom';
import { blankProject, canEdit, displayed, emit, redo, S, selObjs, setProject, setSels, setUnits, transact, undo, type Sel, type Tool } from './store';
import { cancelDrawing, zoomExtents } from './viewmgr';
import type { LayoutMode } from './store';
import type { ViewKind } from './geom';
import { showShortcuts } from './shortcuts';

export interface Cmd { id: string; label: string; run: () => unknown }
const list: Cmd[] = [];
const add = (id: string, label: string, run: () => unknown) => list.push({ id, label, run });
const guard = (p: Promise<unknown>) => p.catch((e) => { if (e?.name !== 'AbortError') toast(String(e?.message ?? e)); });
const confirmLose = () => !S.dirty || confirm('Unsaved changes will be replaced. Continue?');
const setTool = (t: Tool) => { cancelDrawing(); S.ui.tool = t; S.ui.command = t; emit('ui'); };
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
  const sel = selObjs().filter((x) => canEdit(x.sheetId));
  if (!S.sels.length) return;
  if (!sel.length) return void toast('Selected objects are not in a yellow/red sheet');
  transact(sel.map((x) => x.sheetId), () => { for (const x of sel) { const l = S.sheets[x.sheetId].objects; const i = l.findIndex((o) => o.id === x.objId); if (i >= 0) l.splice(i, 1); } });
  setSels([]);
});
add('edit.cancel', 'Cancel / Select tool', () => { if (cancelDrawing()) return; if (S.ui.tool !== 'select') setTool('select'); else setSels([]); });
add('edit.selectAll', 'Select all (yellow/red sheets)', () => { const l: Sel[] = []; for (const d of displayed()) if (canEdit(d.id)) for (const o of d.sheet.objects) l.push({ sheetId: d.id, objId: o.id }); setSels(l); });
const TOOLS: [Tool, string][] = [['select', 'Select'], ['line', 'Line'], ['polyline', 'Polyline'], ['rect', 'Rectangle'], ['circle', 'Circle'], ['arc', 'Arc'], ['section', 'Section box'],
  ['move', 'Move'], ['copy', 'Copy'], ['rotate', 'Rotate'], ['trim', 'Trim'], ['extend', 'Extend'], ['offset', 'Offset']];
for (const [t, label] of TOOLS) add('tool.' + t, label, () => { if (S.ui.mobile && t !== 'select') return toast('Drawing is available on desktop'); setTool(t); });
add('view.l1', 'Layout: 1 window', lay('1')); add('view.l2', 'Layout: Plan + 3D', lay('2'));
add('view.plan', 'Plan', act('plan')); add('view.3d', '3D', act('3d'));
add('view.extents', 'Zoom extents', zoomExtents);
add('view.grid', 'Grid', flag('grid')); add('view.snap', 'Snap', flag('snap'));
add('view.ortho', 'Ortho', flag('ortho')); add('view.polar', 'Angle snap', flag('polar'));
add('view.units', 'Units mm/cm/m', () => setUnits(S.ui.units === 'mm' ? 'cm' : S.ui.units === 'cm' ? 'm' : 'mm'));
add('export.pdf', 'Export drawing PDF', showPdfDialog);
add('export.rebar', 'Rebar list', showRebarList);
add('export.csv', 'Rebar list CSV', exportCsv);
add('help.about', 'About', () => modal('MacPlan', h('p', {}, 'Phase 1 MVP: sheet tree, sheet states, 2D/3D views, line drawing, PDF + rebar list export.'), []));

export const commands: Record<string, Cmd> = Object.fromEntries(list.map((c) => [c.id, c]));
export const run = (id: string) => commands[id]?.run();
