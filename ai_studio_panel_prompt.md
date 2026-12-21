# Prompt Siap Pakai: Panel Pembaca `data/results.json` di Google AI Studio Build

Gunakan prompt di bawah ini jika ingin membuat ulang atau memodifikasi panel tampilan data `results.json` di **Google AI Studio Build**.

> **Catatan Batasan Penyimpanan Persisten di AI Studio:**
> Aplikasi yang dijalankan di preview/sandbox AI Studio bersifat **stateless** (tidak memiliki cron scheduler 24/7 dan `localStorage` hanya tersimpan di browser pengguna). Oleh karena itu, penyimpanan persisten utamanya berada di **repository GitHub (`data/results.json` & `data/results.csv`)** yang diperbarui oleh GitHub Actions setiap hari pukul **19.00 WIB**, dengan opsi sinkronisasi ke **Google Sheets**. Panel AI Studio hanya bertindak sebagai antarmuka pembaca, pencari, dan pengekspor data (dengan cache lokal opsional di `localStorage`).

---

## Salin Prompt Berikut ke Google AI Studio Build

```text
Buatkan aplikasi web dashboard ringan menggunakan React + TypeScript + Tailwind CSS (Bahasa Indonesia) untuk membaca, memfilter, dan mengekspor file data `data/results.json` hasil scraping otomatis dari https://tabel303.com/.

Skema JSON sumber (`data/results.json`):
{
  "source": "https://tabel303.com/",
  "timezone": "Asia/Jakarta",
  "last_updated": "2026-12-21 21:30:39 WIB",
  "total_categories": 5,
  "total_rows": 150,
  "categories": {
    "hk-sgp-sdy": {
      "label": "HK / SGP / SDY",
      "columns": ["Tanggal", "HK", "SGP", "SDY"],
      "rows": [{ "Tanggal": "21-12-2026", "HK": "-", "SGP": "1431", "SDY": "3265" }]
    },
    "hk-lotto": { "label": "HK LOTTO", "columns": ["Tanggal", "HK LOTTO 4D", "HK LOTTO"], "rows": [] },
    "sgp-4d": { "label": "SGP 4D", "columns": ["Tanggal", "SGP", "SGP 4D"], "rows": [] },
    "sdy-6d": { "label": "SDY 6D", "columns": ["Tanggal", "SDY 6D"], "rows": [] },
    "hk-6d": { "label": "HK 6D", "columns": ["Tanggal", "HK 6D"], "rows": [] }
  }
}

Fitur wajib:
1. Sumber data fleksibel:
   - Input URL Raw GitHub (contoh publik: `https://raw.githubusercontent.com/<user>/<repo>/main/data/results.json`)
   - Kolom opsional GitHub Personal Access Token (scope read-only Contents) agar dapat membaca repository Private langsung dari browser tanpa menyimpan token di server
   - Tombol Unggah file `.json` dari komputer
   - Modal/Panel Tempel JSON manual
   - Cache otomatis URL & data terakhir di `localStorage`
2. Filter & Pencarian:
   - Tab kategori sesuai isi `categories` (HK / SGP / SDY, HK LOTTO, SGP 4D, SDY 6D, HK 6D)
   - Kolom pencarian berdasarkan tanggal (format DD-MM-YYYY) atau angka hasil
   - Filter cepat "Hanya baris belum lengkap (-)" dan pengurutan Terbaru / Terlama
3. Indikator Data:
   - Tampilkan waktu `last_updated` (WIB) secara jelas di bagian atas
   - Tampilkan jumlah baris aktif dan jumlah sel yang masih menunggu hasil (`-`)
4. Tabel Data:
   - Tipografi angka monospace (`tabular-nums`) agar kolom angka rata lurus
   - Sel bernilai `-` ditandai jelas secara visual beserta label teks "Belum keluar"
   - Lengkap dengan state loading, kosong, dan pesan error ramah jika URL gagal atau format JSON tidak valid
5. Ekspor:
   - Tombol "Salin CSV" (clipboard) untuk kategori yang sedang aktif
   - Tombol "Unduh CSV" (file `.csv`) untuk kategori aktif atau seluruh kategori

Gaya desain: bersih, minimalis, latar terang (`#F8FAFC`), permukaan tabel putih (`#FFFFFF`) dengan border tipis (`#E2E8F0`), aksen teal gelap (`#0F766E`), font Plus Jakarta Sans + JetBrains Mono.
```

---

## Catatan Akses Repository Private GitHub

Untuk membaca `data/results.json` dari **repository GitHub Private** secara langsung di panel AI Studio:
1. Buka GitHub → **Settings** → **Developer settings** → **Fine-grained tokens** → **Generate new token**.
2. Pilih repository target saja (**Only select repositories**).
3. Pada **Repository permissions**, ubah **Contents** menjadi **Read-only**.
4. Tempel token pada kolom opsional token di panel AI Studio. Untuk repository Private, panel dapat menggunakan endpoint:
   ```text
   https://api.github.com/repos/<owner>/<repo>/contents/data/results.json
   ```
   dengan header `Authorization: Bearer <TOKEN>` dan `Accept: application/vnd.github.raw+json`.
