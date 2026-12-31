import type { StudioDB } from '../storage/db'
import { DEFAULT_RACE_PLAN, RACE_PLANS_KEY, type RacePlans, type RacePlanState } from './race'

/** Ubahan rencana lomba: nilai tetap, atau fungsi dari keadaan TERBARU di database (untuk centang/batal centang). */
export type RacePlanPatch = Partial<RacePlanState> | ((cur: RacePlanState) => Partial<RacePlanState>)

/**
 * 0.11.28 (audit 31 Des nomor 9): baca rencana lomba terbaru dan tulis dalam SATU transaksi. Dulu tampilan
 * menyimpan dari salinan saat render, sehingga dua ketukan cepat bisa menimpa ketukan pertama.
 */
export async function updateRacePlan(db: StudioDB, raceId: string, patch: RacePlanPatch): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const raw = (await db.settings.get(RACE_PLANS_KEY))?.value
    const plans: RacePlans = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as RacePlans) : {}
    const cur: RacePlanState = { ...DEFAULT_RACE_PLAN, ...plans[raceId] }
    const next = typeof patch === 'function' ? patch(cur) : patch
    await db.settings.put({ id: RACE_PLANS_KEY, key: RACE_PLANS_KEY, value: { ...plans, [raceId]: { ...cur, ...next } } })
  })
}

/** Centang ↔ batal centang satu item checklist, dari keadaan terbaru. */
export const toggleChecked =
  (id: string) =>
  (cur: RacePlanState): Partial<RacePlanState> => ({ checked: cur.checked.includes(id) ? cur.checked.filter((x) => x !== id) : [...cur.checked, id] })
