import type { CategoryData } from '../types';

/**
 * Seed riwayat SDY LOTTO (Desember 2026 lengkap, 01–23 Des 2026).
 * Sumber live terbaru: https://lotto.pink/ (autosdylotto.php -> 23-12-2026: 6862).
 * Sumber arsip harian yang sama persis: https://gglive.site/ (Prize 1).
 * Hanya dipakai jika data/results.json dari GitHub belum berisi 'sdy-lotto'.
 */
export const SDY_LOTTO_FALLBACK_SOURCE = 'https://lotto.pink/';

export const SDY_LOTTO_FALLBACK_CATEGORY: CategoryData = {
  label: 'SDY LOTTO',
  columns: ['Tanggal', 'SDY LOTTO'],
  rows: [
    { Tanggal: '23-12-2026', 'SDY LOTTO': '6862' },
    { Tanggal: '22-12-2026', 'SDY LOTTO': '1088' },
    { Tanggal: '21-12-2026', 'SDY LOTTO': '9878' },
    { Tanggal: '20-12-2026', 'SDY LOTTO': '5526' },
    { Tanggal: '19-12-2026', 'SDY LOTTO': '1176' },
    { Tanggal: '18-12-2026', 'SDY LOTTO': '8738' },
    { Tanggal: '17-12-2026', 'SDY LOTTO': '7296' },
    { Tanggal: '16-12-2026', 'SDY LOTTO': '9760' },
    { Tanggal: '15-12-2026', 'SDY LOTTO': '3815' },
    { Tanggal: '14-12-2026', 'SDY LOTTO': '8164' },
    { Tanggal: '13-12-2026', 'SDY LOTTO': '8380' },
    { Tanggal: '12-12-2026', 'SDY LOTTO': '2454' },
    { Tanggal: '11-12-2026', 'SDY LOTTO': '4316' },
    { Tanggal: '10-12-2026', 'SDY LOTTO': '1991' },
    { Tanggal: '09-12-2026', 'SDY LOTTO': '8756' },
    { Tanggal: '08-12-2026', 'SDY LOTTO': '1339' },
    { Tanggal: '07-12-2026', 'SDY LOTTO': '3779' },
    { Tanggal: '06-12-2026', 'SDY LOTTO': '2273' },
    { Tanggal: '05-12-2026', 'SDY LOTTO': '9727' },
    { Tanggal: '04-12-2026', 'SDY LOTTO': '0172' },
    { Tanggal: '03-12-2026', 'SDY LOTTO': '6689' },
    { Tanggal: '02-12-2026', 'SDY LOTTO': '5205' },
    { Tanggal: '01-12-2026', 'SDY LOTTO': '7485' },
  ],
};
