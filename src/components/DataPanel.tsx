import { useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  Check,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type { DataSourceOrigin, ResultsPayload } from '../types';
import {
  buildAllCategoriesCsv,
  buildCategoryCsv,
  copyToClipboard,
  countPayloadStats,
  downloadTextFile,
  fetchResultsFromUrl,
  isPendingValue,
  parseDateSortKey,
  validateResultsPayload,
} from '../utils/dataUtils';

interface DataPanelProps {
  payload: ResultsPayload;
  sourceOrigin: DataSourceOrigin;
  savedUrl: string;
  savedToken: string;
  onUpdatePayload: (next: ResultsPayload, origin: DataSourceOrigin) => void;
  onSaveConnection: (url: string, token: string) => void;
  onResetSnapshot: () => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

const ORIGIN_LABEL: Record<DataSourceOrigin, string> = {
  snapshot: 'Snapshot awal tabel303.com',
  github: 'GitHub Raw / API',
  upload: 'Berkas JSON lokal',
  paste: 'Tempel JSON manual',
};

export function DataPanel({
  payload,
  sourceOrigin,
  savedUrl,
  savedToken,
  onUpdatePayload,
  onSaveConnection,
  onResetSnapshot,
  onNotify,
}: DataPanelProps) {
  const categoryKeys = useMemo(
    () => Object.keys(payload.categories),
    [payload.categories]
  );

  const [activeKey, setActiveKey] = useState<string>(
    categoryKeys[0] ?? 'hk-sgp-sdy'
  );
  const resolvedKey = categoryKeys.includes(activeKey)
    ? activeKey
    : (categoryKeys[0] ?? '');

  const [searchQuery, setSearchQuery] = useState('');
  const [onlyPending, setOnlyPending] = useState(false);
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  const [urlInput, setUrlInput] = useState(savedUrl);
  const [tokenInput, setTokenInput] = useState(savedToken);
  const [showTokenField, setShowTokenField] = useState(Boolean(savedToken));

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedCsv, setCopiedCsv] = useState(false);

  const [isPasteOpen, setIsPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const stats = useMemo(() => countPayloadStats(payload), [payload]);
  const activeCategory = payload.categories[resolvedKey];

  const filteredRows = useMemo(() => {
    if (!activeCategory) return [];
    const dateCol = activeCategory.columns[0];
    const query = searchQuery.trim().toLowerCase();

    const matched = activeCategory.rows.filter((row) => {
      if (onlyPending) {
        const hasPending = activeCategory.columns
          .slice(1)
          .some((col) => isPendingValue(row[col]));
        if (!hasPending) return false;
      }

      if (!query) return true;
      return activeCategory.columns.some((col) =>
        (row[col] ?? '').toLowerCase().includes(query)
      );
    });

    return [...matched].sort((a, b) => {
      const ka = parseDateSortKey(a[dateCol] ?? '');
      const kb = parseDateSortKey(b[dateCol] ?? '');
      return sortOrder === 'desc' ? kb - ka : ka - kb;
    });
  }, [activeCategory, onlyPending, searchQuery, sortOrder]);

  const activePendingCount = useMemo(() => {
    if (!activeCategory) return 0;
    let count = 0;
    for (const row of activeCategory.rows) {
      for (const col of activeCategory.columns.slice(1)) {
        if (isPendingValue(row[col])) count += 1;
      }
    }
    return count;
  }, [activeCategory]);

  async function handleFetchUrl(e: React.FormEvent) {
    e.preventDefault();
    if (!urlInput.trim()) {
      setErrorMsg('Masukkan URL raw GitHub terlebih dahulu.');
      return;
    }
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const nextPayload = await fetchResultsFromUrl(urlInput, tokenInput);
      onSaveConnection(urlInput.trim(), tokenInput.trim());
      onUpdatePayload(nextPayload, 'github');
      const nextKeys = Object.keys(nextPayload.categories);
      if (nextKeys.length > 0 && !nextKeys.includes(resolvedKey)) {
        setActiveKey(nextKeys[0]);
      }
      onNotify(
        `Berhasil memuat ${nextPayload.total_rows ?? 0} baris dari GitHub.`
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Gagal memuat data dari URL.';
      setErrorMsg(message);
      onNotify(message, 'error');
    } finally {
      setIsLoading(false);
    }
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result ?? ''));
        const validated = validateResultsPayload(parsed);
        onUpdatePayload(validated, 'upload');
        onNotify(`Berhasil membaca file ${file.name}.`);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Isi file JSON tidak dapat dibaca.';
        setErrorMsg(msg);
        onNotify(msg, 'error');
      }
    };
    reader.onerror = () => {
      setErrorMsg('Terjadi kesalahan saat membaca file lokal.');
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  }

  function handleApplyPaste() {
    setPasteError(null);
    try {
      const parsed = JSON.parse(pasteText);
      const validated = validateResultsPayload(parsed);
      onUpdatePayload(validated, 'paste');
      setIsPasteOpen(false);
      setPasteText('');
      onNotify('Data JSON berhasil dimuat ke panel.');
    } catch (err) {
      setPasteError(
        err instanceof Error
          ? err.message
          : 'Teks bukan format JSON results.json yang valid.'
      );
    }
  }

  async function handleCopyCsv() {
    if (!activeCategory) return;
    const csv = buildCategoryCsv(
      activeCategory,
      filteredRows,
      payload.last_updated
    );
    const ok = await copyToClipboard(csv);
    if (ok) {
      setCopiedCsv(true);
      onNotify(`CSV ${activeCategory.label} disalin (${filteredRows.length} baris).`);
      window.setTimeout(() => setCopiedCsv(false), 1800);
    } else {
      onNotify('Gagal menyalin CSV ke clipboard.', 'error');
    }
  }

  function handleDownloadCategoryCsv() {
    if (!activeCategory) return;
    const csv = buildCategoryCsv(
      activeCategory,
      filteredRows,
      payload.last_updated
    );
    downloadTextFile(
      `tabel303-${resolvedKey}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
    onNotify(`Mengunduh tabel303-${resolvedKey}.csv.`);
  }

  function handleDownloadAllCsv() {
    const csv = buildAllCategoriesCsv(payload);
    downloadTextFile('results.csv', csv, 'text/csv;charset=utf-8');
    onNotify('Mengunduh CSV lengkap semua kategori (results.csv).');
  }

  return (
    <div className="space-y-6">
      {/* Intro Heading + Clean Metadata */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl [text-wrap:balance]">
            Panel Data Hasil Tabel303
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#475569]">
            <span>Sumber aktif: {ORIGIN_LABEL[sourceOrigin]}</span>
            <span aria-hidden="true">·</span>
            <a
              href={payload.source}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[#0F766E] hover:underline"
            >
              {payload.source}
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
            <span aria-hidden="true">·</span>
            <span>Jadwal cloud otomatis 00.00–05.30 WIB (laptop mati tetap jalan)</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadAllCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] transition-colors hover:bg-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Unduh Semua CSV
          </button>
        </div>
      </div>

      {/* Summary Strip (Single Elevation, Hairline Dividers) */}
      <div className="grid grid-cols-2 divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0] bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="px-5 py-4">
          <div className="text-xs text-[#64748B]">Terakhir diperbarui</div>
          <div className="mt-1 font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
            {payload.last_updated}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-[#64748B]">Total baris tersimpan</div>
          <div className="mt-1 font-mono text-lg font-semibold text-[#0F172A] tabular-nums">
            {stats.rowCount}
            <span className="ml-1.5 font-sans text-xs font-normal text-[#64748B]">
              dari {stats.categoryCount} kategori
            </span>
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-[#64748B]">Hasil resmi terisi</div>
          <div className="mt-1 font-mono text-lg font-semibold text-[#0F766E] tabular-nums">
            {stats.officialCellCount}
            <span className="ml-1.5 font-sans text-xs font-normal text-[#64748B]">
              angka
            </span>
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-[#64748B]">Menunggu hasil (-)</div>
          <div className="mt-1 font-mono text-lg font-semibold text-[#B45309] tabular-nums">
            {stats.pendingCellCount}
            <span className="ml-1.5 font-sans text-xs font-normal text-[#64748B]">
              sel kosong
            </span>
          </div>
        </div>
      </div>

      {/* Data Source Connection Bar */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-4">
        <form
          onSubmit={handleFetchUrl}
          className="flex flex-col gap-3 lg:flex-row lg:items-center"
        >
          <div className="relative min-w-0 flex-1">
            <label htmlFor="github-json-url" className="sr-only">
              URL Raw GitHub results.json
            </label>
            <input
              id="github-json-url"
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://raw.githubusercontent.com/username/repo/main/data/results.json"
              className="w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2 font-mono text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#115E59] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {isLoading ? 'Memuat...' : 'Muat URL'}
            </button>

            <button
              type="button"
              onClick={() => setShowTokenField((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showTokenField || tokenInput
                  ? 'border-[#0F766E]/40 bg-[#F0FDFA] text-[#0F766E]'
                  : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9]'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Token Private
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#334155] transition-colors hover:bg-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Unggah JSON
            </button>

            <button
              type="button"
              onClick={() => {
                setPasteError(null);
                setIsPasteOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#334155] transition-colors hover:bg-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
              Tempel JSON
            </button>

            {sourceOrigin !== 'snapshot' && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  onResetSnapshot();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#475569] transition-colors hover:bg-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </button>
            )}
          </div>
        </form>

        {showTokenField && (
          <div className="mt-3 flex flex-col gap-2 border-t border-[#E2E8F0] pt-3 sm:flex-row sm:items-center">
            <label
              htmlFor="github-pat"
              className="text-xs font-medium text-[#475569] whitespace-nowrap shrink-0"
            >
              GitHub Token (opsional):
            </label>
            <input
              id="github-pat"
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="github_pat_... (izin Contents: Read-only, tersimpan lokal di browser ini)"
              className="w-full max-w-lg rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 font-mono text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
            />
            <span className="text-[11px] text-[#64748B]">
              URL raw otomatis dikonversi ke GitHub Contents API bila token diisi.
            </span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]"
          >
            <strong className="font-semibold">Gagal memuat data: </strong>
            {errorMsg}
          </div>
        )}
      </section>

      {/* Main Table Section */}
      <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        {/* Category Tabs */}
        <div className="flex flex-col gap-3 border-b border-[#E2E8F0] px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Kategori tabel hasil"
            className="flex items-center gap-1 overflow-x-auto pb-1 lg:pb-0"
          >
            {categoryKeys.map((key) => {
              const cat = payload.categories[key];
              const isActive = key === resolvedKey;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveKey(key)}
                  className={`rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-[#0F766E] text-white'
                      : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs text-[#64748B] whitespace-nowrap shrink-0">
            <span className="tabular-nums">
              Menampilkan {filteredRows.length} dari {activeCategory?.rows.length ?? 0} baris
            </span>
            {activePendingCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#B45309] tabular-nums">
                  {activePendingCount} sel belum keluar
                </span>
              </>
            )}
          </div>
        </div>

        {/* Search & Export Toolbar */}
        <div className="flex flex-col gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1 max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
                aria-hidden="true"
              />
              <label htmlFor="search-table" className="sr-only">
                Cari tanggal atau angka
              </label>
              <input
                id="search-table"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari tanggal (mis. 21-12-2026) atau angka"
                className="w-full rounded-lg border border-[#CBD5E1] bg-white py-1.5 pl-8 pr-3 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#334155] cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={onlyPending}
                onChange={(e) => setOnlyPending(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-[#CBD5E1] text-[#0F766E] accent-[#0F766E]"
              />
              Hanya belum lengkap (-)
            </label>

            <button
              type="button"
              onClick={() =>
                setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#334155] transition-colors hover:bg-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowDownUp className="h-3.5 w-3.5" aria-hidden="true" />
              {sortOrder === 'desc' ? 'Terbaru dulu' : 'Terlama dulu'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyCsv}
              disabled={!activeCategory || filteredRows.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] transition-colors hover:bg-[#F1F5F9] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedCsv ? (
                <Check className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {copiedCsv ? 'Tersalin' : 'Salin CSV'}
            </button>
            <button
              type="button"
              onClick={handleDownloadCategoryCsv}
              disabled={!activeCategory || filteredRows.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] transition-colors hover:bg-[#F1F5F9] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Unduh CSV
            </button>
          </div>
        </div>

        {/* High-Density Data Table */}
        <div className="overflow-x-auto">
          {isLoading ? (
            <div className="space-y-0 divide-y divide-[#E2E8F0]" aria-busy="true">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="flex h-10 items-center gap-4 px-5 animate-pulse"
                >
                  <div className="h-3 w-28 rounded bg-[#E2E8F0]" />
                  <div className="h-3 w-16 rounded bg-[#E2E8F0]" />
                  <div className="h-3 w-16 rounded bg-[#E2E8F0]" />
                  <div className="h-3 w-16 rounded bg-[#E2E8F0]" />
                </div>
              ))}
            </div>
          ) : !activeCategory || filteredRows.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-[#0F172A]">
                Tidak ada baris yang cocok dengan filter Anda
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                Ubah kata kunci pencarian tanggal atau matikan filter baris belum lengkap.
              </p>
              {(searchQuery || onlyPending) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setOnlyPending(false);
                  }}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] transition-colors hover:bg-[#F1F5F9] cursor-pointer"
                >
                  Bersihkan filter
                </button>
              )}
            </div>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
                  {activeCategory.columns.map((col, idx) => (
                    <th
                      key={col}
                      scope="col"
                      className={`h-10 px-5 text-xs font-semibold text-[#334155] whitespace-nowrap ${
                        idx === 0 ? 'text-left' : 'text-right'
                      }`}
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {filteredRows.map((row, rowIdx) => {
                  const rowKey = `${resolvedKey}-${row[activeCategory.columns[0]] ?? rowIdx}`;
                  return (
                    <tr
                      key={rowKey}
                      className="h-11 even:bg-[#F8FAFC] transition-colors hover:bg-[#EFF6FF]/60"
                    >
                      {activeCategory.columns.map((col, colIdx) => {
                        const rawVal = row[col] ?? '-';
                        const pending = colIdx > 0 && isPendingValue(rawVal);
                        return (
                          <td
                            key={col}
                            className={`px-5 font-mono text-[13px] tabular-nums whitespace-nowrap ${
                              colIdx === 0
                                ? 'text-left text-[#334155]'
                                : pending
                                  ? 'text-right text-[#B45309]'
                                  : 'text-right font-medium text-[#0F172A]'
                            }`}
                          >
                            {pending ? (
                              <span
                                title="Belum keluar di sumber"
                                className="font-sans text-xs text-[#B45309]"
                              >
                                - (belum keluar)
                              </span>
                            ) : (
                              rawVal
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Paste JSON Modal */}
      {isPasteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="paste-modal-title"
        >
          <div className="w-full max-w-2xl rounded-xl border border-[#E2E8F0] bg-white p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="paste-modal-title"
                  className="text-base font-semibold text-[#0F172A]"
                >
                  Tempel Isi `data/results.json`
                </h2>
                <p className="mt-1 text-xs text-[#64748B]">
                  Salin isi file JSON dari repository GitHub lalu tempel di bawah. Data akan divalidasi dan disimpan sementara di cache browser.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsPasteOpen(false)}
                aria-label="Tutup dialog"
                className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={12}
              spellCheck={false}
              placeholder='{"source": "https://tabel303.com/", "last_updated": "...", "categories": { ... }}'
              className="mt-4 w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-3 font-mono text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
            />

            {pasteError && (
              <p className="mt-2 text-xs text-[#B91C1C]" role="alert">
                {pasteError}
              </p>
            )}

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsPasteOpen(false)}
                className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleApplyPaste}
                disabled={!pasteText.trim()}
                className="rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-medium text-white hover:bg-[#115E59] disabled:opacity-50 cursor-pointer"
              >
                Muat ke Panel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
