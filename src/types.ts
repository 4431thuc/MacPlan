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
export type Obj = ConcreteObj | RebarObj | LineObj;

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
