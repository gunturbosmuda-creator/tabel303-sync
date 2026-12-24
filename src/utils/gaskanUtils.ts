import type { ResultsPayload } from '../types';

export type BosId = 'hk-pools' | 'hk-lotto' | 'sdy' | 'sdy-lotto';

export interface BosConfig {
  id: BosId;
  name: string;
  categoryKey: string;
  columnName: string;
  sourceNote: string;
}

export const BOS_LIST: BosConfig[] = [
  {
    id: 'hk-pools',
    name: 'HK Pools',
    categoryKey: 'hk-sgp-sdy',
    columnName: 'HK',
    sourceNote: 'Tabel HK / SGP / SDY · kolom HK',
  },
  {
    id: 'hk-lotto',
    name: 'HK Lotto',
    categoryKey: 'hk-lotto',
    columnName: 'HK LOTTO',
    sourceNote: 'Tabel HK LOTTO · kolom HK LOTTO (Prize I)',
  },
  {
    id: 'sdy',
    name: 'SDY Pools',
    categoryKey: 'hk-sgp-sdy',
    columnName: 'SDY',
    sourceNote: 'Sumber lotto.pink (1st Prize) & arsip tabelboijihengheng · 13.50 WIB',
  },
  {
    id: 'sdy-lotto',
    name: 'SDY Lotto',
    categoryKey: 'sdy-lotto',
    columnName: 'SDY LOTTO',
    sourceNote: 'Sumber lotto.pink (Prize I) · 13.50 WIB',
  },
];

export type PositionLabel = 'Depan' | 'Tengah' | 'Belakang';

export interface NumberHit {
  date: string; // DD-MM-YYYY
  fullResult: string; // mis. "1198"
  position: PositionLabel;
}

export type NumberQuotaStatus = 'belum' | 'sisa' | 'habis' | 'pinjam';

export interface NumberQuotaEntry {
  number: string; // "00" .. "99"
  quotaStart: number; // 2 (atau 1 bila bulan lalu meminjam 1)
  borrowedFromPrev: number; // 0 atau 1
  usedCount: number; // total kemunculan bulan ini (depan + tengah + belakang)
  remaining: number; // quotaStart - usedCount (bisa negatif jika meminjam)
  borrowedForNext: number; // 0 atau 1 (maks 1)
  nextMonthQuota: number; // 2 - borrowedForNext
  status: NumberQuotaStatus;
  hits: NumberHit[];
}

export interface MonthCalculation {
  monthKey: string; // "YYYY-MM"
  monthLabel: string; // "Desember 2026"
  drawCount: number; // jumlah hari yang sudah ada angka resmi di bulan ini
  totalPairs: number; // drawCount * 3 (untuk hasil 4D)
  entries: NumberQuotaEntry[]; // selalu 100 entri ("00" .. "99")
  belumList: NumberQuotaEntry[];
  sisaList: NumberQuotaEntry[];
  habisList: NumberQuotaEntry[];
  pinjamList: NumberQuotaEntry[];
  mostFrequent: NumberQuotaEntry[];
  leastFrequentUsed: NumberQuotaEntry[]; // angka yang sudah keluar namun paling sedikit
  maxUsedCount: number;
  minUsedNonZero: number;
  firstDate: string | null;
  lastDate: string | null;
}

export interface BosCalculationResult {
  bos: BosConfig;
  months: MonthCalculation[]; // urut terbaru dulu
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function parseDateParts(dateStr: string): {
  year: number;
  month: number;
  day: number;
  monthKey: string;
  sortNum: number;
} | null {
  const cleaned = dateStr.trim();
  const dmy = cleaned.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return {
        year,
        month,
        day,
        monthKey: `${year}-${String(month).padStart(2, '0')}`,
        sortNum: year * 10000 + month * 100 + day,
      };
    }
  }
  const ymd = cleaned.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return {
        year,
        month,
        day,
        monthKey: `${year}-${String(month).padStart(2, '0')}`,
        sortNum: year * 10000 + month * 100 + day,
      };
    }
  }
  return null;
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-');
  const idx = Number(m) - 1;
  const name = MONTH_NAMES_ID[idx] ?? m;
  return `${name} ${y}`;
}

function extractTwoDigitPairs(rawResult: string): Array<{ pair: string; position: PositionLabel }> {
  const digitsOnly = rawResult.replace(/\D/g, '');
  if (digitsOnly.length < 2) return [];
  if (digitsOnly.length === 2) {
    return [{ pair: digitsOnly, position: 'Belakang' }];
  }
  if (digitsOnly.length === 3) {
    return [
      { pair: digitsOnly.slice(0, 2), position: 'Depan' },
      { pair: digitsOnly.slice(1, 3), position: 'Belakang' },
    ];
  }
  // Ambil 4 digit terakhir (untuk hasil 4D maupun 6D agar konsisten depan/tengah/belakang)
  const four = digitsOnly.slice(-4);
  return [
    { pair: four.slice(0, 2), position: 'Depan' },
    { pair: four.slice(1, 3), position: 'Tengah' },
    { pair: four.slice(2, 4), position: 'Belakang' },
  ];
}

export function calculateBosQuotas(
  payload: ResultsPayload,
  bos: BosConfig
): BosCalculationResult {
  const category = payload.categories[bos.categoryKey];
  if (!category) {
    return { bos, months: [] };
  }

  const dateCol = category.columns[0] ?? 'Tanggal';

  // Kelompokkan keluaran resmi per bulan kalender
  const drawsByMonth = new Map<
    string,
    Array<{ date: string; sortNum: number; value: string }>
  >();

  for (const row of category.rows) {
    const rawDate = row[dateCol] ?? '';
    const parsedDate = parseDateParts(rawDate);
    if (!parsedDate) continue;

    const rawVal = (row[bos.columnName] ?? '').trim();
    const digits = rawVal.replace(/\D/g, '');
    if (digits.length < 2) continue;

    const bucket = drawsByMonth.get(parsedDate.monthKey) ?? [];
    bucket.push({
      date: rawDate.trim(),
      sortNum: parsedDate.sortNum,
      value: rawVal,
    });
    drawsByMonth.set(parsedDate.monthKey, bucket);
  }

  // Urutkan bulan dari paling lama -> terbaru agar pinjaman bulan lalu terbawa benar
  const sortedMonthKeys = Array.from(drawsByMonth.keys()).sort();

  // Pelacak pinjaman ke bulan berikutnya untuk masing-masing angka 00-99
  const carriedBorrow = new Map<string, number>();
  const allMonths: MonthCalculation[] = [];

  for (const monthKey of sortedMonthKeys) {
    const draws = (drawsByMonth.get(monthKey) ?? []).sort(
      (a, b) => a.sortNum - b.sortNum
    );

    const hitsByNumber = new Map<string, NumberHit[]>();
    let totalPairs = 0;

    for (const draw of draws) {
      const pairs = extractTwoDigitPairs(draw.value);
      totalPairs += pairs.length;
      for (const { pair, position } of pairs) {
        const list = hitsByNumber.get(pair) ?? [];
        list.push({
          date: draw.date,
          fullResult: draw.value,
          position,
        });
        hitsByNumber.set(pair, list);
      }
    }

    const nextBorrow = new Map<string, number>();
    const entries: NumberQuotaEntry[] = [];

    for (let i = 0; i < 100; i += 1) {
      const numStr = String(i).padStart(2, '0');
      const borrowedFromPrev = carriedBorrow.get(numStr) ?? 0;
      const quotaStart = Math.max(0, 2 - borrowedFromPrev);
      const hits = hitsByNumber.get(numStr) ?? [];
      const usedCount = hits.length;
      const remaining = quotaStart - usedCount;

      // Maksimal meminjam 1 jatah dari bulan berikutnya
      const borrowedForNext = remaining < 0 ? Math.min(1, Math.abs(remaining)) : 0;
      if (borrowedForNext > 0) {
        nextBorrow.set(numStr, borrowedForNext);
      }
      const nextMonthQuota = 2 - borrowedForNext;

      let status: NumberQuotaStatus;
      if (remaining < 0) {
        status = 'pinjam';
      } else if (usedCount === 0) {
        status = 'belum';
      } else if (remaining > 0) {
        status = 'sisa';
      } else {
        status = 'habis';
      }

      entries.push({
        number: numStr,
        quotaStart,
        borrowedFromPrev,
        usedCount,
        remaining,
        borrowedForNext,
        nextMonthQuota,
        status,
        hits,
      });
    }

    // Ganti carry-over ke bulan berikutnya
    carriedBorrow.clear();
    for (const [k, v] of nextBorrow.entries()) {
      carriedBorrow.set(k, v);
    }

    const belumList = entries.filter((e) => e.status === 'belum');
    const sisaList = entries.filter((e) => e.status === 'sisa');
    const habisList = entries.filter((e) => e.status === 'habis');
    const pinjamList = entries.filter((e) => e.status === 'pinjam');

    const usedEntries = entries.filter((e) => e.usedCount > 0);
    const maxUsedCount = usedEntries.reduce((m, e) => Math.max(m, e.usedCount), 0);
    const minUsedNonZero = usedEntries.length
      ? usedEntries.reduce((m, e) => Math.min(m, e.usedCount), Infinity)
      : 0;

    const mostFrequent = maxUsedCount > 0
      ? [...usedEntries].sort((a, b) => b.usedCount - a.usedCount || a.number.localeCompare(b.number))
      : [];

    const leastFrequentUsed = minUsedNonZero > 0 && Number.isFinite(minUsedNonZero)
      ? usedEntries.filter((e) => e.usedCount === minUsedNonZero)
      : [];

    allMonths.push({
      monthKey,
      monthLabel: formatMonthLabel(monthKey),
      drawCount: draws.length,
      totalPairs,
      entries,
      belumList,
      sisaList,
      habisList,
      pinjamList,
      mostFrequent,
      leastFrequentUsed,
      maxUsedCount,
      minUsedNonZero: Number.isFinite(minUsedNonZero) ? minUsedNonZero : 0,
      firstDate: draws[0]?.date ?? null,
      lastDate: draws[draws.length - 1]?.date ?? null,
    });
  }

  // Kembalikan bulan terbaru di posisi paling atas
  return {
    bos,
    months: allMonths.reverse(),
  };
}
