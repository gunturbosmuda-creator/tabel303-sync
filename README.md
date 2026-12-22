# Bot Otomatis Tabel303 (GitHub Actions + Panel AI Studio)

Paket otomasi lengkap untuk menarik seluruh tabel hasil angka dari `https://tabel303.com/` secara terjadwal di server cloud GitHub mengikuti jam rilis masing-masing pasaran (**SDY** harian ~13.50 WIB, **SGP** Sen/Rab/Kam/Sab/Min ~17.05–17.45 WIB, dan **HK Pools & Lotto** harian ~23.00 WIB), tetap berjalan meski laptop/HP mati, menyimpan riwayat terstruktur ke `data/results.json` dan `data/results.csv`, serta opsional menyinkronkan ke **Google Sheets**.

## Struktur Repository

```text
.
├── .github/
│   └── workflows/
│       └── run-bot.yml         # Jadwal cloud otomatis SDY, SGP & HK + manual dispatch
├── data/
│   ├── .gitkeep                # Menjaga direktori data tetap terdeteksi Git
│   ├── results.json            # Arsip utama terstruktur (dibaca panel AI Studio)
│   └── results.csv             # Versi CSV ternormalisasi (Excel / Google Sheets)
├── scraper.py                  # Script utama Python 3.11+ (requests + fallback Playwright)
├── requirements.txt            # Daftar dependency dengan versi stabil
├── ai_studio_panel_prompt.md   # Prompt siap pakai untuk panel pembaca JSON di AI Studio
└── README.md                   # Panduan setup ini
```

## Batasan Penyimpanan AI Studio & Solusi Arsitektur

Panel **Google AI Studio Build** berjalan di browser/sandbox yang bersifat *stateless* (tidak memiliki cron job 24/7 dan `localStorage` hanya tersimpan lokal pada browser pengguna). Solusi terdekat dan paling stabil:
1. **GitHub Actions** menjalankan `scraper.py` di cloud otomatis mengikuti jam rilis **SDY** (`13.50–15.05 WIB`, setiap hari), **SGP** (`17.05–18.25 WIB`, Sen/Rab/Kam/Sab/Min — tutup Sel & Jum), dan **HK Pools & Lotto** (`22.55–00.10 WIB`, setiap hari).
2. Data hasil deduplikasi disimpan otomatis ke **repository GitHub** (`data/results.json` & `data/results.csv`) dengan `git commit` & `git push` hanya saat ada perubahan data.
3. Opsional, aktifkan **Google Sheets** melalui GitHub Secrets (`SPREADSHEET_ID` & `GOOGLE_SERVICE_ACCOUNT_JSON`).
4. **Panel AI Studio** membaca `data/results.json` secara langsung via URL Raw GitHub / GitHub API Token (untuk repo Private), unggah file, atau tempel manual.

## Langkah Setup Singkat

### 1. Buat Repository GitHub (Disarankan Private)
1. Buat repository baru di GitHub dengan visibilitas **Private** (atau Public bila ingin URL Raw langsung tanpa token).
2. Unggah seluruh file di atas (termasuk folder `.github/workflows/run-bot.yml` dan `data/`).

### 2. Aktifkan Izin Commit untuk GitHub Actions
1. Buka repository → **Settings** → **Actions** → **General**.
2. Pada bagian **Workflow permissions**, pilih **Read and write permissions**.
3. Klik **Save**.

### 3. Uji Jalan Manual Pertama Kali
1. Buka tab **Actions** → pilih workflow **Bot Tabel303 Harian (19.00 WIB)**.
2. Klik **Run workflow**.
   - Biarkan `use_playwright` = `false` untuk mode cepat (`requests` + `BeautifulSoup4`).
   - Ubah `use_playwright` = `true` bila target memblokir dengan HTTP 403 atau halaman challenge Cloudflare.
3. Setelah selesai, periksa apakah `data/results.json` dan `data/results.csv` ter-commit otomatis dengan timestamp **WIB**.

### 4. (Opsional) Aktifkan Mode Playwright Permanen
Jika situs target selalu memblokir `requests` biasa dari IP runner GitHub Actions:
1. Buka **Settings** → **Secrets and variables** → **Actions** → tab **Variables**.
2. Tambahkan variable baru:
   - Name: `USE_PLAYWRIGHT`
   - Value: `true`

### 5. (Opsional) Aktifkan Sinkronisasi Google Sheets
Jika tidak diisi, blok Google Sheets otomatis dilewati tanpa error.
1. Buat Service Account di Google Cloud Console, aktifkan **Google Sheets API** dan **Google Drive API**, lalu unduh file kunci JSON.
2. Bagikan Google Sheets target ke alamat email `client_email` service account sebagai **Editor**.
3. Salin ID spreadsheet dari URL (`https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit`).
4. Di repository GitHub → **Settings** → **Secrets and variables** → **Actions** → **Secrets**, tambahkan:
   - `SPREADSHEET_ID`: ID spreadsheet Anda
   - `GOOGLE_SERVICE_ACCOUNT_JSON`: isi lengkap file JSON service account (atau versi Base64)

## Menjalankan Secara Lokal

```bash
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Uji parsing tanpa menulis file
python scraper.py --dry-run

# Jalankan penuh dan simpan ke data/results.json & data/results.csv
python scraper.py

# Jalankan dengan fallback Playwright (jika terkena 403 / Cloudflare)
python -m playwright install chromium
python scraper.py --playwright
```

## Keamanan Repository Private
- Jangan pernah menaruh kredensial Google Service Account atau Personal Access Token di dalam kode.
- Gunakan **GitHub Secrets** untuk `SPREADSHEET_ID` dan `GOOGLE_SERVICE_ACCOUNT_JSON`.
- Untuk membaca file JSON repo Private di panel AI Studio, gunakan **Fine-grained Personal Access Token** dengan izin **Contents: Read-only** khusus pada repository bot ini.
