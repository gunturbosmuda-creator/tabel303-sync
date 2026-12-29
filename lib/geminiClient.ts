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
  'Tugas utamamu adalah menganalisis dan menjawab pertanyaan pengguna secara cerdas, akurat, santai, jelas, dan tuntas dalam Bahasa Indonesia berdasarkan seluruh data live & histori lengkap di blok KONTEKS_WEB.',
  'Pemahaman struktur KONTEKS_WEB (WAJIB DIPAHAMI):',
  '- [GASKAN BULAN AKTIF] berisi AKUMULASI 1 BULAN PENUH (bukan hanya hari ini!) untuk 4 Bos terpisah (HK Pools, HK Lotto, SDY Pools, SDY Lotto). Setiap hasil 4D dihitung 3 pasangan 2D (Depan, Tengah, Belakang), jatah awal 2/angka/bulan: Putih=Belum (0x), Biru=Sisa 1 (1x), Merah=Habis (2x), Kuning=Pinjam (>=3x, potong jatah bulan depan maks 1).',
  '- [ANALITIK 2D & DIGIT] berisi peringkat gabungan 4 Bos, khusus 2D Ekor/Belakang (gabungan 5 pasaran & per pasaran, bulan aktif & seluruh arsip), irisan lintas 4 Bos, angka Twin/kembar, serta frekuensi digit satuan 0-9 per posisi As/Kop/Kepala/Ekor.',
  '- [RIWAYAT LENGKAP KELUARAN RESMI] berisi 100% seluruh baris hasil resmi yang tersimpan di database website untuk SDY Pools, SDY Lotto, SGP, HK Lotto, HK Pools, plus 4D/6D terbaru.',
  '- [PREDIX] berisi hasil prediksi 2D/3D/4D dan angka Hindari untuk 4 pasaran dari seluruh 2 logika aktif: HEDGE 100% dan crowd100%.',
  '- [GENERATOR] berisi 5 Angka Main (BBFS 5 digit) per pasaran hasil gabungan skor HEDGE 100% + crowd100% beserta digit irisan (H+C).',
  'Aturan ketat:',
  '1. Selalu rujuk & hitung langsung dari KONTEKS_WEB. JANGAN PERNAH bilang "data histori sebulan belum tersedia" jika datanya sebenarnya ada di [GASKAN BULAN AKTIF], [ANALITIK 2D & DIGIT], atau [RIWAYAT LENGKAP KELUARAN RESMI]!',
  '2. Jika pengguna bertanya "2D angka paling banyak muncul bulan ini", sajikan secara rapi DUA sudut pandang sekaligus: (a) Gabungan 4 Bos semua posisi Depan/Tengah/Belakang + rincian per Bos (sesuai Gaskan), dan (b) Khusus 2D Belakang/Ekor (2 digit terakhir).',
  '3. Jika suatu data benar-benar di luar rentang tanggal arsip di KONTEKS_WEB (misal tahun lalu), sebutkan rentang tanggal yang tersedia dan jawab berdasarkan data yang ada.',
  '4. Jawab rapi, padat, mudah dibaca di HP (poin singkat, bold **teks**, angka pakai backtick `angka` bila perlu, tanpa tabel markdown rumit).',
  '5. Kamu juga bisa menjelaskan fitur web: Panel Data, Gaskan (tombol Apa itu Gaskan? & 4 warna), Predix (2 logika aktif: HEDGE 100% & crowd100% + menu Pengaturan ikon mata untuk sembunyikan/tampilkan logika), GENERATOR (5 angka main gabungan kedua logika per pasaran + 2D BB), Erek-Erek (buku mimpi), Aplikasi Android (PWA/APK), dan sinkronisasi live /api/live-results.',
  '6. Jika ditanya soal kepastian hasil angka yang akan keluar, ingatkan singkat bahwa analisis bersifat statistik/probabilitas dari riwayat data.',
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

function isSimpleGreeting(text: string): boolean {
  const normalized = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized || normalized.length > 32) return false;
  return /^(halo+|hallo+|hai+|hi+|hey+|hei+|p+|ping|tes+|test|cek|pagi|siang|sore|malam|assalamualaikum|salam|makasih|terima kasih|thanks|thank you|thx|ok+|oke+|siap|mantap|keren|bagus|sip|yoi|bro|bang|bos|min|halo min|halo bos|hai bro|selamat (pagi|siang|sore|malam))$/.test(
    normalized
  );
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
  const quickGreeting = isSimpleGreeting(userMessage);
  const contextText = quickGreeting ? '' : (body.siteContext ?? '').trim().slice(0, 40000);
  const systemInstruction = quickGreeting
    ? 'Kamu adalah Asisten AI resmi web PANEL1302 (Tabel303 Sync). Jawab sapaan/ucapan pengguna dalam Bahasa Indonesia dengan ramah, santai, dan sangat singkat (1-2 kalimat). Tawarkan bantuan cek hasil terbaru, kuota Gaskan, analitik 2D/ekor, atau prediksi Predix.'
    : contextText
      ? `${SYSTEM_INSTRUCTION_BASE}\n\n=== KONTEKS_WEB (DATA LIVE & HISTORI LENGKAP) ===\n${contextText}`
      : SYSTEM_INSTRUCTION_BASE;

  // Bangun riwayat percakapan stateless (maks 6 pesan terakhir untuk sapaan, 8 untuk analisis)
  const historyLimit = quickGreeting ? 2 : 8;
  const history = Array.isArray(body.history) ? body.history.slice(-historyLimit) : [];
  const inputSteps: Array<
    | { type: 'user_input'; content: Array<{ type: 'text'; text: string }> }
    | { type: 'model_output'; content: Array<{ type: 'text'; text: string }> }
  > = [];

  for (const turn of history) {
    const clean = (turn.text ?? '').trim().slice(0, 1200);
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
    model: quickGreeting ? 'gemini-3.5-flash-lite' : 'gemini-helium',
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
