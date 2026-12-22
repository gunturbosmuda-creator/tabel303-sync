import { ArrowRight } from 'lucide-react';

export function ArchitectureView() {
  const steps = [
    {
      index: '01',
      title: 'Pemicu Terjadwal',
      detail: 'GitHub Actions otomatis per jam rilis: SDY 13.50 WIB, SGP 17.05–18.25 WIB (kec. Sel & Jum), dan HK 22.55–00.10 WIB.',
      meta: 'ubuntu-latest · Python 3.11',
    },
    {
      index: '02',
      title: 'Pengambilan HTML',
      detail: 'Mengambil 5 tab Alpine.js dari tabel303.com via requests + BeautifulSoup4, fallback Playwright jika HTTP 403 / Cloudflare.',
      meta: 'scraper.py',
    },
    {
      index: '03',
      title: 'Deduplikasi & Merge',
      detail: 'Mencocokkan baris berdasarkan tanggal DD-MM-YYYY dan memperbarui tanda "-" menjadi angka hasil resmi.',
      meta: 'Asia/Jakarta (WIB)',
    },
    {
      index: '04',
      title: 'Simpan Persisten',
      detail: 'Auto-commit ke data/results.json & data/results.csv hanya jika ada perubahan data, plus opsi sinkron Google Sheets.',
      meta: 'GITHUB_TOKEN · gspread',
    },
    {
      index: '05',
      title: 'Panel AI Studio',
      detail: 'Membaca JSON lewat URL Raw GitHub / Token Private, unggah file, atau tempel manual dengan cache lokal.',
      meta: 'React · localStorage',
    },
  ];

  const storageComparison = [
    {
      layer: 'Repository GitHub (results.json & results.csv)',
      role: 'Penyimpanan utama persisten',
      persistence: 'Permanen + riwayat commit Git lengkap',
      schedule: 'SDY 13.50 · SGP 17.05–17.45 · HK 23.00 WIB',
      cost: 'Gratis (Public / Private repo)',
    },
    {
      layer: 'Google Sheets (Opsional via gspread)',
      role: 'Salinan spreadsheet & berbagi tim',
      persistence: 'Permanen di Google Drive',
      schedule: 'Sinkron otomatis bila Secrets diisi',
      cost: 'Gratis (Service Account API)',
    },
    {
      layer: 'Panel AI Studio (localStorage)',
      role: 'Antarmuka baca, filter, cari & ekspor',
      persistence: 'Lokal per browser (tidak lintas perangkat)',
      schedule: 'Hanya cache terakhir yang dibuka',
      cost: 'Gratis tanpa backend tambahan',
    },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl [text-wrap:balance]">
          Jadwal Otomatis & Arsitektur Data
        </h1>
        <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-[#475569]">
          Mengapa scraping dan penyimpanan permanen dipisahkan ke GitHub Actions, sementara panel Google AI Studio fokus sebagai antarmuka pembaca data.
        </p>
      </div>

      {/* Limitation Explanation */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6">
          <h2 className="text-base font-semibold text-[#0F172A]">
            Batasan Penyimpanan di Panel AI Studio
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-[#475569]">
            Aplikasi yang berjalan di dalam panel preview/sandbox Google AI Studio tidak menyediakan cron scheduler latar belakang yang aktif 24/7 dan tidak dirancang sebagai basis data persisten permanen. Penyimpanan browser seperti <code className="font-mono text-xs text-[#0F172A]">localStorage</code> hanya melekat pada satu perangkat dan dapat terhapus saat cache browser dibersihkan.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-[#475569]">
            Selain itu, permintaan fetch langsung dari browser ke <code className="font-mono text-xs text-[#0F172A]">tabel303.com</code> berpotensi diblokir oleh kebijakan CORS browser maupun proteksi Cloudflare.
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6">
          <h2 className="text-base font-semibold text-[#0F172A]">
            Solusi Terdekat yang Diterapkan
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-[#475569]">
            Seluruh tugas penarikan data terjadwal dipindahkan ke <strong className="font-semibold text-[#0F172A]">GitHub Actions</strong> (<code className="font-mono text-xs text-[#0F172A]">SDY 13.50 · SGP 17.05–17.45 · HK 23.00 WIB</code>, tetap jalan meski laptop/HP mati). Hasil scraping di-deduplikasi berdasarkan tanggal lalu di-commit otomatis ke <code className="font-mono text-xs text-[#0F172A]">data/results.json</code> dan <code className="font-mono text-xs text-[#0F172A]">data/results.csv</code>.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-[#475569]">
            Panel AI Studio ini kemudian membaca arsip GitHub tersebut (mendukung repo Public maupun Private lewat Token read-only) dan menyimpan salinan cache lokal agar langsung terbuka cepat saat dikunjungi kembali.
          </p>
        </div>
      </section>

      {/* Pipeline Flow */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <h2 className="text-base font-semibold text-[#0F172A]">
          Alur Eksekusi Cloud (SDY · SGP · HK)
        </h2>
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-5">
          {steps.map((step, idx) => (
            <div key={step.index} className="relative flex flex-col justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-[#0F766E] tabular-nums">
                    {step.index}
                  </span>
                  {idx < steps.length - 1 && (
                    <ArrowRight
                      className="hidden h-3.5 w-3.5 text-[#94A3B8] md:block"
                      aria-hidden="true"
                    />
                  )}
                </div>
                <h3 className="mt-2 text-sm font-semibold text-[#0F172A]">
                  {step.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
                  {step.detail}
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-[#E2E8F0] font-mono text-[11px] text-[#64748B]">
                {step.meta}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Storage Comparison Table */}
      <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="border-b border-[#E2E8F0] px-6 py-4">
          <h2 className="text-base font-semibold text-[#0F172A]">
            Perbandingan Lapisan Penyimpanan
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
                <th className="px-6 py-3 text-xs font-semibold text-[#334155]">Lapisan</th>
                <th className="px-6 py-3 text-xs font-semibold text-[#334155]">Peran Utama</th>
                <th className="px-6 py-3 text-xs font-semibold text-[#334155]">Sifat Persistensi</th>
                <th className="px-6 py-3 text-xs font-semibold text-[#334155]">Pembaruan</th>
                <th className="px-6 py-3 text-xs font-semibold text-[#334155]">Biaya</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9] text-xs text-[#334155]">
              {storageComparison.map((row) => (
                <tr key={row.layer} className="hover:bg-[#F8FAFC]">
                  <td className="px-6 py-3.5 font-medium text-[#0F172A]">{row.layer}</td>
                  <td className="px-6 py-3.5">{row.role}</td>
                  <td className="px-6 py-3.5">{row.persistence}</td>
                  <td className="px-6 py-3.5">{row.schedule}</td>
                  <td className="px-6 py-3.5">{row.cost}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
