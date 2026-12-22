import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  FlipVertical2,
  ShieldAlert,
} from 'lucide-react';
import {
  ALL_FUNNY_SOURCE_KEYS,
  FUNNY_LOGIC_DESCRIPTION,
  FUNNY_SOURCE_LABELS,
  assertFunnyOutput4D,
} from '../engines/funnyEngine';
import type { FunnyLogicResult } from '../engines/types';

interface FunnyPanelProps {
  result: FunnyLogicResult;
  onCopyStrict4D: (code4D: string) => void;
}

export function FunnyPanel({ result, onCopyStrict4D }: FunnyPanelProps) {
  const [showAudit, setShowAudit] = useState(true);
  const [showPhilosophy, setShowPhilosophy] = useState(false);

  let safeCode = result.code4D;
  try {
    safeCode = assertFunnyOutput4D(result.code4D);
  } catch {
    safeCode = '0000';
  }

  return (
    <div className="space-y-4">
      {/* Primary Strict 4-Digit Output Card */}
      <section className="rounded-2xl border border-amber-400/40 bg-gradient-to-br from-amber-500/[0.12] via-[#0B1220]/85 to-cyan-500/[0.08] p-5 backdrop-blur-md sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
              <FlipVertical2 className="h-3.5 w-3.5" aria-hidden="true" />
              logika funny · Output 4D
            </div>
            <p className="text-xs text-slate-300">
              Kontrak output ketat tepat 4 digit angka (<code className="font-mono text-amber-200">^\d&#123;4&#125;$</code>).
            </p>
          </div>

          <button
            type="button"
            onClick={() => onCopyStrict4D(safeCode)}
            className="inline-flex items-center justify-center gap-2 self-start rounded-xl border border-amber-400/45 bg-amber-500/20 px-4 py-2 text-xs font-semibold text-amber-50 transition hover:bg-amber-500/30 sm:self-center cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            Salin 4 Digit
          </button>
        </div>

        {/* KOTAK UTAMA: WAJIB HANYA 4 DIGIT ANGKA MURNI TANPA SPASI / TEKS / SIMBOL */}
        <div className="mt-5 flex justify-center">
          <div
            data-testid="funny-output-4d"
            aria-label="Output 4 digit logika funny"
            className="flex min-w-[200px] items-center justify-center rounded-2xl border border-amber-300/50 bg-[#080F1E]/90 px-8 py-6 font-mono text-5xl font-bold tracking-[0.28em] text-amber-200 shadow-inner tabular-nums sm:text-6xl pl-[calc(2rem+0.28em)]"
          >
            {safeCode}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setShowPhilosophy((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-3 py-1.5 text-[11px] font-medium text-slate-200 transition hover:bg-white/[0.1] cursor-pointer"
          >
            {showPhilosophy ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {showPhilosophy ? 'Tutup Penjelasan Alur' : 'Penjelasan Alur logika funny'}
          </button>

          <button
            type="button"
            onClick={() => setShowAudit((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-3 py-1.5 text-[11px] font-medium text-cyan-200 transition hover:bg-white/[0.1] cursor-pointer"
          >
            {showAudit ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {showAudit ? 'Tutup Metadata Audit' : 'Lihat Metadata Audit'}
          </button>
        </div>

        {showPhilosophy && (
          <div className="mt-3 rounded-xl border border-amber-400/25 bg-[#080F1E]/80 p-3.5 text-xs leading-relaxed text-slate-200">
            {FUNNY_LOGIC_DESCRIPTION}
          </div>
        )}
      </section>

      {/* Fallback Warning (when all sources empty) */}
      {result.usedFallback && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/45 bg-amber-500/15 p-3.5 text-xs text-amber-100">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
          <p>
            Seluruh sumber data sedang kosong (<strong>usedFallback: true</strong>). Sistem tetap
            menghasilkan 4 digit deterministik tanpa error menggunakan seedHash dan parameter CAP/stop-loss aktif.
          </p>
        </div>
      )}

      {/* Internal Audit Metadata (STRICTLY separated from 4-digit copy box) */}
      {showAudit && (
        <section className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-md sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Database className="h-4 w-4 text-cyan-300" aria-hidden="true" />
              Metadata Audit Internal
            </div>
            <span className="rounded-md border border-cyan-400/30 bg-cyan-500/15 px-2 py-0.5 font-mono text-[11px] text-cyan-200">
              seedHash: {result.seedHash}
            </span>
          </div>

          {/* CAP & Sync Metrics */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-white/10 bg-[#0B1220]/70 p-3">
              <div className="text-[10px] uppercase tracking-wide text-slate-400">
                CAP Efektif
              </div>
              <div className="mt-0.5 text-lg font-bold text-emerald-300 tabular-nums">
                {result.effectiveCapAfterStopLoss}
              </div>
              <div className="text-[10px] text-slate-400">
                Dari {result.totalUnitCap} (SL {result.stopLossPct}%)
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#0B1220]/70 p-3">
              <div className="text-[10px] uppercase tracking-wide text-slate-400">
                Unit / Pasangan
              </div>
              <div className="mt-0.5 text-lg font-bold text-cyan-300 tabular-nums">
                {result.suggestedUnitPerPair}
              </div>
              <div className="text-[10px] text-slate-400">Saran alokasi (6 pair)</div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#0B1220]/70 p-3">
              <div className="text-[10px] uppercase tracking-wide text-slate-400">
                Hasil Terakhir Dihindari
              </div>
              <div className="mt-0.5 font-mono text-lg font-bold text-amber-200 tabular-nums">
                {result.lastResultAvoided ?? '—'}
              </div>
              <div className="text-[10px] text-slate-400">Anti-duplikasi riwayat</div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#0B1220]/70 p-3">
              <div className="text-[10px] uppercase tracking-wide text-slate-400">
                Status Sumber
              </div>
              <div className="mt-0.5 text-lg font-bold text-white tabular-nums">
                {result.sourcesUsed.length}/{ALL_FUNNY_SOURCE_KEYS.length}
              </div>
              <div className="text-[10px] text-slate-400">
                {result.usedFallback ? 'Mode fallback' : 'Multi-sumber aktif'}
              </div>
            </div>
          </div>

          {/* Source Coverage Badges */}
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-[#0B1220]/60 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Sumber Dipakai ({result.sourcesUsed.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {result.sourcesUsed.length > 0 ? (
                  result.sourcesUsed.map((k) => (
                    <span
                      key={k}
                      className="rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-100"
                    >
                      {FUNNY_SOURCE_LABELS[k]} ({k})
                    </span>
                  ))
                ) : (
                  <span className="text-[11px] text-slate-400">Tidak ada sumber aktif</span>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#0B1220]/60 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                Sumber Belum Tersedia ({result.missingSources.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {result.missingSources.length > 0 ? (
                  result.missingSources.map((k) => (
                    <span
                      key={k}
                      className="rounded-md border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-200"
                    >
                      {FUNNY_SOURCE_LABELS[k]} ({k})
                    </span>
                  ))
                ) : (
                  <span className="text-[11px] text-emerald-200">Semua 6 sumber lengkap</span>
                )}
              </div>
            </div>
          </div>

          {/* 4-Color Gaskan Quota Summary */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-center text-xs">
            <div className="rounded-lg border border-white/15 bg-white/[0.08] py-2">
              <div className="font-bold text-white tabular-nums">{result.quotaSummary.putih}</div>
              <div className="text-[10px] text-slate-300">Putih (Belum · +10)</div>
            </div>
            <div className="rounded-lg border border-sky-400/35 bg-sky-500/15 py-2">
              <div className="font-bold text-sky-200 tabular-nums">{result.quotaSummary.biru}</div>
              <div className="text-[10px] text-sky-200/80">Biru (Sisa 1 · +7)</div>
            </div>
            <div className="rounded-lg border border-rose-400/35 bg-rose-500/15 py-2">
              <div className="font-bold text-rose-200 tabular-nums">{result.quotaSummary.merah}</div>
              <div className="text-[10px] text-rose-200/80">Merah (Habis · -20)</div>
            </div>
            <div className="rounded-lg border border-amber-400/35 bg-amber-500/15 py-2">
              <div className="font-bold text-amber-200 tabular-nums">{result.quotaSummary.kuning}</div>
              <div className="text-[10px] text-amber-200/80">Kuning (Pinjam · -8)</div>
            </div>
          </div>

          {/* 2-Stage Reversed Pool Breakdown */}
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-[#0B1220]/60 p-3">
              <div className="mb-2 text-[11px] font-semibold text-cyan-200">
                Kandidat 2D Depan (Sekunder: sgp, pools, sdy_6d, sdy)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {result.frontPool.slice(0, 8).map((c) => (
                  <span
                    key={`f-${c.number}`}
                    className={`rounded-md border px-2 py-1 font-mono text-[11px] tabular-nums ${
                      c.number === safeCode.slice(0, 2)
                        ? 'border-amber-300/60 bg-amber-500/25 font-bold text-amber-100'
                        : 'border-white/10 bg-white/[0.04] text-slate-200'
                    }`}
                  >
                    {c.number} ({c.score >= 0 ? `+${c.score}` : c.score})
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#0B1220]/60 p-3">
              <div className="mb-2 text-[11px] font-semibold text-emerald-200">
                Kandidat 2D Belakang (Utama: lotto, hk_6d, pools)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {result.backPool.slice(0, 8).map((c) => (
                  <span
                    key={`b-${c.number}`}
                    className={`rounded-md border px-2 py-1 font-mono text-[11px] tabular-nums ${
                      c.number === safeCode.slice(2, 4)
                        ? 'border-amber-300/60 bg-amber-500/25 font-bold text-amber-100'
                        : 'border-white/10 bg-white/[0.04] text-slate-200'
                    }`}
                  >
                    {c.number} ({c.score >= 0 ? `+${c.score}` : c.score})
                  </span>
                ))}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-400">
            Sinkron terakhir: <span className="text-slate-200">{result.syncedAt || '—'}</span> ·
            Periode: <span className="text-slate-200">{result.periode}</span>
          </p>
        </section>
      )}
    </div>
  );
}
