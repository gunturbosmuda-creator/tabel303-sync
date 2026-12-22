import { useState, type FormEvent, type ReactNode } from 'react';
import {
  AlertCircle,
  BookMarked,
  Hash,
  RotateCcw,
  Search,
  Sparkles,
} from 'lucide-react';
import { EREK_EREK_DATA } from '../data/erekErekData.js';

interface ErekErekEntry {
  angka: string;
  terkait: string[];
  buku_mimpi: string;
  angka_pelarian: string;
  erek_erek: string;
  kode_alam: string;
  gaya_baru: string;
}

type FieldKey =
  | 'buku_mimpi'
  | 'angka_pelarian'
  | 'erek_erek'
  | 'kode_alam'
  | 'gaya_baru';

const FIELD_META: Array<{
  key: FieldKey;
  label: string;
  badgeClass: string;
  borderActiveClass: string;
}> = [
  {
    key: 'buku_mimpi',
    label: 'Buku Mimpi',
    badgeClass: 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200',
    borderActiveClass: 'border-cyan-400/45 bg-cyan-500/[0.08]',
  },
  {
    key: 'angka_pelarian',
    label: 'Angka Pelarian',
    badgeClass: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
    borderActiveClass: 'border-emerald-400/45 bg-emerald-500/[0.08]',
  },
  {
    key: 'erek_erek',
    label: 'Erek Erek',
    badgeClass: 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200',
    borderActiveClass: 'border-indigo-400/45 bg-indigo-500/[0.08]',
  },
  {
    key: 'kode_alam',
    label: 'Kode Alam',
    badgeClass: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
    borderActiveClass: 'border-amber-400/45 bg-amber-500/[0.08]',
  },
  {
    key: 'gaya_baru',
    label: 'Gaya Baru',
    badgeClass: 'border-rose-400/40 bg-rose-500/15 text-rose-200',
    borderActiveClass: 'border-rose-400/45 bg-rose-500/[0.08]',
  },
];

type SearchResultItem = {
  entry: ErekErekEntry;
  matchedFields: FieldKey[];
};

type SearchState =
  | { mode: 'idle' }
  | { mode: 'number'; query: string; result: ErekErekEntry | null; error?: string }
  | { mode: 'name'; query: string; results: SearchResultItem[]; error?: string };

const DATASET: ErekErekEntry[] = EREK_EREK_DATA;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderHighlightedText(text: string, keyword: string): ReactNode {
  if (!keyword.trim() || !text) return text;
  const regex = new RegExp(`(${escapeRegex(keyword.trim())})`, 'gi');
  const parts = text.split(regex);
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark
        key={`${part}-${idx}`}
        className="rounded bg-cyan-400/25 px-0.5 text-cyan-100"
      >
        {part}
      </mark>
    ) : (
      <span key={`${part}-${idx}`}>{part}</span>
    )
  );
}

export function ErekErekView() {
  const [numberInput, setNumberInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [searchState, setSearchState] = useState<SearchState>({ mode: 'idle' });

  function runNumberSearch(rawValue: string) {
    const digits = rawValue.replace(/\D/g, '').slice(0, 2);
    if (!digits) {
      setSearchState({
        mode: 'number',
        query: '',
        result: null,
        error: 'Masukkan angka 2 digit antara 00 sampai 99 lalu tekan Enter.',
      });
      return;
    }

    const padded = digits.padStart(2, '0');
    setNumberInput(padded);
    setNameInput('');

    const found = DATASET.find((item) => item.angka === padded) ?? null;
    setSearchState({
      mode: 'number',
      query: padded,
      result: found,
    });
  }

  function handleNumberSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    runNumberSearch(numberInput);
  }

  function handleNameSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleaned = nameInput.trim();
    if (!cleaned) {
      setSearchState({
        mode: 'name',
        query: '',
        results: [],
        error: 'Ketik kata kunci nama terlebih dahulu lalu tekan Enter.',
      });
      return;
    }

    const lower = cleaned.toLowerCase();
    const matches: SearchResultItem[] = [];

    for (const entry of DATASET) {
      const matchedFields: FieldKey[] = [];
      for (const field of FIELD_META) {
        const val = entry[field.key];
        if (val && val.toLowerCase().includes(lower)) {
          matchedFields.push(field.key);
        }
      }
      if (matchedFields.length > 0) {
        matches.push({ entry, matchedFields });
      }
    }

    setSearchState({
      mode: 'name',
      query: cleaned,
      results: matches,
    });
  }

  function handleReset() {
    setNumberInput('');
    setNameInput('');
    setSearchState({ mode: 'idle' });
  }

  const hasContent =
    numberInput.length > 0 ||
    nameInput.length > 0 ||
    searchState.mode !== 'idle';

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.05] p-5 backdrop-blur-md sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-cyan-300">
              <BookMarked className="h-3.5 w-3.5" aria-hidden="true" />
              Erek-Erek
            </div>
            <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              Pencarian Erek-Erek
            </h1>
            <p className="text-sm text-slate-300">
              Cari detail menggunakan angka 2 digit (00–99) atau kata kunci nama, lalu tekan Enter.
            </p>
          </div>

          <button
            type="button"
            onClick={handleReset}
            disabled={!hasContent}
            className="inline-flex items-center justify-center gap-2 self-start rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-semibold text-slate-100 transition hover:border-cyan-400/40 hover:bg-white/[0.1] disabled:cursor-not-allowed disabled:opacity-45 sm:self-center cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset / Bersihkan
          </button>
        </div>

        {/* ONLY 2 Search Inputs */}
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <form onSubmit={handleNumberSubmit} className="space-y-1.5">
            <label
              htmlFor="erek-search-angka"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-200"
            >
              <Hash className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
              Cari berdasarkan Angka
            </label>
            <div className="relative">
              <input
                id="erek-search-angka"
                type="text"
                inputMode="numeric"
                maxLength={2}
                value={numberInput}
                onChange={(e) =>
                  setNumberInput(e.target.value.replace(/\D/g, '').slice(0, 2))
                }
                placeholder="Ketik 00–99 lalu tekan Enter"
                autoComplete="off"
                className="w-full rounded-xl border border-white/15 bg-[#0B1220]/75 px-4 py-3 font-mono text-sm text-white placeholder:font-sans placeholder:text-slate-400 focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-400/20"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[11px] font-medium text-slate-300">
                Enter
              </span>
            </div>
          </form>

          <form onSubmit={handleNameSubmit} className="space-y-1.5">
            <label
              htmlFor="erek-search-nama"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-200"
            >
              <Search className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              Cari berdasarkan Nama
            </label>
            <div className="relative">
              <input
                id="erek-search-nama"
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Contoh kata kunci lalu tekan Enter"
                autoComplete="off"
                className="w-full rounded-xl border border-white/15 bg-[#0B1220]/75 px-4 py-3 text-sm text-white placeholder:text-slate-400 focus:border-emerald-400/60 focus:outline-none focus:ring-2 focus:ring-emerald-400/20"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[11px] font-medium text-slate-300">
                Enter
              </span>
            </div>
          </form>
        </div>
      </section>

      {/* Idle State — intentionally NO 00–99 list */}
      {searchState.mode === 'idle' && (
        <section className="rounded-2xl border border-dashed border-white/15 bg-white/[0.03] px-5 py-10 text-center backdrop-blur-md">
          <Sparkles className="mx-auto mb-3 h-6 w-6 text-cyan-300/80" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-200">
            Mulai dengan mengetik angka 2 digit atau nama, lalu tekan Enter.
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Tersimpan {DATASET.length} entri data Erek-Erek siap dicari.
          </p>
        </section>
      )}

      {/* Number Search Result */}
      {searchState.mode === 'number' && (
        <section className="space-y-4">
          {searchState.error && (
            <div className="flex items-center gap-2.5 rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 text-sm text-amber-200 backdrop-blur-md">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{searchState.error}</span>
            </div>
          )}

          {!searchState.error && !searchState.result && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-rose-400/35 bg-rose-500/10 p-5 text-sm text-rose-100 backdrop-blur-md">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  Angka <span className="font-mono">{searchState.query}</span> belum tersedia di data saat ini.
                </p>
                <p className="mt-1 text-xs text-rose-200/80">
                  Data 73–74 dan 84–99 terpotong saat dikirim sebelumnya, jadi belum masuk ke berkas data.
                </p>
              </div>
            </div>
          )}

          {searchState.result && (
            <DetailCard
              entry={searchState.result}
              matchedFields={[]}
              keyword=""
              onSelectRelated={runNumberSearch}
            />
          )}
        </section>
      )}

      {/* Name Search Results */}
      {searchState.mode === 'name' && (
        <section className="space-y-4">
          {searchState.error && (
            <div className="flex items-center gap-2.5 rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 text-sm text-amber-200 backdrop-blur-md">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{searchState.error}</span>
            </div>
          )}

          {!searchState.error && (
            <div className="flex items-center justify-between px-1 text-xs text-slate-300">
              <span>
                Menampilkan <strong className="text-white">{searchState.results.length}</strong> hasil untuk{' '}
                <strong className="text-cyan-300">“{searchState.query}”</strong>
              </span>
            </div>
          )}

          {!searchState.error && searchState.results.length === 0 && (
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-6 text-center text-sm text-slate-300 backdrop-blur-md">
              Tidak ditemukan kecocokan untuk “{searchState.query}”. Coba kata kunci lain lalu tekan Enter.
            </div>
          )}

          <div className="space-y-4">
            {searchState.results.map(({ entry, matchedFields }) => (
              <DetailCard
                key={entry.angka}
                entry={entry}
                matchedFields={matchedFields}
                keyword={searchState.query}
                onSelectRelated={runNumberSearch}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

interface DetailCardProps {
  entry: ErekErekEntry;
  matchedFields: FieldKey[];
  keyword: string;
  onSelectRelated: (num: string) => void;
}

function DetailCard({
  entry,
  matchedFields,
  keyword,
  onSelectRelated,
}: DetailCardProps) {
  const isNameMatch = matchedFields.length > 0;

  return (
    <article className="rounded-2xl border border-white/10 bg-white/[0.05] p-5 backdrop-blur-md sm:p-6">
      <div className="flex flex-col gap-4 border-b border-white/10 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-cyan-400/40 bg-cyan-500/15 font-mono text-2xl font-bold text-cyan-200 tabular-nums">
            {entry.angka}
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold text-white">
              Angka <span className="font-mono text-cyan-300">{entry.angka}</span>
            </h2>
            {isNameMatch && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-400">
                  Cocok di:
                </span>
                {matchedFields.map((key) => {
                  const meta = FIELD_META.find((m) => m.key === key);
                  if (!meta) return null;
                  return (
                    <span
                      key={key}
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {entry.terkait.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-400 mr-1">
              Terkait:
            </span>
            {entry.terkait.map((num, idx) => (
              <button
                key={`${entry.angka}-rel-${num}-${idx}`}
                type="button"
                onClick={() => onSelectRelated(num)}
                className="rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 font-mono text-xs font-semibold text-slate-100 transition hover:border-cyan-400/50 hover:bg-cyan-500/20 hover:text-cyan-100 cursor-pointer"
              >
                {num}
              </button>
            ))}
          </div>
        )}
      </div>

      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        {FIELD_META.map((field) => {
          const value = entry[field.key];
          const matched = matchedFields.includes(field.key);
          const isWide = field.key === 'buku_mimpi' || field.key === 'kode_alam';

          return (
            <div
              key={field.key}
              className={`rounded-xl border p-3.5 transition ${
                isWide ? 'sm:col-span-2' : ''
              } ${
                matched
                  ? field.borderActiveClass
                  : 'border-white/10 bg-[#0B1220]/55'
              }`}
            >
              <dt className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                  {field.label}
                </span>
                {matched && (
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${field.badgeClass}`}
                  >
                    Cocok
                  </span>
                )}
              </dt>
              <dd className="text-sm leading-relaxed text-slate-100">
                {value ? (
                  renderHighlightedText(value, matched ? keyword : '')
                ) : (
                  <span className="italic text-slate-400">
                    Bagian ini belum lengkap (terpotong saat data dikirim).
                  </span>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </article>
  );
}
