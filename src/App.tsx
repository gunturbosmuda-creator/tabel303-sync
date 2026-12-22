import { useEffect, useState } from 'react';
import {
  BookOpen,
  Database,
  Download,
  FileCode2,
  Grid2x2,
  Menu,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { DEFAULT_RESULTS_PAYLOAD, REPO_FILES } from './data/repoFiles';
import { DataPanel } from './components/DataPanel';
import { GaskanView } from './components/GaskanView';
import { AndroidAppView } from './components/AndroidAppView';
import { RepoFilesView } from './components/RepoFilesView';
import { ArchitectureView } from './components/ArchitectureView';
import { SetupGuideView } from './components/SetupGuideView';
import { useOnlineStatus } from './hooks/usePWAInstall';
import type { DataSourceOrigin, NavSection, ResultsPayload } from './types';
import {
  downloadRepoZip,
  fetchResultsFromUrl,
  validateResultsPayload,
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
  { id: 'android', label: 'APK Android', mobileLabel: 'APK', icon: Smartphone },
  { id: 'files', label: 'Berkas Bot', mobileLabel: 'Berkas', icon: FileCode2 },
  { id: 'guide', label: 'Panduan', mobileLabel: 'Panduan', icon: BookOpen },
];

interface ToastState {
  message: string;
  tone: 'info' | 'error';
}

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>('panel');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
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

  const [isZipping, setIsZipping] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Sinkronisasi otomatis data terbaru dari GitHub saat dibuka & setiap 2 menit saat tab aktif
  useEffect(() => {
    let cancelled = false;

    const pullLatest = () => {
      if (!savedUrl) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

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
    const interval = window.setInterval(pullLatest, 120_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') pullLatest();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [savedUrl, savedToken]);

  function notify(message: string, tone: 'info' | 'error' = 'info') {
    setToast({ message, tone });
  }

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
    setIsZipping(true);
    try {
      await downloadRepoZip(REPO_FILES);
      notify('Berhasil mengunduh paket tabel303-github-actions-bot.zip.');
    } catch {
      notify('Gagal membuat file ZIP paket bot.', 'error');
    } finally {
      setIsZipping(false);
    }
  }

  function navigateTo(section: NavSection) {
    setActiveNav(section);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#EEF2F6] text-[#0F172A]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-[#CBD5E1] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-12 md:h-14 max-w-[1280px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-element wordmark */}
          <button
            type="button"
            onClick={() => navigateTo('panel')}
            className="text-base font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Tabel303 Sync
          </button>

          {/* Zone 2: 5 single-line text nav links */}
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
                      ? 'text-[#0F766E]'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[15px] h-[2px] bg-[#0F766E]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={isZipping}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#115E59] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {isZipping ? 'Menyiapkan...' : 'Unduh Paket'}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Tutup menu' : 'Buka menu'}
              className="inline-flex md:hidden items-center justify-center rounded-lg border border-[#CBD5E1] bg-white p-1.5 text-[#0F172A] cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Extra Actions */}
        {mobileMenuOpen && (
          <div className="border-t border-[#E2E8F0] bg-white px-4 py-3 md:hidden">
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => navigateTo('architecture')}
                className={`rounded-lg px-3 py-2.5 text-left text-sm font-medium ${
                  activeNav === 'architecture'
                    ? 'bg-[#F0FDFA] text-[#0F766E]'
                    : 'text-[#334155]'
                }`}
              >
                Arsitektur & Jadwal Cloud
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void handleDownloadZip();
                }}
                disabled={isZipping}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2.5 text-xs font-medium text-white"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {isZipping ? 'Menyiapkan...' : 'Unduh Paket Bot (.zip)'}
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-3.5 py-5 pb-24 sm:px-6 sm:py-7 md:pb-8 lg:px-8">
        {activeNav === 'panel' && (
          <DataPanel
            payload={payload}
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
          <GaskanView payload={payload} onNotify={notify} />
        )}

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

      {/* Quiet Footer (Desktop) */}
      <footer className="hidden md:block border-t border-[#CBD5E1] bg-white">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between px-6 py-4 text-xs text-[#64748B] lg:px-8">
          <span>
            Tabel303 Sync · Waktu Asia/Jakarta (WIB) · SDY 13.50 · SGP 17.05 · HK 23.00 WIB
          </span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => navigateTo('architecture')}
              className="text-[#475569] hover:text-[#0F172A] hover:underline cursor-pointer"
            >
              Arsitektur
            </button>
            <button
              type="button"
              onClick={() => navigateTo('android')}
              className="text-[#0F766E] hover:underline cursor-pointer"
            >
              Pasang di Android
            </button>
          </div>
        </div>
      </footer>

      {/* Android / Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi bawah Android"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[#CBD5E1] bg-white/95 backdrop-blur-sm pb-safe md:hidden"
      >
        <div className="grid h-14 grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  active ? 'text-[#0F766E]' : 'text-[#64748B]'
                }`}
              >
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
          className="fixed bottom-16 left-3 right-3 z-40 flex items-center justify-center gap-2 rounded-lg border border-[#FCD34D] bg-[#FFFBEB] px-3.5 py-2 text-xs font-medium text-[#92400E] md:bottom-5 md:left-5 md:right-auto"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Mode offline — menampilkan data tersimpan terakhir di perangkat.
        </div>
      )}

      {/* Inline Toast Feedback */}
      {toast && (
        <div
          role={toast.tone === 'error' ? 'alert' : 'status'}
          className={`fixed bottom-16 right-4 z-50 max-w-sm rounded-lg border px-4 py-2.5 text-xs font-medium shadow-sm transition-opacity md:bottom-5 md:right-5 ${
            toast.tone === 'error'
              ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
              : 'border-[#CBD5E1] bg-[#0F172A] text-white'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
