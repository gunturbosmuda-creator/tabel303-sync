import { useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Smartphone,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { copyToClipboard } from '../utils/dataUtils';

interface AndroidAppViewProps {
  onDownloadZip: () => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

const SCHEDULE_WINDOWS = [
  '00:02 WIB',
  '00:32 WIB',
  '01:02 WIB',
  '01:32 WIB',
  '02:02 WIB',
  '02:32 WIB',
  '03:02 WIB',
  '03:32 WIB',
  '04:02 WIB',
  '04:32 WIB',
  '05:02 WIB',
  '05:30 WIB',
];

export function AndroidAppView({
  onDownloadZip,
  onNotify,
}: AndroidAppViewProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } =
    usePWAInstall();
  const [copiedUrl, setCopiedUrl] = useState(false);

  const appUrl =
    typeof window !== 'undefined' ? window.location.origin : '';

  async function handleCopyUrl() {
    if (!appUrl) return;
    const ok = await copyToClipboard(appUrl);
    if (ok) {
      setCopiedUrl(true);
      onNotify('URL aplikasi disalin. Tempel di PWABuilder.com untuk membuat APK.');
      window.setTimeout(() => setCopiedUrl(false), 1800);
    }
  }

  async function handleInstallClick() {
    const ok = await install();
    if (ok) {
      onNotify('Tabel303 Sync berhasil dipasang ke perangkat Anda.');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl [text-wrap:balance]">
          Aplikasi Android & Jadwal Cloud
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#475569]">
          Pasang panel ini ke layar utama HP Android agar terasa seperti aplikasi asli, sekaligus memastikan bot tetap menarik data pukul 00.00–05.30 WIB meski laptop Anda mati.
        </p>
      </div>

      {/* Opsi 1 & Opsi 2 Android / APK */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Opsi 1: Install Langsung PWA */}
        <section className="flex flex-col justify-between rounded-xl border border-[#CBD5E1] bg-white p-6">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0F766E] text-white shrink-0">
                <Smartphone className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#0F172A]">
                  1. Pasang Langsung di Android (Disarankan)
                </h2>
                <p className="text-xs text-[#475569]">
                  Tanpa perlu sideload · Otomatis update · Bisa dibuka offline
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2 text-xs leading-relaxed text-[#334155]">
              {isInstalled ? (
                <p className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3.5 py-2.5 font-medium text-[#115E59]">
                  Aplikasi sudah terpasang di perangkat ini (mode aplikasi penuh).
                </p>
              ) : isIOS ? (
                <ol className="list-decimal space-y-1.5 pl-4">
                  <li>Buka halaman ini lewat <strong>Safari</strong> di iPhone/iPad.</li>
                  <li>Ketuk tombol <strong>Bagikan (Share)</strong> di bagian bawah layar.</li>
                  <li>Pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.</li>
                </ol>
              ) : (
                <ol className="list-decimal space-y-1.5 pl-4">
                  <li>
                    Buka URL aplikasi ini di <strong>Google Chrome Android</strong>.
                  </li>
                  <li>
                    Tekan tombol <strong>Pasang Aplikasi Android</strong> di bawah (jika tidak muncul, ketuk ikon titik tiga <strong>⋮</strong> di kanan atas Chrome → <strong>Instal aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>).
                  </li>
                  <li>
                    Ikon <strong>Tabel303</strong> langsung muncul di HP dan terbuka layar penuh tanpa bar browser.
                  </li>
                </ol>
              )}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            {isInstallable && !isInstalled ? (
              <button
                type="button"
                onClick={handleInstallClick}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#115E59] cursor-pointer"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Pasang Aplikasi Android
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#115E59] cursor-pointer"
              >
                {copiedUrl ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden="true" />
                )}
                {copiedUrl ? 'URL Tersalin' : isAndroid ? 'Salin URL untuk Chrome' : 'Salin URL Aplikasi'}
              </button>
            )}
          </div>
        </section>

        {/* Opsi 2: Unduh File .APK via PWABuilder */}
        <section className="flex flex-col justify-between rounded-xl border border-[#CBD5E1] bg-white p-6">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#1D4ED8] text-white shrink-0">
                <Download className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#0F172A]">
                  2. Ubah Jadi File `.APK` Android
                </h2>
                <p className="text-xs text-[#475569]">
                  Gratis lewat PWABuilder resmi (manifest & ikon PNG sudah siap)
                </p>
              </div>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-[#475569]">
              File <code className="font-mono text-[#0F172A]">.apk</code> bertanda tangan tidak bisa dibuat langsung dari browser web. Karena aplikasi ini sudah lengkap dengan manifest PWA, service worker, dan ikon <code className="font-mono text-[#0F172A]">192px / 512px</code>, Anda bisa langsung membungkusnya menjadi <strong>file `.apk` asli</strong> dalam 1 menit:
            </p>
            <ol className="mt-3 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-[#334155]">
              <li>Pastikan aplikasi sudah dipublikasikan (Share / Publish URL publik HTTPS).</li>
              <li>Salin URL aplikasi Anda dengan tombol di bawah.</li>
              <li>
                Buka <strong>pwabuilder.com</strong>, tempel URL → klik <strong>Start</strong> → pilih <strong>Package for stores</strong> → <strong>Android</strong> → unduh file <strong>.apk</strong>.
              </li>
            </ol>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyUrl}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
            >
              {copiedUrl ? (
                <Check className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {copiedUrl ? 'Tersalin' : 'Salin URL'}
            </button>
            <a
              href="https://www.pwabuilder.com/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
            >
              Buka PWABuilder
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </section>
      </div>

      {/* Penjelasan Jelas: Laptop Mati Tetap Jalan 00.00–05.30 WIB */}
      <section className="rounded-xl border border-[#CBD5E1] bg-white p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2.5">
              <Cloud className="h-5 w-5 text-[#0F766E] shrink-0" aria-hidden="true" />
              <h2 className="text-base font-bold text-[#0F172A]">
                Laptop Mati Tetap Menarik Data (00.00 – 05.30 WIB)
              </h2>
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-[#475569]">
              File workflow <code className="font-mono text-xs text-[#0F172A]">.github/workflows/run-bot.yml</code> sudah diatur berjalan <strong>sepenuhnya di server cloud GitHub</strong>, bukan di laptop atau HP Anda. Jadi meskipun laptop dimatikan dan HP offline, bot tetap mengambil data setiap ~30 menit sepanjang dini hari (<strong>00.02 – 05.30 WIB</strong>).
            </p>
            <p className="mt-2 text-xs text-[#64748B]">
              Karena <code className="font-mono text-[#0F172A]">scraper.py</code> melakukan deduplikasi berdasarkan tanggal dan melewati commit bila tidak ada angka baru, jadwal 12× ini tidak akan menggandakan data.
            </p>
          </div>
          <button
            type="button"
            onClick={onDownloadZip}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Unduh Paket Bot Terbaru (.zip)
          </button>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {SCHEDULE_WINDOWS.map((slot) => (
            <div
              key={slot}
              className="rounded-lg border border-[#D8E1EC] bg-[#F8FAFC] px-3 py-2 text-center font-mono text-xs font-medium text-[#0F172A] tabular-nums"
            >
              {slot}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
