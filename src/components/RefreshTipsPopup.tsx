import { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';

const DISMISS_SESSION_KEY = 'panel1302_refresh_tips_dismissed_v1';
const POPUP_IMAGE_SRC = '/assets/aistudio/image_0fda560a.png';
const FADE_DURATION_MS = 280;

export function RefreshTipsPopup() {
  const [mounted, setMounted] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(DISMISS_SESSION_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!mounted) return;
    const raf = window.requestAnimationFrame(() => setVisible(true));
    return () => window.cancelAnimationFrame(raf);
  }, [mounted]);

  const handleClose = useCallback(() => {
    setVisible(false);
    try {
      window.sessionStorage.setItem(DISMISS_SESSION_KEY, '1');
    } catch {
      // Abaikan bila sessionStorage tidak tersedia
    }
    window.setTimeout(() => {
      setMounted(false);
    }, FADE_DURATION_MS);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mounted, handleClose]);

  function handleRefreshPage() {
    window.location.reload();
  }

  if (!mounted) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tips Tampilan Maksimal"
      onClick={handleClose}
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 sm:p-6 backdrop-blur-sm transition-opacity duration-300 ease-out ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className={`relative w-full max-w-[360px] sm:max-w-[420px] rounded-3xl bg-white p-1.5 sm:p-2 shadow-2xl ring-2 ring-amber-400/90 transition-all duration-300 ease-out ${
          visible ? 'scale-100 opacity-100' : 'scale-95 opacity-0'
        }`}
      >
        {/* Tombol Close (X) merah-emas: 36x36px mobile, 40x40px desktop */}
        <button
          type="button"
          onClick={handleClose}
          aria-label="Tutup popup tips"
          className="absolute -right-2.5 -top-2.5 sm:-right-3 sm:-top-3 z-20 flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border-2 border-amber-300 bg-gradient-to-b from-red-500 via-red-600 to-red-800 text-amber-50 shadow-[0_6px_18px_rgba(0,0,0,0.45)] transition-transform duration-150 hover:scale-105 hover:from-red-400 hover:to-red-700 active:scale-95 cursor-pointer"
        >
          <X className="h-5 w-5 sm:h-5 sm:w-5" strokeWidth={3} aria-hidden="true" />
        </button>

        {/* Ilustrasi 3D vertikal Tips Tampilan Maksimal */}
        <div className="relative overflow-hidden rounded-[20px]">
          <img
            src={POPUP_IMAGE_SRC}
            alt="Tips Tampilan Maksimal — disarankan refresh halaman minimal 3x saat baru membuka website untuk tampilan dan performa maksimal."
            className="block w-full h-auto select-none object-contain"
            draggable={false}
          />

          {/* Area klik aktif di atas tombol dekoratif "Refresh 3x" */}
          <button
            type="button"
            onClick={handleRefreshPage}
            aria-label="Refresh halaman sekarang"
            title="Refresh halaman"
            className="absolute bottom-[3%] left-[35%] h-[8%] w-[30%] rounded-full bg-transparent hover:bg-amber-200/15 active:scale-[0.98] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          />
        </div>
      </div>
    </div>
  );
}
