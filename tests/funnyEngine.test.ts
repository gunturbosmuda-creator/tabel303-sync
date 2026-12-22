import assert from 'node:assert/strict';
import {
  assertFunnyOutput4D,
  funnyEngine,
  normalizeFunnySourceKey,
  runFunnyLogic,
} from '../src/engines/funnyEngine';
import type { FunnySourceKey, FunnySourceSnapshot } from '../src/engines/types';

function makeSnapshot(
  key: FunnySourceKey,
  hotNumber: string,
  coldNumber: string
): FunnySourceSnapshot {
  return {
    key,
    label: key.toUpperCase(),
    periodLabel: 'Desember 2026',
    firstDate: '01-12-2026',
    lastDate: '22-12-2026',
    drawCount: 20,
    quotas: {
      [hotNumber]: 'merah',
      [coldNumber]: 'putih',
      '42': 'biru',
      '88': 'kuning',
    },
    counts: { putih: 40, biru: 35, merah: 20, kuning: 5 },
    hotSpots: [{ number: hotNumber, count: 4 }],
    belum: [coldNumber],
    available: true,
  };
}

// 1. Alias normalization
assert.equal(normalizeFunnySourceKey('bos lotto'), 'lotto');
assert.equal(normalizeFunnySourceKey('HK_LOTTO'), 'lotto');
assert.equal(normalizeFunnySourceKey('Bos Pools'), 'pools');
assert.equal(normalizeFunnySourceKey('hk pools'), 'pools');
assert.equal(normalizeFunnySourceKey('BOS SGP'), 'sgp');
assert.equal(normalizeFunnySourceKey('bos_sgp'), 'sgp');
assert.equal(normalizeFunnySourceKey('sdy'), 'sdy');
assert.equal(normalizeFunnySourceKey('sdy6d'), 'sdy_6d');
assert.equal(normalizeFunnySourceKey('SDY 6D'), 'sdy_6d');
assert.equal(normalizeFunnySourceKey('hk6d'), 'hk_6d');
assert.equal(normalizeFunnySourceKey('hk 6d'), 'hk_6d');
assert.equal(normalizeFunnySourceKey('unknown_source'), null);

// 2. Sumber lengkap (termasuk alias)
const fullRes = runFunnyLogic({
  periode: 'Desember 2026',
  syncedAt: '2026-12-22 14:31:50 WIB',
  sources: {
    'BOS LOTTO': makeSnapshot('lotto', '11', '37'),
    'hk pools': makeSnapshot('pools', '22', '48'),
    bos_sgp: makeSnapshot('sgp', '33', '59'),
    sdy: makeSnapshot('sdy', '44', '61'),
    sdy6d: makeSnapshot('sdy_6d', '55', '73'),
    'hk 6d': makeSnapshot('hk_6d', '66', '84'),
  },
  lastResult: '1234',
  totalUnitCap: 600,
  stopLossPct: 30,
});
assert.equal(fullRes.sourcesUsed.length, 6);
assert.equal(fullRes.missingSources.length, 0);
assert.equal(fullRes.usedFallback, false);
assert.equal(fullRes.effectiveCapAfterStopLoss, 420);
assert.equal(fullRes.suggestedUnitPerPair, 70);
assert.match(fullRes.code4D, /^\d{4}$/);
assert.equal(
  assertFunnyOutput4D(funnyEngine.formatCopySummary(fullRes, {} as never)),
  fullRes.code4D
);

// Determinism: input identik -> output & seedHash identik
const fullResRepeat = runFunnyLogic({
  periode: 'Desember 2026',
  syncedAt: '2026-12-22 14:31:50 WIB',
  sources: {
    'BOS LOTTO': makeSnapshot('lotto', '11', '37'),
    'hk pools': makeSnapshot('pools', '22', '48'),
    bos_sgp: makeSnapshot('sgp', '33', '59'),
    sdy: makeSnapshot('sdy', '44', '61'),
    sdy6d: makeSnapshot('sdy_6d', '55', '73'),
    'hk 6d': makeSnapshot('hk_6d', '66', '84'),
  },
  lastResult: '1234',
  totalUnitCap: 600,
  stopLossPct: 30,
});
assert.equal(fullResRepeat.code4D, fullRes.code4D);
assert.equal(fullResRepeat.seedHash, fullRes.seedHash);

// 3. Sebagian sumber hilang (tanpa throw error)
const partialRes = runFunnyLogic({
  periode: 'Desember 2026',
  syncedAt: '2026-12-22 14:35:00 WIB',
  sources: {
    sdy: makeSnapshot('sdy', '09', '27'),
    pools: makeSnapshot('pools', '18', '64'),
  },
  totalUnitCap: 600,
  stopLossPct: 30,
});
assert.equal(partialRes.usedFallback, false);
assert.deepEqual(partialRes.sourcesUsed, ['pools', 'sdy']);
assert.deepEqual(partialRes.missingSources, ['lotto', 'sgp', 'sdy_6d', 'hk_6d']);
assert.match(partialRes.code4D, /^\d{4}$/);

// 4. Kosong total (fallback aktif, tanpa throw error)
const emptyRes = runFunnyLogic({
  periode: 'Desember 2026',
  syncedAt: '2026-12-22 14:40:00 WIB',
  sources: {},
  lastResult: '9876',
  totalUnitCap: 600,
  stopLossPct: 30,
});
assert.equal(emptyRes.usedFallback, true);
assert.equal(emptyRes.sourcesUsed.length, 0);
assert.equal(emptyRes.missingSources.length, 6);
assert.match(emptyRes.code4D, /^\d{4}$/);
assert.notEqual(emptyRes.code4D, '9876');
assert.ok(!/^(\d)\1{3}$/.test(emptyRes.code4D));

// 5. Klik sync berulang (timestamp & lastResult berubah -> seedHash berubah & anti-duplikasi)
const sync1 = runFunnyLogic({
  periode: 'Desember 2026',
  syncedAt: '2026-12-22 14:45:00 WIB',
  sources: {
    sdy: makeSnapshot('sdy', '09', '27'),
    lotto: makeSnapshot('lotto', '15', '53'),
  },
  lastResult: null,
  totalUnitCap: 600,
  stopLossPct: 30,
});
const sync2 = runFunnyLogic({
  periode: 'Desember 2026',
  syncedAt: '2026-12-22 14:46:10 WIB',
  sources: {
    sdy: makeSnapshot('sdy', '09', '27'),
    lotto: makeSnapshot('lotto', '15', '53'),
  },
  lastResult: sync1.code4D,
  totalUnitCap: 600,
  stopLossPct: 30,
});
assert.notEqual(sync1.seedHash, sync2.seedHash);
assert.notEqual(sync1.code4D, sync2.code4D);
assert.match(sync2.code4D, /^\d{4}$/);

// Strict copy guard rejects non-4-digit outputs
assert.throws(() => assertFunnyOutput4D('4829 extra'));
assert.throws(() => assertFunnyOutput4D('123'));
assert.throws(() => assertFunnyOutput4D('abcd'));

console.log('funnyEngine tests passed:', {
  full: `${fullRes.code4D} (${fullRes.seedHash})`,
  partial: `${partialRes.code4D} (${partialRes.sourcesUsed.length}/6)`,
  empty: `${emptyRes.code4D} (fallback=${emptyRes.usedFallback})`,
  resync: `${sync1.code4D} -> ${sync2.code4D}`,
});
