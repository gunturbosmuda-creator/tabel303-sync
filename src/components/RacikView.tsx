import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Filter,
  FlaskConical,
  FolderOpen,
  History,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { EREK_EREK_DATA } from '../data/erekErekData.js';
import {
  buildBbfsCombinations,
  buildPoltarCombinations,
  calculateRacikModal,
  collectAutoSourceNumbers,
  combineCandidateSets,
  DEFAULT_RACIK_FILTERS,
  DEFAULT_RACIK_MODAL,
  formatRacikOutput,
  getLatestDrawForMarket,
  loadRacikPresets,
  parseManualCandidates,
  RACIK_AUTO_SOURCES,
  RACIK_MARKETS,
  runRacikBacktest,
  runRacikPipeline,
  saveRacikPresets,
  type RacikAutoSourceId,
  type RacikBacktestRange,
  type RacikFilterConfig,
  type RacikMarketKey,
  type RacikModalConfig,
  type RacikOutputSep,
  type RacikPreset,
  type RacikSetOp,
  type RacikSortMode,
  type RacikTargetMode,
} from '../engines/racikEngine';
import { buildDatasetFromTabel303, buildFunnySourcesFromPayload } from '../engines/datasetAdapter';
import type { FunnyQuotaStatus } from '../engines/types';
import type { ResultsPayload } from '../types';

interface RacikViewProps {
  payload: ResultsPayload;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

type RacikSubTab = 'bahan' | 'pangkas' | 'modal' | 'uji';

interface ErekEntry {
  angka: string;
  terkait: string[];
  buku_mimpi: string;
  angka_pelarian: string;
  erek_erek: string;
  kode_alam: string;
  gaya_baru: string;
}

const EREK_MAP = new Map<string, ErekEntry>(
  (EREK_EREK_DATA as ErekEntry[]).map((item) => [item.angka, item])
);

const SEP_OPTIONS: Array<{ id: RacikOutputSep; label: string }> = [
  { id: 'space', label: 'Spasi' },
  { id: 'comma', label: 'Koma' },
  { id: 'star', label: 'Bintang (*)' },
  { id: 'hash', label: 'Pagar (#)' },
  { id: 'newline', label: 'Baris Baru' },
];

const SORT_OPTIONS: Array<{ id: RacikSortMode; label: string }> = [
  { id: 'asc', label: 'Terkecil (00→99)' },
  { id: 'desc', label: 'Terbesar (99→00)' },
  { id: 'score', label: 'Skor Aman' },
];

const BACKTEST_RANGES: Array<{ id: RacikBacktestRange; label: string }> = [
  { id: '7', label: '7 Hari' },
  { id: '14', label: '14 Hari' },
  { id: '30', label: '30 Hari' },
  { id: 'all', label: 'Semua' },
];

function formatMoney(value: number, currency: 'UNIT' | 'RP'): string {
  const formatted = Math.round(value).toLocaleString('id-ID');
  return currency === 'RP' ? `Rp ${formatted}` : `${formatted} u`;
}

function copyTextFallback(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text);
  }
  return new Promise((resolve, reject) => {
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
      if (ok) resolve();
      else reject(new Error('copy failed'));
    } catch (err) {
      reject(err);
    }
  });
}

function quotaChipClasses(status: FunnyQuotaStatus | null, restored: boolean): string {
  const ring = restored ? ' ring-1 ring-amber-300/70' : '';
  if (status === 'biru') {
    return `border-blue-400/70 bg-[#1D4ED8]/80 text-white${ring}`;
  }
  if (status === 'merah') {
    return `border-red-400/70 bg-[#DC2626]/80 text-white${ring}`;
  }
  if (status === 'kuning') {
    return `border-yellow-300/80 bg-[#FACC15]/90 text-slate-950 font-bold${ring}`;
  }
  if (status === 'putih') {
    return `border-white/30 bg-white/90 text-slate-900${ring}`;
  }
  return `border-white/15 bg-white/[0.06] text-slate-100${ring}`;
}

function sourceChipClasses(tone: string, active: boolean): string {
  if (!active) {
    return 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08] hover:text-white';
  }
  if (tone === 'emerald') return 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100';
  if (tone === 'rose') return 'border-rose-400/60 bg-rose-500/20 text-rose-100';
  if (tone === 'indigo') return 'border-indigo-400/60 bg-indigo-500/20 text-indigo-100';
  if (tone === 'amber') return 'border-amber-400/60 bg-amber-500/20 text-amber-100';
  if (tone === 'cyan') return 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100';
  return 'border-slate-300/60 bg-white/15 text-white';
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
  children,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
      <label className="flex items-start justify-between gap-3 cursor-pointer select-none">
        <div>
          <div className="text-xs font-semibold text-slate-100">{label}</div>
          {hint && <div className="mt-0.5 text-[11px] text-slate-400">{hint}</div>}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          onClick={() => onChange(!checked)}
          className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full border transition-colors cursor-pointer ${
            checked
              ? 'border-cyan-300/70 bg-cyan-500/70'
              : 'border-white/20 bg-white/10'
          }`}
        >
          <span
            className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
              checked ? 'translate-x-4' : 'translate-x-0.5'
            }`}
          />
        </button>
      </label>
      {children}
    </div>
  );
}

export function RacikView({ payload, onNotify }: RacikViewProps) {
  const [subTab, setSubTab] = useState<RacikSubTab>('bahan');
  const [marketKey, setMarketKey] = useState<RacikMarketKey>('sdy');
  const [mode, setMode] = useState<RacikTargetMode>('2D');

  // Step 1: Bahan
  const [selectedSources, setSelectedSources] = useState<RacikAutoSourceId[]>(['gaskan_putih']);
  const [setOp, setSetOp] = useState<RacikSetOp>('union');
  const [bbfsDigits, setBbfsDigits] = useState('');
  const [poltar, setPoltar] = useState({ as: '', kop: '', kepala: '', ekor: '' });
  const [manualText, setManualText] = useState('');

  // Step 2: Pangkas
  const [filters, setFilters] = useState<RacikFilterConfig>({ ...DEFAULT_RACIK_FILTERS });
  const [restoredValues, setRestoredValues] = useState<string[]>([]);
  const [outputSep, setOutputSep] = useState<RacikOutputSep>('space');
  const [sortMode, setSortMode] = useState<RacikSortMode>('asc');
  const [showRemoved, setShowRemoved] = useState(false);
  const [copied, setCopied] = useState(false);

  // Step 3: Modal
  const [modalCfg, setModalCfg] = useState<RacikModalConfig>({ ...DEFAULT_RACIK_MODAL });

  // Step 4: Uji & Preset
  const [backtestRange, setBacktestRange] = useState<RacikBacktestRange>('14');
  const [presets, setPresets] = useState<RacikPreset[]>(() => loadRacikPresets());
  const [presetName, setPresetName] = useState('');
  const [importJsonText, setImportJsonText] = useState('');
  const [showImportBox, setShowImportBox] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Mini Erek-Erek Popup
  const [popupTail, setPopupTail] = useState<string | null>(null);

  useEffect(() => {
    saveRacikPresets(presets);
  }, [presets]);

  // Reset manual overrides saat ganti pasaran atau mode agar audit selalu jujur
  useEffect(() => {
    setRestoredValues([]);
  }, [marketKey, mode]);

  const dataset = useMemo(() => buildDatasetFromTabel303(payload), [payload]);
  const funnySources = useMemo(
    () => dataset.funnySources ?? buildFunnySourcesFromPayload(payload, dataset.monthKey),
    [dataset, payload]
  );
  const targetSnap = funnySources[marketKey] ?? null;
  const latestDraw = useMemo(
    () => getLatestDrawForMarket(payload, marketKey),
    [payload, marketKey]
  );

  // Precompute candidate counts per auto source for instant feedback
  const autoSourceCounts = useMemo(() => {
    const map: Record<RacikAutoSourceId, number> = {
      predix_hedge: 0,
      predix_crowd: 0,
      predix_lowest: 0,
      gaskan_putih: 0,
      gaskan_biru: 0,
      gaskan_merah: 0,
      gaskan_kuning: 0,
    };
    const lists: Record<RacikAutoSourceId, string[]> = {
      predix_hedge: [],
      predix_crowd: [],
      predix_lowest: [],
      gaskan_putih: [],
      gaskan_biru: [],
      gaskan_merah: [],
      gaskan_kuning: [],
    };
    for (const s of RACIK_AUTO_SOURCES) {
      const arr = collectAutoSourceNumbers(s.id, dataset, targetSnap, mode);
      lists[s.id] = arr;
      map[s.id] = arr.length;
    }
    return { map, lists };
  }, [dataset, targetSnap, mode]);

  const bbfsCandidates = useMemo(
    () => buildBbfsCombinations(bbfsDigits, mode),
    [bbfsDigits, mode]
  );

  const poltarCandidates = useMemo(
    () => buildPoltarCombinations(poltar, mode),
    [poltar, mode]
  );

  const manualCandidates = useMemo(
    () => parseManualCandidates(manualText, mode),
    [manualText, mode]
  );

  const combinedCandidates = useMemo(() => {
    const sets: string[][] = [];
    for (const id of selectedSources) {
      sets.push(autoSourceCounts.lists[id]);
    }
    if (bbfsCandidates.length > 0) sets.push(bbfsCandidates);
    if (poltarCandidates.length > 0) sets.push(poltarCandidates);
    if (manualCandidates.length > 0) sets.push(manualCandidates);
    return combineCandidateSets(sets, setOp);
  }, [selectedSources, autoSourceCounts.lists, bbfsCandidates, poltarCandidates, manualCandidates, setOp]);

  const pipeline = useMemo(
    () =>
      runRacikPipeline({
        payload,
        marketKey,
        mode,
        candidates: combinedCandidates,
        filters,
        restoredValues,
        datasetOverride: dataset,
      }),
    [payload, marketKey, mode, combinedCandidates, filters, restoredValues, dataset]
  );

  const sortedKept = useMemo(() => {
    const copy = [...pipeline.kept];
    copy.sort((a, b) => {
      if (sortMode === 'score') {
        return b.score - a.score || a.value.localeCompare(b.value);
      }
      if (sortMode === 'desc') return b.value.localeCompare(a.value);
      return a.value.localeCompare(b.value);
    });
    return copy;
  }, [pipeline.kept, sortMode]);

  const formattedOutput = useMemo(
    () => formatRacikOutput(pipeline.kept, outputSep, sortMode),
    [pipeline.kept, outputSep, sortMode]
  );

  const modalResult = useMemo(
    () => calculateRacikModal(pipeline.kept, modalCfg),
    [pipeline.kept, modalCfg]
  );

  // Backtest dihitung hanya saat tab 4 terbuka agar tetap super ringan
  const backtestBaseCandidates = useMemo(() => {
    if (bbfsCandidates.length > 0 || poltarCandidates.length > 0 || manualCandidates.length > 0) {
      const customSets: string[][] = [];
      if (bbfsCandidates.length > 0) customSets.push(bbfsCandidates);
      if (poltarCandidates.length > 0) customSets.push(poltarCandidates);
      if (manualCandidates.length > 0) customSets.push(manualCandidates);
      return combineCandidateSets(customSets, 'union');
    }
    return undefined; // fallback otomatis ke 00–99 untuk mode 2D
  }, [bbfsCandidates, poltarCandidates, manualCandidates]);

  const backtestResult = useMemo(() => {
    if (subTab !== 'uji') return null;
    return runRacikBacktest({
      payload,
      marketKey,
      mode,
      filters,
      modal: modalCfg,
      range: backtestRange,
      baseCandidates: backtestBaseCandidates,
    });
  }, [subTab, payload, marketKey, mode, filters, modalCfg, backtestRange, backtestBaseCandidates]);

  const activeErekEntry = useMemo(() => {
    if (!popupTail) return null;
    return EREK_MAP.get(popupTail.slice(-2).padStart(2, '0')) ?? null;
  }, [popupTail]);

  function toggleAutoSource(id: RacikAutoSourceId) {
    setSelectedSources((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function updateFilter<K extends keyof RacikFilterConfig>(
    key: K,
    value: RacikFilterConfig[K]
  ) {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }

  function handleRestoreRemoved(val: string) {
    setRestoredValues((prev) => (prev.includes(val) ? prev : [...prev, val]));
    onNotify(`Angka ${val} dikembalikan ke daftar lolos.`);
  }

  function handleResetFilters() {
    setFilters({ ...DEFAULT_RACIK_FILTERS });
    setRestoredValues([]);
    onNotify('Aturan pangkas dikembalikan ke default.');
  }

  function handleResetAllBahan() {
    setSelectedSources(['gaskan_putih']);
    setSetOp('union');
    setBbfsDigits('');
    setPoltar({ as: '', kop: '', kepala: '', ekor: '' });
    setManualText('');
    setRestoredValues([]);
    onNotify('Semua bahan racikan dibersihkan.');
  }

  async function handleCopyOutput() {
    if (!formattedOutput) {
      onNotify('Tidak ada angka lolos untuk disalin.', 'error');
      return;
    }
    try {
      await copyTextFallback(formattedOutput);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      onNotify(`${pipeline.kept.length} line disalin (${outputSep}).`);
    } catch {
      onNotify('Gagal menyalin hasil racikan.', 'error');
    }
  }

  function handleSavePreset() {
    const cleanName = presetName.trim();
    if (!cleanName) {
      onNotify('Masukkan nama preset terlebih dahulu.', 'error');
      return;
    }
    const newPreset: RacikPreset = {
      id: `racik_${Date.now()}`,
      name: cleanName,
      savedAt: new Date().toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      market: marketKey,
      mode,
      selectedSources,
      setOp,
      manualText,
      bbfsDigits,
      poltar,
      filters,
      modal: modalCfg,
    };
    setPresets((prev) => [newPreset, ...prev.slice(0, 39)]);
    setPresetName('');
    onNotify(`Preset "${cleanName}" tersimpan di brankas lokal.`);
  }

  function handleApplyPreset(p: RacikPreset) {
    setMarketKey(p.market);
    setMode(p.mode);
    setSelectedSources(p.selectedSources);
    setSetOp(p.setOp);
    setManualText(p.manualText);
    setBbfsDigits(p.bbfsDigits);
    setPoltar(p.poltar);
    setFilters(p.filters);
    setModalCfg(p.modal);
    setRestoredValues([]);
    setSubTab('pangkas');
    onNotify(`Preset "${p.name}" dimuat.`);
  }

  function handleDeletePreset(id: string) {
    setPresets((prev) => prev.filter((x) => x.id !== id));
    onNotify('Preset dihapus.');
  }

  function handleExportPresets() {
    if (presets.length === 0) {
      onNotify('Belum ada preset untuk diekspor.', 'error');
      return;
    }
    const blob = new Blob([JSON.stringify(presets, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tabel303-racik-presets-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('File JSON preset berhasil diunduh.');
  }

  function applyImportedJson(raw: string) {
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        onNotify('Format JSON preset harus berupa array.', 'error');
        return;
      }
      const valid = parsed.filter(
        (item): item is RacikPreset =>
          Boolean(item) &&
          typeof item.name === 'string' &&
          typeof item.market === 'string' &&
          item.filters &&
          item.modal
      );
      if (valid.length === 0) {
        onNotify('Tidak ada preset valid di dalam JSON.', 'error');
        return;
      }
      const normalized = valid.map((p, idx) => ({
        ...p,
        id: p.id || `imp_${Date.now()}_${idx}`,
      }));
      setPresets((prev) => [...normalized, ...prev].slice(0, 40));
      setImportJsonText('');
      setShowImportBox(false);
      onNotify(`${normalized.length} preset berhasil diimpor.`);
    } catch {
      onNotify('JSON preset tidak valid.', 'error');
    }
  }

  function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      applyImportedJson(String(reader.result ?? ''));
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  const activeMarketLabel =
    RACIK_MARKETS.find((m) => m.key === marketKey)?.label ?? marketKey.toUpperCase();

  const bbfsPreviewLen = Array.from(new Set(bbfsDigits.replace(/\D/g, '').split(''))).slice(
    0,
    7
  ).length;

  return (
    <div className="relative overflow-hidden rounded-2xl hud-panel text-slate-100 shadow-xl">
      <div aria-hidden="true" className="relative z-20 h-[2px] w-full hud-top-accent" />
      {/* Subtle Ambient Glass Background matching Predix */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-cyan-500/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 top-1/3 h-80 w-80 rounded-full bg-emerald-500/12 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-1/3 h-64 w-64 rounded-full bg-amber-500/10 blur-3xl"
      />

      <div className="relative z-10 space-y-4 p-4 sm:p-6">
        {/* Header */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <SlidersHorizontal className="h-5 w-5 text-cyan-300" aria-hidden="true" />
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                Racik
              </h1>
              <span className="rounded-md border border-cyan-400/30 bg-cyan-500/15 px-2 py-0.5 text-[11px] font-medium text-cyan-200">
                100% Deterministik
              </span>
              <span className="rounded-md border border-white/15 bg-white/[0.05] px-2 py-0.5 text-[11px] font-medium text-slate-300">
                Tanpa Acak
              </span>
            </div>
            <p className="mt-1 text-xs sm:text-sm text-slate-300">
              Meja kerja terukur untuk menyaring bahan dari Predix &amp; Gaskan, mengatur risiko modal, lalu menguji aturan terhadap histori tanpa kebocoran data masa depan.
            </p>
          </div>

          {latestDraw && (
            <button
              type="button"
              onClick={() => setPopupTail(latestDraw.tail2D)}
              className="inline-flex items-center gap-2 self-start rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-left transition-colors hover:border-cyan-400/40 hover:bg-white/[0.09] cursor-pointer"
              title="Klik untuk membuka Erek-Erek 2D terakhir"
            >
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Terakhir {activeMarketLabel} ({latestDraw.date})
                </div>
                <div className="font-mono text-sm font-bold text-white tabular-nums">
                  {latestDraw.raw}{' '}
                  <span className="text-cyan-300">({latestDraw.tail2D})</span>
                </div>
              </div>
              <BookMarked className="h-4 w-4 text-cyan-300 shrink-0" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Market & Mode Controls */}
        <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3 backdrop-blur-md lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {RACIK_MARKETS.map((m) => {
              const active = m.key === marketKey;
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setMarketKey(m.key)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'border-cyan-400/60 bg-cyan-500/20 text-white'
                      : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-400 mr-1">Target:</span>
            {(['2D', '3D', '4D'] as RacikTargetMode[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setMode(t)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                  mode === t
                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                    : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Compact Summary Strip */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Bahan</div>
            <div className="text-base font-bold text-white tabular-nums">
              {combinedCandidates.length}
            </div>
          </div>
          <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/[0.07] px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-emerald-200/80">Lolos</div>
            <div className="text-base font-bold text-emerald-200 tabular-nums">
              {pipeline.kept.length}
            </div>
          </div>
          <div className="rounded-xl border border-rose-400/25 bg-rose-500/[0.07] px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-rose-200/80">
              Terbuang
            </div>
            <div className="text-base font-bold text-rose-200 tabular-nums">
              {pipeline.removed.length}
            </div>
          </div>
          <div className="rounded-xl border border-cyan-400/25 bg-cyan-500/[0.07] px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-cyan-200/80">
              Modal Bersih
            </div>
            <div className="text-base font-bold text-cyan-100 tabular-nums truncate">
              {formatMoney(modalResult.netCost, modalCfg.currency)}
            </div>
          </div>
          <div
            className={`col-span-2 sm:col-span-1 rounded-xl border px-3 py-2 ${
              modalResult.isOverStopLoss || modalResult.isOverBep
                ? 'border-amber-400/45 bg-amber-500/15'
                : 'border-emerald-400/30 bg-emerald-500/[0.08]'
            }`}
          >
            <div className="text-[10px] uppercase tracking-wider text-slate-300">
              Status Risiko
            </div>
            <div
              className={`mt-0.5 flex items-center gap-1.5 text-xs font-bold ${
                modalResult.isOverStopLoss
                  ? 'text-rose-200'
                  : modalResult.isOverBep
                    ? 'text-amber-200'
                    : 'text-emerald-200'
              }`}
            >
              {modalResult.isOverStopLoss || modalResult.isOverBep ? (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>
                {modalResult.isOverStopLoss
                  ? 'Lewat CAP'
                  : modalResult.isOverBep
                    ? 'Lewat BEP'
                    : 'Aman'}
              </span>
            </div>
          </div>
        </div>

        {/* 4 Sequential Sub-Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
          {(
            [
              { id: 'bahan', label: '1. Bahan', icon: FolderOpen },
              { id: 'pangkas', label: '2. Pangkas', icon: Filter },
              { id: 'modal', label: '3. Modal', icon: Wallet },
              { id: 'uji', label: '4. Uji & Preset', icon: FlaskConical },
            ] as Array<{ id: RacikSubTab; label: string; icon: typeof FolderOpen }>
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? 'border-cyan-400/60 bg-cyan-500/20 text-white shadow-sm'
                    : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: BAHAN */}
        {subTab === 'bahan' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-white">
                    Tarik Bahan Otomatis (Predix &amp; Gaskan)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Pilih satu atau beberapa sumber lalu tentukan cara penggabungan himpunan.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetAllBahan}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/[0.1] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Bersihkan Bahan
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Dari Predix
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {RACIK_AUTO_SOURCES.filter((s) => s.group === 'predix').map((s) => {
                      const active = selectedSources.includes(s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => toggleAutoSource(s.id)}
                          className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${sourceChipClasses(
                            s.tone,
                            active
                          )}`}
                        >
                          <span>{s.label}</span>
                          <span className="rounded bg-black/25 px-1.5 py-0.5 text-[10px] font-mono tabular-nums">
                            {autoSourceCounts.map[s.id]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Dari Kuota Gaskan ({activeMarketLabel})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {RACIK_AUTO_SOURCES.filter((s) => s.group === 'gaskan').map((s) => {
                      const active = selectedSources.includes(s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => toggleAutoSource(s.id)}
                          className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${sourceChipClasses(
                            s.tone,
                            active
                          )}`}
                        >
                          <span>{s.label}</span>
                          <span className="rounded bg-black/25 px-1.5 py-0.5 text-[10px] font-mono tabular-nums">
                            {autoSourceCounts.map[s.id]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
                <span className="text-xs font-medium text-slate-300">Operasi Himpunan:</span>
                {(
                  [
                    { id: 'union', label: 'Gabung (Union)' },
                    { id: 'intersection', label: 'Irisan (Ada di Semua)' },
                    { id: 'exclude', label: 'Kurangi (Set 1 − Lainnya)' },
                  ] as Array<{ id: RacikSetOp; label: string }>
                ).map((op) => (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => setSetOp(op.id)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      setOp === op.id
                        ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    {op.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* BBFS */}
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">BBFS Deterministik</h3>
                  <span className="text-[11px] font-mono text-cyan-200 tabular-nums">
                    {bbfsPreviewLen} digit → {bbfsCandidates.length} line {mode}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Maksimal 7 digit unik (tanpa acak). Semua permutasi {mode} dibangun berurutan.
                </p>
                <input
                  type="text"
                  inputMode="numeric"
                  value={bbfsDigits}
                  onChange={(e) =>
                    setBbfsDigits(e.target.value.replace(/\D/g, '').slice(0, 10))
                  }
                  placeholder="Contoh: 123456"
                  className="w-full rounded-lg border border-white/15 bg-[#0B1220] px-3 py-2 font-mono text-sm text-white placeholder-slate-500 outline-none focus:border-cyan-400"
                />
              </div>

              {/* Poltar */}
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">Pola Tarung (Poltar)</h3>
                  <span className="text-[11px] font-mono text-emerald-200 tabular-nums">
                    {poltarCandidates.length} line {mode}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {mode === '4D' && (
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">As</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={poltar.as}
                        onChange={(e) =>
                          setPoltar((p) => ({
                            ...p,
                            as: e.target.value.replace(/\D/g, ''),
                          }))
                        }
                        placeholder="012"
                        className="w-full rounded-lg border border-white/15 bg-[#0B1220] px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-cyan-400"
                      />
                    </label>
                  )}
                  {(mode === '3D' || mode === '4D') && (
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">Kop</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={poltar.kop}
                        onChange={(e) =>
                          setPoltar((p) => ({
                            ...p,
                            kop: e.target.value.replace(/\D/g, ''),
                          }))
                        }
                        placeholder="345"
                        className="w-full rounded-lg border border-white/15 bg-[#0B1220] px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-cyan-400"
                      />
                    </label>
                  )}
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400">Kepala</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={poltar.kepala}
                      onChange={(e) =>
                        setPoltar((p) => ({
                          ...p,
                          kepala: e.target.value.replace(/\D/g, ''),
                        }))
                      }
                      placeholder="01234"
                      className="w-full rounded-lg border border-white/15 bg-[#0B1220] px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-cyan-400"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400">Ekor</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={poltar.ekor}
                      onChange={(e) =>
                        setPoltar((p) => ({
                          ...p,
                          ekor: e.target.value.replace(/\D/g, ''),
                        }))
                      }
                      placeholder="56789"
                      className="w-full rounded-lg border border-white/15 bg-[#0B1220] px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-cyan-400"
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Manual Paste */}
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">Paste Daftar Manual</h3>
                <span className="text-[11px] font-mono text-slate-300 tabular-nums">
                  {manualCandidates.length} line terbaca
                </span>
              </div>
              <textarea
                rows={3}
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                placeholder={
                  mode === '4D'
                    ? 'Tempel angka dipisah spasi, koma, *, # atau baris baru. Contoh: 1234*5678 9012'
                    : mode === '3D'
                      ? 'Contoh: 123 456*789, 012'
                      : 'Contoh: 01 12*23, 45#67'
                }
                className="w-full rounded-lg border border-white/15 bg-[#0B1220] px-3 py-2 font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-400"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setSubTab('pangkas')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/50 bg-cyan-500/20 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-500/30 cursor-pointer"
                >
                  Lanjut ke 2. Pangkas ({combinedCandidates.length} bahan)
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: PANGKAS */}
        {subTab === 'pangkas' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">
                Aturan Pangkas Berlapis (Risiko, Kuota &amp; Struktur)
              </h2>
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/[0.1] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset Pangkas
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              <ToggleRow
                label="Buang Gaskan Merah"
                hint="Jatah 2× bulan ini sudah habis"
                checked={filters.excludeMerah}
                onChange={(v) => updateFilter('excludeMerah', v)}
              />
              <ToggleRow
                label="Buang Gaskan Kuning"
                hint="Status pinjam kuota bulan depan"
                checked={filters.excludeKuning}
                onChange={(v) => updateFilter('excludeKuning', v)}
              />
              <ToggleRow
                label="Buang Hot Spots"
                hint="Angka yang terlalu sering keluar di periode ini"
                checked={filters.excludeHotSpots}
                onChange={(v) => updateFilter('excludeHotSpots', v)}
              >
                {filters.excludeHotSpots && (
                  <div className="flex items-center gap-2 pt-1 text-[11px] text-slate-300">
                    <span>Min keluar:</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={filters.minHotCount}
                      onChange={(e) =>
                        updateFilter('minHotCount', Math.max(1, Number(e.target.value) || 2))
                      }
                      className="w-16 rounded border border-white/15 bg-[#0B1220] px-2 py-0.5 text-xs text-white"
                    />
                    <span>kali</span>
                  </div>
                )}
              </ToggleRow>

              <ToggleRow
                label="Buang Super Crowd"
                hint="Hindari angka paling ramai versi logika crowd"
                checked={filters.excludeCrowdSuper}
                onChange={(v) => updateFilter('excludeCrowdSuper', v)}
              />
              <ToggleRow
                label="Hindari Lintas Pasaran"
                hint={`Buang 2D yang sudah keluar hari ini di pasaran lain (${pipeline.crossMarketHits2D.length} angka)`}
                checked={filters.excludeCrossMarketToday}
                onChange={(v) => updateFilter('excludeCrossMarketToday', v)}
              />
              <ToggleRow
                label="Hanya Terkait Erek-Erek"
                hint={`Cocok dengan angka terkait 2D terakhir ${pipeline.lastDraw2D ?? '-'}`}
                checked={filters.onlyErekRelated}
                onChange={(v) => updateFilter('onlyErekRelated', v)}
              />

              <ToggleRow
                label="Buang Kembar / Twin"
                hint="00, 11, 22 ... atau 3 digit sama"
                checked={filters.excludeTwin}
                onChange={(v) => updateFilter('excludeTwin', v)}
              />
              <ToggleRow
                label="Buang Urutan Klise"
                hint="1234, 4321, 5678, dll."
                checked={filters.excludeCliche}
                onChange={(v) => updateFilter('excludeCliche', v)}
              />
              <ToggleRow
                label="Rapikan Cermin (BB)"
                hint="Sisakan satu perwakilan dari pasangan bolak-balik"
                checked={filters.mirrorMode === 'dedupe'}
                onChange={(v) => updateFilter('mirrorMode', v ? 'dedupe' : 'keep')}
              />
            </div>

            {/* Secondary Numeric / Structural Filters */}
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  Jeda Keluaran Terakhir
                </span>
                <select
                  value={filters.excludeRecentDays}
                  onChange={(e) =>
                    updateFilter(
                      'excludeRecentDays',
                      Number(e.target.value) as 0 | 1 | 3 | 7
                    )
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0B1220] px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                >
                  <option value={0}>Tidak dibuang</option>
                  <option value={1}>Buang 1 hari terakhir</option>
                  <option value={3}>Buang 3 hari terakhir</option>
                  <option value={7}>Buang 7 hari terakhir</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  Ganjil / Genap (2D)
                </span>
                <select
                  value={filters.parity}
                  onChange={(e) =>
                    updateFilter('parity', e.target.value as 'all' | 'even' | 'odd')
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0B1220] px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                >
                  <option value="all">Semua</option>
                  <option value="even">Hanya Genap</option>
                  <option value="odd">Hanya Ganjil</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  Besar / Kecil (2D)
                </span>
                <select
                  value={filters.size}
                  onChange={(e) =>
                    updateFilter('size', e.target.value as 'all' | 'big' | 'small')
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0B1220] px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                >
                  <option value="all">Semua</option>
                  <option value="small">Kecil (00–49)</option>
                  <option value="big">Besar (50–99)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  Zona (2D)
                </span>
                <select
                  value={filters.zone}
                  onChange={(e) =>
                    updateFilter('zone', e.target.value as 'all' | 'tengah' | 'tepi')
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0B1220] px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                >
                  <option value="all">Semua</option>
                  <option value="tengah">Tengah (25–74)</option>
                  <option value="tepi">Tepi (00–24 / 75–99)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  Izinkan Kepala (opsional)
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={filters.includeHeadDigits}
                  onChange={(e) =>
                    updateFilter('includeHeadDigits', e.target.value.replace(/\D/g, ''))
                  }
                  placeholder="Contoh: 01234"
                  className="w-full rounded-lg border border-white/15 bg-[#0B1220] px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-cyan-400"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  Blokir Ekor (opsional)
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={filters.excludeTailDigits}
                  onChange={(e) =>
                    updateFilter('excludeTailDigits', e.target.value.replace(/\D/g, ''))
                  }
                  placeholder="Contoh: 89"
                  className="w-full rounded-lg border border-white/15 bg-[#0B1220] px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-cyan-400"
                />
              </label>

              <div className="sm:col-span-2 flex flex-col justify-between gap-2 rounded-lg border border-white/10 bg-[#0B1220]/60 px-3 py-2">
                <label className="flex items-center justify-between text-[11px] font-semibold text-slate-200 cursor-pointer">
                  <span>Batas Jumlah Digit 2D (Kepala + Ekor)</span>
                  <input
                    type="checkbox"
                    checked={filters.useSumRange}
                    onChange={(e) => updateFilter('useSumRange', e.target.checked)}
                    className="h-4 w-4 accent-cyan-400 cursor-pointer"
                  />
                </label>
                <div className="flex items-center gap-2 text-xs">
                  <input
                    type="number"
                    min={0}
                    max={18}
                    disabled={!filters.useSumRange}
                    value={filters.sumMin}
                    onChange={(e) =>
                      updateFilter('sumMin', Math.min(18, Math.max(0, Number(e.target.value) || 0)))
                    }
                    className="w-16 rounded border border-white/15 bg-[#0B1220] px-2 py-1 text-white disabled:opacity-40"
                  />
                  <span className="text-slate-400">s/d</span>
                  <input
                    type="number"
                    min={0}
                    max={18}
                    disabled={!filters.useSumRange}
                    value={filters.sumMax}
                    onChange={(e) =>
                      updateFilter('sumMax', Math.min(18, Math.max(0, Number(e.target.value) || 18)))
                    }
                    className="w-16 rounded border border-white/15 bg-[#0B1220] px-2 py-1 text-white disabled:opacity-40"
                  />
                </div>
              </div>
            </div>

            {/* Output Controls + Kept Grid */}
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-white">
                    Hasil Lolos ({sortedKept.length} line)
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    Klik angka untuk membuka popup Erek-Erek 2D.
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Pemisah salinan"
                    value={outputSep}
                    onChange={(e) => setOutputSep(e.target.value as RacikOutputSep)}
                    className="rounded-lg border border-white/15 bg-[#0B1220] px-2.5 py-1.5 text-xs text-white"
                  >
                    {SEP_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Urutan"
                    value={sortMode}
                    onChange={(e) => setSortMode(e.target.value as RacikSortMode)}
                    className="rounded-lg border border-white/15 bg-[#0B1220] px-2.5 py-1.5 text-xs text-white"
                  >
                    {SORT_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleCopyOutput}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/30 cursor-pointer"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {copied ? 'Tersalin' : 'Salin Hasil'}
                  </button>
                </div>
              </div>

              {sortedKept.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/15 bg-[#0B1220]/50 p-6 text-center text-xs text-slate-400">
                  Belum ada angka yang lolos. Tambahkan bahan di tab{' '}
                  <strong className="text-slate-200">1. Bahan</strong> atau longgarkan filter pangkas.
                </div>
              ) : (
                <div className="flex max-h-72 flex-wrap gap-1.5 overflow-y-auto pr-1">
                  {sortedKept.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setPopupTail(item.tail2D)}
                      className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-semibold tabular-nums transition-transform hover:scale-105 cursor-pointer ${quotaChipClasses(
                        item.quotaStatus,
                        item.restored
                      )}`}
                      title={`Status: ${item.quotaStatus ?? 'netral'} · Skor aman: ${item.score}${
                        item.erekRelated ? ' · Terkait Erek-Erek' : ''
                      }${item.restored ? ' · Dikembalikan manual' : ''}`}
                    >
                      {item.value}
                    </button>
                  ))}
                </div>
              )}

              {/* Audit Legend */}
              <div className="flex flex-wrap items-center gap-3 border-t border-white/10 pt-2.5 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-white/90" /> Putih (Sisa 2)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#1D4ED8]" /> Biru (Sisa 1)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#DC2626]" /> Merah (Habis)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#FACC15]" /> Kuning (Pinjam)
                </span>
              </div>
            </div>

            {/* Expandable Removed Audit */}
            <div className="rounded-xl border border-rose-400/25 bg-rose-500/[0.05]">
              <button
                type="button"
                onClick={() => setShowRemoved((v) => !v)}
                className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-bold text-rose-100 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-rose-300" aria-hidden="true" />
                  Audit Angka Terbuang ({pipeline.removed.length})
                </span>
                {showRemoved ? (
                  <ChevronUp className="h-4 w-4 text-rose-200" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-rose-200" aria-hidden="true" />
                )}
              </button>
              {showRemoved && (
                <div className="max-h-72 space-y-1.5 overflow-y-auto border-t border-rose-400/20 p-3">
                  {pipeline.removed.length === 0 ? (
                    <div className="text-center text-xs text-slate-400 py-3">
                      Tidak ada angka yang terbuang oleh aturan saat ini.
                    </div>
                  ) : (
                    pipeline.removed.map((rem) => (
                      <div
                        key={rem.value}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0B1220]/70 px-3 py-2"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPopupTail(rem.tail2D)}
                            className="rounded border border-rose-400/40 bg-rose-500/20 px-2 py-0.5 font-mono text-xs font-bold text-rose-100 cursor-pointer"
                          >
                            {rem.value}
                          </button>
                          <div className="flex flex-wrap gap-1">
                            {rem.reasons.map((r) => (
                              <span
                                key={r}
                                className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-slate-300"
                              >
                                {r}
                              </span>
                            ))}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRestoreRemoved(rem.value)}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/15 px-2 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                        >
                          <Undo2 className="h-3 w-3" aria-hidden="true" />
                          Kembalikan
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: MODAL */}
        {subTab === 'modal' && (
          <div className="space-y-4">
            {(modalResult.isOverBep || modalResult.isOverStopLoss) && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/50 bg-amber-500/15 px-4 py-3 text-xs text-amber-100">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                <div className="space-y-0.5">
                  {modalResult.isOverStopLoss && (
                    <div className="font-bold">
                      Modal bersih melewati batas Total CAP ({formatMoney(modalCfg.totalCap, modalCfg.currency)}).
                    </div>
                  )}
                  {modalResult.isOverBep && (
                    <div>
                      Jumlah line saat ini ({modalResult.lineCount}) melebihi batas impas BEP ({modalResult.maxSafeLinesForBep} line). Jika tembus 1 line rata, hasil bersih tetap minus.
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">Satuan</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['UNIT', 'RP'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setModalCfg((m) => ({ ...m, currency: c }))}
                      className={`rounded-lg border py-1.5 text-xs font-bold cursor-pointer ${
                        modalCfg.currency === c
                          ? 'border-cyan-400/60 bg-cyan-500/20 text-white'
                          : 'border-white/10 bg-[#0B1220] text-slate-300'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">Pola Bagi Modal</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'flat', label: 'Rata (Flat)' },
                      { id: 'split', label: 'Split Utama/Cad' },
                    ] as const
                  ).map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setModalCfg((m) => ({ ...m, allocationMode: o.id }))}
                      className={`rounded-lg border py-1.5 text-xs font-semibold cursor-pointer ${
                        modalCfg.allocationMode === o.id
                          ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                          : 'border-white/10 bg-[#0B1220] text-slate-300'
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>

              {modalCfg.allocationMode === 'split' && (
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-slate-300">
                    Porsi Utama ({modalCfg.splitPrimaryPct}% / {100 - modalCfg.splitPrimaryPct}%)
                  </span>
                  <input
                    type="range"
                    min={50}
                    max={90}
                    step={5}
                    value={modalCfg.splitPrimaryPct}
                    onChange={(e) =>
                      setModalCfg((m) => ({ ...m, splitPrimaryPct: Number(e.target.value) }))
                    }
                    className="w-full accent-cyan-400"
                  />
                </label>
              )}

              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  Total CAP ({modalCfg.currency})
                </span>
                <input
                  type="number"
                  min={0}
                  value={modalCfg.totalCap}
                  onChange={(e) =>
                    setModalCfg((m) => ({
                      ...m,
                      totalCap: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0B1220] px-3 py-1.5 font-mono text-sm text-white"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  Batas Stop-Loss (%)
                </span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={modalCfg.stopLossPct}
                  onChange={(e) =>
                    setModalCfg((m) => ({
                      ...m,
                      stopLossPct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                    }))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0B1220] px-3 py-1.5 font-mono text-sm text-white"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">Diskon (%)</span>
                <input
                  type="number"
                  min={0}
                  max={90}
                  value={modalCfg.discountPct}
                  onChange={(e) =>
                    setModalCfg((m) => ({
                      ...m,
                      discountPct: Math.min(90, Math.max(0, Number(e.target.value) || 0)),
                    }))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0B1220] px-3 py-1.5 font-mono text-sm text-white"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  Hadiah / Odds (×)
                </span>
                <input
                  type="number"
                  min={1}
                  value={modalCfg.odds}
                  onChange={(e) =>
                    setModalCfg((m) => ({
                      ...m,
                      odds: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0B1220] px-3 py-1.5 font-mono text-sm text-white"
                />
              </label>
            </div>

            {/* Real-time Outcome Cards */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/[0.09] p-4">
                <div className="text-[11px] uppercase tracking-wider text-emerald-200/80">
                  Jika Tembus (Utama)
                </div>
                <div className="mt-1 text-xl font-bold text-white tabular-nums">
                  {formatMoney(modalResult.netProfitPrimary, modalCfg.currency)}
                </div>
                <div className="mt-0.5 text-[11px] text-emerald-200 tabular-nums">
                  Bayaran: {formatMoney(modalResult.grossPayoutPrimary, modalCfg.currency)} · ROI{' '}
                  {modalResult.roiPrimaryPct}%
                </div>
              </div>

              <div className="rounded-xl border border-rose-400/35 bg-rose-500/[0.08] p-4">
                <div className="text-[11px] uppercase tracking-wider text-rose-200/80">
                  Jika Meleset
                </div>
                <div className="mt-1 text-xl font-bold text-rose-100 tabular-nums">
                  -{formatMoney(modalResult.netCost, modalCfg.currency)}
                </div>
                <div className="mt-0.5 text-[11px] text-rose-200/90 tabular-nums">
                  Hemat diskon: {formatMoney(modalResult.discountSaved, modalCfg.currency)}
                </div>
              </div>

              <div className="rounded-xl border border-cyan-400/30 bg-cyan-500/[0.08] p-4">
                <div className="text-[11px] uppercase tracking-wider text-cyan-200/80">
                  Max Line Guard (BEP)
                </div>
                <div className="mt-1 text-xl font-bold text-white tabular-nums">
                  {modalResult.maxSafeLinesForBep} line
                </div>
                <div className="mt-0.5 text-[11px] text-cyan-200/90 tabular-nums">
                  Dipakai: {modalResult.lineCount} line
                </div>
              </div>

              <div className="rounded-xl border border-white/15 bg-white/[0.04] p-4">
                <div className="text-[11px] uppercase tracking-wider text-slate-300">
                  Batas Stop-Loss ({modalCfg.stopLossPct}%)
                </div>
                <div className="mt-1 text-xl font-bold text-amber-200 tabular-nums">
                  {formatMoney(modalResult.stopLossLimit, modalCfg.currency)}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                  Sisa cadangan: {formatMoney(modalResult.effectiveCap, modalCfg.currency)}
                </div>
              </div>
            </div>

            {/* Allocation Breakdown Table */}
            <div className="overflow-x-auto rounded-xl border border-white/10 bg-white/[0.03]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 bg-white/[0.04] text-[11px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">Kelompok</th>
                    <th className="px-4 py-2.5">Jumlah Line</th>
                    <th className="px-4 py-2.5">Pasang / Line</th>
                    <th className="px-4 py-2.5">Bayaran Jika Tembus</th>
                    <th className="px-4 py-2.5">Bersih Jika Tembus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10 font-mono tabular-nums text-slate-200">
                  <tr>
                    <td className="px-4 py-2.5 font-sans font-semibold text-white">
                      Utama (Putih / Netral)
                    </td>
                    <td className="px-4 py-2.5">{modalResult.primaryCount}</td>
                    <td className="px-4 py-2.5">
                      {formatMoney(modalResult.primaryStake, modalCfg.currency)}
                    </td>
                    <td className="px-4 py-2.5">
                      {formatMoney(modalResult.grossPayoutPrimary, modalCfg.currency)}
                    </td>
                    <td
                      className={`px-4 py-2.5 font-bold ${
                        modalResult.netProfitPrimary >= 0
                          ? 'text-emerald-300'
                          : 'text-rose-300'
                      }`}
                    >
                      {formatMoney(modalResult.netProfitPrimary, modalCfg.currency)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-sans font-semibold text-slate-200">
                      Cadangan (Biru / Lainnya)
                    </td>
                    <td className="px-4 py-2.5">{modalResult.secondaryCount}</td>
                    <td className="px-4 py-2.5">
                      {formatMoney(modalResult.secondaryStake, modalCfg.currency)}
                    </td>
                    <td className="px-4 py-2.5">
                      {formatMoney(modalResult.grossPayoutSecondary, modalCfg.currency)}
                    </td>
                    <td
                      className={`px-4 py-2.5 font-bold ${
                        modalResult.netProfitSecondary >= 0
                          ? 'text-emerald-300'
                          : 'text-rose-300'
                      }`}
                    >
                      {formatMoney(modalResult.netProfitSecondary, modalCfg.currency)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: UJI & PRESET */}
        {subTab === 'uji' && (
          <div className="space-y-5">
            {/* Backtest Section */}
            <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                    <History className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                    Time-Machine Backtest ({activeMarketLabel} · {mode})
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    {backtestBaseCandidates
                      ? `Menguji ${backtestBaseCandidates.length} kandidat dari BBFS/Poltar/Manual terhadap histori.`
                      : 'Mode 2D otomatis menguji ruang 00–99 dengan aturan pangkas aktif.'}{' '}
                    Setiap hari uji T hanya melihat data sebelum tanggal T (tanpa kebocoran data masa depan).
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {BACKTEST_RANGES.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setBacktestRange(r.id)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                        backtestRange === r.id
                          ? 'border-cyan-400/60 bg-cyan-500/20 text-white'
                          : 'border-white/10 bg-[#0B1220] text-slate-300'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100">
                Catatan jujur: Uji histori hanya mengukur disiplin biaya, tingkat kena, dan drawdown aturan di masa lalu — <strong>bukan jaminan</strong> hasil berikutnya.
              </div>

              {backtestResult && (
                <>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <div className="rounded-lg border border-white/10 bg-[#0B1220]/70 p-3">
                      <div className="text-[10px] uppercase text-slate-400">Kena / Meleset</div>
                      <div className="text-sm font-bold text-white tabular-nums">
                        {backtestResult.wins} / {backtestResult.losses}
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-[#0B1220]/70 p-3">
                      <div className="text-[10px] uppercase text-slate-400">Hit Rate</div>
                      <div className="text-sm font-bold text-cyan-200 tabular-nums">
                        {backtestResult.hitRatePct}%
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-[#0B1220]/70 p-3">
                      <div className="text-[10px] uppercase text-slate-400">Max Meleset</div>
                      <div className="text-sm font-bold text-amber-200 tabular-nums">
                        {backtestResult.maxLoseStreak}× beruntun
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-[#0B1220]/70 p-3">
                      <div className="text-[10px] uppercase text-slate-400">Saldo Bersih</div>
                      <div
                        className={`text-sm font-bold tabular-nums ${
                          backtestResult.netBalance >= 0
                            ? 'text-emerald-300'
                            : 'text-rose-300'
                        }`}
                      >
                        {backtestResult.netBalance >= 0 ? '+' : ''}
                        {formatMoney(backtestResult.netBalance, modalCfg.currency)}
                      </div>
                    </div>
                    <div className="col-span-2 sm:col-span-1 rounded-lg border border-white/10 bg-[#0B1220]/70 p-3">
                      <div className="text-[10px] uppercase text-slate-400">ROI</div>
                      <div
                        className={`text-sm font-bold tabular-nums ${
                          backtestResult.roiPct >= 0
                            ? 'text-emerald-300'
                            : 'text-rose-300'
                        }`}
                      >
                        {backtestResult.roiPct >= 0 ? '+' : ''}
                        {backtestResult.roiPct}%
                      </div>
                    </div>
                  </div>

                  <div className="max-h-72 overflow-x-auto overflow-y-auto rounded-lg border border-white/10 bg-[#0B1220]/60">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 border-b border-white/10 bg-[#0F172A] text-[10px] uppercase tracking-wider text-slate-400">
                        <tr>
                          <th className="px-3 py-2">Tanggal</th>
                          <th className="px-3 py-2">Keluar</th>
                          <th className="px-3 py-2">Line</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2 text-right">Net Hari</th>
                          <th className="px-3 py-2 text-right">Saldo</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10 font-mono tabular-nums text-slate-200">
                        {backtestResult.rows.map((row) => (
                          <tr key={`${row.date}_${row.actualRaw}`} className="hover:bg-white/[0.03]">
                            <td className="px-3 py-2 font-sans text-slate-300 whitespace-nowrap">
                              {row.date}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setPopupTail(row.actualTail)}
                                className="rounded border border-white/15 bg-white/[0.06] px-1.5 py-0.5 text-cyan-200 hover:border-cyan-400/50 cursor-pointer"
                                title="Buka Erek-Erek"
                              >
                                {row.actualTail}
                              </button>
                            </td>
                            <td className="px-3 py-2">{row.keptCount}</td>
                            <td className="px-3 py-2 font-sans">
                              {row.skippedReason ? (
                                <span className="text-[11px] text-slate-400">
                                  {row.skippedReason}
                                </span>
                              ) : row.hit ? (
                                <span className="rounded border border-emerald-400/40 bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
                                  KENA
                                </span>
                              ) : (
                                <span className="rounded border border-rose-400/35 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200">
                                  MELESET
                                </span>
                              )}
                            </td>
                            <td
                              className={`px-3 py-2 text-right whitespace-nowrap ${
                                row.dayNet > 0
                                  ? 'text-emerald-300'
                                  : row.dayNet < 0
                                    ? 'text-rose-300'
                                    : 'text-slate-400'
                              }`}
                            >
                              {row.dayNet > 0 ? '+' : ''}
                              {formatMoney(row.dayNet, modalCfg.currency)}
                            </td>
                            <td
                              className={`px-3 py-2 text-right whitespace-nowrap font-bold ${
                                row.runningBalance >= 0
                                  ? 'text-emerald-200'
                                  : 'text-rose-200'
                              }`}
                            >
                              {row.runningBalance >= 0 ? '+' : ''}
                              {formatMoney(row.runningBalance, modalCfg.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            {/* Preset Vault */}
            <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-white">Brankas Preset</h2>
                  <p className="text-[11px] text-slate-400">
                    Simpan resep lengkap (bahan, pangkas, dan modal) di perangkat ini.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleExportPresets}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.1] cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Export JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowImportBox((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.1] cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Import JSON
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json"
                    onChange={handleImportFile}
                    className="hidden"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSavePreset();
                  }}
                  placeholder="Nama preset, contoh: SDY Aman 25 Line"
                  className="flex-1 rounded-lg border border-white/15 bg-[#0B1220] px-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-400"
                />
                <button
                  type="button"
                  onClick={handleSavePreset}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-400/50 bg-cyan-500/20 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500/30 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  Simpan Preset
                </button>
              </div>

              {showImportBox && (
                <div className="space-y-2 rounded-lg border border-white/15 bg-[#0B1220]/80 p-3">
                  <textarea
                    rows={3}
                    value={importJsonText}
                    onChange={(e) => setImportJsonText(e.target.value)}
                    placeholder="Tempel isi JSON preset di sini..."
                    className="w-full rounded border border-white/15 bg-[#080F1E] px-2.5 py-1.5 font-mono text-[11px] text-white outline-none focus:border-cyan-400"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-xs text-cyan-300 hover:underline cursor-pointer"
                    >
                      Atau pilih file .json
                    </button>
                    <button
                      type="button"
                      onClick={() => applyImportedJson(importJsonText)}
                      className="rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-100 cursor-pointer"
                    >
                      Proses Import
                    </button>
                  </div>
                </div>
              )}

              {presets.length === 0 ? (
                <div className="rounded-lg border border-dashed border-white/15 p-4 text-center text-xs text-slate-400">
                  Belum ada preset tersimpan.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {presets.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0B1220]/70 px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-white">{p.name}</div>
                        <div className="text-[10px] text-slate-400">
                          {p.market.toUpperCase()} · {p.mode} · {p.savedAt}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleApplyPreset(p)}
                          className="rounded-md border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/25 cursor-pointer"
                        >
                          Pakai
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePreset(p.id)}
                          aria-label={`Hapus preset ${p.name}`}
                          className="rounded-md border border-white/10 bg-white/[0.04] p-1.5 text-slate-400 hover:border-rose-400/40 hover:text-rose-200 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Mini Erek-Erek Popup */}
      {popupTail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          onClick={() => setPopupTail(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-cyan-400/35 bg-[#0B1220] p-5 text-slate-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-cyan-300">
                  Erek-Erek 2D
                </div>
                <div className="font-mono text-2xl font-bold text-white tabular-nums">
                  {popupTail.slice(-2).padStart(2, '0')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPopupTail(null)}
                aria-label="Tutup popup"
                className="rounded-lg border border-white/10 bg-white/[0.05] p-1.5 text-slate-300 hover:bg-white/[0.1] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {activeErekEntry ? (
              <div className="mt-3 space-y-2.5 text-xs">
                <div>
                  <span className="text-[10px] uppercase text-slate-400">Buku Mimpi</span>
                  <p className="mt-0.5 text-slate-100 leading-relaxed">
                    {activeErekEntry.buku_mimpi}
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-lg border border-white/10 bg-white/[0.03] p-2">
                    <span className="text-[10px] uppercase text-slate-400">Angka Pelarian</span>
                    <div className="mt-0.5 text-slate-100">{activeErekEntry.angka_pelarian}</div>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-white/[0.03] p-2">
                    <span className="text-[10px] uppercase text-slate-400">Gaya Baru</span>
                    <div className="mt-0.5 text-slate-100">{activeErekEntry.gaya_baru}</div>
                  </div>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-slate-400">Erek Erek</span>
                  <p className="mt-0.5 text-slate-200">{activeErekEntry.erek_erek}</p>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-slate-400">Kode Alam</span>
                  <p className="mt-0.5 text-slate-200">{activeErekEntry.kode_alam}</p>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-slate-400">Angka Terkait</span>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {activeErekEntry.terkait.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setPopupTail(t)}
                        className="rounded border border-cyan-400/35 bg-cyan-500/15 px-2 py-0.5 font-mono text-xs text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-400">
                Data Erek-Erek untuk angka {popupTail} tidak ditemukan.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
