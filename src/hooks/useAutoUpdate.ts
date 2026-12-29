import { useEffect } from 'react';

const RELOAD_GUARD_KEY = 'panel1302_reloaded_for_version_v1';
const CHECK_INTERVAL_MS = 60_000;

interface VersionPayload {
  version?: string;
  builtAt?: string;
}

async function clearRuntimeCaches(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const keys = await window.caches.keys();
    await Promise.all(keys.map((key) => window.caches.delete(key)));
  } catch {
    // Abaikan jika Cache Storage dibatasi browser
  }
}

async function triggerSafeReload(
  targetVersion: string,
  onNotify?: (message: string, tone?: 'info' | 'error') => void
): Promise<void> {
  try {
    const alreadyReloaded = sessionStorage.getItem(RELOAD_GUARD_KEY);
    if (alreadyReloaded === targetVersion) {
      return;
    }
    sessionStorage.setItem(RELOAD_GUARD_KEY, targetVersion);
  } catch {
    // Tetap lanjut reload bila sessionStorage tidak tersedia
  }

  onNotify?.('Versi baru tersedia — memuat ulang otomatis...');

  await clearRuntimeCaches();

  if ('serviceWorker' in navigator) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((reg) => reg.unregister().catch(() => false)));
    } catch {
      // Abaikan
    }
  }

  window.setTimeout(() => {
    window.location.reload();
  }, 400);
}

/**
 * Mengecek pembaruan versi aplikasi secara berkala melalui /version.json
 * (tanpa cache) serta pembaruan Service Worker. Jika versi server berbeda
 * dari versi yang sedang berjalan, cache dibersihkan dan halaman otomatis di-reload.
 */
export function useAutoUpdate(
  onNotify?: (message: string, tone?: 'info' | 'error') => void
): void {
  useEffect(() => {
    if (import.meta.env.DEV) return;
    if (typeof window === 'undefined') return;

    const currentVersion =
      typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '';
    let cancelled = false;
    let isChecking = false;

    const checkVersion = async () => {
      if (cancelled || isChecking) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      isChecking = true;

      try {
        const resp = await fetch(`/version.json?t=${Date.now()}`, {
          cache: 'no-store',
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            Pragma: 'no-cache',
          },
        });
        if (!resp.ok) return;
        const data = (await resp.json()) as VersionPayload;
        const remoteVersion = typeof data?.version === 'string' ? data.version.trim() : '';
        if (!remoteVersion || !currentVersion) return;

        if (remoteVersion === currentVersion) {
          try {
            sessionStorage.removeItem(RELOAD_GUARD_KEY);
          } catch {
            // Abaikan
          }
          return;
        }

        if (!cancelled) {
          await triggerSafeReload(remoteVersion, onNotify);
        }
      } catch {
        // Abaikan saat jaringan terputus sementara
      } finally {
        isChecking = false;
      }
    };

    // Dengarkan pergantian Service Worker aktif agar tab langsung sinkron
    let refreshingBySw = false;
    const handleControllerChange = () => {
      if (refreshingBySw || cancelled) return;
      refreshingBySw = true;
      onNotify?.('Pembaruan terpasang — memuat ulang halaman...');
      window.setTimeout(() => {
        window.location.reload();
      }, 350);
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        handleControllerChange
      );
      navigator.serviceWorker.getRegistrations().then((regs) => {
        for (const reg of regs) {
          reg.update().catch(() => undefined);
        }
      });
    }

    const initialTimer = window.setTimeout(() => {
      void checkVersion();
    }, 3_000);

    const interval = window.setInterval(() => {
      void checkVersion();
    }, CHECK_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkVersion();
      }
    };

    const handleOnline = () => {
      void checkVersion();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleOnline);
    window.addEventListener('online', handleOnline);

    return () => {
      cancelled = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleOnline);
      window.removeEventListener('online', handleOnline);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener(
          'controllerchange',
          handleControllerChange
        );
      }
    };
  }, [onNotify]);
}
