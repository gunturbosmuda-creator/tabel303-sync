import type {
  CrowdAuditEntry,
  CrowdDigitDistributionItem,
  CrowdReferencePair,
  CrowdResult,
  CrowdZoneStatus,
} from './crowdEngine';
import { hedge100Engine } from './hedge100Engine';
import type { StageSummary } from './hedgeEngine';
import type {
  PredixBosKey,
  PredixConfig,
  PredixDataset,
  PredixLogicEngine,
  PredixSnapshot,
} from './types';

const STORAGE_KEY = 'predix_history_logika_crowd_100';
const MAX_SNAPSHOTS = 25;

const BOS_KEYS: PredixBosKey[] = ['sdy', 'lotto', 'pools'];

const EQUAL_WEIGHTS: Record<PredixBosKey, number> = { sdy: 1, lotto: 1, pools: 1 };

const BOS_SHORT_NAME: Record<PredixBosKey, string> = {
  sdy: 'SDY Pools',
  lotto: 'HK Lotto',
  pools: 'HK Pools',
};

const FIXED_SUPER_THRESHOLD = 32;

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

function calculateCrowd100(
  dataset: PredixDataset,
  config: PredixConfig
): CrowdResult {
  const dailySeed = computeDailyDrawSeed(dataset);

  // Bandingkan badge blokir langsung terhadap HEDGE 100% (sesama versi tanpa alur 2 tahap)
  const hedgeBaseline = hedge100Engine.calculate(dataset, config);
  const hedgeMap = new Map(hedgeBaseline.entries.map((e) => [e.number, e]));
  const hedgeHotSet = new Set(hedgeBaseline.hotSpots.map((h) => h.number));

  const rawEntries: CrowdAuditEntry[] = [];

  for (let i = 0; i < 100; i += 1) {
    const num = String(i).padStart(2, '0');
    const head = num[0];
    const tail = num[1];

    const hotBosList: Array<{ bos: string; count: number }> = [];
    const belumBosList: string[] = [];
    const sedikitBosList: string[] = [];

    let totalHotFreq = 0;
    let frequencyScore = 0;
    let hotFlagScore = 0;
    let sedikitScore = 0;
    let belumScore = 0;
    let recencyScore = 0;
    const latestHitBos: string[] = [];

    for (const bosKey of BOS_KEYS) {
      const b = dataset.bos[bosKey];
      const hotMatch = b.palingBanyak.find((x) => x.number === num);
      const isBelum = b.belum.includes(num);
      const isSedikit = b.sedikit.includes(num);

      if (hotMatch) {
        hotBosList.push({ bos: BOS_SHORT_NAME[bosKey], count: hotMatch.count });
        totalHotFreq += hotMatch.count;
        frequencyScore += hotMatch.count * 5;
        hotFlagScore += 10;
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
      }

      if (isBelum) {
        belumBosList.push(BOS_SHORT_NAME[bosKey]);
        belumScore -= 2;
      }
    }

    // Murni konvergensi multi-bos panas (tanpa bonus irisan lintas tahap / 3 bos lintas kategori)
    let intersectionBonus = 0;
    if (hotBosList.length === 2) intersectionBonus += 14;
    if (hotBosList.length >= 3) intersectionBonus += 26;

    const rawTotal =
      frequencyScore +
      hotFlagScore +
      sedikitScore +
      recencyScore +
      belumScore +
      intersectionBonus;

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
    if (hotBosList.length >= 2) {
      reasonParts.push(`Konvergensi ramai di ${hotBosList.length} bos`);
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
      `MultiBos:${intersectionBonus}`,
    ];

    rawEntries.push({
      number: num,
      head,
      tail,
      zone: 'neutral',
      crowdScore,
      stage1Score: 0,
      stage2Score: 0,
      frequencyScore,
      hotFlagScore,
      sedikitScore,
      belumScore,
      intersectionBonus,
      totalHotFreq,
      hotBosList,
      belumBosList,
      sedikitBosList,
      isCrossHotCold: false,
      isAllThreeIntersection: false,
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

  // Tie-breaker langsung tanpa bobot Tahap 1 / Tahap 2
  const rankedPositive = rawEntries
    .filter((e) => e.crowdScore > 0)
    .sort(
      (a, b) =>
        b.crowdScore - a.crowdScore ||
        b.hotBosList.length - a.hotBosList.length ||
        b.totalHotFreq - a.totalHotFreq ||
        dailyTieScore(a.number) - dailyTieScore(b.number) ||
        a.number.localeCompare(b.number)
    );

  // Ambang Super Crowd murni (tanpa syarat bentrok lintas tahap)
  const qualifiesFixedSuper = rankedPositive.filter(
    (e) => e.crowdScore >= FIXED_SUPER_THRESHOLD || e.hotBosList.length >= 2
  );
  const superThresholdUsed =
    qualifiesFixedSuper.length >= 3
      ? FIXED_SUPER_THRESHOLD
      : rankedPositive[Math.min(5, Math.max(0, rankedPositive.length - 1))]?.crowdScore ??
        FIXED_SUPER_THRESHOLD;

  const superSet = new Set<string>();
  const midSet = new Set<string>();

  for (const e of rankedPositive) {
    if (e.crowdScore >= superThresholdUsed || e.hotBosList.length >= 2) {
      superSet.add(e.number);
    } else if (e.hotBosList.length > 0 || e.crowdScore >= 4 || e.sedikitBosList.length >= 2) {
      midSet.add(e.number);
    }
  }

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

  const perBos = BOS_KEYS.map((id) => {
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
    stages: emptyStages,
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

export const crowd100Engine: PredixLogicEngine<CrowdResult> = {
  id: 'logika_crowd_100',
  name: 'crowd100%',
  shortLabel: 'crowd100%',
  description:
    'Deteksi keramaian murni tanpa Alur 2 Tahap Dibalik & tanpa bonus irisan lintas tahap. Ketiga bos dihitung setara (1:1:1), dengan bonus konvergensi multi-bos (+14/+26) dan perbandingan blokir langsung terhadap HEDGE 100%.',
  storageKey: STORAGE_KEY,
  formulaDoc: {
    tagline: 'Mengukur keramaian murni 00–99 dengan bobot setara antar bos (tanpa Alur 2 Tahap Dibalik).',
    accent: 'orange',
    dataFlow: 'SDY Pools = HK Lotto = HK Pools (Bobot setara 1 : 1 : 1, tanpa tahap dibalik)',
    steps: [
      {
        title: 'Kumpulkan Sinyal Frekuensi & Status',
        detail: 'Baca frekuensi keluar Nx, status Paling Banyak, Sedikit, Terbaru, dan Belum dari ketiga bos secara setara.',
      },
      {
        title: 'Hitung CrowdScore & Bonus Multi-Bos',
        detail: 'Tambahkan bonus konvergensi murni (+14 jika panas di 2 bos, +26 jika panas di 3 bos) tanpa bonus bentrok lintas tahap.',
      },
      {
        title: 'Klasifikasikan ke Zona Crowd',
        detail: 'Pisahkan Super Crowd (Merah: skor ≥ 32 atau panas ≥ 2 bos), Crowd Menengah (Oranye), dan Netral.',
      },
      {
        title: 'Bentuk 3 Pasangan Referensi & Cek Blokir HEDGE 100%',
        detail: 'Susun pasangan teratas beda kepala dan tampilkan status blokir langsung dari HEDGE 100%.',
      },
    ],
    formulas: [
      {
        label: 'Rumus CrowdScore(x) Murni',
        expression: 'CrowdScore(x) = max(0, Freq + Hot + Sedikit + Terbaru + Belum + MultiBos)',
        explanation: 'Freq = 5×sum(N_x), Hot = 10×n_hot, Sedikit = 3×n_sedikit, Terbaru = +6/+3, Belum = -2×n_belum.',
      },
      {
        label: 'Bonus Konvergensi Multi-Bos',
        expression: 'MultiBos = +14 (jika n_hot = 2) | +26 (jika n_hot = 3)',
        explanation: 'Hanya mengukur pertemuan angka panas di 2–3 bos, tanpa irisan lintas tahap.',
      },
      {
        label: 'Ambang Zona Super Crowd',
        expression: 'Super jika CrowdScore >= 32 atau n_hot >= 2',
        explanation: 'Jika kurang dari 3 angka lolos, ambang otomatis turun ke peringkat ke-6 tertinggi secara deterministik.',
      },
    ],
    tieBreakers: [
      'CrowdScore tertinggi → jumlah bos panas → total frekuensi Nx → hash deterministik harian → angka 00→99.',
      'Pasangan referensi mengutamakan digit kepala berbeda.',
    ],
    notes: [
      'Terhubung otomatis ke HEDGE 100% untuk badge Terblokir di HEDGE 100%.',
      'Ditujukan untuk analisis eksposur/keramaian secara deterministik, bukan rekomendasi acak.',
    ],
  },
  calculate: calculateCrowd100,
  formatCopySummary(result: CrowdResult, dataset: PredixDataset): string {
    const lines = [
      `PREDIX — crowd100% (Tanpa Alur 2 Tahap · Bobot Setara 1:1:1)`,
      `Periode: ${dataset.monthLabel} | Sumber: ${dataset.sourceLabel}`,
      dataset.hasPartialWarning ? `Catatan: Data Terpotong / Partial terdeteksi.` : '',
      ``,
      `Super Crowd - Merah (${result.stats.superCrowdCount} angka | ${result.stats.superBlockedInHedgeCount} terblokir di HEDGE 100%): ${result.superCrowdList
        .slice(0, 12)
        .map((e) => `${e.number}(${e.crowdScore})`)
        .join(', ')}`,
      `Crowd Menengah - Oranye (${result.stats.midCrowdCount} angka | ${result.stats.midBlockedInHedgeCount} terblokir di HEDGE 100%): ${result.midCrowdList
        .slice(0, 12)
        .map((e) => `${e.number}(${e.crowdScore})`)
        .join(', ')}`,
      ``,
      `3 Pasangan Referensi Zona Crowd (Analisis Eksposur/Split/CAP):`,
      ...result.referencePairs.map(
        (p) =>
          `- ${p.id}: ${p.a}(${p.scoreA}) - ${p.b}(${p.scoreB}) | ${p.allocationPercent}% / ${p.allocationUnits} unit | HEDGE 100%: ${
            p.blockedAInHedge ? 'Blokir' : 'Bebas'
          }/${p.blockedBInHedge ? 'Blokir' : 'Bebas'}`
      ),
      ``,
      `CAP Referensi: ${result.capRule.totalBudgetUnits} unit | Rata/pasangan: ${result.capRule.unitsPerPair} unit | Stop-Loss (${result.capRule.stopLossPercent}%): ${result.capRule.stopLossUnits} unit`,
      `Catatan: Ini untuk analisis eksposur/keramaian murni secara deterministik, bukan rekomendasi acak.`,
    ];
    return lines
      .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
      .join('\n');
  },
  loadSnapshots,
  saveSnapshot(result: CrowdResult, dataset: PredixDataset) {
    const current = loadSnapshots();
    const entry: PredixSnapshot<CrowdResult> = {
      id: `crowd100-${Date.now()}`,
      logicId: 'logika_crowd_100',
      logicName: 'crowd100%',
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
