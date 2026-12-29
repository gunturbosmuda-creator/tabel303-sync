import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  Database,
  Grid2x2,
  Layers,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { DEFAULT_RESULTS_PAYLOAD, REPO_FILES } from './data/repoFiles';
import { DataPanel } from './components/DataPanel';
import { GaskanView } from './components/GaskanView';
import { PredixView } from './components/PredixView';
import { GeneratorView } from './components/GeneratorView';
import { AlurLogikaView } from './components/AlurLogikaView';
import { ErekErekView } from './components/ErekErekView';
import { AndroidAppView } from './components/AndroidAppView';
import { RepoFilesView } from './components/RepoFilesView';
import { ArchitectureView } from './components/ArchitectureView';
import { SetupGuideView } from './components/SetupGuideView';
import { RefreshTipsPopup } from './components/RefreshTipsPopup';
import { AiAssistantWidget } from './components/AiAssistantWidget';
import { useAutoUpdate } from './hooks/useAutoUpdate';
import { useOnlineStatus } from './hooks/usePWAInstall';
import type { DataSourceOrigin, NavSection, ResultsPayload } from './types';
import {
  downloadRepoZip,
  ensureSdyLottoCategory,
  fetchLiveResultsFromApi,
  fetchResultsFromUrl,
  mergeLiveOverlay,
  validateResultsPayload,
  type LiveOverlayPayload,
} from './utils/dataUtils';

const CACHE_DATA_KEY = 'tabel303_cached_results_v1';
const CACHE_ORIGIN_KEY = 'tabel303_cached_origin_v1';
const CACHE_URL_KEY = 'tabel303_github_url_v1';
const CACHE_TOKEN_KEY = 'tabel303_github_token_v1';

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  mobileLabel: string;
  icon: typeof Database;
}> = [
  { id: 'panel', label: 'Panel Data', mobileLabel: 'Data', icon: Database },
  { id: 'gaskan', label: 'Gaskan', mobileLabel: 'Gaskan', icon: Grid2x2 },
  { id: 'predix', label: 'Predix', mobileLabel: 'Predix', icon: Layers },
  { id: 'racik', label: 'GENERATOR', mobileLabel: 'Generator', icon: Sparkles },
  { id: 'erek-erek', label: 'Erek-Erek', mobileLabel: 'Erek', icon: BookMarked },
];

interface ToastState {
  message: string;
  tone: 'info' | 'error';
}

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>('panel');
  const isOnline = useOnlineStatus();

  const [payload, setPayload] = useState<ResultsPayload>(() => {
    try {
      const saved = localStorage.getItem(CACHE_DATA_KEY);
      if (saved) {
        return validateResultsPayload(JSON.parse(saved));
      }
    } catch {
      // Gunakan snapshot awal bila cache lokal rusak
    }
    return DEFAULT_RESULTS_PAYLOAD;
  });

  const [sourceOrigin, setSourceOrigin] = useState<DataSourceOrigin>(() => {
    try {
      const saved = localStorage.getItem(CACHE_ORIGIN_KEY);
      if (
        saved === 'snapshot' ||
        saved === 'github' ||
        saved === 'upload' ||
        saved === 'paste'
      ) {
        return saved;
      }
    } catch {
      // Abaikan
    }
    return 'snapshot';
  });

  const [savedUrl, setSavedUrl] = useState<string>(() => {
    try {
      return (
        localStorage.getItem(CACHE_URL_KEY) ??
        'https://raw.githubusercontent.com/gunturbosmuda-creator/tabel303-sync/main/data/results.json'
      );
    } catch {
      return 'https://raw.githubusercontent.com/gunturbosmuda-creator/tabel303-sync/main/data/results.json';
    }
  });

  const [savedToken, setSavedToken] = useState<string>(() => {
    try {
      return localStorage.getItem(CACHE_TOKEN_KEY) ?? '';
    } catch {
      return '';
    }
  });

  const [toast, setToast] = useState<ToastState | null>(null);
  const [liveOverlay, setLiveOverlay] = useState<LiveOverlayPayload | null>(null);

  const effectivePayload = useMemo(() => {
    const withSeed = ensureSdyLottoCategory(payload);
    return liveOverlay ? mergeLiveOverlay(withSeed, liveOverlay) : withSeed;
  }, [payload, liveOverlay]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Sinkronisasi otomatis data terbaru dari GitHub + live overlay (/api/live-results)
  // saat dibuka, saat tab aktif kembali, saat koneksi pulih, & setiap 30 detik.
  useEffect(() => {
    let cancelled = false;

    const pullLatest = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

      // 1. Live overlay langsung dari lotto.pink / hksgpsdy / gglive / hklotto (real-time)
      fetchLiveResultsFromApi().then((overlay) => {
        if (cancelled || !overlay) return;
        setLiveOverlay(overlay);
      });

      // 2. Sinkronisasi arsip penuh dari GitHub raw
      if (!savedUrl) return;
      fetchResultsFromUrl(savedUrl, savedToken)
        .then((fresh) => {
          if (cancelled) return;
          setPayload(fresh);
          setSourceOrigin('github');
          try {
            localStorage.setItem(CACHE_DATA_KEY, JSON.stringify(fresh));
            localStorage.setItem(CACHE_ORIGIN_KEY, 'github');
          } catch {
            // Abaikan
          }
        })
        .catch(() => {
          // Tetap tampilkan cache / snapshot lokal bila sedang offline atau diblokir sementara
        });
    };

    pullLatest();
    const interval = window.setInterval(pullLatest, 30_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') pullLatest();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', pullLatest);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', pullLatest);
    };
  }, [savedUrl, savedToken]);

  const notify = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    setToast({ message, tone });
  }, []);

  // Cek pembaruan versi aplikasi otomatis & reload jika ada rilis baru
  useAutoUpdate(notify);

  function handleUpdatePayload(next: ResultsPayload, origin: DataSourceOrigin) {
    setPayload(next);
    setSourceOrigin(origin);
    try {
      localStorage.setItem(CACHE_DATA_KEY, JSON.stringify(next));
      localStorage.setItem(CACHE_ORIGIN_KEY, origin);
    } catch {
      // Abaikan bila kuota localStorage penuh
    }
  }

  async function handleRefreshFromGitHubPayload(): Promise<ResultsPayload | null> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
    const [freshResult, overlayResult] = await Promise.all([
      savedUrl ? fetchResultsFromUrl(savedUrl, savedToken).catch(() => null) : Promise.resolve(null),
      fetchLiveResultsFromApi(),
    ]);
    if (overlayResult) {
      setLiveOverlay(overlayResult);
    }
    if (freshResult) {
      handleUpdatePayload(freshResult, 'github');
      const withSeed = ensureSdyLottoCategory(freshResult);
      return overlayResult ? mergeLiveOverlay(withSeed, overlayResult) : withSeed;
    }
    if (overlayResult) {
      const withSeed = ensureSdyLottoCategory(payload);
      return mergeLiveOverlay(withSeed, overlayResult);
    }
    return null;
  }

  async function handleRefreshFromGitHub(): Promise<boolean> {
    const fresh = await handleRefreshFromGitHubPayload();
    return fresh !== null;
  }

  function handleSaveConnection(url: string, token: string) {
    setSavedUrl(url);
    setSavedToken(token);
    try {
      localStorage.setItem(CACHE_URL_KEY, url);
      if (token) {
        localStorage.setItem(CACHE_TOKEN_KEY, token);
      } else {
        localStorage.removeItem(CACHE_TOKEN_KEY);
      }
    } catch {
      // Abaikan
    }
  }

  function handleResetSnapshot() {
    setPayload(DEFAULT_RESULTS_PAYLOAD);
    setSourceOrigin('snapshot');
    try {
      localStorage.removeItem(CACHE_DATA_KEY);
      localStorage.removeItem(CACHE_ORIGIN_KEY);
    } catch {
      // Abaikan
    }
    notify('Panel dikembalikan ke snapshot awal tabel303.com.');
  }

  async function handleDownloadZip() {
    try {
      await downloadRepoZip(REPO_FILES);
      notify('Berhasil mengunduh paket tabel303-github-actions-bot.zip.');
    } catch {
      notify('Gagal membuat file ZIP paket bot.', 'error');
    }
  }

  function navigateTo(section: NavSection) {
    setActiveNav(section);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="min-h-screen flex flex-col hud-backdrop bg-[#0A111F] text-slate-50">
      {/* Unified PANEL1302 Gold · Pearl · Cyan Top Bar */}
      <header className="sticky top-0 z-30 border-b border-amber-300/20 bg-[#0A111F]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 md:h-16 max-w-[1280px] items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: New PANEL1302 Logo & Wordmark */}
          <button
            type="button"
            onClick={() => navigateTo('panel')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer group"
          >
            <img
              src="/assets/aistudio/Gemini_Generated_Image__4__5225b818.png"
              alt="Logo PANEL1302"
              className="h-10 md:h-11 w-auto object-contain hud-logo-glow transition-transform duration-200 group-hover:scale-[1.04]"
            />
            <div className="flex flex-col items-start leading-none">
              <span className="text-[15px] md:text-base font-extrabold tracking-[0.06em] text-white">
                PANEL<span className="text-amber-300">1302</span>
              </span>
              <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.16em] text-cyan-300/90">
                Tabel303 Sync
              </span>
            </div>
          </button>

          {/* Zone 2: 5 Clean Single-Line Nav Links */}
          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-6"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-amber-200'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[19px] h-[2px] rounded-full bg-gradient-to-r from-amber-300 via-white to-cyan-300"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Gold-Cyan Date Chip (compact time on mobile, full timestamp on sm+) */}
          <div className="flex items-center gap-2 shrink-0 text-[10px] sm:text-[11px] font-mono tabular-nums">
            <span className="sm:hidden rounded-md border border-amber-300/30 bg-gradient-to-r from-amber-400/10 to-cyan-400/10 px-2 py-1 text-amber-100">
              {effectivePayload.last_updated.match(/\d{2}:\d{2}/)?.[0] ?? 'Live'} WIB
            </span>
            <span className="hidden sm:inline-block rounded-md border border-amber-300/30 bg-gradient-to-r from-amber-400/10 to-cyan-400/10 px-2.5 py-1 text-amber-100">
              {effectivePayload.last_updated}
            </span>
          </div>
        </div>
        <div aria-hidden="true" className="pointer-events-none h-[1px] w-full hud-top-accent opacity-85" />
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-3.5 py-5 pb-24 sm:px-6 sm:py-7 md:pb-8 lg:px-8">
        {activeNav === 'panel' && (
          <DataPanel
            payload={effectivePayload}
            sourceOrigin={sourceOrigin}
            savedUrl={savedUrl}
            savedToken={savedToken}
            onUpdatePayload={handleUpdatePayload}
            onSaveConnection={handleSaveConnection}
            onResetSnapshot={handleResetSnapshot}
            onNotify={notify}
          />
        )}

        {activeNav === 'gaskan' && (
          <GaskanView payload={effectivePayload} onNotify={notify} />
        )}

        {activeNav === 'predix' && (
          <PredixView
            payload={effectivePayload}
            onRefreshSource={handleRefreshFromGitHub}
            onRefreshSourcePayload={handleRefreshFromGitHubPayload}
            onOpenAlurLogika={() => navigateTo('alur-logika')}
            onNotify={notify}
          />
        )}

        {activeNav === 'racik' && (
          <GeneratorView payload={effectivePayload} onNotify={notify} />
        )}

        {activeNav === 'alur-logika' && <AlurLogikaView />}

        {activeNav === 'erek-erek' && <ErekErekView />}

        {activeNav === 'android' && (
          <AndroidAppView
            onDownloadZip={handleDownloadZip}
            onNotify={notify}
          />
        )}

        {activeNav === 'files' && (
          <RepoFilesView
            files={REPO_FILES}
            onDownloadZip={handleDownloadZip}
            onNotify={notify}
          />
        )}

        {activeNav === 'architecture' && <ArchitectureView />}

        {activeNav === 'guide' && <SetupGuideView onNotify={notify} />}
      </main>

      {/* Quiet Royal Sapphire Footer (Desktop) */}
      <footer className="hidden md:block border-t border-amber-300/15 bg-[#0A111F]/90">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between px-6 py-4 text-xs text-slate-400 lg:px-8">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/Gemini_Generated_Image__4__5225b818.png"
              alt="PANEL1302"
              className="h-7 w-auto object-contain hud-logo-glow opacity-95"
            />
            <span>
              <strong className="font-semibold text-white">
                PANEL<span className="text-amber-300">1302</span>
              </strong>{' '}
              · Tabel303 Sync · Waktu Asia/Jakarta (WIB) · SDY Pools &amp; Lotto 13.50 · SGP 17.05 · HK 23.00 WIB
            </span>
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => navigateTo('predix')}
              className="text-slate-300 hover:text-amber-200 hover:underline cursor-pointer"
            >
              Predix
            </button>
            <button
              type="button"
              onClick={() => navigateTo('racik')}
              className="text-slate-300 hover:text-amber-200 hover:underline cursor-pointer"
            >
              GENERATOR
            </button>
            <button
              type="button"
              onClick={() => navigateTo('alur-logika')}
              className="text-slate-300 hover:text-amber-200 hover:underline cursor-pointer"
            >
              Alur Logika
            </button>
            <button
              type="button"
              onClick={() => navigateTo('erek-erek')}
              className="text-cyan-300 hover:underline cursor-pointer"
            >
              Erek-Erek
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation Bar (5 clean tabs) */}
      <nav
        aria-label="Navigasi bawah"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-amber-300/20 bg-[#0A111F]/95 backdrop-blur-md pb-safe md:hidden"
      >
        <div aria-hidden="true" className="pointer-events-none h-[1px] w-full hud-top-accent opacity-80" />
        <div className="grid h-14 grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                  active ? 'text-amber-200' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 top-0 h-[2px] rounded-b-full bg-gradient-to-r from-amber-300 via-white to-cyan-300"
                  />
                )}
                <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                <span className="leading-none">{item.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Offline Banner */}
      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-16 left-3 right-3 z-40 flex items-center justify-center gap-2 rounded-lg border border-amber-400/40 bg-amber-950/90 px-3.5 py-2 text-xs font-medium text-amber-200 backdrop-blur-md md:bottom-5 md:left-5 md:right-auto"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Mode offline — menampilkan data tersimpan terakhir di perangkat.
        </div>
      )}

      {/* Inline Toast Feedback */}
      {toast && (
        <div
          role={toast.tone === 'error' ? 'alert' : 'status'}
          className={`fixed bottom-36 right-4 z-50 max-w-sm rounded-lg border px-4 py-2.5 text-xs font-medium shadow-lg backdrop-blur-md transition-opacity md:bottom-20 md:right-5 ${
            toast.tone === 'error'
              ? 'border-rose-400/45 bg-rose-950/90 text-rose-100'
              : 'border-cyan-400/40 bg-[#0B121D]/95 text-cyan-50'
          }`}
        >
          {toast.message}
        </div>
      )}

      {/* Asisten AI PANEL1302 (otomatis membaca seluruh data live web) */}
      <AiAssistantWidget payload={effectivePayload} activeNav={activeNav} />

      {/* Popup Tips Tampilan Maksimal (Refresh 3x) */}
      <RefreshTipsPopup />
    </div>
  );
}
