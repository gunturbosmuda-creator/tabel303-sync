import { crowdEngine } from './crowdEngine';
import type {
  LowestPayoutConfig,
  LowestPayoutMarket,
  LowestPayoutSpaceMode,
  LowestPayoutTicket,
  PredixConfig,
  PredixDataset,
  PredixLogicEngine,
  PredixSnapshot,
} from './types';

export const DEFAULT_LOWEST_PAYOUT_ODDS: Record<LowestPayoutMarket, number> = {
  '4D': 3000,
  '3D': 400,
  '2D': 70,
  'Colok Bebas': 1.5,
  'Besar/Kecil': 1.9,
  'Ganjil/Genap': 1.9,
};

export interface LowestPayoutMarketBreakdown {
  market4D: number;
  market3D: number;
  market2D: number;
  colokBebas: number;
  besarKecil: number;
  ganjilGenap: number;
}

export interface LowestPayoutOutcome {
  outcome: string; // "00".."99" or "0000".."9999"
  index: number;
  payout: number; // P(s) = sum(E_i(s))
  profit: number; // Pi(s) = H - P(s)
  margin: number; // M(s) = (H - P(s)) / H
  marginPercent: number; // M(s) * 100
  directVolume: number; // volume taruhan langsung pada angka s
  balanceScore: number; // semakin kecil semakin seimbang terhadap distribusi kepala/ekor/paritas
  isSafeTop5: boolean;
  rank: number;
  breakdown: LowestPayoutMarketBreakdown;
}

export interface LowestPayoutHeatmapCell {
  tail2D: string; // "00".."99"
  minPayout: number;
  maxPayout: number;
  bestOutcome: string;
  profit: number;
  marginPercent: number;
  directVolume: number;
  isTop5: boolean;
  isHighestRisk: boolean;
}

export interface LowestPayoutResult {
  calculatedAt: string;
  mode: 'handle' | 'proxy';
  spaceMode: LowestPayoutSpaceMode;
  universeSize: number;
  totalHandle: number; // H = sum(b_i)
  ticketCount: number;
  activeOdds: Record<LowestPayoutMarket, number>;
  safeTop5: LowestPayoutOutcome[];
  highestRiskTop5: LowestPayoutOutcome[];
  bestOutcome: LowestPayoutOutcome;
  averagePayout: number;
  profitableCount: number; // jumlah hasil s di mana Pi(s) >= 0
  heatmap2D: LowestPayoutHeatmapCell[];
  balanceSummary: {
    headTotals: number[]; // 0..9
    tailTotals: number[]; // 0..9
    evenTotal: number;
    oddTotal: number;
    smallTotal: number;
    bigTotal: number;
  };
  proxyNote: string | null;
}

const STORAGE_KEY = 'predix_history_logika_lowest_payout';
const MAX_SNAPSHOTS = 25;

export function parseLowestPayoutTicketsText(
  rawText: string,
  defaultOdds: Record<LowestPayoutMarket, number>
): LowestPayoutTicket[] {
  const lines = rawText.split(/\r?\n/);
  const parsed: LowestPayoutTicket[] = [];
  let idx = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Bersihkan pemisah koma/pipe/titik dua menjadi spasi
    const cleaned = line.replace(/[,;|]/g, ' ').replace(/\s+/g, ' ').trim();
    const tokens = cleaned.split(' ');
    if (tokens.length < 2) continue;

    let market: LowestPayoutMarket | null = null;
    let target = '';
    let betToken = '';
    let oddsToken = '';

    const firstLower = tokens[0].toLowerCase();
    const secondLower = tokens[1]?.toLowerCase() ?? '';

    if (firstLower === '4d' && tokens.length >= 3) {
      market = '4D';
      target = tokens[1].replace(/\D/g, '').padStart(4, '0').slice(-4);
      betToken = tokens[2];
      oddsToken = tokens[3] ?? '';
    } else if (firstLower === '3d' && tokens.length >= 3) {
      market = '3D';
      target = tokens[1].replace(/\D/g, '').padStart(3, '0').slice(-3);
      betToken = tokens[2];
      oddsToken = tokens[3] ?? '';
    } else if (firstLower === '2d' && tokens.length >= 3) {
      market = '2D';
      target = tokens[1].replace(/\D/g, '').padStart(2, '0').slice(-2);
      betToken = tokens[2];
      oddsToken = tokens[3] ?? '';
    } else if (
      (firstLower === 'colok' && secondLower === 'bebas' && tokens.length >= 4) ||
      (firstLower === 'cb' && tokens.length >= 3)
    ) {
      market = 'Colok Bebas';
      if (firstLower === 'cb') {
        target = tokens[1].replace(/\D/g, '').slice(-1);
        betToken = tokens[2];
        oddsToken = tokens[3] ?? '';
      } else {
        target = tokens[2].replace(/\D/g, '').slice(-1);
        betToken = tokens[3];
        oddsToken = tokens[4] ?? '';
      }
    } else if (firstLower === 'besar' || firstLower === 'kecil') {
      market = 'Besar/Kecil';
      target = firstLower === 'besar' ? 'Besar' : 'Kecil';
      betToken = tokens[1];
      oddsToken = tokens[2] ?? '';
    } else if (firstLower === 'ganjil' || firstLower === 'genap') {
      market = 'Ganjil/Genap';
      target = firstLower === 'ganjil' ? 'Ganjil' : 'Genap';
      betToken = tokens[1];
      oddsToken = tokens[2] ?? '';
    }

    if (!market || !target) continue;

    const bet = Number(betToken.replace(/[^\d.]/g, ''));
    if (!Number.isFinite(bet) || bet < 0) continue;

    const rawOdds = oddsToken ? Number(oddsToken.replace(/[^\d.]/g, '')) : NaN;
    const odds =
      Number.isFinite(rawOdds) && rawOdds > 0 ? rawOdds : defaultOdds[market];

    idx += 1;
    parsed.push({
      id: `paste-${Date.now()}-${idx}`,
      market,
      target,
      bet,
      odds,
    });
  }

  return parsed;
}

function getEffectiveTickets(
  dataset: PredixDataset,
  config: PredixConfig
): {
  mode: 'handle' | 'proxy';
  spaceMode: LowestPayoutSpaceMode;
  activeOdds: Record<LowestPayoutMarket, number>;
  tickets: LowestPayoutTicket[];
  proxyNote: string | null;
} {
  const lpConfig: LowestPayoutConfig | undefined = config.lowestPayout;
  const spaceMode: LowestPayoutSpaceMode = lpConfig?.spaceMode ?? '2D';
  const activeOdds: Record<LowestPayoutMarket, number> = {
    ...DEFAULT_LOWEST_PAYOUT_ODDS,
    ...(lpConfig?.defaultOdds ?? {}),
  };

  const manualTickets = (lpConfig?.tickets ?? []).filter(
    (t) => Number.isFinite(t.bet) && t.bet >= 0
  );

  // Jika ada tiket dengan nominal taruhan > 0, gunakan Mode Handle/Omzet
  const handleSum = manualTickets.reduce((acc, t) => acc + t.bet, 0);
  if (manualTickets.length > 0 && handleSum > 0) {
    return {
      mode: 'handle',
      spaceMode,
      activeOdds,
      tickets: manualTickets,
      proxyNote: null,
    };
  }

  // Fallback Mode Proxy: gunakan CrowdScore(x) sebagai proksi beban taruhan b_i pada pasar 2D
  const crowdRes = crowdEngine.calculate(dataset, config);
  const proxyTickets: LowestPayoutTicket[] = crowdRes.entries
    .filter((e) => e.crowdScore > 0)
    .map((e) => ({
      id: `proxy-${e.number}`,
      market: '2D' as const,
      target: e.number,
      bet: e.crowdScore,
      odds: activeOdds['2D'],
    }));

  return {
    mode: 'proxy',
    spaceMode,
    activeOdds,
    tickets: proxyTickets,
    proxyNote:
      'Data omzet/tiket masih kosong — otomatis beralih ke Mode Proxy menggunakan CrowdScore(x) sebagai proksi taruhan 2D.',
  };
}

function calculateLowestPayout(
  dataset: PredixDataset,
  config: PredixConfig
): LowestPayoutResult {
  const { mode, spaceMode, activeOdds, tickets, proxyNote } = getEffectiveTickets(
    dataset,
    config
  );

  const universeSize = spaceMode === '4D' ? 10000 : 100;
  const padLen = spaceMode === '4D' ? 4 : 2;
  const bigThreshold = spaceMode === '4D' ? 5000 : 50;

  // Pre-agregasi eksposur & volume langsung untuk perhitungan O(N) eksak (cepat untuk 2D & 4D)
  const exp4D = new Float64Array(10000);
  const exp3D = new Float64Array(1000);
  const exp2D = new Float64Array(100);
  const vol4D = new Float64Array(10000);
  const vol2D = new Float64Array(100);
  const colokExp = new Float64Array(10);

  let besarExp = 0;
  let kecilExp = 0;
  let ganjilExp = 0;
  let genapExp = 0;

  const headTotals = new Array<number>(10).fill(0);
  const tailTotals = new Array<number>(10).fill(0);
  let evenTotal = 0;
  let oddTotal = 0;
  let smallTotal = 0;
  let bigTotal = 0;

  let totalHandle = 0;

  for (const t of tickets) {
    const bet = Math.max(0, Number(t.bet) || 0);
    if (bet === 0) continue;
    const k = Number.isFinite(t.odds) && (t.odds as number) > 0 ? (t.odds as number) : activeOdds[t.market];
    const exposure = bet * k;
    totalHandle += bet;

    if (t.market === '4D') {
      const idx4 = Number(t.target.replace(/\D/g, '').slice(-4));
      if (Number.isInteger(idx4) && idx4 >= 0 && idx4 < 10000) {
        if (spaceMode === '4D') {
          exp4D[idx4] += exposure;
          vol4D[idx4] += bet;
        }
        const s = String(idx4).padStart(4, '0');
        headTotals[Number(s[2])] += bet;
        tailTotals[Number(s[3])] += bet;
        if (idx4 % 2 === 0) evenTotal += bet;
        else oddTotal += bet;
        if (idx4 >= bigThreshold) bigTotal += bet;
        else smallTotal += bet;
      }
    } else if (t.market === '3D') {
      const idx3 = Number(t.target.replace(/\D/g, '').slice(-3));
      if (Number.isInteger(idx3) && idx3 >= 0 && idx3 < 1000) {
        if (spaceMode === '4D') {
          exp3D[idx3] += exposure;
        }
        const s = String(idx3).padStart(3, '0');
        headTotals[Number(s[1])] += bet;
        tailTotals[Number(s[2])] += bet;
        if (idx3 % 2 === 0) evenTotal += bet;
        else oddTotal += bet;
      }
    } else if (t.market === '2D') {
      const idx2 = Number(t.target.replace(/\D/g, '').slice(-2));
      if (Number.isInteger(idx2) && idx2 >= 0 && idx2 < 100) {
        exp2D[idx2] += exposure;
        vol2D[idx2] += bet;
        const s = String(idx2).padStart(2, '0');
        headTotals[Number(s[0])] += bet;
        tailTotals[Number(s[1])] += bet;
        if (idx2 % 2 === 0) evenTotal += bet;
        else oddTotal += bet;
        if (idx2 >= 50) bigTotal += bet;
        else smallTotal += bet;
      }
    } else if (t.market === 'Colok Bebas') {
      const d = Number(t.target.replace(/\D/g, '').slice(-1));
      if (Number.isInteger(d) && d >= 0 && d <= 9) {
        colokExp[d] += exposure;
      }
    } else if (t.market === 'Besar/Kecil') {
      if (/besar/i.test(t.target)) {
        besarExp += exposure;
        bigTotal += bet;
      } else {
        kecilExp += exposure;
        smallTotal += bet;
      }
    } else if (t.market === 'Ganjil/Genap') {
      if (/ganjil/i.test(t.target)) {
        ganjilExp += exposure;
        oddTotal += bet;
      } else {
        genapExp += exposure;
        evenTotal += bet;
      }
    }
  }

  // Rata-rata distribusi untuk tie-breaker keseimbangan kepala/ekor/genap-ganjil
  const avgHead = headTotals.reduce((a, b) => a + b, 0) / 10;
  const avgTail = tailTotals.reduce((a, b) => a + b, 0) / 10;
  const avgParity = (evenTotal + oddTotal) / 2;

  const hasColok = colokExp.some((v) => v > 0);

  let sumAllPayouts = 0;
  let profitableCount = 0;

  // Simpan semua hasil untuk sorting deterministik (array ringan untuk <=10.000 elemen)
  const outcomes: LowestPayoutOutcome[] = new Array(universeSize);

  // Agregat heatmap 2D (untuk 2D tepat; untuk 4D mengambil nilai P(s) terkecil per ekor 00..99)
  const tailMinPayout = new Float64Array(100).fill(Infinity);
  const tailMaxPayout = new Float64Array(100).fill(-Infinity);
  const tailBestOutcome = new Array<LowestPayoutOutcome | null>(100).fill(null);

  for (let s = 0; s < universeSize; s += 1) {
    const tail2 = s % 100;
    const tail3 = s % 1000;
    const headDigit = Math.floor(tail2 / 10);
    const tailDigit = tail2 % 10;
    const isEven = s % 2 === 0;
    const isBig = s >= bigThreshold;

    const m4 = spaceMode === '4D' ? exp4D[s] : 0;
    const m3 = spaceMode === '4D' ? exp3D[tail3] : 0;
    const m2 = exp2D[tail2];

    let mc = 0;
    if (hasColok) {
      // Colok Bebas phi_i(s) = 1 bila digit muncul minimal sekali di s
      let seenMask = 0;
      let tmp = s;
      for (let p = 0; p < padLen; p += 1) {
        const d = tmp % 10;
        const bit = 1 << d;
        if ((seenMask & bit) === 0) {
          seenMask |= bit;
          mc += colokExp[d];
        }
        tmp = Math.floor(tmp / 10);
      }
    }

    const mbk = isBig ? besarExp : kecilExp;
    const mgg = isEven ? genapExp : ganjilExp;

    const payout = m4 + m3 + m2 + mc + mbk + mgg;
    const profit = totalHandle - payout;
    const margin = totalHandle > 0 ? profit / totalHandle : 0;
    const directVolume = (spaceMode === '4D' ? vol4D[s] : 0) + vol2D[tail2];

    // Skor keseimbangan: jarak terhadap distribusi rata-rata kepala, ekor, dan genap-ganjil
    const parityVal = isEven ? evenTotal : oddTotal;
    const balanceScore = Number(
      (
        Math.abs(headTotals[headDigit] - avgHead) +
        Math.abs(tailTotals[tailDigit] - avgTail) +
        Math.abs(parityVal - avgParity)
      ).toFixed(2)
    );

    const outcomeStr = String(s).padStart(padLen, '0');
    const item: LowestPayoutOutcome = {
      outcome: outcomeStr,
      index: s,
      payout: Number(payout.toFixed(2)),
      profit: Number(profit.toFixed(2)),
      margin,
      marginPercent: Number((margin * 100).toFixed(2)),
      directVolume: Number(directVolume.toFixed(2)),
      balanceScore,
      isSafeTop5: false,
      rank: 0,
      breakdown: {
        market4D: Number(m4.toFixed(2)),
        market3D: Number(m3.toFixed(2)),
        market2D: Number(m2.toFixed(2)),
        colokBebas: Number(mc.toFixed(2)),
        besarKecil: Number(mbk.toFixed(2)),
        ganjilGenap: Number(mgg.toFixed(2)),
      },
    };

    outcomes[s] = item;
    sumAllPayouts += payout;
    if (profit >= 0) profitableCount += 1;

    if (payout < tailMinPayout[tail2]) {
      tailMinPayout[tail2] = payout;
      tailBestOutcome[tail2] = item;
    }
    if (payout > tailMaxPayout[tail2]) {
      tailMaxPayout[tail2] = payout;
    }
  }

  // Sort deterministik: P(s) terkecil -> volume langsung terkecil -> keseimbangan terbaik -> indeks terkecil
  const sortedSafest = [...outcomes].sort(
    (a, b) =>
      a.payout - b.payout ||
      a.directVolume - b.directVolume ||
      a.balanceScore - b.balanceScore ||
      a.index - b.index
  );

  const safeTop5 = sortedSafest.slice(0, 5).map((item, idx) => ({
    ...item,
    rank: idx + 1,
    isSafeTop5: true,
  }));

  const highestRiskTop5 = [...outcomes]
    .sort(
      (a, b) =>
        b.payout - a.payout ||
        b.directVolume - a.directVolume ||
        a.index - b.index
    )
    .slice(0, 5)
    .map((item, idx) => ({
      ...item,
      rank: idx + 1,
    }));

  const top5OutcomeSet = new Set(safeTop5.map((x) => x.outcome));
  const riskTop5Set = new Set(highestRiskTop5.map((x) => x.outcome));
  const riskTailSet = new Set(highestRiskTop5.map((x) => x.outcome.slice(-2)));
  const top5TailSet = new Set(safeTop5.map((x) => x.outcome.slice(-2)));

  const heatmap2D: LowestPayoutHeatmapCell[] = [];
  for (let t2 = 0; t2 < 100; t2 += 1) {
    const tailStr = String(t2).padStart(2, '0');
    const best = tailBestOutcome[t2]!;
    heatmap2D.push({
      tail2D: tailStr,
      minPayout: Number(tailMinPayout[t2].toFixed(2)),
      maxPayout: Number(tailMaxPayout[t2].toFixed(2)),
      bestOutcome: best.outcome,
      profit: best.profit,
      marginPercent: best.marginPercent,
      directVolume: best.directVolume,
      isTop5: spaceMode === '2D' ? top5OutcomeSet.has(tailStr) : top5TailSet.has(tailStr),
      isHighestRisk:
        spaceMode === '2D' ? riskTop5Set.has(tailStr) : riskTailSet.has(tailStr),
    });
  }

  return {
    calculatedAt:
      new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB',
    mode,
    spaceMode,
    universeSize,
    totalHandle: Number(totalHandle.toFixed(2)),
    ticketCount: tickets.length,
    activeOdds,
    safeTop5,
    highestRiskTop5,
    bestOutcome: safeTop5[0],
    averagePayout: Number((sumAllPayouts / universeSize).toFixed(2)),
    profitableCount,
    heatmap2D,
    balanceSummary: {
      headTotals,
      tailTotals,
      evenTotal,
      oddTotal,
      smallTotal,
      bigTotal,
    },
    proxyNote,
  };
}

function loadSnapshots(): PredixSnapshot<LowestPayoutResult>[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? (parsed as PredixSnapshot<LowestPayoutResult>[])
      : [];
  } catch {
    return [];
  }
}

function persistSnapshots(list: PredixSnapshot<LowestPayoutResult>[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_SNAPSHOTS)));
  } catch {
    // Abaikan bila localStorage penuh
  }
}

export const lowestPayoutEngine: PredixLogicEngine<LowestPayoutResult> = {
  id: 'logika_lowest_payout',
  name: 'logika lowest payout',
  shortLabel: 'Lowest Payout',
  description:
    'Logika Lowest Payout (Cari Bayaran Terkecil) — hitung total uang masuk vs uang keluar, lalu pilih angka yang paling hemat dibayar (2D/4D).',
  storageKey: STORAGE_KEY,
  formulaDoc: {
    tagline: 'Hitung total uang masuk vs uang keluar untuk setiap angka, lalu urutkan kandidat dengan beban bayar paling hemat.',
    accent: 'indigo',
    dataFlow: 'Mode Handle (Tiket Aktif)  |  Fallback Mode Proxy: SDY → Lotto → Pools lalu Pools → Lotto → SDY (CrowdScore)',
    steps: [
      {
        title: 'Kumpulkan Omzet / Tiket (Handle)',
        detail: 'Masukkan tiket simulasi (2D, 3D, 4D, Colok Bebas, Besar/Kecil, Ganjil/Genap). Jika masih kosong, sistem otomatis memakai CrowdScore sebagai perkiraan beban taruhan 2D.',
      },
      {
        title: 'Simulasikan Kewajiban Bayar Tiap Angka',
        detail: 'Untuk setiap hasil s pada ruang 2D (00–99) atau 4D (0000–9999), jumlahkan seluruh potensi bayaran tiket yang menang bila s keluar.',
      },
      {
        title: 'Hitung Laba Bersih & Margin',
        detail: 'Kurangi Total Omzet H dengan total bayaran P(s) untuk memperoleh laba/rugi bersih Pi(s) dan persentase margin M(s).',
      },
      {
        title: 'Pilih Kandidat s* Paling Hemat',
        detail: 'Urutkan hasil dari P(s) terkecil lalu terapkan tie-breaker deterministik untuk mengambil Top 5 kandidat s* teraman.',
      },
    ],
    formulas: [
      {
        label: 'Total Omzet / Handle',
        expression: 'H = sum(b_i)',
        explanation: 'Jumlah seluruh nominal taruhan b_i (b_i >= 0) dari tiket aktif atau proksi CrowdScore.',
      },
      {
        label: 'Eksposur per Tiket',
        expression: 'E_i(s) = b_i × k_{m_i} × phi_i(s)',
        explanation: 'k_{m_i} adalah pengali odds pasar m_i; phi_i(s) = 1 jika tiket menang saat hasil s keluar, 0 jika kalah.',
      },
      {
        label: 'Total Kewajiban Bayar',
        expression: 'P(s) = sum(E_i(s))',
        explanation: 'Seluruh uang yang wajib dibayarkan apabila angka s keluar sebagai hasil resmi.',
      },
      {
        label: 'Laba / Rugi Bersih & Margin',
        expression: 'Pi(s) = H - P(s)   |   M(s) = (H - P(s)) / H',
        explanation: 'Nilai positif berarti posisi untung; persentase margin M(s) dihitung untuk H > 0.',
      },
      {
        label: 'Kandidat Beban Terendah',
        expression: 's* = argmin P(s)',
        explanation: 'Mencari angka pada ruang S (2D atau 4D) dengan kewajiban bayar paling kecil.',
      },
    ],
    tieBreakers: [
      'P(s) terkecil → volume taruhan langsung terkecil pada angka s → distribusi kepala/ekor/genap-ganjil paling seimbang → indeks terkecil.',
    ],
    notes: [
      'Mendukung ruang 2D (100 hasil) dan 4D (10.000 hasil) dengan perhitungan O(N) instan.',
      'Merupakan simulasi liabilitas/risiko deterministik, bukan prediksi RNG untuk pasaran resmi.',
    ],
  },
  calculate: calculateLowestPayout,
  formatCopySummary(result: LowestPayoutResult, dataset: PredixDataset): string {
    const lines = [
      `PREDIX — LOGIKA LOWEST PAYOUT (100% Deterministik)`,
      `Mode: ${result.mode === 'handle' ? 'Handle/Omzet' : 'Proxy (CrowdScore)'} | Ruang: ${result.spaceMode} (${result.universeSize} hasil)`,
      `Periode: ${dataset.monthLabel} | Total Omzet (H): ${result.totalHandle.toLocaleString('id-ID')}`,
      ``,
      `Top 5 Kandidat s* Teraman (Paling Rendah P(s)):`,
      ...result.safeTop5.map(
        (item) =>
          `- #${item.rank} ${item.outcome} | P(s)=${item.payout.toLocaleString('id-ID')} | Pi(s)=${item.profit.toLocaleString('id-ID')} | M(s)=${item.marginPercent}%`
      ),
      ``,
      `Top 5 Eksposur Tertinggi (Risiko):`,
      ...result.highestRiskTop5.map(
        (item) =>
          `- ${item.outcome} | P(s)=${item.payout.toLocaleString('id-ID')} | Pi(s)=${item.profit.toLocaleString('id-ID')} | M(s)=${item.marginPercent}%`
      ),
      ``,
      `Catatan: Ini simulasi liabilitas/risiko, bukan prediksi RNG untuk pasaran resmi.`,
    ];
    return lines
      .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
      .join('\n');
  },
  loadSnapshots,
  saveSnapshot(result: LowestPayoutResult, dataset: PredixDataset) {
    const current = loadSnapshots();
    const entry: PredixSnapshot<LowestPayoutResult> = {
      id: `lp-${Date.now()}`,
      logicId: 'logika_lowest_payout',
      logicName: 'logika lowest payout',
      savedAt:
        new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB',
      monthLabel: `${dataset.monthLabel} (${result.spaceMode} · ${
        result.mode === 'handle' ? 'Handle' : 'Proxy'
      })`,
      sourceLabel: dataset.sourceLabel,
      isManual: dataset.isManual || result.mode === 'handle',
      hasPartialWarning: dataset.hasPartialWarning,
      result,
    };
    const next = [entry, ...current].slice(0, MAX_SNAPSHOTS);
    persistSnapshots(next);
    return next;
  },
  deleteSnapshot(snapshotId: string) {
    const next = loadSnapshots().filter((s) => s.id !== snapshotId);
    persistSnapshots(next);
    return next;
  },
  clearSnapshots() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Abaikan
    }
  },
};
