import { buildBosPredictions } from '../engines/bosPredictionBuilder';
import { buildDatasetFromTabel303 } from '../engines/datasetAdapter';
import { buildGeneratorFromPayload } from '../engines/generatorEngine';
import { PREDIX_ENGINES } from '../engines/logicRegistry';
import type { NavSection, ResultsPayload } from '../types';
import { BOS_LIST, calculateBosQuotas } from './gaskanUtils';

const NAV_LABELS: Record<NavSection, string> = {
  panel: 'Panel Data',
  gaskan: 'Gaskan',
  predix: 'Predix',
  racik: 'GENERATOR',
  'erek-erek': 'Erek-Erek',
  'alur-logika': 'Alur Logika',
  android: 'Aplikasi Android',
  files: 'File Bot',
  architecture: 'Arsitektur',
  guide: 'Panduan Setup',
};

interface ParsedDraw {
  date: string; // DD-MM-YYYY
  monthKey: string; // YYYY-MM
  digits: string; // only digits
  four: string; // last 4 digits (padded if needed)
  tail2: string; // last 2 digits (2D Ekor/Belakang)
  pairs: string[]; // depan, tengah, belakang
}

function parseMonthKey(dateStr: string): string | null {
  const cleaned = dateStr.trim();
  const dmy = cleaned.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${String(Number(dmy[2])).padStart(2, '0')}`;
  }
  const ymd = cleaned.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymd) {
    return `${ymd[1]}-${String(Number(ymd[2])).padStart(2, '0')}`;
  }
  return null;
}

function getMarketDraws(
  payload: ResultsPayload,
  catKey: string,
  colName: string
): ParsedDraw[] {
  const cat = payload.categories[catKey];
  if (!cat) return [];
  const dateCol = cat.columns[0] ?? 'Tanggal';
  const draws: ParsedDraw[] = [];

  for (const row of cat.rows) {
    const rawDate = (row[dateCol] ?? '').trim();
    const monthKey = parseMonthKey(rawDate);
    if (!monthKey) continue;
    const rawVal = (row[colName] ?? '').trim();
    const digits = rawVal.replace(/\D/g, '');
    if (digits.length < 2) continue;

    const four = digits.length >= 4 ? digits.slice(-4) : digits;
    const pairs: string[] = [];
    if (digits.length === 2) {
      pairs.push(digits);
    } else if (digits.length === 3) {
      pairs.push(digits.slice(0, 2), digits.slice(1, 3));
    } else {
      pairs.push(four.slice(0, 2), four.slice(1, 3), four.slice(2, 4));
    }

    draws.push({
      date: rawDate,
      monthKey,
      digits,
      four,
      tail2: digits.slice(-2),
      pairs,
    });
  }

  return draws;
}

function formatAllMarketRows(
  payload: ResultsPayload,
  catKey: string,
  colName: string,
  label: string,
  maxRows = 60
): string {
  const cat = payload.categories[catKey];
  if (!cat) return `- ${label}: tidak tersedia`;
  const dateCol = cat.columns[0] ?? 'Tanggal';
  const rows = cat.rows.slice(0, maxRows);
  const formatted = rows
    .map((r, idx) => {
      const rawDate = (r[dateCol] ?? '-').trim();
      const shortDate = idx === 0 ? rawDate : rawDate.replace(/^(\d{2}-\d{2})-\d{4}$/, '$1');
      return `${shortDate}:${(r[colName] ?? '-').trim()}`;
    })
    .join(',');
  return `- ${label} (${rows.length} baris): ${formatted}`;
}

function sortCountMap(map: Map<string, number>, minCount = 1, limit = 20): Array<[string, number]> {
  return Array.from(map.entries())
    .filter(([, count]) => count >= minCount)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit);
}

function formatDigitRanking(counts: number[]): string {
  return counts
    .map((count, digit) => ({ digit, count }))
    .sort((a, b) => b.count - a.count || a.digit - b.digit)
    .map((x) => `${x.digit}(${x.count})`)
    .join(',');
}

/**
 * Menyusun konteks data live & histori lengkap web PANEL1302 agar Asisten AI
 * dapat menjawab pertanyaan mendalam seputar keluaran harian/bulanan,
 * frekuensi 2D/ekor/digit, Gaskan (4 Bos), irisan lintas pasaran, dan logika Predix aktif.
 */
export function buildSiteContextForAi(
  payload: ResultsPayload,
  activeNav: NavSection
): string {
  const lines: string[] = [];

  const wibNow = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());

  lines.push(
    `Menu aktif: ${NAV_LABELS[activeNav] ?? activeNav} | Jam: ${wibNow} WIB | Update data: ${payload.last_updated}`
  );
  lines.push(
    'Catatan penting: Data di bawah memuat 100% histori yang tersimpan di database website (bulan aktif & arsip bulan sebelumnya), termasuk akumulasi penuh Gaskan per bulan.'
  );

  // 1. Gaskan — akumulasi penuh bulan aktif + ringkasan bulan sebelumnya
  const bosCalcs = BOS_LIST.map((bosCfg) => {
    try {
      return { bosCfg, calc: calculateBosQuotas(payload, bosCfg) };
    } catch {
      return null;
    }
  }).filter((item): item is NonNullable<typeof item> => item !== null);

  const activeMonthKey =
    bosCalcs[0]?.calc.months[0]?.monthKey ??
    bosCalcs.find((b) => b.calc.months[0])?.calc.months[0]?.monthKey ??
    '';
  const activeMonthLabel =
    bosCalcs.find((b) => b.calc.months[0]?.monthKey === activeMonthKey)?.calc.months[0]
      ?.monthLabel ?? activeMonthKey;

  lines.push(
    `[GASKAN BULAN AKTIF: ${activeMonthLabel} — AKUMULASI 1 BULAN PENUH (Depan+Tengah+Belakang, jatah awal 2/angka)]`
  );

  const combinedAll2D = new Map<string, number>();
  const combinedAll2DBreakdown = new Map<string, string[]>();
  const hotCountByNumberAcrossBos = new Map<string, number>();
  const belumSetsAcrossBos: Set<string>[] = [];

  for (const { bosCfg, calc } of bosCalcs) {
    const m = calc.months.find((x) => x.monthKey === activeMonthKey) ?? calc.months[0];
    if (!m) continue;

    belumSetsAcrossBos.push(new Set(m.belumList.map((e) => e.number)));

    const shortCode =
      bosCfg.id === 'hk-pools'
        ? 'HK'
        : bosCfg.id === 'hk-lotto'
          ? 'HKL'
          : bosCfg.id === 'sdy'
            ? 'SDY'
            : 'SDL';

    for (const e of m.entries) {
      if (e.usedCount > 0) {
        combinedAll2D.set(e.number, (combinedAll2D.get(e.number) ?? 0) + e.usedCount);
        const list = combinedAll2DBreakdown.get(e.number) ?? [];
        list.push(`${shortCode}:${e.usedCount}`);
        combinedAll2DBreakdown.set(e.number, list);
      }
      if (e.usedCount >= 2) {
        hotCountByNumberAcrossBos.set(
          e.number,
          (hotCountByNumberAcrossBos.get(e.number) ?? 0) + 1
        );
      }
    }

    const top15 = m.mostFrequent
      .slice(0, 15)
      .map((x) => `${x.number}(${x.usedCount}x)`)
      .join(',');
    const pinjam = m.pinjamList.map((x) => `${x.number}(${x.usedCount}x)`).join(',');
    const habis = m.habisList.map((x) => x.number).join(',');
    const belum = m.belumList.map((x) => x.number).join(',');

    lines.push(
      `- ${bosCfg.name} [${m.monthLabel}, ${m.firstDate ?? '-'} s.d. ${m.lastDate ?? '-'}, ${m.drawCount} hari / ${m.totalPairs} pasang]: Belum=${m.belumList.length} Sisa1=${m.sisaList.length} Habis=${m.habisList.length} Pinjam=${m.pinjamList.length}`
    );
    lines.push(`  Top 2D terbanyak (D/T/B): ${top15 || '-'}`);
    lines.push(`  Pinjam(>=3x): ${pinjam || '-'} | Habis(2x): ${habis || '-'}`);
    lines.push(`  Belum keluar(0x): ${belum || '-'}`);

    // Ringkasan bulan sebelumnya bila tersedia
    const prev = calc.months[1];
    if (prev) {
      const prevTop = prev.mostFrequent
        .slice(0, 8)
        .map((x) => `${x.number}(${x.usedCount}x)`)
        .join(',');
      lines.push(
        `  Arsip ${prev.monthLabel} (${prev.drawCount} hari): Belum=${prev.belumList.length} Sisa1=${prev.sisaList.length} Habis=${prev.habisList.length} Pinjam=${prev.pinjamList.length} | Top: ${prevTop || '-'}`
      );
    }
  }

  // 2. Analitik mendalam: Gabungan 4 Bos, khusus 2D Ekor/Belakang, Twin, Irisan, Digit As/Kop/Kepala/Ekor
  lines.push(`[ANALITIK 2D & DIGIT — ${activeMonthLabel}]`);

  const topCombined2D = sortCountMap(combinedAll2D, 1, 20)
    .map(([num, count]) => `${num}(${count}x: ${(combinedAll2DBreakdown.get(num) ?? []).join('/')})`)
    .join('; ');
  lines.push(`- Gabungan 4 Bos semua posisi 2D (D/T/B) teratas: ${topCombined2D || '-'}`);

  // Irisan 4 Bos
  const hotIn3Plus: string[] = [];
  const hotIn2: string[] = [];
  const belumInAll: string[] = [];
  for (let i = 0; i < 100; i += 1) {
    const num = String(i).padStart(2, '0');
    const hc = hotCountByNumberAcrossBos.get(num) ?? 0;
    if (hc >= 3) hotIn3Plus.push(`${num}(${hc} bos)`);
    else if (hc === 2) hotIn2.push(num);
    if (
      belumSetsAcrossBos.length > 0 &&
      belumSetsAcrossBos.every((s) => s.has(num))
    ) {
      belumInAll.push(num);
    }
  }
  lines.push(
    `- Irisan 4 Bos: Hot(2x+) di 3-4 Bos=[${hotIn3Plus.join(',') || '-'}] | Hot di 2 Bos=[${hotIn2.join(',') || '-'}] | Belum di SEMUA 4 Bos=[${belumInAll.join(',') || '-'}]`
  );

  // Analitik 2D Ekor/Belakang + Twin + Digit satuan (5 pasaran termasuk SGP)
  const marketDefs = [
    { label: 'SDY Pools', cat: 'hk-sgp-sdy', col: 'SDY', inFourBos: true },
    { label: 'SDY Lotto', cat: 'sdy-lotto', col: 'SDY LOTTO', inFourBos: true },
    { label: 'SGP', cat: 'hk-sgp-sdy', col: 'SGP', inFourBos: false },
    { label: 'HK Lotto', cat: 'hk-lotto', col: 'HK LOTTO', inFourBos: true },
    { label: 'HK Pools', cat: 'hk-sgp-sdy', col: 'HK', inFourBos: true },
  ];

  const tailActiveAll = new Map<string, number>();
  const tailArchiveAll = new Map<string, number>();
  const tailActiveLines: string[] = [];
  const twinActiveMap = new Map<string, number>();
  const digitAs = new Array<number>(10).fill(0);
  const digitKop = new Array<number>(10).fill(0);
  const digitKepala = new Array<number>(10).fill(0);
  const digitEkor = new Array<number>(10).fill(0);

  for (const def of marketDefs) {
    const draws = getMarketDraws(payload, def.cat, def.col);
    const tailThisMonth = new Map<string, number>();

    for (const d of draws) {
      tailArchiveAll.set(d.tail2, (tailArchiveAll.get(d.tail2) ?? 0) + 1);
      if (activeMonthKey && d.monthKey === activeMonthKey) {
        tailThisMonth.set(d.tail2, (tailThisMonth.get(d.tail2) ?? 0) + 1);
        tailActiveAll.set(d.tail2, (tailActiveAll.get(d.tail2) ?? 0) + 1);

        if (def.inFourBos) {
          for (const p of d.pairs) {
            if (p[0] === p[1]) {
              twinActiveMap.set(p, (twinActiveMap.get(p) ?? 0) + 1);
            }
          }
          if (d.four.length === 4) {
            digitAs[Number(d.four[0])] += 1;
            digitKop[Number(d.four[1])] += 1;
            digitKepala[Number(d.four[2])] += 1;
            digitEkor[Number(d.four[3])] += 1;
          }
        }
      }
    }

    const repeats = sortCountMap(tailThisMonth, 2, 15)
      .map(([n, c]) => `${n}(${c}x)`)
      .join(',');
    tailActiveLines.push(`${def.label}:${repeats || 'belum ada yg >=2x (semua 1x)'}`);
  }

  const tailCombinedActive = sortCountMap(tailActiveAll, 2, 20)
    .map(([n, c]) => `${n}(${c}x)`)
    .join(',');
  const tailCombinedArchive = sortCountMap(tailArchiveAll, 2, 20)
    .map(([n, c]) => `${n}(${c}x)`)
    .join(',');
  const twinSummary = sortCountMap(twinActiveMap, 1, 10)
    .map(([n, c]) => `${n}(${c}x)`)
    .join(',');

  lines.push(`- 2D Ekor/Belakang >=2x (${activeMonthLabel}, gabungan 5 pasaran): ${tailCombinedActive || '-'}`);
  lines.push(`- 2D Ekor/Belakang >=2x (${activeMonthLabel}, per pasaran): ${tailActiveLines.join(' | ')}`);
  lines.push(`- 2D Ekor/Belakang >=2x (seluruh arsip tersimpan): ${tailCombinedArchive || '-'}`);
  lines.push(`- Angka Twin/Kembar di 4 Bos (${activeMonthLabel}, semua posisi): ${twinSummary || '-'}`);
  lines.push(
    `- Frekuensi digit satuan 0-9 (${activeMonthLabel}, gabungan 4 Bos): As=[${formatDigitRanking(digitAs)}] | Kop=[${formatDigitRanking(digitKop)}] | Kepala=[${formatDigitRanking(digitKepala)}] | Ekor=[${formatDigitRanking(digitEkor)}]`
  );

  // 3. Seluruh riwayat angka resmi yang tersimpan di database
  lines.push('[RIWAYAT LENGKAP KELUARAN RESMI (format DD-MM:HASIL)]');
  lines.push(formatAllMarketRows(payload, 'hk-sgp-sdy', 'SDY', 'SDY POOLS (13.50)'));
  lines.push(formatAllMarketRows(payload, 'sdy-lotto', 'SDY LOTTO', 'SDY LOTTO (13.50)'));
  lines.push(formatAllMarketRows(payload, 'hk-sgp-sdy', 'SGP', 'SGP (17.05)'));
  lines.push(formatAllMarketRows(payload, 'hk-lotto', 'HK LOTTO', 'HK LOTTO (23.00)'));
  lines.push(formatAllMarketRows(payload, 'hk-sgp-sdy', 'HK', 'HK POOLS (23.00)'));
  if (payload.categories['sgp-4d']) {
    lines.push(formatAllMarketRows(payload, 'sgp-4d', 'SGP 4D', 'SGP 4D terbaru', 10));
  }
  if (payload.categories['hk-6d']) {
    lines.push(formatAllMarketRows(payload, 'hk-6d', 'HK 6D', 'HK 6D terbaru', 10));
  }
  if (payload.categories['sdy-6d']) {
    lines.push(formatAllMarketRows(payload, 'sdy-6d', 'SDY 6D', 'SDY 6D terbaru', 10));
  }

  // 4. Prediksi Predix saat ini untuk 4 pasaran & seluruh logika aktif
  try {
    const dataset = buildDatasetFromTabel303(payload);
    lines.push(`[PREDIX ${dataset.monthLabel} — ${PREDIX_ENGINES.length} LOGIKA AKTIF]`);
    const baseConfig = { totalBudgetUnits: 600, stopLossPercent: 30 };
    for (const engine of PREDIX_ENGINES) {
      const res = engine.calculate(dataset, baseConfig);
      const cards = buildBosPredictions({
        logicId: engine.id,
        logicName: engine.name,
        dataset,
        result: res,
      });
      lines.push(`${engine.name}:`);
      for (const c of cards) {
        lines.push(
          `  • ${c.tabLabel}(${c.targetDate} ${c.drawTimeLabel}): 2D=${c.primaryNumbers.join(',')} | 3D=${c.pred3D.join(',')} | 4D=${c.pred4D.join(',')} | Hindari=${c.secondaryNumbers.join(',')}`
        );
      }
    }
  } catch {
    lines.push('[PREDIX] gagal sementara');
  }

  // 5. Output menu GENERATOR (5 Angka Main gabungan HEDGE 100% + crowd100%)
  try {
    const gen = buildGeneratorFromPayload(payload);
    lines.push(`[GENERATOR — 5 ANGKA MAIN (${gen.monthLabel}, gabungan HEDGE 100% + crowd100%)]`);
    for (const m of gen.markets) {
      lines.push(
        `- ${m.tabLabel} (${m.targetDate} ${m.drawTimeLabel}): 5 Angka Main=${m.mainDigitsSorted.join(' ')} (${m.mainDigitsCode}) | Irisan H+C=${m.overlapDigits.join(',') || '-'}`
      );
    }
  } catch {
    // Abaikan jika gagal hitung sementara
  }

  return lines.join('\n');
}
