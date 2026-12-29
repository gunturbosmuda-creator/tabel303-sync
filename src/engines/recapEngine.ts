import {
  buildBosPredictions,
  PREDIX_MARKET_SCHEDULES,
  type PredixMarketAccent,
  type PredixMarketKey,
} from './bosPredictionBuilder';
import { crowd100Engine } from './crowd100Engine';
import { buildDatasetFromTabel303 } from './datasetAdapter';
import { buildGeneratorFromPayload } from './generatorEngine';
import { hedge100Engine } from './hedge100Engine';
import type { PredixConfig } from './types';
import type { CategoryData, ResultsPayload } from '../types';
import { isPendingValue, parseDateSortKey } from '../utils/dataUtils';

export type RecapLogicKey = 'hedge100' | 'crowd100' | 'generator';

export type RecapHitTier = '4D' | '3D' | '2D' | '2D_BB' | 'miss';

export interface RecapLogicEvaluation {
  logicKey: RecapLogicKey;
  logicLabel: string;
  tier: RecapHitTier;
  isHit: boolean;
  hitLabel: string; // e.g. "KENA 2D", "KENA 2D BB", "BBFS 3D", "LEWAT"
  matchedValue: string | null; // angka / digit yang cocok
  matchedDigitCount: number; // dipakai terutama oleh Generator (jumlah digit result yg ada di 5 AM)
  predicted2D: string[];
  predicted3D: string[];
  predicted4D: string[];
  predictedMainDigits?: string[]; // khusus Generator
}

export interface RecapDrawEntry {
  id: string;
  date: string; // DD-MM-YYYY
  sortKey: number;
  relativeLabel: string; // "Tadi Siang", "Semalam", "Kemarin", "2 Hari Lalu", "Sen, 26 Des"
  shortDateLabel: string; // "28/12"
  marketKey: PredixMarketKey;
  marketLabel: string; // "SDY Pools"
  tabLabel: string; // "SDY POOLS"
  accent: PredixMarketAccent;
  drawTimeLabel: string;
  actualRaw: string; // "4312"
  actual2D: string;
  actual2DBB: string;
  actual3D: string;
  actual4D: string;
  evaluations: Record<RecapLogicKey, RecapLogicEvaluation>;
  anyHit: boolean;
  bestTier: RecapHitTier;
}

export interface RecapLogicStats {
  logicKey: RecapLogicKey;
  logicLabel: string;
  total: number;
  hits: number;
  misses: number;
  hitRate: number; // 0..100
  count4D: number;
  count3D: number;
  count2D: number;
  count2DBB: number;
}

export interface RecapMarketStats {
  marketKey: PredixMarketKey;
  tabLabel: string;
  title: string;
  total: number;
  hitsByLogic: Record<RecapLogicKey, number>;
}

export interface RecapSummaryOutput {
  daysRange: number;
  entries: RecapDrawEntry[];
  statsByLogic: Record<RecapLogicKey, RecapLogicStats>;
  marketStats: RecapMarketStats[];
  latestByMarket: Partial<Record<PredixMarketKey, RecapDrawEntry>>;
}

const DEFAULT_CONFIG: PredixConfig = {
  totalBudgetUnits: 600,
  stopLossPercent: 30,
};

const MARKET_SOURCE_MAP: Record<
  PredixMarketKey,
  { categoryKey: string; columnName: string; title: string; tabLabel: string; accent: PredixMarketAccent; drawTimeLabel: string; isNight: boolean }
> = {
  sdy: {
    categoryKey: 'hk-sgp-sdy',
    columnName: 'SDY',
    title: 'SDY Pools',
    tabLabel: 'SDY POOLS',
    accent: 'cyan',
    drawTimeLabel: '13.50 WIB',
    isNight: false,
  },
  sdy_lotto: {
    categoryKey: 'sdy-lotto',
    columnName: 'SDY LOTTO',
    title: 'SDY Lotto',
    tabLabel: 'SDY LOTTO',
    accent: 'sky',
    drawTimeLabel: '13.50 WIB',
    isNight: false,
  },
  lotto: {
    categoryKey: 'hk-lotto',
    columnName: 'HK LOTTO',
    title: 'HK Lotto',
    tabLabel: 'HK LOTTO',
    accent: 'amber',
    drawTimeLabel: '23.00 WIB',
    isNight: true,
  },
  pools: {
    categoryKey: 'hk-sgp-sdy',
    columnName: 'HK',
    title: 'HK Pools',
    tabLabel: 'HK POOLS',
    accent: 'emerald',
    drawTimeLabel: '23.00 WIB',
    isNight: true,
  },
};

const DAY_SHORT_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTH_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const TIER_RANK: Record<RecapHitTier, number> = {
  '4D': 4,
  '3D': 3,
  '2D': 2,
  '2D_BB': 1,
  miss: 0,
};

function parseDmy(raw: string): { y: number; m: number; d: number } | null {
  const m = raw.trim().match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (!m) return null;
  return { d: Number(m[1]), m: Number(m[2]), y: Number(m[3]) };
}

function getWibTodayUtcDay(): number {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(new Date());
  const y = Number(parts.find((p) => p.type === 'year')?.value ?? '2026');
  const m = Number(parts.find((p) => p.type === 'month')?.value ?? '1');
  const d = Number(parts.find((p) => p.type === 'day')?.value ?? '1');
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

function formatRelativeLabel(dateStr: string, isNight: boolean, todayUtcDay: number): string {
  const parsed = parseDmy(dateStr);
  if (!parsed) return dateStr;
  const rowUtc = Date.UTC(parsed.y, parsed.m - 1, parsed.d);
  const rowDay = Math.floor(rowUtc / 86_400_000);
  const diff = todayUtcDay - rowDay;

  if (diff === 0) return isNight ? 'Malam Ini' : 'Tadi Siang';
  if (diff === 1) return isNight ? 'Semalam' : 'Kemarin';
  if (diff === 2) return '2 Hari Lalu';
  if (diff === 3) return '3 Hari Lalu';

  const dt = new Date(rowUtc);
  const dayName = DAY_SHORT_ID[dt.getUTCDay()] ?? '';
  const monName = MONTH_SHORT_ID[parsed.m - 1] ?? String(parsed.m);
  return `${dayName}, ${String(parsed.d).padStart(2, '0')} ${monName}`;
}

function getSimulatedNowMsForDate(dateStr: string): number {
  const parsed = parseDmy(dateStr);
  if (!parsed) return Date.now();
  // 06.00 WIB = 23.00 UTC hari sebelumnya, sehingga sched.targetDate jatuh tepat di tanggal keluaran tersebut
  return Date.UTC(parsed.y, parsed.m - 1, parsed.d, -1, 0, 0);
}

function truncatePayloadBeforeSortKey(
  payload: ResultsPayload,
  cutoffSortKey: number,
  labelDate: string
): ResultsPayload {
  const nextCategories: Record<string, CategoryData> = {};
  let totalRows = 0;

  for (const [catKey, cat] of Object.entries(payload.categories)) {
    const dateCol = cat.columns[0] ?? 'Tanggal';
    const filteredRows = cat.rows.filter((row) => {
      const sk = parseDateSortKey(row[dateCol] ?? row.Tanggal ?? '');
      return sk > 0 && sk < cutoffSortKey;
    });
    nextCategories[catKey] = {
      ...cat,
      rows: filteredRows,
    };
    totalRows += filteredRows.length;
  }

  return {
    ...payload,
    last_updated: `before-${labelDate}`,
    categories: nextCategories,
    total_rows: totalRows,
  };
}

function resolveMonthKeyFromDate(dateStr: string): string | undefined {
  const parsed = parseDmy(dateStr);
  if (!parsed) return undefined;
  return `${parsed.y}-${String(parsed.m).padStart(2, '0')}`;
}

function countDigitsInSet(digits: string, set: Set<string>): number {
  let count = 0;
  for (const ch of digits) {
    if (set.has(ch)) count += 1;
  }
  return count;
}

function evaluateCardHit(
  logicKey: 'hedge100' | 'crowd100',
  logicLabel: string,
  actualDigits: string,
  primaryNumbers: string[],
  pred3D: string[],
  pred4D: string[]
): RecapLogicEvaluation {
  const actual4D = actualDigits.length >= 4 ? actualDigits.slice(-4) : '';
  const actual3D = actualDigits.length >= 3 ? actualDigits.slice(-3) : '';
  const actual2D = actualDigits.slice(-2);
  const actual2DBB = actual2D.length === 2 ? `${actual2D[1]}${actual2D[0]}` : actual2D;

  let tier: RecapHitTier = 'miss';
  let matchedValue: string | null = null;
  let hitLabel = 'LEWAT';

  if (actual4D && pred4D.includes(actual4D)) {
    tier = '4D';
    matchedValue = actual4D;
    hitLabel = 'KENA 4D';
  } else if (actual3D && pred3D.includes(actual3D)) {
    tier = '3D';
    matchedValue = actual3D;
    hitLabel = 'KENA 3D';
  } else if (actual2D && primaryNumbers.includes(actual2D)) {
    tier = '2D';
    matchedValue = actual2D;
    hitLabel = 'KENA 2D';
  } else if (actual2DBB && actual2DBB !== actual2D && primaryNumbers.includes(actual2DBB)) {
    tier = '2D_BB';
    matchedValue = actual2DBB;
    hitLabel = 'KENA 2D BB';
  }

  // Hitung berapa digit 2D belakang yang cocok sebagai info tambahan saat lewat
  const digitPool = new Set(primaryNumbers.join('').split(''));
  const matchedDigitCount = countDigitsInSet(actual2D, digitPool);

  return {
    logicKey,
    logicLabel,
    tier,
    isHit: tier !== 'miss',
    hitLabel,
    matchedValue,
    matchedDigitCount,
    predicted2D: primaryNumbers,
    predicted3D: pred3D,
    predicted4D: pred4D,
  };
}

function evaluateGeneratorHit(
  actualDigits: string,
  mainDigitsSorted: string[]
): RecapLogicEvaluation {
  const mainSet = new Set(mainDigitsSorted);
  const actual4D = actualDigits.length >= 4 ? actualDigits.slice(-4) : '';
  const actual3D = actualDigits.length >= 3 ? actualDigits.slice(-3) : '';
  const actual2D = actualDigits.slice(-2);

  const allIn = (str: string) =>
    str.length > 0 && str.split('').every((ch) => mainSet.has(ch));

  let tier: RecapHitTier = 'miss';
  let matchedValue: string | null = null;
  let hitLabel = 'LEWAT';

  if (actual4D && allIn(actual4D)) {
    tier = '4D';
    matchedValue = actual4D;
    hitLabel = 'BBFS 4D';
  } else if (actual3D && allIn(actual3D)) {
    tier = '3D';
    matchedValue = actual3D;
    hitLabel = 'BBFS 3D';
  } else if (actual2D && allIn(actual2D)) {
    tier = '2D';
    matchedValue = actual2D;
    hitLabel = 'BBFS 2D';
  }

  const matchedDigitCount = countDigitsInSet(actual2D, mainSet);

  return {
    logicKey: 'generator',
    logicLabel: 'GENERATOR (5 AM)',
    tier,
    isHit: tier !== 'miss',
    hitLabel,
    matchedValue,
    matchedDigitCount,
    predicted2D: [],
    predicted3D: [],
    predicted4D: [],
    predictedMainDigits: mainDigitsSorted,
  };
}

function createEmptyLogicStats(logicKey: RecapLogicKey, logicLabel: string): RecapLogicStats {
  return {
    logicKey,
    logicLabel,
    total: 0,
    hits: 0,
    misses: 0,
    hitRate: 0,
    count4D: 0,
    count3D: 0,
    count2D: 0,
    count2DBB: 0,
  };
}

/**
 * Menghitung Recap Kena / Lewat secara 100% deterministik & bebas bocoran masa depan
 * untuk 4 pasaran (SDY Pools, SDY Lotto, HK Lotto, HK Pools) pada N hari terakhir.
 */
export function buildRecapFromPayload(
  payload: ResultsPayload,
  daysRange: number = 7
): RecapSummaryOutput {
  const safeDays = Math.max(1, Math.min(30, daysRange));
  const todayUtcDay = getWibTodayUtcDay();

  // 1. Kumpulkan semua tanggal unik yang punya minimal 1 keluaran valid di 4 pasaran
  const dateMap = new Map<number, string>();
  const actualsByDateMarket = new Map<string, string>();

  for (const meta of PREDIX_MARKET_SCHEDULES) {
    const src = MARKET_SOURCE_MAP[meta.key];
    const cat = payload.categories[src.categoryKey];
    if (!cat) continue;
    const dateCol = cat.columns[0] ?? 'Tanggal';

    for (const row of cat.rows) {
      const dateStr = (row[dateCol] ?? row.Tanggal ?? '').trim();
      const sortKey = parseDateSortKey(dateStr);
      const rawVal = (row[src.columnName] ?? '').trim();
      if (sortKey <= 0 || isPendingValue(rawVal)) continue;
      if (rawVal.replace(/\D/g, '').length < 2) continue;

      if (!dateMap.has(sortKey)) {
        dateMap.set(sortKey, dateStr);
      }
      actualsByDateMarket.set(`${sortKey}|${meta.key}`, rawVal);
    }
  }

  // Urutkan tanggal dari terbaru -> terlama, ambil `safeDays` tanggal terakhir
  const sortedDates = Array.from(dateMap.entries())
    .sort((a, b) => b[0] - a[0])
    .slice(0, safeDays);

  const entries: RecapDrawEntry[] = [];

  for (const [sortKey, dateStr] of sortedDates) {
    // 2. Bangun snapshot payload SEBELUM tanggal keluaran ini (nol bocoran!)
    const truncated = truncatePayloadBeforeSortKey(payload, sortKey, dateStr);

    // Pastikan masih ada minimal riwayat di sebelum tanggal ini
    const hasHistory = Object.values(truncated.categories).some((c) => c.rows.length > 0);
    if (!hasHistory) continue;

    // Gunakan bulan dari tanggal target jika sudah ada datanya, atau fallback ke bulan terbaru di truncated
    const targetMonthKey = resolveMonthKeyFromDate(dateStr);
    const dataset = buildDatasetFromTabel303(truncated, targetMonthKey);
    const hedgeRes = hedge100Engine.calculate(dataset, DEFAULT_CONFIG);
    const crowdRes = crowd100Engine.calculate(dataset, DEFAULT_CONFIG);
    const simulatedNowMs = getSimulatedNowMsForDate(dateStr);

    const hedgeCards = buildBosPredictions({
      logicId: hedge100Engine.id,
      logicName: hedge100Engine.name,
      dataset,
      result: hedgeRes,
      nowMs: simulatedNowMs,
    });
    const crowdCards = buildBosPredictions({
      logicId: crowd100Engine.id,
      logicName: crowd100Engine.name,
      dataset,
      result: crowdRes,
      nowMs: simulatedNowMs,
    });

    const genOutput = buildGeneratorFromPayload(truncated, targetMonthKey);

    const hedgeMap = new Map(hedgeCards.map((c) => [c.key, c]));
    const crowdMap = new Map(crowdCards.map((c) => [c.key, c]));
    const genMap = new Map(genOutput.markets.map((m) => [m.key, m]));

    // Urutan per tanggal: malam (HK) dulu di atas biar "Semalam" tampil paling atas sebelum "Kemarin siang"
    const orderedMarkets = [...PREDIX_MARKET_SCHEDULES].sort(
      (a, b) => b.drawHour - a.drawHour || a.title.localeCompare(b.title)
    );

    for (const meta of orderedMarkets) {
      const actualRaw = actualsByDateMarket.get(`${sortKey}|${meta.key}`);
      if (!actualRaw) continue;

      const actualDigits = actualRaw.replace(/\D/g, '');
      const actual2D = actualDigits.slice(-2);
      const actual2DBB = actual2D.length === 2 ? `${actual2D[1]}${actual2D[0]}` : actual2D;
      const actual3D = actualDigits.length >= 3 ? actualDigits.slice(-3) : '';
      const actual4D = actualDigits.length >= 4 ? actualDigits.slice(-4) : '';

      const hCard = hedgeMap.get(meta.key);
      const cCard = crowdMap.get(meta.key);
      const gMarket = genMap.get(meta.key);
      if (!hCard || !cCard || !gMarket) continue;

      const evalHedge = evaluateCardHit(
        'hedge100',
        'HEDGE 100%',
        actualDigits,
        hCard.primaryNumbers,
        hCard.pred3D,
        hCard.pred4D
      );
      const evalCrowd = evaluateCardHit(
        'crowd100',
        'crowd100%',
        actualDigits,
        cCard.primaryNumbers,
        cCard.pred3D,
        cCard.pred4D
      );
      const evalGen = evaluateGeneratorHit(actualDigits, gMarket.mainDigitsSorted);

      const allEvals = [evalHedge, evalCrowd, evalGen];
      const anyHit = allEvals.some((e) => e.isHit);
      const bestTier = allEvals.reduce<RecapHitTier>(
        (best, curr) => (TIER_RANK[curr.tier] > TIER_RANK[best] ? curr.tier : best),
        'miss'
      );

      const src = MARKET_SOURCE_MAP[meta.key];
      const parsed = parseDmy(dateStr);
      const shortDateLabel = parsed
        ? `${String(parsed.d).padStart(2, '0')}/${String(parsed.m).padStart(2, '0')}`
        : dateStr.slice(0, 5);

      entries.push({
        id: `${sortKey}-${meta.key}`,
        date: dateStr,
        sortKey,
        relativeLabel: formatRelativeLabel(dateStr, src.isNight, todayUtcDay),
        shortDateLabel,
        marketKey: meta.key,
        marketLabel: src.title,
        tabLabel: src.tabLabel,
        accent: src.accent,
        drawTimeLabel: src.drawTimeLabel,
        actualRaw,
        actual2D,
        actual2DBB,
        actual3D,
        actual4D,
        evaluations: {
          hedge100: evalHedge,
          crowd100: evalCrowd,
          generator: evalGen,
        },
        anyHit,
        bestTier,
      });
    }
  }

  // 3. Rekap statistik
  const statsByLogic: Record<RecapLogicKey, RecapLogicStats> = {
    hedge100: createEmptyLogicStats('hedge100', 'HEDGE 100%'),
    crowd100: createEmptyLogicStats('crowd100', 'crowd100%'),
    generator: createEmptyLogicStats('generator', 'GENERATOR (5 AM)'),
  };

  const marketStatsMap = new Map<PredixMarketKey, RecapMarketStats>();
  for (const meta of PREDIX_MARKET_SCHEDULES) {
    const src = MARKET_SOURCE_MAP[meta.key];
    marketStatsMap.set(meta.key, {
      marketKey: meta.key,
      tabLabel: src.tabLabel,
      title: src.title,
      total: 0,
      hitsByLogic: { hedge100: 0, crowd100: 0, generator: 0 },
    });
  }

  const latestByMarket: Partial<Record<PredixMarketKey, RecapDrawEntry>> = {};

  for (const entry of entries) {
    if (!latestByMarket[entry.marketKey]) {
      latestByMarket[entry.marketKey] = entry;
    }

    const mStat = marketStatsMap.get(entry.marketKey);
    if (mStat) mStat.total += 1;

    for (const key of ['hedge100', 'crowd100', 'generator'] as RecapLogicKey[]) {
      const ev = entry.evaluations[key];
      const st = statsByLogic[key];
      st.total += 1;
      if (ev.isHit) {
        st.hits += 1;
        if (mStat) mStat.hitsByLogic[key] += 1;
        if (ev.tier === '4D') st.count4D += 1;
        else if (ev.tier === '3D') st.count3D += 1;
        else if (ev.tier === '2D') st.count2D += 1;
        else if (ev.tier === '2D_BB') st.count2DBB += 1;
      } else {
        st.misses += 1;
      }
    }
  }

  for (const key of ['hedge100', 'crowd100', 'generator'] as RecapLogicKey[]) {
    const st = statsByLogic[key];
    st.hitRate = st.total > 0 ? Math.round((st.hits / st.total) * 100) : 0;
  }

  return {
    daysRange: safeDays,
    entries,
    statsByLogic,
    marketStats: Array.from(marketStatsMap.values()),
    latestByMarket,
  };
}

export function formatRecapCopyText(
  output: RecapSummaryOutput,
  filterLogic: 'all' | RecapLogicKey
): string {
  const lines: string[] = [
    `=== RECAP PREDIKSI PANEL1302 (${output.daysRange} Hari Terakhir) ===`,
  ];

  if (filterLogic === 'all') {
    for (const key of ['hedge100', 'crowd100', 'generator'] as RecapLogicKey[]) {
      const s = output.statsByLogic[key];
      lines.push(`• ${s.logicLabel}: ${s.hits}/${s.total} KENA (${s.hitRate}%)`);
    }
  } else {
    const s = output.statsByLogic[filterLogic];
    lines.push(`${s.logicLabel}: ${s.hits}/${s.total} KENA (${s.hitRate}%)`);
  }

  lines.push('');

  for (const e of output.entries.slice(0, 20)) {
    if (filterLogic === 'all') {
      const h = e.evaluations.hedge100.hitLabel;
      const c = e.evaluations.crowd100.hitLabel;
      const g = e.evaluations.generator.hitLabel;
      lines.push(
        `[${e.relativeLabel} ${e.shortDateLabel}] ${e.tabLabel} Keluar ${e.actualRaw} | HEDGE: ${h} | crowd: ${c} | 5AM: ${g}`
      );
    } else {
      const ev = e.evaluations[filterLogic];
      lines.push(
        `[${e.relativeLabel} ${e.shortDateLabel}] ${e.tabLabel} Keluar ${e.actualRaw} → ${ev.hitLabel}`
      );
    }
  }

  return lines.join('\n');
}
