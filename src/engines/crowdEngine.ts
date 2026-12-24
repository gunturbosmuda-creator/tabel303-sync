import { hedgeEngine, type HedgeCellStatus, type StageSummary } from './hedgeEngine';
import type {
  PredixBosKey,
  PredixConfig,
  PredixDataset,
  PredixLogicEngine,
  PredixSnapshot,
} from './types';

export type CrowdZoneStatus = 'super_crowd' | 'mid_crowd' | 'neutral';

export interface CrowdReferencePair {
  id: string;
  type: 'CROWD_REF';
  a: string;
  b: string;
  headA: string;
  headB: string;
  scoreA: number;
  scoreB: number;
  combinedScore: number;
  blockedAInHedge: boolean;
  blockedBInHedge: boolean;
  reason: string;
  allocationUnits: number;
  allocationPercent: number;
}

export interface CrowdAuditEntry {
  number: string; // "00" .. "99"
  head: string;
  tail: string;
  zone: CrowdZoneStatus;
  crowdScore: number;
  stage1Score: number;
  stage2Score: number;
  frequencyScore: number;
  hotFlagScore: number;
  sedikitScore: number;
  belumScore: number;
  intersectionBonus: number;
  totalHotFreq: number;
  hotBosList: Array<{ bos: string; count: number }>;
  belumBosList: string[];
  sedikitBosList: string[];
  isCrossHotCold: boolean;
  isAllThreeIntersection: boolean;
  inRefPair: string | null; // "C1" | "C2" | "C3" | null
  blockedInHedge: boolean;
  hedgeStatus: HedgeCellStatus;
  hedgePair: 'HEDGE' | 'SPLIT' | null;
  reason: string;
  scoreBreakdown: string;
}

export interface CrowdDigitDistributionItem {
  digit: string; // "0" .. "9"
  superCount: number;
  midCount: number;
  blockedHedgeCount: number;
}

export interface CrowdResult {
  calculatedAt: string;
  stats: {
    universeSize: 100;
    superCrowdCount: number;
    superCrowdPercent: number;
    midCrowdCount: number;
    midCrowdPercent: number;
    neutralCount: number;
    blockedInHedgeCount: number;
    superBlockedInHedgeCount: number;
    midBlockedInHedgeCount: number;
    superThresholdUsed: number;
    perBos: Array<{
      id: PredixBosKey;
      name: string;
      hotCount: number;
      hotPercent: number;
      sedikitCount: number;
      belumCount: number;
    }>;
  };
  stages: [StageSummary, StageSummary];
  superCrowdList: CrowdAuditEntry[];
  midCrowdList: CrowdAuditEntry[];
  referencePairs: CrowdReferencePair[];
  capRule: {
    totalBudgetUnits: number;
    totalPairs: number;
    unitsPerPair: number;
    percentPerPair: number;
    stopLossPercent: number;
    stopLossUnits: number;
    maxExposurePerNumber: number;
  };
  headDistribution: CrowdDigitDistributionItem[];
  tailDistribution: CrowdDigitDistributionItem[];
  entries: CrowdAuditEntry[]; // 00..99 deterministik
}

const STORAGE_KEY = 'predix_history_logika_crowd';
const MAX_SNAPSHOTS = 25;

const STAGE_1_ORDER: PredixBosKey[] = ['sdy', 'lotto', 'pools'];
const STAGE_2_ORDER: PredixBosKey[] = ['pools', 'lotto', 'sdy'];

const STAGE_1_WEIGHTS: Record<PredixBosKey, number> = { sdy: 3, lotto: 2, pools: 1 };
const STAGE_2_WEIGHTS: Record<PredixBosKey, number> = { pools: 3, lotto: 2, sdy: 1 };

const BOS_SHORT_NAME: Record<PredixBosKey, string> = {
  sdy: 'SDY Lotto',
  lotto: 'HK Lotto',
  pools: 'HK Pools',
};

// Ambang tetap deterministik untuk zona Super Crowd bila ada angka dengan konvergensi tinggi
const FIXED_SUPER_THRESHOLD = 32;

function computeStageSummary(
  dataset: PredixDataset,
  stageNumber: 1 | 2,
  order: PredixBosKey[],
  weightMap: Record<PredixBosKey, number>
): StageSummary {
  const allThree: string[] = [];
  const hotAndCold: string[] = [];

  for (let i = 0; i < 100; i += 1) {
    const num = String(i).padStart(2, '0');
    let presentBosCount = 0;
    let inHot = false;
    let inBelum = false;

    for (const bosKey of order) {
      const b = dataset.bos[bosKey];
      const hotHit = b.palingBanyak.some((x) => x.number === num);
      const belumHit = b.belum.includes(num);
      const sedikitHit = b.sedikit.includes(num);
      if (hotHit) inHot = true;
      if (belumHit) inBelum = true;
      if (hotHit || belumHit || sedikitHit) presentBosCount += 1;
    }

    if (presentBosCount === 3) {
      allThree.push(num);
    }
    if (inHot && inBelum) {
      hotAndCold.push(num);
    }
  }

  return {
    stageNumber,
    label: stageNumber === 1 ? 'Tahap 1 (Maju)' : 'Tahap 2 (Balik)',
    order,
    orderLabel: order.map((k) => BOS_SHORT_NAME[k]).join(' → '),
    intersectionAllThree: allThree,
    intersectionHotAndCold: hotAndCold,
    weightMap,
  };
}

/**
 * Menyusun 3 pasangan referensi teratas dari zona crowd secara 100% deterministik.
 * Diutamakan angka beda kepala/dekade untuk keperluan analisis eksposur/split/cap bandar.
 */
function buildCrowdReferencePairs(
  orderedCrowd: CrowdAuditEntry[],
  allocationUnits: number,
  allocationPercent: number
): CrowdReferencePair[] {
  const used = new Set<string>();
  const pairs: CrowdReferencePair[] = [];

  for (let i = 0; i < orderedCrowd.length && pairs.length < 3; i += 1) {
    const first = orderedCrowd[i];
    if (used.has(first.number)) continue;

    let second: CrowdAuditEntry | null = null;
    // Prioritaskan pasangan beda kepala agar analisis eksposur lebih tersebar
    for (let j = i + 1; j < orderedCrowd.length; j += 1) {
      const cand = orderedCrowd[j];
      if (!used.has(cand.number) && cand.head !== first.head) {
        second = cand;
        break;
      }
    }

    if (!second) {
      for (let j = i + 1; j < orderedCrowd.length; j += 1) {
        const cand = orderedCrowd[j];
        if (!used.has(cand.number)) {
          second = cand;
          break;
        }
      }
    }

    if (!second) break;

    used.add(first.number);
    used.add(second.number);

    pairs.push({
      id: `C${pairs.length + 1}`,
      type: 'CROWD_REF',
      a: first.number,
      b: second.number,
      headA: first.head,
      headB: second.head,
      scoreA: first.crowdScore,
      scoreB: second.crowdScore,
      combinedScore: first.crowdScore + second.crowdScore,
      blockedAInHedge: first.blockedInHedge,
      blockedBInHedge: second.blockedInHedge,
      reason:
        first.head !== second.head
          ? `Referensi crowd beda kepala (${first.head}x & ${second.head}x) · Skor gabungan ${
              first.crowdScore + second.crowdScore
            }`
          : `Referensi crowd teratas · Skor gabungan ${first.crowdScore + second.crowdScore}`,
      allocationUnits,
      allocationPercent,
    });
  }

  return pairs;
}

function computeDailyDrawSeed(dataset: PredixDataset): number {
  const material = STAGE_1_ORDER.map((k) => {
    const b = dataset.bos[k];
    return `${k}:${b.lastDate ?? ''}:${b.latestDrawRaw ?? ''}:${b.drawCount}:${b.counts.belum}`;
  }).join('|');
  let h = 2166136261;
  for (let i = 0; i < material.length; i += 1) {
    h ^= material.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 997 || 1;
}

function calculateCrowd(
  dataset: PredixDataset,
  config: PredixConfig
): CrowdResult {
  const stage1 = computeStageSummary(dataset, 1, STAGE_1_ORDER, STAGE_1_WEIGHTS);
  const stage2 = computeStageSummary(dataset, 2, STAGE_2_ORDER, STAGE_2_WEIGHTS);
  const dailySeed = computeDailyDrawSeed(dataset);

  // Hitung logika hedge pada dataset & config yang sama untuk badge perbandingan deterministik
  const hedgeBaseline = hedgeEngine.calculate(dataset, config);
  const hedgeMap = new Map(hedgeBaseline.entries.map((e) => [e.number, e]));
  const hedgeHotSet = new Set(hedgeBaseline.hotSpots.map((h) => h.number));

  const stage1AllSet = new Set(stage1.intersectionAllThree);
  const stage2AllSet = new Set(stage2.intersectionAllThree);
  const crossSet = new Set([
    ...stage1.intersectionHotAndCold,
    ...stage2.intersectionHotAndCold,
  ]);

  const rawEntries: CrowdAuditEntry[] = [];

  for (let i = 0; i < 100; i += 1) {
    const num = String(i).padStart(2, '0');
    const head = num[0];
    const tail = num[1];

    const hotBosList: Array<{ bos: string; count: number }> = [];
    const belumBosList: string[] = [];
    const sedikitBosList: string[] = [];

    let totalHotFreq = 0;
    let stage1Score = 0;
    let stage2Score = 0;
    let frequencyScore = 0;
    let hotFlagScore = 0;
    let sedikitScore = 0;
    let belumScore = 0;

    let recencyScore = 0;
    const latestHitBos: string[] = [];

    for (const bosKey of STAGE_1_ORDER) {
      const b = dataset.bos[bosKey];
      const hotMatch = b.palingBanyak.find((x) => x.number === num);
      const isBelum = b.belum.includes(num);
      const isSedikit = b.sedikit.includes(num);
      const w1 = STAGE_1_WEIGHTS[bosKey];
      const w2 = STAGE_2_WEIGHTS[bosKey];

      if (hotMatch) {
        hotBosList.push({ bos: BOS_SHORT_NAME[bosKey], count: hotMatch.count });
        totalHotFreq += hotMatch.count;
        frequencyScore += hotMatch.count * 5;
        hotFlagScore += 10;
        stage1Score += w1 * (hotMatch.count * 2 + 2);
        stage2Score += w2 * (hotMatch.count * 2 + 2);
      }

      if (b.latestPairs?.includes(num)) {
        recencyScore += 6;
        latestHitBos.push(BOS_SHORT_NAME[bosKey]);
      } else if (b.recentPairs?.includes(num)) {
        recencyScore += 3;
      }

      if (isSedikit) {
        sedikitBosList.push(BOS_SHORT_NAME[bosKey]);
        sedikitScore += 3;
        stage1Score += w1;
        stage2Score += w2;
      }

      if (isBelum) {
        belumBosList.push(BOS_SHORT_NAME[bosKey]);
        // Belum di banyak bos menandakan sepi; hanya jadi pengurang ringan kecuali bentrok dengan hot (ditangani di bonus irisan)
        belumScore -= 2;
      }
    }

    const isCrossHotCold = crossSet.has(num);
    const isAllThreeIntersection = stage1AllSet.has(num) || stage2AllSet.has(num);

    // Bonus irisan lintas tahap & konvergensi multi-bos
    let intersectionBonus = 0;
    if (hotBosList.length === 2) intersectionBonus += 14;
    if (hotBosList.length >= 3) intersectionBonus += 26;
    if (isCrossHotCold) intersectionBonus += 12;
    if (isAllThreeIntersection && (hotBosList.length > 0 || sedikitBosList.length > 0)) {
      intersectionBonus += 10;
    }

    const rawTotal =
      frequencyScore +
      hotFlagScore +
      sedikitScore +
      recencyScore +
      belumScore +
      intersectionBonus;

    // CrowdScore(x) minimum 0 (deterministik, tidak negatif)
    const crowdScore = Math.max(0, rawTotal);

    const hedgeRef = hedgeMap.get(num);
    const blockedInHedge =
      hedgeHotSet.has(num) ||
      hedgeRef?.status === 'hotspot' ||
      hedgeRef?.inPair === 'SPLIT';

    const reasonParts: string[] = [];
    if (hotBosList.length > 0) {
      reasonParts.push(
        `Paling Banyak di ${hotBosList.map((h) => `${h.bos} (${h.count}×)`).join(', ')}`
      );
    }
    if (latestHitBos.length > 0) {
      reasonParts.push(`Keluar terbaru (${latestHitBos.join(', ')})`);
    }
    if (sedikitBosList.length > 0) {
      reasonParts.push(`Sedikit di ${sedikitBosList.join(', ')}`);
    }
    if (belumBosList.length > 0) {
      reasonParts.push(`Belum di ${belumBosList.join(', ')}`);
    }
    if (isCrossHotCold) {
      reasonParts.push('Irisan lintas tahap: Paling Banyak & Belum');
    } else if (isAllThreeIntersection && hotBosList.length > 0) {
      reasonParts.push('Muncul di irisan 3 bos');
    }
    if (reasonParts.length === 0) {
      reasonParts.push('Tidak masuk kategori aktif pada periode ini');
    }

    const breakdownParts = [
      `Freq:${frequencyScore}`,
      `Hot:${hotFlagScore}`,
      `Sedikit:${sedikitScore}`,
      `Terbaru:${recencyScore}`,
      `Belum:${belumScore}`,
      `BonusIrisan:${intersectionBonus}`,
    ];

    rawEntries.push({
      number: num,
      head,
      tail,
      zone: 'neutral',
      crowdScore,
      stage1Score,
      stage2Score,
      frequencyScore,
      hotFlagScore,
      sedikitScore,
      belumScore,
      intersectionBonus,
      totalHotFreq,
      hotBosList,
      belumBosList,
      sedikitBosList,
      isCrossHotCold,
      isAllThreeIntersection,
      inRefPair: null,
      blockedInHedge,
      hedgeStatus: hedgeRef?.status ?? 'neutral',
      hedgePair: hedgeRef?.inPair ?? null,
      reason: reasonParts.join(' · '),
      scoreBreakdown: `${breakdownParts.join(' + ')} → CrowdScore(${num}) = ${crowdScore}`,
    });
  }

  const dailyTieScore = (num: string): number => {
    let x = dailySeed ^ (parseInt(num, 10) + 1) * 0x9e3779b1;
    x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
    return (x ^ (x >>> 16)) >>> 0;
  };

  // Tie-breaker arah tetap (Tahap 1 -> Tahap 2 -> Multi-bos -> Freq -> hash harian -> Angka naik)
  const rankedPositive = rawEntries
    .filter((e) => e.crowdScore > 0)
    .sort(
      (a, b) =>
        b.crowdScore - a.crowdScore ||
        b.stage1Score - a.stage1Score ||
        b.stage2Score - a.stage2Score ||
        b.hotBosList.length - a.hotBosList.length ||
        b.totalHotFreq - a.totalHotFreq ||
        dailyTieScore(a.number) - dailyTieScore(b.number) ||
        a.number.localeCompare(b.number)
    );

  // Tentukan ambang Super Crowd secara deterministik
  const qualifiesFixedSuper = rankedPositive.filter(
    (e) => e.crowdScore >= FIXED_SUPER_THRESHOLD || e.hotBosList.length >= 2 || e.isCrossHotCold
  );
  const superThresholdUsed =
    qualifiesFixedSuper.length >= 3
      ? FIXED_SUPER_THRESHOLD
      : rankedPositive[Math.min(5, Math.max(0, rankedPositive.length - 1))]?.crowdScore ??
        FIXED_SUPER_THRESHOLD;

  const superSet = new Set<string>();
  const midSet = new Set<string>();

  for (const e of rankedPositive) {
    if (
      e.crowdScore >= superThresholdUsed ||
      e.hotBosList.length >= 2 ||
      (e.isCrossHotCold && e.hotBosList.length > 0)
    ) {
      superSet.add(e.number);
    } else if (e.hotBosList.length > 0 || e.crowdScore >= 4 || e.sedikitBosList.length >= 2) {
      midSet.add(e.number);
    }
  }

  // Jika belum ada 6 angka gabungan pada super+mid saat data awal bulan, promosikan kandidat skor positif teratas ke Crowd Menengah
  if (superSet.size + midSet.size < 6) {
    for (const e of rankedPositive) {
      if (!superSet.has(e.number) && !midSet.has(e.number)) {
        midSet.add(e.number);
      }
      if (superSet.size + midSet.size >= 6) break;
    }
  }

  const orderedCrowdCandidates = rankedPositive.filter(
    (e) => superSet.has(e.number) || midSet.has(e.number)
  );

  const totalBudgetUnits = Math.max(0, Number(config.totalBudgetUnits) || 600);
  const stopLossPercent = Math.min(100, Math.max(5, Number(config.stopLossPercent) || 30));

  const tempPairs = buildCrowdReferencePairs(orderedCrowdCandidates, 0, 0);
  const totalPairs = Math.max(1, tempPairs.length);
  const unitsPerPair = Number((totalBudgetUnits / totalPairs).toFixed(2));
  const percentPerPair = Number((100 / totalPairs).toFixed(2));

  const referencePairs: CrowdReferencePair[] = tempPairs.map((p) => ({
    ...p,
    allocationUnits: unitsPerPair,
    allocationPercent: percentPerPair,
  }));

  const refPairMap = new Map<string, string>();
  for (const p of referencePairs) {
    refPairMap.set(p.a, p.id);
    refPairMap.set(p.b, p.id);
  }

  const finalEntries: CrowdAuditEntry[] = rawEntries.map((entry) => {
    const zone: CrowdZoneStatus = superSet.has(entry.number)
      ? 'super_crowd'
      : midSet.has(entry.number)
        ? 'mid_crowd'
        : 'neutral';
    return {
      ...entry,
      zone,
      inRefPair: refPairMap.get(entry.number) ?? null,
    };
  });

  const superCrowdList = orderedCrowdCandidates
    .filter((e) => superSet.has(e.number))
    .map((e) => finalEntries.find((f) => f.number === e.number)!)
    .filter(Boolean);

  const midCrowdList = orderedCrowdCandidates
    .filter((e) => midSet.has(e.number))
    .map((e) => finalEntries.find((f) => f.number === e.number)!)
    .filter(Boolean);

  // Distribusi Kepala (0-9) & Ekor (0-9)
  const headDistribution: CrowdDigitDistributionItem[] = [];
  const tailDistribution: CrowdDigitDistributionItem[] = [];
  for (let d = 0; d < 10; d += 1) {
    const digit = String(d);
    headDistribution.push({
      digit,
      superCount: finalEntries.filter((e) => e.head === digit && e.zone === 'super_crowd').length,
      midCount: finalEntries.filter((e) => e.head === digit && e.zone === 'mid_crowd').length,
      blockedHedgeCount: finalEntries.filter((e) => e.head === digit && e.blockedInHedge).length,
    });
    tailDistribution.push({
      digit,
      superCount: finalEntries.filter((e) => e.tail === digit && e.zone === 'super_crowd').length,
      midCount: finalEntries.filter((e) => e.tail === digit && e.zone === 'mid_crowd').length,
      blockedHedgeCount: finalEntries.filter((e) => e.tail === digit && e.blockedInHedge).length,
    });
  }

  const exposureCounter = new Map<string, number>();
  for (const p of referencePairs) {
    exposureCounter.set(p.a, (exposureCounter.get(p.a) ?? 0) + p.allocationUnits);
    exposureCounter.set(p.b, (exposureCounter.get(p.b) ?? 0) + p.allocationUnits);
  }
  const maxExposurePerNumber = Number(
    Math.max(0, ...Array.from(exposureCounter.values())).toFixed(2)
  );

  const perBos = STAGE_1_ORDER.map((id) => {
    const b = dataset.bos[id];
    return {
      id,
      name: b.name,
      hotCount: b.palingBanyak.length,
      hotPercent: b.palingBanyak.length,
      sedikitCount: b.sedikit.length,
      belumCount: b.belum.length,
    };
  });

  const superBlocked = superCrowdList.filter((e) => e.blockedInHedge).length;
  const midBlocked = midCrowdList.filter((e) => e.blockedInHedge).length;

  return {
    calculatedAt:
      new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB',
    stats: {
      universeSize: 100,
      superCrowdCount: superCrowdList.length,
      superCrowdPercent: superCrowdList.length,
      midCrowdCount: midCrowdList.length,
      midCrowdPercent: midCrowdList.length,
      neutralCount: finalEntries.filter((e) => e.zone === 'neutral').length,
      blockedInHedgeCount: finalEntries.filter((e) => e.blockedInHedge).length,
      superBlockedInHedgeCount: superBlocked,
      midBlockedInHedgeCount: midBlocked,
      superThresholdUsed,
      perBos,
    },
    stages: [stage1, stage2],
    superCrowdList,
    midCrowdList,
    referencePairs,
    capRule: {
      totalBudgetUnits,
      totalPairs: referencePairs.length,
      unitsPerPair,
      percentPerPair,
      stopLossPercent,
      stopLossUnits: Number(((totalBudgetUnits * stopLossPercent) / 100).toFixed(2)),
      maxExposurePerNumber,
    },
    headDistribution,
    tailDistribution,
    entries: finalEntries,
  };
}

function loadSnapshots(): PredixSnapshot<CrowdResult>[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PredixSnapshot<CrowdResult>[]) : [];
  } catch {
    return [];
  }
}

function persistSnapshots(list: PredixSnapshot<CrowdResult>[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_SNAPSHOTS)));
  } catch {
    // Abaikan bila localStorage penuh
  }
}

export const crowdEngine: PredixLogicEngine<CrowdResult> = {
  id: 'logika_crowd',
  name: 'logika crowd',
  shortLabel: 'Logika Crowd',
  description:
    'Deteksi keramaian / hot spot dengan menghitung CrowdScore(x) 00–99 dari 2 tahap dibalik (SDY → Lotto → Pools & sebaliknya), irisan lintas tahap, zona Super/Menengah, dan status blokir di logika hedge.',
  storageKey: STORAGE_KEY,
  formulaDoc: {
    tagline: 'Mengukur seberapa ramai setiap angka 00–99 agar zona tekanan tinggi (Super Crowd & Menengah) terlihat jelas.',
    accent: 'orange',
    dataFlow: 'Tahap 1 (Maju): SDY → HK Lotto → HK Pools  |  Tahap 2 (Balik): HK Pools → HK Lotto → SDY',
    steps: [
      {
        title: 'Kumpulkan Sinyal Frekuensi & Status',
        detail: 'Untuk tiap angka 00–99, baca frekuensi keluar Nx, flag Paling Banyak, Sedikit, dan Belum dari ketiga bos.',
      },
      {
        title: 'Hitung Bobot 2 Tahap & Bonus Irisan',
        detail: 'Tambahkan poin frekuensi, flag Paling Banyak, Sedikit, pengurang ringan Belum, serta bonus besar bila angka bertemu di banyak bos / bentrok lintas tahap.',
      },
      {
        title: 'Klasifikasikan ke Zona Crowd',
        detail: 'Pisahkan menjadi Super Crowd (Merah), Crowd Menengah (Oranye), dan Netral berdasarkan ambang deterministik.',
      },
      {
        title: 'Bentuk 3 Pasangan Referensi & Cek Blokir Hedge',
        detail: 'Ambil pasangan teratas dari zona crowd (beda kepala) untuk analisis eksposur/split/cap bandar, lalu beri badge apakah ikut terblokir di logika hedge.',
      },
    ],
    formulas: [
      {
        label: 'Rumus Utama CrowdScore(x)',
        expression: 'CrowdScore(x) = max(0, Freq + Hot + Sedikit + Belum + BonusIrisan)',
        explanation: 'Freq = 5 × sum(N_x), Hot = 10 × n_hot, Sedikit = 3 × n_sedikit, Belum = -2 × n_belum.',
      },
      {
        label: 'Bonus Irisan & Konvergensi',
        expression: 'BonusIrisan = (+14 jika n_hot=2 | +26 jika n_hot=3) + 12·I_cross + 10·I_all3',
        explanation: 'Memberi bobot lebih tinggi ketika angka ramai muncul bersamaan di 2–3 bos atau bentrok Paling Banyak vs Belum lintas tahap.',
      },
      {
        label: 'Skor Arah Tahap 1 & Tahap 2',
        expression: 'S_1(x) = sum(w1_b × (2·N_x + 2)),  S_2(x) = sum(w2_b × (2·N_x + 2))',
        explanation: 'Bobot Tahap 1: SDY=3, Lotto=2, Pools=1. Bobot Tahap 2 dibalik: Pools=3, Lotto=2, SDY=1. Digunakan untuk tie-breaker tetap.',
      },
      {
        label: 'Ambang Zona Super Crowd',
        expression: 'Super jika CrowdScore >= 32 atau n_hot >= 2 atau (I_cross=1 dan n_hot>=1)',
        explanation: 'Jika kurang dari 3 angka lolos ambang tetap 32 pada awal bulan, ambang otomatis diturunkan ke peringkat ke-6 tertinggi secara deterministik.',
      },
    ],
    tieBreakers: [
      'CrowdScore(x) tertinggi → Skor Tahap 1 tertinggi → Skor Tahap 2 tertinggi → jumlah bos panas terbanyak → total frekuensi Nx terbesar → indeks angka terkecil.',
      'Pasangan referensi crowd memprioritaskan digit kepala berbeda agar sebaran eksposur terbaca jelas.',
    ],
    notes: [
      'Terhubung otomatis ke logika hedge untuk menampilkan badge Terblokir di Hedge.',
      'Ditujukan untuk analisis eksposur/split/cap bandar secara deterministik, bukan rekomendasi acak.',
    ],
  },
  calculate: calculateCrowd,
  formatCopySummary(result: CrowdResult, dataset: PredixDataset): string {
    const lines = [
      `PREDIX — LOGIKA CROWD (100% Deterministik)`,
      `Periode: ${dataset.monthLabel} | Sumber: ${dataset.sourceLabel}`,
      dataset.hasPartialWarning ? `Catatan: Data Terpotong / Partial terdeteksi.` : '',
      ``,
      `Super Crowd - Merah (${result.stats.superCrowdCount} angka | ${result.stats.superBlockedInHedgeCount} terblokir di Hedge): ${result.superCrowdList
        .slice(0, 12)
        .map((e) => `${e.number}(${e.crowdScore})`)
        .join(', ')}`,
      `Crowd Menengah - Oranye (${result.stats.midCrowdCount} angka | ${result.stats.midBlockedInHedgeCount} terblokir di Hedge): ${result.midCrowdList
        .slice(0, 12)
        .map((e) => `${e.number}(${e.crowdScore})`)
        .join(', ')}`,
      ``,
      `3 Pasangan Referensi Zona Crowd (Analisis Eksposur/Split/CAP):`,
      ...result.referencePairs.map(
        (p) =>
          `- ${p.id}: ${p.a}(${p.scoreA}) - ${p.b}(${p.scoreB}) | ${p.allocationPercent}% / ${p.allocationUnits} unit | Hedge: ${
            p.blockedAInHedge ? 'Blokir' : 'Bebas'
          }/${p.blockedBInHedge ? 'Blokir' : 'Bebas'}`
      ),
      ``,
      `CAP Referensi: ${result.capRule.totalBudgetUnits} unit | Rata/pasangan: ${result.capRule.unitsPerPair} unit | Stop-Loss (${result.capRule.stopLossPercent}%): ${result.capRule.stopLossUnits} unit`,
      `Catatan: Ini untuk analisis eksposur/split/cap bandar secara deterministik, bukan rekomendasi acak.`,
    ];
    return lines
      .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
      .join('\n');
  },
  loadSnapshots,
  saveSnapshot(result: CrowdResult, dataset: PredixDataset) {
    const current = loadSnapshots();
    const entry: PredixSnapshot<CrowdResult> = {
      id: `crowd-${Date.now()}`,
      logicId: 'logika_crowd',
      logicName: 'logika crowd',
      savedAt:
        new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB',
      monthLabel: dataset.monthLabel,
      sourceLabel: dataset.sourceLabel,
      isManual: dataset.isManual,
      hasPartialWarning: dataset.hasPartialWarning,
      result,
    };
    const next = [entry, ...current].slice(0, MAX_SNAPSHOTS);
    persistSnapshots(next);
    return next;
  },
  deleteSnapshot(snapshotId: string) {
    const next = loadSnapshots().filter((s) => s.id !== snapshotId);
    persistSnapshots(next);
    return next;
  },
  clearSnapshots() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Abaikan
    }
  },
};
