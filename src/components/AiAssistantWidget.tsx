import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  Loader2,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { NavSection, ResultsPayload } from '../types';
import { buildSiteContextForAi } from '../utils/aiContextBuilder';

interface AiAssistantWidgetProps {
  payload: ResultsPayload;
  activeNav: NavSection;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

const QUICK_PROMPTS = [
  'Hasil terbaru hari ini apa saja?',
  'Rangkum prediksi 4 pasaran sekarang',
  'Angka paling sering muncul bulan ini?',
  'Bandingkan SDY Pools & SDY Lotto',
];

/**
 * Render teks jawaban AI dengan format bold (**teks**), italic (*teks*), dan inline code (`angka`)
 * secara aman menggunakan React nodes tanpa dangerouslySetInnerHTML.
 */
function renderSafeMessageText(text: string): ReactNode[] {
  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    const parts: ReactNode[] = [];
    const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
    let lastIdx = 0;
    let match: RegExpExecArray | null;
    let partIdx = 0;

    while ((match = tokenRegex.exec(line)) !== null) {
      if (match.index > lastIdx) {
        parts.push(line.slice(lastIdx, match.index));
      }
      const token = match[0];
      if (token.startsWith('**') && token.endsWith('**')) {
        parts.push(
          <strong key={`b-${lineIdx}-${partIdx}`} className="font-semibold text-white">
            {token.slice(2, -2)}
          </strong>
        );
      } else if (token.startsWith('`') && token.endsWith('`')) {
        parts.push(
          <code
            key={`c-${lineIdx}-${partIdx}`}
            className="rounded border border-cyan-400/30 bg-cyan-500/15 px-1 py-0.5 font-mono text-[11px] font-semibold text-cyan-200 tabular-nums"
          >
            {token.slice(1, -1)}
          </code>
        );
      } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
        parts.push(
          <em key={`i-${lineIdx}-${partIdx}`} className="italic text-slate-100">
            {token.slice(1, -1)}
          </em>
        );
      }
      lastIdx = match.index + token.length;
      partIdx += 1;
    }

    if (lastIdx < line.length) {
      parts.push(line.slice(lastIdx));
    }

    return (
      <span key={`l-${lineIdx}`} className="block min-h-[1em]">
        {parts.length > 0 ? parts : '\u00A0'}
      </span>
    );
  });
}

export function AiAssistantWidget({ payload, activeNav }: AiAssistantWidgetProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Konteks live web selalu ikut ter-update otomatis mengikuti data & menu aktif
  const siteContext = useMemo(() => {
    if (!open) return '';
    return buildSiteContextForAi(payload, activeNav);
  }, [open, payload, activeNav]);

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  async function sendMessage(rawText?: string) {
    const trimmed = (rawText ?? input).trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };

    const nextHistory = messages.slice(-8).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setError(null);
    setLoading(true);

    try {
      const resp = await fetch('/api/ai-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: nextHistory,
          siteContext: siteContext || buildSiteContextForAi(payload, activeNav),
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        reply?: string;
        error?: string;
      };

      if (!resp.ok || !data.reply) {
        throw new Error(data.error || `Gagal mendapatkan jawaban AI (HTTP ${resp.status}).`);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.reply as string,
        },
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Terjadi gangguan jaringan saat menghubungi Asisten AI.'
      );
    } finally {
      setLoading(false);
      textareaRef.current?.focus();
    }
  }

  function handleClearChat() {
    setMessages([]);
    setError(null);
  }

  return (
    <>
      {/* Tombol Mengambang Tanya AI */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Buka Asisten AI PANEL1302"
          className="fixed bottom-[68px] right-3 z-40 flex h-10 w-10 items-center justify-center gap-2 rounded-full border border-amber-300/60 bg-gradient-to-r from-[#121D33]/95 via-[#0F2438]/95 to-[#211C12]/95 text-xs font-bold text-white shadow-[0_6px_22px_rgba(245,197,66,0.25)] backdrop-blur-md transition-all duration-200 hover:scale-[1.04] hover:border-cyan-300/75 active:scale-95 cursor-pointer sm:bottom-20 sm:right-4 sm:h-auto sm:w-auto sm:px-3.5 sm:py-2.5 md:bottom-5 md:right-5"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-amber-300/30 to-cyan-300/30 border border-amber-200/45">
            <Sparkles className="h-3.5 w-3.5 text-amber-200" aria-hidden="true" />
          </span>
          <span className="hidden sm:inline tracking-wide">Tanya AI</span>
        </button>
      )}

      {/* Panel Chat Asisten AI */}
      {open && (
        <div
          role="dialog"
          aria-label="Asisten AI PANEL1302"
          className="fixed bottom-16 right-3 left-3 z-40 flex h-[70vh] max-h-[540px] flex-col overflow-hidden rounded-2xl border border-cyan-400/40 bg-[#080F1C]/95 shadow-[0_16px_48px_rgba(0,0,0,0.65)] backdrop-blur-xl sm:left-auto sm:right-5 sm:bottom-5 sm:w-[400px]"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-cyan-400/20 bg-gradient-to-r from-cyan-500/12 via-transparent to-amber-500/10 px-4 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cyan-400/40 bg-cyan-500/15">
                <Sparkles className="h-4 w-4 text-cyan-200" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold text-white">
                  Asisten AI PANEL<span className="text-amber-400">1302</span>
                </h2>
                <p className="truncate text-[10px] text-cyan-300/85">
                  Otomatis baca data live &amp; semua menu web
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearChat}
                  title="Hapus riwayat chat"
                  aria-label="Hapus riwayat chat"
                  className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Tutup Asisten AI"
                className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
            {messages.length === 0 && (
              <div className="space-y-3 py-2">
                <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3 text-xs leading-relaxed text-slate-300">
                  Halo! Saya bisa membaca seluruh histori lengkap{' '}
                  <strong className="text-cyan-200">Panel Data</strong>, akumulasi bulanan{' '}
                  <strong className="text-cyan-200">Gaskan</strong>, analitik 2D/ekor/digit, serta 5 logika{' '}
                  <strong className="text-amber-200">Predix</strong> (4 pasaran · 2D/3D/4D).
                  Mau tanya apa sekarang?
                </div>
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-0.5">
                    Pertanyaan Cepat
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void sendMessage(prompt)}
                        className="rounded-lg border border-cyan-400/25 bg-cyan-500/[0.08] px-2.5 py-1.5 text-left text-[11px] font-medium text-cyan-100 transition-colors hover:border-cyan-400/50 hover:bg-cyan-500/20 cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed break-words ${
                    msg.role === 'user'
                      ? 'rounded-br-sm border border-cyan-400/40 bg-gradient-to-br from-cyan-500/25 to-sky-500/15 text-white'
                      : 'rounded-bl-sm border border-white/10 bg-[#0D1626]/90 text-slate-200'
                  }`}
                >
                  {msg.role === 'assistant'
                    ? renderSafeMessageText(msg.text)
                    : msg.text}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-white/10 bg-[#0D1626]/90 px-3.5 py-2.5 text-xs text-cyan-200">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Membaca data &amp; menyiapkan jawaban...
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-400/40 bg-rose-950/70 px-3 py-2 text-[11px] leading-snug text-rose-100"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="border-t border-white/10 bg-[#060B14]/95 p-3"
          >
            <div className="flex items-end gap-2">
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder="Tanya hasil, kuota, atau prediksi..."
                className="max-h-24 min-h-[38px] flex-1 resize-none rounded-xl border border-white/15 bg-[#0D1626] px-3 py-2 text-xs text-white placeholder-slate-400 focus:border-cyan-400/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Kirim pertanyaan"
                className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl border border-cyan-400/50 bg-gradient-to-br from-cyan-500/30 to-amber-500/20 text-white transition-colors hover:from-cyan-500/45 hover:to-amber-500/30 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
