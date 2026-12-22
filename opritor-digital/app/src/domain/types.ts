// Shared domain types. All lengths are in millimetres (float).

export type ProjectStatus = 'draft' | 'inProgress' | 'done' | 'archived';
export type DimensionMode = 'final' | 'cut';
export type ReferenceSide = 'left' | 'right';
export type SortStrategy = 'longToShort' | 'shortToLong' | 'minTravel' | 'asEntered' | 'priority';
export type Units = 'mm' | 'in';

export interface Part {
  id: string;
  name: string;
  /** finished length in mm (the dimension the stop sets, before deductions) */
  length: number;
  /** informational width in mm */
  width?: number;
  quantity: number;
  material?: string;
  /** edge banding thickness at end A / end B (mm) — only along the length */
  bandA: number;
  bandB: number;
  grain?: string;
  /** 1 = highest priority */
  priority: number;
  /** pieces already cut */
  done: number;
  /** use flip-stop for this part */
  flip?: boolean;
  notes?: string;
}

export interface Project {
  id: string;
  name: string;
  client: string;
  date: string; // ISO yyyy-mm-dd
  material: string;
  thickness: number;
  notes: string;
  status: ProjectStatus;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
  parts: Part[];
  bladeId?: string;
  dimensionMode: DimensionMode;
  /** extra length added to each piece for later machining */
  allowance: number;
  sortStrategy: SortStrategy;
  /** stock definitions for the cutting-stock optimizer */
  stock: StockItem[];
  trimStart: number;
  trimEnd: number;
}

export interface StockItem {
  id: string;
  length: number;
  /** null = unlimited */
  quantity: number | null;
  /** price per bar */
  price: number;
  label?: string;
}

export interface Blade {
  id: string;
  name: string;
  diameter: number;
  kerf: number;
  teeth: number;
  /** per-blade calibration offset added to every stop position (mm) */
  calibrationOffset: number;
  /** accumulated cutting time in seconds */
  usageSeconds: number;
  /** hours after which to remind sharpening */
  sharpenEveryHours: number;
  lastSharpened?: number;
}

export interface CutSettings {
  kerf: number;
  dimensionMode: DimensionMode;
  allowance: number;
  calibrationOffset: number;
  flipOffset: number;
}
