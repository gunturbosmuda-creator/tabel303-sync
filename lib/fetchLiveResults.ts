export interface LiveCategorySlice {
  label: string;
  columns: string[];
  rows: Array<Record<string, string>>;
}

export interface LiveResultsOverlay {
  fetched_at_wib: string;
  sources: string[];
  categories: Record<string, LiveCategorySlice>;
}

const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const INDO_MONTHS: Record<string, string> = {
  januari: '01',
  februari: '02',
  maret: '03',
  april: '04',
  mei: '05',
  juni: '06',
  juli: '07',
  agustus: '08',
  september: '09',
  oktober: '10',
  november: '11',
  desember: '12',
};

const PENDING_SET = new Set(['', '-', '–', '—', 'n/a', 'null', 'none', 'pending']);

function isPending(val: string | undefined): boolean {
  return PENDING_SET.has((val ?? '').trim().toLowerCase());
}

function stripTags(html: string): string {
  return html
    .replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatWibNow(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')} WIB`;
}

function parseDmySortKey(dmy: string): number {
  const m = dmy.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!m) return 0;
  return Number(m[3]) * 10000 + Number(m[2]) * 100 + Number(m[1]);
}

async function fetchText(url: string, referer?: string): Promise<string> {
  const headers: Record<string, string> = {
    'User-Agent': UA,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Cache-Control': 'no-cache',
  };
  if (referer) headers.Referer = referer;
  const resp = await fetch(url, {
    method: 'GET',
    headers,
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} from ${url}`);
  }
  return resp.text();
}

function parseRankcrackPrize(
  html: string,
  prizeLabelRegex: RegExp
): { date: string; value: string } | null {
  const text = stripTags(html);
  const dateMatch = text.match(
    new RegExp(`(\\d{1,2})\\s+(${Object.keys(INDO_MONTHS).join('|')})\\s+(\\d{4})`, 'i')
  );
  if (!dateMatch) return null;

  const trs = html.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) ?? [];
  let value: string | null = null;
  for (const tr of trs) {
    const cells = (tr.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) ?? []).map(stripTags);
    if (cells.length >= 2 && prizeLabelRegex.test(cells[0])) {
      const digits = cells[1].replace(/\D/g, '');
      if (digits.length >= 4) {
        value = digits.slice(-4);
        break;
      }
    }
  }
  if (!value) return null;

  const day = dateMatch[1].padStart(2, '0');
  const month = INDO_MONTHS[dateMatch[2].toLowerCase()];
  const year = dateMatch[3];
  return { date: `${day}-${month}-${year}`, value };
}

function parseHkSgpSdyTable(html: string): Array<Record<string, string>> {
  const trs = html.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) ?? [];
  const rows: Array<Record<string, string>> = [];
  for (const tr of trs) {
    const cells = (tr.match(/<td[^>]*>[\s\S]*?<\/td>/gi) ?? []).map(stripTags);
    if (cells.length < 5) continue;
    const tgl = cells[0].trim();
    if (!/^\d{2}-\d{2}-\d{4}$/.test(tgl)) continue;
    rows.push({
      Tanggal: tgl,
      HK: cells[2].trim() || '-',
      SGP: cells[3].trim() || '-',
      SDY: cells[4].trim() || '-',
    });
  }
  return rows;
}

function parseGgliveHistory(html: string): Array<Record<string, string>> {
  const trs = html.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) ?? [];
  const monthAlt = Object.keys(INDO_MONTHS).join('|');
  const dateRe = new RegExp(`(\\d{1,2})\\s+(${monthAlt})\\s+(\\d{4})`, 'i');
  const seen = new Set<string>();
  const rows: Array<Record<string, string>> = [];

  for (const tr of trs) {
    const cells = (tr.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) ?? []).map(stripTags);
    if (cells.length < 2) continue;
    const dm = cells[0].match(dateRe);
    if (!dm) continue;
    const digits = cells[1].replace(/\D/g, '');
    if (digits.length < 4) continue;
    const tgl = `${dm[1].padStart(2, '0')}-${INDO_MONTHS[dm[2].toLowerCase()]}-${dm[3]}`;
    if (!seen.has(tgl)) {
      seen.add(tgl);
      rows.push({ Tanggal: tgl, 'SDY LOTTO': digits.slice(-4) });
    }
  }
  return rows;
}

let cacheData: LiveResultsOverlay | null = null;
let cacheTimestampMs = 0;
const CACHE_TTL_MS = 15_000;

export async function fetchLiveResultsOverlay(
  bypassCache = false
): Promise<LiveResultsOverlay> {
  const now = Date.now();
  if (!bypassCache && cacheData && now - cacheTimestampMs < CACHE_TTL_MS) {
    return cacheData;
  }

  const [sdyRes, sdyLottoRes, hksgpsdyRes, hkLottoRes, ggliveRes] =
    await Promise.allSettled([
      fetchText('https://rankcrack.com/sdy.php', 'https://rankcrack.com/live-draw-sdy.php'),
      fetchText(
        'https://rankcrack.com/autosdylotto.php',
        'https://rankcrack.com/live-draw-sdylotto.php'
      ),
      fetchText('https://tabelboijihengheng.com/hksgpsdy', 'https://lotto.pink/'),
      fetchText(
        'https://rankcrack.com/hklotto.php',
        'https://rankcrack.com/live-draw-hklotto.php'
      ),
      fetchText('https://gglive.site/'),
    ]);

  const sources: string[] = [];
  const categories: Record<string, LiveCategorySlice> = {};

  // 1. HK / SGP / SDY (tabel 31 hari + live SDY Pools)
  const hssMap = new Map<string, Record<string, string>>();
  if (hksgpsdyRes.status === 'fulfilled') {
    const parsed = parseHkSgpSdyTable(hksgpsdyRes.value);
    if (parsed.length > 0) {
      sources.push('hksgpsdy');
      for (const r of parsed) hssMap.set(r.Tanggal, r);
    }
  }
  if (sdyRes.status === 'fulfilled') {
    const parsed = parseRankcrackPrize(sdyRes.value, /^1st\s*prize$|^prize\s*(?:i|1)$/i);
    if (parsed) {
      sources.push('lotto.pink:sdy-pools');
      const existing = hssMap.get(parsed.date);
      if (existing) {
        if (isPending(existing.SDY)) existing.SDY = parsed.value;
      } else {
        hssMap.set(parsed.date, {
          Tanggal: parsed.date,
          HK: '-',
          SGP: '-',
          SDY: parsed.value,
        });
      }
    }
  }
  if (hssMap.size > 0) {
    categories['hk-sgp-sdy'] = {
      label: 'HK / SGP / SDY',
      columns: ['Tanggal', 'HK', 'SGP', 'SDY'],
      rows: Array.from(hssMap.values()).sort(
        (a, b) => parseDmySortKey(b.Tanggal) - parseDmySortKey(a.Tanggal)
      ),
    };
  }

  // 2. SDY LOTTO (live lotto.pink + arsip gglive.site)
  const sdyLottoMap = new Map<string, Record<string, string>>();
  if (sdyLottoRes.status === 'fulfilled') {
    const parsed = parseRankcrackPrize(
      sdyLottoRes.value,
      /^prize\s*(?:i|1)$|^1st\s*prize$/i
    );
    if (parsed) {
      sources.push('lotto.pink:sdy-lotto');
      sdyLottoMap.set(parsed.date, {
        Tanggal: parsed.date,
        'SDY LOTTO': parsed.value,
      });
    }
  }
  if (ggliveRes.status === 'fulfilled') {
    const hist = parseGgliveHistory(ggliveRes.value);
    if (hist.length > 0) {
      sources.push('gglive.site');
      for (const r of hist) {
        const cur = sdyLottoMap.get(r.Tanggal);
        if (!cur) {
          sdyLottoMap.set(r.Tanggal, r);
        } else if (isPending(cur['SDY LOTTO'])) {
          cur['SDY LOTTO'] = r['SDY LOTTO'];
        }
      }
    }
  }
  if (sdyLottoMap.size > 0) {
    categories['sdy-lotto'] = {
      label: 'SDY LOTTO',
      columns: ['Tanggal', 'SDY LOTTO'],
      rows: Array.from(sdyLottoMap.values()).sort(
        (a, b) => parseDmySortKey(b.Tanggal) - parseDmySortKey(a.Tanggal)
      ),
    };
  }

  // 3. HK LOTTO (live Prize I)
  if (hkLottoRes.status === 'fulfilled') {
    const parsed = parseRankcrackPrize(
      hkLottoRes.value,
      /^prize\s*(?:i|1)$|^1st\s*prize$/i
    );
    if (parsed) {
      sources.push('rankcrack:hk-lotto');
      categories['hk-lotto'] = {
        label: 'HK LOTTO',
        columns: ['Tanggal', 'HK LOTTO 4D', 'HK LOTTO'],
        rows: [
          {
            Tanggal: parsed.date,
            'HK LOTTO 4D': '-',
            'HK LOTTO': parsed.value,
          },
        ],
      };
    }
  }

  const overlay: LiveResultsOverlay = {
    fetched_at_wib: formatWibNow(),
    sources,
    categories,
  };

  if (sources.length > 0) {
    cacheData = overlay;
    cacheTimestampMs = now;
  }
  return overlay;
}
