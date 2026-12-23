import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Check, Clock, Copy, Sparkles } from 'lucide-react';
import {
  buildBosPredictions,
  formatAllBosCopyText,
  getCurrentWibClockLabel,
  type BosPredictionCardData,
} from '../engines/bosPredictionBuilder';
import type { PredixConfig, PredixDataset } from '../engines/types';

interface BosPredictionPanelProps {
  logicId: string;
  logicName: string;
  dataset: PredixDataset;
  config: PredixConfig;
  result: unknown;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

function accentClasses(accent: BosPredictionCardData['accent']) {
  if (accent === 'amber') {
    return {
      border: 'border-amber-400/35 bg-amber-500/[0.06]',
      title: 'text-amber-200',
      badge: 'border-amber-400/40 bg-amber-500/20 text-amber-100',
      headline: 'text-amber-100',
    };
  }
  if (accent === 'emerald') {
    return {
      border: 'border-emerald-400/35 bg-emerald-500/[0.06]',
      title: 'text-emerald-200',
      badge: 'border-emerald-400/40 bg-emerald-500/20 text-emerald-100',
      headline: 'text-emerald-100',
    };
  }
  return {
    border: 'border-cyan-400/35 bg-cyan-500/[0.06]',
    title: 'text-cyan-200',
    badge: 'border-cyan-400/40 bg-cyan-500/20 text-cyan-100',
    headline: 'text-cyan-100',
  };
}

function pairToneClasses(tone: BosPredictionCardData['pairs'][number]['tone']) {
  if (tone === 'amber') return 'border-amber-400/40 bg-amber-500/15 text-amber-100';
  if (tone === 'rose') return 'border-rose-400/40 bg-rose-500/15 text-rose-100';
  if (tone === 'indigo') return 'border-indigo-400/40 bg-indigo-500/15 text-indigo-100';
  if (tone === 'cyan') return 'border-cyan-400/40 bg-cyan-500/15 text-cyan-100';
  return 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100';
}

function statusPillClasses(status: BosPredictionCardData['status']) {
  if (status === 'window') return 'border-amber-400/50 bg-amber-500/20 text-amber-100';
  if (status === 'next_day') return 'border-emerald-400/45 bg-emerald-500/15 text-emerald-100';
  return 'border-sky-400/40 bg-sky-500/15 text-sky-100';
}

async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback di bawah
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function BosPredictionPanel({
  logicId,
  logicName,
  dataset,
  config,
  result,
  onNotify,
}: BosPredictionPanelProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Perbarui jam WIB & hitung mundur setiap 30 detik
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const clockLabel = useMemo(() => getCurrentWibClockLabel(nowMs), [nowMs]);

  const cards = useMemo(
    () =>
      buildBosPredictions({
        logicId,
        logicName,
        dataset,
        config,
        result,
        nowMs,
      }),
    [logicId, logicName, dataset, config, result, nowMs]
  );

  async function handleCopyCard(card: BosPredictionCardData) {
    const ok = await copyText(card.copyText);
    if (ok) {
      setCopiedKey(card.key);
      window.setTimeout(() => setCopiedKey(null), 1600);
      onNotify(
        logicId === 'logika_funny'
          ? `${card.title} disalin: ${card.copyText}`
          : `Hasil prediksi ${card.title} (${card.targetDate}) disalin.`
      );
    } else {
      onNotify(`Gagal menyalin ${card.title}.`, 'error');
    }
  }

  async function handleCopyAll() {
    const ok = await copyText(formatAllBosCopyText(cards, logicName));
    if (ok) {
      setCopiedKey('all');
      window.setTimeout(() => setCopiedKey(null), 1600);
      onNotify(`Hasil prediksi 3 Bos (${logicName}) berhasil disalin.`);
    } else {
      onNotify('Gagal menyalin hasil 3 Bos.', 'error');
    }
  }

  const isFunny = logicId === 'logika_funny';

  return (
    <section
      aria-label={`Hasil Prediksi per Bos (${logicName})`}
      className="rounded-xl border border-white/15 bg-[#0B1220]/70 p-4 backdrop-blur-md space-y-3.5"
    >
      {/* Header */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-4 w-4 text-cyan-300" aria-hidden="true" />
            <h2 className="text-sm sm:text-base font-bold text-white">
              Hasil Prediksi · 3 Bos ({logicName})
            </h2>
            <span className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-2 py-0.5 font-mono text-[11px] text-slate-200 tabular-nums">
              <Clock className="h-3 w-3 text-cyan-300" aria-hidden="true" />
              {clockLabel}
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            Tanggal &amp; jam rilis otomatis menyesuaikan waktu Asia/Jakarta (WIB) serta keluaran resmi terakhir masing-masing Bos (100% deterministik).
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleCopyAll()}
          className="inline-flex items-center justify-center gap-1.5 self-start rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-100 transition-colors hover:bg-cyan-500/25 cursor-pointer"
        >
          {copiedKey === 'all' ? (
            <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
          ) : (
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {copiedKey === 'all' ? 'Tersalin' : 'Salin Semua (3 Bos)'}
        </button>
      </div>

      {/* 3 Bos Sections */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {cards.map((card) => {
          const theme = accentClasses(card.accent);
          const isCopied = copiedKey === card.key;
          return (
            <article
              key={card.key}
              className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 backdrop-blur-md ${theme.border}`}
            >
              <div className="space-y-2.5">
                {/* Bos Title & Status */}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className={`text-sm font-bold tracking-tight ${theme.title}`}>
                      {card.title}
                    </h3>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-200 font-medium">
                      <CalendarClock className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                      <span>
                        {card.targetDateLong} ·{' '}
                        <span className="font-mono font-bold text-white">
                          {card.drawTimeLabel}
                        </span>
                      </span>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${statusPillClasses(
                      card.status
                    )}`}
                  >
                    {card.statusLabel}
                  </span>
                </div>

                {/* Countdown & Latest Result */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5 text-[11px]">
                  <span className="text-slate-300">
                    Jadwal: <strong className="text-white tabular-nums">{card.countdownLabel}</strong>
                  </span>
                  <span className="text-slate-400 tabular-nums">
                    Terakhir:{' '}
                    <strong className="font-mono text-slate-100">
                      {card.latestDrawRaw ?? '-'}
                    </strong>{' '}
                    {card.latestDrawDate ? `(${card.latestDrawDate.slice(0, 5)})` : ''}
                  </span>
                </div>

                {/* Headline Output */}
                <div className="rounded-lg border border-white/10 bg-[#080F1E]/80 px-3 py-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">
                    {card.headlineLabel}
                  </div>
                  <div
                    className={`mt-1 font-mono font-bold tabular-nums ${
                      isFunny
                        ? 'text-2xl tracking-[0.22em] text-amber-200'
                        : `text-sm sm:text-base ${theme.headline}`
                    }`}
                  >
                    {card.headlineValue}
                  </div>
                </div>

                {/* Pair Chips */}
                {card.pairs.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {card.pairs.map((p) => (
                      <span
                        key={p.tag}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${pairToneClasses(
                          p.tone
                        )}`}
                      >
                        <span className="text-[10px] opacity-80">{p.tag}</span>
                        <span>{p.value}</span>
                      </span>
                    ))}
                  </div>
                )}

                {/* Primary & Secondary Numbers */}
                <div className="space-y-1.5 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-slate-400 mr-0.5">
                      {isFunny ? 'Depan:' : 'Utama:'}
                    </span>
                    {card.primaryNumbers.length > 0 ? (
                      card.primaryNumbers.map((n) => (
                        <span
                          key={n}
                          className="rounded border border-white/15 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white tabular-nums"
                        >
                          {n}
                        </span>
                      ))
                    ) : (
                      <span className="text-slate-500">-</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-slate-400 mr-0.5">{card.secondaryLabel}:</span>
                    {card.secondaryNumbers.length > 0 ? (
                      card.secondaryNumbers.map((n) => (
                        <span
                          key={n}
                          className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 font-mono text-[11px] text-slate-300 tabular-nums"
                        >
                          {n}
                        </span>
                      ))
                    ) : (
                      <span className="text-slate-500">-</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                <span className="text-[10px] leading-snug text-slate-400 line-clamp-2">
                  {card.note}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyCard(card)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-slate-100 transition-colors hover:bg-white/[0.12] cursor-pointer"
                >
                  {isCopied ? (
                    <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  )}
                  {isCopied ? 'Disalin' : isFunny ? 'Salin 4D' : 'Salin'}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
