import {
  buildBosPredictions,
  type BosPredictionCardData,
  type PredixMarketAccent,
  type PredixMarketKey,
} from './bosPredictionBuilder';
import { crowd100Engine } from './crowd100Engine';
import { buildDatasetFromTabel303 } from './datasetAdapter';
import { hedge100Engine } from './hedge100Engine';
import type { ResultsPayload } from '../types';
import type { PredixConfig, PredixDataset } from './types';

export interface GeneratorDigitScore {
  digit: string; // "0" .. "9"
  total: number;
  hedgeScore: number;
  crowdScore: number;
  convergenceBonus: number;
  inHedge2D: boolean;
  inCrowd2D: boolean;
  inBoth: boolean;
}

export interface GeneratorPair2D {
  pair: string; // "00" .. "99"
  source: 'both' | 'hedge' | 'crowd' | 'bb';
}

export interface GeneratorMarketResult {
  key: PredixMarketKey;
  tabLabel: string;
  title: string;
  accent: PredixMarketAccent;
  targetDate: string;
  targetDateLong: string;
  drawTimeLabel: string;
  statusLabel: string;
  countdownLabel: string;
  latestDrawRaw: string | null;
  latestDrawDate: string | null;
  mainDigits: string[]; // 5 digit unik terpilih (urut skor tertinggi)
  mainDigitsSorted: string[]; // 5 digit unik urut kecil -> besar
  mainDigitsCode: string; // mis. "13789"
  digitRanking: GeneratorDigitScore[]; // lengkap 10 digit (0..9)
  pairs2D: GeneratorPair2D[]; // 20 pasangan 2D BB dari 5 angka main (tanpa twin)
  pairs2DWithTwin: GeneratorPair2D[]; // 25 pasangan (termasuk twin)
  hedgePrimary2D: string[];
  crowdPrimary2D: string[];
  hedgePred3D: string[];
  crowdPred3D: string[];
  hedgePred4D: string[];
  crowdPred4D: string[];
  overlapDigits: string[]; // digit yang muncul di kedua logika
  copyMainText: string;
  copyFullText: string;
}

export interface GeneratorOutput {
  monthLabel: string;
  sourceLabel: string;
  markets: GeneratorMarketResult[];
  copyAllText: string;
}

const DEFAULT_CONFIG: PredixConfig = {
  totalBudgetUnits: 600,
  stopLossPercent: 30,
};

function addDigitsFromList(
  map: number[],
  items: string[],
  weight: number,
  seenSet?: Set<string>
): void {
  for (const raw of items) {
    const digits = raw.replace(/\D/g, '');
    for (const ch of digits) {
      const idx = Number(ch);
      if (idx >= 0 && idx <= 9) {
        map[idx] += weight;
        if (seenSet) seenSet.add(ch);
      }
    }
  }
}

function computeMarketHashTieBreak(
  marketKey: PredixMarketKey,
  targetDate: string,
  latestDrawRaw: string | null,
  digit: string
): number {
  const material = `${marketKey}|${targetDate}|${latestDrawRaw ?? ''}|${digit}`;
  let h = 2166136261;
  for (let i = 0; i < material.length; i += 1) {
    h ^= material.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100) / 10000;
}

function build2DPairsFromFiveDigits(
  digits: string[],
  hedge2DSet: Set<string>,
  crowd2DSet: Set<string>,
  includeTwin: boolean
): GeneratorPair2D[] {
  const pairs: GeneratorPair2D[] = [];
  for (let i = 0; i < digits.length; i += 1) {
    for (let j = 0; j < digits.length; j += 1) {
      if (!includeTwin && i === j) continue;
      const pair = `${digits[i]}${digits[j]}`;
      const inH = hedge2DSet.has(pair);
      const inC = crowd2DSet.has(pair);
      let source: GeneratorPair2D['source'] = 'bb';
      if (inH && inC) source = 'both';
      else if (inH) source = 'hedge';
      else if (inC) source = 'crowd';
      pairs.push({ pair, source });
    }
  }
  return pairs;
}

function buildMarketGenerator(
  dataset: PredixDataset,
  hedgeCard: BosPredictionCardData,
  crowdCard: BosPredictionCardData,
  hedgeGlobalDigitBonus: number[],
  crowdGlobalDigitBonus: number[]
): GeneratorMarketResult {
  const hedgeScores = new Array<number>(10).fill(0);
  const crowdScores = new Array<number>(10).fill(0);
  const hedgeSeen = new Set<string>();
  const crowdSeen = new Set<string>();
  const hedge2DDigits = new Set<string>();
  const crowd2DDigits = new Set<string>();

  // 1. Bobot dari hasil HEDGE 100% pasaran ini
  addDigitsFromList(hedgeScores, hedgeCard.primaryNumbers, 4, hedgeSeen);
  addDigitsFromList(hedgeScores, hedgeCard.primaryNumbers, 0, hedge2DDigits);
  addDigitsFromList(hedgeScores, hedgeCard.pred3D, 2, hedgeSeen);
  addDigitsFromList(hedgeScores, hedgeCard.pred4D, 1.5, hedgeSeen);

  // 2. Bobot dari hasil crowd100% pasaran ini
  addDigitsFromList(crowdScores, crowdCard.primaryNumbers, 4, crowdSeen);
  addDigitsFromList(crowdScores, crowdCard.primaryNumbers, 0, crowd2DDigits);
  addDigitsFromList(crowdScores, crowdCard.pred3D, 2, crowdSeen);
  addDigitsFromList(crowdScores, crowdCard.pred4D, 1.5, crowdSeen);

  // 3. Tambahkan dukungan distribusi global ringan dari masing-masing engine (0..2.5)
  for (let d = 0; d < 10; d += 1) {
    hedgeScores[d] += hedgeGlobalDigitBonus[d];
    crowdScores[d] += crowdGlobalDigitBonus[d];
  }

  // 4. Gabungkan skor + bonus irisan kedua logika + tie-breaker deterministik pasaran
  const digitRanking: GeneratorDigitScore[] = [];
  for (let d = 0; d < 10; d += 1) {
    const ch = String(d);
    const inH = hedgeSeen.has(ch);
    const inC = crowdSeen.has(ch);
    const inBoth = inH && inC;
    const convergenceBonus =
      (inBoth ? 6 : 0) + (hedge2DDigits.has(ch) && crowd2DDigits.has(ch) ? 3 : 0);

    const tie = computeMarketHashTieBreak(
      hedgeCard.key,
      hedgeCard.targetDate,
      hedgeCard.latestDrawRaw,
      ch
    );

    const total = hedgeScores[d] + crowdScores[d] + convergenceBonus + tie;

    digitRanking.push({
      digit: ch,
      total: Number(total.toFixed(2)),
      hedgeScore: Number(hedgeScores[d].toFixed(1)),
      crowdScore: Number(crowdScores[d].toFixed(1)),
      convergenceBonus,
      inHedge2D: hedge2DDigits.has(ch),
      inCrowd2D: crowd2DDigits.has(ch),
      inBoth,
    });
  }

  digitRanking.sort((a, b) => b.total - a.total || a.digit.localeCompare(b.digit));

  const mainDigits = digitRanking.slice(0, 5).map((item) => item.digit);
  const mainDigitsSorted = [...mainDigits].sort((a, b) => a.localeCompare(b));
  const mainDigitsCode = mainDigitsSorted.join('');

  const overlapDigits = digitRanking
    .filter((item) => item.inBoth)
    .map((item) => item.digit);

  const hedge2DSet = new Set(hedgeCard.primaryNumbers);
  const crowd2DSet = new Set(crowdCard.primaryNumbers);

  const pairs2D = build2DPairsFromFiveDigits(mainDigitsSorted, hedge2DSet, crowd2DSet, false);
  const pairs2DWithTwin = build2DPairsFromFiveDigits(mainDigitsSorted, hedge2DSet, crowd2DSet, true);

  const copyMainText = `${hedgeCard.title} (${hedgeCard.targetDate} · ${hedgeCard.drawTimeLabel})\n5 Angka Main: ${mainDigitsSorted.join(' ')} (${mainDigitsCode})`;
  const copyFullText = [
    copyMainText,
    `2D BB (${pairs2D.length} pasang): ${pairs2D.map((p) => p.pair).join('*')}`,
    `Basis Gabungan: HEDGE 100% + crowd100%`,
  ].join('\n');

  // Pastikan dataset dibaca untuk konsistensi bila suatu saat perlu info periode
  void dataset;

  return {
    key: hedgeCard.key,
    tabLabel: hedgeCard.tabLabel,
    title: hedgeCard.title,
    accent: hedgeCard.accent,
    targetDate: hedgeCard.targetDate,
    targetDateLong: hedgeCard.targetDateLong,
    drawTimeLabel: hedgeCard.drawTimeLabel,
    statusLabel: hedgeCard.statusLabel,
    countdownLabel: hedgeCard.countdownLabel,
    latestDrawRaw: hedgeCard.latestDrawRaw,
    latestDrawDate: hedgeCard.latestDrawDate,
    mainDigits,
    mainDigitsSorted,
    mainDigitsCode,
    digitRanking,
    pairs2D,
    pairs2DWithTwin,
    hedgePrimary2D: hedgeCard.primaryNumbers,
    crowdPrimary2D: crowdCard.primaryNumbers,
    hedgePred3D: hedgeCard.pred3D,
    crowdPred3D: crowdCard.pred3D,
    hedgePred4D: hedgeCard.pred4D,
    crowdPred4D: crowdCard.pred4D,
    overlapDigits,
    copyMainText,
    copyFullText,
  };
}

/**
 * Menghasilkan 5 Angka Main (BBFS 5 digit) untuk masing-masing pasaran
 * berdasarkan gabungan deterministik HEDGE 100% + crowd100%.
 */
export function buildGeneratorFromPayload(
  payload: ResultsPayload,
  monthKey?: string
): GeneratorOutput {
  const dataset = buildDatasetFromTabel303(payload, monthKey);
  const hedgeRes = hedge100Engine.calculate(dataset, DEFAULT_CONFIG);
  const crowdRes = crowd100Engine.calculate(dataset, DEFAULT_CONFIG);

  const hedgeCards = buildBosPredictions({
    logicId: hedge100Engine.id,
    logicName: hedge100Engine.name,
    dataset,
    result: hedgeRes,
  });

  const crowdCards = buildBosPredictions({
    logicId: crowd100Engine.id,
    logicName: crowd100Engine.name,
    dataset,
    result: crowdRes,
  });

  // Distribusi digit global (kepala + ekor, normalisasi 0..2.5) dari HEDGE 100% & crowd100%
  const hedgeGlobalRaw = new Array<number>(10).fill(0);
  for (const item of [...hedgeRes.headDistribution, ...hedgeRes.tailDistribution]) {
    const idx = Number(item.digit);
    if (idx >= 0 && idx <= 9) {
      hedgeGlobalRaw[idx] += item.hedgeCount * 2 + item.pairCount * 1.5;
    }
  }
  const maxHedgeGlobal = Math.max(1, ...hedgeGlobalRaw);
  const hedgeGlobalBonus = hedgeGlobalRaw.map((v) => (v / maxHedgeGlobal) * 2.5);

  const crowdGlobalRaw = new Array<number>(10).fill(0);
  for (const item of [...crowdRes.headDistribution, ...crowdRes.tailDistribution]) {
    const idx = Number(item.digit);
    if (idx >= 0 && idx <= 9) {
      crowdGlobalRaw[idx] += item.superCount * 2 + item.midCount * 1;
    }
  }
  const maxCrowdGlobal = Math.max(1, ...crowdGlobalRaw);
  const crowdGlobalBonus = crowdGlobalRaw.map((v) => (v / maxCrowdGlobal) * 2.5);

  const crowdMap = new Map(crowdCards.map((c) => [c.key, c]));
  const markets: GeneratorMarketResult[] = [];

  for (const hedgeCard of hedgeCards) {
    const crowdCard = crowdMap.get(hedgeCard.key);
    if (!crowdCard) continue;
    markets.push(
      buildMarketGenerator(
        dataset,
        hedgeCard,
        crowdCard,
        hedgeGlobalBonus,
        crowdGlobalBonus
      )
    );
  }

  const copyAllText = [
    `GENERATOR PANEL1302 — 5 Angka Main (${dataset.monthLabel})`,
    'Basis: Gabungan HEDGE 100% + crowd100%',
    '',
    ...markets.map(
      (m) =>
        `• ${m.tabLabel} (${m.targetDate} ${m.drawTimeLabel}): ${m.mainDigitsSorted.join(' ')} (${m.mainDigitsCode})`
    ),
  ].join('\n');

  return {
    monthLabel: dataset.monthLabel,
    sourceLabel: dataset.sourceLabel,
    markets,
    copyAllText,
  };
}
