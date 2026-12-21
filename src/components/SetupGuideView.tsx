import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyToClipboard } from '../utils/dataUtils';

interface SetupGuideViewProps {
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

const STORAGE_KEY = 'tabel303_setup_checklist_v1';

const SETUP_STEPS = [
  {
    id: 'repo',
    title: '01. Buat repository GitHub (disarankan Private)',
    detail:
      'Buat repository baru di akun GitHub Anda, pilih visibilitas Private agar data dan konfigurasi bot tetap aman, lalu unduh paket ZIP dari tombol "Unduh Paket" di kanan atas.',
  },
  {
    id: 'upload',
    title: '02. Unggah seluruh struktur berkas ke branch main',
    detail:
      'Pastikan file tersembunyi .github/workflows/run-bot.yml dan folder data/ (berisi .gitkeep, results.json, results.csv) ikut ter-push ke root repository.',
  },
  {
    id: 'permission',
    title: '03. Aktifkan izin Read and write untuk Actions',
    detail:
      'Masuk ke Settings → Actions → General → Workflow permissions → pilih "Read and write permissions" lalu klik Save agar workflow bisa melakukan git commit & push otomatis.',
  },
  {
    id: 'test',
    title: '04. Uji jalankan manual melalui workflow_dispatch',
    detail:
      'Buka tab Actions → pilih "Bot Tabel303 Otomatis (00.00 - 05.30 WIB)" → Run workflow. Biarkan use_playwright = false dulu; ubah ke true hanya jika log menunjukkan blokir HTTP 403 atau challenge Cloudflare.',
  },
  {
    id: 'connect',
    title: '05. Hubungkan URL raw GitHub ke Panel Data',
    detail:
      'Salin URL raw file data/results.json dari repository Anda lalu tempel di menu Panel Data. Untuk repository Private, buat Fine-grained Token (izin Contents: Read-only) dan masukkan pada tombol Token Private.',
  },
  {
    id: 'sheets',
    title: '06. (Opsional) Aktifkan sinkronisasi Google Sheets',
    detail:
      'Tambahkan Repository Secrets bernama SPREADSHEET_ID dan GOOGLE_SERVICE_ACCOUNT_JSON di Settings → Secrets and variables → Actions. Pastikan email service account sudah diundang sebagai Editor di spreadsheet target.',
  },
];

const LOCAL_COMMANDS = `python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# 1. Uji parsing HTML tanpa mengubah file
python scraper.py --dry-run

# 2. Jalankan penuh & simpan ke data/results.json dan data/results.csv
python scraper.py

# 3. Jalankan mode fallback Playwright (jika terkena 403 / Cloudflare)
python -m playwright install chromium
python scraper.py --playwright`;

export function SetupGuideView({ onNotify }: SetupGuideViewProps) {
  const [checked, setChecked] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? (JSON.parse(saved) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const [copiedCmd, setCopiedCmd] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(checked));
    } catch {
      // Abaikan bila localStorage tidak tersedia
    }
  }, [checked]);

  const completedCount = SETUP_STEPS.filter((s) => checked[s.id]).length;

  function toggleStep(id: string) {
    setChecked((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  async function handleCopyCommands() {
    const ok = await copyToClipboard(LOCAL_COMMANDS);
    if (ok) {
      setCopiedCmd(true);
      onNotify('Perintah pengujian lokal disalin.');
      window.setTimeout(() => setCopiedCmd(false), 1800);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl [text-wrap:balance]">
            Panduan Setup & Checklist
          </h1>
          <p className="mt-1.5 text-sm text-[#475569]">
            Ikuti urutan ini untuk mengaktifkan jadwal cloud otomatis 00.00–05.30 WIB di GitHub Actions (laptop mati tetap berjalan).
          </p>
        </div>
        <div className="text-xs font-medium text-[#0F766E] tabular-nums">
          Selesai {completedCount} dari {SETUP_STEPS.length} langkah
        </div>
      </div>

      {/* Checklist */}
      <section className="divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0] bg-white">
        {SETUP_STEPS.map((step) => {
          const isDone = Boolean(checked[step.id]);
          return (
            <label
              key={step.id}
              className="flex cursor-pointer items-start gap-4 px-5 py-4 transition-colors hover:bg-[#F8FAFC]"
            >
              <input
                type="checkbox"
                checked={isDone}
                onChange={() => toggleStep(step.id)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#CBD5E1] accent-[#0F766E]"
              />
              <div className="min-w-0">
                <div
                  className={`text-sm font-semibold ${
                    isDone ? 'text-[#64748B] line-through' : 'text-[#0F172A]'
                  }`}
                >
                  {step.title}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                  {step.detail}
                </p>
              </div>
            </label>
          );
        })}
      </section>

      {/* Local Testing Commands */}
      <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Perintah Uji Coba Lokal (Python 3.11+)
            </h2>
            <p className="text-xs text-[#64748B]">
              Opsional jika ingin mencoba scraper.py langsung di komputer Anda sebelum mendorong ke GitHub.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyCommands}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedCmd ? (
              <Check className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {copiedCmd ? 'Disalin' : 'Salin'}
          </button>
        </div>
        <pre className="overflow-x-auto bg-[#0F172A] p-5 font-mono text-xs leading-6 text-[#E2E8F0]">
          <code>{LOCAL_COMMANDS}</code>
        </pre>
      </section>

      {/* Playwright & Secrets Notes */}
      <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <h3 className="text-sm font-semibold text-[#0F172A]">
            Mengaktifkan Fallback Playwright Permanen
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-[#475569]">
            Jika log GitHub Actions menunjukkan situs memblokir <code className="font-mono text-[#0F172A]">requests</code> dari IP runner, tambahkan Repository Variable bernama <code className="font-mono text-[#0F172A]">USE_PLAYWRIGHT</code> dengan nilai <code className="font-mono text-[#0F172A]">true</code> di menu Settings → Secrets and variables → Actions → tab Variables. Workflow akan otomatis memasang Chromium saat berjalan.
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <h3 className="text-sm font-semibold text-[#0F172A]">
            Format GitHub Private Repo URL
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-[#475569]">
            Anda tetap dapat menempelkan URL <code className="font-mono text-[#0F172A]">raw.githubusercontent.com/owner/repo/main/data/results.json</code> di Panel Data. Saat Token Private diisi, panel otomatis mengarahkan permintaan ke endpoint <code className="font-mono text-[#0F172A]">api.github.com/repos/...</code> dengan header <code className="font-mono text-[#0F172A]">Authorization: Bearer</code> sehingga aman untuk repository Private.
          </p>
        </div>
      </section>
    </div>
  );
}
