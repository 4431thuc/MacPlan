import type { Bundle, Obj, Project, Sheet, SheetState, TreeNode, Units } from './types';
import type { ViewKind } from './geom';

export type Ev = 'project' | 'sheets' | 'states' | 'ui' | 'selection' | 'tree';
const subs: Record<Ev, Set<() => void>> = {
  project: new Set(), sheets: new Set(), states: new Set(), ui: new Set(), selection: new Set(), tree: new Set(),
};
export const on = (e: Ev | Ev[], fn: () => void) => (Array.isArray(e) ? e : [e]).forEach((x) => subs[x].add(fn));
export const emit = (...es: Ev[]) => es.forEach((e) => subs[e].forEach((f) => f()));

export type Tool = 'select' | 'line';
export type LayoutMode = '1' | '2' | '3' | '4';

export const S = {
  project: blankProject().project as Project,
  sheets: {} as Record<string, Sheet>,
  dirty: false,
  ui: {
    ortho: false, polar: true, snap: true, grid: true, angle: 30,
    units: 'mm' as Units, layout: '3' as LayoutMode, active: 'plan' as ViewKind,
    tool: 'select' as Tool, mobile: false, treeSel: '' as string, command: 'Select',
  },
  sel: null as null | { sheetId: string; objId: string },
};

let autosaveFn: (() => void) | null = null;
export const setAutosave = (f: () => void) => (autosaveFn = f);
let t: number | undefined;
export function touch() {
  S.dirty = true;
  clearTimeout(t);
  t = window.setTimeout(() => autosaveFn?.(), 800);
}

export function setProject(b: Bundle) {
  S.project = b.project; S.sheets = b.sheets; S.dirty = false; S.sel = null; history.clear();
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
  const list = p && p.type === 'folder' ? p.children! : S.project.tree[0]?.children ?? S.project.tree;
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
  for (const i of ids) { delete S.sheets[i]; delete S.project.states[i]; history.delete(i); }
  if (S.sel && ids.includes(S.sel.sheetId)) S.sel = null;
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
  if (S.sel && S.sel.sheetId === id && !st) S.sel = null;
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

// ---------- undo / redo theo sheet đỏ ----------
const history = new Map<string, { undo: string[]; redo: string[] }>();
const hist = (id: string) => { let h = history.get(id); if (!h) history.set(id, (h = { undo: [], redo: [] })); return h; };
/** Mọi thay đổi hình học của sheet đỏ đi qua đây để có undo/redo. */
export function editRed(fn: (objs: Obj[]) => void): boolean {
  const id = redId(); if (!id) return false;
  const sh = S.sheets[id];
  const h = hist(id);
  h.undo.push(JSON.stringify(sh.objects)); h.redo = [];
  if (h.undo.length > 200) h.undo.shift();
  fn(sh.objects);
  touch(); emit('sheets');
  return true;
}
function applySnapshot(id: string, snap: string) { S.sheets[id].objects = JSON.parse(snap); S.sel = null; touch(); emit('sheets', 'selection'); }
export function undo() {
  const id = redId(); if (!id) return; const h = hist(id); const s = h.undo.pop(); if (!s) return;
  h.redo.push(JSON.stringify(S.sheets[id].objects)); applySnapshot(id, s);
}
export function redo() {
  const id = redId(); if (!id) return; const h = hist(id); const s = h.redo.pop(); if (!s) return;
  h.undo.push(JSON.stringify(S.sheets[id].objects)); applySnapshot(id, s);
}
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
      counters: { M: 0, L: 0, F: 1 },
      tree: [{ type: 'folder', id: 'F001', name: 'New Project', open: true, children: [] }], states: {},
    },
    sheets: {},
  };
}
