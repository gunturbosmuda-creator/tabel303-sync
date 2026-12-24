import type {
  PredixBosKey,
  PredixConfig,
  PredixDataset,
  PredixLogicEngine,
  PredixSnapshot,
} from './types';

export type HedgeCellStatus = 'hotspot' | 'hedge' | 'split' | 'neutral';

export interface StageSummary {
  stageNumber: 1 | 2;
  label: string;
  order: PredixBosKey[];
  orderLabel: string;
  intersectionAllThree: string[]; // angka yang muncul di 3 bos (lintas kategori)
  intersectionHotAndCold: string[]; // irisan "Paling Banyak" di satu bos & "Belum" di bos lain
  weightMap: Record<PredixBosKey, number>;
}

export interface HedgePair {
  id: string;
  type: 'HEDGE' | 'SPLIT';
  a: string;
  b: string;
  headA: string;
  headB: string;
  reason: string;
  allocationUnits: number;
  allocationPercent: number;
}

export interface NumberAuditEntry {
  number: string; // "00" .. "99"
  head: string;
  tail: string;
  status: HedgeCellStatus;
  crowdScore: number; // semakin tinggi semakin ramai
  coldScore: number; // semakin tinggi semakin sepi/konsisten belum keluar
  stage1Weight: number;
  stage2Weight: number;
  hotBosList: Array<{ bos: string; count: number }>;
  belumBosList: string[];
  sedikitBosList: string[];
  isCrossHotCold: boolean;
  isAllThreeIntersection: boolean;
  inPair: 'HEDGE' | 'SPLIT' | null;
  reason: string;
}

export interface DigitDistributionItem {
  digit: string; // "0" .. "9"
  hotCount: number;
  hedgeCount: number;
  pairCount: number;
}

export interface HedgeResult {
  calculatedAt: string;
  probabilityStats: {
    universeSize: 100;
    hotCount: number;
    hotPercent: number;
    hedgeCandidateCount: number;
    hedgeCandidatePercent: number;
    splitCount: number;
    neutralCount: number;
    perBos: Array<{
      id: PredixBosKey;
      name: string;
      belumCount: number;
      belumPercent: number;
      hotCount: number;
      hotPercent: number;
      sedikitCount: number;
    }>;
  };
  stages: [StageSummary, StageSummary];
  hotSpots: NumberAuditEntry[];
  hedgeCandidates: NumberAuditEntry[];
  hedgePairs: HedgePair[];
  splitPairs: HedgePair[];
  capRule: {
    totalBudgetUnits: number;
    totalPairs: number;
    unitsPerPair: number;
    percentPerPair: number;
    stopLossPercent: number;
    stopLossUnits: number;
    maxExposurePerNumber: number;
  };
  headDistribution: DigitDistributionItem[];
  tailDistribution: DigitDistributionItem[];
  entries: NumberAuditEntry[]; // 00..99 deterministik
}

const STORAGE_KEY = 'predix_history_logika_hedge';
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
 * Menghitung 3 pasangan HEDGE deterministik: dua angka sepi murni
 * dengan kepala/dekade berbeda (digit pertama != digit pertama).
 */
function buildHedgePairs(
  candidates: NumberAuditEntry[],
  allocationUnits: number,
  allocationPercent: number
): HedgePair[] {
  const used = new Set<string>();
  const pairs: HedgePair[] = [];

  for (let i = 0; i < candidates.length && pairs.length < 3; i += 1) {
    const first = candidates[i];
    if (used.has(first.number)) continue;

    // Cari pasangan dengan kepala/dekade berbeda
    let second: NumberAuditEntry | null = null;
    for (let j = i + 1; j < candidates.length; j += 1) {
      const cand = candidates[j];
      if (!used.has(cand.number) && cand.head !== first.head) {
        second = cand;
        break;
      }
    }

    if (!second) {
      // Fallback deterministik jika semua sisa memiliki kepala sama
      for (let j = i + 1; j < candidates.length; j += 1) {
        const cand = candidates[j];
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
      id: `H${pairs.length + 1}`,
      type: 'HEDGE',
      a: first.number,
      b: second.number,
      headA: first.head,
      headB: second.head,
      reason:
        first.head !== second.head
          ? `Dua kandidat sepi murni beda kepala (${first.head}x & ${second.head}x)`
          : `Dua kandidat sepi murni teratas`,
      allocationUnits,
      allocationPercent,
    });
  }

  return pairs;
}

/**
 * Menghitung 3 pasangan SPLIT deterministik:
 * 1 angka Hot Spot teratas + 1 angka sepi murni teratas (diutamakan beda kepala).
 */
function buildSplitPairs(
  hotSpots: NumberAuditEntry[],
  coldCandidates: NumberAuditEntry[],
  hedgeUsedNumbers: Set<string>,
  allocationUnits: number,
  allocationPercent: number
): HedgePair[] {
  const usedCold = new Set<string>();
  const pairs: HedgePair[] = [];

  // Dahulukan kandidat sepi yang belum terpakai di pasangan HEDGE; jika kurang, pakai urutan teratas
  const orderedCold = [
    ...coldCandidates.filter((c) => !hedgeUsedNumbers.has(c.number)),
    ...coldCandidates.filter((c) => hedgeUsedNumbers.has(c.number)),
  ];

  for (let i = 0; i < hotSpots.length && pairs.length < 3; i += 1) {
    const hot = hotSpots[i];
    let cold = orderedCold.find(
      (c) => !usedCold.has(c.number) && c.head !== hot.head
    );
    if (!cold) {
      cold = orderedCold.find((c) => !usedCold.has(c.number) && c.number !== hot.number);
    }
    if (!cold) break;

    usedCold.add(cold.number);
    pairs.push({
      id: `S${pairs.length + 1}`,
      type: 'SPLIT',
      a: hot.number,
      b: cold.number,
      headA: hot.head,
      headB: cold.head,
      reason: `Penyeimbang: Hot Spot (${hot.number}) + Sepi murni (${cold.number})`,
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

function calculateHedge(
  dataset: PredixDataset,
  config: PredixConfig
): HedgeResult {
  const stage1 = computeStageSummary(dataset, 1, STAGE_1_ORDER, STAGE_1_WEIGHTS);
  const stage2 = computeStageSummary(dataset, 2, STAGE_2_ORDER, STAGE_2_WEIGHTS);
  const dailySeed = computeDailyDrawSeed(dataset);

  const stage1AllSet = new Set(stage1.intersectionAllThree);
  const stage2AllSet = new Set(stage2.intersectionAllThree);
  const crossSet = new Set([
    ...stage1.intersectionHotAndCold,
    ...stage2.intersectionHotAndCold,
  ]);

  const rawEntries: NumberAuditEntry[] = [];

  for (let i = 0; i < 100; i += 1) {
    const num = String(i).padStart(2, '0');
    const head = num[0];
    const tail = num[1];

    const hotBosList: Array<{ bos: string; count: number }> = [];
    const belumBosList: string[] = [];
    const sedikitBosList: string[] = [];
    let totalHotFreq = 0;
    let stage1HotScore = 0;
    let stage2HotScore = 0;
    let stage1ColdScore = 0;
    let stage2ColdScore = 0;

    let recencyScore = 0;
    const latestBosHits: string[] = [];

    for (const bosKey of STAGE_1_ORDER) {
      const b = dataset.bos[bosKey];
      const hotMatch = b.palingBanyak.find((x) => x.number === num);
      if (hotMatch) {
        hotBosList.push({ bos: BOS_SHORT_NAME[bosKey], count: hotMatch.count });
        totalHotFreq += hotMatch.count;
        stage1HotScore += STAGE_1_WEIGHTS[bosKey] * hotMatch.count;
        stage2HotScore += STAGE_2_WEIGHTS[bosKey] * hotMatch.count;
      }
      if (b.latestPairs?.includes(num)) {
        recencyScore += 6;
        latestBosHits.push(BOS_SHORT_NAME[bosKey]);
      } else if (b.recentPairs?.includes(num)) {
        recencyScore += 3;
      }
      if (b.belum.includes(num)) {
        belumBosList.push(BOS_SHORT_NAME[bosKey]);
        stage1ColdScore += STAGE_1_WEIGHTS[bosKey];
        stage2ColdScore += STAGE_2_WEIGHTS[bosKey];
      }
      if (b.sedikit.includes(num)) {
        sedikitBosList.push(BOS_SHORT_NAME[bosKey]);
      }
    }

    const isCrossHotCold = crossSet.has(num);
    const isAllThree = stage1AllSet.has(num) || stage2AllSet.has(num);

    // Skor keramaian deterministik (termasuk dorongan ringan dari keluaran harian terbaru)
    const crowdScore =
      hotBosList.length * 10 +
      totalHotFreq * 4 +
      recencyScore +
      (isCrossHotCold ? 8 : 0) +
      (isAllThree && hotBosList.length > 0 ? 5 : 0);

    // Skor sepi murni (tidak pernah masuk palingBanyak, konsisten belum di banyak bos)
    const coldScore =
      hotBosList.length === 0
        ? belumBosList.length * 20 + stage1ColdScore * 2 + stage2ColdScore
        : 0;

    // Tie-breaker tetap berbasis bobot tahap 1 + jejak keluaran harian
    const reasonParts: string[] = [];
    if (hotBosList.length > 0) {
      reasonParts.push(
        `Panas di ${hotBosList.map((h) => `${h.bos} (${h.count}×)`).join(', ')}`
      );
    }
    if (latestBosHits.length > 0) {
      reasonParts.push(`Baru keluar hari ini (${latestBosHits.join(', ')})`);
    }
    if (belumBosList.length > 0) {
      reasonParts.push(`Belum di ${belumBosList.join(', ')}`);
    }
    if (isCrossHotCold) {
      reasonParts.push('Irisan Paling Banyak & Belum lintas bos');
    }
    if (reasonParts.length === 0) {
      reasonParts.push('Netral (tidak masuk daftar panas maupun belum keluar)');
    }

    rawEntries.push({
      number: num,
      head,
      tail,
      status: 'neutral',
      crowdScore,
      coldScore,
      stage1Weight: hotBosList.length > 0 ? stage1HotScore : stage1ColdScore,
      stage2Weight: hotBosList.length > 0 ? stage2HotScore : stage2ColdScore,
      hotBosList,
      belumBosList,
      sedikitBosList,
      isCrossHotCold,
      isAllThreeIntersection: isAllThree,
      inPair: null,
      reason: reasonParts.join(' · '),
    });
  }

  const dailyTieScore = (num: string): number => {
    let x = dailySeed ^ (parseInt(num, 10) + 1) * 0x9e3779b1;
    x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
    return (x ^ (x >>> 16)) >>> 0;
  };

  // Hot Spot = semua angka yang ada di Paling Banyak (diutamakan irisan & frekuensi tertinggi)
  const hotSpots = rawEntries
    .filter((e) => e.hotBosList.length > 0 || e.isCrossHotCold)
    .sort(
      (a, b) =>
        b.crowdScore - a.crowdScore ||
        b.hotBosList.length - a.hotBosList.length ||
        b.stage1Weight - a.stage1Weight ||
        dailyTieScore(a.number) - dailyTieScore(b.number) ||
        a.number.localeCompare(b.number)
    );

  const hotSpotSet = new Set(hotSpots.map((h) => h.number));

  // Kandidat sepi murni = bukan Hot Spot & konsisten Belum (diutamakan 3 bos -> 2 bos -> 1 bos)
  // Tie-breaker memakai hash deterministik keluaran harian agar tidak terkunci di angka kecil 03/05/10
  const hedgeCandidates = rawEntries
    .filter((e) => !hotSpotSet.has(e.number) && e.belumBosList.length > 0)
    .sort(
      (a, b) =>
        b.belumBosList.length - a.belumBosList.length ||
        b.stage1Weight - a.stage1Weight ||
        b.stage2Weight - a.stage2Weight ||
        dailyTieScore(a.number) - dailyTieScore(b.number) ||
        a.number.localeCompare(b.number)
    );

  // Aturan CAP rata per pasangan (total maksimal 6 pasangan: 3 HEDGE + 3 SPLIT)
  const totalBudgetUnits = Math.max(0, Number(config.totalBudgetUnits) || 600);
  const stopLossPercent = Math.min(100, Math.max(5, Number(config.stopLossPercent) || 30));

  // Hitung sementara tanpa alokasi, lalu bagi rata tepat sesuai jumlah pasangan yang terbentuk
  const tempHedge = buildHedgePairs(hedgeCandidates, 0, 0);
  const hedgeUsedNums = new Set(tempHedge.flatMap((p) => [p.a, p.b]));
  const tempSplit = buildSplitPairs(hotSpots, hedgeCandidates, hedgeUsedNums, 0, 0);

  const totalPairs = Math.max(1, tempHedge.length + tempSplit.length);
  const unitsPerPair = Number((totalBudgetUnits / totalPairs).toFixed(2));
  const percentPerPair = Number((100 / totalPairs).toFixed(2));

  const hedgePairs = tempHedge.map((p) => ({
    ...p,
    allocationUnits: unitsPerPair,
    allocationPercent: percentPerPair,
  }));
  const splitPairs = tempSplit.map((p) => ({
    ...p,
    allocationUnits: unitsPerPair,
    allocationPercent: percentPerPair,
  }));

  const hedgePairNums = new Set(hedgePairs.flatMap((p) => [p.a, p.b]));
  const splitPairNums = new Set(splitPairs.flatMap((p) => [p.a, p.b]));
  const hedgeCandidateSet = new Set(hedgeCandidates.map((e) => e.number));

  // Tetapkan status tegas untuk Heatmap 00–99
  const finalEntries: NumberAuditEntry[] = rawEntries.map((entry) => {
    const inHedge = hedgePairNums.has(entry.number);
    const inSplit = splitPairNums.has(entry.number);
    let status: HedgeCellStatus = 'neutral';
    if (inSplit) {
      status = 'split';
    } else if (hotSpotSet.has(entry.number)) {
      status = 'hotspot';
    } else if (inHedge || hedgeCandidateSet.has(entry.number)) {
      status = 'hedge';
    }

    return {
      ...entry,
      status,
      inPair: inHedge ? 'HEDGE' : inSplit ? 'SPLIT' : null,
    };
  });

  // Hitung distribusi Kepala & Ekor
  const headDistribution: DigitDistributionItem[] = [];
  const tailDistribution: DigitDistributionItem[] = [];
  for (let d = 0; d < 10; d += 1) {
    const digit = String(d);
    headDistribution.push({
      digit,
      hotCount: finalEntries.filter((e) => e.head === digit && hotSpotSet.has(e.number)).length,
      hedgeCount: finalEntries.filter((e) => e.head === digit && hedgeCandidateSet.has(e.number)).length,
      pairCount: finalEntries.filter((e) => e.head === digit && e.inPair !== null).length,
    });
    tailDistribution.push({
      digit,
      hotCount: finalEntries.filter((e) => e.tail === digit && hotSpotSet.has(e.number)).length,
      hedgeCount: finalEntries.filter((e) => e.tail === digit && hedgeCandidateSet.has(e.number)).length,
      pairCount: finalEntries.filter((e) => e.tail === digit && e.inPair !== null).length,
    });
  }

  // Hitung eksposur maksimum per angka across all pairs
  const exposureCounter = new Map<string, number>();
  for (const p of [...hedgePairs, ...splitPairs]) {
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
      belumCount: b.belum.length,
      belumPercent: Number(((b.belum.length / 100) * 100).toFixed(1)),
      hotCount: b.palingBanyak.length,
      hotPercent: Number(((b.palingBanyak.length / 100) * 100).toFixed(1)),
      sedikitCount: b.sedikit.length,
    };
  });

  return {
    calculatedAt:
      new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB',
    probabilityStats: {
      universeSize: 100,
      hotCount: hotSpots.length,
      hotPercent: hotSpots.length,
      hedgeCandidateCount: hedgeCandidates.length,
      hedgeCandidatePercent: hedgeCandidates.length,
      splitCount: splitPairNums.size,
      neutralCount: finalEntries.filter((e) => e.status === 'neutral').length,
      perBos,
    },
    stages: [stage1, stage2],
    hotSpots,
    hedgeCandidates,
    hedgePairs,
    splitPairs,
    capRule: {
      totalBudgetUnits,
      totalPairs: hedgePairs.length + splitPairs.length,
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

function loadSnapshots(): PredixSnapshot<HedgeResult>[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PredixSnapshot<HedgeResult>[]) : [];
  } catch {
    return [];
  }
}

function persistSnapshots(list: PredixSnapshot<HedgeResult>[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_SNAPSHOTS)));
  } catch {
    // Abaikan bila localStorage penuh
  }
}

export const hedgeEngine: PredixLogicEngine<HedgeResult> = {
  id: 'logika_hedge',
  name: 'logika hedge',
  shortLabel: 'Logika Hedge',
  description:
    'Menjauhi keramaian dengan alur deterministik 2 tahap dibalik (SDY → Lotto → Pools & sebaliknya), deteksi Hot Spot, kandidat sepi murni, 3 pasangan HEDGE, 3 pasangan SPLIT, dan aturan CAP.',
  storageKey: STORAGE_KEY,
  formulaDoc: {
    tagline: 'Menghindari angka yang sedang ramai dengan cara memilih kandidat sepi murni dan menyeimbangkannya secara rata.',
    accent: 'emerald',
    dataFlow: 'Tahap 1 (Maju): SDY → HK Lotto → HK Pools  |  Tahap 2 (Balik): HK Pools → HK Lotto → SDY',
    steps: [
      {
        title: 'Baca 3 Kategori Data Aktif',
        detail: 'Ambil daftar Paling Banyak (dengan frekuensi Nx), Belum (0× keluar), dan Sedikit dari SDY, HK Lotto, dan HK Pools pada periode yang sama.',
      },
      {
        title: 'Jalankan Alur 2 Tahap Dibalik',
        detail: 'Hitung bobot maju (SDY=3, Lotto=2, Pools=1) dan bobot balik (Pools=3, Lotto=2, SDY=1) untuk menemukan irisan 3 bos serta irisan lintas tahap Paling Banyak & Belum.',
      },
      {
        title: 'Pisahkan Hot Spot & Kandidat Sepi Murni',
        detail: 'Angka yang muncul di Paling Banyak atau bentrok lintas tahap ditandai sebagai Hot Spot dan dikeluarkan dari daftar kandidat sepi murni.',
      },
      {
        title: 'Susun 3 Pasangan HEDGE & 3 Pasangan SPLIT',
        detail: 'Pasangkan 2 angka sepi murni beda kepala untuk HEDGE, dan 1 Hot Spot + 1 sepi murni untuk SPLIT sebagai penyeimbang.',
      },
      {
        title: 'Terapkan Aturan CAP & Stop-Loss',
        detail: 'Bagi total unit CAP rata ke setiap pasangan yang terbentuk dan hitung batas berhenti rugi (stop-loss) sesuai persentase yang diatur.',
      },
    ],
    formulas: [
      {
        label: 'Skor Keramaian (Hot Spot)',
        expression: 'Crowd(x) = 10·n_hot + 4·sum(N_x) + 8·I_cross + 5·I_all3',
        explanation: 'n_hot = jumlah bos yang memuat x di Paling Banyak, N_x = frekuensi keluar, I_cross = 1 jika bentrok Paling Banyak & Belum lintas bos, I_all3 = 1 jika hadir di 3 bos.',
      },
      {
        label: 'Skor Sepi Murni (Kandidat HEDGE)',
        expression: 'Cold(x) = 20·n_belum + 2·W_1(x) + W_2(x)  (bila n_hot = 0)',
        explanation: 'Hanya dihitung untuk angka yang tidak pernah masuk Paling Banyak. Semakin banyak bos mencatat 0× keluar, semakin tinggi prioritasnya.',
      },
      {
        label: 'Pembagian CAP Rata per Pasangan',
        expression: 'Unit_pair = Total_CAP / Jumlah_Pasangan',
        explanation: 'Bila 6 pasangan terbentuk (3 HEDGE + 3 SPLIT) dan Total CAP = 600 unit, tiap pasangan menerima tepat 100 unit (16.67%).',
      },
      {
        label: 'Batas Stop-Loss',
        expression: 'StopLoss = Total_CAP × (StopLoss_% / 100)',
        explanation: 'Penanda disiplin batas risiko maksimum per periode analisis.',
      },
    ],
    tieBreakers: [
      'Hot Spot: Crowd(x) tertinggi → jumlah bos panas terbanyak → bobot Tahap 1 tertinggi → angka terkecil (00→99).',
      'Kandidat Sepi: jumlah bos Belum terbanyak → bobot Tahap 1 tertinggi → bobot Tahap 2 tertinggi → angka terkecil.',
      'Pembentukan pasangan mengutamakan beda kepala/dekade (digit pertama berbeda).',
    ],
    notes: [
      '100% deterministik: input sama selalu menghasilkan angka dan pasangan yang persis sama.',
      'Digunakan untuk mengelola eksposur/keramaian, bukan untuk menaikkan peluang undian acak.',
    ],
  },
  calculate: calculateHedge,
  formatCopySummary(result: HedgeResult, dataset: PredixDataset): string {
    const lines = [
      `PREDIX — LOGIKA HEDGE (100% Deterministik)`,
      `Periode: ${dataset.monthLabel} | Sumber: ${dataset.sourceLabel}`,
      dataset.hasPartialWarning ? `Catatan: Data Terpotong / Partial terdeteksi.` : '',
      ``,
      `Hot Spot (${result.probabilityStats.hotCount} angka): ${result.hotSpots
        .slice(0, 12)
        .map((h) => h.number)
        .join(', ')}`,
      `Kandidat Sepi Murni (${result.probabilityStats.hedgeCandidateCount} angka): ${result.hedgeCandidates
        .slice(0, 18)
        .map((h) => h.number)
        .join(', ')}`,
      ``,
      `3 Pasangan HEDGE (Utama):`,
      ...result.hedgePairs.map(
        (p) => `- ${p.id}: ${p.a} - ${p.b} (${p.allocationPercent}% / ${p.allocationUnits} unit)`
      ),
      ``,
      `3 Pasangan SPLIT (Penyeimbang):`,
      ...result.splitPairs.map(
        (p) => `- ${p.id}: ${p.a} - ${p.b} (${p.allocationPercent}% / ${p.allocationUnits} unit)`
      ),
      ``,
      `CAP: ${result.capRule.totalBudgetUnits} unit | Rata/pasangan: ${result.capRule.unitsPerPair} unit | Stop-Loss (${result.capRule.stopLossPercent}%): ${result.capRule.stopLossUnits} unit`,
      `Catatan: Ini mengatur eksposur/keramaian, bukan menaikkan peluang undian acak.`,
    ];
    return lines.filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n');
  },
  loadSnapshots,
  saveSnapshot(result: HedgeResult, dataset: PredixDataset) {
    const current = loadSnapshots();
    const entry: PredixSnapshot<HedgeResult> = {
      id: `hedge-${Date.now()}`,
      logicId: 'logika_hedge',
      logicName: 'logika hedge',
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
