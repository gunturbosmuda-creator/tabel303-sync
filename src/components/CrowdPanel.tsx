import { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Ban,
  Flame,
  Grid3x3,
  ShieldCheck,
} from 'lucide-react';
import type {
  CrowdAuditEntry,
  CrowdReferencePair,
  CrowdResult,
  CrowdZoneStatus,
} from '../engines/crowdEngine';

interface CrowdPanelProps {
  result: CrowdResult;
  selectedNumber: string;
  onSelectNumber: (num: string) => void;
  noTwoStage?: boolean;
  hedgeLabel?: string;
}

type CrowdHeatmapFilter = 'all' | 'super_crowd' | 'mid_crowd' | 'blocked_hedge';

function crowdCellClasses(
  zone: CrowdZoneStatus,
  blockedInHedge: boolean,
  selected: boolean,
  dimmed: boolean
): string {
  const base =
    'relative flex min-h-[38px] flex-col items-center justify-center rounded-lg border py-1.5 text-xs font-semibold tabular-nums transition-all cursor-pointer select-none';
  const ring = selected ? ' ring-2 ring-white/85 scale-[1.03] z-10' : '';
  const dim = dimmed ? ' opacity-20' : ' hover:brightness-110';

  if (zone === 'super_crowd') {
    return `${base} border-red-400/70 bg-gradient-to-br from-red-600/45 to-rose-500/35 text-red-50${ring}${dim}`;
  }
  if (zone === 'mid_crowd') {
    return `${base} border-orange-400/60 bg-gradient-to-br from-orange-500/35 to-amber-500/25 text-orange-100${ring}${dim}`;
  }
  if (blockedInHedge) {
    return `${base} border-rose-300/30 bg-rose-500/10 text-rose-200${ring}${dim}`;
  }
  return `${base} border-white/10 bg-white/[0.04] text-slate-400${ring}${dim}`;
}

function zoneBadge(zone: CrowdZoneStatus): { label: string; className: string } {
  if (zone === 'super_crowd') {
    return {
      label: 'Super Crowd (Merah)',
      className: 'border-red-400/50 bg-red-500/25 text-red-100',
    };
  }
  if (zone === 'mid_crowd') {
    return {
      label: 'Crowd Menengah (Oranye)',
      className: 'border-orange-400/50 bg-orange-500/20 text-orange-100',
    };
  }
  return {
    label: 'Netral / Sepi',
    className: 'border-white/15 bg-white/10 text-slate-300',
  };
}

function hedgeComparisonBadge(
  entry: {
    blockedInHedge: boolean;
    hedgeStatus: string;
    hedgePair: 'HEDGE' | 'SPLIT' | null;
  },
  hedgeLabel = 'logika hedge'
): { label: string; className: string } {
  if (entry.blockedInHedge) {
    return {
      label:
        entry.hedgePair === 'SPLIT'
          ? `Terblokir di ${hedgeLabel} (masuk SPLIT)`
          : `Terblokir di ${hedgeLabel}`,
      className: 'border-red-400/50 bg-red-500/20 text-red-100',
    };
  }
  if (entry.hedgePair === 'HEDGE') {
    return {
      label: `Lolos ${hedgeLabel} (Pasangan HEDGE)`,
      className: 'border-emerald-400/45 bg-emerald-500/20 text-emerald-100',
    };
  }
  return {
    label: `Tidak terblokir di ${hedgeLabel}`,
    className: 'border-cyan-400/35 bg-cyan-500/15 text-cyan-100',
  };
}

function ReferencePairCard({
  pair,
  onPickNumber,
}: {
  pair: CrowdReferencePair;
  onPickNumber: (num: string) => void;
}) {
  return (
    <div className="rounded-xl border border-red-400/30 bg-gradient-to-br from-red-500/[0.1] to-orange-500/[0.06] p-3.5 backdrop-blur-md space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold tracking-wide uppercase text-red-200">
          {pair.id} · Ref Crowd
        </span>
        <span className="text-[11px] text-slate-300 tabular-nums">
          {pair.allocationPercent}% · {pair.allocationUnits} unit
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onPickNumber(pair.a)}
          className="rounded-lg border border-red-300/45 bg-red-500/20 px-2 py-2 text-center transition-colors hover:bg-red-500/30 cursor-pointer space-y-1"
        >
          <div className="text-base font-bold text-red-50 tabular-nums">{pair.a}</div>
          <div className="text-[10px] text-red-200/90 tabular-nums">
            Skor {pair.scoreA}
          </div>
          <div
            className={`inline-block rounded px-1.5 py-0.5 text-[9px] font-semibold ${
              pair.blockedAInHedge
                ? 'bg-red-900/70 text-red-100 border border-red-400/40'
                : 'bg-emerald-900/60 text-emerald-100 border border-emerald-400/40'
            }`}
          >
            {pair.blockedAInHedge ? 'Blokir Hedge' : 'Bebas Hedge'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onPickNumber(pair.b)}
          className="rounded-lg border border-orange-300/45 bg-orange-500/20 px-2 py-2 text-center transition-colors hover:bg-orange-500/30 cursor-pointer space-y-1"
        >
          <div className="text-base font-bold text-orange-50 tabular-nums">{pair.b}</div>
          <div className="text-[10px] text-orange-200/90 tabular-nums">
            Skor {pair.scoreB}
          </div>
          <div
            className={`inline-block rounded px-1.5 py-0.5 text-[9px] font-semibold ${
              pair.blockedBInHedge
                ? 'bg-red-900/70 text-red-100 border border-red-400/40'
                : 'bg-emerald-900/60 text-emerald-100 border border-emerald-400/40'
            }`}
          >
            {pair.blockedBInHedge ? 'Blokir Hedge' : 'Bebas Hedge'}
          </div>
        </button>
      </div>

      <p className="text-[11px] leading-relaxed text-slate-300/90">{pair.reason}</p>
    </div>
  );
}

export function CrowdPanel({
  result,
  selectedNumber,
  onSelectNumber,
  noTwoStage = false,
  hedgeLabel = 'logika hedge',
}: CrowdPanelProps) {
  const [heatmapFilter, setHeatmapFilter] = useState<CrowdHeatmapFilter>('all');

  const hot3Bos = useMemo(
    () => result.entries.filter((e) => e.hotBosList.length >= 3),
    [result.entries]
  );
  const hot2Bos = useMemo(
    () => result.entries.filter((e) => e.hotBosList.length === 2),
    [result.entries]
  );
  const hot1Bos = useMemo(
    () => result.entries.filter((e) => e.hotBosList.length === 1),
    [result.entries]
  );

  const selectedEntry: CrowdAuditEntry | undefined = useMemo(
    () => result.entries.find((e) => e.number === selectedNumber),
    [result.entries, selectedNumber]
  );

  const maxHeadValue = useMemo(
    () =>
      Math.max(
        1,
        ...result.headDistribution.map((d) => d.superCount + d.midCount)
      ),
    [result.headDistribution]
  );

  const maxTailValue = useMemo(
    () =>
      Math.max(
        1,
        ...result.tailDistribution.map((d) => d.superCount + d.midCount)
      ),
    [result.tailDistribution]
  );

  return (
    <div className="space-y-5">
      {/* Ringkasan Zona Crowd & Alur 2 Tahap Dibalik */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-md space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">
              Statistik CrowdScore (00–99)
            </h2>
            <span className="text-[10px] text-slate-400 tabular-nums">
              Ambang Super ≥ {result.stats.superThresholdUsed}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg border border-red-400/40 bg-red-500/15 p-2.5">
              <div className="text-red-200">Super Crowd</div>
              <div className="mt-0.5 text-lg font-bold text-red-100 tabular-nums">
                {result.stats.superCrowdCount} ({result.stats.superCrowdPercent}%)
              </div>
              <div className="text-[10px] text-red-200/80 tabular-nums">
                {result.stats.superBlockedInHedgeCount} terblokir di Hedge
              </div>
            </div>

            <div className="rounded-lg border border-orange-400/40 bg-orange-500/15 p-2.5">
              <div className="text-orange-200">Crowd Menengah</div>
              <div className="mt-0.5 text-lg font-bold text-orange-100 tabular-nums">
                {result.stats.midCrowdCount} ({result.stats.midCrowdPercent}%)
              </div>
              <div className="text-[10px] text-orange-200/80 tabular-nums">
                {result.stats.midBlockedInHedgeCount} terblokir di Hedge
              </div>
            </div>

            <div className="rounded-lg border border-rose-400/30 bg-rose-500/10 p-2.5">
              <div className="text-rose-200">Total Blokir Hedge</div>
              <div className="mt-0.5 text-lg font-bold text-rose-100 tabular-nums">
                {result.stats.blockedInHedgeCount} angka
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-white/[0.04] p-2.5">
              <div className="text-slate-300">Netral / Sepi</div>
              <div className="mt-0.5 text-lg font-bold text-slate-200 tabular-nums">
                {result.stats.neutralCount} angka
              </div>
            </div>
          </div>

          <div className="space-y-1.5 border-t border-white/10 pt-2.5 text-[11px]">
            {result.stats.perBos.map((pb) => (
              <div key={pb.id} className="flex items-center justify-between text-slate-300">
                <span className="font-medium text-slate-200">{pb.name}</span>
                <span className="tabular-nums">
                  Panas {pb.hotCount} · Sedikit {pb.sedikitCount} · Belum {pb.belumCount}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Alur 2 Tahap Dibalik atau Ringkasan Mode Langsung 100% */}
        {noTwoStage ? (
          <div className="lg:col-span-2 rounded-xl border border-orange-400/25 bg-white/[0.05] p-4 backdrop-blur-md space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-white">
                <Flame className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
                Mode Langsung (Tanpa Alur 2 Tahap)
              </h3>
              <span className="text-[11px] font-medium text-orange-200">
                SDY Pools = HK Lotto = HK Pools (1:1:1)
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 text-xs">
              <div className="rounded-lg border border-red-400/35 bg-red-500/[0.1] p-3">
                <div className="flex items-center justify-between">
                  <span className="text-red-200">Panas 3 Bos (+26)</span>
                  <span className="font-bold text-red-100 tabular-nums">{hot3Bos.length}</span>
                </div>
                <p className="mt-1 text-[11px] text-red-100/90 tabular-nums leading-relaxed">
                  {hot3Bos.length > 0
                    ? hot3Bos.map((x) => x.number).join(', ')
                    : 'Belum ada angka panas di 3 bos.'}
                </p>
              </div>

              <div className="rounded-lg border border-orange-400/35 bg-orange-500/[0.1] p-3">
                <div className="flex items-center justify-between">
                  <span className="text-orange-200">Panas 2 Bos (+14)</span>
                  <span className="font-bold text-orange-100 tabular-nums">{hot2Bos.length}</span>
                </div>
                <p className="mt-1 text-[11px] text-orange-100/90 tabular-nums leading-relaxed">
                  {hot2Bos.length > 0
                    ? hot2Bos.map((x) => x.number).join(', ')
                    : 'Belum ada angka panas di 2 bos.'}
                </p>
              </div>

              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
                <div className="flex items-center justify-between">
                  <span className="text-slate-300">Panas 1 Bos (+10)</span>
                  <span className="font-bold text-slate-100 tabular-nums">{hot1Bos.length}</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-300 tabular-nums leading-relaxed">
                  {hot1Bos.length > 0
                    ? `${hot1Bos.slice(0, 12).map((x) => x.number).join(', ')}${hot1Bos.length > 12 ? '…' : ''}`
                    : 'Tidak ada.'}
                </p>
              </div>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Tanpa bobot maju/balik dan tanpa bonus irisan lintas tahap. Badge blokir dibandingkan langsung dengan <span className="text-slate-200 font-medium">{hedgeLabel}</span>.
            </p>
          </div>
        ) : (
          <div className="lg:col-span-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {result.stages.map((stage) => (
              <div
                key={stage.stageNumber}
                className="rounded-xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-md space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-white">
                    <ArrowRightLeft className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
                    {stage.label}
                  </h3>
                  <span className="text-[11px] font-medium text-orange-200">
                    {stage.orderLabel}
                  </span>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-300">Irisan 3 Bos (+10 bonus)</span>
                      <span className="font-semibold text-orange-200 tabular-nums">
                        {stage.intersectionAllThree.length} angka
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-200 tabular-nums leading-relaxed">
                      {stage.intersectionAllThree.length > 0
                        ? `${stage.intersectionAllThree.slice(0, 18).join(', ')}${
                            stage.intersectionAllThree.length > 18 ? '…' : ''
                          }`
                        : 'Tidak ada irisan 3 kategori pada periode ini.'}
                    </p>
                  </div>

                  <div className="rounded-lg border border-red-400/30 bg-red-500/[0.08] p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-red-200">
                        Paling Banyak & Belum (+12 bonus)
                      </span>
                      <span className="font-semibold text-red-200 tabular-nums">
                        {stage.intersectionHotAndCold.length} angka
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-red-100/90 tabular-nums leading-relaxed">
                      {stage.intersectionHotAndCold.length > 0
                        ? `${stage.intersectionHotAndCold.slice(0, 18).join(', ')}${
                            stage.intersectionHotAndCold.length > 18 ? '…' : ''
                          }`
                        : 'Tidak ada irisan lintas tahap Paling Banyak vs Belum.'}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Daftar Super Crowd (Merah) & Crowd Menengah (Oranye) dengan Badge Perbandingan Hedge */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-red-400/35 bg-red-500/[0.06] p-4 backdrop-blur-md space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-red-200">
              <Flame className="h-4 w-4 text-red-300" aria-hidden="true" />
              Super Crowd — Zona Merah ({result.superCrowdList.length})
            </h2>
            <span className="text-[11px] text-red-200/80">Skor tertinggi</span>
          </div>

          {result.superCrowdList.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {result.superCrowdList.slice(0, 18).map((item) => (
                <button
                  key={item.number}
                  type="button"
                  onClick={() => onSelectNumber(item.number)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/50 bg-red-500/20 px-2.5 py-1.5 text-xs font-semibold text-red-50 hover:bg-red-500/30 cursor-pointer"
                >
                  <span className="tabular-nums font-bold">{item.number}</span>
                  <span className="text-[10px] text-red-200 tabular-nums">
                    {item.crowdScore}
                  </span>
                  {item.blockedInHedge && (
                    <span
                      title={`Terblokir di ${hedgeLabel}`}
                      className="rounded bg-red-950/80 border border-red-300/40 px-1 py-0.5 text-[9px] text-red-100"
                    >
                      Blokir Hedge
                    </span>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-300">
              Belum ada angka yang melewati ambang Super Crowd pada periode ini.
            </p>
          )}
        </div>

        <div className="rounded-xl border border-orange-400/35 bg-orange-500/[0.06] p-4 backdrop-blur-md space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-orange-200">
              <Ban className="h-4 w-4 text-orange-300" aria-hidden="true" />
              Crowd Menengah — Zona Oranye ({result.midCrowdList.length})
            </h2>
            <span className="text-[11px] text-orange-200/80">Tekanan moderat</span>
          </div>

          {result.midCrowdList.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {result.midCrowdList.slice(0, 18).map((item) => (
                <button
                  key={item.number}
                  type="button"
                  onClick={() => onSelectNumber(item.number)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-orange-400/45 bg-orange-500/20 px-2.5 py-1.5 text-xs font-semibold text-orange-50 hover:bg-orange-500/30 cursor-pointer"
                >
                  <span className="tabular-nums font-bold">{item.number}</span>
                  <span className="text-[10px] text-orange-200 tabular-nums">
                    {item.crowdScore}
                  </span>
                  {item.blockedInHedge && (
                    <span
                      title={`Terblokir di ${hedgeLabel}`}
                      className="rounded bg-red-950/75 border border-red-300/35 px-1 py-0.5 text-[9px] text-red-100"
                    >
                      Blokir Hedge
                    </span>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-300">
              Tidak ada angka pada kategori Crowd Menengah untuk periode ini.
            </p>
          )}
        </div>
      </section>

      {/* 3 Pasangan Referensi Teratas dari Zona Crowd */}
      <section className="rounded-xl border border-red-400/25 bg-gradient-to-br from-red-500/[0.05] to-orange-500/[0.04] p-4 backdrop-blur-md space-y-3">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-red-100">
            <Flame className="h-4 w-4 text-orange-300" aria-hidden="true" />
            3 Pasangan Referensi Zona Crowd (Analisis Eksposur / Split / CAP Bandar)
          </h2>
          <span className="text-[11px] text-slate-300">
            Deterministik · bukan rekomendasi acak
          </span>
        </div>

        {result.referencePairs.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {result.referencePairs.map((pair) => (
              <ReferencePairCard
                key={pair.id}
                pair={pair}
                onPickNumber={onSelectNumber}
              />
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-300">
            Data zona crowd belum cukup untuk membentuk pasangan referensi.
          </p>
        )}

        <div className="grid grid-cols-2 gap-3 border-t border-white/10 pt-3 sm:grid-cols-4 text-xs">
          <div>
            <div className="text-[11px] text-slate-400">Total CAP Eksposur</div>
            <div className="mt-0.5 text-sm font-bold text-white tabular-nums">
              {result.capRule.totalBudgetUnits} unit
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">
              Porsi Rata ({result.capRule.totalPairs} pasangan)
            </div>
            <div className="mt-0.5 text-sm font-bold text-orange-200 tabular-nums">
              {result.capRule.unitsPerPair} unit ({result.capRule.percentPerPair}%)
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">
              Stop-Loss ({result.capRule.stopLossPercent}%)
            </div>
            <div className="mt-0.5 text-sm font-bold text-red-200 tabular-nums">
              {result.capRule.stopLossUnits} unit
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Eksposur Maks / Angka</div>
            <div className="mt-0.5 text-sm font-bold text-amber-200 tabular-nums">
              {result.capRule.maxExposurePerNumber} unit
            </div>
          </div>
        </div>
      </section>

      {/* Distribusi Kepala (0-9) & Ekor (0-9) */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-md space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">
              Distribusi Kepala Crowd (0–9)
            </h2>
            <div className="flex items-center gap-3 text-[10px] text-slate-300">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-red-500" /> Super
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-orange-400" /> Menengah
              </span>
            </div>
          </div>
          <div className="space-y-1.5">
            {result.headDistribution.map((d) => (
              <div key={d.digit} className="flex items-center gap-2 text-[11px]">
                <span className="w-5 font-bold text-slate-200 tabular-nums">
                  {d.digit}x
                </span>
                <div className="flex-1 flex h-2.5 w-full rounded bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-red-500"
                    style={{ width: `${(d.superCount / maxHeadValue) * 100}%` }}
                  />
                  <div
                    className="h-full bg-orange-400"
                    style={{ width: `${(d.midCount / maxHeadValue) * 100}%` }}
                  />
                </div>
                <span className="w-14 text-right text-slate-300 tabular-nums">
                  {d.superCount} / {d.midCount}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-md space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">
              Distribusi Ekor Crowd (0–9)
            </h2>
            <div className="flex items-center gap-3 text-[10px] text-slate-300">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-red-500" /> Super
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-orange-400" /> Menengah
              </span>
            </div>
          </div>
          <div className="space-y-1.5">
            {result.tailDistribution.map((d) => (
              <div key={d.digit} className="flex items-center gap-2 text-[11px]">
                <span className="w-5 font-bold text-slate-200 tabular-nums">
                  x{d.digit}
                </span>
                <div className="flex-1 flex h-2.5 w-full rounded bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-red-500"
                    style={{ width: `${(d.superCount / maxTailValue) * 100}%` }}
                  />
                  <div
                    className="h-full bg-orange-400"
                    style={{ width: `${(d.midCount / maxTailValue) * 100}%` }}
                  />
                </div>
                <span className="w-14 text-right text-slate-300 tabular-nums">
                  {d.superCount} / {d.midCount}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Heatmap 00–99 & Audit CrowdScore(x) */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-4">
        <div className="xl:col-span-3 rounded-xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-md space-y-3">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Grid3x3 className="h-4 w-4 text-orange-300" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-white">
                Heatmap CrowdScore 00–99
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'super_crowd', label: 'Super Crowd' },
                  { id: 'mid_crowd', label: 'Crowd Menengah' },
                  { id: 'blocked_hedge', label: 'Blokir Hedge' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setHeatmapFilter(tab.id)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    heatmapFilter === tab.id
                      ? 'border-orange-400/60 bg-orange-500/25 text-white'
                      : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.1]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
          <div className="grid min-w-[380px] grid-cols-10 gap-1 sm:min-w-0 sm:gap-1.5">
            {result.entries.map((entry) => {
              const dimmed =
                heatmapFilter === 'super_crowd'
                  ? entry.zone !== 'super_crowd'
                  : heatmapFilter === 'mid_crowd'
                    ? entry.zone !== 'mid_crowd'
                    : heatmapFilter === 'blocked_hedge'
                      ? !entry.blockedInHedge
                      : false;
              return (
                <button
                  key={entry.number}
                  type="button"
                  onClick={() => onSelectNumber(entry.number)}
                  className={crowdCellClasses(
                    entry.zone,
                    entry.blockedInHedge,
                    selectedNumber === entry.number,
                    dimmed
                  )}
                  title={`${entry.number} — ${entry.scoreBreakdown}`}
                >
                  <span>{entry.number}</span>
                  <span className="mt-0.5 text-[8px] font-medium leading-none opacity-85">
                    {entry.inRefPair
                      ? entry.inRefPair
                      : entry.crowdScore > 0
                        ? entry.crowdScore
                        : '0'}
                  </span>
                </button>
              );
            })}
          </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-white/10 pt-2.5 text-[11px] text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded border border-red-400/70 bg-red-500/45" />
              Super Crowd (Merah)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded border border-orange-400/60 bg-orange-500/35" />
              Crowd Menengah (Oranye)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded border border-white/20 bg-white/10" />
              Netral / Sepi
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-400">
              Angka kecil di bawah sel = CrowdScore / Ref Pair (C1–C3)
            </span>
          </div>
        </div>

        {/* Detail Audit CrowdScore(x) + Badge Perbandingan logika hedge */}
        <aside className="rounded-xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-md space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">Audit CrowdScore</h3>
            <span className="text-2xl font-bold text-white tabular-nums">
              {selectedNumber}
            </span>
          </div>

          {selectedEntry && (
            <>
              <div className="flex flex-col gap-1.5">
                <span
                  className={`inline-block rounded-md border px-2 py-1 text-[11px] font-semibold ${
                    zoneBadge(selectedEntry.zone).className
                  }`}
                >
                  {zoneBadge(selectedEntry.zone).label}
                  {selectedEntry.inRefPair ? ` · ${selectedEntry.inRefPair}` : ''}
                </span>

                <span
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-semibold ${
                    hedgeComparisonBadge(selectedEntry, hedgeLabel).className
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {hedgeComparisonBadge(selectedEntry, hedgeLabel).label}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-center text-xs">
                <div className="rounded-lg border border-white/10 bg-white/[0.04] p-2">
                  <div className="text-[10px] text-slate-400">CrowdScore</div>
                  <div className="text-base font-bold text-red-200 tabular-nums">
                    {selectedEntry.crowdScore}
                  </div>
                </div>
                {noTwoStage ? (
                  <>
                    <div className="rounded-lg border border-white/10 bg-white/[0.04] p-2">
                      <div className="text-[10px] text-slate-400">Frekuensi</div>
                      <div className="text-base font-bold text-orange-200 tabular-nums">
                        {selectedEntry.totalHotFreq}×
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-white/[0.04] p-2">
                      <div className="text-[10px] text-slate-400">Bos Panas</div>
                      <div className="text-base font-bold text-amber-200 tabular-nums">
                        {selectedEntry.hotBosList.length}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="rounded-lg border border-white/10 bg-white/[0.04] p-2">
                      <div className="text-[10px] text-slate-400">Tahap 1</div>
                      <div className="text-base font-bold text-orange-200 tabular-nums">
                        {selectedEntry.stage1Score}
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-white/[0.04] p-2">
                      <div className="text-[10px] text-slate-400">Tahap 2</div>
                      <div className="text-base font-bold text-amber-200 tabular-nums">
                        {selectedEntry.stage2Score}
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="rounded-lg border border-white/10 bg-[#080F1E] p-2.5 text-[11px] font-mono leading-relaxed text-slate-200">
                {selectedEntry.scoreBreakdown}
              </div>

              <div className="space-y-1.5 text-xs text-slate-300">
                <div>
                  <span className="font-medium text-red-300">Paling Banyak:</span>{' '}
                  {selectedEntry.hotBosList.length > 0
                    ? selectedEntry.hotBosList
                        .map((h) => `${h.bos} (${h.count}×)`)
                        .join(', ')
                    : 'Tidak ada'}
                </div>
                <div>
                  <span className="font-medium text-orange-300">Sedikit:</span>{' '}
                  {selectedEntry.sedikitBosList.length > 0
                    ? selectedEntry.sedikitBosList.join(', ')
                    : 'Tidak ada'}
                </div>
                <div>
                  <span className="font-medium text-emerald-300">Belum (0×):</span>{' '}
                  {selectedEntry.belumBosList.length > 0
                    ? selectedEntry.belumBosList.join(', ')
                    : 'Tidak ada'}
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-white/[0.04] p-2.5 text-[11px] leading-relaxed text-slate-200">
                <span className="font-semibold text-white">Penjelasan:</span>{' '}
                {selectedEntry.reason}
              </div>
            </>
          )}
        </aside>
      </section>
    </div>
  );
}
