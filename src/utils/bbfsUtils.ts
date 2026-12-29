export type BbfsSeparator = '*' | ',' | '#' | ' ' | '\n';

export const BBFS_SEPARATORS: Array<{ value: BbfsSeparator; label: string }> = [
  { value: '*', label: '* (Bintang)' },
  { value: ',', label: ', (Koma)' },
  { value: '#', label: '# (Pagar)' },
  { value: ' ', label: 'Spasi' },
  { value: '\n', label: 'Baris Baru' },
];

export interface BbfsSplitResult {
  inputDigits: string;
  list2D: string[];
  list3D: string[];
  list4D: string[];
}

export interface PolaSplitResult {
  list2D: string[];
  list3D: string[];
  list4D: string[];
}

function cleanUniqueDigits(raw: string, maxLen = 10): string {
  const digits = raw.replace(/\D/g, '');
  const seen = new Set<string>();
  let out = '';
  for (const ch of digits) {
    if (seen.has(ch)) continue;
    seen.add(ch);
    out += ch;
    if (out.length >= maxLen) break;
  }
  return out;
}

/**
 * Menghasilkan semua permutasi unik (bolak-balik) dari satu angka string.
 */
function expandBolakBalik(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  for (const item of items) {
    const chars = item.split('');
    const used = new Array<boolean>(chars.length).fill(false);

    const permute = (current: string) => {
      if (current.length === chars.length) {
        if (!seen.has(current)) {
          seen.add(current);
          out.push(current);
        }
        return;
      }
      for (let i = 0; i < chars.length; i += 1) {
        if (used[i]) continue;
        used[i] = true;
        permute(current + chars[i]);
        used[i] = false;
      }
    };

    permute('');
  }

  return out;
}

/**
 * Menghasilkan kombinasi (tanpa bolak-balik) atau permutasi (dengan BB/bolak-balik)
 * untuk panjang `length` dari string digit `digits`.
 */
function generateCombos(
  digits: string[],
  length: number,
  allowTwin: boolean,
  allowBB: boolean
): string[] {
  if (digits.length === 0) return [];
  if (!allowTwin && digits.length < length) return [];

  const results: string[] = [];

  if (allowBB) {
    if (allowTwin) {
      const build = (current: string) => {
        if (current.length === length) {
          results.push(current);
          return;
        }
        for (let i = 0; i < digits.length; i += 1) {
          build(current + digits[i]);
        }
      };
      build('');
    } else {
      const used = new Array<boolean>(digits.length).fill(false);
      const build = (current: string) => {
        if (current.length === length) {
          results.push(current);
          return;
        }
        for (let i = 0; i < digits.length; i += 1) {
          if (used[i]) continue;
          used[i] = true;
          build(current + digits[i]);
          used[i] = false;
        }
      };
      build('');
    }
  } else {
    // Kombinasi non-descending (tanpa urutan bolak-balik)
    const build = (startIdx: number, current: string) => {
      if (current.length === length) {
        results.push(current);
        return;
      }
      for (let i = startIdx; i < digits.length; i += 1) {
        build(allowTwin ? i : i + 1, current + digits[i]);
      }
    };
    build(0, '');
  }

  return results;
}

/**
 * BBFS Generator / Angka Tarung Dalam dengan output 2D, 3D, dan 4D terpisah.
 */
export function generateBbfsSplit(
  rawInput: string,
  allowTwin: boolean,
  allowBB = true
): BbfsSplitResult {
  const inputDigits = cleanUniqueDigits(rawInput, 10);
  const chars = inputDigits.split('');

  return {
    inputDigits,
    list2D: generateCombos(chars, 2, allowTwin, allowBB),
    list3D: generateCombos(chars, 3, allowTwin, allowBB),
    list4D: generateCombos(chars, 4, allowTwin, allowBB),
  };
}

/**
 * Generator Pola AS · KOP · KEPALA · EKOR dengan output 2D, 3D, dan 4D terpisah.
 * Jika allowBB aktif, setiap hasil ikut dibolak-balik (deduplikasi otomatis).
 */
export function generatePolaAsKopKepalaEkor(
  rawAs: string,
  rawKop: string,
  rawKepala: string,
  rawEkor: string,
  allowBB = false
): PolaSplitResult {
  const asArr = cleanUniqueDigits(rawAs, 10).split('');
  const kopArr = cleanUniqueDigits(rawKop, 10).split('');
  const kepalaArr = cleanUniqueDigits(rawKepala, 10).split('');
  const ekorArr = cleanUniqueDigits(rawEkor, 10).split('');

  let list2D: string[] = [];
  if (kepalaArr.length > 0 && ekorArr.length > 0) {
    for (const k of kepalaArr) {
      for (const e of ekorArr) {
        list2D.push(`${k}${e}`);
      }
    }
  }

  let list3D: string[] = [];
  if (kopArr.length > 0 && kepalaArr.length > 0 && ekorArr.length > 0) {
    for (const kp of kopArr) {
      for (const k of kepalaArr) {
        for (const e of ekorArr) {
          list3D.push(`${kp}${k}${e}`);
        }
      }
    }
  }

  let list4D: string[] = [];
  if (
    asArr.length > 0 &&
    kopArr.length > 0 &&
    kepalaArr.length > 0 &&
    ekorArr.length > 0
  ) {
    for (const a of asArr) {
      for (const kp of kopArr) {
        for (const k of kepalaArr) {
          for (const e of ekorArr) {
            list4D.push(`${a}${kp}${k}${e}`);
          }
        }
      }
    }
  }

  if (allowBB) {
    list2D = expandBolakBalik(list2D);
    list3D = expandBolakBalik(list3D);
    list4D = expandBolakBalik(list4D);
  }

  return { list2D, list3D, list4D };
}

export function formatComboList(
  items: string[],
  separator: BbfsSeparator,
  compactSpaces = true
): string {
  if (items.length === 0) return '';
  if (!compactSpaces && separator !== ' ' && separator !== '\n') {
    return items.join(` ${separator} `);
  }
  return items.join(separator);
}

export function sanitizeDigitsInput(raw: string, maxLen = 10): string {
  return cleanUniqueDigits(raw, maxLen);
}
