import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  BookOpen,
  Calculator,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  Flame,
  FlipVertical2,
  Grid3x3,
  History,
  Info,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Split,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildDatasetFromTabel303,
  getAvailablePredixMonths,
  parseManualPredixInput,
} from '../engines/datasetAdapter';
import type { CrowdResult } from '../engines/crowdEngine';
import type {
  HedgeCellStatus,
  HedgePair,
  HedgeResult,
  NumberAuditEntry,
} from '../engines/hedgeEngine';
import {
  DEFAULT_LOWEST_PAYOUT_ODDS,
  type LowestPayoutResult,
} from '../engines/lowestPayoutEngine';
import { getPredixEngineById, PREDIX_ENGINES } from '../engines/logicRegistry';
import type {
  LowestPayoutConfig,
  PredixConfig,
  PredixDataset,
  PredixSnapshot,
} from '../engines/types';
import type { ResultsPayload } from '../types';
import { getPredixMarketSummaries } from '../engines/bosPredictionBuilder';
import { buildRecapFromPayload } from '../engines/recapEngine';
import { BosPredictionPanel } from './BosPredictionPanel';
import { CrowdPanel } from './CrowdPanel';
import { LowestPayoutPanel } from './LowestPayoutPanel';
import { RecapPanel } from './RecapPanel';

interface PredixViewProps {
  payload: ResultsPayload;
  onRefreshSource?: () => Promise<boolean>;
  onRefreshSourcePayload?: () => Promise<ResultsPayload | null>;
  onOpenAlurLogika?: () => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

type HeatmapFilter = 'all' | HedgeCellStatus;

const DEFAULT_CONFIG: PredixConfig = {
  totalBudgetUnits: 600,
  stopLossPercent: 30,
};

const LP_CONFIG_STORAGE_KEY = 'predix_lowest_payout_tickets_v1';
const VISIBLE_LOGICS_STORAGE_KEY = 'predix_visible_logics_v1';

const SHORT_LOGIC_INFO: Record<string, string> = {
  logika_hedge:
    'Memilih angka paling sepi dengan bobot 2 arah lintas 3 bos, lalu membentuk pasangan sepi dan penyeimbang.',
  logika_hedge_100:
    'Memilih angka paling sepi secara langsung dengan bobot setara 3 bos (tanpa alur 2 tahap dibalik).',
  logika_crowd:
    'Memetakan angka paling ramai dengan bobot 2 arah lintas 3 bos beserta status blokir di logika hedge.',
  logika_crowd_100:
    'Memetakan angka paling ramai secara langsung dengan bobot setara 3 bos, dibandingkan ke HEDGE 100%.',
  logika_lowest_payout:
    'Menghitung angka dengan perkiraan beban bayar terendah untuk menjaga batas eksposur dan risiko.',
};

function loadVisibleLogicIds(): string[] {
  const allIds = PREDIX_ENGINES.map((e) => e.id);
  try {
    const raw = localStorage.getItem(VISIBLE_LOGICS_STORAGE_KEY);
    if (!raw) return allIds;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return allIds;
    const valid = parsed.filter(
      (id): id is string => typeof id === 'string' && allIds.includes(id)
    );
    return valid.length > 0 ? valid : allIds;
  } catch {
    return allIds;
  }
}

const DEFAULT_LP_CONFIG: LowestPayoutConfig = {
  spaceMode: '2D',
  defaultOdds: { ...DEFAULT_LOWEST_PAYOUT_ODDS },
  tickets: [],
};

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

function cellClasses(status: HedgeCellStatus, selected: boolean, dimmed: boolean): string {
  const base =
    'relative flex min-h-[38px] flex-col items-center justify-center rounded-lg border py-2 text-xs font-semibold tabular-nums transition-all cursor-pointer select-none';
  const ring = selected ? ' ring-2 ring-white/80 scale-[1.03] z-10' : '';
  const dim = dimmed ? ' opacity-20' : ' hover:brightness-110';

  if (status === 'hotspot') {
    return `${base} border-rose-400/50 bg-gradient-to-br from-rose-500/35 to-orange-500/25 text-rose-100${ring}${dim}`;
  }
  if (status === 'hedge') {
    return `${base} border-emerald-400/50 bg-gradient-to-br from-emerald-500/30 to-cyan-500/25 text-emerald-100${ring}${dim}`;
  }
  if (status === 'split') {
    return `${base} border-amber-400/60 bg-gradient-to-br from-amber-500/35 to-yellow-500/25 text-amber-100${ring}${dim}`;
  }
  return `${base} border-white/10 bg-white/[0.04] text-slate-400${ring}${dim}`;
}

function statusBadge(status: HedgeCellStatus): { label: string; className: string } {
  if (status === 'hotspot') {
    return {
      label: 'Hot Spot / Ramai',
      className: 'border-rose-400/40 bg-rose-500/20 text-rose-200',
    };
  }
  if (status === 'hedge') {
    return {
      label: 'HEDGE / Anti-Keramaian',
      className: 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200',
    };
  }
  if (status === 'split') {
    return {
      label: 'SPLIT / Penyeimbang',
      className: 'border-amber-400/40 bg-amber-500/20 text-amber-200',
    };
  }
  return {
    label: 'Netral / Di luar filter',
    className: 'border-white/15 bg-white/10 text-slate-300',
  };
}

function PairCard({
  pair,
  onPickNumber,
}: {
  pair: HedgePair;
  onPickNumber: (num: string) => void;
}) {
  const isHedge = pair.type === 'HEDGE';
  return (
    <div
      className={`rounded-xl border p-3.5 backdrop-blur-md transition-colors ${
        isHedge
          ? 'border-emerald-400/30 bg-emerald-500/[0.08]'
          : 'border-amber-400/35 bg-amber-500/[0.08]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={`text-[11px] font-semibold tracking-wide uppercase ${
            isHedge ? 'text-emerald-300' : 'text-amber-300'
          }`}
        >
          {pair.id} · {pair.type}
        </span>
        <span className="text-[11px] text-slate-300 tabular-nums">
          {pair.allocationPercent}% · {pair.allocationUnits} unit
        </span>
      </div>

      <div className="mt-2.5 flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPickNumber(pair.a)}
          className={`flex-1 rounded-lg border py-2 text-center text-base font-bold tabular-nums transition-colors cursor-pointer ${
            isHedge
              ? 'border-emerald-300/40 bg-emerald-500/20 text-emerald-50 hover:bg-emerald-500/30'
              : 'border-rose-300/40 bg-rose-500/20 text-rose-50 hover:bg-rose-500/30'
          }`}
        >
          {pair.a}
        </button>
        <span className="text-xs font-medium text-slate-400">—</span>
        <button
          type="button"
          onClick={() => onPickNumber(pair.b)}
          className={`flex-1 rounded-lg border py-2 text-center text-base font-bold tabular-nums transition-colors cursor-pointer ${
            isHedge
              ? 'border-cyan-300/40 bg-cyan-500/20 text-cyan-50 hover:bg-cyan-500/30'
              : 'border-emerald-300/40 bg-emerald-500/20 text-emerald-50 hover:bg-emerald-500/30'
          }`}
        >
          {pair.b}
        </button>
      </div>

      <p className="mt-2 text-[11px] leading-relaxed text-slate-300/90">
        {pair.reason}
      </p>
    </div>
  );
}

export function PredixView({
  payload,
  onRefreshSource,
  onRefreshSourcePayload,
  onOpenAlurLogika,
  onNotify,
}: PredixViewProps) {
  const [visibleLogicIds, setVisibleLogicIds] = useState<string[]>(() =>
    loadVisibleLogicIds()
  );
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const settingsMenuRef = useRef<HTMLDivElement | null>(null);

  const visibleEngines = useMemo(() => {
    const filtered = PREDIX_ENGINES.filter((e) => visibleLogicIds.includes(e.id));
    return filtered.length > 0 ? filtered : PREDIX_ENGINES;
  }, [visibleLogicIds]);

  const [activeLogicId, setActiveLogicId] = useState<string>(() => {
    const initial = loadVisibleLogicIds();
    return initial[0] ?? PREDIX_ENGINES[0].id;
  });
  const activeEngine = useMemo(() => getPredixEngineById(activeLogicId), [activeLogicId]);

  useEffect(() => {
    try {
      localStorage.setItem(VISIBLE_LOGICS_STORAGE_KEY, JSON.stringify(visibleLogicIds));
    } catch {
      // Abaikan bila localStorage penuh
    }
  }, [visibleLogicIds]);

  useEffect(() => {
    if (
      visibleEngines.length > 0 &&
      !visibleEngines.some((e) => e.id === activeLogicId)
    ) {
      setActiveLogicId(visibleEngines[0].id);
    }
  }, [visibleEngines, activeLogicId]);

  useEffect(() => {
    if (!showSettingsMenu) return;
    function handleOutside(event: MouseEvent) {
      if (
        settingsMenuRef.current &&
        !settingsMenuRef.current.contains(event.target as Node)
      ) {
        setShowSettingsMenu(false);
      }
    }
    function handleEsc(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setShowSettingsMenu(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [showSettingsMenu]);

  function handleToggleLogicVisibility(logicId: string) {
    setVisibleLogicIds((prev) => {
      const exists = prev.includes(logicId);
      if (exists) {
        if (prev.length <= 1) {
          onNotify('Minimal 1 logika harus tetap ditampilkan di Predix.', 'error');
          return prev;
        }
        return prev.filter((id) => id !== logicId);
      }
      return PREDIX_ENGINES.map((e) => e.id).filter(
        (id) => id === logicId || prev.includes(id)
      );
    });
  }

  function handleShowAllLogics() {
    setVisibleLogicIds(PREDIX_ENGINES.map((e) => e.id));
  }

  const availableMonths = useMemo(() => getAvailablePredixMonths(payload), [payload]);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(
    availableMonths[0]?.monthKey ?? ''
  );

  useEffect(() => {
    if (
      availableMonths.length > 0 &&
      !availableMonths.some((m) => m.monthKey === selectedMonthKey)
    ) {
      setSelectedMonthKey(availableMonths[0].monthKey);
    }
  }, [availableMonths, selectedMonthKey]);

  const [manualDataset, setManualDataset] = useState<PredixDataset | null>(null);
  const [manualText, setManualText] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const [showManualModal, setShowManualModal] = useState(false);

  const [config, setConfig] = useState<PredixConfig>(DEFAULT_CONFIG);
  const [lpConfig, setLpConfig] = useState<LowestPayoutConfig>(() => {
    try {
      const raw = localStorage.getItem(LP_CONFIG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LowestPayoutConfig>;
        return {
          spaceMode: parsed.spaceMode === '4D' ? '4D' : '2D',
          defaultOdds: {
            ...DEFAULT_LOWEST_PAYOUT_ODDS,
            ...(parsed.defaultOdds ?? {}),
          },
          tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
        };
      }
    } catch {
      // Gunakan default kosong (Mode Proxy)
    }
    return DEFAULT_LP_CONFIG;
  });

  useEffect(() => {
    try {
      localStorage.setItem(LP_CONFIG_STORAGE_KEY, JSON.stringify(lpConfig));
    } catch {
      // Abaikan
    }
  }, [lpConfig]);

  const [isSyncing, setIsSyncing] = useState(false);

  const [heatmapFilter, setHeatmapFilter] = useState<HeatmapFilter>('all');
  const [selectedNumber, setSelectedNumber] = useState<string>('00');

  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showPluginModal, setShowPluginModal] = useState(false);
  const [showFormulaDetails, setShowFormulaDetails] = useState(false);
  const [showMobileTools, setShowMobileTools] = useState(false);
  const [showLogicInfo, setShowLogicInfo] = useState(false);
  const [showRecapTab, setShowRecapTab] = useState(false);

  const [snapshots, setSnapshots] = useState<PredixSnapshot[]>(() =>
    activeEngine.loadSnapshots()
  );
  const [openedSnapshot, setOpenedSnapshot] = useState<PredixSnapshot | null>(null);

  useEffect(() => {
    setSnapshots(activeEngine.loadSnapshots());
    setOpenedSnapshot(null);
    setShowLogicInfo(false);
  }, [activeEngine]);

  const isHedge100Engine = activeEngine.id === 'logika_hedge_100';
  const isCrowd100Engine = activeEngine.id === 'logika_crowd_100';
  const isCrowdEngine = activeEngine.id === 'logika_crowd' || isCrowd100Engine;
  const isLowestPayoutEngine = activeEngine.id === 'logika_lowest_payout';

  const effectiveConfig = useMemo<PredixConfig>(
    () => ({
      ...config,
      lowestPayout: lpConfig,
    }),
    [config, lpConfig]
  );

  // Refs agar handleSyncAndRecalculate bebas stale closure / race condition
  const latestPayloadRef = useRef(payload);
  const latestConfigRef = useRef(effectiveConfig);
  const latestEngineRef = useRef(activeEngine);
  const latestMonthKeyRef = useRef(selectedMonthKey);
  const syncSeqRef = useRef(0);

  latestPayloadRef.current = payload;
  latestConfigRef.current = effectiveConfig;
  latestEngineRef.current = activeEngine;
  latestMonthKeyRef.current = selectedMonthKey;

  const baseDataset = useMemo(
    () => buildDatasetFromTabel303(payload, selectedMonthKey),
    [payload, selectedMonthKey]
  );

  const activeDataset = manualDataset ?? baseDataset;

  const liveResult = useMemo(
    () => activeEngine.calculate(activeDataset, effectiveConfig),
    [activeEngine, activeDataset, effectiveConfig]
  );

  // Recap ringkas 3 hari terakhir untuk badge cepat & strip status pada tiap kartu pasaran
  const quickRecap = useMemo(
    () => buildRecapFromPayload(payload, 3),
    [payload]
  );

  const rawDisplayedResult = openedSnapshot ? openedSnapshot.result : liveResult;
  const hedgeResult =
    !isCrowdEngine && !isLowestPayoutEngine
      ? (rawDisplayedResult as HedgeResult)
      : null;
  const crowdResult = isCrowdEngine ? (rawDisplayedResult as CrowdResult) : null;
  const lowestPayoutResult = isLowestPayoutEngine
    ? (rawDisplayedResult as LowestPayoutResult)
    : null;

  const selectedEntry: NumberAuditEntry | undefined = useMemo(
    () => hedgeResult?.entries.find((e) => e.number === selectedNumber),
    [hedgeResult, selectedNumber]
  );

  const maxHeadValue = useMemo(
    () =>
      Math.max(
        1,
        ...(hedgeResult?.headDistribution ?? []).map((d) =>
          Math.max(d.hotCount, d.hedgeCount)
        )
      ),
    [hedgeResult]
  );

  const maxTailValue = useMemo(
    () =>
      Math.max(
        1,
        ...(hedgeResult?.tailDistribution ?? []).map((d) =>
          Math.max(d.hotCount, d.hedgeCount)
        )
      ),
    [hedgeResult]
  );

  /**
   * Sinkronkan snapshot terbaru (lotto, pools, sgp, sdy, sdy_6d, hk_6d) dan jalankan ulang
   * logika yang sedang aktif tanpa menimpa/menghapus Riwayat Tersimpan.
   */
  async function handleSyncAndRecalculate(options?: { silent?: boolean }) {
    const silent = Boolean(options?.silent);
    const seq = ++syncSeqRef.current;
    if (!silent) {
      setManualDataset(null);
      setOpenedSnapshot(null);
      setManualError(null);
    }
    setIsSyncing(true);

    try {
      let freshPayload: ResultsPayload | null = null;
      let refreshedRemote = false;

      if (onRefreshSourcePayload) {
        freshPayload = await onRefreshSourcePayload();
        refreshedRemote = freshPayload !== null;
      } else if (onRefreshSource) {
        refreshedRemote = await onRefreshSource();
      }

      // Cegah race condition bila ada klik sync berikutnya sebelum request ini selesai
      if (seq !== syncSeqRef.current) return;

      const resolvedPayload = freshPayload ?? latestPayloadRef.current;

      const months = getAvailablePredixMonths(resolvedPayload);
      const nextMonthKey =
        months.some((m) => m.monthKey === latestMonthKeyRef.current)
          ? latestMonthKeyRef.current
          : months[0]?.monthKey ?? '';

      if (nextMonthKey && nextMonthKey !== latestMonthKeyRef.current) {
        setSelectedMonthKey(nextMonthKey);
      }

      const freshDataset = buildDatasetFromTabel303(resolvedPayload, nextMonthKey);
      const engine = latestEngineRef.current;
      engine.calculate(freshDataset, latestConfigRef.current);

      if (silent) {
        return;
      }

      if (refreshedRemote) {
        onNotify(
          `Sinkronisasi langsung Tabel303 Sync (${resolvedPayload.last_updated}) berhasil & "${engine.name}" dihitung ulang.`
        );
      } else {
        onNotify(
          `Menggunakan data aktif Tabel303 Sync (${resolvedPayload.last_updated}) & "${engine.name}" dihitung ulang.`
        );
      }
    } finally {
      if (seq === syncSeqRef.current) {
        setIsSyncing(false);
      }
    }
  }

  // Tarik otomatis data terbaru dari GitHub saat menu Predix dibuka
  useEffect(() => {
    void handleSyncAndRecalculate({ silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleCalculateAndSave() {
    setOpenedSnapshot(null);
    const result = activeEngine.calculate(activeDataset, effectiveConfig);
    const updatedList = activeEngine.saveSnapshot(result, activeDataset);
    setSnapshots(updatedList);
    onNotify(
      `Hasil "${activeEngine.name}" dihitung & disimpan (${activeEngine.storageKey}).`
    );
  }

  async function handleCopySummary() {

    const sourceLabel = openedSnapshot
      ? {
          ...activeDataset,
          monthLabel: openedSnapshot.monthLabel,
          sourceLabel: `${openedSnapshot.sourceLabel} (Riwayat ${openedSnapshot.savedAt})`,
          hasPartialWarning: openedSnapshot.hasPartialWarning,
        }
      : activeDataset;
    const text = activeEngine.formatCopySummary(rawDisplayedResult, sourceLabel);
    try {
      await copyTextFallback(text);
      onNotify('Ringkasan hasil berhasil disalin ke clipboard.');
    } catch {
      onNotify('Gagal menyalin hasil ke clipboard.', 'error');
    }
  }

  function handleApplyManual() {
    setManualError(null);
    try {
      const parsed = parseManualPredixInput(manualText, baseDataset);
      setManualDataset(parsed);
      setOpenedSnapshot(null);
      setShowManualModal(false);
      onNotify('Simulasi Paste Manual diterapkan secara deterministik.');
    } catch (err) {
      setManualError(err instanceof Error ? err.message : 'Format teks tidak valid.');
    }
  }

  function handleReset() {
    setManualDataset(null);
    setManualText('');
    setManualError(null);
    setOpenedSnapshot(null);
    setConfig(DEFAULT_CONFIG);
    if (isLowestPayoutEngine) {
      setLpConfig(DEFAULT_LP_CONFIG);
    }
    setHeatmapFilter('all');
    onNotify('Input manual dibersihkan & kembali ke data Tabel303 Sync.');
  }

  function handleDeleteSnapshot(id: string) {
    const next = activeEngine.deleteSnapshot(id);
    setSnapshots(next);
    if (openedSnapshot?.id === id) {
      setOpenedSnapshot(null);
    }
    onNotify('Snapshot riwayat dihapus.');
  }

  function handleClearAllSnapshots() {
    activeEngine.clearSnapshots();
    setSnapshots([]);
    setOpenedSnapshot(null);
    onNotify(`Seluruh riwayat "${activeEngine.name}" dibersihkan.`);
  }

  function handlePickNumber(num: string) {
    setSelectedNumber(num);
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-700/60 bg-[#080F1E] text-slate-100 shadow-xl">
      {/* Subtle Ambient Glass Background */}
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
        className="pointer-events-none absolute bottom-0 left-1/3 h-64 w-64 rounded-full bg-rose-500/10 blur-3xl"
      />

      <div className="relative z-10 p-4 sm:p-6 space-y-5">
        {/* Header */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Layers className="h-5 w-5 text-cyan-300" aria-hidden="true" />
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                predix
              </h1>
              <span className="rounded-md border border-cyan-400/30 bg-cyan-500/15 px-2 py-0.5 text-[11px] font-medium text-cyan-200">
                100% Deterministik
              </span>
              {activeDataset.isManual && (
                <span className="rounded-md border border-amber-400/40 bg-amber-500/20 px-2 py-0.5 text-[11px] font-medium text-amber-200">
                  Mode Paste Manual
                </span>
              )}
              {openedSnapshot && (
                <span className="rounded-md border border-sky-400/40 bg-sky-500/20 px-2 py-0.5 text-[11px] font-medium text-sky-200">
                  Melihat Riwayat: {openedSnapshot.savedAt}
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowLogicInfo((prev) => !prev)}
                aria-expanded={showLogicInfo}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  showLogicInfo
                    ? 'border-amber-300/45 bg-amber-400/15 text-amber-100'
                    : 'border-white/15 bg-white/[0.05] text-slate-300 hover:border-cyan-400/35 hover:text-white'
                }`}
              >
                {showLogicInfo ? (
                  <EyeOff className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                ) : (
                  <Eye className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                )}
                Apa itu {activeEngine.name}?
              </button>

              <span className="text-[11px] text-slate-400">
                <span className="hidden sm:inline">
                  {openedSnapshot ? openedSnapshot.sourceLabel : activeDataset.sourceLabel} ·{' '}
                </span>
                Periode{' '}
                <span className="text-slate-200">
                  {openedSnapshot ? openedSnapshot.monthLabel : activeDataset.monthLabel}
                </span>
              </span>
            </div>

            {showLogicInfo && (
              <div className="mt-2 max-w-xl rounded-xl border border-amber-300/20 bg-white/[0.04] px-3 py-2.5 text-xs leading-relaxed text-slate-200 space-y-1.5">
                <p>
                  {SHORT_LOGIC_INFO[activeEngine.id] ?? activeEngine.formulaDoc?.tagline ?? activeEngine.description}
                </p>
                {isLowestPayoutEngine && (
                  <button
                    type="button"
                    onClick={() => setShowFormulaDetails((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-300 hover:text-indigo-200 cursor-pointer"
                  >
                    {showFormulaDetails ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {showFormulaDetails ? 'Tutup rumus teknis' : 'Lihat rumus teknis'}
                  </button>
                )}
                {isLowestPayoutEngine && showFormulaDetails && (
                  <div className="rounded-lg border border-indigo-400/25 bg-[#0F172A]/85 p-2.5 font-mono text-[10px] leading-relaxed text-slate-200 space-y-0.5">
                    <div>H = sum(b_i) · P(s) = sum(E_i(s)) · Pi(s) = H - P(s)</div>
                    <div>M(s) = (H - P(s)) / H · s* = argmin P(s)</div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex w-full flex-wrap items-center justify-end gap-2 lg:w-auto lg:self-start">
            {onOpenAlurLogika && (
              <button
                type="button"
                onClick={onOpenAlurLogika}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-400/40 hover:bg-white/[0.1] hover:text-white cursor-pointer"
              >
                <BookOpen className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                Alur &amp; Rumus
              </button>
            )}
            <div ref={settingsMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setShowSettingsMenu((prev) => !prev)}
                aria-expanded={showSettingsMenu}
                aria-haspopup="menu"
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  showSettingsMenu
                    ? 'border-amber-300/60 bg-amber-400/20 text-amber-100'
                    : 'border-white/15 bg-white/[0.06] text-slate-200 hover:border-amber-300/40 hover:bg-white/[0.1] hover:text-white'
                }`}
              >
                <Eye className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                Pengaturan
              </button>

              {showSettingsMenu && (
                <div
                  role="menu"
                  aria-label="Pengaturan tampilkan atau sembunyikan logika Predix"
                  className="absolute right-0 top-full z-40 mt-2 w-64 rounded-xl border border-amber-300/25 bg-[#0C1528]/95 p-3 text-slate-100 shadow-2xl backdrop-blur-xl space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                      <Eye className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                      Tampilkan Logika
                    </span>
                    <span className="text-[10px] text-slate-400 tabular-nums">
                      {visibleEngines.length}/{PREDIX_ENGINES.length} aktif
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {PREDIX_ENGINES.map((engine) => {
                      const checked = visibleLogicIds.includes(engine.id);
                      const isOnlyOneLeft = checked && visibleLogicIds.length <= 1;
                      return (
                        <label
                          key={engine.id}
                          className={`flex items-center justify-between gap-2.5 rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                            checked
                              ? 'border-amber-300/25 bg-white/[0.06] text-white'
                              : 'border-white/10 bg-white/[0.02] text-slate-400'
                          } ${isOnlyOneLeft ? 'cursor-not-allowed opacity-75' : 'cursor-pointer hover:bg-white/[0.1]'}`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={isOnlyOneLeft}
                              onChange={() => handleToggleLogicVisibility(engine.id)}
                              className="h-4 w-4 rounded border-white/30 bg-[#0A111F] accent-amber-400 cursor-pointer disabled:cursor-not-allowed"
                            />
                            <span className="truncate font-medium">{engine.name}</span>
                          </span>
                          {checked ? (
                            <Eye className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                          )}
                        </label>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
                    <span className="text-[10px] text-slate-400">
                      Minimal 1 logika aktif
                    </span>
                    {visibleEngines.length < PREDIX_ENGINES.length && (
                      <button
                        type="button"
                        onClick={handleShowAllLogics}
                        className="text-[11px] font-medium text-cyan-300 hover:text-cyan-200 cursor-pointer"
                      >
                        Tampilkan semua
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
            {openedSnapshot && (
              <button
                type="button"
                onClick={() => setOpenedSnapshot(null)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-500/20 px-3 py-1.5 text-xs font-medium text-sky-100 hover:bg-sky-500/30 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Kembali ke Perhitungan Langsung
              </button>
            )}
          </div>
        </div>

        {/* Sub-Menu / Registry Tab Logika (geser 1 baris di HP, wrap rapi di desktop) */}
        <div className="no-scrollbar flex flex-nowrap overflow-x-auto items-center gap-2 border-b border-white/10 pb-2.5 sm:flex-wrap sm:overflow-visible sm:pb-3">
          {visibleEngines.map((engine) => {
            const active = !showRecapTab && engine.id === activeEngine.id;
            const isCrowd = engine.id === 'logika_crowd' || engine.id === 'logika_crowd_100';
            const isHedge100 = engine.id === 'logika_hedge_100';
            const isLowest = engine.id === 'logika_lowest_payout';
            return (
              <button
                key={engine.id}
                type="button"
                onClick={() => {
                  setShowRecapTab(false);
                  setActiveLogicId(engine.id);
                }}
                className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? isCrowd
                      ? 'border-red-400/60 bg-red-500/20 text-white shadow-sm'
                      : isLowest
                        ? 'border-indigo-400/60 bg-indigo-500/25 text-white shadow-sm'
                        : isHedge100
                          ? 'border-emerald-400/60 bg-emerald-500/25 text-white shadow-sm'
                          : 'border-cyan-400/60 bg-cyan-500/20 text-white shadow-sm'
                    : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
                }`}
              >
                {isCrowd ? (
                  <Flame className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
                ) : isLowest ? (
                  <Calculator className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                )}
                <span>{engine.name}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setShowRecapTab(true)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
              showRecapTab
                ? 'border-amber-300/60 bg-amber-400/20 text-white shadow-sm'
                : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-100 hover:bg-emerald-500/20'
            }`}
          >
            <ClipboardCheck className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            <span>Recap Hasil</span>
            <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-200 tabular-nums">
              {quickRecap.entries.filter((e) => e.anyHit).length}/{quickRecap.entries.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowPluginModal(true)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-dashed border-white/25 bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-white/40 hover:bg-white/[0.07] hover:text-white cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Tambah Logika
          </button>
        </div>

        {showRecapTab ? (
          <RecapPanel
            payload={payload}
            defaultLogicFilter="all"
            defaultDaysRange={7}
            onNotify={onNotify}
          />
        ) : (
        <>

        {/* Baris Aksi Cepat Khusus HP (agar kartu prediksi langsung terlihat di atas) */}
        <div className="flex items-center gap-2 md:hidden">
          <button
            type="button"
            onClick={() => void handleSyncAndRecalculate()}
            disabled={isSyncing}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-2.5 py-2 text-xs font-semibold text-cyan-100 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {isSyncing ? 'Sinkron...' : 'Sinkronkan'}
          </button>
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-medium text-slate-100 cursor-pointer whitespace-nowrap"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            Salin
          </button>
          <button
            type="button"
            onClick={() => setShowMobileTools((prev) => !prev)}
            aria-expanded={showMobileTools}
            className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2.5 py-2 text-xs font-medium cursor-pointer whitespace-nowrap ${
              showMobileTools
                ? 'border-amber-300/50 bg-amber-400/20 text-amber-100'
                : 'border-white/15 bg-white/[0.06] text-slate-200'
            }`}
          >
            {showMobileTools ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Alat
          </button>
        </div>

        {/* Warning Data Terpotong / Partial */}
        {(openedSnapshot
          ? openedSnapshot.hasPartialWarning
          : activeDataset.hasPartialWarning) && (
          <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3.5 text-xs text-amber-100">
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-300"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <p className="font-semibold text-amber-200">
                  Flag: Data Terpotong / Partial Terdeteksi
                </p>
                {openedSnapshot ? (
                  <p className="text-amber-100/90">
                    Snapshot riwayat ini disimpan dari sumber dengan catatan data belum
                    lengkap / sampel awal bulan.
                  </p>
                ) : (
                  <ul className="list-disc pl-4 space-y-0.5 text-amber-100/90">
                    {(['sdy', 'lotto', 'pools'] as const).flatMap((k) =>
                      activeDataset.bos[k].partialNotes.map((note, idx) => (
                        <li key={`${k}-${idx}`}>
                          <span className="font-semibold">
                            {activeDataset.bos[k].name}:
                          </span>{' '}
                          {note}
                        </li>
                      ))
                    )}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Menu Hasil Prediksi per Bos (dinaikkan ke atas agar langsung terlihat di HP Android) */}
        <BosPredictionPanel
          logicId={activeEngine.id}
          logicName={activeEngine.name}
          dataset={activeDataset}
          result={rawDisplayedResult}
          latestRecapByMarket={quickRecap.latestByMarket}
          onOpenRecap={() => setShowRecapTab(true)}
          onNotify={onNotify}
        />

        {/* Toolbar Lengkap, Periode/CAP & Ringkasan 4 Pasaran (ringkas di HP, selalu terbuka di desktop) */}
        <div className={`${showMobileTools ? 'block' : 'hidden'} md:block space-y-5`}>
          {/* Practical Action Toolbar (NO Generate / NO Random / NO Acak Ulang) */}
          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3 backdrop-blur-md space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSyncAndRecalculate()}
                disabled={isSyncing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-3 py-2 text-xs font-medium text-cyan-100 transition-colors hover:bg-cyan-500/30 disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {isSyncing ? 'Menyinkronkan...' : 'Sinkronkan Tabel303'}
              </button>

              <button
                type="button"
                onClick={handleCalculateAndSave}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/45 bg-emerald-500/25 px-3 py-2 text-xs font-semibold text-emerald-50 transition-colors hover:bg-emerald-500/35 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                Hitung & Simpan Hasil
              </button>

              <button
                type="button"
                onClick={() => setShowHistoryModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-medium text-slate-100 transition-colors hover:bg-white/[0.12] cursor-pointer"
              >
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                Riwayat Tersimpan ({snapshots.length})
              </button>

              <button
                type="button"
                onClick={() => {
                  setManualError(null);
                  setShowManualModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-medium text-slate-100 transition-colors hover:bg-white/[0.12] cursor-pointer"
              >
                <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                Paste Manual
              </button>

              <button
                type="button"
                onClick={handleCopySummary}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-medium text-slate-100 transition-colors hover:bg-white/[0.12] cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Salin Hasil
              </button>

              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.1] hover:text-white cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset / Bersihkan
              </button>
            </div>

            {/* Filter Periode & Aturan CAP */}
            <div className="grid grid-cols-1 gap-3 border-t border-white/10 pt-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-slate-400">
                  Periode Bulan (Tabel303 Sync)
                </span>
                <select
                  value={selectedMonthKey}
                  onChange={(e) => {
                    setSelectedMonthKey(e.target.value);
                    setManualDataset(null);
                    setOpenedSnapshot(null);
                  }}
                  disabled={availableMonths.length === 0}
                  className="rounded-lg border border-white/15 bg-[#0F172A] px-3 py-1.5 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                >
                  {availableMonths.length === 0 ? (
                    <option value="">Tidak ada periode</option>
                  ) : (
                    availableMonths.map((m) => (
                      <option key={m.monthKey} value={m.monthKey}>
                        {m.monthLabel}
                      </option>
                    ))
                  )}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-slate-400">
                  Total Unit CAP (dibagi rata per pasangan)
                </span>
                <input
                  type="number"
                  min={0}
                  step={60}
                  value={config.totalBudgetUnits}
                  onChange={(e) => {
                    setOpenedSnapshot(null);
                    setConfig((prev) => ({
                      ...prev,
                      totalBudgetUnits: Math.max(0, Number(e.target.value) || 0),
                    }));
                  }}
                  className="rounded-lg border border-white/15 bg-[#0F172A] px-3 py-1.5 text-xs text-slate-100 tabular-nums focus:border-cyan-400 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-slate-400">
                  Batas Stop-Loss (%)
                </span>
                <input
                  type="number"
                  min={5}
                  max={100}
                  step={5}
                  value={config.stopLossPercent}
                  onChange={(e) => {
                    setOpenedSnapshot(null);
                    setConfig((prev) => ({
                      ...prev,
                      stopLossPercent: Math.min(
                        100,
                        Math.max(5, Number(e.target.value) || 30)
                      ),
                    }));
                  }}
                  className="rounded-lg border border-white/15 bg-[#0F172A] px-3 py-1.5 text-xs text-slate-100 tabular-nums focus:border-cyan-400 focus:outline-none"
                />
              </label>
            </div>
          </div>

          {/* 4 Pasaran Dynamic Data Summary */}
          <section
            aria-label="Ringkasan Sumber Empat Pasaran"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
          >
            {getPredixMarketSummaries(activeDataset).map((b) => {
              const dateRange =
                b.firstDate && b.lastDate
                  ? `${b.firstDate} s.d. ${b.lastDate}`
                  : 'Belum ada rentang';
              return (
                <div
                  key={b.key}
                  className="rounded-xl border border-white/10 bg-white/[0.05] p-3.5 backdrop-blur-md space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-white">{b.name}</h2>
                      <p className="text-[11px] text-slate-400">
                        {b.periodLabel} · {dateRange} ·{' '}
                        <span className="text-cyan-300 tabular-nums">{b.drawCount} hari</span>
                      </p>
                      {b.latestDrawRaw && (
                        <p className="mt-0.5 text-[11px] text-slate-300">
                          Keluaran terbaru:{' '}
                          <span className="font-mono font-semibold text-emerald-300 tabular-nums">
                            {b.latestDrawRaw}
                          </span>{' '}
                          {b.latestDrawDate && (
                            <span className="text-slate-400">({b.latestDrawDate})</span>
                          )}
                        </p>
                      )}
                    </div>
                    {b.isPartial && (
                      <span className="rounded border border-amber-400/40 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                        Partial
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-4 gap-1.5 text-center">
                    <div className="rounded-lg border border-white/10 bg-white/[0.04] py-1.5">
                      <div className="text-xs font-bold text-emerald-300 tabular-nums">
                        {b.counts.belum}
                      </div>
                      <div className="text-[10px] text-slate-400">Belum</div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-white/[0.04] py-1.5">
                      <div className="text-xs font-bold text-cyan-300 tabular-nums">
                        {b.counts.sisa}
                      </div>
                      <div className="text-[10px] text-slate-400">Sisa 1</div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-white/[0.04] py-1.5">
                      <div className="text-xs font-bold text-rose-300 tabular-nums">
                        {b.counts.habis}
                      </div>
                      <div className="text-[10px] text-slate-400">Habis</div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-white/[0.04] py-1.5">
                      <div className="text-xs font-bold text-amber-300 tabular-nums">
                        {b.counts.pinjam}
                      </div>
                      <div className="text-[10px] text-slate-400">Pinjam</div>
                    </div>
                  </div>

                  <div className="space-y-1 text-[11px]">
                    <p className="text-slate-300">
                      <span className="text-rose-300 font-medium">
                        Paling Banyak ({b.palingBanyak.length}):
                      </span>{' '}
                      <span className="tabular-nums text-slate-200">
                        {b.palingBanyak.length > 0
                          ? b.palingBanyak
                              .slice(0, 6)
                              .map((x) => `${x.number}(${x.count}x)`)
                              .join(', ')
                          : '-'}
                      </span>
                    </p>
                    <p className="text-slate-300">
                      <span className="text-amber-300 font-medium">
                        Sedikit ({b.sedikit.length}):
                      </span>{' '}
                      <span className="tabular-nums text-slate-200">
                        {b.sedikit.length > 0 ? b.sedikit.slice(0, 8).join(', ') : '-'}
                      </span>
                    </p>
                    <p className="text-slate-300">
                      <span className="text-emerald-300 font-medium">
                        Belum 0x ({b.belum.length}):
                      </span>{' '}
                      <span className="tabular-nums text-slate-200">
                        {b.belum.length > 0 ? `${b.belum.slice(0, 8).join(', ')}${b.belum.length > 8 ? '…' : ''}` : '-'}
                      </span>
                    </p>
                  </div>
                </div>
              );
            })}
          </section>
        </div>

        {isLowestPayoutEngine && lowestPayoutResult ? (
          <LowestPayoutPanel
            result={lowestPayoutResult}
            lpConfig={lpConfig}
            onUpdateConfig={(next) => {
              setOpenedSnapshot(null);
              setLpConfig(next);
            }}
            onNotify={onNotify}
          />
        ) : isCrowdEngine && crowdResult ? (
          <CrowdPanel
            result={crowdResult}
            selectedNumber={selectedNumber}
            onSelectNumber={handlePickNumber}
            noTwoStage={isCrowd100Engine}
            hedgeLabel={isCrowd100Engine ? 'HEDGE 100%' : 'logika hedge'}
          />
        ) : (
          hedgeResult && (
            <>
              {/* Probabilitas Dasar & 2-Stage Reversed Flow */}
              <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                {/* Probabilitas Dasar */}
                <div className="rounded-xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-md space-y-3">
                  <h2 className="text-sm font-semibold text-white">
                    Probabilitas Dasar (00–99)
                  </h2>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg border border-rose-400/30 bg-rose-500/10 p-2.5">
                      <div className="text-slate-300">Hot Spot / Ramai</div>
                      <div className="mt-0.5 text-lg font-bold text-rose-200 tabular-nums">
                        {hedgeResult.probabilityStats.hotCount} ({hedgeResult.probabilityStats.hotPercent}%)
                      </div>
                    </div>
                    <div className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 p-2.5">
                      <div className="text-slate-300">Kandidat Sepi</div>
                      <div className="mt-0.5 text-lg font-bold text-emerald-200 tabular-nums">
                        {hedgeResult.probabilityStats.hedgeCandidateCount} (
                        {hedgeResult.probabilityStats.hedgeCandidatePercent}%)
                      </div>
                    </div>
                    <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 p-2.5">
                      <div className="text-slate-300">Masuk SPLIT</div>
                      <div className="mt-0.5 text-lg font-bold text-amber-200 tabular-nums">
                        {hedgeResult.probabilityStats.splitCount} angka
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-white/[0.04] p-2.5">
                      <div className="text-slate-300">Netral</div>
                      <div className="mt-0.5 text-lg font-bold text-slate-200 tabular-nums">
                        {hedgeResult.probabilityStats.neutralCount} angka
                      </div>
                    </div>
                  </div>
                  <div className="space-y-1.5 border-t border-white/10 pt-2.5 text-[11px]">
                    {hedgeResult.probabilityStats.perBos.map((pb) => (
                      <div key={pb.id} className="flex items-center justify-between text-slate-300">
                        <span className="font-medium text-slate-200">{pb.name}</span>
                        <span className="tabular-nums">
                          Belum {pb.belumCount} ({pb.belumPercent}%) · Panas {pb.hotCount} (
                          {pb.hotPercent}%)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Alur 2 Tahap Dibalik atau Ringkasan Mode Langsung HEDGE 100% */}
                {isHedge100Engine ? (
                  <div className="lg:col-span-2 rounded-xl border border-emerald-400/25 bg-white/[0.05] p-4 backdrop-blur-md space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-white">
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                        Mode Langsung (Tanpa Alur 2 Tahap)
                      </h3>
                      <span className="text-[11px] font-medium text-emerald-200">
                        SDY Pools = HK Lotto = HK Pools (1:1:1)
                      </span>
                    </div>

                    {(() => {
                      const belum3 = hedgeResult.hedgeCandidates.filter(
                        (e) => e.belumBosList.length >= 3
                      );
                      const belum2 = hedgeResult.hedgeCandidates.filter(
                        (e) => e.belumBosList.length === 2
                      );
                      const hotMulti = hedgeResult.hotSpots.filter(
                        (e) => e.hotBosList.length >= 2
                      );
                      return (
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 text-xs">
                          <div className="rounded-lg border border-emerald-400/30 bg-emerald-500/[0.08] p-3">
                            <div className="flex items-center justify-between">
                              <span className="text-emerald-200">Sepi 3 Bos</span>
                              <span className="font-bold text-emerald-100 tabular-nums">
                                {belum3.length}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-emerald-100/90 tabular-nums leading-relaxed">
                              {belum3.length > 0
                                ? `${belum3.slice(0, 14).map((x) => x.number).join(', ')}${belum3.length > 14 ? '…' : ''}`
                                : 'Belum ada angka Belum di 3 bos.'}
                            </p>
                          </div>

                          <div className="rounded-lg border border-cyan-400/25 bg-cyan-500/[0.07] p-3">
                            <div className="flex items-center justify-between">
                              <span className="text-cyan-200">Sepi 2 Bos</span>
                              <span className="font-bold text-cyan-100 tabular-nums">
                                {belum2.length}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-cyan-100/90 tabular-nums leading-relaxed">
                              {belum2.length > 0
                                ? `${belum2.slice(0, 14).map((x) => x.number).join(', ')}${belum2.length > 14 ? '…' : ''}`
                                : 'Tidak ada.'}
                            </p>
                          </div>

                          <div className="rounded-lg border border-rose-400/25 bg-rose-500/[0.08] p-3">
                            <div className="flex items-center justify-between">
                              <span className="text-rose-200">Hot 2–3 Bos</span>
                              <span className="font-bold text-rose-100 tabular-nums">
                                {hotMulti.length}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-rose-100/90 tabular-nums leading-relaxed">
                              {hotMulti.length > 0
                                ? hotMulti.map((x) => x.number).join(', ')
                                : 'Belum ada angka Hot di ≥ 2 bos.'}
                            </p>
                          </div>
                        </div>
                      );
                    })()}

                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Tanpa bobot maju/balik dan tanpa bonus irisan lintas tahap Paling Banyak vs Belum. Kandidat sepi murni diurutkan langsung dari jumlah bos Belum terbanyak lalu hash deterministik harian.
                    </p>
                  </div>
                ) : (
                  <div className="lg:col-span-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {hedgeResult.stages.map((stage) => (
                      <div
                        key={stage.stageNumber}
                        className="rounded-xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-md space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-white">
                            <ArrowRightLeft className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                            {stage.label}
                          </h3>
                          <span className="text-[11px] font-medium text-cyan-200">
                            {stage.orderLabel}
                          </span>
                        </div>

                        <div className="space-y-2 text-xs">
                          <div className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5">
                            <div className="flex items-center justify-between">
                              <span className="text-slate-300">Irisan 3 Kategori</span>
                              <span className="font-semibold text-cyan-200 tabular-nums">
                                {stage.intersectionAllThree.length} angka
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-slate-200 tabular-nums leading-relaxed">
                              {stage.intersectionAllThree.length > 0
                                ? `${stage.intersectionAllThree.slice(0, 18).join(', ')}${
                                    stage.intersectionAllThree.length > 18 ? '…' : ''
                                  }`
                                : 'Tidak ada irisan 3 kategori pada data aktif.'}
                            </p>
                          </div>

                          <div className="rounded-lg border border-rose-400/25 bg-rose-500/[0.08] p-2.5">
                            <div className="flex items-center justify-between">
                              <span className="text-rose-200">
                                Irisan Paling Banyak & Belum
                              </span>
                              <span className="font-semibold text-rose-200 tabular-nums">
                                {stage.intersectionHotAndCold.length} angka
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-rose-100/90 tabular-nums leading-relaxed">
                              {stage.intersectionHotAndCold.length > 0
                                ? `${stage.intersectionHotAndCold.slice(0, 18).join(', ')}${
                                    stage.intersectionHotAndCold.length > 18 ? '…' : ''
                                  }`
                                : 'Tidak ada bentrok Paling Banyak vs Belum lintas bos.'}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

        {/* 3 Pasangan HEDGE & 3 Pasangan SPLIT */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/[0.04] p-4 backdrop-blur-md space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-200">
                <ShieldCheck className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                3 Pasangan HEDGE (Anti-Keramaian)
              </h2>
              <span className="text-[11px] text-emerald-200/80">
                2 angka sepi beda kepala
              </span>
            </div>

            {hedgeResult.hedgePairs.length > 0 ? (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {hedgeResult.hedgePairs.map((pair) => (
                  <PairCard key={pair.id} pair={pair} onPickNumber={handlePickNumber} />
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-300">
                Kandidat sepi murni belum cukup untuk membentuk pasangan HEDGE.
              </p>
            )}
          </div>

          <div className="rounded-xl border border-amber-400/25 bg-amber-500/[0.04] p-4 backdrop-blur-md space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-200">
                <Split className="h-4 w-4 text-amber-300" aria-hidden="true" />
                3 Pasangan SPLIT (Penyeimbang)
              </h2>
              <span className="text-[11px] text-amber-200/80">
                1 Hot Spot + 1 sepi murni
              </span>
            </div>

            {hedgeResult.splitPairs.length > 0 ? (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {hedgeResult.splitPairs.map((pair) => (
                  <PairCard key={pair.id} pair={pair} onPickNumber={handlePickNumber} />
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-300">
                Data Hot Spot atau kandidat sepi belum cukup untuk pasangan SPLIT.
              </p>
            )}
          </div>
        </section>

        {/* Aturan CAP & Stop-Loss */}
        <section className="rounded-xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-md">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <div className="text-[11px] text-slate-400">Total Anggaran CAP</div>
              <div className="mt-0.5 text-base font-bold text-white tabular-nums">
                {hedgeResult.capRule.totalBudgetUnits} unit
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">
                Porsi Rata ({hedgeResult.capRule.totalPairs} pasangan)
              </div>
              <div className="mt-0.5 text-base font-bold text-cyan-200 tabular-nums">
                {hedgeResult.capRule.unitsPerPair} unit ({hedgeResult.capRule.percentPerPair}%)
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">
                Stop-Loss ({hedgeResult.capRule.stopLossPercent}%)
              </div>
              <div className="mt-0.5 text-base font-bold text-rose-200 tabular-nums">
                {hedgeResult.capRule.stopLossUnits} unit
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Eksposur Maks / Angka</div>
              <div className="mt-0.5 text-base font-bold text-amber-200 tabular-nums">
                {hedgeResult.capRule.maxExposurePerNumber} unit
              </div>
            </div>
          </div>
        </section>

        {/* Distribusi Kepala (0-9) & Ekor (0-9) */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-md space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                Distribusi Kepala (0–9)
              </h2>
              <div className="flex items-center gap-3 text-[10px] text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-rose-400" /> Hot Spot
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" /> Kandidat Sepi
                </span>
              </div>
            </div>
            <div className="space-y-1.5">
              {hedgeResult.headDistribution.map((d) => (
                <div key={d.digit} className="flex items-center gap-2 text-[11px]">
                  <span className="w-5 font-bold text-slate-200 tabular-nums">
                    {d.digit}x
                  </span>
                  <div className="flex-1 flex flex-col gap-0.5">
                    <div className="h-1.5 w-full rounded bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded bg-gradient-to-r from-rose-500 to-orange-400"
                        style={{ width: `${(d.hotCount / maxHeadValue) * 100}%` }}
                      />
                    </div>
                    <div className="h-1.5 w-full rounded bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded bg-gradient-to-r from-emerald-500 to-cyan-400"
                        style={{ width: `${(d.hedgeCount / maxHeadValue) * 100}%` }}
                      />
                    </div>
                  </div>
                  <span className="w-14 text-right text-slate-300 tabular-nums">
                    {d.hotCount} / {d.hedgeCount}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-md space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                Distribusi Ekor (0–9)
              </h2>
              <div className="flex items-center gap-3 text-[10px] text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-rose-400" /> Hot Spot
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" /> Kandidat Sepi
                </span>
              </div>
            </div>
            <div className="space-y-1.5">
              {hedgeResult.tailDistribution.map((d) => (
                <div key={d.digit} className="flex items-center gap-2 text-[11px]">
                  <span className="w-5 font-bold text-slate-200 tabular-nums">
                    x{d.digit}
                  </span>
                  <div className="flex-1 flex flex-col gap-0.5">
                    <div className="h-1.5 w-full rounded bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded bg-gradient-to-r from-rose-500 to-orange-400"
                        style={{ width: `${(d.hotCount / maxTailValue) * 100}%` }}
                      />
                    </div>
                    <div className="h-1.5 w-full rounded bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded bg-gradient-to-r from-emerald-500 to-cyan-400"
                        style={{ width: `${(d.hedgeCount / maxTailValue) * 100}%` }}
                      />
                    </div>
                  </div>
                  <span className="w-14 text-right text-slate-300 tabular-nums">
                    {d.hotCount} / {d.hedgeCount}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Heatmap Grid 00–99 & Inspector Deterministik */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-4">
          <div className="xl:col-span-3 rounded-xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-md space-y-3">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Grid3x3 className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-white">
                  Heatmap Keramaian 00–99
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'Semua' },
                    { id: 'hotspot', label: 'Hot Spot' },
                    { id: 'hedge', label: 'Hedge' },
                    { id: 'split', label: 'Split' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setHeatmapFilter(tab.id)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      heatmapFilter === tab.id
                        ? 'border-cyan-400/60 bg-cyan-500/25 text-white'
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
                {hedgeResult.entries.map((entry) => {
                  const dimmed =
                    heatmapFilter !== 'all' && entry.status !== heatmapFilter;
                  return (
                    <button
                      key={entry.number}
                      type="button"
                      onClick={() => setSelectedNumber(entry.number)}
                      className={cellClasses(
                        entry.status,
                        selectedNumber === entry.number,
                        dimmed
                      )}
                      title={`${entry.number} — ${entry.reason}`}
                    >
                      <span>{entry.number}</span>
                      {entry.inPair && (
                        <span className="mt-0.5 text-[8px] font-semibold leading-none opacity-90">
                          {entry.inPair}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Legenda warna status */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-white/10 pt-2.5 text-[11px] text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded border border-rose-400/60 bg-rose-500/40" />
                Hot Spot / Keramaian
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded border border-emerald-400/60 bg-emerald-500/40" />
                HEDGE / Anti-Keramaian
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded border border-amber-400/60 bg-amber-500/40" />
                SPLIT (Panas + Sepi)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded border border-white/20 bg-white/10" />
                Netral / Di luar filter
              </span>
            </div>
          </div>

          {/* Detail Audit Angka Terpilih */}
          <aside className="rounded-xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-md space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Audit Angka</h3>
              <span className="text-2xl font-bold text-white tabular-nums">
                {selectedNumber}
              </span>
            </div>

            {selectedEntry && (
              <>
                <span
                  className={`inline-block rounded-md border px-2 py-1 text-[11px] font-semibold ${
                    statusBadge(selectedEntry.status).className
                  }`}
                >
                  {statusBadge(selectedEntry.status).label}
                  {selectedEntry.inPair ? ` · Pasangan ${selectedEntry.inPair}` : ''}
                </span>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg border border-white/10 bg-white/[0.04] p-2">
                    <div className="text-[10px] text-slate-400">Skor Ramai</div>
                    <div className="text-base font-bold text-rose-200 tabular-nums">
                      {selectedEntry.crowdScore}
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-white/[0.04] p-2">
                    <div className="text-[10px] text-slate-400">Skor Sepi</div>
                    <div className="text-base font-bold text-emerald-200 tabular-nums">
                      {selectedEntry.coldScore}
                    </div>
                  </div>
                </div>

                <div className="space-y-2 text-xs text-slate-300">
                  <div>
                    <span className="inline-flex items-center gap-1 font-medium text-rose-300">
                      <Flame className="h-3 w-3" aria-hidden="true" />
                      Paling Banyak:
                    </span>{' '}
                    {selectedEntry.hotBosList.length > 0
                      ? selectedEntry.hotBosList
                          .map((h) => `${h.bos} (${h.count}×)`)
                          .join(', ')
                      : 'Tidak ada'}
                  </div>
                  <div>
                    <span className="font-medium text-emerald-300">Belum (0×):</span>{' '}
                    {selectedEntry.belumBosList.length > 0
                      ? selectedEntry.belumBosList.join(', ')
                      : 'Tidak ada'}
                  </div>
                  <div>
                    <span className="font-medium text-amber-300">Sedikit:</span>{' '}
                    {selectedEntry.sedikitBosList.length > 0
                      ? selectedEntry.sedikitBosList.join(', ')
                      : 'Tidak ada'}
                  </div>
                </div>

                <div className="rounded-lg border border-white/10 bg-white/[0.04] p-2.5 text-[11px] leading-relaxed text-slate-200">
                  <span className="font-semibold text-white">Alasan deterministik:</span>{' '}
                  {selectedEntry.reason}
                </div>
              </>
            )}
          </aside>
        </section>
            </>
          )
        )}
        </>
        )}

        {/* Disclaimer Singkat */}
        <footer className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-300">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
          <p>
            <span className="font-semibold text-slate-100">Catatan:</span>{' '}
            {isLowestPayoutEngine
              ? 'Ini simulasi liabilitas/risiko deterministik (H, P(s), Pi(s), M(s)), bukan prediksi RNG untuk pasaran resmi.'
              : isCrowd100Engine
                ? 'crowd100% menghitung CrowdScore(x) secara langsung tanpa alur 2 tahap dibalik (bobot setara 1:1:1) dengan perbandingan blokir terhadap HEDGE 100%—bukan rekomendasi acak.'
                : isCrowdEngine
                  ? 'logika crowd menghitung CrowdScore(x) secara deterministik untuk analisis eksposur/split/cap bandar dan perbandingan blokir terhadap logika hedge—bukan rekomendasi acak.'
                  : `${activeEngine.name} hanya menghitung ulang urutan prioritas data aktif secara deterministik untuk mengelola eksposur/keramaian—bukan untuk menaikkan peluang undian acak.`}
          </p>
        </footer>
      </div>

      {/* Modal Paste Manual */}
      {showManualModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#0F172A] p-5 text-slate-100 shadow-2xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-white">
                Paste Manual (Simulasi Deterministik)
              </h3>
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="rounded-lg border border-white/15 p-1 text-slate-300 hover:bg-white/10 cursor-pointer"
                aria-label="Tutup modal Paste Manual"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Tempel teks kategori atau JSON <code className="text-cyan-200">PredixDataset</code>.
              Jika angka yang terbaca lebih sedikit dari jumlah header dalam tanda kurung{' '}
              <code className="text-amber-200">(N)</code>, sistem otomatis menandai{' '}
              <span className="font-semibold text-amber-200">Data Terpotong / Partial</span>.
            </p>
            <textarea
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              rows={7}
              placeholder={
                'Format teks:\nSDY Belum (jumlah): angka1, angka2, ...\nSDY Paling Banyak: angka(frekx), ...\nHK Lotto Belum (jumlah): ...\nHK Pools Paling Banyak: ...'
              }
              className="w-full rounded-xl border border-white/15 bg-[#080F1E] p-3 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
            {manualError && (
              <p className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                {manualError}
              </p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="rounded-lg border border-white/15 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleApplyManual}
                className="rounded-lg border border-emerald-400/50 bg-emerald-500/25 px-4 py-2 text-xs font-semibold text-emerald-50 hover:bg-emerald-500/35 cursor-pointer"
              >
                Terapkan Simulasi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Riwayat Tersimpan */}
      {showHistoryModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border border-white/15 bg-[#0F172A] p-5 text-slate-100 shadow-2xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-white">
                  Riwayat Tersimpan — {activeEngine.name}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Kunci localStorage: <code className="text-cyan-200">{activeEngine.storageKey}</code>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="rounded-lg border border-white/15 p-1 text-slate-300 hover:bg-white/10 cursor-pointer"
                aria-label="Tutup modal riwayat"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {snapshots.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-white/[0.04] p-6 text-center text-xs text-slate-400">
                  Belum ada riwayat tersimpan. Tekan{' '}
                  <span className="font-semibold text-slate-200">
                    Hitung & Simpan Hasil
                  </span>{' '}
                  untuk menyimpan snapshot deterministik.
                </div>
              ) : (
                snapshots.map((snap) => {
                  const isCrowdSnap =
                    snap.logicId === 'logika_crowd' || snap.logicId === 'logika_crowd_100';
                  const isLpSnap = snap.logicId === 'logika_lowest_payout';
                  const hedgeSnapRes =
                    !isCrowdSnap && !isLpSnap
                      ? (snap.result as HedgeResult)
                      : null;
                  const crowdSnapRes = isCrowdSnap ? (snap.result as CrowdResult) : null;
                  const lpSnapRes = isLpSnap ? (snap.result as LowestPayoutResult) : null;
                  return (
                    <div
                      key={snap.id}
                      className="rounded-xl border border-white/10 bg-white/[0.05] p-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-0.5 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-white">
                            {snap.savedAt}
                          </span>
                          <span className="rounded border border-white/15 bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-200">
                            {snap.monthLabel}
                          </span>
                          {snap.isManual && (
                            <span className="rounded border border-amber-400/40 bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-200">
                              Manual
                            </span>
                          )}
                          {snap.hasPartialWarning && (
                            <span className="rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-200">
                              Partial
                            </span>
                          )}
                        </div>
                        {lpSnapRes ? (
                          <>
                            <p className="text-[11px] text-indigo-200 tabular-nums">
                              H={lpSnapRes.totalHandle.toLocaleString('id-ID')} · s*={lpSnapRes.bestOutcome.outcome} · P(s*)={lpSnapRes.bestOutcome.payout.toLocaleString('id-ID')} · M(s*)={lpSnapRes.bestOutcome.marginPercent}%
                            </p>
                            <p className="text-[11px] text-slate-300 tabular-nums">
                              Top 5: {lpSnapRes.safeTop5.map((o) => o.outcome).join(' · ')}
                            </p>
                          </>
                        ) : crowdSnapRes ? (
                          <>
                            <p className="text-[11px] text-red-200 tabular-nums">
                              Super Crowd ({crowdSnapRes.stats.superCrowdCount}) · Menengah ({crowdSnapRes.stats.midCrowdCount}) · Blokir Hedge ({crowdSnapRes.stats.blockedInHedgeCount})
                            </p>
                            <p className="text-[11px] text-slate-300 tabular-nums">
                              Ref: {crowdSnapRes.referencePairs.map((p) => `${p.a}-${p.b}`).join(' · ') || '-'}
                            </p>
                          </>
                        ) : (
                          hedgeSnapRes && (
                            <>
                              <p className="text-[11px] text-slate-300 tabular-nums">
                                HEDGE: {hedgeSnapRes.hedgePairs.map((p) => `${p.a}-${p.b}`).join(' · ') || '-'}
                              </p>
                              <p className="text-[11px] text-slate-400 tabular-nums">
                                SPLIT: {hedgeSnapRes.splitPairs.map((p) => `${p.a}-${p.b}`).join(' · ') || '-'}
                              </p>
                            </>
                          )
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setOpenedSnapshot(snap);
                            setShowHistoryModal(false);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-2.5 py-1.5 text-[11px] font-medium text-cyan-100 hover:bg-cyan-500/30 cursor-pointer"
                        >
                          <Eye className="h-3 w-3" aria-hidden="true" />
                          Buka
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSnapshot(snap.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          Hapus
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {snapshots.length > 0 && (
              <div className="flex items-center justify-end border-t border-white/10 pt-3">
                <button
                  type="button"
                  onClick={handleClearAllSnapshots}
                  className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                >
                  Hapus Semua Riwayat
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Slot Plugin / Tambah Logika */}
      {showPluginModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0F172A] p-5 text-slate-100 shadow-2xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-white">
                Slot Multi-Logika (Plugin Registry)
              </h3>
              <button
                type="button"
                onClick={() => setShowPluginModal(false)}
                className="rounded-lg border border-white/15 p-1 text-slate-300 hover:bg-white/10 cursor-pointer"
                aria-label="Tutup modal Tambah Logika"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-slate-300">
              Menu <span className="font-semibold text-white">predix</span> sudah memakai
              arsitektur registry terpisah. Saat ini tersedia{' '}
              <span className="font-semibold text-emerald-300">HEDGE 100%</span> dan{' '}
              <span className="font-semibold text-orange-300">crowd100%</span>.
            </p>
            <div className="rounded-xl border border-white/10 bg-[#080F1E] p-3 text-[11px] font-mono text-slate-200 space-y-1">
              <div className="text-cyan-300">src/engines/</div>
              <div>├─ types.ts (kontrak PredixLogicEngine)</div>
              <div>├─ hedge100Engine.ts (aktif · anti-keramaian 1:1:1)</div>
              <div>├─ crowd100Engine.ts (aktif · deteksi hot spot 1:1:1)</div>
              <div>└─ logicRegistry.ts (daftarkan engine baru)</div>
            </div>
            <p className="text-[11px] text-slate-400">
              Setiap engine baru punya <code className="text-slate-200">id</code>,{' '}
              <code className="text-slate-200">name</code>,{' '}
              <code className="text-slate-200">calculate(dataset, config)</code>, dan{' '}
              <code className="text-slate-200">storageKey</code> terpisah di localStorage
              tanpa mengubah halaman utama.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowPluginModal(false)}
                className="rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-4 py-1.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/30 cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
