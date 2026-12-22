export type PredixBosKey = 'sdy' | 'lotto' | 'pools';

export interface PredixFrequencyItem {
  number: string; // "00" .. "99"
  count: number;
}

export interface PredixBosInput {
  id: PredixBosKey;
  name: string;
  periodLabel: string;
  firstDate: string | null;
  lastDate: string | null;
  drawCount: number;
  counts: {
    belum: number;
    sisa: number;
    habis: number;
    pinjam: number;
  };
  sedikit: string[];
  palingBanyak: PredixFrequencyItem[];
  belum: string[];
  declaredTotals?: {
    sedikit?: number;
    palingBanyak?: number;
    belum?: number;
  };
  isPartial: boolean;
  partialNotes: string[];
}

export interface PredixDataset {
  sourceLabel: string;
  monthKey: string;
  monthLabel: string;
  isManual: boolean;
  hasPartialWarning: boolean;
  lastUpdated: string;
  bos: Record<PredixBosKey, PredixBosInput>;
}

export type LowestPayoutSpaceMode = '2D' | '4D';

export type LowestPayoutMarket =
  | '4D'
  | '3D'
  | '2D'
  | 'Colok Bebas'
  | 'Besar/Kecil'
  | 'Ganjil/Genap';

export interface LowestPayoutTicket {
  id: string;
  market: LowestPayoutMarket;
  target: string; // e.g. "1234", "234", "34", "7", "Besar", "Kecil", "Ganjil", "Genap"
  bet: number; // b_i >= 0
  odds?: number; // optional override for k_{m_i}
}

export interface LowestPayoutConfig {
  spaceMode: LowestPayoutSpaceMode;
  defaultOdds: Record<LowestPayoutMarket, number>;
  tickets: LowestPayoutTicket[];
}

export interface PredixConfig {
  totalBudgetUnits: number; // default 600 (100 per pasangan bila 6 pasangan)
  stopLossPercent: number; // default 30%
  lowestPayout?: LowestPayoutConfig;
}

export interface PredixSnapshot<TResult = unknown> {
  id: string;
  logicId: string;
  logicName: string;
  savedAt: string;
  monthLabel: string;
  sourceLabel: string;
  isManual: boolean;
  hasPartialWarning: boolean;
  result: TResult;
}

export interface PredixFormulaItem {
  label: string;
  expression: string;
  explanation: string;
}

export interface PredixFormulaStep {
  title: string;
  detail: string;
}

export interface PredixFormulaDoc {
  tagline: string;
  accent: 'emerald' | 'orange' | 'indigo' | 'cyan';
  dataFlow: string;
  steps: PredixFormulaStep[];
  formulas: PredixFormulaItem[];
  tieBreakers: string[];
  notes: string[];
}

export interface PredixLogicEngine<TResult = unknown> {
  id: string;
  name: string;
  shortLabel: string;
  description: string;
  storageKey: string;
  formulaDoc?: PredixFormulaDoc;
  calculate: (dataset: PredixDataset, config: PredixConfig) => TResult;
  formatCopySummary: (result: TResult, dataset: PredixDataset) => string;
  saveSnapshot: (result: TResult, dataset: PredixDataset) => PredixSnapshot<TResult>[];
  loadSnapshots: () => PredixSnapshot<TResult>[];
  deleteSnapshot: (snapshotId: string) => PredixSnapshot<TResult>[];
  clearSnapshots: () => void;
}
