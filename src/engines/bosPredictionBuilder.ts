import type { CrowdResult } from './crowdEngine';
import type { HedgeResult } from './hedgeEngine';
import type { LowestPayoutResult } from './lowestPayoutEngine';
import type {
  PredixBosInput,
  PredixBosKey,
  PredixConfig,
  PredixDataset,
} from './types';

export type PredixMarketKey = PredixBosKey | 'sdy_lotto';
export type PredixMarketAccent = 'cyan' | 'sky' | 'indigo' | 'amber' | 'emerald';

export interface BosScheduleMeta {
  key: PredixBosKey;
  title: string;
  drawHour: number;
  drawMinute: number;
  drawTimeLabel: string;
  windowLabel: string;
  accent: 'cyan' | 'amber' | 'emerald';
}

export interface PredixMarketScheduleMeta {
  key: PredixMarketKey;
  title: string;
  tabLabel: string;
  drawHour: number;
  drawMinute: number;
  drawTimeLabel: string;
  windowLabel: string;
  accent: PredixMarketAccent;
}

export const BOS_SCHEDULES: BosScheduleMeta[] = [
  {
    key: 'sdy',
    title: 'Bos SDY Pools',
    drawHour: 13,
    drawMinute: 50,
    drawTimeLabel: '13.50 WIB',
    windowLabel: '13.50 – 15.05 WIB',
    accent: 'cyan',
  },
  {
    key: 'lotto',
    title: 'Bos HK Lotto',
    drawHour: 23,
    drawMinute: 0,
    drawTimeLabel: '23.00 WIB',
    windowLabel: '22.55 – 00.10 WIB',
    accent: 'amber',
  },
  {
    key: 'pools',
    title: 'Bos HK Pools',
    drawHour: 23,
    drawMinute: 0,
    drawTimeLabel: '23.00 WIB',
    windowLabel: '22.55 – 00.10 WIB',
    accent: 'emerald',
  },
];

export const PREDIX_MARKET_SCHEDULES: PredixMarketScheduleMeta[] = [
  {
    key: 'sdy',
    title: 'Bos SDY Pools',
    tabLabel: 'SDY POOLS',
    drawHour: 13,
    drawMinute: 50,
    drawTimeLabel: '13.50 WIB',
    windowLabel: '13.50 – 15.05 WIB',
    accent: 'cyan',
  },
  {
    key: 'sdy_lotto',
    title: 'SDY Lotto',
    tabLabel: 'SDY LOTTO',
    drawHour: 13,
    drawMinute: 50,
    drawTimeLabel: '13.50 WIB',
    windowLabel: '13.50 – 15.05 WIB',
    accent: 'sky',
  },
  {
    key: 'lotto',
    title: 'Bos HK Lotto',
    tabLabel: 'HK LOTTO',
    drawHour: 23,
    drawMinute: 0,
    drawTimeLabel: '23.00 WIB',
    windowLabel: '22.55 – 00.10 WIB',
    accent: 'amber',
  },
  {
    key: 'pools',
    title: 'Bos HK Pools',
    tabLabel: 'HK POOLS',
    drawHour: 23,
    drawMinute: 0,
    drawTimeLabel: '23.00 WIB',
    windowLabel: '22.55 – 00.10 WIB',
    accent: 'emerald',
  },
];

export interface PredixMarketSummary {
  key: PredixMarketKey;
  tabLabel: string;
  name: string;
  periodLabel: string;
  firstDate: string | null;
  lastDate: string | null;
  drawCount: number;
  counts: {
    belum: number;
    sisa: number;
    habis: number;
    pinjam: number;
  };
  palingBanyak: Array<{ number: string; count: number }>;
  sedikit: string[];
  belum: string[];
  latestDrawDate: string | null;
  latestDrawRaw: string | null;
  isPartial: boolean;
}

export interface BosPredictionCardData {
  key: PredixMarketKey;
  tabLabel: string;
  title: string;
  accent: PredixMarketAccent;
  logicId: string;
  logicName: string;
  targetDate: string; // DD-MM-YYYY
  targetDateLong: string; // e.g. "Kamis, 24 Des 2026"
  drawTimeLabel: string;
  windowLabel: string;
  status: 'upcoming' | 'window' | 'next_day';
  statusLabel: string;
  countdownLabel: string;
  latestDrawDate: string | null;
  latestDrawRaw: string | null;
  headlineLabel: string;
  headlineValue: string; // main display value (e.g. "03-41 · 52-89" or 4D "0931")
  pairs: Array<{ tag: string; value: string; tone: 'emerald' | 'amber' | 'rose' | 'cyan' | 'indigo' }>;
  primaryNumbers: string[];
  pred3D: string[];
  pred4D: string[];
  secondaryLabel: string;
  secondaryNumbers: string[];
  note: string;
  copyText: string;
}

const DAY_NAMES_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getWibNowParts(nowMs: number = Date.now()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  clockLabel: string;
  todayDmy: string;
} {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(new Date(nowMs));
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? '0');

  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = get('hour') % 24;
  const minute = get('minute');
  const second = get('second');

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    clockLabel: `${pad2(hour)}.${pad2(minute)}.${pad2(second)} WIB`,
    todayDmy: `${pad2(day)}-${pad2(month)}-${year}`,
  };
}

export function getCurrentWibClockLabel(nowMs: number = Date.now()): string {
  return getWibNowParts(nowMs).clockLabel;
}

function parseDmy(raw?: string | null): { y: number; m: number; d: number } | null {
  if (!raw) return null;
  const match = raw.trim().match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (!match) return null;
  return { d: Number(match[1]), m: Number(match[2]), y: Number(match[3]) };
}

function formatDateLongId(y: number, m: number, d: number): string {
  const utc = new Date(Date.UTC(y, m - 1, d));
  const dayName = DAY_NAMES_ID[utc.getUTCDay()] ?? '';
  const monthName = MONTH_SHORT_ID[m - 1] ?? String(m);
  return `${dayName}, ${pad2(d)} ${monthName} ${y}`;
}

function addDays(y: number, m: number, d: number, delta: number): { y: number; m: number; d: number } {
  const utc = new Date(Date.UTC(y, m - 1, d + delta));
  return {
    y: utc.getUTCFullYear(),
    m: utc.getUTCMonth() + 1,
    d: utc.getUTCDate(),
  };
}

function resolveScheduleInfo(
  meta: Pick<PredixMarketScheduleMeta, 'drawHour' | 'drawMinute'>,
  latestDrawDate: string | null | undefined,
  nowMs: number
): {
  targetDate: string;
  targetDateLong: string;
  status: 'upcoming' | 'window' | 'next_day';
  statusLabel: string;
  countdownLabel: string;
} {
  const now = getWibNowParts(nowMs);
  const lastParsed = parseDmy(latestDrawDate);
  const hasTodayResult =
    lastParsed !== null &&
    lastParsed.y === now.year &&
    lastParsed.m === now.month &&
    lastParsed.d === now.day;

  const nowTotalMin = now.hour * 60 + now.minute;
  const drawTotalMin = meta.drawHour * 60 + meta.drawMinute;

  let target = { y: now.year, m: now.month, d: now.day };
  let status: 'upcoming' | 'window' | 'next_day' = 'upcoming';
  let statusLabel = 'Menunggu Keluaran';
  let minutesDiff = drawTotalMin - nowTotalMin;

  if (hasTodayResult) {
    target = addDays(now.year, now.month, now.day, 1);
    status = 'next_day';
    statusLabel = 'Target Besok';
    minutesDiff = 24 * 60 - nowTotalMin + drawTotalMin;
  } else if (nowTotalMin >= drawTotalMin - 5 && nowTotalMin <= drawTotalMin + 75) {
    status = 'window';
    statusLabel = 'Jendela Rilis';
    minutesDiff = Math.max(0, drawTotalMin - nowTotalMin);
  } else if (nowTotalMin > drawTotalMin + 75) {
    // Lewat jam rilis namun data belum tercatat
    status = 'window';
    statusLabel = 'Menunggu Update';
    minutesDiff = 0;
  }

  let countdownLabel = 'Sedang berlangsung';
  if (minutesDiff > 0) {
    const hrs = Math.floor(minutesDiff / 60);
    const mins = minutesDiff % 60;
    countdownLabel = hrs > 0 ? `${hrs}j ${mins}m lagi` : `${mins}m lagi`;
  } else if (status === 'window') {
    countdownLabel = 'Cek hasil terbaru';
  }

  return {
    targetDate: `${pad2(target.d)}-${pad2(target.m)}-${target.y}`,
    targetDateLong: formatDateLongId(target.y, target.m, target.d),
    status,
    statusLabel,
    countdownLabel,
  };
}

function hashBosSeed(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

function mixRank(seed: number, num: string): number {
  let x = seed ^ (parseInt(num, 10) + 1) * 0x9e3779b1;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

function buildDistinctPairs(
  firstPool: string[],
  secondPool: string[],
  count: number,
  tagPrefix: string,
  tone: 'emerald' | 'amber' | 'rose' | 'cyan' | 'indigo'
): Array<{ tag: string; value: string; tone: 'emerald' | 'amber' | 'rose' | 'cyan' | 'indigo' }> {
  const used = new Set<string>();
  const out: Array<{
    tag: string;
    value: string;
    tone: 'emerald' | 'amber' | 'rose' | 'cyan' | 'indigo';
  }> = [];

  for (let i = 0; i < firstPool.length && out.length < count; i += 1) {
    const a = firstPool[i];
    if (used.has(a)) continue;
    const b =
      secondPool.find((x) => !used.has(x) && x !== a && x[0] !== a[0]) ??
      secondPool.find((x) => !used.has(x) && x !== a);
    if (!b) break;
    used.add(a);
    used.add(b);
    out.push({ tag: `${tagPrefix}${out.length + 1}`, value: `${a}-${b}`, tone });
  }
  return out;
}

/**
 * Menghasilkan kandidat 3D (4 angka, /^\d{3}$/) dan 4D (3 angka, /^\d{4}$/)
 * secara 100% deterministik dari pool 2D aktif masing-masing Bos + seed harian.
 * Menghindari pengulangan persis hasil 4D / 3D terakhir.
 */
function build3DAnd4D(params: {
  primaryPool: string[];
  extraPool: string[];
  seed: number;
  latestDrawRaw?: string | null;
}): { pred3D: string[]; pred4D: string[] } {
  const { primaryPool, extraPool, seed, latestDrawRaw } = params;
  const avoid4D = latestDrawRaw ? latestDrawRaw.replace(/\D/g, '').slice(-4) : '';
  const avoid3D = latestDrawRaw ? latestDrawRaw.replace(/\D/g, '').slice(-3) : '';

  const mergedSet = new Set<string>();
  const combined: string[] = [];
  for (const raw of [...primaryPool, ...extraPool]) {
    const clean = raw.replace(/\D/g, '').padStart(2, '0').slice(-2);
    if (!mergedSet.has(clean)) {
      mergedSet.add(clean);
      combined.push(clean);
    }
  }
  // Jaga agar pool selalu cukup meski data awal bulan masih tipis
  if (combined.length < 8) {
    const fallback = Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0')).sort(
      (a, b) => mixRank(seed ^ 0x51a9, a) - mixRank(seed ^ 0x51a9, b)
    );
    for (const num of fallback) {
      if (!mergedSet.has(num)) {
        mergedSet.add(num);
        combined.push(num);
      }
      if (combined.length >= 16) break;
    }
  }

  const backPool = combined.slice(0, Math.min(8, combined.length));
  const frontPool = combined
    .slice()
    .sort((a, b) => mixRank(seed ^ 0x3c6ef372, a) - mixRank(seed ^ 0x3c6ef372, b));

  const pred4D: string[] = [];
  const used4D = new Set<string>();
  for (let i = 0; i < backPool.length && pred4D.length < 3; i += 1) {
    const back = backPool[i];
    const front =
      frontPool.find(
        (f) => f !== back && !used4D.has(`${f}${back}`) && `${f}${back}` !== avoid4D
      ) ??
      frontPool.find((f) => !used4D.has(`${f}${back}`) && `${f}${back}` !== avoid4D);
    if (!front) continue;
    const code = `${front}${back}`;
    used4D.add(code);
    pred4D.push(code);
  }

  const pred3D: string[] = [];
  const used3D = new Set<string>();
  // 3 kandidat utama dari 3 digit belakang (KOP + KEPALA + EKOR) kandidat 4D
  for (const code4 of pred4D) {
    const code3 = code4.slice(-3);
    if (code3 !== avoid3D && !used3D.has(code3)) {
      used3D.add(code3);
      pred3D.push(code3);
    }
  }
  // Lengkapi hingga 4 kandidat 3D unik dari kombinasi digit KOP + tail2D utama
  for (let i = 0; i < combined.length && pred3D.length < 4; i += 1) {
    const tail = backPool[i % backPool.length];
    const kop = String((mixRank(seed ^ 0x9e37, `${i}${tail}`) % 10));
    const code3 = `${kop}${tail}`;
    if (code3 !== avoid3D && !used3D.has(code3)) {
      used3D.add(code3);
      pred3D.push(code3);
    }
  }

  return { pred3D, pred4D };
}

function resolvePredixMarketInput(
  dataset: PredixDataset,
  key: PredixMarketKey
): Omit<PredixBosInput, 'id'> {
  // Tiga Bos utama tetap menggunakan dataset.bos asli tanpa perubahan apa pun.
  if (key === 'sdy' || key === 'lotto' || key === 'pools') {
    return dataset.bos[key];
  }

  const snap = dataset.funnySources?.[key];
  if (!snap || !snap.available) {
    return {
      name: 'SDY Lotto',
      periodLabel: dataset.monthLabel,
      firstDate: null,
      lastDate: null,
      drawCount: 0,
      counts: { belum: 0, sisa: 0, habis: 0, pinjam: 0 },
      sedikit: [],
      palingBanyak: [],
      belum: [],
      latestDrawDate: null,
      latestDrawRaw: null,
      latestPairs: [],
      recentPairs: [],
      isPartial: true,
      partialNotes: ['Data pasaran SDY Lotto belum tersedia pada dataset ini.'],
    };
  }

  const sedikitFallback = Object.entries(snap.quotas)
    .filter(([, color]) => color === 'biru')
    .map(([num]) => num)
    .sort((a, b) => a.localeCompare(b));

  return {
    name: snap.label,
    periodLabel: snap.periodLabel || dataset.monthLabel,
    firstDate: snap.firstDate,
    lastDate: snap.lastDate,
    drawCount: snap.drawCount,
    counts: {
      belum: snap.counts.putih,
      sisa: snap.counts.biru,
      habis: snap.counts.merah,
      pinjam: snap.counts.kuning,
    },
    sedikit: snap.sedikit && snap.sedikit.length > 0 ? snap.sedikit : sedikitFallback,
    palingBanyak: snap.hotSpots,
    belum: snap.belum,
    latestDrawDate: snap.latestDrawDate ?? snap.lastDate,
    latestDrawRaw: snap.latestDrawRaw ?? null,
    latestPairs: snap.latestPairs ?? [],
    recentPairs: snap.latestPairs ?? [],
    isPartial: snap.drawCount < 5,
    partialNotes:
      snap.drawCount < 5
        ? [`Baru ada ${snap.drawCount} hari keluaran pada ${snap.periodLabel}.`]
        : [],
  };
}

export function getPredixMarketSummaries(dataset: PredixDataset): PredixMarketSummary[] {
  return PREDIX_MARKET_SCHEDULES.map((meta) => {
    const input = resolvePredixMarketInput(dataset, meta.key);
    return {
      key: meta.key,
      tabLabel: meta.tabLabel,
      name: input.name,
      periodLabel: input.periodLabel,
      firstDate: input.firstDate,
      lastDate: input.lastDate,
      drawCount: input.drawCount,
      counts: input.counts,
      palingBanyak: input.palingBanyak,
      sedikit: input.sedikit,
      belum: input.belum,
      latestDrawDate: input.latestDrawDate ?? input.lastDate,
      latestDrawRaw: input.latestDrawRaw ?? null,
      isPartial: input.isPartial,
    };
  });
}

export function buildBosPredictions(params: {
  logicId: string;
  logicName: string;
  dataset: PredixDataset;
  result: unknown;
  nowMs?: number;
}): BosPredictionCardData[] {
  const { logicId, logicName, dataset, result } = params;
  const nowMs = params.nowMs ?? Date.now();

  return PREDIX_MARKET_SCHEDULES.map((meta) => {
    const bos = resolvePredixMarketInput(dataset, meta.key);
    const sched = resolveScheduleInfo(meta, bos.latestDrawDate ?? bos.lastDate, nowMs);
    const seed = hashBosSeed(
      `${logicId}|${meta.key}|${sched.targetDate}|${bos.latestDrawRaw ?? ''}|${bos.drawCount}|${bos.counts.belum}|${dataset.lastUpdated}`
    );

    const bosHotSet = new Set(bos.palingBanyak.map((h) => h.number));
    const bosBelumPool = [...bos.belum].sort((a, b) => mixRank(seed, a) - mixRank(seed, b));
    const bosHotPool = [...bos.palingBanyak]
      .sort((a, b) => b.count - a.count || mixRank(seed, a.number) - mixRank(seed, b.number))
      .map((h) => h.number);
    const bosSedikitPool = [...bos.sedikit].sort((a, b) => mixRank(seed, a) - mixRank(seed, b));

    // 1. LOGIKA HEDGE & HEDGE 100%
    if (logicId === 'logika_hedge' || logicId === 'logika_hedge_100') {
      const hRes = result as HedgeResult;
      const crossCold = hRes.hedgeCandidates
        .filter((e) => !bosHotSet.has(e.number) && bos.belum.includes(e.number))
        .sort(
          (a, b) =>
            b.belumBosList.length - a.belumBosList.length ||
            mixRank(seed, a.number) - mixRank(seed, b.number)
        )
        .map((e) => e.number);

      const safePool = crossCold.length >= 6 ? crossCold : bosBelumPool;
      const hedgePairs = buildDistinctPairs(safePool, safePool.slice(1), 2, 'H', 'emerald');
      const hotAnchor = bosHotPool.length > 0 ? bosHotPool : hRes.hotSpots.map((x) => x.number);
      const splitPairs = buildDistinctPairs(hotAnchor, safePool.slice(4), 1, 'S', 'amber');
      const allPairs = [...hedgePairs, ...splitPairs];
      const topCold = safePool.slice(0, 6);
      const { pred3D, pred4D } = build3DAnd4D({
        primaryPool: topCold,
        extraPool: [...safePool.slice(6), ...bosSedikitPool],
        seed,
        latestDrawRaw: bos.latestDrawRaw,
      });

      return {
        key: meta.key,
        tabLabel: meta.tabLabel,
        title: meta.title,
        accent: meta.accent,
        logicId,
        logicName,
        targetDate: sched.targetDate,
        targetDateLong: sched.targetDateLong,
        drawTimeLabel: meta.drawTimeLabel,
        windowLabel: meta.windowLabel,
        status: sched.status,
        statusLabel: sched.statusLabel,
        countdownLabel: sched.countdownLabel,
        latestDrawDate: bos.latestDrawDate ?? bos.lastDate,
        latestDrawRaw: bos.latestDrawRaw ?? null,
        headlineLabel: 'Pasangan Utama (Hedge & Split)',
        headlineValue: allPairs.map((p) => p.value).join(' · ') || '-',
        pairs: allPairs,
        primaryNumbers: topCold,
        pred3D,
        pred4D,
        secondaryLabel: 'Hindari Panas',
        secondaryNumbers: hotAnchor.slice(0, 4),
        note:
          logicId === 'logika_hedge_100'
            ? `Mode langsung tanpa alur 2 tahap: angka belum keluar di ${meta.title} + sepi setara lintas bos.`
            : `Prioritas angka belum keluar di ${meta.title} + sepi lintas bos.`,
        copyText: `${meta.title} (${sched.targetDate} · ${meta.drawTimeLabel}) — ${logicName}\nPasangan: ${allPairs.map((p) => `${p.tag} ${p.value}`).join(', ')}\n2D Utama: ${topCold.join(', ')}\n3D: ${pred3D.join(', ')}\n4D: ${pred4D.join(', ')}\nHindari Panas: ${hotAnchor.slice(0, 4).join(', ')}`,
      };
    }

    // 2. LOGIKA CROWD & crowd100%
    if (logicId === 'logika_crowd' || logicId === 'logika_crowd_100') {
      const cRes = result as CrowdResult;
      const bosCrowd = cRes.entries
        .filter((e) => e.zone !== 'neutral' && (bosHotSet.has(e.number) || e.crowdScore >= 12))
        .sort(
          (a, b) =>
            (bosHotSet.has(b.number) ? 1 : 0) - (bosHotSet.has(a.number) ? 1 : 0) ||
            b.crowdScore - a.crowdScore ||
            mixRank(seed, a.number) - mixRank(seed, b.number)
        )
        .map((e) => e.number);

      const crowdPool = bosCrowd.length >= 4 ? bosCrowd : bosHotPool;
      const refPairs = buildDistinctPairs(crowdPool, crowdPool.slice(1), 2, 'C', 'rose');
      const hotTop = crowdPool.slice(0, 6);
      const calmCounter = (bosBelumPool.length >= 4 ? bosBelumPool : bosSedikitPool).slice(0, 4);
      const { pred3D, pred4D } = build3DAnd4D({
        primaryPool: hotTop,
        extraPool: [...crowdPool.slice(6), ...calmCounter],
        seed,
        latestDrawRaw: bos.latestDrawRaw,
      });

      return {
        key: meta.key,
        tabLabel: meta.tabLabel,
        title: meta.title,
        accent: meta.accent,
        logicId,
        logicName,
        targetDate: sched.targetDate,
        targetDateLong: sched.targetDateLong,
        drawTimeLabel: meta.drawTimeLabel,
        windowLabel: meta.windowLabel,
        status: sched.status,
        statusLabel: sched.statusLabel,
        countdownLabel: sched.countdownLabel,
        latestDrawDate: bos.latestDrawDate ?? bos.lastDate,
        latestDrawRaw: bos.latestDrawRaw ?? null,
        headlineLabel: 'Referensi Keramaian',
        headlineValue: refPairs.map((p) => p.value).join(' · ') || '-',
        pairs: refPairs,
        primaryNumbers: hotTop,
        pred3D,
        pred4D,
        secondaryLabel: 'Penyeimbang Sepi',
        secondaryNumbers: calmCounter,
        note:
          logicId === 'logika_crowd_100'
            ? `Mode langsung tanpa alur 2 tahap: fokus pantau keramaian murni pada ${meta.title} (${bos.palingBanyak.length} hot spot).`
            : `Fokus pantau eksposur ramai pada ${meta.title} (${bos.palingBanyak.length} hot spot).`,
        copyText: `${meta.title} (${sched.targetDate} · ${meta.drawTimeLabel}) — ${logicName}\nRef Crowd: ${refPairs.map((p) => `${p.tag} ${p.value}`).join(', ')}\n2D Hot Spot: ${hotTop.join(', ')}\n3D: ${pred3D.join(', ')}\n4D: ${pred4D.join(', ')}\nPenyeimbang Sepi: ${calmCounter.join(', ')}`,
      };
    }

    // 3. LOGIKA LOWEST PAYOUT (fallback default for 3rd logic)
    const lpRes = result as LowestPayoutResult;
    const rankedSafe = lpRes.heatmap2D
      .slice()
      .sort((a, b) => {
        const aCold = bos.belum.includes(a.tail2D) ? 1 : 0;
        const bCold = bos.belum.includes(b.tail2D) ? 1 : 0;
        const aHot = bosHotSet.has(a.tail2D) ? 1 : 0;
        const bHot = bosHotSet.has(b.tail2D) ? 1 : 0;
        return (
          aHot - bHot ||
          bCold - aCold ||
          a.minPayout - b.minPayout ||
          mixRank(seed, a.tail2D) - mixRank(seed, b.tail2D)
        );
      });

    const topSafe = rankedSafe.slice(0, 5).map((x) => x.tail2D);
    const avoidHigh = lpRes.highestRiskTop5.slice(0, 4).map((x) => x.outcome.slice(-2));
    const pairs = buildDistinctPairs(topSafe, topSafe.slice(1), 2, 'L', 'indigo');
    const { pred3D, pred4D } = build3DAnd4D({
      primaryPool: topSafe,
      extraPool: rankedSafe.slice(5, 16).map((x) => x.tail2D),
      seed,
      latestDrawRaw: bos.latestDrawRaw,
    });

    return {
      key: meta.key,
      tabLabel: meta.tabLabel,
      title: meta.title,
      accent: meta.accent,
      logicId,
      logicName,
      targetDate: sched.targetDate,
      targetDateLong: sched.targetDateLong,
      drawTimeLabel: meta.drawTimeLabel,
      windowLabel: meta.windowLabel,
      status: sched.status,
      statusLabel: sched.statusLabel,
      countdownLabel: sched.countdownLabel,
      latestDrawDate: bos.latestDrawDate ?? bos.lastDate,
      latestDrawRaw: bos.latestDrawRaw ?? null,
      headlineLabel: 'Top 5 Beban Bayar Terendah',
      headlineValue: topSafe.join(' · ') || '-',
      pairs,
      primaryNumbers: topSafe,
      pred3D,
      pred4D,
      secondaryLabel: 'Beban Tinggi (Hindari)',
      secondaryNumbers: avoidHigh,
      note: `Mode ${lpRes.mode === 'handle' ? 'Handle Nyata' : 'Proxy Crowd'} disesuaikan kuota ${meta.title}.`,
      copyText: `${meta.title} (${sched.targetDate} · ${meta.drawTimeLabel}) — ${logicName}\n2D Aman (Beban Terendah): ${topSafe.join(', ')}\n3D: ${pred3D.join(', ')}\n4D: ${pred4D.join(', ')}\nHindari (Beban Tinggi): ${avoidHigh.join(', ')}`,
    };
  });
}

export function formatAllBosCopyText(
  cards: BosPredictionCardData[],
  logicName: string
): string {
  return [
    `=== HASIL PREDIKSI (${logicName}) ===`,
    ...cards.map((c) => c.copyText),
  ].join('\n\n');
}
