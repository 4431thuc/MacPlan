import type { Bundle, Project, Sheet, TreeNode } from './types';
import { S, toBundle, walk } from './store';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
let dirHandle: Any = null;
export const hasFSA = () => typeof (window as Any).showDirectoryPicker === 'function';

const BASE = import.meta.env.BASE_URL;
async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}
const sheetIds = (p: Project) => { const ids: string[] = []; walk(p.tree, (n: TreeNode) => n.type === 'sheet' && ids.push(n.id)); return ids; };

export async function loadSample(): Promise<Bundle> {
  dirHandle = null;
  const project = await getJson<Project>(BASE + 'sample-project/project.json');
  const sheets: Record<string, Sheet> = {};
  await Promise.all(sheetIds(project).map(async (id) => { sheets[id] = await getJson<Sheet>(`${BASE}sample-project/sheets/${id}.json`); }));
  return { project, sheets };
}

// ---------- thư mục thật (File System Access API) ----------
export async function openFolder(): Promise<Bundle> {
  const h: Any = await (window as Any).showDirectoryPicker({ mode: 'readwrite' });
  const pf = await h.getFileHandle('project.json');
  const project = JSON.parse(await (await pf.getFile()).text()) as Project;
  const sheets: Record<string, Sheet> = {};
  const sd = await h.getDirectoryHandle('sheets');
  for (const id of sheetIds(project)) {
    try { sheets[id] = JSON.parse(await (await (await sd.getFileHandle(id + '.json')).getFile()).text()); } catch { /* thiếu file: bỏ qua */ }
  }
  dirHandle = h;
  return { project, sheets };
}
const writeFile = async (dir: Any, name: string, text: string) => {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable(); await w.write(text); await w.close();
};
export async function saveFolder(): Promise<'folder' | 'download'> {
  if (!hasFSA()) { downloadBundle(); return 'download'; }
  if (!dirHandle) dirHandle = await (window as Any).showDirectoryPicker({ mode: 'readwrite' });
  const sd = await dirHandle.getDirectoryHandle('sheets', { create: true });
  await dirHandle.getDirectoryHandle('notes', { create: true });
  await dirHandle.getDirectoryHandle('export', { create: true });
  for (const id of Object.keys(S.sheets)) await writeFile(sd, id + '.json', JSON.stringify(S.sheets[id], null, 1));
  await writeFile(dirHandle, 'project.json', JSON.stringify(S.project, null, 1));
  S.dirty = false;
  return 'folder';
}
export const forgetFolder = () => { dirHandle = null; };

// ---------- bundle 1 file .json (điện thoại / trình duyệt không có FSA) ----------
export function download(name: string, data: BlobPart, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function downloadBundle() {
  download((S.project.name || 'project').replace(/\W+/g, '_') + '.macplan.json', JSON.stringify(toBundle(), null, 1), 'application/json');
  S.dirty = false;
}
export function openBundleFile(): Promise<Bundle> {
  return new Promise((res, rej) => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json';
    i.onchange = async () => {
      try {
        const b = JSON.parse(await i.files![0].text()) as Bundle;
        if (!b.project?.tree || !b.sheets) throw new Error('Not a MacPlan project bundle');
        dirHandle = null; res(b);
      } catch (e) { rej(e); }
    };
    i.click();
  });
}

// ---------- autosave IndexedDB ----------
const DB = 'macplan', ST = 'autosave', KEY = 'current';
const idb = (): Promise<IDBDatabase> => new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(ST);
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
export async function autosave() {
  try {
    const db = await idb();
    db.transaction(ST, 'readwrite').objectStore(ST).put(JSON.stringify({ at: Date.now(), bundle: toBundle() }), KEY);
  } catch { /* private mode: bỏ qua */ }
}
export async function loadAutosave(): Promise<{ bundle: Bundle; at: number } | null> {
  try {
    const db = await idb();
    return await new Promise((res) => {
      const q = db.transaction(ST).objectStore(ST).get(KEY);
      q.onsuccess = () => {
        try {
          const o = q.result ? JSON.parse(q.result) : null;
          res(!o ? null : o.bundle ? o : { bundle: o as Bundle, at: 0 }); // tương thích bản autosave cũ (chưa có at)
        } catch { res(null); }
      };
      q.onerror = () => res(null);
    });
  } catch { return null; }
}
