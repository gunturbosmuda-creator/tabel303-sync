import { useMemo, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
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
  const ring = isSelected ? 'ring-2 ring-[#0F172A] ring-offset-2 scale-[1.03] z-10' : '';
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
    <section className="overflow-hidden rounded-xl border border-[#CBD5E1] bg-white">
      {/* Header Bos */}
      <div className="flex flex-col gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[#0F172A]">
            Bos {result.bos.name}
          </h2>
          <p className="mt-0.5 text-xs text-[#475569]">
            {month.monthLabel} · Data {month.firstDate ?? '-'} s.d. {month.lastDate ?? '-'} ·{' '}
            {month.drawCount} hari keluar ({month.totalPairs} pasangan depan/tengah/belakang)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium tabular-nums">
          <span className="inline-flex items-center gap-1.5 text-[#0F172A]">
            <span className="h-2.5 w-2.5 rounded-sm border border-[#94A3B8] bg-white" aria-hidden="true" />
            Belum: <strong>{month.belumList.length}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#1D4ED8]">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#1D4ED8]" aria-hidden="true" />
            Sisa 1: <strong>{month.sisaList.length}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#DC2626]">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#DC2626]" aria-hidden="true" />
            Habis: <strong>{month.habisList.length}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#A16207]">
            <span className="h-2.5 w-2.5 rounded-sm border border-[#CA8A04] bg-[#FACC15]" aria-hidden="true" />
            Pinjam: <strong>{month.pinjamList.length}</strong>
          </span>
        </div>
      </div>

      {/* 3 Ringkasan Khusus Bos Ini */}
      <div className="grid grid-cols-1 divide-y divide-[#E2E8F0] border-b border-[#E2E8F0] lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        {/* Belum Dikeluarkan */}
        <div className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-[#0F172A]">
                Belum Dikeluarkan ({month.belumList.length})
              </h3>
              <p className="text-[11px] text-[#64748B]">Masih 0× keluar bulan ini</p>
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
              className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#334155] hover:bg-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedKey === 'belum' ? (
                <Check className="h-3 w-3 text-[#0F766E]" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
              {copiedKey === 'belum' ? 'Disalin' : 'Salin'}
            </button>
          </div>
          <div className="mt-2.5 max-h-28 overflow-y-auto font-mono text-xs leading-6 text-[#0F172A] tabular-nums">
            {month.belumList.length === 0
              ? 'Semua angka 00–99 sudah keluar.'
              : month.belumList.map((e) => e.number).join(' · ')}
          </div>
        </div>

        {/* Paling Banyak */}
        <div className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-[#0F172A]">
                Paling Banyak Dikeluarkan
              </h3>
              <p className="text-[11px] text-[#64748B]">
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
              className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#334155] hover:bg-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedKey === 'banyak' ? (
                <Check className="h-3 w-3 text-[#0F766E]" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
              {copiedKey === 'banyak' ? 'Disalin' : 'Salin'}
            </button>
          </div>
          <div className="mt-2.5 max-h-28 overflow-y-auto text-xs leading-6">
            {topMostEntries.length === 0 ? (
              <span className="text-[#64748B]">Belum ada data keluar.</span>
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
                          ? 'font-semibold text-[#DC2626]'
                          : 'text-[#1D4ED8]'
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
        <div className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-[#0F172A]">
                Paling Sedikit ({month.leastFrequentUsed.length})
              </h3>
              <p className="text-[11px] text-[#64748B]">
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
              className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#334155] hover:bg-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedKey === 'sedikit' ? (
                <Check className="h-3 w-3 text-[#0F766E]" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
              {copiedKey === 'sedikit' ? 'Disalin' : 'Salin'}
            </button>
          </div>
          <div className="mt-2.5 max-h-28 overflow-y-auto font-mono text-xs leading-6 text-[#1D4ED8] tabular-nums">
            {month.leastFrequentUsed.length === 0
              ? 'Belum ada data.'
              : month.leastFrequentUsed.map((e) => e.number).join(' · ')}
          </div>
        </div>
      </div>

      {/* Grid Penuh 00–99 dengan Warna Kontras Tinggi */}
      <div className="p-4 sm:p-5">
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
          <div className="mt-4 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h4 className="text-sm font-semibold text-[#0F172A]">
                  Riwayat Angka{' '}
                  <span className="font-mono text-[#0F766E]">
                    {activeEntry.number}
                  </span>{' '}
                  — Bos {result.bos.name} ({month.monthLabel})
                </h4>
                <p className="mt-0.5 text-xs text-[#475569] tabular-nums">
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
                className="rounded-md p-1 text-[#64748B] hover:bg-white hover:text-[#0F172A] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {activeEntry.hits.length === 0 ? (
              <p className="mt-2.5 text-xs text-[#64748B]">
                Belum pernah keluar pada {month.monthLabel}.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto rounded-md border border-[#E2E8F0] bg-white">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]">
                      <th className="px-3.5 py-2 font-semibold">Tanggal</th>
                      <th className="px-3.5 py-2 font-semibold">Hasil Lengkap</th>
                      <th className="px-3.5 py-2 font-semibold">Posisi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {activeEntry.hits.map((hit, idx) => (
                      <tr key={`${hit.date}-${hit.position}-${idx}`}>
                        <td className="px-3.5 py-2 font-mono tabular-nums text-[#334155]">
                          {hit.date}
                        </td>
                        <td className="px-3.5 py-2 font-mono font-semibold tabular-nums text-[#0F172A]">
                          {hit.fullResult}
                        </td>
                        <td className="px-3.5 py-2 text-[#475569]">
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
    <div className="space-y-6">
      {/* Header & Filter Global */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl [text-wrap:balance]">
            Gaskan
          </h1>
          <p className="mt-1 text-xs text-[#475569]">
            Data terpisah untuk masing-masing Bos (HK Pools, HK Lotto, SDY) · Awal bulan jatah 2 per angka 00–99 · Terakhir diperbarui{' '}
            <span className="font-mono tabular-nums text-[#0F172A]">
              {payload.last_updated}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Filter Bos"
            className="flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white p-1"
          >
            {(
              [
                { id: 'semua', label: 'Semua Bos' },
                { id: 'hk-pools', label: 'HK Pools' },
                { id: 'hk-lotto', label: 'HK Lotto' },
                { id: 'sdy', label: 'SDY' },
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
                      ? 'bg-[#0F766E] text-white'
                      : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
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
              className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 cursor-pointer"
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
      <div className="flex flex-col gap-3 rounded-xl border border-[#CBD5E1] bg-white px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[#0F172A]">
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

        <div className="flex items-center gap-1 overflow-x-auto">
          {(
            [
              { id: 'semua', label: 'Semua' },
              { id: 'belum', label: 'Belum' },
              { id: 'sisa', label: 'Sisa 1' },
              { id: 'habis', label: 'Habis' },
              { id: 'pinjam', label: 'Pinjam' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setGridFilter(f.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                gridFilter === f.id
                  ? 'bg-[#0F172A] text-white'
                  : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Masing-masing Data Bos (HK Pools, HK Lotto, SDY) */}
      <div className="space-y-6">
        {visibleResults.map((result) => {
          const month =
            result.months.find((m) => m.monthKey === activeMonthKey) ??
            result.months[0];
          if (!month) {
            return (
              <section
                key={result.bos.id}
                className="rounded-xl border border-[#E2E8F0] bg-white p-8 text-center"
              >
                <p className="text-sm font-medium text-[#0F172A]">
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
