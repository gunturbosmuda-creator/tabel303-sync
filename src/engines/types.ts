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
  latestDrawDate?: string | null;
  latestDrawRaw?: string | null;
  latestPairs?: string[];
  recentPairs?: string[];
  isPartial: boolean;
  partialNotes: string[];
}

export type FunnySourceKey =
  | 'lotto'
  | 'pools'
  | 'sgp'
  | 'sdy'
  | 'sdy_lotto'
  | 'sdy_6d'
  | 'hk_6d';

export type FunnyQuotaStatus = 'putih' | 'biru' | 'merah' | 'kuning';

export interface FunnySourceSnapshot {
  key: FunnySourceKey;
  label: string;
  periodLabel: string;
  firstDate: string | null;
  lastDate: string | null;
  drawCount: number;
  latestDrawDate?: string | null;
  latestDrawRaw?: string | null;
  latestPairs?: string[];
  quotas: Record<string, FunnyQuotaStatus>; // "00" .. "99"
  counts: {
    putih: number;
    biru: number;
    merah: number;
    kuning: number;
  };
  hotSpots: PredixFrequencyItem[];
  sedikit?: string[];
  belum: string[];
  available: boolean;
}

export interface FunnySyncState {
  periode: string;
  syncedAt: string;
  sources: Partial<Record<string, FunnySourceSnapshot>>;
  lastResult?: string | null;
  totalUnitCap: number;
  stopLossPct: number;
}

export interface FunnyCandidateScore {
  number: string; // "00" .. "99"
  score: number;
  hotPenalty: number;
  quotaDelta: number;
  lastOverlapPenalty: number;
}

export interface FunnyLogicResult {
  /** Kontrak output ketat: tepat 4 digit angka /^\d{4}$/. */
  code4D: string;
  /** Alias eksplisit sesuai kebutuhan tampilan / copy guard. */
  output: string;
  seedHash: string;
  periode: string;
  syncedAt: string;
  sourcesUsed: FunnySourceKey[];
  missingSources: FunnySourceKey[];
  usedFallback: boolean;
  totalUnitCap: number;
  stopLossPct: number;
  effectiveCapAfterStopLoss: number;
  suggestedUnitPerPair: number;
  lastResultAvoided: string | null;
  frontPool: FunnyCandidateScore[];
  backPool: FunnyCandidateScore[];
  quotaSummary: {
    putih: number;
    biru: number;
    merah: number;
    kuning: number;
  };
  sourceSnapshots: Partial<Record<FunnySourceKey, FunnySourceSnapshot>>;
}

export interface PredixDataset {
  sourceLabel: string;
  monthKey: string;
  monthLabel: string;
  isManual: boolean;
  hasPartialWarning: boolean;
  lastUpdated: string;
  syncedAt?: string;
  bos: Record<PredixBosKey, PredixBosInput>;
  funnySources?: Partial<Record<FunnySourceKey, FunnySourceSnapshot>>;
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
  lastFunnyResult?: string | null;
  funnySyncedAt?: string;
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
  accent: 'emerald' | 'orange' | 'indigo' | 'cyan' | 'amber';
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
