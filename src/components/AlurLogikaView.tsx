import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calculator,
  CheckCircle2,
  Flame,
  Info,
  Layers,
  ShieldCheck,
  Sigma,
} from 'lucide-react';
import { PREDIX_ENGINES } from '../engines/logicRegistry';
import type { PredixFormulaDoc, PredixLogicEngine } from '../engines/types';

function getAccentStyles(accent: PredixFormulaDoc['accent']) {
  if (accent === 'orange') {
    return {
      tabActive: 'border-red-400/60 bg-red-500/20 text-white',
      badge: 'border-orange-400/40 bg-orange-500/15 text-orange-200',
      stepNum: 'border-orange-400/45 bg-orange-500/20 text-orange-100',
      formulaBorder: 'border-orange-400/25',
      exprText: 'text-orange-200',
      icon: Flame,
      iconColor: 'text-orange-300',
    };
  }
  if (accent === 'indigo') {
    return {
      tabActive: 'border-indigo-400/60 bg-indigo-500/25 text-white',
      badge: 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200',
      stepNum: 'border-indigo-400/45 bg-indigo-500/20 text-indigo-100',
      formulaBorder: 'border-indigo-400/25',
      exprText: 'text-indigo-200',
      icon: Calculator,
      iconColor: 'text-indigo-300',
    };
  }
  if (accent === 'cyan') {
    return {
      tabActive: 'border-cyan-400/60 bg-cyan-500/20 text-white',
      badge: 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200',
      stepNum: 'border-cyan-400/45 bg-cyan-500/20 text-cyan-100',
      formulaBorder: 'border-cyan-400/25',
      exprText: 'text-cyan-200',
      icon: Layers,
      iconColor: 'text-cyan-300',
    };
  }
  if (accent === 'amber') {
    return {
      tabActive: 'border-amber-400/60 bg-amber-500/20 text-white',
      badge: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
      stepNum: 'border-amber-400/45 bg-amber-500/20 text-amber-100',
      formulaBorder: 'border-amber-400/25',
      exprText: 'text-amber-200',
      icon: Layers,
      iconColor: 'text-amber-300',
    };
  }
  return {
    tabActive: 'border-cyan-400/60 bg-cyan-500/20 text-white',
    badge: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
    stepNum: 'border-emerald-400/45 bg-emerald-500/20 text-emerald-100',
    formulaBorder: 'border-emerald-400/25',
    exprText: 'text-emerald-200',
    icon: ShieldCheck,
    iconColor: 'text-emerald-300',
  };
}

function getEngineDoc(engine: PredixLogicEngine): PredixFormulaDoc {
  if (engine.formulaDoc) return engine.formulaDoc;
  return {
    tagline: engine.description,
    accent: 'cyan',
    dataFlow: 'Otomatis mengikuti sumber data aktif di Tabel303 Sync',
    steps: [
      {
        title: 'Terdaftar Otomatis di Registry',
        detail:
          'Logika ini baru didaftarkan di src/engines/logicRegistry.ts. Tambahkan properti formulaDoc pada definisi engine agar rincian alur dan rumus tampil lengkap di sini.',
      },
    ],
    formulas: [
      {
        label: 'Penyimpanan Riwayat',
        expression: engine.storageKey,
        explanation: 'Snapshot hasil disimpan terpisah per engine di localStorage perangkat.',
      },
    ],
    tieBreakers: ['Mengikuti urutan deterministik yang didefinisikan pada modul engine.'],
    notes: ['Tidak menggunakan randomisasi atau tombol generate.'],
  };
}

export function AlurLogikaView() {
  const [activeId, setActiveId] = useState<string>(PREDIX_ENGINES[0]?.id ?? '');

  const activeEngine = useMemo(
    () => PREDIX_ENGINES.find((e) => e.id === activeId) ?? PREDIX_ENGINES[0],
    [activeId]
  );

  if (!activeEngine) {
    return (
      <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-8 text-center text-sm text-slate-300">
        Belum ada logika yang terdaftar di Predix.
      </div>
    );
  }

  const doc = getEngineDoc(activeEngine);
  const style = getAccentStyles(doc.accent);
  const EngineIcon = style.icon;

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-700/60 bg-[#080F1E] text-slate-100 shadow-xl">
      {/* Subtle Ambient Glass Background matching Predix */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-cyan-500/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 top-1/3 h-80 w-80 rounded-full bg-indigo-500/12 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-1/3 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl"
      />

      <div className="relative z-10 p-4 sm:p-6 space-y-5">
        {/* Header */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <BookOpen className="h-5 w-5 text-cyan-300" aria-hidden="true" />
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                Alur Logika
              </h1>
              <span className="rounded-md border border-cyan-400/30 bg-cyan-500/15 px-2 py-0.5 text-[11px] font-medium text-cyan-200">
                Sinkron Otomatis ({PREDIX_ENGINES.length} Logika)
              </span>
            </div>
            <p className="mt-1 text-xs sm:text-sm text-slate-300">
              Penjelasan alur kerja dan rumus matematis dari setiap logika yang terdaftar di menu Predix. Logika baru yang ditambahkan ke Predix otomatis muncul di sini.
            </p>
          </div>
        </div>

        {/* Dynamic Sub-Menu Tabs (Auto-synced from PREDIX_ENGINES) */}
        <div
          role="tablist"
          aria-label="Pilih dokumentasi logika Predix"
          className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3"
        >
          {PREDIX_ENGINES.map((engine) => {
            const engDoc = getEngineDoc(engine);
            const engStyle = getAccentStyles(engDoc.accent);
            const Icon = engStyle.icon;
            const active = engine.id === activeEngine.id;
            return (
              <button
                key={engine.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveId(engine.id)}
                className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? `${engStyle.tabActive} shadow-sm`
                    : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${engStyle.iconColor}`} aria-hidden="true" />
                <span>{engine.name}</span>
              </button>
            );
          })}
        </div>

        {/* Ringkasan Logika Aktif */}
        <section className="rounded-xl border border-white/10 bg-white/[0.05] p-4 sm:p-5 backdrop-blur-md space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <EngineIcon className={`h-5 w-5 ${style.iconColor}`} aria-hidden="true" />
              <h2 className="text-lg font-bold text-white">{activeEngine.name}</h2>
            </div>
            <span className={`rounded-md border px-2.5 py-1 text-[11px] font-medium ${style.badge}`}>
              localStorage: {activeEngine.storageKey}
            </span>
          </div>
          <p className="text-sm leading-relaxed text-slate-100">{doc.tagline}</p>
          <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-[#0F172A]/80 px-3 py-2 text-xs text-slate-200">
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
            <span className="font-medium text-slate-300">Alur Data:</span>
            <span className="text-white">{doc.dataFlow}</span>
          </div>
        </section>

        {/* Langkah-Langkah Alur & Rumus Matematis */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Alur Langkah */}
          <section className="rounded-xl border border-white/10 bg-white/[0.05] p-4 sm:p-5 backdrop-blur-md space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Layers className="h-4 w-4 text-cyan-300" aria-hidden="true" />
              Alur Kerja Langkah demi Langkah
            </h3>

            <ol className="space-y-3">
              {doc.steps.map((step, idx) => (
                <li
                  key={step.title}
                  className="flex items-start gap-3 rounded-lg border border-white/10 bg-white/[0.03] p-3"
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs font-bold tabular-nums ${style.stepNum}`}
                  >
                    {idx + 1}
                  </span>
                  <div className="space-y-0.5">
                    <h4 className="text-xs sm:text-sm font-semibold text-white">
                      {step.title}
                    </h4>
                    <p className="text-xs leading-relaxed text-slate-300">
                      {step.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          {/* Rumus Matematis */}
          <section className="rounded-xl border border-white/10 bg-white/[0.05] p-4 sm:p-5 backdrop-blur-md space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Sigma className="h-4 w-4 text-cyan-300" aria-hidden="true" />
              Rumus Matematis Inti
            </h3>

            <div className="space-y-3">
              {doc.formulas.map((f) => (
                <div
                  key={f.label}
                  className={`rounded-lg border ${style.formulaBorder} bg-[#0F172A]/85 p-3 space-y-1.5`}
                >
                  <div className="text-xs font-semibold text-slate-200">{f.label}</div>
                  <div className={`overflow-x-auto font-mono text-xs sm:text-[13px] font-semibold ${style.exprText}`}>
                    {f.expression}
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-300">
                    {f.explanation}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Aturan Tie-Breaker & Catatan */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="rounded-xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-md space-y-2.5">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-300" aria-hidden="true" />
              Aturan Penentu Seri (Tie-Breaker Deterministik)
            </h3>
            <ul className="space-y-1.5 text-xs leading-relaxed text-slate-300 list-disc pl-4">
              {doc.tieBreakers.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </section>

          <section className="rounded-xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-md space-y-2.5">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Info className="h-4 w-4 text-sky-300" aria-hidden="true" />
              Catatan Penting
            </h3>
            <ul className="space-y-1.5 text-xs leading-relaxed text-slate-300 list-disc pl-4">
              {doc.notes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
