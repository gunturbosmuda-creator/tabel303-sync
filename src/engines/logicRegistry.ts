import { crowd100Engine } from './crowd100Engine';
import { hedge100Engine } from './hedge100Engine';
import type { PredixLogicEngine } from './types';

/**
 * Registry plugin logika Predix.
 * Untuk menambah logika baru di masa depan (mis. logika_frekuensi, logika_ekor),
 * cukup buat file engine baru di src/engines/ yang memenuhi kontrak PredixLogicEngine,
 * lalu daftarkan ke array PREDIX_ENGINES di bawah tanpa mengubah struktur utama UI.
 */
export const PREDIX_ENGINES: PredixLogicEngine[] = [
  hedge100Engine as unknown as PredixLogicEngine,
  crowd100Engine as unknown as PredixLogicEngine,
];

export function getPredixEngineById(id: string): PredixLogicEngine {
  return PREDIX_ENGINES.find((e) => e.id === id) ?? PREDIX_ENGINES[0];
}
