import JSZip from 'jszip';
import { SDY_LOTTO_FALLBACK_CATEGORY } from '../data/sdyLottoSeed';
import type { CategoryData, RepoFile, ResultsPayload } from '../types';

const PENDING_VALUES = new Set(['', '-', '–', '—', 'n/a', 'null', 'none', 'pending']);

export function isPendingValue(value: string | undefined | null): boolean {
  if (value == null) return true;
  return PENDING_VALUES.has(value.trim().toLowerCase());
}

/**
 * Pastikan kategori 'sdy-lotto' selalu tersedia lengkap di UI meski GitHub
 * results.json belum berisi 'sdy-lotto' atau baru punya sebagian tanggal.
 * Nilai live non-kosong dari results.json selalu diprioritaskan tanpa ditimpa.
 */
export function ensureSdyLottoCategory(payload: ResultsPayload): ResultsPayload {
  const existing = payload.categories['sdy-lotto'];
  let nextSdyLotto: CategoryData;

  if (!existing || !Array.isArray(existing.rows) || existing.rows.length === 0) {
    nextSdyLotto = SDY_LOTTO_FALLBACK_CATEGORY;
  } else {
    const dateCol = existing.columns[0] ?? 'Tanggal';
    const valCol = existing.columns[1] ?? 'SDY LOTTO';
    const byDate = new Map<string, Record<string, string>>();
    for (const row of existing.rows) {
      const d = (row[dateCol] ?? row.Tanggal ?? '').trim();
      if (d) byDate.set(d, { ...row });
    }
    let changed = false;
    for (const seedRow of SDY_LOTTO_FALLBACK_CATEGORY.rows) {
      const d = seedRow.Tanggal.trim();
      const seedVal = seedRow['SDY LOTTO'];
      const current = byDate.get(d);
      if (!current) {
        byDate.set(d, { [dateCol]: d, [valCol]: seedVal });
        changed = true;
      } else if (isPendingValue(current[valCol]) && !isPendingValue(seedVal)) {
        current[valCol] = seedVal;
        changed = true;
      }
    }
    if (!changed) {
      return payload;
    }
    const mergedRows = Array.from(byDate.values()).sort(
      (a, b) =>
        parseDateSortKey(b[dateCol] ?? b.Tanggal ?? '') -
        parseDateSortKey(a[dateCol] ?? a.Tanggal ?? '')
    );
    nextSdyLotto = {
      ...existing,
      label: existing.label || 'SDY LOTTO',
      columns: existing.columns.length >= 2 ? existing.columns : ['Tanggal', 'SDY LOTTO'],
      rows: mergedRows,
    };
  }

  const categories = {
    ...payload.categories,
    'sdy-lotto': nextSdyLotto,
  };
  return {
    ...payload,
    categories,
    total_categories: Object.keys(categories).length,
    total_rows: Object.values(categories).reduce((sum, cat) => sum + cat.rows.length, 0),
  };
}

export interface LiveOverlayPayload {
  fetched_at_wib: string;
  sources?: string[];
  categories: Record<string, CategoryData>;
}

/**
 * Menggabungkan hasil live dari /api/live-results (lotto.pink, tabelboijihengheng,
 * gglive.site, rankcrack HK Lotto) di atas data GitHub results.json agar angka
 * keluaran terbaru langsung muncul dalam hitungan detik tanpa menunggu antrean cron.
 */
export function mergeLiveOverlay(
  base: ResultsPayload,
  overlay: LiveOverlayPayload
): ResultsPayload {
  if (!overlay || !overlay.categories || Object.keys(overlay.categories).length === 0) {
    return base;
  }

  let anyChanged = false;
  const nextCategories: Record<string, CategoryData> = { ...base.categories };

  for (const [catKey, incoming] of Object.entries(overlay.categories)) {
    if (!incoming || !Array.isArray(incoming.rows) || incoming.rows.length === 0) {
      continue;
    }

    const existing = nextCategories[catKey];
    if (!existing || !Array.isArray(existing.rows) || existing.rows.length === 0) {
      nextCategories[catKey] = {
        label: incoming.label,
        columns: incoming.columns,
        rows: incoming.rows
          .slice()
          .sort(
            (a, b) =>
              parseDateSortKey(b[incoming.columns[0] ?? 'Tanggal'] ?? '') -
              parseDateSortKey(a[incoming.columns[0] ?? 'Tanggal'] ?? '')
          ),
      };
      anyChanged = true;
      continue;
    }

    const dateCol = existing.columns[0] ?? 'Tanggal';
    const combinedCols = [...existing.columns];
    for (const c of incoming.columns) {
      if (!combinedCols.includes(c)) combinedCols.push(c);
    }

    const byDate = new Map<string, Record<string, string>>();
    for (const row of existing.rows) {
      const d = (row[dateCol] ?? row.Tanggal ?? '').trim();
      if (d) byDate.set(d, { ...row });
    }

    let catChanged = false;
    const inDateCol = incoming.columns[0] ?? 'Tanggal';
    for (const inRow of incoming.rows) {
      const d = (inRow[inDateCol] ?? inRow.Tanggal ?? '').trim();
      if (!d) continue;
      const cur = byDate.get(d);
      if (!cur) {
        const entry: Record<string, string> = {};
        for (const col of combinedCols) {
          entry[col] = col === dateCol ? d : (inRow[col] ?? '-');
        }
        byDate.set(d, entry);
        catChanged = true;
      } else {
        for (const col of combinedCols.slice(1)) {
          const nextVal = (inRow[col] ?? '').trim();
          const curVal = (cur[col] ?? '').trim();
          if (isPendingValue(curVal) && !isPendingValue(nextVal)) {
            cur[col] = nextVal;
            catChanged = true;
          }
        }
      }
    }

    if (catChanged) {
      nextCategories[catKey] = {
        ...existing,
        columns: combinedCols,
        rows: Array.from(byDate.values()).sort(
          (a, b) =>
            parseDateSortKey(b[dateCol] ?? b.Tanggal ?? '') -
            parseDateSortKey(a[dateCol] ?? a.Tanggal ?? '')
        ),
      };
      anyChanged = true;
    }
  }

  if (!anyChanged) {
    return base;
  }

  return {
    ...base,
    last_updated: overlay.fetched_at_wib || base.last_updated,
    categories: nextCategories,
    total_categories: Object.keys(nextCategories).length,
    total_rows: Object.values(nextCategories).reduce((sum, cat) => sum + cat.rows.length, 0),
  };
}

export async function fetchLiveResultsFromApi(): Promise<LiveOverlayPayload | null> {
  try {
    const resp = await fetch(`/api/live-results?_=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as LiveOverlayPayload;
    if (!data || typeof data !== 'object' || !data.categories) return null;
    return data;
  } catch {
    return null;
  }
}

export function parseDateSortKey(dateStr: string): number {
  const trimmed = dateStr.trim();
  const dmy = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    return Number(y) * 10000 + Number(m) * 100 + Number(d);
  }
  const ymd = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymd) {
    const [, y, m, d] = ymd;
    return Number(y) * 10000 + Number(m) * 100 + Number(d);
  }
  return 0;
}

export function countPayloadStats(payload: ResultsPayload): {
  categoryCount: number;
  rowCount: number;
  pendingCellCount: number;
  officialCellCount: number;
} {
  const categories = Object.values(payload.categories);
  let rowCount = 0;
  let pendingCellCount = 0;
  let officialCellCount = 0;

  for (const cat of categories) {
    rowCount += cat.rows.length;
    const valueColumns = cat.columns.slice(1);
    for (const row of cat.rows) {
      for (const col of valueColumns) {
        if (isPendingValue(row[col])) {
          pendingCellCount += 1;
        } else {
          officialCellCount += 1;
        }
      }
    }
  }

  return {
    categoryCount: categories.length,
    rowCount,
    pendingCellCount,
    officialCellCount,
  };
}

export function validateResultsPayload(raw: unknown): ResultsPayload {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Format JSON harus berupa objek utama yang berisi properti "categories".');
  }

  const obj = raw as Record<string, unknown>;
  if (!obj.categories || typeof obj.categories !== 'object' || Array.isArray(obj.categories)) {
    throw new Error('Properti "categories" tidak ditemukan atau bukan objek yang valid.');
  }

  const rawCategories = obj.categories as Record<string, unknown>;
  const entries = Object.entries(rawCategories);
  if (entries.length === 0) {
    throw new Error('Objek "categories" kosong; tidak ada tabel data untuk ditampilkan.');
  }

  const validatedCategories: Record<string, CategoryData> = {};
  for (const [key, value] of entries) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error(`Kategori "${key}" memiliki struktur yang tidak valid.`);
    }
    const cat = value as Record<string, unknown>;
    const columns = Array.isArray(cat.columns)
      ? cat.columns.map((c) => String(c))
      : [];
    const rows = Array.isArray(cat.rows)
      ? cat.rows
          .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
          .map((r) => {
            const normalized: Record<string, string> = {};
            for (const [colKey, colVal] of Object.entries(r)) {
              normalized[colKey] = colVal == null ? '-' : String(colVal);
            }
            return normalized;
          })
      : [];

    if (columns.length < 2 && rows.length > 0) {
      const inferredCols = Object.keys(rows[0]);
      validatedCategories[key] = {
        label: typeof cat.label === 'string' && cat.label.trim() ? cat.label : key.toUpperCase(),
        columns: inferredCols,
        rows,
      };
    } else {
      validatedCategories[key] = {
        label: typeof cat.label === 'string' && cat.label.trim() ? cat.label : key.toUpperCase(),
        columns,
        rows,
      };
    }
  }

  const lastUpdated =
    typeof obj.last_updated === 'string' && obj.last_updated.trim()
      ? obj.last_updated.trim()
      : 'Tidak tercatat';

  return {
    source: typeof obj.source === 'string' ? obj.source : 'https://tabel303.com/',
    timezone: typeof obj.timezone === 'string' ? obj.timezone : 'Asia/Jakarta',
    last_updated: lastUpdated,
    last_updated_iso:
      typeof obj.last_updated_iso === 'string' ? obj.last_updated_iso : undefined,
    total_categories: Object.keys(validatedCategories).length,
    total_rows: Object.values(validatedCategories).reduce((acc, c) => acc + c.rows.length, 0),
    categories: validatedCategories,
  };
}

function escapeCsvCell(value: string): string {
  const safe = value.replace(/\r?\n/g, ' ');
  if (/[",]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCategoryCsv(
  category: CategoryData,
  rows: CategoryData['rows'],
  lastUpdated: string
): string {
  const header = [...category.columns, 'last_updated_wib'].map(escapeCsvCell).join(',');
  const body = rows.map((row) =>
    [...category.columns.map((col) => row[col] ?? '-'), lastUpdated]
      .map(escapeCsvCell)
      .join(',')
  );
  return [header, ...body].join('\n');
}

export function buildAllCategoriesCsv(payload: ResultsPayload): string {
  const header = [
    'kategori_id',
    'kategori_nama',
    'tanggal',
    'pasaran',
    'hasil',
    'last_updated_wib',
  ].join(',');
  const lines: string[] = [header];

  for (const [catKey, cat] of Object.entries(payload.categories)) {
    const dateCol = cat.columns[0];
    if (!dateCol) continue;
    for (const row of cat.rows) {
      const tanggal = row[dateCol] ?? '';
      for (const pasaran of cat.columns.slice(1)) {
        lines.push(
          [
            catKey,
            cat.label,
            tanggal,
            pasaran,
            row[pasaran] ?? '-',
            payload.last_updated,
          ]
            .map(escapeCsvCell)
            .join(',')
        );
      }
    }
  }
  return lines.join('\n');
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8'
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadRepoZip(files: RepoFile[]): Promise<void> {
  const zip = new JSZip();
  for (const file of files) {
    zip.file(file.path, file.content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'tabel303-github-actions-bot.zip';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Mengonversi URL raw.githubusercontent.com menjadi endpoint GitHub Contents API
 * ketika token repository Private diberikan agar permintaan CORS bekerja mulus.
 */
function resolveFetchTarget(
  inputUrl: string,
  token?: string
): { url: string; headers: Record<string, string> } {
  const cleanUrl = inputUrl.trim();
  const cleanToken = token?.trim() ?? '';

  if (!/^https?:\/\//i.test(cleanUrl)) {
    throw new Error('URL harus diawali dengan https:// atau http://.');
  }

  const headers: Record<string, string> = {};
  const cacheBuster = `_=${Date.now()}`;
  const rawMatch = cleanUrl.match(
    /^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+?)(?:\?.*)?$/
  );

  if (rawMatch) {
    const [, owner, repo, branch, filePath] = rawMatch;
    if (cleanToken) {
      const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}?ref=${encodeURIComponent(branch)}&${cacheBuster}`;
      return {
        url: apiUrl,
        headers: {
          Accept: 'application/vnd.github.raw+json',
          Authorization: `Bearer ${cleanToken}`,
        },
      };
    }
    const rawBase = cleanUrl.split('?')[0];
    return { url: `${rawBase}?${cacheBuster}`, headers: {} };
  }

  if (cleanToken) {
    headers.Authorization = `Bearer ${cleanToken}`;
    if (cleanUrl.includes('api.github.com/repos/')) {
      headers.Accept = 'application/vnd.github.raw+json';
    }
  }

  const sep = cleanUrl.includes('?') ? '&' : '?';
  return { url: `${cleanUrl}${sep}${cacheBuster}`, headers };
}

export async function fetchResultsFromUrl(
  inputUrl: string,
  token?: string
): Promise<ResultsPayload> {
  const { url, headers } = resolveFetchTarget(inputUrl, token);
  let response = await fetch(url, {
    method: 'GET',
    headers,
    cache: 'no-store',
  });

  // Fallback jika raw CDN gagal sementara pada repo publik
  const rawMatch = inputUrl
    .trim()
    .match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+?)(?:\?.*)?$/);
  if (!response.ok && !token?.trim() && rawMatch) {
    const [, owner, repo, branch, filePath] = rawMatch;
    response = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}?ref=${encodeURIComponent(branch)}&_=${Date.now()}`,
      {
        method: 'GET',
        headers: { Accept: 'application/vnd.github.raw+json' },
        cache: 'no-store',
      }
    );
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        `Akses ditolak (HTTP ${response.status}). Jika repository bersifat Private, isi GitHub Token dengan izin Contents: Read-only.`
      );
    }
    if (response.status === 404) {
      if (!token?.trim() && inputUrl.includes('raw.githubusercontent.com')) {
        throw new Error(
          'Akses repo Private memerlukan Token (GitHub mengembalikan HTTP 404 tanpa token untuk repo Private). Klik tombol "Token Private" lalu masukkan Fine-grained Token dengan izin Contents: Read-only.'
        );
      }
      throw new Error(
        'File tidak ditemukan (HTTP 404). Periksa kembali URL raw GitHub, branch, path data/results.json, atau pastikan Token memiliki izin Contents: Read-only pada repo tersebut.'
      );
    }
    throw new Error(`Gagal memuat data dari URL (HTTP ${response.status}).`);
  }

  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    throw new Error('Respons server bukan JSON yang valid.');
  }

  return validateResultsPayload(parsed);
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Lanjut ke fallback textarea
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand('copy');
  textarea.remove();
  return ok;
}
