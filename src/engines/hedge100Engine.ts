import type {
  DigitDistributionItem,
  HedgeCellStatus,
  HedgePair,
  HedgeResult,
  NumberAuditEntry,
  StageSummary,
} from './hedgeEngine';
import type {
  PredixBosKey,
  PredixConfig,
  PredixDataset,
  PredixLogicEngine,
  PredixSnapshot,
} from './types';

const STORAGE_KEY = 'predix_history_logika_hedge_100';
const MAX_SNAPSHOTS = 25;

const BOS_KEYS: PredixBosKey[] = ['sdy', 'lotto', 'pools'];

const EQUAL_WEIGHTS: Record<PredixBosKey, number> = { sdy: 1, lotto: 1, pools: 1 };

const BOS_SHORT_NAME: Record<PredixBosKey, string> = {
  sdy: 'SDY Pools',
  lotto: 'HK Lotto',
  pools: 'HK Pools',
};

function computeDailyDrawSeed(dataset: PredixDataset): number {
  const material = BOS_KEYS.map((k) => {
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

/**
 * 3 pasangan HEDGE deterministik: dua angka sepi murni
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

    let second: NumberAuditEntry | null = null;
    for (let j = i + 1; j < candidates.length; j += 1) {
      const cand = candidates[j];
      if (!used.has(cand.number) && cand.head !== first.head) {
        second = cand;
        break;
      }
    }

    if (!second) {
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
 * 3 pasangan SPLIT deterministik:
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

function calculateHedge100(
  dataset: PredixDataset,
  config: PredixConfig
): HedgeResult {
  const dailySeed = computeDailyDrawSeed(dataset);
  const rawEntries: NumberAuditEntry[] = [];

  for (let i = 0; i < 100; i += 1) {
    const num = String(i).padStart(2, '0');
    const head = num[0];
    const tail = num[1];

    const hotBosList: Array<{ bos: string; count: number }> = [];
    const belumBosList: string[] = [];
    const sedikitBosList: string[] = [];
    let totalHotFreq = 0;
    let recencyScore = 0;
    const latestBosHits: string[] = [];

    for (const bosKey of BOS_KEYS) {
      const b = dataset.bos[bosKey];
      const hotMatch = b.palingBanyak.find((x) => x.number === num);
      if (hotMatch) {
        hotBosList.push({ bos: BOS_SHORT_NAME[bosKey], count: hotMatch.count });
        totalHotFreq += hotMatch.count;
      }
      if (b.latestPairs?.includes(num)) {
        recencyScore += 6;
        latestBosHits.push(BOS_SHORT_NAME[bosKey]);
      } else if (b.recentPairs?.includes(num)) {
        recencyScore += 3;
      }
      if (b.belum.includes(num)) {
        belumBosList.push(BOS_SHORT_NAME[bosKey]);
      }
      if (b.sedikit.includes(num)) {
        sedikitBosList.push(BOS_SHORT_NAME[bosKey]);
      }
    }

    // Tanpa alur 2 tahap & tanpa bobot arah / bonus irisan lintas tahap
    const crowdScore =
      hotBosList.length * 10 + totalHotFreq * 4 + recencyScore;

    const coldScore =
      hotBosList.length === 0 ? belumBosList.length * 20 : 0;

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
      stage1Weight: 0,
      stage2Weight: 0,
      hotBosList,
      belumBosList,
      sedikitBosList,
      isCrossHotCold: false,
      isAllThreeIntersection: false,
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

  // Hot Spot murni = angka yang benar-benar masuk Paling Banyak di >= 1 bos
  const hotSpots = rawEntries
    .filter((e) => e.hotBosList.length > 0)
    .sort(
      (a, b) =>
        b.crowdScore - a.crowdScore ||
        b.hotBosList.length - a.hotBosList.length ||
        dailyTieScore(a.number) - dailyTieScore(b.number) ||
        a.number.localeCompare(b.number)
    );

  const hotSpotSet = new Set(hotSpots.map((h) => h.number));

  // Kandidat sepi murni = bukan Hot Spot & Belum di >= 1 bos (bobot setara 1:1:1)
  const hedgeCandidates = rawEntries
    .filter((e) => !hotSpotSet.has(e.number) && e.belumBosList.length > 0)
    .sort(
      (a, b) =>
        b.belumBosList.length - a.belumBosList.length ||
        dailyTieScore(a.number) - dailyTieScore(b.number) ||
        a.number.localeCompare(b.number)
    );

  const totalBudgetUnits = Math.max(0, Number(config.totalBudgetUnits) || 600);
  const stopLossPercent = Math.min(100, Math.max(5, Number(config.stopLossPercent) || 30));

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

  const exposureCounter = new Map<string, number>();
  for (const p of [...hedgePairs, ...splitPairs]) {
    exposureCounter.set(p.a, (exposureCounter.get(p.a) ?? 0) + p.allocationUnits);
    exposureCounter.set(p.b, (exposureCounter.get(p.b) ?? 0) + p.allocationUnits);
  }
  const maxExposurePerNumber = Number(
    Math.max(0, ...Array.from(exposureCounter.values())).toFixed(2)
  );

  const perBos = BOS_KEYS.map((id) => {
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

  // Placeholder non-aktif agar tetap kompatibel dengan kontrak tipe HedgeResult
  const emptyStages: [StageSummary, StageSummary] = [
    {
      stageNumber: 1,
      label: 'Mode Langsung (Setara)',
      order: BOS_KEYS,
      orderLabel: 'SDY Pools = HK Lotto = HK Pools (1:1:1)',
      intersectionAllThree: [],
      intersectionHotAndCold: [],
      weightMap: EQUAL_WEIGHTS,
    },
    {
      stageNumber: 2,
      label: 'Non-aktif (Tanpa Alur 2 Tahap)',
      order: BOS_KEYS,
      orderLabel: '-',
      intersectionAllThree: [],
      intersectionHotAndCold: [],
      weightMap: EQUAL_WEIGHTS,
    },
  ];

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
    stages: emptyStages,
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

export const hedge100Engine: PredixLogicEngine<HedgeResult> = {
  id: 'logika_hedge_100',
  name: 'HEDGE 100%',
  shortLabel: 'HEDGE 100%',
  description:
    'Versi langsung logika hedge tanpa Alur 2 Tahap Dibalik & tanpa bonus irisan lintas tahap. Ketiga bos dihitung setara (1:1:1) untuk memisahkan Hot Spot, kandidat sepi murni, 3 pasangan HEDGE, 3 pasangan SPLIT, dan aturan CAP.',
  storageKey: STORAGE_KEY,
  formulaDoc: {
    tagline: 'Menghindari keramaian secara langsung dengan bobot setara antar bos (tanpa Alur 2 Tahap Dibalik).',
    accent: 'emerald',
    dataFlow: 'SDY Pools = HK Lotto = HK Pools (Bobot setara 1 : 1 : 1, tanpa tahap dibalik)',
    steps: [
      {
        title: 'Baca 3 Bos Secara Setara',
        detail: 'Ambil daftar Paling Banyak (Nx), Belum (0×), dan Sedikit dari SDY Pools, HK Lotto, dan HK Pools tanpa bobot arah.',
      },
      {
        title: 'Pisahkan Hot Spot & Kandidat Sepi Murni',
        detail: 'Angka di daftar Paling Banyak ditandai Hot Spot. Angka di luar Hot Spot yang tercatat Belum menjadi kandidat sepi murni.',
      },
      {
        title: 'Susun 3 Pasangan HEDGE & 3 Pasangan SPLIT',
        detail: 'Pasangkan 2 sepi murni beda kepala untuk HEDGE, dan 1 Hot Spot + 1 sepi murni untuk SPLIT sebagai penyeimbang.',
      },
      {
        title: 'Terapkan Aturan CAP & Stop-Loss',
        detail: 'Bagi total anggaran CAP rata ke seluruh pasangan yang terbentuk dan hitung batas stop-loss.',
      },
    ],
    formulas: [
      {
        label: 'Skor Keramaian (Tanpa Irisan Tahap)',
        expression: 'Crowd(x) = 10·n_hot + 4·sum(N_x) + Terbaru',
        explanation: 'n_hot = jumlah bos panas, N_x = frekuensi keluar, Terbaru = +6 hari ini / +3 tiga hari terakhir.',
      },
      {
        label: 'Skor Sepi Murni (Bobot Setara)',
        expression: 'Cold(x) = 20·n_belum  (bila n_hot = 0)',
        explanation: 'Murni berdasarkan banyaknya bos yang mencatat 0× keluar, tanpa bobot maju/balik.',
      },
      {
        label: 'Pembagian CAP Rata per Pasangan',
        expression: 'Unit_pair = Total_CAP / Jumlah_Pasangan',
        explanation: 'Contoh: Total CAP 600 unit dengan 6 pasangan = 100 unit (16.67%) per pasangan.',
      },
    ],
    tieBreakers: [
      'Hot Spot: Crowd(x) tertinggi → jumlah bos panas → hash deterministik harian → angka 00→99.',
      'Kandidat Sepi: jumlah bos Belum terbanyak → hash deterministik harian → angka 00→99.',
      'Pasangan tetap mengutamakan beda kepala/dekade.',
    ],
    notes: [
      '100% deterministik dan tidak memiliki bobot tahap 1 / tahap 2 maupun bonus bentrok panas-dingin.',
      'Digunakan untuk mengelola eksposur/keramaian, bukan untuk menaikkan peluang undian acak.',
    ],
  },
  calculate: calculateHedge100,
  formatCopySummary(result: HedgeResult, dataset: PredixDataset): string {
    const lines = [
      `PREDIX — HEDGE 100% (Tanpa Alur 2 Tahap · Bobot Setara 1:1:1)`,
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
      `Catatan: Ini mengatur eksposur/keramaian secara langsung, bukan menaikkan peluang undian acak.`,
    ];
    return lines.filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n');
  },
  loadSnapshots,
  saveSnapshot(result: HedgeResult, dataset: PredixDataset) {
    const current = loadSnapshots();
    const entry: PredixSnapshot<HedgeResult> = {
      id: `hedge100-${Date.now()}`,
      logicId: 'logika_hedge_100',
      logicName: 'HEDGE 100%',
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
