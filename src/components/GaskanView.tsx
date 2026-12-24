import { useMemo, useState } from 'react';
import { Check, Copy, Eye, EyeOff, X } from 'lucide-react';
import type { ResultsPayload } from '../types';
import { copyToClipboard } from '../utils/dataUtils';
import {
  BOS_LIST,
  calculateBosQuotas,
  type BosCalculationResult,
  type BosId,
  type MonthCalculation,
  type NumberQuotaEntry,
  type NumberQuotaStatus,
} from '../utils/gaskanUtils';

interface GaskanViewProps {
  payload: ResultsPayload;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

type BosFilter = 'semua' | BosId;
type GridFilter = 'semua' | NumberQuotaStatus;

function getCellClass(
  entry: NumberQuotaEntry,
  isSelected: boolean,
  isDimmed: boolean
): string {
  const dim = isDimmed ? 'opacity-15' : 'opacity-100';
  const ring = isSelected ? 'ring-2 ring-cyan-300 ring-offset-2 ring-offset-[#080F1E] scale-[1.03] z-10' : '';
  switch (entry.status) {
    case 'belum':
      return `bg-white border-[#94A3B8] text-[#0F172A] hover:border-[#0F172A] ${dim} ${ring}`;
    case 'sisa':
      return `bg-[#1D4ED8] border-[#1E40AF] text-white hover:bg-[#1E40AF] ${dim} ${ring}`;
    case 'habis':
      return `bg-[#DC2626] border-[#B91C1C] text-white hover:bg-[#B91C1C] ${dim} ${ring}`;
    case 'pinjam':
      return `bg-[#FACC15] border-[#CA8A04] text-[#0F172A] hover:bg-[#EAB308] ${dim} ${ring}`;
  }
}

function getCellSubLabel(entry: NumberQuotaEntry): string {
  if (entry.status === 'pinjam') {
    return `Pinjam ${entry.usedCount}×`;
  }
  if (entry.status === 'habis') {
    return `Habis ${entry.usedCount}×`;
  }
  return `Sisa ${entry.remaining}`;
}

interface BosSectionCardProps {
  result: BosCalculationResult;
  month: MonthCalculation;
  gridFilter: GridFilter;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

function BosSectionCard({
  result,
  month,
  gridFilter,
  onNotify,
}: BosSectionCardProps) {
  const [selectedNumber, setSelectedNumber] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activeEntry = useMemo(
    () =>
      selectedNumber
        ? month.entries.find((e) => e.number === selectedNumber) ?? null
        : null,
    [month.entries, selectedNumber]
  );

  const topMostEntries = useMemo(
    () => month.mostFrequent.slice(0, 15),
    [month.mostFrequent]
  );

  async function handleCopyNumbers(key: string, label: string, nums: string[]) {
    if (nums.length === 0) return;
    const ok = await copyToClipboard(nums.join(', '));
    if (ok) {
      setCopiedKey(key);
      onNotify(`${result.bos.name} — ${label} disalin (${nums.length} angka).`);
      window.setTimeout(() => setCopiedKey(null), 1800);
    }
  }

  return (
    <section className="overflow-hidden rounded-xl hud-panel">
      <div aria-hidden="true" className="h-[2px] w-full hud-top-accent opacity-80" />
      {/* Header Bos */}
      <div className="flex flex-col gap-2 border-b border-cyan-400/15 bg-[#070D16]/75 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-4">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-white">
            Bos {result.bos.name}
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            {month.monthLabel}
            <span className="hidden sm:inline">
              {' '}· Data {month.firstDate ?? '-'} s.d. {month.lastDate ?? '-'}
            </span>
            {' '}· {month.drawCount} hari ({month.totalPairs} pasang
            <span className="hidden sm:inline"> depan/tengah/belakang</span>)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium tabular-nums">
          <span className="inline-flex items-center gap-1.5 text-slate-100">
            <span className="h-2.5 w-2.5 rounded-sm border border-[#94A3B8] bg-white" aria-hidden="true" />
            Belum: <strong>{month.belumList.length}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 text-blue-300">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#1D4ED8]" aria-hidden="true" />
            Sisa 1: <strong>{month.sisaList.length}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 text-red-300">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#DC2626]" aria-hidden="true" />
            Habis: <strong>{month.habisList.length}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 text-yellow-300">
            <span className="h-2.5 w-2.5 rounded-sm border border-[#CA8A04] bg-[#FACC15]" aria-hidden="true" />
            Pinjam: <strong>{month.pinjamList.length}</strong>
          </span>
        </div>
      </div>

      {/* 3 Ringkasan Khusus Bos Ini */}
      <div className="grid grid-cols-1 divide-y divide-white/10 border-b border-white/10 lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        {/* Belum Dikeluarkan */}
        <div className="p-3.5 sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-white">
                Belum Dikeluarkan ({month.belumList.length})
              </h3>
              <p className="text-[11px] text-slate-400">Masih 0× keluar bulan ini</p>
            </div>
            <button
              type="button"
              onClick={() =>
                handleCopyNumbers(
                  'belum',
                  'Belum keluar',
                  month.belumList.map((e) => e.number)
                )
              }
              className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/[0.12] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedKey === 'belum' ? (
                <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
              {copiedKey === 'belum' ? 'Disalin' : 'Salin'}
            </button>
          </div>
          <div className="mt-2.5 max-h-28 overflow-y-auto font-mono text-xs leading-6 text-slate-100 tabular-nums">
            {month.belumList.length === 0
              ? 'Semua angka 00–99 sudah keluar.'
              : month.belumList.map((e) => e.number).join(' · ')}
          </div>
        </div>

        {/* Paling Banyak */}
        <div className="p-3.5 sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-white">
                Paling Banyak Dikeluarkan
              </h3>
              <p className="text-[11px] text-slate-400">
                Tertinggi: {month.maxUsedCount}× keluar
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                handleCopyNumbers(
                  'banyak',
                  'Paling banyak',
                  topMostEntries.map((e) => `${e.number}(${e.usedCount}x)`)
                )
              }
              className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/[0.12] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedKey === 'banyak' ? (
                <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
              {copiedKey === 'banyak' ? 'Disalin' : 'Salin'}
            </button>
          </div>
          <div className="mt-2.5 max-h-28 overflow-y-auto text-xs leading-6">
            {topMostEntries.length === 0 ? (
              <span className="text-slate-400">Belum ada data keluar.</span>
            ) : (
              <div className="flex flex-wrap gap-x-2.5 gap-y-1 font-mono tabular-nums">
                {topMostEntries.map((e) => (
                  <button
                    key={e.number}
                    type="button"
                    onClick={() => setSelectedNumber(e.number)}
                    className={`hover:underline cursor-pointer ${
                      e.status === 'pinjam'
                        ? 'rounded bg-[#FACC15] px-1 font-bold text-[#0F172A]'
                        : e.status === 'habis'
                          ? 'font-semibold text-red-300'
                          : 'text-blue-300'
                    }`}
                  >
                    {e.number}({e.usedCount}×)
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Paling Sedikit */}
        <div className="p-3.5 sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-white">
                Paling Sedikit ({month.leastFrequentUsed.length})
              </h3>
              <p className="text-[11px] text-slate-400">
                Sudah keluar {month.minUsedNonZero}× (selain 0×)
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                handleCopyNumbers(
                  'sedikit',
                  'Paling sedikit',
                  month.leastFrequentUsed.map((e) => e.number)
                )
              }
              className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/[0.12] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedKey === 'sedikit' ? (
                <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
              {copiedKey === 'sedikit' ? 'Disalin' : 'Salin'}
            </button>
          </div>
          <div className="mt-2.5 max-h-28 overflow-y-auto font-mono text-xs leading-6 text-sky-300 tabular-nums">
            {month.leastFrequentUsed.length === 0
              ? 'Belum ada data.'
              : month.leastFrequentUsed.map((e) => e.number).join(' · ')}
          </div>
        </div>
      </div>

      {/* Grid Penuh 00–99 dengan Warna Kontras Tinggi */}
      <div className="p-3.5 sm:p-5">
        <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
          {month.entries.map((entry) => {
            const isSelected = selectedNumber === entry.number;
            const isDimmed = gridFilter !== 'semua' && entry.status !== gridFilter;
            return (
              <button
                key={entry.number}
                type="button"
                onClick={() =>
                  setSelectedNumber((prev) =>
                    prev === entry.number ? null : entry.number
                  )
                }
                className={`flex flex-col items-center justify-center rounded-lg border px-1 py-2 transition-all cursor-pointer ${getCellClass(
                  entry,
                  isSelected,
                  isDimmed
                )}`}
              >
                <span className="font-mono text-sm font-bold leading-none tabular-nums">
                  {entry.number}
                </span>
                <span className="mt-1 text-[10px] font-semibold leading-none tabular-nums">
                  {getCellSubLabel(entry)}
                </span>
              </button>
            );
          })}
        </div>

        {/* Detail Angka Terpilih */}
        {activeEntry && (
          <div className="mt-4 rounded-xl border border-white/15 bg-[#0F172A]/90 p-4 backdrop-blur-md">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h4 className="text-sm font-semibold text-white">
                  Riwayat Angka{' '}
                  <span className="font-mono text-cyan-300">
                    {activeEntry.number}
                  </span>{' '}
                  — Bos {result.bos.name} ({month.monthLabel})
                </h4>
                <p className="mt-0.5 text-xs text-slate-300 tabular-nums">
                  Jatah awal: <strong>{activeEntry.quotaStart}</strong>
                  {activeEntry.borrowedFromPrev > 0 &&
                    ` (terpotong ${activeEntry.borrowedFromPrev} pinjaman bulan lalu)`}{' '}
                  · Dipakai: <strong>{activeEntry.usedCount}×</strong> · Sisa bulan ini:{' '}
                  <strong>{Math.max(0, activeEntry.remaining)}</strong> · Jatah bulan depan:{' '}
                  <strong>{activeEntry.nextMonthQuota}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNumber(null)}
                aria-label="Tutup detail"
                className="rounded-md border border-white/15 p-1 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {activeEntry.hits.length === 0 ? (
              <p className="mt-2.5 text-xs text-slate-400">
                Belum pernah keluar pada {month.monthLabel}.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto rounded-lg border border-white/10 bg-[#080F1E]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 bg-white/[0.04] text-slate-200">
                      <th className="px-3.5 py-2 font-semibold">Tanggal</th>
                      <th className="px-3.5 py-2 font-semibold">Hasil Lengkap</th>
                      <th className="px-3.5 py-2 font-semibold">Posisi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {activeEntry.hits.map((hit, idx) => (
                      <tr key={`${hit.date}-${hit.position}-${idx}`}>
                        <td className="px-3.5 py-2 font-mono tabular-nums text-slate-300">
                          {hit.date}
                        </td>
                        <td className="px-3.5 py-2 font-mono font-semibold tabular-nums text-white">
                          {hit.fullResult}
                        </td>
                        <td className="px-3.5 py-2 text-slate-300">
                          2 angka {hit.position.toLowerCase()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export function GaskanView({ payload, onNotify }: GaskanViewProps) {
  const [bosFilter, setBosFilter] = useState<BosFilter>('semua');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>('');
  const [gridFilter, setGridFilter] = useState<GridFilter>('semua');
  const [showGaskanInfo, setShowGaskanInfo] = useState(false);

  const allResults = useMemo(
    () => BOS_LIST.map((bos) => calculateBosQuotas(payload, bos)),
    [payload]
  );

  // Kumpulkan semua bulan unik dari ketiga bos (urut terbaru dulu)
  const availableMonths = useMemo(() => {
    const map = new Map<string, string>();
    for (const res of allResults) {
      for (const m of res.months) {
        if (!map.has(m.monthKey)) map.set(m.monthKey, m.monthLabel);
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([monthKey, monthLabel]) => ({ monthKey, monthLabel }));
  }, [allResults]);

  const activeMonthKey = selectedMonthKey || availableMonths[0]?.monthKey || '';

  const visibleResults = useMemo(
    () =>
      bosFilter === 'semua'
        ? allResults
        : allResults.filter((r) => r.bos.id === bosFilter),
    [allResults, bosFilter]
  );

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header & Filter Global */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl [text-wrap:balance]">
              Gaskan
            </h1>
            {availableMonths.length > 0 && (
              <select
                aria-label="Pilih bulan"
                value={activeMonthKey}
                onChange={(e) => setSelectedMonthKey(e.target.value)}
                className="shrink-0 rounded-lg border border-white/15 bg-[#0F172A] px-2.5 py-1.5 text-xs font-medium text-slate-100 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/20 cursor-pointer lg:hidden"
              >
                {availableMonths.map((m) => (
                  <option key={m.monthKey} value={m.monthKey}>
                    {m.monthLabel}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowGaskanInfo((prev) => !prev)}
              aria-expanded={showGaskanInfo}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                showGaskanInfo
                  ? 'border-amber-300/45 bg-amber-400/15 text-amber-100'
                  : 'border-white/15 bg-white/[0.05] text-slate-300 hover:border-cyan-400/35 hover:text-white'
              }`}
            >
              {showGaskanInfo ? (
                <EyeOff className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              ) : (
                <Eye className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
              )}
              Apa itu Gaskan?
            </button>

            <span className="text-[11px] text-slate-400">
              <span className="hidden sm:inline">Diperbarui </span>
              <span className="font-mono tabular-nums text-slate-200">
                {payload.last_updated}
              </span>
            </span>
          </div>

          {showGaskanInfo && (
            <div className="mt-2 max-w-xl space-y-2 rounded-xl border border-amber-300/20 bg-white/[0.04] px-3 py-2.5 text-xs leading-relaxed text-slate-200">
              <p>
                Melacak sisa jatah kuota awal 2 per angka (00–99) tiap bulan secara terpisah untuk 4 Bos (HK Pools, HK Lotto, SDY Pools, SDY Lotto).
              </p>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] text-slate-300 sm:flex sm:flex-wrap">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-[#94A3B8] bg-white" aria-hidden="true" />
                  Putih: belum (sisa 2)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-[#1E40AF] bg-[#1D4ED8]" aria-hidden="true" />
                  Biru: 1× (sisa 1)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-[#B91C1C] bg-[#DC2626]" aria-hidden="true" />
                  Merah: habis (2×)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-[#CA8A04] bg-[#FACC15]" aria-hidden="true" />
                  Kuning: pinjam bulan depan
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="flex min-w-0 items-center gap-2 lg:shrink-0 lg:pt-1">
          <div
            role="tablist"
            aria-label="Filter Bos"
            className="no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-white/10 bg-white/[0.05] p-1 backdrop-blur-md"
          >
            {(
              [
                { id: 'semua', label: 'Semua Bos' },
                { id: 'hk-pools', label: 'HK Pools' },
                { id: 'hk-lotto', label: 'HK Lotto' },
                { id: 'sdy', label: 'SDY Pools' },
                { id: 'sdy-lotto', label: 'SDY Lotto' },
              ] as const
            ).map((item) => {
              const active = bosFilter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setBosFilter(item.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border border-cyan-400/50 bg-cyan-500/25 text-white'
                      : 'text-slate-300 hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {availableMonths.length > 0 && (
            <select
              aria-label="Pilih bulan"
              value={activeMonthKey}
              onChange={(e) => setSelectedMonthKey(e.target.value)}
              className="hidden shrink-0 rounded-lg border border-white/15 bg-[#0F172A] px-3 py-2 text-xs font-medium text-slate-100 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/20 cursor-pointer lg:block"
            >
              {availableMonths.map((m) => (
                <option key={m.monthKey} value={m.monthKey}>
                  {m.monthLabel}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Legenda Warna Kontras Tinggi + Filter Sorotan */}
      <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 backdrop-blur-md sm:px-5 sm:py-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="hidden flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-100 sm:flex">
          <span className="inline-flex items-center gap-2">
            <span className="h-4 w-4 rounded border-2 border-[#94A3B8] bg-white" aria-hidden="true" />
            Putih: Belum keluar (sisa penuh)
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-4 w-4 rounded border border-[#1E40AF] bg-[#1D4ED8]" aria-hidden="true" />
            Biru: Sudah keluar 1× (sisa 1)
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-4 w-4 rounded border border-[#B91C1C] bg-[#DC2626]" aria-hidden="true" />
            Merah: Habis (2× keluar)
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-4 w-4 rounded border border-[#CA8A04] bg-[#FACC15]" aria-hidden="true" />
            Kuning: Pinjam 1 dari bulan depan
          </span>
        </div>

        <div className="no-scrollbar flex items-center gap-1 overflow-x-auto">
          {(
            [
              { id: 'semua', label: 'Semua', dot: '' },
              { id: 'belum', label: 'Belum', dot: 'border border-[#94A3B8] bg-white' },
              { id: 'sisa', label: 'Sisa 1', dot: 'border border-[#1E40AF] bg-[#1D4ED8]' },
              { id: 'habis', label: 'Habis', dot: 'border border-[#B91C1C] bg-[#DC2626]' },
              { id: 'pinjam', label: 'Pinjam', dot: 'border border-[#CA8A04] bg-[#FACC15]' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setGridFilter(f.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer sm:py-1 ${
                gridFilter === f.id
                  ? 'border border-cyan-400/50 bg-cyan-500/25 text-white'
                  : 'text-slate-300 hover:bg-white/[0.08] hover:text-white'
              }`}
            >
              {f.dot && (
                <span className={`h-2.5 w-2.5 rounded-sm sm:hidden ${f.dot}`} aria-hidden="true" />
              )}
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Masing-masing Data Bos (HK Pools, HK Lotto, SDY) */}
      <div className="space-y-4 sm:space-y-6">
        {visibleResults.map((result) => {
          const month =
            result.months.find((m) => m.monthKey === activeMonthKey) ??
            result.months[0];
          if (!month) {
            return (
              <section
                key={result.bos.id}
                className="rounded-xl border border-white/10 bg-white/[0.05] p-8 text-center backdrop-blur-md"
              >
                <p className="text-sm font-medium text-white">
                  Belum ada data untuk Bos {result.bos.name}
                </p>
              </section>
            );
          }
          return (
            <BosSectionCard
              key={result.bos.id}
              result={result}
              month={month}
              gridFilter={gridFilter}
              onNotify={onNotify}
            />
          );
        })}
      </div>
    </div>
  );
}
