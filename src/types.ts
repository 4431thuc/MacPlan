export type V3 = [number, number, number];
export type SheetState = 'grey' | 'yellow' | 'red';
export type Units = 'mm' | 'cm' | 'm';

export interface ConcreteObj {
  id: string; type: 'concrete'; kind: 'beam' | 'column' | 'slab' | 'footing';
  name: string; min: V3; size: V3; grade?: string; exposure?: string;
}
export interface RebarObj {
  id: string; type: 'rebar'; hostId?: string; pos: number; dia: number;
  grade: string; cover: number; points: V3[]; array?: { count: number; step: V3 };
}
export interface LineObj { id: string; type: 'line'; a: V3; b: V3 }
export interface PolyObj { id: string; type: 'poly'; pts: V3[]; closed: boolean }
export interface CircleObj { id: string; type: 'circle'; c: V3; r: number }
/** Cung tròn trong mặt phẳng XY, góc độ ngược chiều kim đồng hồ từ a0 tới a1. */
export interface ArcObj { id: string; type: 'arc'; c: V3; r: number; a0: number; a1: number }
/**
 * Section box (thẳng đứng): đường cắt p1→p2 trên plan, nhìn về phía `side` (+1 = bên trái p1→p2),
 * độ sâu `depth`, cao từ z0 tới z1. `place` = góc dưới-trái của khung view section trong không gian plan.
 */
export interface SectionObj {
  id: string; type: 'section'; name: string; p1: [number, number]; p2: [number, number];
  side: 1 | -1; depth: number; z0: number; z1: number; place: [number, number];
}
export type Obj = ConcreteObj | RebarObj | LineObj | PolyObj | CircleObj | ArcObj | SectionObj;

export interface Sheet {
  id: string; kind: 'model' | 'layout'; annotationScale: number;
  paper?: string; objects: Obj[];
}

export interface TreeNode {
  type: 'folder' | 'sheet'; id: string; name: string;
  open?: boolean; hidden?: boolean; locked?: boolean; children?: TreeNode[];
}

export interface Project {
  app: 'MacPlan'; format: 1; name: string; units: Units; annotationScale: number;
  counters: { M: number; L: number; F: number };
  tree: TreeNode[];
  states: Record<string, SheetState>;
}

export interface Bundle { project: Project; sheets: Record<string, Sheet> }
