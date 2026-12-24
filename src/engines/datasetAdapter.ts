import type { ResultsPayload } from '../types';
import { parseDateSortKey, isPendingValue } from '../utils/dataUtils';
import { BOS_LIST, calculateBosQuotas, type BosId, type MonthCalculation } from '../utils/gaskanUtils';
import type {
  FunnyQuotaStatus,
  FunnySourceKey,
  FunnySourceSnapshot,
  PredixBosInput,
  PredixBosKey,
  PredixDataset,
  PredixFrequencyItem,
} from './types';

function extractPairsFromRaw(raw: string): string[] {
  const d = raw.replace(/\D/g, '');
  if (d.length < 2) return [];
  if (d.length === 2) return [d];
  if (d.length === 3) return [d.slice(0, 2), d.slice(1, 3)];
  const four = d.slice(-4);
  return [four.slice(0, 2), four.slice(1, 3), four.slice(2, 4)];
}

function extractLatestDrawMeta(
  payload: ResultsPayload,
  categoryKey: string,
  columnName: string
): {
  latestDrawDate: string | null;
  latestDrawRaw: string | null;
  latestPairs: string[];
  recentPairs: string[];
} {
  const cat = payload.categories[categoryKey];
  if (!cat) {
    return { latestDrawDate: null, latestDrawRaw: null, latestPairs: [], recentPairs: [] };
  }
  const dateCol = cat.columns[0] ?? 'Tanggal';
  const rows = cat.rows
    .map((r) => ({
      date: (r[dateCol] ?? '').trim(),
      sortKey: parseDateSortKey(r[dateCol] ?? ''),
      raw: (r[columnName] ?? '').trim(),
    }))
    .filter((x) => x.sortKey > 0 && !isPendingValue(x.raw) && x.raw.replace(/\D/g, '').length >= 2)
    .sort((a, b) => b.sortKey - a.sortKey);

  if (rows.length === 0) {
    return { latestDrawDate: null, latestDrawRaw: null, latestPairs: [], recentPairs: [] };
  }

  const latest = rows[0];
  const latestPairs = Array.from(new Set(extractPairsFromRaw(latest.raw)));
  const recentSet = new Set<string>();
  for (const r of rows.slice(0, 3)) {
    for (const p of extractPairsFromRaw(r.raw)) recentSet.add(p);
  }
  return {
    latestDrawDate: latest.date,
    latestDrawRaw: latest.raw,
    latestPairs,
    recentPairs: Array.from(recentSet),
  };
}

/**
 * Memisahkan angka Hot Spot sesungguhnya (keluar >= 2x / habis-pinjam) agar daftar
 * palingBanyak tidak kebanjiran 45–50 angka yang baru keluar 1x di akhir bulan.
 * Jika masih awal bulan (belum ada angka >= 2x), ambil maks 12 angka teratas.
 */
function pickHotFrequencyItems(month: MonthCalculation): PredixFrequencyItem[] {
  const multi = month.mostFrequent.filter((e) => e.usedCount >= 2);
  const chosen = multi.length > 0 ? multi : month.mostFrequent.slice(0, 12);
  return chosen.map((e) => ({
    number: e.number,
    count: e.usedCount,
  }));
}

interface FunnySourceDef {
  key: FunnySourceKey;
  label: string;
  categoryKey: string;
  columnName: string;
  fallbackCategoryKey?: string;
  fallbackColumnName?: string;
}

const FUNNY_SOURCE_DEFS: FunnySourceDef[] = [
  { key: 'lotto', label: 'HK Lotto', categoryKey: 'hk-lotto', columnName: 'HK LOTTO' },
  { key: 'pools', label: 'HK Pools', categoryKey: 'hk-sgp-sdy', columnName: 'HK' },
  {
    key: 'sgp',
    label: 'SGP',
    categoryKey: 'hk-sgp-sdy',
    columnName: 'SGP',
    fallbackCategoryKey: 'sgp-4d',
    fallbackColumnName: 'SGP 4D',
  },
  { key: 'sdy', label: 'SDY Pools', categoryKey: 'hk-sgp-sdy', columnName: 'SDY' },
  { key: 'sdy_lotto', label: 'SDY Lotto', categoryKey: 'sdy-lotto', columnName: 'SDY LOTTO' },
  { key: 'hk_6d', label: 'HK 6D', categoryKey: 'hk-6d', columnName: 'HK 6D' },
];

const QUOTA_STATUS_TO_COLOR: Record<
  'belum' | 'sisa' | 'habis' | 'pinjam',
  FunnyQuotaStatus
> = {
  belum: 'putih',
  sisa: 'biru',
  habis: 'merah',
  pinjam: 'kuning',
};

export function buildFunnySourcesFromPayload(
  payload: ResultsPayload,
  targetMonthKey?: string
): Partial<Record<FunnySourceKey, FunnySourceSnapshot>> {
  const result: Partial<Record<FunnySourceKey, FunnySourceSnapshot>> = {};

  for (const def of FUNNY_SOURCE_DEFS) {
    let calc = calculateBosQuotas(payload, {
      id:
        def.key === 'lotto'
          ? 'hk-lotto'
          : def.key === 'sdy'
            ? 'sdy'
            : def.key === 'sdy_lotto'
              ? 'sdy-lotto'
              : 'hk-pools',
      name: def.label,
      categoryKey: def.categoryKey,
      columnName: def.columnName,
      sourceNote: `${def.categoryKey} · ${def.columnName}`,
    });

    if (
      calc.months.length === 0 &&
      def.fallbackCategoryKey &&
      def.fallbackColumnName
    ) {
      calc = calculateBosQuotas(payload, {
        id: 'hk-pools',
        name: def.label,
        categoryKey: def.fallbackCategoryKey,
        columnName: def.fallbackColumnName,
        sourceNote: `${def.fallbackCategoryKey} · ${def.fallbackColumnName}`,
      });
    }

    const month = targetMonthKey
      ? calc.months.find((m) => m.monthKey === targetMonthKey) ?? calc.months[0]
      : calc.months[0];

    if (!month) {
      result[def.key] = {
        key: def.key,
        label: def.label,
        periodLabel: '',
        firstDate: null,
        lastDate: null,
        drawCount: 0,
        quotas: {},
        counts: { putih: 0, biru: 0, merah: 0, kuning: 0 },
        hotSpots: [],
        belum: [],
        available: false,
      };
      continue;
    }

    const meta = extractLatestDrawMeta(
      payload,
      calc.bos.categoryKey,
      calc.bos.columnName
    );
    const quotas: Record<string, FunnyQuotaStatus> = {};
    for (const entry of month.entries) {
      quotas[entry.number] = QUOTA_STATUS_TO_COLOR[entry.status];
    }

    result[def.key] = {
      key: def.key,
      label: def.label,
      periodLabel: month.monthLabel,
      firstDate: month.firstDate,
      lastDate: month.lastDate,
      drawCount: month.drawCount,
      latestDrawDate: meta.latestDrawDate,
      latestDrawRaw: meta.latestDrawRaw,
      latestPairs: meta.latestPairs,
      quotas,
      counts: {
        putih: month.belumList.length,
        biru: month.sisaList.length,
        merah: month.habisList.length,
        kuning: month.pinjamList.length,
      },
      hotSpots: pickHotFrequencyItems(month),
      sedikit: month.leastFrequentUsed.map((e) => e.number),
      belum: month.belumList.map((e) => e.number),
      available: month.drawCount > 0,
    };
  }

  return result;
}

const BOS_ID_TO_KEY: Partial<Record<BosId, PredixBosKey>> = {
  sdy: 'sdy',
  'hk-lotto': 'lotto',
  'hk-pools': 'pools',
};

const BOS_KEY_LABEL: Record<PredixBosKey, string> = {
  sdy: 'SDY Pools',
  lotto: 'HK Lotto',
  pools: 'HK Pools',
};

export function getAvailablePredixMonths(
  payload: ResultsPayload
): Array<{ monthKey: string; monthLabel: string }> {
  const map = new Map<string, string>();
  for (const bos of BOS_LIST) {
    const res = calculateBosQuotas(payload, bos);
    for (const m of res.months) {
      if (!map.has(m.monthKey)) map.set(m.monthKey, m.monthLabel);
    }
  }
  return Array.from(map.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([monthKey, monthLabel]) => ({ monthKey, monthLabel }));
}

export function buildDatasetFromTabel303(
  payload: ResultsPayload,
  selectedMonthKey?: string
): PredixDataset {
  const available = getAvailablePredixMonths(payload);
  const targetMonthKey = selectedMonthKey || available[0]?.monthKey || '';
  const targetMonthLabel =
    available.find((m) => m.monthKey === targetMonthKey)?.monthLabel ||
    'Bulan Aktif';

  const bosMap = {} as Record<PredixBosKey, PredixBosInput>;
  let hasPartialWarning = false;

  for (const bosCfg of BOS_LIST) {
    const key = BOS_ID_TO_KEY[bosCfg.id];
    if (!key) continue;
    const calc = calculateBosQuotas(payload, bosCfg);
    const month =
      calc.months.find((m) => m.monthKey === targetMonthKey) ?? calc.months[0];

    if (!month) {
      hasPartialWarning = true;
      bosMap[key] = {
        id: key,
        name: BOS_KEY_LABEL[key],
        periodLabel: targetMonthLabel,
        firstDate: null,
        lastDate: null,
        drawCount: 0,
        counts: { belum: 0, sisa: 0, habis: 0, pinjam: 0 },
        sedikit: [],
        palingBanyak: [],
        belum: [],
        isPartial: true,
        partialNotes: [`Data kategori ${bosCfg.name} tidak ditemukan di Tabel303 Sync.`],
      };
      continue;
    }

    const partialNotes: string[] = [];
    if (month.drawCount < 5) {
      partialNotes.push(
        `Baru ada ${month.drawCount} hari keluaran pada ${month.monthLabel} (sampel masih awal bulan).`
      );
    }
    if (month.monthKey !== targetMonthKey) {
      partialNotes.push(
        `Menampilkan periode terdekat ${month.monthLabel} karena ${targetMonthLabel} belum tersedia.`
      );
    }

    const palingBanyak = pickHotFrequencyItems(month);
    const meta = extractLatestDrawMeta(payload, bosCfg.categoryKey, bosCfg.columnName);

    const isPartial = partialNotes.length > 0;
    if (isPartial) hasPartialWarning = true;

    bosMap[key] = {
      id: key,
      name: BOS_KEY_LABEL[key],
      periodLabel: month.monthLabel,
      firstDate: month.firstDate,
      lastDate: month.lastDate,
      drawCount: month.drawCount,
      counts: {
        belum: month.belumList.length,
        sisa: month.sisaList.length,
        habis: month.habisList.length,
        pinjam: month.pinjamList.length,
      },
      sedikit: month.leastFrequentUsed.map((e) => e.number),
      palingBanyak,
      belum: month.belumList.map((e) => e.number),
      declaredTotals: {
        sedikit: month.leastFrequentUsed.length,
        palingBanyak: palingBanyak.length,
        belum: month.belumList.length,
      },
      latestDrawDate: meta.latestDrawDate,
      latestDrawRaw: meta.latestDrawRaw,
      latestPairs: meta.latestPairs,
      recentPairs: meta.recentPairs,
      isPartial,
      partialNotes,
    };
  }

  return {
    sourceLabel: `Tabel303 Sync (${payload.last_updated})`,
    monthKey: targetMonthKey,
    monthLabel: targetMonthLabel,
    isManual: false,
    hasPartialWarning,
    lastUpdated: payload.last_updated,
    syncedAt: payload.last_updated,
    bos: bosMap,
    funnySources: buildFunnySourcesFromPayload(payload, targetMonthKey),
  };
}

function normalizeTwoDigit(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 0) return null;
  if (digits.length === 1) return digits.padStart(2, '0');
  const n = Number(digits.slice(-2));
  if (Number.isNaN(n) || n < 0 || n > 99) return null;
  return String(n).padStart(2, '0');
}

function uniqueSortedNumbers(tokens: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tok of tokens) {
    const n = normalizeTwoDigit(tok);
    if (n && !seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  }
  return out;
}

function extractFrequencyList(text: string): PredixFrequencyItem[] {
  const seen = new Set<string>();
  const items: PredixFrequencyItem[] = [];
  // Format: 67(4x), 67(4×), 67:4, atau angka biasa 67 (default count 2)
  const regex = /\b(\d{1,2})\s*(?:\(\s*(\d+)\s*[x×]?\s*\)|:\s*(\d+))?/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    const num = normalizeTwoDigit(m[1]);
    if (!num || seen.has(num)) continue;
    const count = Number(m[2] || m[3] || '2');
    seen.add(num);
    items.push({ number: num, count: Number.isFinite(count) && count > 0 ? count : 2 });
  }
  return items.sort((a, b) => b.count - a.count || a.number.localeCompare(b.number));
}

function detectDeclaredTotal(headerPart: string): number | undefined {
  const m = headerPart.match(/\((\d+)\)/);
  return m ? Number(m[1]) : undefined;
}

/**
 * Mengurai teks simulasi Paste Manual ke format PredixDataset secara deterministik.
 * Mendukung format JSON maupun teks per baris:
 *   SDY Belum (56): 00, 01, 02 ...
 *   SDY Paling Banyak: 67(4x), 06(3x) ...
 *   SDY Sedikit (12): 03, 04 ...
 */
export function parseManualPredixInput(
  rawText: string,
  baseDataset: PredixDataset
): PredixDataset {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Teks simulasi manual masih kosong.');
  }

  // Dukungan cepat jika user menempel JSON PredixDataset langsung
  if (trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as Partial<PredixDataset>;
    if (!parsed.bos) {
      throw new Error('JSON manual harus memiliki properti "bos" (sdy, lotto, pools).');
    }
    const mergedBos: Record<PredixBosKey, PredixBosInput> = {
      sdy: { ...baseDataset.bos.sdy, ...(parsed.bos.sdy ?? {}) },
      lotto: { ...baseDataset.bos.lotto, ...(parsed.bos.lotto ?? {}) },
      pools: { ...baseDataset.bos.pools, ...(parsed.bos.pools ?? {}) },
    };
    const hasPartial = Object.values(mergedBos).some((b) => b.isPartial);
    return {
      sourceLabel: 'Simulasi Paste Manual (JSON)',
      monthKey: parsed.monthKey || baseDataset.monthKey,
      monthLabel: parsed.monthLabel || 'Simulasi Manual',
      isManual: true,
      hasPartialWarning: hasPartial,
      lastUpdated: new Date().toLocaleString('id-ID', {
        timeZone: 'Asia/Jakarta',
      }) + ' WIB',
      bos: mergedBos,
    };
  }

  // Clone struktur awal kosong untuk masing-masing bos agar bersih saat simulasi
  const nextBos: Record<PredixBosKey, PredixBosInput> = {
    sdy: { ...baseDataset.bos.sdy, sedikit: [], palingBanyak: [], belum: [], partialNotes: [], isPartial: false, declaredTotals: {} },
    lotto: { ...baseDataset.bos.lotto, sedikit: [], palingBanyak: [], belum: [], partialNotes: [], isPartial: false, declaredTotals: {} },
    pools: { ...baseDataset.bos.pools, sedikit: [], palingBanyak: [], belum: [], partialNotes: [], isPartial: false, declaredTotals: {} },
  };

  let matchedLines = 0;
  let activeBos: PredixBosKey = 'sdy';
  const lines = trimmed.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const lower = line.toLowerCase();

    if (/\bsdy\b|sydney/.test(lower)) activeBos = 'sdy';
    else if (/\blotto\b|hk\s*lotto/.test(lower)) activeBos = 'lotto';
    else if (/\bpools\b|hk\s*pools/.test(lower)) activeBos = 'pools';

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const header = line.slice(0, colonIdx);
    const body = line.slice(colonIdx + 1).trim();
    const headerLower = header.toLowerCase();
    const declared = detectDeclaredTotal(header);
    const target = nextBos[activeBos];

    if (/belum/.test(headerLower)) {
      const nums = uniqueSortedNumbers(body.split(/[\s,·;|/]+/));
      target.belum = nums;
      if (declared !== undefined) {
        target.declaredTotals = { ...target.declaredTotals, belum: declared };
        if (nums.length < declared) {
          target.isPartial = true;
          target.partialNotes.push(
            `Kategori Belum terpotong: terbaca ${nums.length} dari header (${declared}).`
          );
        }
      }
      target.counts = { ...target.counts, belum: nums.length };
      matchedLines += 1;
    } else if (/banyak|hot|top/.test(headerLower)) {
      const freqs = extractFrequencyList(body);
      target.palingBanyak = freqs;
      if (declared !== undefined) {
        target.declaredTotals = { ...target.declaredTotals, palingBanyak: declared };
        if (freqs.length < declared) {
          target.isPartial = true;
          target.partialNotes.push(
            `Kategori Paling Banyak terpotong: terbaca ${freqs.length} dari header (${declared}).`
          );
        }
      }
      matchedLines += 1;
    } else if (/sedikit|jarang/.test(headerLower)) {
      const nums = uniqueSortedNumbers(body.split(/[\s,·;|/]+/));
      target.sedikit = nums;
      if (declared !== undefined) {
        target.declaredTotals = { ...target.declaredTotals, sedikit: declared };
        if (nums.length < declared) {
          target.isPartial = true;
          target.partialNotes.push(
            `Kategori Sedikit terpotong: terbaca ${nums.length} dari header (${declared}).`
          );
        }
      }
      matchedLines += 1;
    }
  }

  if (matchedLines === 0) {
    throw new Error(
      'Format teks tidak dikenali. Gunakan pola seperti: "SDY Belum (56): 00, 01, 02" atau "SDY Paling Banyak: 67(4x), 06(3x)".'
    );
  }

  // Tandai bos yang belum diisi sama sekali dalam teks simulasi
  for (const key of ['sdy', 'lotto', 'pools'] as PredixBosKey[]) {
    const b = nextBos[key];
    if (b.belum.length === 0 && b.palingBanyak.length === 0 && b.sedikit.length === 0) {
      b.isPartial = true;
      b.partialNotes.push(`Tidak ada input untuk ${b.name} pada teks tempel.`);
    }
  }

  return {
    sourceLabel: 'Simulasi Paste Manual',
    monthKey: baseDataset.monthKey,
    monthLabel: `Simulasi · ${baseDataset.monthLabel}`,
    isManual: true,
    hasPartialWarning: Object.values(nextBos).some((b) => b.isPartial),
    lastUpdated: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB',
    bos: nextBos,
  };
}
