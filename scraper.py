#!/usr/bin/env python3
"""
Bot Scraper Otomatis Tabel303 (Python 3.11+)
--------------------------------------------
Menarik seluruh tabel hasil angka dari https://tabel303.com/ yang dirender
langsung di HTML (SSR) menggunakan tab Alpine.js (x-data / x-show), melakukan
deduplikasi berbasis tanggal, memperbarui nilai '-' menjadi hasil resmi, lalu
menyimpan ke data/results.json dan data/results.csv dengan stempel waktu WIB.

Mode fallback Playwright (headless Chromium) otomatis aktif jika request
terkena HTTP 403/503 atau terdeteksi halaman challenge Cloudflare.

Integrasi Google Sheets (opsional): aktif otomatis hanya jika environment
variable SPREADSHEET_ID dan GOOGLE_SERVICE_ACCOUNT_JSON diisi.
"""

from __future__ import annotations

import argparse
import base64
import csv
import json
import logging
import os
import re
import sys
import tempfile
from datetime import datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import requests
from bs4 import BeautifulSoup, Tag
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

# ---------------------------------------------------------------------------
# Konfigurasi Utama
# ---------------------------------------------------------------------------
TARGET_URL = "https://tabel303.com/"
TIMEZONE_WIB = ZoneInfo("Asia/Jakarta")
DEFAULT_DATA_DIR = Path("data")
REQUEST_TIMEOUT = 25

USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

# Nilai yang dianggap "belum keluar / kosong" dan boleh ditimpa hasil resmi
PENDING_MARKERS = {"", "-", "–", "—", "n/a", "null", "none", "pending"}

# Daftar tab Alpine.js yang diharapkan dari https://tabel303.com/
EXPECTED_TAB_KEYS = (
    "hk-sgp-sdy",
    "hk-lotto",
    "sgp-4d",
    "sdy-6d",
    "hk-6d",
)

# Pola deteksi halaman blokir / challenge Cloudflare (bukan sekadar beacon RUM)
CLOUDFLARE_CHALLENGE_MARKERS = (
    "cf_chl_opt",
    "cf-challenge",
    "challenges.cloudflare.com/turnstile",
    "just a moment...",
    "attention required! | cloudflare",
    "checking your browser before accessing",
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger("tabel303_bot")


class StructureChangedError(RuntimeError):
    """Dilempar ketika struktur HTML target berubah dan tabel gagal diekstrak."""


class FetchBlockedError(RuntimeError):
    """Dilempar ketika pengambilan HTML diblokir HTTP 403 atau challenge Cloudflare."""


# ---------------------------------------------------------------------------
# Utilitas Tanggal & Normalisasi
# ---------------------------------------------------------------------------
def now_wib() -> datetime:
    """Mengembalikan waktu saat ini dalam zona waktu WIB (Asia/Jakarta)."""
    return datetime.now(TIMEZONE_WIB)


def format_wib(dt: datetime) -> str:
    """Format timestamp WIB yang konsisten untuk JSON, CSV, dan panel UI."""
    return dt.strftime("%Y-%m-%d %H:%M:%S WIB")


def parse_date_sort_key(date_str: str) -> tuple[int, int, int, str]:
    """Mengubah tanggal DD-MM-YYYY (atau YYYY-MM-DD) menjadi kunci urut numerik."""
    cleaned = date_str.strip()
    for fmt in ("%d-%m-%Y", "%Y-%m-%d", "%d/%m/%Y"):
        try:
            dt = datetime.strptime(cleaned, fmt)
            return (dt.year, dt.month, dt.day, cleaned)
        except ValueError:
            continue
    return (0, 0, 0, cleaned)


def clean_text(text: str) -> str:
    """Merapikan spasi berlebih dan karakter non-breaking space."""
    return re.sub(r"\s+", " ", text.replace("\xa0", " ")).strip()


def is_pending_value(value: str) -> bool:
    """Bernilai True jika sel angka masih kosong atau berisi tanda '-'."""
    return clean_text(value).lower() in PENDING_MARKERS


def is_cloudflare_challenge(html: str, status_code: int) -> bool:
    """Mendeteksi apakah respons adalah challenge JS Cloudflare atau blokir akses."""
    if status_code in (403, 429, 503):
        return True
    lowered = html.lower()
    if any(marker in lowered for marker in CLOUDFLARE_CHALLENGE_MARKERS):
        # Pastikan memang tidak ada section tab data sebelum menyatakan terblokir
        if "x-show" not in lowered and "<table" not in lowered:
            return True
    return False


# ---------------------------------------------------------------------------
# Pengambilan HTML (requests + fallback Playwright)
# ---------------------------------------------------------------------------
def build_http_session() -> requests.Session:
    """Membuat session requests dengan retry otomatis untuk gangguan jaringan."""
    session = requests.Session()
    retry_strategy = Retry(
        total=3,
        backoff_factor=1.5,
        status_forcelist=[500, 502, 504],
        allowed_methods=["GET"],
        raise_on_status=False,
    )
    adapter = HTTPAdapter(max_retries=retry_strategy)
    session.mount("https://", adapter)
    session.mount("http://", adapter)
    session.headers.update(
        {
            "User-Agent": USER_AGENT,
            "Accept": (
                "text/html,application/xhtml+xml,application/xml;q=0.9,"
                "image/avif,image/webp,*/*;q=0.8"
            ),
            "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
            "Cache-Control": "no-cache",
            "Pragma": "no-cache",
        }
    )
    return session


def fetch_html_requests(url: str) -> str:
    """Mengambil HTML mentah menggunakan requests biasa (cepat & ringan)."""
    logger.info("Mengambil halaman target via requests: %s", url)
    session = build_http_session()
    response = session.get(url, timeout=REQUEST_TIMEOUT)
    html = response.text or ""

    if is_cloudflare_challenge(html, response.status_code):
        raise FetchBlockedError(
            f"Terdeteksi blokir/challenge Cloudflare (HTTP {response.status_code})."
        )

    if response.status_code != 200:
        raise FetchBlockedError(f"HTTP status tidak terduga: {response.status_code}")

    if len(html) < 500:
        raise FetchBlockedError(
            f"Ukuran HTML terlalu kecil ({len(html)} byte), kemungkinan terblokir."
        )

    logger.info("Berhasil mengunduh HTML via requests (%d byte).", len(html))
    return html


def fetch_html_playwright(url: str) -> str:
    """
    Fallback headless Chromium menggunakan Playwright.
    Hanya dipanggil bila requests gagal akibat 403 / challenge Cloudflare
    atau saat flag --playwright / FORCE_PLAYWRIGHT=true diaktifkan.
    """
    try:
        from playwright.sync_api import sync_playwright
    except ImportError as exc:
        raise RuntimeError(
            "Playwright belum terpasang. Jalankan:\n"
            "  pip install playwright && playwright install chromium"
        ) from exc

    logger.info("Mengambil halaman target via Playwright Chromium: %s", url)
    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            args=[
                "--no-sandbox",
                "--disable-setuid-sandbox",
                "--disable-dev-shm-usage",
                "--disable-blink-features=AutomationControlled",
            ],
        )
        context = browser.new_context(
            user_agent=USER_AGENT,
            locale="id-ID",
            timezone_id="Asia/Jakarta",
            viewport={"width": 1366, "height": 900},
        )
        page = context.new_page()
        page.goto(url, wait_until="domcontentloaded", timeout=45000)

        # Beri waktu bila Cloudflare menjalankan challenge JS ringan
        try:
            page.wait_for_selector("table", timeout=20000)
        except Exception:
            logger.warning("Elemen <table> belum muncul dalam 20 detik; menunggu ekstra.")
            page.wait_for_timeout(5000)

        html = page.content()
        browser.close()

    if is_cloudflare_challenge(html, 200):
        raise FetchBlockedError(
            "Challenge Cloudflare tetap muncul meski sudah memakai Playwright."
        )

    logger.info("Berhasil mengunduh HTML via Playwright (%d byte).", len(html))
    return html


def fetch_html(url: str, force_playwright: bool = False) -> tuple[str, str]:
    """Mengambil HTML dengan strategi requests lebih dulu, lalu fallback Playwright."""
    if force_playwright:
        return fetch_html_playwright(url), "playwright"

    try:
        return fetch_html_requests(url), "requests"
    except (FetchBlockedError, requests.RequestException) as exc:
        logger.warning("Mode requests gagal (%s). Mencoba fallback Playwright...", exc)
        return fetch_html_playwright(url), "playwright"


# ---------------------------------------------------------------------------
# Parsing Tabel HTML (Alpine.js x-show)
# ---------------------------------------------------------------------------
def extract_tab_key_from_section(section: Tag) -> str | None:
    """Mengekstrak nama tab dari atribut Alpine.js, mis. x-show=\"tab === 'hk-lotto'\"."""
    x_show = section.get("x-show")
    if not x_show:
        return None
    x_show_str = x_show if isinstance(x_show, str) else " ".join(x_show)
    match = re.search(r"tab\s*===?\s*['\"]([^'\"]+)['\"]", x_show_str)
    return match.group(1).strip() if match else None


def parse_table(table: Tag) -> tuple[list[str], list[dict[str, str]]]:
    """Membaca header <th> dan seluruh baris <td> dari sebuah elemen <table>."""
    headers: list[str] = []
    thead = table.find("thead")
    if thead:
        header_row = thead.find("tr")
        if header_row:
            headers = [clean_text(cell.get_text()) for cell in header_row.find_all(["th", "td"])]

    if not headers:
        first_tr = table.find("tr")
        if first_tr:
            headers = [clean_text(cell.get_text()) for cell in first_tr.find_all(["th", "td"])]

    if len(headers) < 2:
        raise StructureChangedError(
            f"Header tabel tidak valid atau kurang dari 2 kolom: {headers}"
        )

    rows: list[dict[str, str]] = []
    tbody = table.find("tbody")
    tr_elements = tbody.find_all("tr") if tbody else table.find_all("tr")[1:]

    for tr in tr_elements:
        cells = tr.find_all("td")
        if not cells:
            continue
        values = [clean_text(cell.get_text()) for cell in cells]
        if len(values) != len(headers):
            logger.debug(
                "Melewati baris dengan jumlah kolom berbeda (%d != %d): %s",
                len(values),
                len(headers),
                values,
            )
            continue
        date_val = values[0]
        if not date_val or is_pending_value(date_val):
            continue
        row_obj = {headers[idx]: (values[idx] or "-") for idx in range(len(headers))}
        rows.append(row_obj)

    return headers, rows


def parse_all_categories(html: str) -> dict[str, dict[str, Any]]:
    """
    Mengekstrak seluruh kategori tabel dari HTML https://tabel303.com/.
    Prioritas utama: elemen <section x-show="tab === '...'">.
    """
    soup = BeautifulSoup(html, "html.parser")
    sections = soup.find_all("section", attrs={"x-show": True})
    categories: dict[str, dict[str, Any]] = {}

    for section in sections:
        tab_key = extract_tab_key_from_section(section)
        if not tab_key:
            continue

        table = section.find("table")
        if not table:
            logger.warning("Tab '%s' tidak memiliki elemen <table>.", tab_key)
            continue

        heading_el = section.find(["h1", "h2", "h3", "h4"])
        label = clean_text(heading_el.get_text()) if heading_el else tab_key.upper()
        columns, rows = parse_table(table)

        if not rows:
            logger.warning("Tab '%s' (%s) tidak memiliki baris data.", tab_key, label)

        categories[tab_key] = {
            "label": label,
            "columns": columns,
            "rows": rows,
        }
        logger.info(
            "Berhasil parsing tab '%s' (%s): %d kolom, %d baris.",
            tab_key,
            label,
            len(columns),
            len(rows),
        )

    if not categories:
        raise StructureChangedError(
            "Tidak ditemukan satu pun <section x-show=\"tab === '...'\"> berisi tabel. "
            "Kemungkinan struktur HTML https://tabel303.com/ telah berubah."
        )

    missing_tabs = [tab for tab in EXPECTED_TAB_KEYS if tab not in categories]
    if missing_tabs:
        logger.warning(
            "Beberapa tab yang diharapkan tidak ditemukan (cek struktur HTML): %s",
            ", ".join(missing_tabs),
        )

    return categories


# ---------------------------------------------------------------------------
# Deduplikasi & Penggabungan Data Historis
# ---------------------------------------------------------------------------
def merge_categories(
    existing: dict[str, dict[str, Any]],
    incoming: dict[str, dict[str, Any]],
) -> tuple[dict[str, dict[str, Any]], dict[str, int]]:
    """
    Menggabungkan data baru dengan arsip JSON sebelumnya:
    - Deduplikasi berdasarkan kolom tanggal (kolom pertama, umumnya 'Tanggal').
    - Menambahkan baris tanggal baru dan mempertahankan riwayat tanggal lama.
    - Jika sel sebelumnya '-' dan sekarang sudah berisi angka resmi -> perbarui.
    - Tidak pernah menimpa angka resmi yang sudah tersimpan dengan '-'.
    """
    stats = {"baris_baru": 0, "sel_diperbarui": 0, "baris_diperbarui": 0}
    merged: dict[str, dict[str, Any]] = {}

    # Salin kategori lama agar tidak hilang jika tab sementara tidak muncul
    for cat_key, cat_val in existing.items():
        merged[cat_key] = {
            "label": cat_val.get("label", cat_key.upper()),
            "columns": list(cat_val.get("columns", [])),
            "rows": [dict(r) for r in cat_val.get("rows", [])],
        }

    for cat_key, new_cat in incoming.items():
        new_columns: list[str] = list(new_cat["columns"])
        new_label: str = new_cat["label"]
        date_col = new_columns[0]

        if cat_key not in merged:
            sorted_rows = sorted(
                new_cat["rows"],
                key=lambda r: parse_date_sort_key(r.get(date_col, "")),
                reverse=True,
            )
            # Deduplikasi internal pada hasil scrape pertama kali
            deduped: dict[str, dict[str, str]] = {}
            for row in sorted_rows:
                d_key = clean_text(row.get(date_col, ""))
                if d_key and d_key not in deduped:
                    deduped[d_key] = row
                    stats["baris_baru"] += 1
            merged[cat_key] = {
                "label": new_label,
                "columns": new_columns,
                "rows": list(deduped.values()),
            }
            continue

        old_cat = merged[cat_key]
        # Pertahankan urutan kolom terbaru bila ada perubahan minor header
        combined_columns = list(new_columns)
        for col in old_cat.get("columns", []):
            if col not in combined_columns:
                combined_columns.append(col)

        by_date: dict[str, dict[str, str]] = {}
        old_date_col = old_cat["columns"][0] if old_cat.get("columns") else date_col
        for row in old_cat.get("rows", []):
            d_key = clean_text(row.get(old_date_col, row.get(date_col, "")))
            if not d_key:
                continue
            normalized = {col: clean_text(str(row.get(col, "-"))) or "-" for col in combined_columns}
            normalized[date_col] = d_key
            by_date[d_key] = normalized

        for row in new_cat["rows"]:
            d_key = clean_text(row.get(date_col, ""))
            if not d_key:
                continue

            if d_key not in by_date:
                new_entry = {col: clean_text(str(row.get(col, "-"))) or "-" for col in combined_columns}
                new_entry[date_col] = d_key
                by_date[d_key] = new_entry
                stats["baris_baru"] += 1
            else:
                existing_row = by_date[d_key]
                row_changed = False
                for col in combined_columns[1:]:
                    incoming_val = clean_text(str(row.get(col, "-"))) or "-"
                    current_val = clean_text(str(existing_row.get(col, "-"))) or "-"
                    # Perbarui jika nilai lama '-' dan nilai baru sudah angka resmi
                    if is_pending_value(current_val) and not is_pending_value(incoming_val):
                        existing_row[col] = incoming_val
                        stats["sel_diperbarui"] += 1
                        row_changed = True
                        logger.info(
                            "Pembaruan resmi [%s | %s | %s]: '%s' -> '%s'",
                            cat_key,
                            d_key,
                            col,
                            current_val,
                            incoming_val,
                        )
                    elif (
                        not is_pending_value(incoming_val)
                        and incoming_val != current_val
                    ):
                        # Koreksi angka resmi oleh situs sumber
                        logger.info(
                            "Koreksi nilai [%s | %s | %s]: '%s' -> '%s'",
                            cat_key,
                            d_key,
                            col,
                            current_val,
                            incoming_val,
                        )
                        existing_row[col] = incoming_val
                        stats["sel_diperbarui"] += 1
                        row_changed = True
                if row_changed:
                    stats["baris_diperbarui"] += 1

        sorted_dates = sorted(by_date.keys(), key=parse_date_sort_key, reverse=True)
        merged[cat_key] = {
            "label": new_label,
            "columns": combined_columns,
            "rows": [by_date[d] for d in sorted_dates],
        }

    return merged, stats


# ---------------------------------------------------------------------------
# Baca / Tulis Atomik JSON & CSV
# ---------------------------------------------------------------------------
def load_existing_json(json_path: Path) -> dict[str, Any]:
    """Membaca data/results.json yang sudah ada; aman bila file belum tersedia."""
    if not json_path.exists():
        logger.info("File %s belum ada; akan membuat arsip awal baru.", json_path)
        return {}
    try:
        content = json.loads(json_path.read_text(encoding="utf-8"))
        if isinstance(content, dict):
            return content
    except Exception as exc:
        logger.warning("Gagal membaca %s (%s). Memulai ulang dari data kosong.", json_path, exc)
    return {}


def atomic_write_text(path: Path, text: str) -> None:
    """Menulis file secara atomik agar file tidak korup bila proses terhenti."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        mode="w",
        encoding="utf-8",
        dir=path.parent,
        prefix=f".{path.name}.",
        suffix=".tmp",
        delete=False,
    ) as tmp:
        tmp.write(text)
        tmp_path = Path(tmp.name)
    os.replace(tmp_path, path)


def save_outputs(
    data_dir: Path,
    categories: dict[str, dict[str, Any]],
    timestamp_dt: datetime,
) -> tuple[Path, Path, list[dict[str, str]]]:
    """Menyimpan payload terstruktur ke data/results.json dan data/results.csv."""
    last_updated = format_wib(timestamp_dt)
    total_rows = sum(len(cat["rows"]) for cat in categories.values())

    payload = {
        "source": TARGET_URL,
        "timezone": "Asia/Jakarta",
        "last_updated": last_updated,
        "last_updated_iso": timestamp_dt.isoformat(),
        "total_categories": len(categories),
        "total_rows": total_rows,
        "categories": categories,
    }

    json_path = data_dir / "results.json"
    csv_path = data_dir / "results.csv"

    atomic_write_text(json_path, json.dumps(payload, ensure_ascii=False, indent=2) + "\n")

    # Bentuk CSV ternormalisasi agar mudah dibuka di Excel / Google Sheets / pandas
    csv_rows: list[dict[str, str]] = []
    for cat_key, cat_val in categories.items():
        cols = cat_val["columns"]
        date_col = cols[0]
        label = cat_val["label"]
        for row in cat_val["rows"]:
            tanggal = row.get(date_col, "")
            for pasaran in cols[1:]:
                csv_rows.append(
                    {
                        "kategori_id": cat_key,
                        "kategori_nama": label,
                        "tanggal": tanggal,
                        "pasaran": pasaran,
                        "hasil": row.get(pasaran, "-"),
                        "last_updated_wib": last_updated,
                    }
                )

    csv_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        mode="w",
        encoding="utf-8",
        newline="",
        dir=csv_path.parent,
        prefix=f".{csv_path.name}.",
        suffix=".tmp",
        delete=False,
    ) as tmp:
        writer = csv.DictWriter(
            tmp,
            fieldnames=[
                "kategori_id",
                "kategori_nama",
                "tanggal",
                "pasaran",
                "hasil",
                "last_updated_wib",
            ],
        )
        writer.writeheader()
        writer.writerows(csv_rows)
        tmp_csv = Path(tmp.name)
    os.replace(tmp_csv, csv_path)

    logger.info("Tersimpan: %s (%d baris kategori)", json_path, total_rows)
    logger.info("Tersimpan: %s (%d baris ternormalisasi)", csv_path, len(csv_rows))
    return json_path, csv_path, csv_rows


# ---------------------------------------------------------------------------
# Integrasi Opsional Google Sheets (gspread)
# ---------------------------------------------------------------------------
def parse_service_account_info(raw_value: str) -> dict[str, Any]:
    """
    Membaca kredensial service account dari env var GOOGLE_SERVICE_ACCOUNT_JSON.
    Mendukung tiga format: JSON mentah, Base64 dari JSON, atau path file JSON.
    """
    stripped = raw_value.strip()
    if stripped.startswith("{"):
        return json.loads(stripped)

    possible_path = Path(stripped)
    if possible_path.exists() and possible_path.is_file():
        return json.loads(possible_path.read_text(encoding="utf-8"))

    decoded = base64.b64decode(stripped).decode("utf-8")
    return json.loads(decoded)


def sync_to_google_sheets(
    categories: dict[str, dict[str, Any]],
    last_updated: str,
) -> None:
    """
    Mengirim / memperbarui setiap kategori ke tab Google Sheets terpisah.
    Aktif otomatis hanya jika SPREADSHEET_ID dan GOOGLE_SERVICE_ACCOUNT_JSON terisi.
    """
    spreadsheet_id = os.getenv("SPREADSHEET_ID", "").strip()
    sa_raw = os.getenv("GOOGLE_SERVICE_ACCOUNT_JSON", "").strip()

    if not spreadsheet_id or not sa_raw:
        logger.info(
            "Sinkronisasi Google Sheets dilewati "
            "(SPREADSHEET_ID / GOOGLE_SERVICE_ACCOUNT_JSON belum diisi)."
        )
        return

    try:
        import gspread
        from google.oauth2.service_account import Credentials
    except ImportError as exc:
        logger.error(
            "Library gspread/google-auth belum terpasang (%s). "
            "Sinkronisasi Google Sheets dilewati.",
            exc,
        )
        return

    logger.info("Menyinkronkan data ke Google Sheets (ID: %s)...", spreadsheet_id[:8] + "...")
    scopes = [
        "https://www.googleapis.com/auth/spreadsheets",
        "https://www.googleapis.com/auth/drive",
    ]
    sa_info = parse_service_account_info(sa_raw)
    credentials = Credentials.from_service_account_info(sa_info, scopes=scopes)
    client = gspread.authorize(credentials)
    spreadsheet = client.open_by_key(spreadsheet_id)

    existing_titles = {ws.title: ws for ws in spreadsheet.worksheets()}

    for cat_key, cat_val in categories.items():
        # Nama tab maksimal 100 karakter dan hindari karakter terlarang '/'
        sheet_title = cat_val["label"].replace("/", "-").strip()[:95] or cat_key
        columns = cat_val["columns"]
        rows = cat_val["rows"]

        values: list[list[str]] = [columns + ["Terakhir Diperbarui (WIB)"]]
        for row in rows:
            values.append([row.get(col, "-") for col in columns] + [last_updated])

        if sheet_title in existing_titles:
            ws = existing_titles[sheet_title]
            ws.clear()
        else:
            ws = spreadsheet.add_worksheet(
                title=sheet_title,
                rows=max(len(values) + 10, 50),
                cols=max(len(values[0]) + 2, 6),
            )

        ws.update(range_name="A1", values=values, value_input_option="RAW")
        logger.info("Google Sheets tab '%s' diperbarui (%d baris).", sheet_title, len(rows))


# ---------------------------------------------------------------------------
# Sumber Cadangan Opsional (dari iframe https://9thailotto.biz/)
# ---------------------------------------------------------------------------
BACKUP_HKSGPSDY_URL = "https://tabelboijihengheng.com/hksgpsdy"
BACKUP_HKLOTTO_URL = "https://rankcrack.com/hklotto.php"

INDO_MONTH_MAP = {
    "januari": "01",
    "februari": "02",
    "maret": "03",
    "april": "04",
    "mei": "05",
    "juni": "06",
    "juli": "07",
    "agustus": "08",
    "september": "09",
    "oktober": "10",
    "november": "11",
    "desember": "12",
}


def enrich_with_backup_sources(categories: dict[str, dict[str, Any]]) -> None:
    """
    Melengkapi nilai yang masih '-' menggunakan dua endpoint yang di-embed oleh
    https://9thailotto.biz/:
      1. tabelboijihengheng.com/hksgpsdy -> cadangan HK, SGP, SDY (31 hari)
      2. rankcrack.com/hklotto.php       -> cadangan HK LOTTO (Prize I terbaru)
    Kegagalan sumber cadangan tidak menggagalkan eksekusi utama.
    """
    session = build_http_session()

    # 1. Cadangan HK / SGP / SDY
    try:
        resp = session.get(
            BACKUP_HKSGPSDY_URL,
            headers={"Referer": "https://9thailotto.biz/"},
            timeout=15,
        )
        if resp.status_code == 200 and "<table" in resp.text.lower():
            soup = BeautifulSoup(resp.text, "html.parser")
            table = soup.find("table")
            if table:
                target_cat = categories.setdefault(
                    "hk-sgp-sdy",
                    {
                        "label": "HK / SGP / SDY",
                        "columns": ["Tanggal", "HK", "SGP", "SDY"],
                        "rows": [],
                    },
                )
                row_map = {r.get("Tanggal", ""): r for r in target_cat["rows"]}
                for tr in table.find_all("tr")[1:]:
                    cells = [clean_text(td.get_text()) for td in tr.find_all("td")]
                    if len(cells) < 5:
                        continue
                    tgl, _, hk_val, sgp_val, sdy_val = cells[:5]
                    if not re.match(r"^\d{2}-\d{2}-\d{4}$", tgl):
                        continue
                    existing = row_map.get(tgl)
                    if not existing:
                        new_row = {
                            "Tanggal": tgl,
                            "HK": hk_val or "-",
                            "SGP": sgp_val or "-",
                            "SDY": sdy_val or "-",
                        }
                        target_cat["rows"].append(new_row)
                        row_map[tgl] = new_row
                    else:
                        for col, val in (("HK", hk_val), ("SGP", sgp_val), ("SDY", sdy_val)):
                            if is_pending_value(existing.get(col, "-")) and not is_pending_value(val):
                                existing[col] = val
                                logger.info(
                                    "Cadangan 9thailotto melengkapi [%s | %s]: %s",
                                    tgl,
                                    col,
                                    val,
                                )
    except Exception as exc:
        logger.warning("Sumber cadangan hksgpsdy dilewati (%s).", exc)

    # 2. Cadangan HK LOTTO (Prize I terbaru dari rankcrack.com/hklotto.php)
    try:
        resp = session.get(
            BACKUP_HKLOTTO_URL,
            headers={"Referer": "https://rankcrack.com/live-draw-hklotto.php"},
            timeout=15,
        )
        if resp.status_code == 200 and "prize" in resp.text.lower():
            soup = BeautifulSoup(resp.text, "html.parser")
            text_all = clean_text(soup.get_text(" "))
            date_match = re.search(
                r"(\d{1,2})\s+(" + "|".join(INDO_MONTH_MAP.keys()) + r")\s+(\d{4})",
                text_all,
                re.IGNORECASE,
            )
            prize_one = None
            for tr in soup.find_all("tr"):
                cells = [clean_text(td.get_text()) for td in tr.find_all(["td", "th"])]
                if len(cells) >= 2 and re.fullmatch(r"prize\s*(?:i|1)", cells[0], re.IGNORECASE):
                    digits = re.sub(r"\D", "", cells[1])
                    if len(digits) >= 4:
                        prize_one = digits[-4:]
                        break

            if date_match and prize_one:
                day_str = date_match.group(1).zfill(2)
                month_str = INDO_MONTH_MAP[date_match.group(2).lower()]
                year_str = date_match.group(3)
                tgl = f"{day_str}-{month_str}-{year_str}"

                lotto_cat = categories.setdefault(
                    "hk-lotto",
                    {
                        "label": "HK LOTTO",
                        "columns": ["Tanggal", "HK LOTTO 4D", "HK LOTTO"],
                        "rows": [],
                    },
                )
                row_map = {r.get("Tanggal", ""): r for r in lotto_cat["rows"]}
                existing = row_map.get(tgl)
                if not existing:
                    lotto_cat["rows"].append(
                        {"Tanggal": tgl, "HK LOTTO 4D": "-", "HK LOTTO": prize_one}
                    )
                    logger.info("Cadangan rankcrack menambah HK LOTTO [%s]: %s", tgl, prize_one)
                elif is_pending_value(existing.get("HK LOTTO", "-")):
                    existing["HK LOTTO"] = prize_one
                    logger.info("Cadangan rankcrack melengkapi HK LOTTO [%s]: %s", tgl, prize_one)
    except Exception as exc:
        logger.warning("Sumber cadangan hklotto.php dilewati (%s).", exc)


LOTTO_PINK_URL = "https://lotto.pink/"
BACKUP_SDYPOOLS_URL = "https://rankcrack.com/sdy.php"
BACKUP_SDYLOTTO_URL = "https://rankcrack.com/autosdylotto.php"
BACKUP_SDYLOTTO_HISTORY_URL = "https://gglive.site/"


def parse_rankcrack_prize(html: str, prize_pattern: str) -> tuple[str, str] | None:
    """
    Mengekstrak (tanggal DD-MM-YYYY, 4 digit terakhir prize) dari endpoint PHP
    rankcrack.com yang di-embed oleh https://lotto.pink/.
    """
    soup = BeautifulSoup(html, "html.parser")
    text_all = clean_text(soup.get_text(" "))
    date_match = re.search(
        r"(\d{1,2})\s+(" + "|".join(INDO_MONTH_MAP.keys()) + r")\s+(\d{4})",
        text_all,
        re.IGNORECASE,
    )
    if not date_match:
        return None

    prize_val: str | None = None
    for tr in soup.find_all("tr"):
        cells = [clean_text(td.get_text()) for td in tr.find_all(["td", "th"])]
        if len(cells) >= 2 and re.fullmatch(prize_pattern, cells[0], re.IGNORECASE):
            digits = re.sub(r"\D", "", cells[1])
            if len(digits) >= 4:
                prize_val = digits[-4:]
                break

    if not prize_val:
        return None

    day_str = date_match.group(1).zfill(2)
    month_str = INDO_MONTH_MAP[date_match.group(2).lower()]
    year_str = date_match.group(3)
    return f"{day_str}-{month_str}-{year_str}", prize_val


def parse_gglive_sdylotto_history(html: str) -> list[dict[str, str]]:
    """
    Mengekstrak arsip harian SDY Lotto (Prize 1) dari https://gglive.site/
    untuk melengkapi keluaran tanggal-tanggal sebelumnya (karena iframe live draw
    di lotto.pink hanya menampilkan 1 hari terbaru).
    """
    soup = BeautifulSoup(html, "html.parser")
    table = soup.find("table")
    if not table:
        return []

    rows: list[dict[str, str]] = []
    seen: set[str] = set()
    for tr in table.find_all("tr"):
        cells = [clean_text(td.get_text()) for td in tr.find_all(["td", "th"])]
        if len(cells) < 2:
            continue
        date_match = re.search(
            r"(\d{1,2})\s+(" + "|".join(INDO_MONTH_MAP.keys()) + r")\s+(\d{4})",
            cells[0],
            re.IGNORECASE,
        )
        if not date_match:
            continue
        digits = re.sub(r"\D", "", cells[1])
        if len(digits) < 4:
            continue
        tgl = f"{date_match.group(1).zfill(2)}-{INDO_MONTH_MAP[date_match.group(2).lower()]}-{date_match.group(3)}"
        if tgl not in seen:
            seen.add(tgl)
            rows.append({"Tanggal": tgl, "SDY LOTTO": digits[-4:]})

    rows.sort(key=lambda r: parse_date_sort_key(r["Tanggal"]), reverse=True)
    return rows


def enrich_with_lotto_pink_sources(categories: dict[str, dict[str, Any]]) -> None:
    """
    Menarik hasil live terbaru SDY Pools & SDY Lotto dari sumber resmi yang
    di-embed oleh https://lotto.pink/:
      1. rankcrack.com/sdy.php          -> SDY Pools (1st Prize, 4 digit terakhir)
      2. rankcrack.com/autosdylotto.php -> SDY Lotto (Prize I, 4 digit)
      3. gglive.site                    -> Arsip harian SDY Lotto (melengkapi tanggal sebelumnya)
    Kegagalan salah satu endpoint tidak menggagalkan eksekusi utama.
    """
    session = build_http_session()

    # 1. SDY Pools (mengisi kolom 'SDY' pada kategori 'hk-sgp-sdy')
    try:
        resp = session.get(
            BACKUP_SDYPOOLS_URL,
            headers={"Referer": "https://rankcrack.com/live-draw-sdy.php"},
            timeout=15,
        )
        if resp.status_code == 200 and "prize" in resp.text.lower():
            parsed = parse_rankcrack_prize(resp.text, r"1st\s*prize|prize\s*(?:i|1)")
            if parsed:
                tgl, sdy_pools_val = parsed
                target_cat = categories.setdefault(
                    "hk-sgp-sdy",
                    {
                        "label": "HK / SGP / SDY",
                        "columns": ["Tanggal", "HK", "SGP", "SDY"],
                        "rows": [],
                    },
                )
                row_map = {r.get("Tanggal", ""): r for r in target_cat["rows"]}
                existing = row_map.get(tgl)
                if not existing:
                    target_cat["rows"].append(
                        {"Tanggal": tgl, "HK": "-", "SGP": "-", "SDY": sdy_pools_val}
                    )
                    logger.info("lotto.pink menambah SDY Pools [%s]: %s", tgl, sdy_pools_val)
                elif is_pending_value(existing.get("SDY", "-")):
                    existing["SDY"] = sdy_pools_val
                    logger.info("lotto.pink melengkapi SDY Pools [%s]: %s", tgl, sdy_pools_val)
    except Exception as exc:
        logger.warning("Sumber SDY Pools lotto.pink dilewati (%s).", exc)

    # 2. SDY Lotto live terbaru dari lotto.pink (kategori terpisah 'sdy-lotto')
    lotto_cat = categories.setdefault(
        "sdy-lotto",
        {
            "label": "SDY LOTTO",
            "columns": ["Tanggal", "SDY LOTTO"],
            "rows": [],
        },
    )
    lotto_map = {r.get("Tanggal", ""): r for r in lotto_cat["rows"]}

    try:
        resp = session.get(
            BACKUP_SDYLOTTO_URL,
            headers={"Referer": "https://rankcrack.com/live-draw-sdylotto.php"},
            timeout=15,
        )
        if resp.status_code == 200 and "prize" in resp.text.lower():
            parsed = parse_rankcrack_prize(resp.text, r"prize\s*(?:i|1)|1st\s*prize")
            if parsed:
                tgl, sdy_lotto_val = parsed
                existing = lotto_map.get(tgl)
                if not existing:
                    new_row = {"Tanggal": tgl, "SDY LOTTO": sdy_lotto_val}
                    lotto_cat["rows"].append(new_row)
                    lotto_map[tgl] = new_row
                    logger.info("lotto.pink menambah SDY Lotto [%s]: %s", tgl, sdy_lotto_val)
                elif is_pending_value(existing.get("SDY LOTTO", "-")):
                    existing["SDY LOTTO"] = sdy_lotto_val
                    logger.info("lotto.pink melengkapi SDY Lotto [%s]: %s", tgl, sdy_lotto_val)
    except Exception as exc:
        logger.warning("Sumber SDY Lotto lotto.pink dilewati (%s).", exc)

    # 3. Arsip harian SDY Lotto sebelumnya dari gglive.site (tanpa menimpa angka live lotto.pink)
    try:
        resp = session.get(BACKUP_SDYLOTTO_HISTORY_URL, timeout=15)
        if resp.status_code == 200 and "<table" in resp.text.lower():
            hist_rows = parse_gglive_sdylotto_history(resp.text)
            added = 0
            for hr in hist_rows:
                tgl = hr["Tanggal"]
                existing = lotto_map.get(tgl)
                if not existing:
                    lotto_cat["rows"].append(hr)
                    lotto_map[tgl] = hr
                    added += 1
                elif is_pending_value(existing.get("SDY LOTTO", "-")):
                    existing["SDY LOTTO"] = hr["SDY LOTTO"]
                    added += 1
            if added:
                lotto_cat["rows"].sort(
                    key=lambda r: parse_date_sort_key(r.get("Tanggal", "")),
                    reverse=True,
                )
                logger.info("Arsip SDY Lotto (gglive.site) melengkapi %d hari.", added)
    except Exception as exc:
        logger.warning("Arsip SDY Lotto gglive.site dilewati (%s).", exc)


# ---------------------------------------------------------------------------
# Entry Point CLI
# ---------------------------------------------------------------------------
def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Scraper otomatis tabel hasil angka dari https://tabel303.com/"
    )
    parser.add_argument(
        "--playwright",
        action="store_true",
        help="Paksa pengambilan HTML menggunakan headless Chromium (Playwright).",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=DEFAULT_DATA_DIR,
        help="Direktori penyimpanan results.json dan results.csv (default: data).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Uji parsing tanpa menulis file atau mengirim ke Google Sheets.",
    )
    parser.add_argument(
        "--force-write",
        action="store_true",
        help="Tulis ulang JSON/CSV meski tidak ada perubahan isi tabel.",
    )
    return parser


def main() -> int:
    args = build_arg_parser().parse_args()
    env_force_pw = os.getenv("FORCE_PLAYWRIGHT", "").strip().lower() in ("1", "true", "yes")
    force_playwright = args.playwright or env_force_pw

    logger.info("=== Memulai Bot Tabel303 (%s) ===", format_wib(now_wib()))
    try:
        html, method = fetch_html(TARGET_URL, force_playwright=force_playwright)
        logger.info("Metode pengambilan berhasil: %s", method)
        incoming_categories = parse_all_categories(html)
    except Exception as exc:
        logger.exception("Gagal mengambil atau mem-parsing data target: %s", exc)
        return 1

    # Lengkapi nilai '-' dari iframe cadangan 9thailotto.biz (HK/SDY & HK LOTTO Prize I)
    enrich_with_backup_sources(incoming_categories)

    # Tarik hasil live SDY Pools & SDY Lotto dari sumber resmi https://lotto.pink/
    enrich_with_lotto_pink_sources(incoming_categories)

    json_path = args.output_dir / "results.json"
    existing_payload = load_existing_json(json_path)
    existing_categories = existing_payload.get("categories", {})

    merged_categories, stats = merge_categories(existing_categories, incoming_categories)
    has_changes = (
        not json_path.exists()
        or stats["baris_baru"] > 0
        or stats["sel_diperbarui"] > 0
    )

    logger.info(
        "Ringkasan penggabungan -> Baris baru: %d | Baris diperbarui: %d | Sel berubah: %d",
        stats["baris_baru"],
        stats["baris_diperbarui"],
        stats["sel_diperbarui"],
    )

    if args.dry_run:
        logger.info("Mode --dry-run aktif: tidak ada file yang ditulis.")
        return 0

    if not has_changes and not args.force_write:
        logger.info(
            "Tidak ada perubahan data baru dibandingkan %s. "
            "File JSON/CSV tidak ditulis ulang agar tidak membuat commit kosong.",
            json_path,
        )
        return 0

    timestamp_dt = now_wib()
    save_outputs(args.output_dir, merged_categories, timestamp_dt)

    # Sinkronisasi Google Sheets hanya bila ada perubahan & secrets tersedia
    try:
        sync_to_google_sheets(merged_categories, format_wib(timestamp_dt))
    except Exception as exc:
        logger.exception("Error saat sinkronisasi ke Google Sheets: %s", exc)
        # Jangan gagalkan workflow GitHub jika hanya Google Sheets opsional yang bermasalah
        logger.warning("Data lokal JSON & CSV tetap tersimpan dengan aman.")

    logger.info("=== Selesai (%s) ===", format_wib(now_wib()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
