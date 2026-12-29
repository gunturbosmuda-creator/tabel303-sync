import { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Flame,
  ShieldCheck,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import type { PredixMarketAccent, PredixMarketKey } from '../engines/bosPredictionBuilder';
import {
  buildRecapFromPayload,
  formatRecapCopyText,
  type RecapDrawEntry,
  type RecapHitTier,
  type RecapLogicEvaluation,
  type RecapLogicKey,
} from '../engines/recapEngine';
import type { ResultsPayload } from '../types';
import { copyToClipboard } from '../utils/dataUtils';

interface RecapPanelProps {
  payload: ResultsPayload;
  defaultLogicFilter?: 'all' | RecapLogicKey;
  compact?: boolean;
  defaultDaysRange?: number;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

type LogicFilter = 'all' | RecapLogicKey;
type StatusFilter = 'all' | 'hit' | 'miss';

const DAY_OPTIONS = [3, 7, 14, 30] as const;

const MARKET_BADGE: Record<PredixMarketAccent, string> = {
  cyan: 'border-cyan-400/35 bg-cyan-500/15 text-cyan-200',
  sky: 'border-sky-400/35 bg-sky-500/15 text-sky-200',
  amber: 'border-amber-300/40 bg-amber-400/15 text-amber-100',
  emerald: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200',
  indigo: 'border-indigo-400/35 bg-indigo-500/15 text-indigo-200',
};

function tierBadgeClass(tier: RecapHitTier): string {
  if (tier === '4D') {
    return 'border-amber-300/60 bg-amber-400/25 text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.25)]';
  }
  if (tier === '3D') {
    return 'border-cyan-300/55 bg-cyan-500/25 text-cyan-100';
  }
  if (tier === '2D') {
    return 'border-emerald-400/55 bg-emerald-500/20 text-emerald-100';
  }
  if (tier === '2D_BB') {
    return 'border-teal-400/45 bg-teal-500/18 text-teal-100';
  }
  return 'border-white/10 bg-white/[0.04] text-slate-400';
}

function EvaluationRow({
  entry,
  ev,
}: {
  entry: RecapDrawEntry;
  ev: RecapLogicEvaluation;
}) {
  const isGen = ev.logicKey === 'generator';

  return (
    <div
      className={`rounded-lg border px-2.5 py-2 text-[11px] space-y-1.5 ${
        ev.isHit
          ? 'border-emerald-400/30 bg-emerald-500/[0.06]'
          : 'border-white/8 bg-white/[0.02]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 font-semibold text-slate-200 min-w-0">
          {ev.logicKey === 'hedge100' && (
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
          )}
          {ev.logicKey === 'crowd100' && (
            <Flame className="h-3.5 w-3.5 shrink-0 text-orange-300" aria-hidden="true" />
          )}
          {ev.logicKey === 'generator' && (
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
          )}
          <span className="truncate">{ev.logicLabel}</span>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold tracking-wide ${tierBadgeClass(
            ev.tier
          )}`}
        >
          {ev.isHit ? (
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          ) : (
            <XCircle className="h-3 w-3 opacity-70" aria-hidden="true" />
          )}
          {ev.hitLabel}
          {!ev.isHit && isGen && (
            <span className="font-mono font-medium opacity-80">
              ({ev.matchedDigitCount}/2)
            </span>
          )}
        </span>
      </div>

      {/* Prediksi vs Aktual */}
      {isGen ? (
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1">
            <span className="text-[10px] text-slate-400 mr-0.5">5 AM:</span>
            {(ev.predictedMainDigits ?? []).map((d) => {
              const inActual2D = entry.actual2D.includes(d);
              const inActual4D = entry.actualRaw.replace(/\D/g, '').includes(d);
              return (
                <span
                  key={d}
                  className={`inline-flex h-5 w-5 items-center justify-center rounded border font-mono text-[11px] font-bold tabular-nums ${
                    inActual2D
                      ? 'border-emerald-300/70 bg-emerald-500/30 text-emerald-50'
                      : inActual4D
                        ? 'border-cyan-300/45 bg-cyan-500/20 text-cyan-100'
                        : 'border-white/10 bg-[#050B16] text-slate-300'
                  }`}
                >
                  {d}
                </span>
              );
            })}
          </div>
          {ev.isHit && ev.matchedValue && (
            <span className="font-mono text-[10px] font-semibold text-emerald-300">
              Masuk: {ev.matchedValue}
            </span>
          )}
        </div>
      ) : (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] text-slate-400 mr-0.5">2D:</span>
            {ev.predicted2D.map((num) => {
              const isExact = num === entry.actual2D;
              const isBB = !isExact && entry.actual2DBB !== entry.actual2D && num === entry.actual2DBB;
              return (
                <span
                  key={num}
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                    isExact
                      ? 'border-emerald-300/80 bg-emerald-500/35 text-white ring-1 ring-emerald-300/40'
                      : isBB
                        ? 'border-teal-300/70 bg-teal-500/30 text-teal-50'
                        : 'border-white/10 bg-[#050B16] text-slate-300'
                  }`}
                >
                  {num}
                  {isBB ? '↺' : ''}
                </span>
              );
            })}
          </div>
          {(ev.tier === '3D' || ev.tier === '4D' || ev.predicted3D.length > 0) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-400">
              <span>
                3D:{' '}
                <span className="font-mono tabular-nums">
                  {ev.predicted3D.map((n, idx) => (
                    <span
                      key={n}
                      className={
                        n === entry.actual3D
                          ? 'rounded bg-cyan-500/30 px-1 font-bold text-cyan-100'
                          : 'text-slate-300'
                      }
                    >
                      {n}
                      {idx < ev.predicted3D.length - 1 ? ', ' : ''}
                    </span>
                  ))}
                </span>
              </span>
              <span>
                4D:{' '}
                <span className="font-mono tabular-nums">
                  {ev.predicted4D.map((n, idx) => (
                    <span
                      key={n}
                      className={
                        n === entry.actual4D
                          ? 'rounded bg-amber-400/30 px-1 font-bold text-amber-100'
                          : 'text-slate-300'
                      }
                    >
                      {n}
                      {idx < ev.predicted4D.length - 1 ? ', ' : ''}
                    </span>
                  ))}
                </span>
              </span>
            </div>
          )}
        </div>
      )}

    </div>
  );
}

export function RecapPanel({
  payload,
  defaultLogicFilter = 'all',
  compact = false,
  defaultDaysRange = 7,
  onNotify,
}: RecapPanelProps) {
  const [daysRange, setDaysRange] = useState<number>(defaultDaysRange);
  const [logicFilter, setLogicFilter] = useState<LogicFilter>(defaultLogicFilter);
  const [marketFilter, setMarketFilter] = useState<'all' | PredixMarketKey>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [copied, setCopied] = useState(false);

  const recap = useMemo(
    () => buildRecapFromPayload(payload, daysRange),
    [payload, daysRange]
  );

  const filteredEntries = useMemo(() => {
    return recap.entries.filter((entry) => {
      if (marketFilter !== 'all' && entry.marketKey !== marketFilter) return false;
      if (statusFilter === 'hit') {
        return logicFilter === 'all' ? entry.anyHit : entry.evaluations[logicFilter].isHit;
      }
      if (statusFilter === 'miss') {
        return logicFilter === 'all' ? !entry.anyHit : !entry.evaluations[logicFilter].isHit;
      }
      return true;
    });
  }, [recap.entries, marketFilter, statusFilter, logicFilter]);

  // Statistik KPI mengikuti filter pasaran + logika yang sedang dipilih
  const kpi = useMemo(() => {
    const scopeEntries = recap.entries.filter(
      (e) => marketFilter === 'all' || e.marketKey === marketFilter
    );
    const total = scopeEntries.length;

    if (logicFilter === 'all') {
      const hitsAny = scopeEntries.filter((e) => e.anyHit).length;
      const rate = total > 0 ? Math.round((hitsAny / total) * 100) : 0;
      const statsList = (['hedge100', 'crowd100', 'generator'] as RecapLogicKey[]).map((k) => {
        const h = scopeEntries.filter((e) => e.evaluations[k].isHit).length;
        return {
          key: k,
          label: recap.statsByLogic[k].logicLabel,
          hits: h,
          total,
          rate: total > 0 ? Math.round((h / total) * 100) : 0,
        };
      });
      const best = [...statsList].sort((a, b) => b.hits - a.hits)[0];
      return {
        total,
        hits: hitsAny,
        misses: Math.max(0, total - hitsAny),
        rate,
        subLabel: 'Minimal 1 logika kena',
        bestLabel: best ? `${best.label.replace(' (5 AM)', '')} (${best.hits}/${total})` : '-',
        breakdown: statsList,
      };
    }

    const hits = scopeEntries.filter((e) => e.evaluations[logicFilter].isHit).length;
    const c4 = scopeEntries.filter((e) => e.evaluations[logicFilter].tier === '4D').length;
    const c3 = scopeEntries.filter((e) => e.evaluations[logicFilter].tier === '3D').length;
    const c2 = scopeEntries.filter((e) => e.evaluations[logicFilter].tier === '2D').length;
    const c2bb = scopeEntries.filter((e) => e.evaluations[logicFilter].tier === '2D_BB').length;
    return {
      total,
      hits,
      misses: Math.max(0, total - hits),
      rate: total > 0 ? Math.round((hits / total) * 100) : 0,
      subLabel: `4D:${c4} · 3D:${c3} · 2D:${c2}${logicFilter !== 'generator' ? ` · BB:${c2bb}` : ''}`,
      bestLabel:
        c4 > 0 ? '4D' : c3 > 0 ? '3D' : c2 > 0 ? '2D' : c2bb > 0 ? '2D BB' : 'Belum ada',
      breakdown: [],
    };
  }, [recap, marketFilter, logicFilter]);

  // Kelompokkan berdasarkan tanggal agar langsung kelihatan Tadi / Semalam / Kemarin
  const groupedByDate = useMemo(() => {
    const groups: Array<{ date: string; shortDateLabel: string; entries: RecapDrawEntry[] }> = [];
    const map = new Map<string, RecapDrawEntry[]>();

    for (const entry of filteredEntries) {
      let arr = map.get(entry.date);
      if (!arr) {
        arr = [];
        map.set(entry.date, arr);
        groups.push({ date: entry.date, shortDateLabel: entry.shortDateLabel, entries: arr });
      }
      arr.push(entry);
    }

    return groups;
  }, [filteredEntries]);

  async function handleCopy() {
    const text = formatRecapCopyText(recap, logicFilter);
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopied(true);
      onNotify('Recap hasil prediksi berhasil disalin.');
      window.setTimeout(() => setCopied(false), 1600);
    }
  }

  const activeLogics: RecapLogicKey[] =
    logicFilter === 'all' ? ['hedge100', 'crowd100', 'generator'] : [logicFilter];

  return (
    <section
      aria-label="Recap Prediksi Kena atau Lewat"
      className="rounded-xl border border-white/15 bg-[#0B1220]/75 p-3.5 sm:p-4 backdrop-blur-md space-y-3.5"
    >
      {/* Header */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-emerald-300" aria-hidden="true" />
            <h2 className="text-sm sm:text-base font-bold text-white">
              {compact ? 'Recap 5 Angka Main (BBFS)' : 'Recap Prediksi · Kena / Lewat'}
            </h2>
          </div>
          <p className="text-[11px] text-slate-400">
            Cek otomatis apakah prediksi <strong className="text-slate-200">tadi, semalam, &amp; kemarin</strong> kena atau lewat (dihitung dari data sebelum keluaran).
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div
            role="group"
            aria-label="Rentang hari recap"
            className="inline-flex items-center rounded-lg border border-white/15 bg-[#070D16]/90 p-0.5 text-[11px] font-semibold"
          >
            {DAY_OPTIONS.map((d) => {
              const active = daysRange === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDaysRange(d)}
                  className={`rounded-md px-2 py-1 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'border border-cyan-400/50 bg-cyan-500/25 text-white'
                      : 'border border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {d}H
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-semibold text-slate-100 hover:bg-white/[0.12] cursor-pointer whitespace-nowrap"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {copied ? 'Disalin' : 'Salin'}
          </button>
        </div>
      </div>

      {/* KPI Ringkas */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-lg border border-emerald-400/25 bg-emerald-500/[0.07] px-3 py-2">
          <div className="text-[10px] font-medium uppercase tracking-wide text-emerald-200/80">
            Kena
          </div>
          <div className="mt-0.5 font-mono text-lg font-extrabold text-white tabular-nums leading-tight">
            {kpi.hits}
            <span className="text-xs font-medium text-slate-400">/{kpi.total}</span>
          </div>
          <div className="mt-0.5 text-[9px] text-emerald-200/80 truncate">{kpi.subLabel}</div>
        </div>

        <div className="rounded-lg border border-cyan-400/25 bg-cyan-500/[0.07] px-3 py-2">
          <div className="text-[10px] font-medium uppercase tracking-wide text-cyan-200/80">
            Akurasi
          </div>
          <div className="mt-0.5 font-mono text-lg font-extrabold text-cyan-100 tabular-nums leading-tight">
            {kpi.rate}%
          </div>
          <div className="mt-0.5 text-[9px] text-slate-400 tabular-nums">
            Lewat: {kpi.misses} keluaran
          </div>
        </div>

        <div className="rounded-lg border border-amber-300/25 bg-amber-400/[0.07] px-3 py-2">
          <div className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-amber-200/80">
            <Trophy className="h-3 w-3" aria-hidden="true" />
            Terbaik
          </div>
          <div className="mt-0.5 text-xs sm:text-sm font-bold text-amber-100 leading-tight truncate">
            {kpi.bestLabel}
          </div>
          <div className="mt-0.5 text-[9px] text-slate-400">
            {daysRange} hari terakhir
          </div>
        </div>
      </div>

      {/* Perbandingan 3 Logika (saat mode Semua) */}
      {!compact && logicFilter === 'all' && kpi.breakdown.length > 0 && (
        <div className="grid grid-cols-3 gap-2 text-[10px]">
          {kpi.breakdown.map((b) => (
            <button
              key={b.key}
              type="button"
              onClick={() => setLogicFilter(b.key)}
              className="rounded-lg border border-white/10 bg-[#070D16]/70 px-2.5 py-2 text-left transition-colors hover:border-cyan-400/40 cursor-pointer"
            >
              <div className="truncate font-semibold text-slate-200">
                {b.label.replace(' (5 AM)', '')}
              </div>
              <div className="mt-0.5 flex items-baseline justify-between gap-1 font-mono tabular-nums">
                <span className="font-bold text-emerald-300">
                  {b.hits}/{b.total}
                </span>
                <span className="text-slate-400">{b.rate}%</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Filter Bar */}
      <div className="space-y-2">
        {!compact && (
          <div className="no-scrollbar flex flex-nowrap overflow-x-auto items-center gap-1.5 pb-0.5">
            {(
              [
                { id: 'all', label: 'Semua Logika' },
                { id: 'hedge100', label: 'HEDGE 100%' },
                { id: 'crowd100', label: 'crowd100%' },
                { id: 'generator', label: '5 Angka Main' },
              ] as const
            ).map((item) => {
              const active = logicFilter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLogicFilter(item.id)}
                  className={`shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'border-amber-300/50 bg-amber-400/18 text-amber-50'
                      : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.09]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="no-scrollbar flex flex-nowrap overflow-x-auto items-center gap-1.5 pb-0.5">
            <button
              type="button"
              onClick={() => setMarketFilter('all')}
              className={`shrink-0 whitespace-nowrap rounded-md border px-2 py-1 text-[10px] font-bold tracking-wide cursor-pointer ${
                marketFilter === 'all'
                  ? 'border-cyan-400/55 bg-cyan-500/25 text-white'
                  : 'border-white/10 bg-[#0D1626]/70 text-slate-300'
              }`}
            >
              SEMUA
            </button>
            {recap.marketStats.map((m) => (
              <button
                key={m.marketKey}
                type="button"
                onClick={() => setMarketFilter(m.marketKey)}
                className={`shrink-0 whitespace-nowrap rounded-md border px-2 py-1 text-[10px] font-bold tracking-wide cursor-pointer ${
                  marketFilter === m.marketKey
                    ? 'border-cyan-400/55 bg-cyan-500/25 text-white'
                    : 'border-white/10 bg-[#0D1626]/70 text-slate-300'
                }`}
              >
                {m.tabLabel}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center rounded-md border border-white/12 bg-[#070D16]/80 p-0.5 text-[10px] font-semibold shrink-0">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'hit', label: 'Kena' },
                { id: 'miss', label: 'Lewat' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStatusFilter(s.id)}
                className={`rounded px-2 py-0.5 cursor-pointer ${
                  statusFilter === s.id
                    ? s.id === 'hit'
                      ? 'bg-emerald-500/30 text-emerald-100'
                      : s.id === 'miss'
                        ? 'bg-rose-500/25 text-rose-100'
                        : 'bg-white/15 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* List Hasil per Tanggal */}
      {groupedByDate.length === 0 ? (
        <div className="rounded-lg border border-white/10 bg-white/[0.03] p-6 text-center text-xs text-slate-400">
          Tidak ada data recap yang cocok dengan filter ini.
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map((group) => (
            <div key={group.date} className="space-y-2">
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1">
                <span className="text-xs font-bold text-slate-100">
                  {group.entries[0]?.relativeLabel === 'Malam Ini' ||
                  group.entries[0]?.relativeLabel === 'Tadi Siang'
                    ? 'Hari Ini'
                    : group.entries[0]?.relativeLabel === 'Semalam' ||
                        group.entries[0]?.relativeLabel === 'Kemarin'
                      ? 'Kemarin / Semalam'
                      : group.entries[0]?.relativeLabel}{' '}
                  <span className="font-mono font-medium text-slate-400">
                    · {group.date}
                  </span>
                </span>
                <span className="text-[10px] text-slate-400 tabular-nums">
                  {group.entries.length} keluaran
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {group.entries.map((entry) => {
                  const badgeCls = MARKET_BADGE[entry.accent] ?? MARKET_BADGE.cyan;
                  const overallHit =
                    logicFilter === 'all'
                      ? entry.anyHit
                      : entry.evaluations[logicFilter].isHit;

                  return (
                    <article
                      key={entry.id}
                      className={`rounded-xl border p-3 space-y-2.5 transition-colors ${
                        overallHit
                          ? 'border-emerald-400/35 bg-[#081520]/90'
                          : 'border-white/10 bg-[#080F1E]/85'
                      }`}
                    >
                      {/* Top row: Pasaran + Relative Label + Angka Keluar */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${badgeCls}`}
                            >
                              {entry.tabLabel}
                            </span>
                            <span className="rounded bg-white/[0.07] px-1.5 py-0.5 text-[10px] font-semibold text-slate-200">
                              {entry.relativeLabel}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {entry.shortDateLabel} · {entry.drawTimeLabel}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-[9px] uppercase tracking-wider text-slate-400">
                            Keluar
                          </div>
                          <div className="font-mono text-lg font-extrabold tracking-[0.12em] text-white tabular-nums leading-none mt-0.5">
                            {entry.actualRaw}
                          </div>
                        </div>
                      </div>

                      {/* Evaluasi per logika */}
                      <div className="space-y-1.5">
                        {activeLogics.map((lKey) => (
                          <EvaluationRow
                            key={lKey}
                            entry={entry}
                            ev={entry.evaluations[lKey]}
                          />
                        ))}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
