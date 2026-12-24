import { buildBosPredictions } from '../engines/bosPredictionBuilder';
import { buildDatasetFromTabel303 } from '../engines/datasetAdapter';
import { PREDIX_ENGINES } from '../engines/logicRegistry';
import type { NavSection, ResultsPayload } from '../types';
import { BOS_LIST, calculateBosQuotas } from './gaskanUtils';

const NAV_LABELS: Record<NavSection, string> = {
  panel: 'Panel Data',
  gaskan: 'Gaskan',
  predix: 'Predix',
  racik: 'Racik',
  'erek-erek': 'Erek-Erek',
  'alur-logika': 'Alur Logika',
  android: 'Aplikasi Android',
  files: 'File Bot',
  architecture: 'Arsitektur',
  guide: 'Panduan Setup',
};

function formatMarketRows(
  payload: ResultsPayload,
  catKey: string,
  colName: string,
  label: string,
  limit = 16
): string {
  const cat = payload.categories[catKey];
  if (!cat) return `- ${label}: data tidak tersedia`;
  const dateCol = cat.columns[0] ?? 'Tanggal';
  const rows = cat.rows.slice(0, limit);
  const formatted = rows
    .map((r) => `${r[dateCol] ?? '-'}:${r[colName] ?? '-'}`)
    .join(' | ');
  return `- ${label} (${cat.rows.length} hari total): ${formatted}`;
}

/**
 * Menyusun ringkasan padat seluruh data live di web PANEL1302 agar Asisten AI
 * dapat membaca Panel Data, Gaskan, dan Predix secara akurat pada setiap pertanyaan.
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

  lines.push(`Menu aktif saat ini: ${NAV_LABELS[activeNav] ?? activeNav}`);
  lines.push(`Waktu sekarang (WIB): ${wibNow} WIB`);
  lines.push(`Update data terakhir: ${payload.last_updated}`);
  lines.push('');

  // 1. Data keluaran terbaru 5 pasaran Panel Data
  lines.push('[PANEL DATA — RIWAYAT TERBARU]');
  lines.push(formatMarketRows(payload, 'hk-sgp-sdy', 'SDY', 'SDY POOLS (13.50 WIB, lotto.pink)'));
  lines.push(formatMarketRows(payload, 'sdy-lotto', 'SDY LOTTO', 'SDY LOTTO (13.50 WIB, lotto.pink & arsip gglive.site)', 23));
  lines.push(formatMarketRows(payload, 'hk-sgp-sdy', 'SGP', 'SGP (17.05–17.45 WIB, Sen/Rab/Kam/Sab/Min)'));
  lines.push(formatMarketRows(payload, 'hk-lotto', 'HK LOTTO', 'HK LOTTO (23.00 WIB)'));
  lines.push(formatMarketRows(payload, 'hk-sgp-sdy', 'HK', 'HK POOLS (23.00 WIB)'));
  if (payload.categories['hk-6d']) {
    lines.push(formatMarketRows(payload, 'hk-6d', 'HK 6D', 'HK 6D', 8));
  }
  lines.push('');

  // 2. Ringkasan Kuota Gaskan bulan aktif
  lines.push('[GASKAN — RINGKASAN KUOTA BULAN AKTIF]');
  for (const bosCfg of BOS_LIST) {
    try {
      const calc = calculateBosQuotas(payload, bosCfg);
      const m = calc.months[0];
      if (!m) continue;
      const hot = m.mostFrequent
        .filter((x) => x.usedCount >= 2)
        .slice(0, 8)
        .map((x) => `${x.number}(${x.usedCount}x)`)
        .join(', ');
      const belumSample = m.belumList
        .slice(0, 12)
        .map((x) => x.number)
        .join(', ');
      lines.push(
        `- ${bosCfg.name} [${m.monthLabel}, ${m.drawCount} hari, ${m.firstDate ?? '-'} s.d. ${m.lastDate ?? '-'}]: ` +
          `Belum=${m.belumList.length}, Sisa1=${m.sisaList.length}, Habis=${m.habisList.length}, Pinjam=${m.pinjamList.length}` +
          ` | Hot: ${hot || '-'} | Contoh Belum: ${belumSample || '-'}`
      );
    } catch {
      // Lewati jika gagal hitung untuk satu bos
    }
  }
  lines.push('');

  // 3. Prediksi Predix saat ini untuk 4 pasaran & 3 logika aktif
  try {
    const dataset = buildDatasetFromTabel303(payload);
    lines.push(`[PREDIX — 4 PASARAN (${dataset.monthLabel})]`);
    const baseConfig = { totalBudgetUnits: 600, stopLossPercent: 30 };
    for (const engine of PREDIX_ENGINES) {
      const res = engine.calculate(dataset, baseConfig);
      const cards = buildBosPredictions({
        logicId: engine.id,
        logicName: engine.name,
        dataset,
        result: res,
      });
      lines.push(`Logika: ${engine.name}`);
      for (const c of cards) {
        lines.push(
          `  • ${c.title} (${c.targetDate} ${c.drawTimeLabel}, ${c.statusLabel}, terakhir: ${c.latestDrawRaw ?? '-'}): ` +
            `2D Utama=[${c.primaryNumbers.join(', ')}], 3D=[${c.pred3D.join(', ')}], 4D=[${c.pred4D.join(', ')}], ` +
            `${c.secondaryLabel}=[${c.secondaryNumbers.join(', ')}]`
        );
      }
    }
  } catch {
    lines.push('[PREDIX] Gagal membangun ringkasan prediksi sementara.');
  }

  return lines.join('\n');
}
