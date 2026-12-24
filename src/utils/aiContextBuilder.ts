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
  limit = 10
): string {
  const cat = payload.categories[catKey];
  if (!cat) return `- ${label}: tidak tersedia`;
  const dateCol = cat.columns[0] ?? 'Tanggal';
  const rows = cat.rows.slice(0, limit);
  const formatted = rows
    .map((r, idx) => {
      const rawDate = (r[dateCol] ?? '-').trim();
      const shortDate = idx === 0 ? rawDate : rawDate.replace(/^(\d{2}-\d{2})-\d{4}$/, '$1');
      return `${shortDate}:${r[colName] ?? '-'}`;
    })
    .join(',');
  return `- ${label}: ${formatted}`;
}

/**
 * Menyusun ringkasan padat seluruh data live di web PANEL1302 agar Asisten AI
 * dapat membaca Panel Data, Gaskan, dan Predix secara akurat & cepat.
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

  lines.push(`Menu: ${NAV_LABELS[activeNav] ?? activeNav} | Jam: ${wibNow} WIB | Update: ${payload.last_updated}`);

  // 1. Data keluaran terbaru 5 pasaran Panel Data
  lines.push('[DATA TERBARU]');
  lines.push(formatMarketRows(payload, 'hk-sgp-sdy', 'SDY', 'SDY POOLS (13.50)', 10));
  lines.push(formatMarketRows(payload, 'sdy-lotto', 'SDY LOTTO', 'SDY LOTTO (13.50)', 14));
  lines.push(formatMarketRows(payload, 'hk-sgp-sdy', 'SGP', 'SGP (17.05)', 10));
  lines.push(formatMarketRows(payload, 'hk-lotto', 'HK LOTTO', 'HK LOTTO (23.00)', 10));
  lines.push(formatMarketRows(payload, 'hk-sgp-sdy', 'HK', 'HK POOLS (23.00)', 10));

  // 2. Ringkasan Kuota Gaskan bulan aktif
  lines.push('[GASKAN]');
  for (const bosCfg of BOS_LIST) {
    try {
      const calc = calculateBosQuotas(payload, bosCfg);
      const m = calc.months[0];
      if (!m) continue;
      const hot = m.mostFrequent
        .filter((x) => x.usedCount >= 2)
        .slice(0, 6)
        .map((x) => `${x.number}(${x.usedCount}x)`)
        .join(',');
      const belum = m.belumList.slice(0, 8).map((x) => x.number).join(',');
      lines.push(
        `- ${bosCfg.name} (${m.drawCount}h): Belum=${m.belumList.length} Sisa=${m.sisaList.length} Habis=${m.habisList.length} Pinjam=${m.pinjamList.length} | Hot:${hot || '-'} | Belum:${belum || '-'}`
      );
    } catch {
      // Lewati jika gagal hitung untuk satu bos
    }
  }

  // 3. Prediksi Predix saat ini untuk 4 pasaran & seluruh logika aktif
  try {
    const dataset = buildDatasetFromTabel303(payload);
    lines.push(`[PREDIX ${dataset.monthLabel}]`);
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

  return lines.join('\n');
}
