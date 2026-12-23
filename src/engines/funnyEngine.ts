import type {
  FunnyCandidateScore,
  FunnyLogicResult,
  FunnyQuotaStatus,
  FunnySourceKey,
  FunnySourceSnapshot,
  FunnySyncState,
  PredixConfig,
  PredixDataset,
  PredixLogicEngine,
  PredixSnapshot,
} from './types';

export const FUNNY_HISTORY_KEY = 'predix_history_logika_funny';
export const FUNNY_OUTPUT_REGEX = /^\d{4}$/;

export const ALL_FUNNY_SOURCE_KEYS: FunnySourceKey[] = [
  'lotto',
  'pools',
  'sgp',
  'sdy',
  'sdy_6d',
  'hk_6d',
];

export const FUNNY_SOURCE_LABELS: Record<FunnySourceKey, string> = {
  lotto: 'HK Lotto',
  pools: 'HK Pools',
  sgp: 'SGP',
  sdy: 'SDY',
  sdy_6d: 'SDY 6D',
  hk_6d: 'HK 6D',
};

const FRONT_SECONDARY_SOURCES: FunnySourceKey[] = ['sgp', 'pools', 'sdy_6d', 'sdy'];
const BACK_PRIMARY_SOURCES: FunnySourceKey[] = ['lotto', 'hk_6d', 'pools'];

const CLICHE_SEQUENCES = new Set<string>([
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

/**
 * Deskripsi resmi alur logika "logika funny" (dipakai di UI, tooltip, dan Alur Logika).
 */
export const FUNNY_LOGIC_DESCRIPTION =
  'logika funny lahir dari pola pikir terbalik (inversion) sejak cakap-cakap kosong: (1) berhenti menebak hasil dan mulai membaca eksposur, gesekan, serta titik rawan; (2) memperlakukan tabel yang beredar sebagai peta keramaian, bias konfirmasi, dan efek herding—bukan ramalan masa depan; (3) memakai mentalitas bandar pensiun yang anti-tilt, disiplin uang dingin, serta menghormati CAP dan stop-loss; (4) menarik snapshot terbaru dari lotto, pools, sgp, sdy, sdy6d, dan hk 6d (serta alias BOS HK/HK Pools, BOS LOTTO/HK Lotto, BOS POOLS, BOS SGP bila ada), kuota Gaskan (Putih/Biru/Merah/Kuning), frekuensi hot spot, dan riwayat tersimpan untuk menggeser kandidat menjauhi keramaian dan duplikasi terakhir.';

const SOURCE_ALIAS_MAP: Record<string, FunnySourceKey> = {
  lotto: 'lotto',
  bos_lotto: 'lotto',
  hk_lotto: 'lotto',
  pools: 'pools',
  bos_pools: 'pools',
  hk_pools: 'pools',
  bos_hk: 'pools',
  hk: 'pools',
  sgp: 'sgp',
  bos_sgp: 'sgp',
  sgp_4d: 'sgp',
  sgp4d: 'sgp',
  sdy: 'sdy',
  bos_sdy: 'sdy',
  sdy6d: 'sdy_6d',
  sdy_6d: 'sdy_6d',
  hk6d: 'hk_6d',
  hk_6d: 'hk_6d',
};

/**
 * Menormalisasi nama sumber / alias (case-insensitive, spasi/underscore/dash disamakan).
 */
export function normalizeFunnySourceKey(rawKey: string): FunnySourceKey | null {
  const normalized = rawKey
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return SOURCE_ALIAS_MAP[normalized] ?? null;
}

/**
 * Guard ketat output "logika funny": wajib tepat 4 digit angka (^\d{4}$).
 */
export function assertFunnyOutput4D(raw: string): string {
  if (!FUNNY_OUTPUT_REGEX.test(raw)) {
    throw new Error(`Kontrak output logika funny tidak valid (wajib 4 digit angka): "${raw}"`);
  }
  return raw;
}

function fnv1a32Hex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function isIdenticalFourDigits(code: string): boolean {
  return (
    code.length === 4 &&
    code[0] === code[1] &&
    code[1] === code[2] &&
    code[2] === code[3]
  );
}

function isRejected4D(code: string, lastResult: string | null): boolean {
  if (!FUNNY_OUTPUT_REGEX.test(code)) return true;
  if (isIdenticalFourDigits(code)) return true;
  if (CLICHE_SEQUENCES.has(code)) return true;
  if (lastResult && code === lastResult) return true;
  return false;
}

function normalizeLastResult(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  return digits.length === 4 ? digits : null;
}

function hasSourceData(snap?: FunnySourceSnapshot): snap is FunnySourceSnapshot {
  if (!snap) return false;
  if (snap.available === false) return false;
  const totalQuotaCounts =
    snap.counts.putih + snap.counts.biru + snap.counts.merah + snap.counts.kuning;
  return (
    snap.drawCount > 0 ||
    snap.hotSpots.length > 0 ||
    snap.belum.length > 0 ||
    totalQuotaCounts > 0 ||
    Object.keys(snap.quotas).length > 0
  );
}

function normalizeSourcesMap(
  rawSources: Partial<Record<string, FunnySourceSnapshot>>
): {
  normalized: Partial<Record<FunnySourceKey, FunnySourceSnapshot>>;
  sourcesUsed: FunnySourceKey[];
  missingSources: FunnySourceKey[];
} {
  const normalized: Partial<Record<FunnySourceKey, FunnySourceSnapshot>> = {};

  for (const [rawKey, snap] of Object.entries(rawSources)) {
    const canonical = normalizeFunnySourceKey(rawKey);
    if (!canonical || !snap) continue;
    // Prioritaskan sumber yang berisi data nyata bila terdapat beberapa alias
    if (!normalized[canonical] || (!hasSourceData(normalized[canonical]) && hasSourceData(snap))) {
      normalized[canonical] = { ...snap, key: canonical };
    }
  }

  const sourcesUsed: FunnySourceKey[] = [];
  const missingSources: FunnySourceKey[] = [];

  for (const key of ALL_FUNNY_SOURCE_KEYS) {
    if (hasSourceData(normalized[key])) {
      sourcesUsed.push(key);
    } else {
      missingSources.push(key);
    }
  }

  return { normalized, sourcesUsed, missingSources };
}

function scoreGroup2D(
  keys: FunnySourceKey[],
  sourceMap: Partial<Record<FunnySourceKey, FunnySourceSnapshot>>,
  lastResult: string | null,
  seedInt: number,
  phaseSalt: number
): FunnyCandidateScore[] {
  const active = keys
    .map((k) => sourceMap[k])
    .filter((s): s is FunnySourceSnapshot => hasSourceData(s));

  const lastHeads = new Set<string>();
  const lastTails = new Set<string>();
  if (lastResult) {
    lastHeads.add(lastResult[0]);
    lastHeads.add(lastResult[2]);
    lastTails.add(lastResult[1]);
    lastTails.add(lastResult[3]);
  }

  const scores: FunnyCandidateScore[] = [];

  for (let i = 0; i < 100; i += 1) {
    const num = String(i).padStart(2, '0');
    let hotPenalty = 0;
    let quotaDelta = 0;

    for (const snap of active) {
      const hotItem = snap.hotSpots.find((h) => h.number === num);
      if (hotItem) {
        hotPenalty -= hotItem.count * 8 + 6;
      }

      const status: FunnyQuotaStatus | undefined = snap.quotas[num];
      if (status === 'merah') {
        quotaDelta -= 20;
      } else if (status === 'kuning') {
        quotaDelta -= 8;
      } else if (status === 'putih') {
        quotaDelta += 10;
      } else if (status === 'biru') {
        quotaDelta += 7;
      } else if (snap.belum.includes(num)) {
        quotaDelta += 10;
      }
    }

    // Penalti ringan jika kepala/ekor menempel pada riwayat 4D tersimpan terakhir
    let lastOverlapPenalty = 0;
    if (lastResult) {
      if (lastHeads.has(num[0])) lastOverlapPenalty -= 7;
      if (lastTails.has(num[1])) lastOverlapPenalty -= 7;
      if (num === lastResult.slice(0, 2) || num === lastResult.slice(2, 4)) {
        lastOverlapPenalty -= 18;
      }
    }

    const totalScore = hotPenalty + quotaDelta + lastOverlapPenalty;
    scores.push({
      number: num,
      score: totalScore,
      hotPenalty,
      quotaDelta,
      lastOverlapPenalty,
    });
  }

  // Tie-breaker deterministik memakai hash per angka + seedInt
  return scores.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const ha = (parseInt(a.number, 10) * 37 + seedInt + phaseSalt * 13) % 997;
    const hb = (parseInt(b.number, 10) * 37 + seedInt + phaseSalt * 13) % 997;
    if (ha !== hb) return ha - hb;
    return a.number.localeCompare(b.number);
  });
}

function summarizeQuotas(
  sourceMap: Partial<Record<FunnySourceKey, FunnySourceSnapshot>>,
  sourcesUsed: FunnySourceKey[]
): { putih: number; biru: number; merah: number; kuning: number } {
  const summary = { putih: 0, biru: 0, merah: 0, kuning: 0 };
  for (const key of sourcesUsed) {
    const snap = sourceMap[key];
    if (!snap) continue;
    summary.putih += snap.counts.putih;
    summary.biru += snap.counts.biru;
    summary.merah += snap.counts.merah;
    summary.kuning += snap.counts.kuning;
  }
  return summary;
}

/**
 * Mesin deterministik & inversi "logika funny".
 * Tidak pernah throw error bila sebagian atau seluruh sumber kosong.
 */
export function runFunnyLogic(state: FunnySyncState): FunnyLogicResult {
  const totalUnitCap = Math.max(0, Number(state.totalUnitCap) || 0);
  const stopLossPct = Math.min(100, Math.max(0, Number(state.stopLossPct) || 0));
  const effectiveCapAfterStopLoss = Math.round(totalUnitCap * (1 - stopLossPct / 100));
  const suggestedUnitPerPair = Math.max(0, Math.round(effectiveCapAfterStopLoss / 6));

  const lastResultAvoided = normalizeLastResult(state.lastResult);
  const { normalized, sourcesUsed, missingSources } = normalizeSourcesMap(state.sources ?? {});
  const usedFallback = sourcesUsed.length === 0;

  const periode = state.periode || 'Periode Aktif';
  const syncedAt = state.syncedAt || '';

  const sourceFingerprint = sourcesUsed
    .map((k) => {
      const s = normalized[k];
      return s
        ? `${k}:${s.lastDate ?? ''}:${s.drawCount}:${s.latestDrawRaw ?? ''}:${s.counts.putih}/${s.counts.biru}/${s.counts.merah}/${s.counts.kuning}`
        : k;
    })
    .join(';');

  const seedMaterial = [
    periode,
    syncedAt,
    sourcesUsed.join(','),
    sourceFingerprint,
    lastResultAvoided ?? '',
    String(totalUnitCap),
    String(stopLossPct),
  ].join('|');
  const seedHash = fnv1a32Hex(seedMaterial);
  const seedInt = parseInt(seedHash, 16) || 1;

  // Alur 2 tahap dibalik lintas sumber
  const frontGroup = usedFallback
    ? []
    : FRONT_SECONDARY_SOURCES.filter((k) => sourcesUsed.includes(k));
  const backGroup = usedFallback
    ? []
    : BACK_PRIMARY_SOURCES.filter((k) => sourcesUsed.includes(k));

  const effectiveFrontSources = frontGroup.length > 0 ? frontGroup : sourcesUsed;
  const effectiveBackSources = backGroup.length > 0 ? backGroup : sourcesUsed;

  const frontRanked = scoreGroup2D(effectiveFrontSources, normalized, lastResultAvoided, seedInt, 1);
  const backRanked = scoreGroup2D(effectiveBackSources, normalized, lastResultAvoided, seedInt, 2);

  const frontPool = frontRanked.slice(0, 12);
  const backPool = backRanked.slice(0, 12);

  // Pilih pasangan depan + belakang deterministik dari kandidat teratas menggunakan offset seedHash
  let selected = '';
  const fOffset = seedInt % Math.min(6, frontPool.length);
  const bOffset = ((seedInt >>> 4) + 1) % Math.min(6, backPool.length);

  outer: for (let fi = 0; fi < frontPool.length; fi += 1) {
    const f = frontPool[(fi + fOffset) % frontPool.length];
    for (let bi = 0; bi < backPool.length; bi += 1) {
      const b = backPool[(bi + bOffset) % backPool.length];
      if (f.number === b.number) continue;
      const candidate = `${f.number}${b.number}`;
      if (!isRejected4D(candidate, lastResultAvoided)) {
        selected = candidate;
        break outer;
      }
    }
  }

  // Fallback pengaman mutlak (tetap deterministik dan lolos /^\d{4}$/)
  if (!selected || isRejected4D(selected, lastResultAvoided)) {
    for (let step = 0; step < 10000; step += 1) {
      const val = (seedInt + step * 79) % 10000;
      const candidate = String(val).padStart(4, '0');
      if (!isRejected4D(candidate, lastResultAvoided)) {
        selected = candidate;
        break;
      }
    }
  }

  const code4D = assertFunnyOutput4D(selected || '4829');

  return {
    code4D,
    output: code4D,
    seedHash,
    periode,
    syncedAt,
    sourcesUsed,
    missingSources,
    usedFallback,
    totalUnitCap,
    stopLossPct,
    effectiveCapAfterStopLoss,
    suggestedUnitPerPair,
    lastResultAvoided,
    frontPool,
    backPool,
    quotaSummary: summarizeQuotas(normalized, sourcesUsed),
    sourceSnapshots: normalized,
  };
}

function buildFunnySourcesFromBosFallback(
  dataset: PredixDataset
): Partial<Record<FunnySourceKey, FunnySourceSnapshot>> {
  const map: Partial<Record<FunnySourceKey, FunnySourceSnapshot>> = {};
  const pairs: Array<['sdy' | 'lotto' | 'pools', FunnySourceKey]> = [
    ['sdy', 'sdy'],
    ['lotto', 'lotto'],
    ['pools', 'pools'],
  ];

  for (const [bosKey, funnyKey] of pairs) {
    const b = dataset.bos[bosKey];
    if (!b) continue;
    const quotas: Record<string, FunnyQuotaStatus> = {};
    for (const n of b.belum) quotas[n] = 'putih';
    for (const item of b.palingBanyak) {
      quotas[item.number] = item.count >= 3 ? 'kuning' : 'merah';
    }
    for (const n of b.sedikit) {
      if (!quotas[n]) quotas[n] = 'biru';
    }
    map[funnyKey] = {
      key: funnyKey,
      label: b.name,
      periodLabel: b.periodLabel,
      firstDate: b.firstDate,
      lastDate: b.lastDate,
      drawCount: b.drawCount,
      quotas,
      counts: {
        putih: b.counts.belum,
        biru: b.counts.sisa,
        merah: b.counts.habis,
        kuning: b.counts.pinjam,
      },
      hotSpots: b.palingBanyak,
      belum: b.belum,
      available: b.drawCount > 0 || b.belum.length > 0 || b.palingBanyak.length > 0,
    };
  }
  return map;
}

function readSnapshots(): PredixSnapshot<FunnyLogicResult>[] {
  try {
    const raw = localStorage.getItem(FUNNY_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeSnapshots(list: PredixSnapshot<FunnyLogicResult>[]): void {
  try {
    localStorage.setItem(FUNNY_HISTORY_KEY, JSON.stringify(list.slice(0, 30)));
  } catch {
    // Abaikan bila storage penuh
  }
}

function readLatestSavedCode4D(): string | null {
  const list = readSnapshots();
  const latest = list[0]?.result;
  if (latest && typeof latest.code4D === 'string' && FUNNY_OUTPUT_REGEX.test(latest.code4D)) {
    return latest.code4D;
  }
  return null;
}

export const funnyEngine: PredixLogicEngine<FunnyLogicResult> = {
  id: 'logika_funny',
  name: 'logika funny',
  shortLabel: 'Funny',
  description: FUNNY_LOGIC_DESCRIPTION,
  storageKey: FUNNY_HISTORY_KEY,
  formulaDoc: {
    tagline:
      'Pola pikir terbalik (inversion) berbasis eksposur multi-sumber (lotto, pools, sgp, sdy, sdy_6d, hk_6d) dengan kontrak output ketat tepat 4 digit angka.',
    accent: 'amber',
    dataFlow:
      'Depan (Sekunder/Dibalik): SGP, Pools, SDY 6D, SDY  ⇄  Belakang (Utama/Lanjutan): Lotto, HK 6D, Pools',
    steps: [
      {
        title: '1. Normalisasi Alias Multi-Sumber',
        detail:
          'Menyatukan seluruh sumber (lotto, pools, sgp, sdy, sdy_6d, hk_6d) beserta alias BOS HK/HK Pools, BOS LOTTO/HK Lotto, BOS POOLS, dan BOS SGP tanpa throw error jika sebagian kosong.',
      },
      {
        title: '2. Penilaian Skor Inversi 2D (00–99)',
        detail:
          'Memberi penalti pada angka hot spot (frekuensi tinggi), kuota merah (habis) berat, kuning (pinjam) ringan, dan tumpang tindih kepala/ekor hasil 4D terakhir; memberi bonus moderat pada putih (belum keluar) dan biru (sisa 1).',
      },
      {
        title: '3. Kombinasi 2 Tahap Dibalik & Filter',
        detail:
          'Menggabungkan 2D depan dari kelompok sumber sekunder/dibalik dengan 2D belakang dari kelompok utama/lanjutan sambil menolak 4 digit kembar identik (0000–9999), urutan klise (1234, 9876, dll.), serta duplikasi persis hasil terakhir.',
      },
      {
        title: '4. SeedHash Deterministik & Kontrak 4 Digit',
        detail:
          'Menghasilkan seedHash dari periode, syncedAt, sourcesUsed, lastResult, totalUnitCap, dan stopLossPct untuk tie-breaker deterministik; tampilan utama dan tombol Salin Hasil wajib tepat 4 digit angka (^\\d{4}$).',
      },
    ],
    formulas: [
      {
        label: 'Skor Inversi 2D',
        expression: 'Score(x) = -HotPenalty(x) + QuotaDelta(x) - LastOverlap(x)',
        explanation:
          'Merah = -20, Kuning = -8, Putih = +10, Biru = +7, Hot Spot = -(8×Nx + 6).',
      },
      {
        label: 'CAP Efektif & Unit Saran',
        expression: 'effectiveCap = round(CAP × (1 - stopLoss% / 100))',
        explanation:
          'suggestedUnitPerPair = round(effectiveCap / 6) untuk menjaga disiplin uang dingin dan anti-tilt.',
      },
      {
        label: 'SeedHash Deterministik',
        expression: 'seedHash = FNV1a(periode | syncedAt | sourcesUsed | lastResult | CAP | stopLoss)',
        explanation:
          'Menjamin output konsisten untuk input yang sama dan bergeser rapi saat snapshot baru disinkronkan.',
      },
      {
        label: 'Kontrak Output Ketat',
        expression: '/^\\d{4}$/',
        explanation:
          'Kotak hasil utama dan Salin Hasil hanya mengeluarkan tepat 4 digit angka tanpa spasi, teks, emoji, atau markdown.',
      },
    ],
    tieBreakers: [
      'Tolak 4 digit kembar identik (0000..9999) dan urutan klise (1234, 9876, dll.).',
      'Tolak duplikasi persis terhadap riwayat 4D terakhir yang tersimpan.',
      'Urutkan selisih skor dengan hash deterministik berbasis seedHash lalu urutan angka 00–99.',
    ],
    notes: [
      'logika funny lahir dari pola pikir terbalik: berhenti menebak hasil dan mulai membaca eksposur, gesekan, serta titik rawan.',
      'Menghormati CAP dan batas stop-loss; tidak menggunakan Math.random atau tombol acak ulang.',
      'Sinkronisasi Tabel303 tidak menimpa atau menghapus Riwayat Tersimpan.',
    ],
  },
  calculate(dataset: PredixDataset, config: PredixConfig): FunnyLogicResult {
    const sources =
      dataset.funnySources && Object.keys(dataset.funnySources).length > 0
        ? dataset.funnySources
        : buildFunnySourcesFromBosFallback(dataset);

    const lastResult =
      config.lastFunnyResult !== undefined
        ? config.lastFunnyResult
        : readLatestSavedCode4D();

    return runFunnyLogic({
      periode: dataset.monthLabel,
      syncedAt: config.funnySyncedAt ?? dataset.syncedAt ?? dataset.lastUpdated,
      sources,
      lastResult,
      totalUnitCap: config.totalBudgetUnits,
      stopLossPct: config.stopLossPercent,
    });
  },
  formatCopySummary(result: FunnyLogicResult): string {
    // Kontrak output ketat: tepat 4 digit angka tanpa spasi, tanda baca, teks, atau baris baru
    return assertFunnyOutput4D(result.code4D);
  },
  saveSnapshot(result: FunnyLogicResult, dataset: PredixDataset) {
    const prev = readSnapshots();
    const nowLabel =
      new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB';
    const snapshot: PredixSnapshot<FunnyLogicResult> = {
      id: `funny_${Date.now()}`,
      logicId: this.id,
      logicName: this.name,
      savedAt: nowLabel,
      monthLabel: dataset.monthLabel,
      sourceLabel: dataset.sourceLabel,
      isManual: dataset.isManual,
      hasPartialWarning: dataset.hasPartialWarning,
      result,
    };
    const next = [snapshot, ...prev].slice(0, 30);
    writeSnapshots(next);
    return next;
  },
  loadSnapshots() {
    return readSnapshots();
  },
  deleteSnapshot(snapshotId: string) {
    const next = readSnapshots().filter((s) => s.id !== snapshotId);
    writeSnapshots(next);
    return next;
  },
  clearSnapshots() {
    try {
      localStorage.removeItem(FUNNY_HISTORY_KEY);
    } catch {
      // Abaikan
    }
  },
};
