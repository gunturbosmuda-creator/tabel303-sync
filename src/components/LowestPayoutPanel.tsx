import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  ClipboardPaste,
  Grid3x3,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  parseLowestPayoutTicketsText,
  type LowestPayoutResult,
} from '../engines/lowestPayoutEngine';
import type {
  LowestPayoutConfig,
  LowestPayoutMarket,
  LowestPayoutSpaceMode,
  LowestPayoutTicket,
} from '../engines/types';

interface LowestPayoutPanelProps {
  result: LowestPayoutResult;
  lpConfig: LowestPayoutConfig;
  onUpdateConfig: (next: LowestPayoutConfig) => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

const MARKET_OPTIONS: LowestPayoutMarket[] = [
  '2D',
  '3D',
  '4D',
  'Colok Bebas',
  'Besar/Kecil',
  'Ganjil/Genap',
];

function fmt(val: number): string {
  return val.toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

function fmtMargin(val: number): string {
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}%`;
}

export function LowestPayoutPanel({
  result,
  lpConfig,
  onUpdateConfig,
  onNotify,
}: LowestPayoutPanelProps) {
  const [market, setMarket] = useState<LowestPayoutMarket>('2D');
  const [targetInput, setTargetInput] = useState('');
  const [betInput, setBetInput] = useState('10000');
  const [customOddsInput, setCustomOddsInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [showOddsEditor, setShowOddsEditor] = useState(false);
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);

  const [selectedTail, setSelectedTail] = useState<string>(
    result.bestOutcome?.outcome.slice(-2) ?? '00'
  );

  const selectedCell = useMemo(
    () => result.heatmap2D.find((c) => c.tail2D === selectedTail),
    [result.heatmap2D, selectedTail]
  );

  const selectedOutcomeDetail = useMemo(() => {
    const matchTop = result.safeTop5.find((o) => o.outcome.slice(-2) === selectedTail);
    if (matchTop) return matchTop;
    const matchRisk = result.highestRiskTop5.find(
      (o) => o.outcome.slice(-2) === selectedTail
    );
    if (matchRisk) return matchRisk;
    return null;
  }, [result.safeTop5, result.highestRiskTop5, selectedTail]);

  function handleSpaceChange(nextMode: LowestPayoutSpaceMode) {
    onUpdateConfig({ ...lpConfig, spaceMode: nextMode });
    if (nextMode === '2D' && (market === '4D' || market === '3D')) {
      setMarket('2D');
    }
  }

  function handleAddTicket() {
    setFormError(null);
    const bet = Number(betInput.replace(/[^\d.]/g, ''));
    if (!Number.isFinite(bet) || bet < 0) {
      setFormError('Nominal taruhan b_i harus angka ≥ 0.');
      return;
    }

    let normalizedTarget = targetInput.trim();
    if (market === '4D') {
      const d = normalizedTarget.replace(/\D/g, '');
      if (d.length === 0) {
        setFormError('Masukkan angka 4D (0000–9999).');
        return;
      }
      normalizedTarget = d.padStart(4, '0').slice(-4);
    } else if (market === '3D') {
      const d = normalizedTarget.replace(/\D/g, '');
      if (d.length === 0) {
        setFormError('Masukkan angka 3D (000–999).');
        return;
      }
      normalizedTarget = d.padStart(3, '0').slice(-3);
    } else if (market === '2D') {
      const d = normalizedTarget.replace(/\D/g, '');
      if (d.length === 0) {
        setFormError('Masukkan angka 2D (00–99).');
        return;
      }
      normalizedTarget = d.padStart(2, '0').slice(-2);
    } else if (market === 'Colok Bebas') {
      const d = normalizedTarget.replace(/\D/g, '');
      if (d.length === 0) {
        setFormError('Masukkan 1 digit Colok Bebas (0–9).');
        return;
      }
      normalizedTarget = d.slice(-1);
    } else if (market === 'Besar/Kecil') {
      normalizedTarget = /kecil/i.test(normalizedTarget) ? 'Kecil' : 'Besar';
    } else if (market === 'Ganjil/Genap') {
      normalizedTarget = /ganjil/i.test(normalizedTarget) ? 'Ganjil' : 'Genap';
    }

    const parsedOdds = customOddsInput.trim()
      ? Number(customOddsInput.replace(/[^\d.]/g, ''))
      : NaN;

    const newTicket: LowestPayoutTicket = {
      id: `tkt-${Date.now()}-${lpConfig.tickets.length + 1}`,
      market,
      target: normalizedTarget,
      bet,
      odds:
        Number.isFinite(parsedOdds) && parsedOdds > 0
          ? parsedOdds
          : lpConfig.defaultOdds[market],
    };

    onUpdateConfig({
      ...lpConfig,
      tickets: [newTicket, ...lpConfig.tickets],
    });
    setTargetInput('');
    setCustomOddsInput('');
    onNotify(`Tiket ${market} (${normalizedTarget}) ditambahkan ke simulasi.`);
  }

  function handleDeleteTicket(id: string) {
    onUpdateConfig({
      ...lpConfig,
      tickets: lpConfig.tickets.filter((t) => t.id !== id),
    });
  }

  function handleClearTickets() {
    onUpdateConfig({ ...lpConfig, tickets: [] });
    onNotify('Tiket dikosongkan — kembali ke Mode Proxy (CrowdScore).');
  }

  function handlePasteTickets() {
    setPasteError(null);
    const parsed = parseLowestPayoutTicketsText(pasteText, lpConfig.defaultOdds);
    if (parsed.length === 0) {
      setPasteError(
        'Tidak ada tiket terbaca. Gunakan format per baris seperti: "2D 12 50000", "4D 1234 10000", "CB 7 25000", "Besar 100000", atau "Genap 50000".'
      );
      return;
    }
    onUpdateConfig({
      ...lpConfig,
      tickets: [...parsed, ...lpConfig.tickets],
    });
    setPasteText('');
    setShowPasteModal(false);
    onNotify(`${parsed.length} tiket berhasil ditambahkan ke simulasi.`);
  }

  function handleUpdateOdds(m: LowestPayoutMarket, rawVal: string) {
    const val = Number(rawVal);
    if (!Number.isFinite(val) || val <= 0) return;
    onUpdateConfig({
      ...lpConfig,
      defaultOdds: { ...lpConfig.defaultOdds, [m]: val },
    });
  }

  return (
    <div className="space-y-5">
      {/* Banner Mode Proxy / Handle */}
      {result.mode === 'proxy' ? (
        <div className="rounded-xl border border-sky-400/40 bg-sky-500/10 p-3.5 text-xs text-sky-100 flex items-start gap-2.5">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-sky-300"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold text-sky-200">
              Mode Proxy Aktif (Fallback CrowdScore)
            </p>
            <p className="mt-0.5 text-sky-100/90">{result.proxyNote}</p>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-indigo-400/40 bg-indigo-500/10 px-3.5 py-2.5 text-xs text-indigo-100 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Calculator className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" />
            Mode Handle / Omzet Aktif — {result.ticketCount} tiket simulasi dihitung eksak
            ({result.spaceMode}: {fmt(result.universeSize)} ruang hasil).
          </span>
          <button
            type="button"
            onClick={handleClearTickets}
            className="rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/[0.12] cursor-pointer"
          >
            Kosongkan → Mode Proxy
          </button>
        </div>
      )}

      {/* KPI Ringkasan H, P(s*), Pi(s*), M(s*) */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-indigo-400/35 bg-indigo-500/[0.1] p-3.5 backdrop-blur-md">
          <div className="text-[11px] text-indigo-200/90">Total Omzet / Handle (H)</div>
          <div className="mt-1 text-lg sm:text-xl font-bold text-white tabular-nums">
            {fmt(result.totalHandle)}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-300 tabular-nums">
            {result.ticketCount} {result.mode === 'proxy' ? 'sumber proxy' : 'tiket aktif'} ·{' '}
            {result.spaceMode} ({fmt(result.universeSize)})
          </div>
        </div>

        <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/[0.1] p-3.5 backdrop-blur-md">
          <div className="text-[11px] text-emerald-200/90">
            Kewajiban Terendah P(s*)
          </div>
          <div className="mt-1 text-lg sm:text-xl font-bold text-emerald-100 tabular-nums">
            {fmt(result.bestOutcome.payout)}
          </div>
          <div className="mt-0.5 text-[10px] text-emerald-200/80 tabular-nums">
            Kandidat utama: <span className="font-bold">{result.bestOutcome.outcome}</span>
          </div>
        </div>

        <div className="rounded-xl border border-sky-400/35 bg-sky-500/[0.1] p-3.5 backdrop-blur-md">
          <div className="text-[11px] text-sky-200/90">Laba Terbaik Pi(s*)</div>
          <div
            className={`mt-1 text-lg sm:text-xl font-bold tabular-nums ${
              result.bestOutcome.profit >= 0 ? 'text-sky-100' : 'text-rose-200'
            }`}
          >
            {fmt(result.bestOutcome.profit)}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-300 tabular-nums">
            {fmt(result.profitableCount)} / {fmt(result.universeSize)} hasil Pi ≥ 0
          </div>
        </div>

        <div className="rounded-xl border border-cyan-400/35 bg-cyan-500/[0.1] p-3.5 backdrop-blur-md">
          <div className="text-[11px] text-cyan-200/90">Margin Terbaik M(s*)</div>
          <div
            className={`mt-1 text-lg sm:text-xl font-bold tabular-nums ${
              result.bestOutcome.marginPercent >= 0 ? 'text-cyan-100' : 'text-rose-200'
            }`}
          >
            {fmtMargin(result.bestOutcome.marginPercent)}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-300 tabular-nums">
            Rata-rata P(s): {fmt(result.averagePayout)}
          </div>
        </div>
      </section>

      {/* Kontrol Ruang Hasil S (2D / 4D), Odds, & Input Tiket Simulasi */}
      <section className="rounded-xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-md space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-white">Ruang Hasil (S):</span>
            {(['2D', '4D'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => handleSpaceChange(mode)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  lpConfig.spaceMode === mode
                    ? 'border-indigo-400/70 bg-indigo-500/30 text-white'
                    : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.1]'
                }`}
              >
                {mode === '2D' ? '2D (00–99)' : '4D (0000–9999)'}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowOddsEditor((v) => !v)}
              className="rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-white/[0.1] cursor-pointer"
            >
              {showOddsEditor ? 'Tutup Pengali Odds (k)' : 'Atur Pengali Odds (k)'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPasteError(null);
                setShowPasteModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-500/20 px-2.5 py-1.5 text-[11px] font-medium text-sky-100 hover:bg-sky-500/30 cursor-pointer"
            >
              <ClipboardPaste className="h-3 w-3" aria-hidden="true" />
              Paste Tiket Massal
            </button>
          </div>
        </div>

        {/* Pengali / Odds Editor */}
        {showOddsEditor && (
          <div className="grid grid-cols-2 gap-2 border-t border-white/10 pt-3 sm:grid-cols-3 lg:grid-cols-6">
            {MARKET_OPTIONS.map((m) => (
              <label key={m} className="flex flex-col gap-1">
                <span className="text-[10px] font-medium text-slate-400">k ({m})</span>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={lpConfig.defaultOdds[m]}
                  onChange={(e) => handleUpdateOdds(m, e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#0F172A] px-2.5 py-1.5 text-xs text-slate-100 tabular-nums focus:border-indigo-400 focus:outline-none"
                />
              </label>
            ))}
          </div>
        )}

        {/* Form Tambah Tiket Simulasi */}
        <div className="grid grid-cols-1 gap-2 border-t border-white/10 pt-3 sm:grid-cols-12 items-end">
          <label className="sm:col-span-3 flex flex-col gap-1">
            <span className="text-[10px] font-medium text-slate-400">Jenis Pasar (m_i)</span>
            <select
              value={market}
              onChange={(e) => {
                const m = e.target.value as LowestPayoutMarket;
                setMarket(m);
                if (m === 'Besar/Kecil') setTargetInput('Besar');
                else if (m === 'Ganjil/Genap') setTargetInput('Genap');
                else setTargetInput('');
              }}
              className="rounded-lg border border-white/15 bg-[#0F172A] px-2.5 py-1.5 text-xs text-slate-100 focus:border-indigo-400 focus:outline-none"
            >
              {MARKET_OPTIONS.map((m) => (
                <option
                  key={m}
                  value={m}
                  disabled={lpConfig.spaceMode === '2D' && (m === '4D' || m === '3D')}
                >
                  {m} (k={lpConfig.defaultOdds[m]})
                </option>
              ))}
            </select>
          </label>

          <label className="sm:col-span-3 flex flex-col gap-1">
            <span className="text-[10px] font-medium text-slate-400">
              Target Angka / Sisi
            </span>
            {market === 'Besar/Kecil' ? (
              <select
                value={targetInput === 'Kecil' ? 'Kecil' : 'Besar'}
                onChange={(e) => setTargetInput(e.target.value)}
                className="rounded-lg border border-white/15 bg-[#0F172A] px-2.5 py-1.5 text-xs text-slate-100 focus:border-indigo-400 focus:outline-none"
              >
                <option value="Besar">Besar</option>
                <option value="Kecil">Kecil</option>
              </select>
            ) : market === 'Ganjil/Genap' ? (
              <select
                value={targetInput === 'Ganjil' ? 'Ganjil' : 'Genap'}
                onChange={(e) => setTargetInput(e.target.value)}
                className="rounded-lg border border-white/15 bg-[#0F172A] px-2.5 py-1.5 text-xs text-slate-100 focus:border-indigo-400 focus:outline-none"
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
            ) : (
              <input
                type="text"
                inputMode="numeric"
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                placeholder={
                  market === '4D'
                    ? '0000–9999'
                    : market === '3D'
                      ? '000–999'
                      : market === '2D'
                        ? '00–99'
                        : '0–9'
                }
                className="rounded-lg border border-white/15 bg-[#0F172A] px-2.5 py-1.5 text-xs text-slate-100 tabular-nums focus:border-indigo-400 focus:outline-none"
              />
            )}
          </label>

          <label className="sm:col-span-2 flex flex-col gap-1">
            <span className="text-[10px] font-medium text-slate-400">Nominal (b_i)</span>
            <input
              type="number"
              min={0}
              step={1000}
              value={betInput}
              onChange={(e) => setBetInput(e.target.value)}
              className="rounded-lg border border-white/15 bg-[#0F172A] px-2.5 py-1.5 text-xs text-slate-100 tabular-nums focus:border-indigo-400 focus:outline-none"
            />
          </label>

          <label className="sm:col-span-2 flex flex-col gap-1">
            <span className="text-[10px] font-medium text-slate-400">Odds Ops. (k)</span>
            <input
              type="number"
              step="0.1"
              min="0.1"
              value={customOddsInput}
              onChange={(e) => setCustomOddsInput(e.target.value)}
              placeholder={`${lpConfig.defaultOdds[market]}`}
              className="rounded-lg border border-white/15 bg-[#0F172A] px-2.5 py-1.5 text-xs text-slate-100 tabular-nums placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
            />
          </label>

          <button
            type="button"
            onClick={handleAddTicket}
            className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg border border-indigo-400/50 bg-indigo-500/25 px-3 py-1.5 text-xs font-semibold text-indigo-50 hover:bg-indigo-500/35 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Tambah Tiket
          </button>
        </div>

        {formError && (
          <p className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-xs text-rose-200">
            {formError}
          </p>
        )}

        {/* Daftar Tiket Aktif */}
        {lpConfig.tickets.length > 0 && (
          <div className="border-t border-white/10 pt-3">
            <div className="mb-2 flex items-center justify-between text-[11px] text-slate-300">
              <span>Daftar Tiket Simulasi ({lpConfig.tickets.length})</span>
              <button
                type="button"
                onClick={handleClearTickets}
                className="text-rose-300 hover:underline cursor-pointer"
              >
                Hapus semua tiket
              </button>
            </div>
            <div className="max-h-40 overflow-y-auto rounded-lg border border-white/10 bg-[#080F1E]">
              <table className="w-full text-left text-[11px]">
                <thead className="sticky top-0 bg-[#0F172A] text-slate-400">
                  <tr>
                    <th className="px-2.5 py-1.5 font-medium">Pasar</th>
                    <th className="px-2.5 py-1.5 font-medium">Target</th>
                    <th className="px-2.5 py-1.5 font-medium text-right">b_i</th>
                    <th className="px-2.5 py-1.5 font-medium text-right">k</th>
                    <th className="px-2.5 py-1.5 font-medium text-right">Eksposur E_i</th>
                    <th className="px-2.5 py-1.5 w-9" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-200">
                  {lpConfig.tickets.map((t) => {
                    const k = t.odds ?? lpConfig.defaultOdds[t.market];
                    return (
                      <tr key={t.id}>
                        <td className="px-2.5 py-1.5">{t.market}</td>
                        <td className="px-2.5 py-1.5 font-semibold tabular-nums">
                          {t.target}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums">
                          {fmt(t.bet)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums">{k}×</td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums text-indigo-200">
                          {fmt(t.bet * k)}
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteTicket(t.id)}
                            className="text-slate-400 hover:text-rose-300 cursor-pointer"
                            aria-label={`Hapus tiket ${t.market} ${t.target}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Top 5 Kandidat s* Teraman & Top 5 Risiko Tertinggi */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/[0.06] p-4 backdrop-blur-md space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-200">
              <ShieldCheck className="h-4 w-4 text-emerald-300" aria-hidden="true" />
              Top 5 Kandidat s* Teraman (argmin P(s))
            </h2>
            <span className="text-[11px] text-emerald-200/80">Liabilitas terendah</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-[11px] text-slate-300">
                <tr>
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2 pr-2">s*</th>
                  <th className="py-2 px-2 text-right">P(s)</th>
                  <th className="py-2 px-2 text-right">Pi(s)</th>
                  <th className="py-2 pl-2 text-right">M(s) (%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {result.safeTop5.map((item) => (
                  <tr
                    key={item.outcome}
                    onClick={() => setSelectedTail(item.outcome.slice(-2))}
                    className="hover:bg-white/[0.05] cursor-pointer"
                  >
                    <td className="py-2 pr-2 font-semibold text-emerald-300 tabular-nums">
                      #{item.rank}
                    </td>
                    <td className="py-2 pr-2 font-bold text-white text-sm tabular-nums">
                      {item.outcome}
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums text-slate-100">
                      {fmt(item.payout)}
                    </td>
                    <td
                      className={`py-2 px-2 text-right tabular-nums font-medium ${
                        item.profit >= 0 ? 'text-emerald-200' : 'text-rose-200'
                      }`}
                    >
                      {fmt(item.profit)}
                    </td>
                    <td
                      className={`py-2 pl-2 text-right tabular-nums font-semibold ${
                        item.marginPercent >= 0 ? 'text-cyan-200' : 'text-rose-200'
                      }`}
                    >
                      {fmtMargin(item.marginPercent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[10px] text-slate-300/90">
            Tie-breaker deterministik: P(s) terkecil → volume langsung terkecil →
            keseimbangan kepala/ekor/genap-ganjil terbaik → indeks terkecil.
          </p>
        </div>

        <div className="rounded-xl border border-rose-400/30 bg-rose-500/[0.06] p-4 backdrop-blur-md space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-rose-200">
              <AlertTriangle className="h-4 w-4 text-rose-300" aria-hidden="true" />
              Top 5 Eksposur Tertinggi (Risiko Maks)
            </h2>
            <span className="text-[11px] text-rose-200/80">Kontras P(s) terbesar</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-[11px] text-slate-300">
                <tr>
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2 pr-2">s</th>
                  <th className="py-2 px-2 text-right">P(s)</th>
                  <th className="py-2 px-2 text-right">Pi(s)</th>
                  <th className="py-2 pl-2 text-right">M(s) (%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {result.highestRiskTop5.map((item) => (
                  <tr
                    key={item.outcome}
                    onClick={() => setSelectedTail(item.outcome.slice(-2))}
                    className="hover:bg-white/[0.05] cursor-pointer"
                  >
                    <td className="py-2 pr-2 font-semibold text-rose-300 tabular-nums">
                      #{item.rank}
                    </td>
                    <td className="py-2 pr-2 font-bold text-white text-sm tabular-nums">
                      {item.outcome}
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums text-rose-100">
                      {fmt(item.payout)}
                    </td>
                    <td
                      className={`py-2 px-2 text-right tabular-nums font-medium ${
                        item.profit >= 0 ? 'text-emerald-200' : 'text-rose-200'
                      }`}
                    >
                      {fmt(item.profit)}
                    </td>
                    <td
                      className={`py-2 pl-2 text-right tabular-nums font-semibold ${
                        item.marginPercent >= 0 ? 'text-cyan-200' : 'text-rose-200'
                      }`}
                    >
                      {fmtMargin(item.marginPercent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[10px] text-slate-300/90">
            Klik baris untuk melihat ringkasan liabilitas ekor 2D terkait di heatmap.
          </p>
        </div>
      </section>

      {/* Heatmap Liabilitas 00–99 & Audit */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-4">
        <div className="xl:col-span-3 rounded-xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-md space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Grid3x3 className="h-4 w-4 text-indigo-300" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-white">
                {result.spaceMode === '2D'
                  ? 'Heatmap Liabilitas 00–99 (2D)'
                  : 'Heatmap Liabilitas per Ekor xx00–xx99 (4D)'}
              </h2>
            </div>
            <span className="text-[11px] text-slate-400">
              Hijau = Top 5 s* teraman · Merah = Risiko tertinggi
            </span>
          </div>

          <div className="grid grid-cols-10 gap-1 sm:gap-1.5">
            {result.heatmap2D.map((cell) => {
              const selected = selectedTail === cell.tail2D;
              const style = cell.isTop5
                ? 'border-emerald-400/65 bg-emerald-500/30 text-emerald-50'
                : cell.isHighestRisk
                  ? 'border-rose-400/65 bg-rose-500/30 text-rose-50'
                  : cell.profit >= 0
                    ? 'border-indigo-300/25 bg-indigo-500/15 text-indigo-100'
                    : 'border-amber-400/35 bg-amber-500/15 text-amber-100';

              return (
                <button
                  key={cell.tail2D}
                  type="button"
                  onClick={() => setSelectedTail(cell.tail2D)}
                  className={`flex flex-col items-center justify-center rounded-lg border py-1.5 text-xs font-semibold tabular-nums transition-all cursor-pointer ${style} ${
                    selected ? 'ring-2 ring-white/85 scale-[1.03] z-10' : 'hover:brightness-110'
                  }`}
                  title={`${cell.bestOutcome} | P(s)=${fmt(cell.minPayout)} | M(s)=${fmtMargin(
                    cell.marginPercent
                  )}`}
                >
                  <span>{cell.tail2D}</span>
                  <span className="mt-0.5 text-[8px] opacity-85">
                    {cell.isTop5 ? 's*' : cell.isHighestRisk ? 'MAX' : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <aside className="rounded-xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-md space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">Audit Ekor</h3>
            <span className="text-2xl font-bold text-white tabular-nums">
              {selectedCell?.bestOutcome ?? selectedTail}
            </span>
          </div>

          {selectedCell && (
            <div className="space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-white/10 bg-white/[0.04] p-2">
                  <div className="text-[10px] text-slate-400">P(s) Minimum</div>
                  <div className="font-bold text-white tabular-nums">
                    {fmt(selectedCell.minPayout)}
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-white/[0.04] p-2">
                  <div className="text-[10px] text-slate-400">Margin M(s)</div>
                  <div
                    className={`font-bold tabular-nums ${
                      selectedCell.marginPercent >= 0 ? 'text-cyan-200' : 'text-rose-200'
                    }`}
                  >
                    {fmtMargin(selectedCell.marginPercent)}
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-white/[0.04] p-2.5 space-y-1 text-[11px] text-slate-200 tabular-nums">
                <div>Pi(s) = H - P(s): {fmt(selectedCell.profit)}</div>
                <div>Volume langsung: {fmt(selectedCell.directVolume)}</div>
                {result.spaceMode === '4D' && (
                  <div>P(s) maks di ekor {selectedTail}: {fmt(selectedCell.maxPayout)}</div>
                )}
              </div>

              {selectedOutcomeDetail && (
                <div className="rounded-lg border border-white/10 bg-[#080F1E] p-2.5 space-y-1 text-[11px] font-mono text-slate-200">
                  <div className="text-indigo-300">
                    Rincian E_i({selectedOutcomeDetail.outcome})
                  </div>
                  <div>4D: {fmt(selectedOutcomeDetail.breakdown.market4D)}</div>
                  <div>3D: {fmt(selectedOutcomeDetail.breakdown.market3D)}</div>
                  <div>2D: {fmt(selectedOutcomeDetail.breakdown.market2D)}</div>
                  <div>CB: {fmt(selectedOutcomeDetail.breakdown.colokBebas)}</div>
                  <div>B/K: {fmt(selectedOutcomeDetail.breakdown.besarKecil)}</div>
                  <div>G/G: {fmt(selectedOutcomeDetail.breakdown.ganjilGenap)}</div>
                </div>
              )}
            </div>
          )}
        </aside>
      </section>

      {/* Modal Paste Tiket Massal */}
      {showPasteModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#0F172A] p-5 text-slate-100 shadow-2xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-white">
                Paste Tiket Simulasi Massal
              </h3>
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="rounded-lg border border-white/15 p-1 text-slate-300 hover:bg-white/10 cursor-pointer"
                aria-label="Tutup modal Paste Tiket"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-slate-300">
              Format satu tiket per baris (odds opsional di akhir baris). Jika dikosongkan,
              engine otomatis menggunakan <strong>Mode Proxy (CrowdScore)</strong>.
            </p>
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={7}
              placeholder={
                '2D 12 50000\n4D 1234 10000\n3D 234 15000\nCB 7 25000\nBesar 100000\nGenap 75000'
              }
              className="w-full rounded-xl border border-white/15 bg-[#080F1E] p-3 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
            />
            {pasteError && (
              <p className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                {pasteError}
              </p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="rounded-lg border border-white/15 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handlePasteTickets}
                className="rounded-lg border border-indigo-400/50 bg-indigo-500/25 px-4 py-2 text-xs font-semibold text-indigo-50 hover:bg-indigo-500/35 cursor-pointer"
              >
                Tambahkan Tiket
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
