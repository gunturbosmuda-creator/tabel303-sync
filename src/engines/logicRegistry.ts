import { crowdEngine } from './crowdEngine';
import { funnyEngine } from './funnyEngine';
import { hedgeEngine } from './hedgeEngine';
import { lowestPayoutEngine } from './lowestPayoutEngine';
import type { PredixLogicEngine } from './types';

/**
 * Registry plugin logika Predix.
 * Untuk menambah logika baru di masa depan (mis. logika_frekuensi, logika_ekor),
 * cukup buat file engine baru di src/engines/ yang memenuhi kontrak PredixLogicEngine,
 * lalu daftarkan ke array PREDIX_ENGINES di bawah tanpa mengubah struktur utama UI.
 */
export const PREDIX_ENGINES: PredixLogicEngine[] = [
  hedgeEngine as unknown as PredixLogicEngine,
  crowdEngine as unknown as PredixLogicEngine,
  lowestPayoutEngine as unknown as PredixLogicEngine,
  funnyEngine as unknown as PredixLogicEngine,
];

export function getPredixEngineById(id: string): PredixLogicEngine {
  return PREDIX_ENGINES.find((e) => e.id === id) ?? PREDIX_ENGINES[0];
}
