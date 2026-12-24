import { GoogleGenAI } from '@google/genai';

export interface ChatTurnMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface AiChatRequestBody {
  message: string;
  history?: ChatTurnMessage[];
  siteContext?: string;
}

const SYSTEM_INSTRUCTION_BASE = [
  'Kamu adalah Asisten AI resmi di dalam aplikasi web PANEL1302 (Tabel303 Sync).',
  'Tugas utamamu adalah menjawab pertanyaan pengguna dalam Bahasa Indonesia yang santai, jelas, ringkas, dan akurat berdasarkan data live website yang diberikan di blok KONTEKS_WEB.',
  'Aturan ketat:',
  '1. Selalu rujuk angka, tanggal, jam rilis WIB, status kuota Gaskan, dan hasil prediksi Predix (2D/3D/4D) persis sesuai KONTEKS_WEB.',
  '2. Jika suatu angka, tanggal, atau informasi tidak ada di KONTEKS_WEB, katakan jujur bahwa data tersebut belum tersedia — jangan mengarang angka.',
  '3. Jawab langsung, padat, dan rapi (poin singkat, bold seperlunya, tanpa tabel markdown rumit agar cepat dibaca di HP).',
  '4. Saat pengguna bertanya soal kepastian keluaran angka, jelaskan singkat bahwa prediksi bersifat analisis statistik/probabilitas dari riwayat data.',
  '5. Kamu juga boleh menjelaskan cara pakai menu Panel Data, Gaskan, Predix (3 logika: Hedge, Crowd, Lowest Payout), Racik, Erek-Erek, dan sinkronisasi live /api/live-results.',
].join('\n');

export function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY belum terpasang di server. Silakan cek pengaturan Secrets / environment variable.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function runAiChat(body: AiChatRequestBody): Promise<string> {
  const userMessage = (body.message ?? '').trim();
  if (!userMessage) {
    throw new Error('Pesan pertanyaan tidak boleh kosong.');
  }
  if (userMessage.length > 2000) {
    throw new Error('Pesan terlalu panjang (maksimal 2.000 karakter).');
  }

  const ai = createGeminiClient();
  const contextText = (body.siteContext ?? '').trim().slice(0, 24000);
  const systemInstruction = contextText
    ? `${SYSTEM_INSTRUCTION_BASE}\n\n=== KONTEKS_WEB (DATA LIVE SAAT INI) ===\n${contextText}`
    : SYSTEM_INSTRUCTION_BASE;

  // Bangun riwayat percakapan stateless (maks 6 pesan terakhir agar respons cepat)
  const history = Array.isArray(body.history) ? body.history.slice(-6) : [];
  const inputSteps: Array<
    | { type: 'user_input'; content: Array<{ type: 'text'; text: string }> }
    | { type: 'model_output'; content: Array<{ type: 'text'; text: string }> }
  > = [];

  for (const turn of history) {
    const clean = (turn.text ?? '').trim().slice(0, 1000);
    if (!clean) continue;
    if (turn.role === 'user') {
      inputSteps.push({
        type: 'user_input',
        content: [{ type: 'text', text: clean }],
      });
    } else if (turn.role === 'assistant') {
      inputSteps.push({
        type: 'model_output',
        content: [{ type: 'text', text: clean }],
      });
    }
  }

  inputSteps.push({
    type: 'user_input',
    content: [{ type: 'text', text: userMessage }],
  });

  const interaction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    input: inputSteps.length === 1 ? userMessage : inputSteps,
    system_instruction: systemInstruction,
    generation_config: {
      thinking_level: 'minimal',
    },
    store: false,
  });

  const reply = interaction.output_text?.trim();
  if (!reply) {
    throw new Error('AI tidak mengembalikan jawaban. Silakan coba ulangi pertanyaan.');
  }
  return reply;
}

export function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/GEMINI_API_KEY belum terpasang/i.test(raw)) {
    return { status: 500, message: raw };
  }
  if (/403|PERMISSION_DENIED|API_KEY_INVALID/i.test(raw)) {
    return {
      status: 403,
      message:
        'Akses API Gemini ditolak. Periksa API key di panel Settings > Secrets (atau environment server).',
    };
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(raw)) {
    return {
      status: 429,
      message:
        'Kuota API Gemini sedang penuh (429). Tunggu sebentar lalu coba lagi.',
    };
  }
  return {
    status: 502,
    message: raw || 'Terjadi gangguan saat menghubungi layanan AI.',
  };
}
