import type { CrowdResult } from './crowdEngine';
import { assertFunnyOutput4D, runFunnyLogic } from './funnyEngine';
import type { HedgeResult } from './hedgeEngine';
import type { LowestPayoutResult } from './lowestPayoutEngine';
import type {
  FunnyLogicResult,
  FunnySourceKey,
  PredixBosKey,
  PredixConfig,
  PredixDataset,
} from './types';

export interface BosScheduleMeta {
  key: PredixBosKey;
  title: string;
  drawHour: number;
  drawMinute: number;
  drawTimeLabel: string;
  windowLabel: string;
  accent: 'cyan' | 'amber' | 'emerald';
}

export const BOS_SCHEDULES: BosScheduleMeta[] = [
  {
    key: 'sdy',
    title: 'Bos SDY',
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

export interface BosPredictionCardData {
  key: PredixBosKey;
  title: string;
  accent: 'cyan' | 'amber' | 'emerald';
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
  meta: BosScheduleMeta,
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

export function buildBosPredictions(params: {
  logicId: string;
  logicName: string;
  dataset: PredixDataset;
  config: PredixConfig;
  result: unknown;
  nowMs?: number;
}): BosPredictionCardData[] {
  const { logicId, logicName, dataset, config, result } = params;
  const nowMs = params.nowMs ?? Date.now();

  return BOS_SCHEDULES.map((meta) => {
    const bos = dataset.bos[meta.key];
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

    // 1. LOGIKA HEDGE
    if (logicId === 'logika_hedge') {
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

      return {
        key: meta.key,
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
        secondaryLabel: 'Hindari Panas',
        secondaryNumbers: hotAnchor.slice(0, 4),
        note: `Prioritas angka belum keluar di ${meta.title} + sepi lintas bos.`,
        copyText: `${meta.title} (${sched.targetDate} · ${meta.drawTimeLabel}) — ${logicName}\nPasangan: ${allPairs.map((p) => `${p.tag} ${p.value}`).join(', ')}\nKandidat Sepi: ${topCold.join(', ')}\nHindari Panas: ${hotAnchor.slice(0, 4).join(', ')}`,
      };
    }

    // 2. LOGIKA CROWD
    if (logicId === 'logika_crowd') {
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

      return {
        key: meta.key,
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
        secondaryLabel: 'Penyeimbang Sepi',
        secondaryNumbers: calmCounter,
        note: `Fokus pantau eksposur ramai pada ${meta.title} (${bos.palingBanyak.length} hot spot).`,
        copyText: `${meta.title} (${sched.targetDate} · ${meta.drawTimeLabel}) — ${logicName}\nRef Crowd: ${refPairs.map((p) => `${p.tag} ${p.value}`).join(', ')}\nHot Spot: ${hotTop.join(', ')}\nPenyeimbang Sepi: ${calmCounter.join(', ')}`,
      };
    }

    // 3. LOGIKA LOWEST PAYOUT
    if (logicId === 'logika_lowest_payout') {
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

      return {
        key: meta.key,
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
        secondaryLabel: 'Beban Tinggi (Hindari)',
        secondaryNumbers: avoidHigh,
        note: `Mode ${lpRes.mode === 'handle' ? 'Handle Nyata' : 'Proxy Crowd'} disesuaikan kuota ${meta.title}.`,
        copyText: `${meta.title} (${sched.targetDate} · ${meta.drawTimeLabel}) — ${logicName}\nAman (Beban Terendah): ${topSafe.join(', ')}\nHindari (Beban Tinggi): ${avoidHigh.join(', ')}`,
      };
    }

    // 4. LOGIKA FUNNY (Strict 4D per Bos)
    const fRes = result as FunnyLogicResult;
    const focusKey = meta.key as FunnySourceKey;
    const scopedSnap = dataset.funnySources?.[focusKey];
    const perBosFunny = runFunnyLogic({
      periode: dataset.monthLabel,
      syncedAt: `${config.funnySyncedAt ?? dataset.lastUpdated}|${meta.key}|${sched.targetDate}|${bos.latestDrawRaw ?? ''}`,
      sources: scopedSnap
        ? {
            ...dataset.funnySources,
            [focusKey]: scopedSnap,
          }
        : dataset.funnySources ?? {},
      lastResult: bos.latestDrawRaw?.replace(/\D/g, '').slice(-4) ?? fRes.lastResultAvoided,
      totalUnitCap: config.totalBudgetUnits,
      stopLossPct: config.stopLossPercent,
    });
    const code4D = assertFunnyOutput4D(perBosFunny.code4D);
    const front2D = code4D.slice(0, 2);
    const back2D = code4D.slice(2, 4);

    return {
      key: meta.key,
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
      headlineLabel: 'Output Ketat 4D',
      headlineValue: code4D,
      pairs: [
        { tag: 'DPN', value: front2D, tone: 'cyan' },
        { tag: 'BLK', value: back2D, tone: 'amber' },
      ],
      primaryNumbers: perBosFunny.frontPool.slice(0, 4).map((x) => x.number),
      secondaryLabel: 'Kandidat Belakang',
      secondaryNumbers: perBosFunny.backPool.slice(0, 4).map((x) => x.number),
      note: `Seed ${perBosFunny.seedHash} · hindari duplikasi ${perBosFunny.lastResultAvoided ?? 'keluaran terakhir'}.`,
      // Kontrak salin logika funny ketat 4 digit
      copyText: code4D,
    };
  });
}

export function formatAllBosCopyText(
  cards: BosPredictionCardData[],
  logicName: string
): string {
  if (cards[0]?.logicId === 'logika_funny') {
    return cards.map((c) => `${c.title} (${c.targetDate} ${c.drawTimeLabel}): ${c.headlineValue}`).join('\n');
  }
  return [
    `=== HASIL PREDIKSI (${logicName}) ===`,
    ...cards.map((c) => c.copyText),
  ].join('\n\n');
}
