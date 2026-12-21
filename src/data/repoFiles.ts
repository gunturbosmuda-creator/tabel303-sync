import scraperPy from '@/scraper.py?raw';
import requirementsTxt from '@/requirements.txt?raw';
import workflowYml from '@/.github/workflows/run-bot.yml?raw';
import resultsJson from '@/data/results.json?raw';
import resultsCsv from '@/data/results.csv?raw';
import panelPromptMd from '@/ai_studio_panel_prompt.md?raw';
import readmeMd from '@/README.md?raw';
import type { RepoFile, ResultsPayload } from '../types';

export const DEFAULT_RESULTS_PAYLOAD: ResultsPayload = JSON.parse(
  resultsJson
) as ResultsPayload;

export const REPO_FILES: RepoFile[] = [
  {
    path: 'scraper.py',
    fileName: 'scraper.py',
    description:
      'Script Python 3.11+ utama untuk mengambil tabel Alpine.js dari tabel303.com, fallback Playwright, deduplikasi tanggal, stempel waktu WIB, dan sinkronisasi opsional Google Sheets.',
    language: 'python',
    content: scraperPy,
  },
  {
    path: 'requirements.txt',
    fileName: 'requirements.txt',
    description:
      'Daftar dependency Python dengan versi stabil untuk scraping, zona waktu Asia/Jakarta, Playwright fallback, dan integrasi Google Sheets.',
    language: 'text',
    content: requirementsTxt,
  },
  {
    path: '.github/workflows/run-bot.yml',
    fileName: 'run-bot.yml',
    description:
      'Workflow GitHub Actions terjadwal otomatis di cloud pukul 00.00–05.30 WIB (17.02–22.30 UTC, laptop mati tetap jalan), mendukung manual trigger workflow_dispatch, instalasi Playwright kondisional, dan commit otomatis bila ada perubahan data.',
    language: 'yaml',
    content: workflowYml,
  },
  {
    path: 'data/results.json',
    fileName: 'results.json',
    description:
      'Arsip JSON utama hasil pengambilan nyata dari https://tabel303.com/ (5 kategori, 150 baris awal) lengkap dengan metadata last_updated WIB.',
    language: 'json',
    content: resultsJson,
  },
  {
    path: 'data/results.csv',
    fileName: 'results.csv',
    description:
      'Versi CSV ternormalisasi (270 baris) yang siap langsung dibuka di Microsoft Excel, Google Sheets, atau alat analisis data.',
    language: 'csv',
    content: resultsCsv,
  },
  {
    path: 'data/.gitkeep',
    fileName: '.gitkeep',
    description:
      'File penanda agar direktori data/ tetap terbaca dan terstruktur rapi di dalam repository Git.',
    language: 'text',
    content: '',
  },
  {
    path: 'ai_studio_panel_prompt.md',
    fileName: 'ai_studio_panel_prompt.md',
    description:
      'Prompt siap salin beserta spesifikasi teknis panel pembaca results.json untuk Google AI Studio Build, termasuk panduan akses repository Private.',
    language: 'markdown',
    content: panelPromptMd,
  },
  {
    path: 'README.md',
    fileName: 'README.md',
    description:
      'Panduan ringkas setup repository GitHub, konfigurasi izin workflow, aktivasi fallback Playwright, dan opsi Secrets Google Sheets.',
    language: 'markdown',
    content: readmeMd,
  },
];
