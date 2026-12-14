import type { Bundle, Obj, Project, Sheet, SheetState, TreeNode, Units } from './types';
import type { ViewKind } from './geom';

export type Ev = 'project' | 'sheets' | 'states' | 'ui' | 'selection' | 'tree';
const subs: Record<Ev, Set<() => void>> = {
  project: new Set(), sheets: new Set(), states: new Set(), ui: new Set(), selection: new Set(), tree: new Set(),
};
export const on = (e: Ev | Ev[], fn: () => void) => (Array.isArray(e) ? e : [e]).forEach((x) => subs[x].add(fn));
export const emit = (...es: Ev[]) => es.forEach((e) => subs[e].forEach((f) => f()));

export type Tool = 'select' | 'line' | 'polyline' | 'rect' | 'circle' | 'arc' | 'section' | 'move' | 'copy' | 'rotate' | 'trim' | 'extend' | 'offset';
export interface Sel { sheetId: string; objId: string }
export type LayoutMode = '1' | '2';

export const S = {
  project: blankProject().project as Project,
  sheets: {} as Record<string, Sheet>,
  dirty: false,
  ui: {
    ortho: false, polar: true, snap: true, grid: true, angle: 30,
    units: 'mm' as Units, layout: '2' as LayoutMode, active: 'plan' as ViewKind,
    tool: 'select' as Tool, mobile: false, treeSel: '' as string, command: 'Select',
  },
  sels: [] as Sel[],
};
export const isSel = (sheetId: string, objId: string) => S.sels.some((x) => x.sheetId === sheetId && x.objId === objId);
export function setSels(l: Sel[]) { S.sels = l; emit('selection'); }
/** Đối tượng đang chọn (có thể nhiều). */
export const selObjs = () => S.sels.map((x) => ({ ...x, obj: S.sheets[x.sheetId]?.objects.find((o) => o.id === x.objId)! })).filter((x) => x.obj);

let autosaveFn: (() => void) | null = null;
export const setAutosave = (f: () => void) => (autosaveFn = f);
let t: number | undefined;
export function touch() {
  S.dirty = true;
  clearTimeout(t);
  t = window.setTimeout(() => autosaveFn?.(), 800);
}

export function setProject(b: Bundle) {
  S.project = b.project; S.sheets = b.sheets; S.dirty = false; S.sels = []; undoSt.length = 0; redoSt.length = 0;
  S.ui.tool = 'select';
  emit('project', 'tree', 'sheets', 'states', 'selection', 'ui');
}
export const toBundle = (): Bundle => ({ project: S.project, sheets: S.sheets });

// ---------- cây ----------
export function walk(nodes: TreeNode[], fn: (n: TreeNode, parent: TreeNode | null) => void, parent: TreeNode | null = null) {
  for (const n of nodes) { fn(n, parent); if (n.children) walk(n.children, fn, n); }
}
export function findNode(id: string): { node: TreeNode; parent: TreeNode | null; list: TreeNode[] } | null {
  let r: ReturnType<typeof findNode> = null;
  const rec = (list: TreeNode[], parent: TreeNode | null) => {
    for (const n of list) {
      if (n.id === id) r = { node: n, parent, list };
      if (n.children) rec(n.children, n);
    }
  };
  rec(S.project.tree, null);
  return r;
}
const kindOf = (id: string): 'M' | 'L' | 'F' => (id[0] as 'M' | 'L' | 'F');
export function nextId(k: 'M' | 'L' | 'F'): string {
  const c = S.project.counters;
  c[k] += 1;
  return k + String(c[k]).padStart(3, '0');
}
const changedTree = () => { touch(); emit('tree'); };

export function addFolder(parentId?: string) {
  const p = parentId ? findNode(parentId)?.node : null;
  const n: TreeNode = { type: 'folder', id: nextId('F'), name: 'New folder', open: true, children: [] };
  (p && p.type === 'folder' ? p.children! : S.project.tree).push(n);
  if (p) p.open = true;
  changedTree();
  return n;
}
export function addSheet(parentId: string | undefined, kind: 'model' | 'layout') {
  const p = parentId ? findNode(parentId)?.node : null;
  const id = nextId(kind === 'model' ? 'M' : 'L');
  const n: TreeNode = { type: 'sheet', id, name: kind === 'model' ? 'New model sheet' : 'New layout' };
  S.sheets[id] = { id, kind, annotationScale: S.project.annotationScale, objects: [], ...(kind === 'layout' ? { paper: 'A3' } : {}) };
  const list = p && p.type === 'folder' ? p.children! : S.project.tree;
  list.push(n);
  if (p) p.open = true;
  changedTree();
  return n;
}
export function renameNode(id: string, name: string) {
  const f = findNode(id); if (!f || !name.trim()) return;
  f.node.name = name.trim(); changedTree();
}
export function removeNode(id: string) {
  const f = findNode(id); if (!f) return;
  const ids: string[] = [];
  walk([f.node], (n) => n.type === 'sheet' && ids.push(n.id));
  f.list.splice(f.list.indexOf(f.node), 1);
  for (const i of ids) { delete S.sheets[i]; delete S.project.states[i]; }
  S.sels = S.sels.filter((x) => !ids.includes(x.sheetId));
  changedTree(); emit('states', 'sheets', 'selection');
}
export function duplicateNode(id: string) {
  const f = findNode(id); if (!f || f.node.type !== 'sheet') return;
  const src = S.sheets[id];
  const nid = nextId(kindOf(id) === 'L' ? 'L' : 'M');
  S.sheets[nid] = { ...JSON.parse(JSON.stringify(src)), id: nid };
  f.list.splice(f.list.indexOf(f.node) + 1, 0, { type: 'sheet', id: nid, name: f.node.name + ' (copy)' });
  changedTree();
}
export function moveNode(id: string, targetId: string | null, into: boolean) {
  const f = findNode(id); if (!f) return;
  const tf = targetId ? findNode(targetId) : null;
  if (tf) {
    let bad = false; // không thả vào chính nó / con cháu của nó
    walk([f.node], (n) => { if (n.id === tf.node.id) bad = true; });
    if (bad) return;
  }
  f.list.splice(f.list.indexOf(f.node), 1);
  if (!tf) S.project.tree.push(f.node);
  else if (into && tf.node.type === 'folder') { tf.node.children!.push(f.node); tf.node.open = true; }
  else tf.list.splice(tf.list.indexOf(tf.node), 0, f.node);
  changedTree();
}
export function toggleFlag(id: string, flag: 'hidden' | 'locked') {
  const f = findNode(id); if (!f) return;
  f.node[flag] = !f.node[flag];
  if (flag === 'locked' && f.node.locked && S.project.states[id] && S.project.states[id] !== 'grey') S.project.states[id] = 'grey';
  touch(); emit('tree', 'states');
}

// ---------- trạng thái xám / vàng / đỏ ----------
export const redId = (): string | null => Object.keys(S.project.states).find((k) => S.project.states[k] === 'red') ?? null;
export function setState(id: string, st: SheetState | null): string | null {
  const f = findNode(id); if (!f || f.node.type !== 'sheet') return null;
  if (st && st !== 'grey' && f.node.locked) return 'Sheet is locked: only grey (view) allowed';
  if (st === 'red') { const r = redId(); if (r && r !== id) S.project.states[r] = 'yellow'; }
  if (st) S.project.states[id] = st; else delete S.project.states[id];
  if (!st) S.sels = S.sels.filter((x) => x.sheetId !== id);
  touch(); emit('states', 'tree', 'sheets', 'selection');
  return null;
}
/** Sheet đang hiển thị: có trạng thái và không bị ẩn; thứ tự xám → vàng → đỏ (đỏ vẽ sau cùng). */
export function displayed(): { id: string; state: SheetState; sheet: Sheet }[] {
  const rank = { grey: 0, yellow: 1, red: 2 };
  const out: { id: string; state: SheetState; sheet: Sheet }[] = [];
  walk(S.project.tree, (n) => {
    const st = S.project.states[n.id];
    if (n.type === 'sheet' && st && !n.hidden && S.sheets[n.id]?.kind === 'model') out.push({ id: n.id, state: st, sheet: S.sheets[n.id] });
  });
  return out.sort((a, b) => rank[a.state] - rank[b.state]);
}
export const sheetName = (id: string) => findNode(id)?.node.name ?? id;

export function annotationScale(): number {
  const r = redId();
  return (r && S.sheets[r]?.annotationScale) || S.project.annotationScale;
}
export function setAnnotationScale(v: number) {
  const r = redId();
  if (r) S.sheets[r].annotationScale = v; else S.project.annotationScale = v;
  touch(); emit('ui');
}
export function setUnits(u: Units) { S.ui.units = u; S.project.units = u; emit('ui'); }

// ---------- chỉnh sửa + undo / redo (một chồng chung, mỗi bước chụp lại các sheet bị đổi) ----------
type Entry = Record<string, string>; // sheetId → JSON objects trước khi đổi
const undoSt: Entry[] = [], redoSt: Entry[] = [];
/** Sheet sửa được: đang đỏ hoặc vàng và không khóa. */
export const canEdit = (id: string) => { const st = S.project.states[id]; return (st === 'red' || st === 'yellow') && !findNode(id)?.node.locked; };
/** Mọi thay đổi hình học đi qua đây để có undo/redo. Trả về false nếu không sheet nào sửa được. */
export function transact(ids: string[], fn: () => void): boolean {
  const ok = [...new Set(ids)].filter(canEdit);
  if (!ok.length) return false;
  const e: Entry = {}; for (const id of ok) e[id] = JSON.stringify(S.sheets[id].objects);
  undoSt.push(e); if (undoSt.length > 200) undoSt.shift(); redoSt.length = 0;
  fn(); touch(); emit('sheets');
  return true;
}
/** Chỉ sheet đỏ (dùng khi tạo đối tượng mới). */
export function editRed(fn: (objs: Obj[]) => void): boolean {
  const id = redId(); if (!id) return false;
  return transact([id], () => fn(S.sheets[id].objects));
}
function swap(from: Entry[], to: Entry[]) {
  const e = from.pop(); if (!e) return;
  const cur: Entry = {};
  for (const id of Object.keys(e)) if (S.sheets[id]) { cur[id] = JSON.stringify(S.sheets[id].objects); S.sheets[id].objects = JSON.parse(e[id]); }
  to.push(cur); S.sels = S.sels.filter((x) => S.sheets[x.sheetId]?.objects.some((o) => o.id === x.objId));
  touch(); emit('sheets', 'selection');
}
export const undo = () => swap(undoSt, redoSt);
export const redo = () => swap(redoSt, undoSt);
export function newObjId(sheet: Sheet, prefix: string) {
  let i = sheet.objects.length + 1;
  while (sheet.objects.some((o) => o.id === prefix + i)) i++;
  return prefix + i;
}

// ---------- đơn vị ----------
export const UNIT_F: Record<Units, number> = { mm: 1, cm: 10, m: 1000 };
export const fmtLen = (mm: number) => (mm / UNIT_F[S.ui.units]).toFixed(S.ui.units === 'mm' ? 1 : S.ui.units === 'cm' ? 2 : 3) + ' ' + S.ui.units;
export const fmtNum = (mm: number) => (mm / UNIT_F[S.ui.units]).toFixed(S.ui.units === 'mm' ? 1 : S.ui.units === 'cm' ? 2 : 3);

export function blankProject(): Bundle {
  return {
    project: {
      app: 'MacPlan', format: 1, name: 'New Project', units: 'mm', annotationScale: 50,
      counters: { M: 0, L: 0, F: 0 },
      tree: [], states: {},
    },
    sheets: {},
  };
}
