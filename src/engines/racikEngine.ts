import { EREK_EREK_DATA } from '../data/erekErekData.js';
import type { CategoryData, ResultsPayload } from '../types';
import { parseDateSortKey, isPendingValue } from '../utils/dataUtils';
import { buildDatasetFromTabel303, buildFunnySourcesFromPayload } from './datasetAdapter';
import { crowdEngine } from './crowdEngine';
import { funnyEngine } from './funnyEngine';
import { hedgeEngine } from './hedgeEngine';
import { lowestPayoutEngine } from './lowestPayoutEngine';
import type {
  FunnyQuotaStatus,
  FunnySourceKey,
  FunnySourceSnapshot,
  PredixConfig,
  PredixDataset,
} from './types';

export type RacikMarketKey = FunnySourceKey;
export type RacikTargetMode = '2D' | '3D' | '4D';
export type RacikSetOp = 'union' | 'intersection' | 'exclude';
export type RacikOutputSep = 'space' | 'comma' | 'star' | 'hash' | 'newline';
export type RacikSortMode = 'asc' | 'desc' | 'score';
export type RacikBacktestRange = '7' | '14' | '30' | 'all';

export type RacikAutoSourceId =
  | 'predix_hedge'
  | 'predix_crowd'
  | 'predix_lowest'
  | 'predix_funny'
  | 'gaskan_putih'
  | 'gaskan_biru'
  | 'gaskan_merah'
  | 'gaskan_kuning';

export interface RacikMarketMeta {
  key: RacikMarketKey;
  label: string;
  categoryKey: string;
  columnName: string;
  fallbackCategoryKey?: string;
  fallbackColumnName?: string;
}

export const RACIK_MARKETS: RacikMarketMeta[] = [
  { key: 'sdy', label: 'SDY', categoryKey: 'hk-sgp-sdy', columnName: 'SDY' },
  {
    key: 'sgp',
    label: 'SGP',
    categoryKey: 'hk-sgp-sdy',
    columnName: 'SGP',
    fallbackCategoryKey: 'sgp-4d',
    fallbackColumnName: 'SGP 4D',
  },
  { key: 'pools', label: 'HK Pools', categoryKey: 'hk-sgp-sdy', columnName: 'HK' },
  { key: 'lotto', label: 'HK Lotto', categoryKey: 'hk-lotto', columnName: 'HK LOTTO' },
  { key: 'sdy_6d', label: 'SDY 6D', categoryKey: 'sdy-6d', columnName: 'SDY 6D' },
  { key: 'hk_6d', label: 'HK 6D', categoryKey: 'hk-6d', columnName: 'HK 6D' },
];

export const RACIK_AUTO_SOURCES: Array<{
  id: RacikAutoSourceId;
  label: string;
  group: 'predix' | 'gaskan';
  tone: 'emerald' | 'cyan' | 'rose' | 'amber' | 'indigo' | 'slate';
}> = [
  { id: 'predix_hedge', label: 'logika hedge', group: 'predix', tone: 'emerald' },
  { id: 'predix_crowd', label: 'logika crowd (Hot)', group: 'predix', tone: 'rose' },
  { id: 'predix_lowest', label: 'logika lowest payout', group: 'predix', tone: 'indigo' },
  { id: 'predix_funny', label: 'logika funny', group: 'predix', tone: 'amber' },
  { id: 'gaskan_putih', label: 'Gaskan Putih (Belum)', group: 'gaskan', tone: 'slate' },
  { id: 'gaskan_biru', label: 'Gaskan Biru (Sisa 1)', group: 'gaskan', tone: 'cyan' },
  { id: 'gaskan_merah', label: 'Gaskan Merah (Habis)', group: 'gaskan', tone: 'rose' },
  { id: 'gaskan_kuning', label: 'Gaskan Kuning (Pinjam)', group: 'gaskan', tone: 'amber' },
];

export interface RacikFilterConfig {
  excludeMerah: boolean;
  excludeKuning: boolean;
  excludeHotSpots: boolean;
  minHotCount: number;
  excludeCrowdSuper: boolean;
  excludeRecentDays: 0 | 1 | 3 | 7;
  excludeCrossMarketToday: boolean;
  excludeTwin: boolean;
  excludeCliche: boolean;
  parity: 'all' | 'even' | 'odd';
  size: 'all' | 'big' | 'small';
  zone: 'all' | 'tengah' | 'tepi';
  useSumRange: boolean;
  sumMin: number;
  sumMax: number;
  includeHeadDigits: string; // e.g. "012"
  excludeTailDigits: string; // e.g. "9"
  mirrorMode: 'keep' | 'dedupe';
  onlyErekRelated: boolean;
}

export interface RacikModalConfig {
  currency: 'UNIT' | 'RP';
  allocationMode: 'flat' | 'split';
  splitPrimaryPct: number; // e.g. 70 (remaining 30% to secondary/biru)
  totalCap: number;
  stopLossPct: number;
  discountPct: number;
  odds: number; // multiplier per winning line
}

export interface RacikKeptItem {
  value: string;
  tail2D: string;
  quotaStatus: FunnyQuotaStatus | null;
  score: number;
  tier: 'primary' | 'secondary';
  erekRelated: boolean;
  crossMarketFlag: boolean;
  restored: boolean;
}

export interface RacikRemovedItem {
  value: string;
  tail2D: string;
  reasons: string[];
}

export interface RacikPipelineResult {
  kept: RacikKeptItem[];
  removed: RacikRemovedItem[];
  lastDraw2D: string | null;
  lastDrawDate: string | null;
  crossMarketHits2D: string[];
  erekRelatedSet: string[];
  targetSnapshot: FunnySourceSnapshot | null;
}

export interface RacikModalResult {
  lineCount: number;
  primaryCount: number;
  secondaryCount: number;
  primaryStake: number;
  secondaryStake: number;
  avgStakePerLine: number;
  grossCost: number;
  netCost: number;
  discountSaved: number;
  grossPayoutPrimary: number;
  grossPayoutSecondary: number;
  netProfitPrimary: number;
  netProfitSecondary: number;
  roiPrimaryPct: number;
  stopLossLimit: number;
  isOverStopLoss: boolean;
  maxSafeLinesForBep: number;
  isOverBep: boolean;
  effectiveCap: number;
}

export interface RacikBacktestDay {
  date: string;
  actualRaw: string;
  actualTail: string;
  keptCount: number;
  hit: boolean;
  dayCost: number;
  dayPayout: number;
  dayNet: number;
  runningBalance: number;
  skippedReason?: string;
}

export interface RacikBacktestResult {
  marketLabel: string;
  mode: RacikTargetMode;
  daysTested: number;
  wins: number;
  losses: number;
  hitRatePct: number;
  maxLoseStreak: number;
  totalCost: number;
  totalPayout: number;
  netBalance: number;
  roiPct: number;
  rows: RacikBacktestDay[];
}

export interface RacikPreset {
  id: string;
  name: string;
  savedAt: string;
  market: RacikMarketKey;
  mode: RacikTargetMode;
  selectedSources: RacikAutoSourceId[];
  setOp: RacikSetOp;
  manualText: string;
  bbfsDigits: string;
  poltar: { as: string; kop: string; kepala: string; ekor: string };
  filters: RacikFilterConfig;
  modal: RacikModalConfig;
}

export const RACIK_PRESETS_STORAGE_KEY = 'tabel303_racik_presets_v1';

export const DEFAULT_RACIK_FILTERS: RacikFilterConfig = {
  excludeMerah: true,
  excludeKuning: false,
  excludeHotSpots: false,
  minHotCount: 3,
  excludeCrowdSuper: false,
  excludeRecentDays: 1,
  excludeCrossMarketToday: false,
  excludeTwin: false,
  excludeCliche: true,
  parity: 'all',
  size: 'all',
  zone: 'all',
  useSumRange: false,
  sumMin: 4,
  sumMax: 14,
  includeHeadDigits: '',
  excludeTailDigits: '',
  mirrorMode: 'keep',
  onlyErekRelated: false,
};

export const DEFAULT_RACIK_MODAL: RacikModalConfig = {
  currency: 'UNIT',
  allocationMode: 'flat',
  splitPrimaryPct: 70,
  totalCap: 600,
  stopLossPct: 30,
  discountPct: 29,
  odds: 70,
};

const CLICHE_4D = new Set<string>([
  '0123',
  '1234',
  '2345',
  '3456',
  '4567',
  '5678',
  '6789',
  '9876',
  '8765',
  '7654',
  '6543',
  '5432',
  '4321',
  '3210',
]);

function targetLength(mode: RacikTargetMode): number {
  return mode === '4D' ? 4 : mode === '3D' ? 3 : 2;
}

function getCategoryRowsForMarket(
  payload: ResultsPayload,
  meta: RacikMarketMeta
): Array<{ date: string; sortKey: number; digits: string; raw: string }> {
  const tryLoad = (catKey: string, colName: string) => {
    const cat = payload.categories[catKey];
    if (!cat) return [];
    const dateCol = cat.columns[0] ?? 'Tanggal';
    const out: Array<{ date: string; sortKey: number; digits: string; raw: string }> = [];
    for (const row of cat.rows) {
      const rawDate = (row[dateCol] ?? '').trim();
      const rawVal = (row[colName] ?? '').trim();
      if (isPendingValue(rawVal)) continue;
      const digits = rawVal.replace(/\D/g, '');
      if (digits.length < 2) continue;
      const sortKey = parseDateSortKey(rawDate);
      if (sortKey > 0) {
        out.push({ date: rawDate, sortKey, digits, raw: rawVal });
      }
    }
    return out.sort((a, b) => b.sortKey - a.sortKey);
  };

  const primary = tryLoad(meta.categoryKey, meta.columnName);
  if (primary.length > 0) return primary;
  if (meta.fallbackCategoryKey && meta.fallbackColumnName) {
    return tryLoad(meta.fallbackCategoryKey, meta.fallbackColumnName);
  }
  return [];
}

function getMarketMeta(key: RacikMarketKey): RacikMarketMeta {
  return RACIK_MARKETS.find((m) => m.key === key) ?? RACIK_MARKETS[0];
}

export function getLatestDrawForMarket(
  payload: ResultsPayload,
  marketKey: RacikMarketKey
): { date: string; raw: string; digits: string; tail2D: string } | null {
  const rows = getCategoryRowsForMarket(payload, getMarketMeta(marketKey));
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    date: r.date,
    raw: r.raw,
    digits: r.digits,
    tail2D: r.digits.slice(-2).padStart(2, '0'),
  };
}

export function parseManualCandidates(rawText: string, mode: RacikTargetMode): string[] {
  const len = targetLength(mode);
  const tokens = rawText.split(/[\s,*#;|/\r\n]+/).filter(Boolean);
  const seen = new Set<string>();
  const out: string[] = [];

  for (const tok of tokens) {
    const digits = tok.replace(/\D/g, '');
    if (digits.length < len) continue;
    const norm = digits.slice(-len).padStart(len, '0');
    if (!seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }
  return out;
}

/**
 * Membangun kombinasi BBFS deterministik (tanpa acak/generate).
 * Maksimal 7 digit agar performa tetap instan di HP (7P4 = 840 kombinasi).
 */
export function buildBbfsCombinations(
  rawDigits: string,
  mode: RacikTargetMode
): string[] {
  const uniqueDigits = Array.from(new Set(rawDigits.replace(/\D/g, '').split(''))).slice(
    0,
    7
  );
  const len = targetLength(mode);
  if (uniqueDigits.length < len) return [];

  const results: string[] = [];
  const used = new Array<boolean>(uniqueDigits.length).fill(false);

  const build = (current: string) => {
    if (current.length === len) {
      results.push(current);
      return;
    }
    for (let i = 0; i < uniqueDigits.length; i += 1) {
      if (used[i]) continue;
      used[i] = true;
      build(current + uniqueDigits[i]);
      used[i] = false;
    }
  };

  build('');
  return results;
}

/**
 * Pola Tarung (Poltar) deterministik per posisi digit (As/Kop/Kepala/Ekor).
 */
export function buildPoltarCombinations(
  poltar: { as: string; kop: string; kepala: string; ekor: string },
  mode: RacikTargetMode
): string[] {
  const clean = (s: string) =>
    Array.from(new Set(s.replace(/\D/g, '').split(''))).sort();
  const kepala = clean(poltar.kepala);
  const ekor = clean(poltar.ekor);
  if (kepala.length === 0 || ekor.length === 0) return [];

  const out: string[] = [];
  const MAX_OUT = 1000;

  if (mode === '2D') {
    for (const k of kepala) {
      for (const e of ekor) {
        out.push(`${k}${e}`);
        if (out.length >= MAX_OUT) return out;
      }
    }
    return out;
  }

  const kop = clean(poltar.kop);
  if (kop.length === 0) return [];
  if (mode === '3D') {
    for (const kp of kop) {
      for (const k of kepala) {
        for (const e of ekor) {
          out.push(`${kp}${k}${e}`);
          if (out.length >= MAX_OUT) return out;
        }
      }
    }
    return out;
  }

  const as = clean(poltar.as);
  if (as.length === 0) return [];
  for (const a of as) {
    for (const kp of kop) {
      for (const k of kepala) {
        for (const e of ekor) {
          out.push(`${a}${kp}${k}${e}`);
          if (out.length >= MAX_OUT) return out;
        }
      }
    }
  }
  return out;
}

function lift2DToMode(items2D: string[], mode: RacikTargetMode): string[] {
  const unique = Array.from(new Set(items2D.filter((x) => /^\d{2}$/.test(x))));
  if (mode === '2D') return unique;
  // Untuk 3D/4D, tarik hanya jika user punya angka 2D murni sebagai ekor; lewati duplikasi liar
  if (mode === '3D') return unique.slice(0, 20).map((x) => `0${x}`);
  return unique.slice(0, 20).map((x) => `00${x}`);
}

export function collectAutoSourceNumbers(
  sourceId: RacikAutoSourceId,
  dataset: PredixDataset,
  targetSnap: FunnySourceSnapshot | null,
  mode: RacikTargetMode
): string[] {
  const cfg: PredixConfig = { totalBudgetUnits: 600, stopLossPercent: 30 };

  if (sourceId === 'predix_hedge') {
    const res = hedgeEngine.calculate(dataset, cfg);
    const nums = [
      ...res.hedgePairs.flatMap((p) => [p.a, p.b]),
      ...res.splitPairs.flatMap((p) => [p.a, p.b]),
    ];
    return lift2DToMode(nums, mode);
  }
  if (sourceId === 'predix_crowd') {
    const res = crowdEngine.calculate(dataset, cfg);
    const nums = res.entries
      .filter((e) => e.zone === 'super_crowd' || e.zone === 'mid_crowd')
      .map((e) => e.number);
    return lift2DToMode(nums, mode);
  }
  if (sourceId === 'predix_lowest') {
    const res = lowestPayoutEngine.calculate(dataset, {
      ...cfg,
      lowestPayout: {
        spaceMode: mode === '4D' ? '4D' : '2D',
        defaultOdds: {
          '4D': 3000,
          '3D': 400,
          '2D': 70,
          'Colok Bebas': 1.5,
          'Besar/Kecil': 1.9,
          'Ganjil/Genap': 1.9,
        },
        tickets: [],
      },
    });
    const nums = res.safeTop5.map((o) => o.outcome);
    if (mode === '4D') {
      return Array.from(new Set(nums.filter((x) => /^\d{4}$/.test(x))));
    }
    return lift2DToMode(
      nums.map((x) => x.slice(-2)),
      mode
    );
  }
  if (sourceId === 'predix_funny') {
    const res = funnyEngine.calculate(dataset, cfg);
    if (mode === '4D') {
      const list = [res.code4D];
      for (const f of res.frontPool.slice(0, 4)) {
        for (const b of res.backPool.slice(0, 4)) {
          if (f.number !== b.number) list.push(`${f.number}${b.number}`);
        }
      }
      return Array.from(new Set(list));
    }
    const nums = [
      res.code4D.slice(2, 4),
      res.code4D.slice(0, 2),
      ...res.frontPool.slice(0, 6).map((x) => x.number),
      ...res.backPool.slice(0, 6).map((x) => x.number),
    ];
    return lift2DToMode(nums, mode);
  }

  // Gaskan status groups from active target market snapshot
  const colorMap: Record<
    'gaskan_putih' | 'gaskan_biru' | 'gaskan_merah' | 'gaskan_kuning',
    FunnyQuotaStatus
  > = {
    gaskan_putih: 'putih',
    gaskan_biru: 'biru',
    gaskan_merah: 'merah',
    gaskan_kuning: 'kuning',
  };
  const wanted = colorMap[sourceId];
  if (!targetSnap) return [];
  const nums = Object.entries(targetSnap.quotas)
    .filter(([, status]) => status === wanted)
    .map(([num]) => num)
    .sort();
  return lift2DToMode(nums, mode);
}

export function combineCandidateSets(
  lists: string[][],
  op: RacikSetOp
): string[] {
  const nonEmpty = lists.filter((l) => l.length > 0);
  if (nonEmpty.length === 0) return [];

  if (op === 'union') {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const list of nonEmpty) {
      for (const item of list) {
        if (!seen.has(item)) {
          seen.add(item);
          out.push(item);
        }
      }
    }
    return out;
  }

  if (op === 'intersection') {
    const base = Array.from(new Set(nonEmpty[0]));
    return base.filter((x) => nonEmpty.slice(1).every((list) => list.includes(x)));
  }

  // exclude: ambil list pertama lalu buang semua elemen yang ada di list sisanya
  const excluded = new Set<string>();
  for (const list of nonEmpty.slice(1)) {
    for (const item of list) excluded.add(item);
  }
  return Array.from(new Set(nonEmpty[0])).filter((x) => !excluded.has(x));
}

function getErekRelatedSet(base2D: string | null): Set<string> {
  const out = new Set<string>();
  if (!base2D) return out;
  const entry = (
    EREK_EREK_DATA as Array<{ angka: string; terkait: string[] }>
  ).find((x) => x.angka === base2D);
  if (!entry) return out;
  out.add(entry.angka);
  for (const t of entry.terkait) {
    if (/^\d{2}$/.test(t)) out.add(t);
  }
  return out;
}

function isTwinValue(value: string): boolean {
  if (value.length === 2) return value[0] === value[1];
  const counts = new Map<string, number>();
  for (const ch of value) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  return Array.from(counts.values()).some((c) => c >= 3) || new Set(value).size === 1;
}

function isClicheValue(value: string): boolean {
  if (CLICHE_4D.has(value)) return true;
  if (value.length >= 3) {
    let inc = true;
    let dec = true;
    for (let i = 1; i < value.length; i += 1) {
      if (Number(value[i]) !== Number(value[i - 1]) + 1) inc = false;
      if (Number(value[i]) !== Number(value[i - 1]) - 1) dec = false;
    }
    return inc || dec;
  }
  return false;
}

function buildMirrorKey(value: string): string {
  return value.split('').sort().join('');
}

export function runRacikPipeline(params: {
  payload: ResultsPayload;
  marketKey: RacikMarketKey;
  mode: RacikTargetMode;
  candidates: string[];
  filters: RacikFilterConfig;
  restoredValues?: string[];
  datasetOverride?: PredixDataset;
}): RacikPipelineResult {
  const { payload, marketKey, mode, candidates, filters } = params;
  const restoredSet = new Set(params.restoredValues ?? []);
  const dataset = params.datasetOverride ?? buildDatasetFromTabel303(payload);
  const funnySources = dataset.funnySources ?? buildFunnySourcesFromPayload(payload, dataset.monthKey);
  const targetSnapshot = funnySources[marketKey] ?? null;

  const meta = getMarketMeta(marketKey);
  const targetRows = getCategoryRowsForMarket(payload, meta);
  const lastDraw = targetRows[0] ?? null;
  const lastDraw2D = lastDraw ? lastDraw.digits.slice(-2).padStart(2, '0') : null;
  const recent2D = new Set(
    filters.excludeRecentDays > 0
      ? targetRows
          .slice(0, filters.excludeRecentDays)
          .map((r) => r.digits.slice(-2).padStart(2, '0'))
      : []
  );

  // Kumpulkan keluaran hari ini dari pasaran lain (cegah tumpang tindih lintas pasaran)
  const crossMarketHits = new Set<string>();
  const refDate = lastDraw?.date ?? '';
  if (refDate) {
    for (const other of RACIK_MARKETS) {
      if (other.key === marketKey) continue;
      const otherRows = getCategoryRowsForMarket(payload, other);
      const match = otherRows.find((r) => r.date === refDate);
      if (match) {
        crossMarketHits.add(match.digits.slice(-2).padStart(2, '0'));
      }
    }
  }

  // Super crowd list dari crowdEngine
  const crowdRes = crowdEngine.calculate(dataset, {
    totalBudgetUnits: 600,
    stopLossPercent: 30,
  });
  const superCrowdSet = new Set(
    crowdRes.entries.filter((e) => e.zone === 'super_crowd').map((e) => e.number)
  );
  const hotCountMap = new Map<string, number>();
  for (const h of targetSnapshot?.hotSpots ?? []) {
    hotCountMap.set(h.number, h.count);
  }

  const erekRelated = getErekRelatedSet(lastDraw2D);
  const includeHeadSet = new Set(filters.includeHeadDigits.replace(/\D/g, '').split(''));
  const excludeTailSet = new Set(filters.excludeTailDigits.replace(/\D/g, '').split(''));

  const len = targetLength(mode);
  const uniqueCandidates = Array.from(
    new Set(
      candidates
        .map((c) => c.replace(/\D/g, ''))
        .filter((c) => c.length >= len)
        .map((c) => c.slice(-len).padStart(len, '0'))
    )
  );

  const kept: RacikKeptItem[] = [];
  const removed: RacikRemovedItem[] = [];
  const seenMirror = new Set<string>();

  for (const value of uniqueCandidates) {
    const tail2D = value.slice(-2).padStart(2, '0');
    const headDigit = tail2D[0];
    const tailDigit = tail2D[1];
    const tailNum = Number(tail2D);
    const digitSum = Number(headDigit) + Number(tailDigit);
    const quotaStatus = targetSnapshot?.quotas[tail2D] ?? null;
    const hotCount = hotCountMap.get(tail2D) ?? 0;
    const isErekRel = erekRelated.has(tail2D);
    const isCrossHit = crossMarketHits.has(tail2D);

    const reasons: string[] = [];

    if (filters.excludeMerah && quotaStatus === 'merah') {
      reasons.push('Gaskan Merah (Habis)');
    }
    if (filters.excludeKuning && quotaStatus === 'kuning') {
      reasons.push('Gaskan Kuning (Pinjam)');
    }
    if (filters.excludeHotSpots && hotCount >= filters.minHotCount) {
      reasons.push(`Hot Spot (${hotCount}×)`);
    }
    if (filters.excludeCrowdSuper && superCrowdSet.has(tail2D)) {
      reasons.push('Super Crowd');
    }
    if (filters.excludeRecentDays > 0 && recent2D.has(tail2D)) {
      reasons.push(`Keluar ${filters.excludeRecentDays} hari terakhir`);
    }
    if (filters.excludeCrossMarketToday && isCrossHit) {
      reasons.push('Bentrok pasaran lain hari ini');
    }
    if (filters.excludeTwin && isTwinValue(value)) {
      reasons.push('Angka kembar/twin');
    }
    if (filters.excludeCliche && isClicheValue(value)) {
      reasons.push('Urutan klise');
    }
    if (filters.parity === 'even' && tailNum % 2 !== 0) {
      reasons.push('Bukan Genap');
    }
    if (filters.parity === 'odd' && tailNum % 2 === 0) {
      reasons.push('Bukan Ganjil');
    }
    if (filters.size === 'big' && tailNum < 50) {
      reasons.push('Bukan Besar (50–99)');
    }
    if (filters.size === 'small' && tailNum >= 50) {
      reasons.push('Bukan Kecil (00–49)');
    }
    if (filters.zone === 'tengah' && (tailNum < 25 || tailNum > 74)) {
      reasons.push('Di luar Tengah (25–74)');
    }
    if (filters.zone === 'tepi' && tailNum >= 25 && tailNum <= 74) {
      reasons.push('Di luar Tepi (00–24 / 75–99)');
    }
    if (
      filters.useSumRange &&
      (digitSum < filters.sumMin || digitSum > filters.sumMax)
    ) {
      reasons.push(`Jumlah ${digitSum} di luar ${filters.sumMin}–${filters.sumMax}`);
    }
    if (includeHeadSet.size > 0 && !includeHeadSet.has(headDigit)) {
      reasons.push(`Kepala ${headDigit} tidak diizinkan`);
    }
    if (excludeTailSet.size > 0 && excludeTailSet.has(tailDigit)) {
      reasons.push(`Ekor ${tailDigit} diblokir`);
    }
    if (filters.onlyErekRelated && !isErekRel) {
      reasons.push('Tidak terkait Erek-Erek terakhir');
    }
    if (filters.mirrorMode === 'dedupe' && reasons.length === 0) {
      const mKey = buildMirrorKey(value);
      if (seenMirror.has(mKey)) {
        reasons.push('Cermin bolak-balik (BB) dirapikan');
      } else {
        seenMirror.add(mKey);
      }
    }

    const wasRestored = restoredSet.has(value);
    if (reasons.length > 0 && !wasRestored) {
      removed.push({ value, tail2D, reasons });
      continue;
    }

    // Skor deterministik sederhana untuk pengurutan prioritas aman
    let score = 0;
    if (quotaStatus === 'putih') score += 12;
    else if (quotaStatus === 'biru') score += 8;
    else if (quotaStatus === 'kuning') score -= 6;
    else if (quotaStatus === 'merah') score -= 18;
    score -= hotCount * 5;
    if (superCrowdSet.has(tail2D)) score -= 10;
    if (isErekRel) score += 3;
    if (isCrossHit) score -= 4;

    const tier: 'primary' | 'secondary' =
      quotaStatus === 'putih' || (!quotaStatus && !superCrowdSet.has(tail2D))
        ? 'primary'
        : 'secondary';

    kept.push({
      value,
      tail2D,
      quotaStatus,
      score,
      tier,
      erekRelated: isErekRel,
      crossMarketFlag: isCrossHit,
      restored: wasRestored && reasons.length > 0,
    });
  }

  return {
    kept,
    removed,
    lastDraw2D,
    lastDrawDate: lastDraw?.date ?? null,
    crossMarketHits2D: Array.from(crossMarketHits).sort(),
    erekRelatedSet: Array.from(erekRelated).sort(),
    targetSnapshot,
  };
}

export function formatRacikOutput(
  kept: RacikKeptItem[],
  sep: RacikOutputSep,
  sortMode: RacikSortMode
): string {
  const ordered = [...kept].sort((a, b) => {
    if (sortMode === 'score') {
      return b.score - a.score || a.value.localeCompare(b.value);
    }
    if (sortMode === 'desc') return b.value.localeCompare(a.value);
    return a.value.localeCompare(b.value);
  });
  const vals = ordered.map((x) => x.value);
  if (sep === 'comma') return vals.join(', ');
  if (sep === 'star') return vals.join('*');
  if (sep === 'hash') return vals.join('#');
  if (sep === 'newline') return vals.join('\n');
  return vals.join(' ');
}

export function calculateRacikModal(
  kept: RacikKeptItem[],
  modal: RacikModalConfig
): RacikModalResult {
  const totalCap = Math.max(0, Number(modal.totalCap) || 0);
  const stopLossPct = Math.min(100, Math.max(0, Number(modal.stopLossPct) || 0));
  const discountPct = Math.min(90, Math.max(0, Number(modal.discountPct) || 0));
  const odds = Math.max(1, Number(modal.odds) || 1);
  const discountFactor = 1 - discountPct / 100;

  const lineCount = kept.length;
  const primaryCount = kept.filter((x) => x.tier === 'primary').length;
  const secondaryCount = lineCount - primaryCount;

  let primaryStake = 0;
  let secondaryStake = 0;

  if (lineCount > 0) {
    if (modal.allocationMode === 'split' && primaryCount > 0 && secondaryCount > 0) {
      const pPct = Math.min(95, Math.max(5, Number(modal.splitPrimaryPct) || 70)) / 100;
      const netPrimaryBudget = totalCap * pPct;
      const netSecondaryBudget = totalCap * (1 - pPct);
      primaryStake = Math.floor(netPrimaryBudget / (primaryCount * discountFactor));
      secondaryStake = Math.floor(netSecondaryBudget / (secondaryCount * discountFactor));
    } else {
      const flatStake = Math.floor(totalCap / (lineCount * discountFactor));
      primaryStake = flatStake;
      secondaryStake = flatStake;
    }
  }

  const grossCost = primaryCount * primaryStake + secondaryCount * secondaryStake;
  const netCost = Math.round(grossCost * discountFactor);
  const discountSaved = Math.max(0, grossCost - netCost);

  const grossPayoutPrimary = Math.round(primaryStake * odds);
  const grossPayoutSecondary = Math.round(secondaryStake * odds);
  const netProfitPrimary = grossPayoutPrimary - netCost;
  const netProfitSecondary = grossPayoutSecondary - netCost;
  const roiPrimaryPct =
    netCost > 0 ? Math.round((netProfitPrimary / netCost) * 1000) / 10 : 0;

  const stopLossLimit = Math.round(totalCap * (stopLossPct / 100));
  const effectiveCap = Math.max(0, totalCap - stopLossLimit);
  const isOverStopLoss = netCost > totalCap || (lineCount > 0 && netCost > stopLossLimit && stopLossPct >= 100);

  // Jumlah line maksimal agar masih balik modal (BEP >= 0) bila tembus 1 line rata
  const maxSafeLinesForBep = Math.max(1, Math.floor(odds / discountFactor));
  const isOverBep = lineCount > 0 && netProfitPrimary < 0;

  return {
    lineCount,
    primaryCount,
    secondaryCount,
    primaryStake,
    secondaryStake,
    avgStakePerLine: lineCount > 0 ? Math.round(grossCost / lineCount) : 0,
    grossCost,
    netCost,
    discountSaved,
    grossPayoutPrimary,
    grossPayoutSecondary,
    netProfitPrimary,
    netProfitSecondary,
    roiPrimaryPct,
    stopLossLimit,
    isOverStopLoss,
    maxSafeLinesForBep,
    isOverBep,
    effectiveCap,
  };
}

function slicePayloadBeforeSortKey(
  payload: ResultsPayload,
  cutoffSortKey: number
): ResultsPayload {
  const categories: Record<string, CategoryData> = {};
  for (const [key, cat] of Object.entries(payload.categories)) {
    const dateCol = cat.columns[0] ?? 'Tanggal';
    categories[key] = {
      ...cat,
      rows: cat.rows.filter((r) => {
        const sk = parseDateSortKey(r[dateCol] ?? '');
        return sk > 0 && sk < cutoffSortKey;
      }),
    };
  }
  return {
    ...payload,
    categories,
  };
}

/**
 * Time-Machine Backtest (tanpa kebocoran data masa depan / no lookahead bias).
 * Pada setiap tanggal uji T, filter hanya melihat histori sebelum tanggal T.
 */
export function runRacikBacktest(params: {
  payload: ResultsPayload;
  marketKey: RacikMarketKey;
  mode: RacikTargetMode;
  filters: RacikFilterConfig;
  modal: RacikModalConfig;
  range: RacikBacktestRange;
  baseCandidates?: string[]; // opsional untuk BBFS/Manual; bila kosong pakai 00..99 (2D)
}): RacikBacktestResult {
  const { payload, marketKey, mode, filters, modal, range } = params;
  const meta = getMarketMeta(marketKey);
  const allRowsDesc = getCategoryRowsForMarket(payload, meta);
  const limit = range === 'all' ? allRowsDesc.length : Number(range);
  const targetRowsAsc = allRowsDesc.slice(0, limit).reverse();

  const len = targetLength(mode);
  const default2D = Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0'));
  const fixedCandidates =
    params.baseCandidates && params.baseCandidates.length > 0
      ? params.baseCandidates
      : mode === '2D'
        ? default2D
        : [];

  let wins = 0;
  let losses = 0;
  let currentLoseStreak = 0;
  let maxLoseStreak = 0;
  let totalCost = 0;
  let totalPayout = 0;
  let runningBalance = 0;
  const rows: RacikBacktestDay[] = [];

  for (const row of targetRowsAsc) {
    const actualTail = row.digits.slice(-len).padStart(len, '0');
    const pastPayload = slicePayloadBeforeSortKey(payload, row.sortKey);

    // Pastikan ada minimal 1 draw masa lalu untuk fair backtest
    const pastMarketRows = getCategoryRowsForMarket(pastPayload, meta);
    if (pastMarketRows.length === 0 || fixedCandidates.length === 0) {
      rows.push({
        date: row.date,
        actualRaw: row.raw,
        actualTail,
        keptCount: 0,
        hit: false,
        dayCost: 0,
        dayPayout: 0,
        dayNet: 0,
        runningBalance,
        skippedReason:
          fixedCandidates.length === 0
            ? 'Isi BBFS/Poltar/Manual untuk backtest 3D/4D'
            : 'Belum ada histori sebelumnya',
      });
      continue;
    }

    const pipe = runRacikPipeline({
      payload: pastPayload,
      marketKey,
      mode,
      candidates: fixedCandidates,
      filters,
    });
    const m = calculateRacikModal(pipe.kept, modal);
    const hitItem = pipe.kept.find((k) => k.value === actualTail);
    const hit = Boolean(hitItem);
    const dayCost = m.netCost;
    const dayPayout = hitItem
      ? hitItem.tier === 'primary'
        ? m.grossPayoutPrimary
        : m.grossPayoutSecondary
      : 0;
    const dayNet = dayPayout - dayCost;

    totalCost += dayCost;
    totalPayout += dayPayout;
    runningBalance += dayNet;

    if (hit) {
      wins += 1;
      currentLoseStreak = 0;
    } else {
      losses += 1;
      currentLoseStreak += 1;
      if (currentLoseStreak > maxLoseStreak) maxLoseStreak = currentLoseStreak;
    }

    rows.push({
      date: row.date,
      actualRaw: row.raw,
      actualTail,
      keptCount: pipe.kept.length,
      hit,
      dayCost,
      dayPayout,
      dayNet,
      runningBalance,
    });
  }

  const daysTested = wins + losses;
  const hitRatePct = daysTested > 0 ? Math.round((wins / daysTested) * 1000) / 10 : 0;
  const roiPct = totalCost > 0 ? Math.round((runningBalance / totalCost) * 1000) / 10 : 0;

  return {
    marketLabel: meta.label,
    mode,
    daysTested,
    wins,
    losses,
    hitRatePct,
    maxLoseStreak,
    totalCost,
    totalPayout,
    netBalance: runningBalance,
    roiPct,
    rows: rows.reverse(), // terbaru di atas agar nyaman discan
  };
}

export function loadRacikPresets(): RacikPreset[] {
  try {
    const raw = localStorage.getItem(RACIK_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RacikPreset[]) : [];
  } catch {
    return [];
  }
}

export function saveRacikPresets(presets: RacikPreset[]): void {
  try {
    localStorage.setItem(RACIK_PRESETS_STORAGE_KEY, JSON.stringify(presets.slice(0, 40)));
  } catch {
    // Abaikan bila storage penuh
  }
}
