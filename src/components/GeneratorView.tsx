import { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ClipboardCheck,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  Flame,
  Grid,
  ShieldCheck,
  Sparkles,
  Wand2,
} from 'lucide-react';
import {
  buildGeneratorFromPayload,
  type GeneratorMarketResult,
} from '../engines/generatorEngine';
import type { PredixMarketAccent, PredixMarketKey } from '../engines/bosPredictionBuilder';
import type { ResultsPayload } from '../types';
import {
  BBFS_SEPARATORS,
  formatComboList,
  generateBbfsSplit,
  generatePolaAsKopKepalaEkor,
  sanitizeDigitsInput,
  type BbfsSeparator,
} from '../utils/bbfsUtils';
import { copyToClipboard } from '../utils/dataUtils';
import { RecapPanel } from './RecapPanel';

interface GeneratorViewProps {
  payload: ResultsPayload;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

type MarketFilter = 'all' | PredixMarketKey;

const ACCENT_STYLES: Record<
  PredixMarketAccent,
  {
    border: string;
    badge: string;
    title: string;
    glow: string;
    digitRing: string;
  }
> = {
  cyan: {
    border: 'border-cyan-400/25',
    badge: 'border-cyan-400/35 bg-cyan-500/12 text-cyan-200',
    title: 'text-cyan-200',
    glow: 'from-cyan-500/12 via-transparent to-transparent',
    digitRing: 'border-cyan-300/40 bg-gradient-to-b from-cyan-400/18 to-[#0B1728] text-white',
  },
  sky: {
    border: 'border-sky-400/25',
    badge: 'border-sky-400/35 bg-sky-500/12 text-sky-200',
    title: 'text-sky-200',
    glow: 'from-sky-500/12 via-transparent to-transparent',
    digitRing: 'border-sky-300/40 bg-gradient-to-b from-sky-400/18 to-[#0B1728] text-white',
  },
  amber: {
    border: 'border-amber-300/30',
    badge: 'border-amber-300/40 bg-amber-400/12 text-amber-100',
    title: 'text-amber-200',
    glow: 'from-amber-400/12 via-transparent to-transparent',
    digitRing: 'border-amber-300/45 bg-gradient-to-b from-amber-400/20 to-[#19150B] text-amber-50',
  },
  emerald: {
    border: 'border-emerald-400/25',
    badge: 'border-emerald-400/35 bg-emerald-500/12 text-emerald-200',
    title: 'text-emerald-200',
    glow: 'from-emerald-500/12 via-transparent to-transparent',
    digitRing: 'border-emerald-300/40 bg-gradient-to-b from-emerald-400/18 to-[#0B1C19] text-emerald-50',
  },
  indigo: {
    border: 'border-indigo-400/25',
    badge: 'border-indigo-400/35 bg-indigo-500/12 text-indigo-200',
    title: 'text-indigo-200',
    glow: 'from-indigo-500/12 via-transparent to-transparent',
    digitRing: 'border-indigo-300/40 bg-gradient-to-b from-indigo-400/18 to-[#111328] text-indigo-50',
  },
};

function SplitOutputBox({
  label,
  toneClass,
  items,
  separator,
  compactSpaces,
  emptyHint,
  onCopy,
}: {
  label: string;
  toneClass: string;
  items: string[];
  separator: BbfsSeparator;
  compactSpaces: boolean;
  emptyHint: string;
  onCopy: (label: string, text: string, count: number) => void;
}) {
  const [copied, setCopied] = useState(false);
  const text = useMemo(
    () => formatComboList(items, separator, compactSpaces),
    [items, separator, compactSpaces]
  );

  function handleCopy() {
    if (!text) return;
    onCopy(label, text, items.length);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#050B16]/90">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-white/[0.03] px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide ${toneClass}`}>
            {label}
          </span>
          <span className="font-mono text-[11px] font-medium text-slate-300 tabular-nums">
            {items.length.toLocaleString('id-ID')} line
          </span>
        </div>
        <button
          type="button"
          disabled={items.length === 0}
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.05] px-2 py-1 text-[10px] font-semibold text-slate-200 transition-colors hover:bg-white/[0.12] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer shrink-0"
        >
          {copied ? (
            <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
          ) : (
            <Copy className="h-3 w-3" aria-hidden="true" />
          )}
          {copied ? 'Tersalin' : `Salin ${label}`}
        </button>
      </div>
      <textarea
        readOnly
        value={text}
        placeholder={emptyHint}
        aria-label={`Hasil ${label}`}
        rows={label === '4D' ? 4 : 3}
        className="w-full resize-y bg-transparent px-3 py-2 font-mono text-[11px] leading-relaxed text-slate-100 placeholder-slate-500 focus:outline-none tabular-nums"
      />
    </div>
  );
}

function GeneratorMarketCard({
  market,
  includeTwin,
  onUseInBbfs,
  onNotify,
}: {
  market: GeneratorMarketResult;
  includeTwin: boolean;
  onUseInBbfs: (digits: string, label: string) => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}) {
  const [copiedKey, setCopiedKey] = useState<'main' | 'bb' | null>(null);
  const [showDetails, setShowDetails] = useState(false);

  const style = ACCENT_STYLES[market.accent] ?? ACCENT_STYLES.cyan;
  const pairs = includeTwin ? market.pairs2DWithTwin : market.pairs2D;

  async function handleCopyMain() {
    const ok = await copyToClipboard(market.mainDigitsCode);
    if (ok) {
      setCopiedKey('main');
      onNotify(`5 Angka Main ${market.tabLabel} disalin: ${market.mainDigitsCode}`);
      window.setTimeout(() => setCopiedKey(null), 1600);
    }
  }

  async function handleCopyBB() {
    const text = pairs.map((p) => p.pair).join('*');
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedKey('bb');
      onNotify(`2D BB ${market.tabLabel} (${pairs.length} pasang) disalin.`);
      window.setTimeout(() => setCopiedKey(null), 1600);
    }
  }

  return (
    <article
      className={`relative overflow-hidden rounded-xl border ${style.border} bg-[#080F1E]/90 p-3.5 backdrop-blur-md`}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b ${style.glow}`}
      />

      <div className="relative space-y-2.5">
        {/* Compact Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className={`text-sm font-bold tracking-tight ${style.title}`}>
              {market.title}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[10px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-2.5 w-2.5" aria-hidden="true" />
                {market.targetDate}
              </span>
              <span className="font-mono text-slate-300 tabular-nums">
                · {market.drawTimeLabel}
              </span>
              <span className="hidden sm:inline text-slate-500">
                · Last: <strong className="font-mono text-slate-200">{market.latestDrawRaw ?? '-'}</strong>
              </span>
            </div>
          </div>
          <span
            className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-semibold whitespace-nowrap ${style.badge}`}
          >
            {market.statusLabel}
          </span>
        </div>

        {/* 5 Angka Main (Compact Tiles) */}
        <div className="grid grid-cols-5 gap-1.5">
          {market.mainDigitsSorted.map((digit) => {
            const info = market.digitRanking.find((x) => x.digit === digit);
            const isBoth = info?.inBoth ?? false;
            return (
              <div
                key={digit}
                className={`relative flex flex-col items-center justify-center rounded-lg border py-1.5 shadow-inner ${style.digitRing}`}
              >
                <span className="font-mono text-lg font-extrabold leading-none tabular-nums sm:text-xl">
                  {digit}
                </span>
                {isBoth && (
                  <span
                    title="Muncul di HEDGE 100% & crowd100%"
                    className="mt-0.5 rounded bg-amber-300/20 px-1 text-[8px] font-bold leading-tight text-amber-200"
                  >
                    H+C
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Action Row */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyMain}
              className="inline-flex items-center gap-1 rounded-md border border-amber-300/35 bg-amber-400/12 px-2 py-1 text-[10px] font-semibold text-amber-100 transition-colors hover:bg-amber-400/20 cursor-pointer"
            >
              {copiedKey === 'main' ? (
                <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
              {copiedKey === 'main' ? 'Tersalin' : market.mainDigitsCode}
            </button>

            <button
              type="button"
              onClick={() => onUseInBbfs(market.mainDigitsCode, market.tabLabel)}
              className="inline-flex items-center gap-1 rounded-md border border-cyan-400/35 bg-cyan-500/12 px-2 py-1 text-[10px] font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/22 cursor-pointer"
            >
              <Wand2 className="h-3 w-3" aria-hidden="true" />
              Pakai BBFS
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            aria-expanded={showDetails}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
              showDetails
                ? 'border-amber-300/45 bg-amber-400/15 text-amber-100'
                : 'border-white/12 bg-white/[0.04] text-slate-300 hover:border-cyan-400/35 hover:text-white'
            }`}
          >
            {showDetails ? (
              <EyeOff className="h-3 w-3 text-amber-300" aria-hidden="true" />
            ) : (
              <Eye className="h-3 w-3 text-cyan-300" aria-hidden="true" />
            )}
            {showDetails ? 'Tutup' : 'Rincian'}
          </button>
        </div>

        {/* Collapsible Details */}
        {showDetails && (
          <div className="space-y-2.5 rounded-lg border border-white/10 bg-[#050A14]/85 p-2.5 text-[10px]">
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              <div className="rounded-md border border-emerald-400/20 bg-emerald-500/[0.06] px-2 py-1.5">
                <div className="flex items-center gap-1 font-semibold text-emerald-200">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  HEDGE 100%
                </div>
                <div className="mt-0.5 font-mono text-slate-200 tabular-nums">
                  2D: {market.hedgePrimary2D.join(', ')}
                </div>
              </div>
              <div className="rounded-md border border-orange-400/20 bg-orange-500/[0.06] px-2 py-1.5">
                <div className="flex items-center gap-1 font-semibold text-orange-200">
                  <Flame className="h-3 w-3" aria-hidden="true" />
                  crowd100%
                </div>
                <div className="mt-0.5 font-mono text-slate-200 tabular-nums">
                  2D: {market.crowdPrimary2D.join(', ')}
                </div>
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
                <span className="font-semibold text-slate-300">
                  2D BB ({pairs.length} pasang)
                </span>
                <button
                  type="button"
                  onClick={handleCopyBB}
                  className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 cursor-pointer"
                >
                  {copiedKey === 'bb' ? (
                    <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  )}
                  {copiedKey === 'bb' ? 'Tersalin' : 'Salin *'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1 font-mono tabular-nums">
                {pairs.map((item) => (
                  <span
                    key={item.pair}
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                      item.source === 'both'
                        ? 'border-amber-300/50 bg-amber-400/20 text-amber-100'
                        : item.source === 'hedge'
                          ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                          : item.source === 'crowd'
                            ? 'border-orange-400/35 bg-orange-500/15 text-orange-200'
                            : 'border-white/10 bg-white/[0.04] text-slate-200'
                    }`}
                  >
                    {item.pair}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

export function GeneratorView({ payload, onNotify }: GeneratorViewProps) {
  const [marketFilter, setMarketFilter] = useState<MarketFilter>('all');
  const [includeTwin, setIncludeTwin] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [copiedAll, setCopiedAll] = useState(false);

  // State BBFS Generator (Angka tarung dalam)
  const [bbfsInput, setBbfsInput] = useState('');
  const [bbfsAllowTwin, setBbfsAllowTwin] = useState(false);
  const [bbfsAllowBB, setBbfsAllowBB] = useState(true);
  const [bbfsSeparator, setBbfsSeparator] = useState<BbfsSeparator>('*');
  const [bbfsShowResult, setBbfsShowResult] = useState(true);
  const [bbfsCompactSpaces, setBbfsCompactSpaces] = useState(true);
  const [bbfsResult, setBbfsResult] = useState(() => generateBbfsSplit('', false, true));

  // State Pola AS · KOP · KEPALA · EKOR
  const [polaAs, setPolaAs] = useState('');
  const [polaKop, setPolaKop] = useState('');
  const [polaKepala, setPolaKepala] = useState('');
  const [polaEkor, setPolaEkor] = useState('');
  const [polaAllowBB, setPolaAllowBB] = useState(false);
  const [polaSeparator, setPolaSeparator] = useState<BbfsSeparator>('*');
  const [polaCompactSpaces, setPolaCompactSpaces] = useState(true);
  const [polaResult, setPolaResult] = useState(() =>
    generatePolaAsKopKepalaEkor('', '', '', '', false)
  );

  const output = useMemo(() => buildGeneratorFromPayload(payload), [payload]);

  const visibleMarkets = useMemo(
    () =>
      marketFilter === 'all'
        ? output.markets
        : output.markets.filter((m) => m.key === marketFilter),
    [output.markets, marketFilter]
  );

  async function handleCopyAllMain() {
    const ok = await copyToClipboard(output.copyAllText);
    if (ok) {
      setCopiedAll(true);
      onNotify('5 Angka Main semua pasaran berhasil disalin.');
      window.setTimeout(() => setCopiedAll(false), 1600);
    }
  }

  async function handleCopyText(label: string, text: string, count: number) {
    const ok = await copyToClipboard(text);
    if (ok) {
      onNotify(`${label} (${count.toLocaleString('id-ID')} line) berhasil disalin.`);
    }
  }

  function handleGenerateBbfs(
    overrideInput?: string,
    overrideTwin?: boolean,
    overrideBB?: boolean
  ) {
    const raw = overrideInput ?? bbfsInput;
    const twin = overrideTwin ?? bbfsAllowTwin;
    const bb = overrideBB ?? bbfsAllowBB;
    const res = generateBbfsSplit(raw, twin, bb);
    setBbfsResult(res);
    setBbfsShowResult(true);
    if (!res.inputDigits) {
      onNotify('Masukkan minimal 2 digit angka terlebih dahulu.', 'error');
      return;
    }
    onNotify(
      `Generate BBFS "${res.inputDigits}"${bb ? ' (BB)' : ''}: ${res.list2D.length} (2D) · ${res.list3D.length} (3D) · ${res.list4D.length} (4D).`
    );
  }

  function handleUseMarketInBbfs(digits: string, label: string) {
    setBbfsInput(digits);
    handleGenerateBbfs(digits, bbfsAllowTwin, bbfsAllowBB);
    onNotify(`5 Angka Main ${label} (${digits}) dimuat ke BBFS Generator.`);
    const el = document.getElementById('bbfs-generator-panel');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleClearBbfs() {
    setBbfsInput('');
    setBbfsResult(generateBbfsSplit('', bbfsAllowTwin, bbfsAllowBB));
  }

  function handleGeneratePola(overrideBB?: boolean) {
    const bb = overrideBB ?? polaAllowBB;
    const res = generatePolaAsKopKepalaEkor(polaAs, polaKop, polaKepala, polaEkor, bb);
    setPolaResult(res);
    const total = res.list2D.length + res.list3D.length + res.list4D.length;
    if (total === 0) {
      onNotify('Isi minimal KEPALA & EKOR untuk generate pola 2D.', 'error');
      return;
    }
    onNotify(
      `Pola${bb ? ' (BB)' : ''} dihasilkan: ${res.list2D.length} (2D) · ${res.list3D.length} (3D) · ${res.list4D.length} (4D).`
    );
  }

  function handleClearPola() {
    setPolaAs('');
    setPolaKop('');
    setPolaKepala('');
    setPolaEkor('');
    setPolaResult(generatePolaAsKopKepalaEkor('', '', '', '', polaAllowBB));
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="inline-flex items-center gap-1.5 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
              <Sparkles className="h-5 w-5 text-amber-300" aria-hidden="true" />
              GENERATOR
            </h1>
            <span className="rounded-md border border-cyan-400/35 bg-cyan-500/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-cyan-200">
              HEDGE 100% + crowd100%
            </span>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowInfo((v) => !v)}
              aria-expanded={showInfo}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                showInfo
                  ? 'border-amber-300/45 bg-amber-400/15 text-amber-100'
                  : 'border-white/15 bg-white/[0.05] text-slate-300 hover:border-cyan-400/35 hover:text-white'
              }`}
            >
              {showInfo ? (
                <EyeOff className="h-3 w-3 text-amber-300" aria-hidden="true" />
              ) : (
                <Eye className="h-3 w-3 text-cyan-300" aria-hidden="true" />
              )}
              Apa itu GENERATOR?
            </button>
            <span className="text-[11px] text-slate-400">
              Periode <span className="text-slate-200">{output.monthLabel}</span>
            </span>
          </div>

          {showInfo && (
            <p className="mt-1.5 max-w-xl rounded-lg border border-amber-300/20 bg-white/[0.04] px-3 py-2 text-[11px] leading-relaxed text-slate-200">
              Menampilkan <strong>5 angka main</strong> per pasaran dari gabungan{' '}
              <strong>HEDGE 100%</strong> + <strong>crowd100%</strong>, dilengkapi{' '}
              <strong>BBFS Generator</strong> dan <strong>Pola AS · KOP · KEPALA · EKOR</strong>{' '}
              dengan hasil <strong>2D / 3D / 4D terpisah</strong> (pemisah <code>*</code>).
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setIncludeTwin((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
              includeTwin
                ? 'border-amber-300/45 bg-amber-400/15 text-amber-100'
                : 'border-white/15 bg-white/[0.05] text-slate-200 hover:bg-white/[0.1]'
            }`}
          >
            {includeTwin ? '2D + Twin (25)' : '2D Unik (20)'}
          </button>

          <button
            type="button"
            onClick={() => {
              document
                .getElementById('generator-recap-panel')
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/25 cursor-pointer"
          >
            <ClipboardCheck className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            Recap 5 AM
          </button>

          <button
            type="button"
            onClick={handleCopyAllMain}
            className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/45 bg-cyan-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-cyan-500/30 cursor-pointer"
          >
            {copiedAll ? (
              <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {copiedAll ? 'Disalin' : 'Salin Semua'}
          </button>
        </div>
      </div>

      {/* Filter Pasaran */}
      <div
        role="tablist"
        aria-label="Filter pasaran GENERATOR"
        className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={marketFilter === 'all'}
          onClick={() => setMarketFilter('all')}
          className={`shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
            marketFilter === 'all'
              ? 'border-cyan-400/55 bg-cyan-500/25 text-white'
              : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.09] hover:text-white'
          }`}
        >
          SEMUA ({output.markets.length})
        </button>
        {output.markets.map((m) => {
          const active = marketFilter === m.key;
          return (
            <button
              key={m.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMarketFilter(m.key)}
              className={`shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                active
                  ? 'border-cyan-400/55 bg-cyan-500/25 text-white'
                  : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.09] hover:text-white'
              }`}
            >
              {m.tabLabel}
            </button>
          );
        })}
      </div>

      {/* 5 Angka Main — Grid Lebih Ramping (4 kolom di layar besar, 2 di tablet, 1 di HP) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {visibleMarkets.map((market) => (
          <GeneratorMarketCard
            key={market.key}
            market={market}
            includeTwin={includeTwin}
            onUseInBbfs={handleUseMarketInBbfs}
            onNotify={onNotify}
          />
        ))}
      </div>

      {/* PANEL 1: BBFS GENERATOR (Angka Tarung Dalam) — Output 2D / 3D / 4D Terpisah */}
      <section
        id="bbfs-generator-panel"
        className="overflow-hidden rounded-2xl border border-amber-300/25 bg-[#080F1E]/90 backdrop-blur-md"
      >
        <div aria-hidden="true" className="h-[2px] w-full hud-top-accent opacity-80" />
        <div className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="inline-flex items-center gap-2 text-base font-bold text-white sm:text-lg">
                <Wand2 className="h-4.5 w-4.5 text-amber-300" aria-hidden="true" />
                BBFS Generator
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Angka tarung dalam — hasil otomatis dipisah <strong>2D / 3D / 4D</strong> dengan tanda pemisah <code className="text-cyan-200">*</code>.
              </p>
            </div>

            <label className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={bbfsShowResult}
                onChange={(e) => setBbfsShowResult(e.target.checked)}
                className="h-3.5 w-3.5 accent-cyan-400"
              />
              Tampilkan hasil
            </label>
          </div>

          {/* Quick-fill dari 5 Angka Main pasaran */}
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
              Isi cepat:
            </span>
            {output.markets.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => {
                  setBbfsInput(m.mainDigitsCode);
                  handleGenerateBbfs(m.mainDigitsCode, bbfsAllowTwin);
                }}
                className="shrink-0 whitespace-nowrap rounded-md border border-cyan-400/25 bg-cyan-500/[0.08] px-2 py-1 font-mono text-[10px] font-semibold text-cyan-200 transition-colors hover:border-cyan-400/50 hover:bg-cyan-500/20 cursor-pointer"
              >
                {m.tabLabel}: {m.mainDigitsCode}
              </button>
            ))}
          </div>

          {/* Form Kontrol BBFS */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-4">
              <label
                htmlFor="bbfs-digits-input"
                className="mb-1 block text-[11px] font-semibold text-slate-300"
              >
                Angka tarung dalam (0–9)
              </label>
              <input
                id="bbfs-digits-input"
                type="text"
                inputMode="numeric"
                value={bbfsInput}
                onChange={(e) => setBbfsInput(sanitizeDigitsInput(e.target.value, 10))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleGenerateBbfs();
                }}
                placeholder="Misal: 123456"
                className="w-full rounded-lg border border-white/15 bg-[#050B16] px-3 py-2 font-mono text-sm font-bold tracking-[0.18em] text-white placeholder:tracking-normal placeholder:font-normal placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-400/20"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="bbfs-sep-select"
                className="mb-1 block text-[11px] font-semibold text-slate-300"
              >
                Pemisah
              </label>
              <select
                id="bbfs-sep-select"
                value={bbfsSeparator}
                onChange={(e) => setBbfsSeparator(e.target.value as BbfsSeparator)}
                className="w-full rounded-lg border border-white/15 bg-[#050B16] px-2.5 py-2 text-xs font-medium text-slate-100 focus:border-cyan-400/60 focus:outline-none cursor-pointer"
              >
                {BBFS_SEPARATORS.map((s) => (
                  <option key={s.label} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:col-span-6">
              <button
                type="button"
                onClick={() => handleGenerateBbfs()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-300/50 bg-gradient-to-r from-amber-400/25 to-cyan-500/20 px-4 py-2 text-xs font-bold text-white transition-colors hover:from-amber-400/35 hover:to-cyan-500/30 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-200" aria-hidden="true" />
                Generate
              </button>

              <button
                type="button"
                onClick={handleClearBbfs}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/[0.12] cursor-pointer"
              >
                <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                Bersihkan
              </button>

              <label className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/30 bg-cyan-500/[0.08] px-2.5 py-1.5 text-[11px] font-semibold text-cyan-100 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={bbfsAllowBB}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setBbfsAllowBB(checked);
                    if (bbfsInput) {
                      setBbfsResult(generateBbfsSplit(bbfsInput, bbfsAllowTwin, checked));
                    }
                  }}
                  className="h-3.5 w-3.5 accent-cyan-400"
                />
                BB (Bolak-Balik)
              </label>

              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={bbfsAllowTwin}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setBbfsAllowTwin(checked);
                    if (bbfsInput) {
                      setBbfsResult(generateBbfsSplit(bbfsInput, checked, bbfsAllowBB));
                    }
                  }}
                  className="h-3.5 w-3.5 accent-amber-400"
                />
                Izinkan twin
              </label>

              <button
                type="button"
                onClick={() => setBbfsCompactSpaces((v) => !v)}
                className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                  bbfsCompactSpaces
                    ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                    : 'border-white/12 bg-white/[0.04] text-slate-300 hover:bg-white/[0.1]'
                }`}
              >
                {bbfsCompactSpaces ? 'Tanpa spasi: ON' : 'Hilangkan spasi'}
              </button>
            </div>
          </div>

          {/* Hasil BBFS Terpisah: 2D / 3D / 4D */}
          {bbfsShowResult && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
              <SplitOutputBox
                label="2D"
                toneClass="bg-emerald-500/20 text-emerald-200"
                items={bbfsResult.list2D}
                separator={bbfsSeparator}
                compactSpaces={bbfsCompactSpaces}
                emptyHint="Belum ada hasil 2D. Isi angka lalu klik Generate."
                onCopy={(lbl, txt, cnt) => void handleCopyText(`BBFS ${lbl}`, txt, cnt)}
              />
              <SplitOutputBox
                label="3D"
                toneClass="bg-cyan-500/20 text-cyan-200"
                items={bbfsResult.list3D}
                separator={bbfsSeparator}
                compactSpaces={bbfsCompactSpaces}
                emptyHint="Belum ada hasil 3D. Isi min. 3 digit lalu klik Generate."
                onCopy={(lbl, txt, cnt) => void handleCopyText(`BBFS ${lbl}`, txt, cnt)}
              />
              <SplitOutputBox
                label="4D"
                toneClass="bg-amber-400/20 text-amber-100"
                items={bbfsResult.list4D}
                separator={bbfsSeparator}
                compactSpaces={bbfsCompactSpaces}
                emptyHint="Belum ada hasil 4D. Isi min. 4 digit lalu klik Generate."
                onCopy={(lbl, txt, cnt) => void handleCopyText(`BBFS ${lbl}`, txt, cnt)}
              />
            </div>
          )}
        </div>
      </section>

      {/* PANEL 2: POLA AS · KOP · KEPALA · EKOR — Output 2D / 3D / 4D Terpisah */}
      <section className="overflow-hidden rounded-2xl border border-cyan-400/25 bg-[#080F1E]/90 backdrop-blur-md">
        <div className="space-y-4 p-4 sm:p-5">
          <div>
            <h2 className="inline-flex items-center gap-2 text-base font-bold text-white sm:text-lg">
              <Grid className="h-4.5 w-4.5 text-cyan-300" aria-hidden="true" />
              Pola AS · KOP · KEPALA · EKOR
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Isi digit tiap posisi. <strong>2D</strong> (Kepala×Ekor), <strong>3D</strong> (Kop×Kepala×Ekor), dan <strong>4D</strong> (As×Kop×Kepala×Ekor) otomatis dipisah dengan <code className="text-cyan-200">*</code>.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              { id: 'pola-as', label: 'AS', value: polaAs, set: setPolaAs, ph: 'Mis. 123' },
              { id: 'pola-kop', label: 'KOP', value: polaKop, set: setPolaKop, ph: 'Mis. 456' },
              { id: 'pola-kepala', label: 'KEPALA', value: polaKepala, set: setPolaKepala, ph: 'Mis. 789' },
              { id: 'pola-ekor', label: 'EKOR', value: polaEkor, set: setPolaEkor, ph: 'Mis. 012' },
            ].map((field) => (
              <div key={field.id}>
                <label
                  htmlFor={field.id}
                  className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-cyan-200"
                >
                  {field.label}
                </label>
                <input
                  id={field.id}
                  type="text"
                  inputMode="numeric"
                  value={field.value}
                  onChange={(e) => field.set(sanitizeDigitsInput(e.target.value, 10))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleGeneratePola();
                  }}
                  placeholder={field.ph}
                  className="w-full rounded-lg border border-white/15 bg-[#050B16] px-3 py-2 font-mono text-sm font-bold tracking-[0.16em] text-white placeholder:tracking-normal placeholder:font-normal placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-400/20"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Pemisah pola"
              value={polaSeparator}
              onChange={(e) => setPolaSeparator(e.target.value as BbfsSeparator)}
              className="rounded-lg border border-white/15 bg-[#050B16] px-2.5 py-2 text-xs font-medium text-slate-100 focus:border-cyan-400/60 focus:outline-none cursor-pointer"
            >
              {BBFS_SEPARATORS.map((s) => (
                <option key={s.label} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => handleGeneratePola()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-cyan-400/50 bg-cyan-500/20 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-cyan-500/30 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-cyan-200" aria-hidden="true" />
              Generate
            </button>

            <label className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-cyan-400/30 bg-cyan-500/[0.08] px-2.5 py-2 text-[11px] font-semibold text-cyan-100 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={polaAllowBB}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setPolaAllowBB(checked);
                  if (polaAs || polaKop || polaKepala || polaEkor) {
                    setPolaResult(
                      generatePolaAsKopKepalaEkor(
                        polaAs,
                        polaKop,
                        polaKepala,
                        polaEkor,
                        checked
                      )
                    );
                  }
                }}
                className="h-3.5 w-3.5 accent-cyan-400"
              />
              BB (Bolak-Balik)
            </label>

            <button
              type="button"
              onClick={() => setPolaCompactSpaces((v) => !v)}
              className={`inline-flex min-h-[38px] items-center rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                polaCompactSpaces
                  ? 'border-amber-300/40 bg-amber-400/15 text-amber-100'
                  : 'border-white/15 bg-white/[0.05] text-slate-200 hover:bg-white/[0.1]'
              }`}
            >
              {polaCompactSpaces ? 'Tanpa spasi: ON' : 'Hilangkan spasi'}
            </button>

            <button
              type="button"
              onClick={handleClearPola}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/[0.12] cursor-pointer"
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              Bersihkan
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <SplitOutputBox
              label="2D"
              toneClass="bg-emerald-500/20 text-emerald-200"
              items={polaResult.list2D}
              separator={polaSeparator}
              compactSpaces={polaCompactSpaces}
              emptyHint="Isi KEPALA & EKOR lalu klik Generate."
              onCopy={(lbl, txt, cnt) => void handleCopyText(`Pola ${lbl}`, txt, cnt)}
            />
            <SplitOutputBox
              label="3D"
              toneClass="bg-cyan-500/20 text-cyan-200"
              items={polaResult.list3D}
              separator={polaSeparator}
              compactSpaces={polaCompactSpaces}
              emptyHint="Isi KOP, KEPALA & EKOR lalu klik Generate."
              onCopy={(lbl, txt, cnt) => void handleCopyText(`Pola ${lbl}`, txt, cnt)}
            />
            <SplitOutputBox
              label="4D"
              toneClass="bg-amber-400/20 text-amber-100"
              items={polaResult.list4D}
              separator={polaSeparator}
              compactSpaces={polaCompactSpaces}
              emptyHint="Isi AS, KOP, KEPALA & EKOR lalu klik Generate."
              onCopy={(lbl, txt, cnt) => void handleCopyText(`Pola ${lbl}`, txt, cnt)}
            />
          </div>
        </div>
      </section>

      {/* PANEL 3: RECAP 5 ANGKA MAIN (BBFS) — Kena / Lewat */}
      <div id="generator-recap-panel">
        <RecapPanel
          payload={payload}
          defaultLogicFilter="generator"
          compact
          defaultDaysRange={7}
          onNotify={onNotify}
        />
      </div>
    </div>
  );
}
