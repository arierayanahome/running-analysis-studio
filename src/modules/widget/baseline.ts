/**
 * 11K: angka pembanding "bulan lalu" di Progres lari & widget dibekukan.
 *
 * Dulu nilai akhir bulan lalu (VO2max, VDOT, threshold, HR di pace easy, prediksi 5K) dihitung ulang setiap kali,
 * memakai parameter yang ikut berubah dengan lari BULAN INI (HR maks terestimasi, pita pace easy, jenis lari).
 * Akibatnya impor GPX baru menggeser angka bulan lalu juga. Sekarang nilai itu disimpan sekali per bulan dan
 * hanya dihitung ulang bila data s.d. akhir bulan lalu berubah (impor lari lama, hapus lari, ganti HR maks/istirahat).
 */
import type { Activity, ActivityStream } from '../storage/types'

export const BASELINE_KEY = 'progressBaseline'

export interface BaselineValues {
  vo2: number | null
  vdot: number | null
  ltPace: number | null
  hrEasy: number | null
  p5: number | null
}
export interface Baseline {
  /** bulan pembanding (yyyy-mm) */
  ym: string
  sig: string
  v: BaselineValues
}

/** Sidik data s.d. `end` (inklusif) + setelan fisiologi yang memengaruhi hitungan. */
export function baselineSig(
  activities: readonly Pick<Activity, 'id' | 'date' | 'startTime' | 'distanceKm' | 'avgHr' | 'runType'>[],
  streams: readonly Pick<ActivityStream, 'activityId'>[],
  end: string,
  physio: { maxHr?: number | null; restHr?: number | null; lthr?: number | null; ageMax?: number | null },
): string {
  const ids = new Set<string>()
  let n = 0
  let h = 0
  for (const a of activities) {
    if (a.date > end) continue
    ids.add(a.id)
    n++
    h = (h * 31 + (a.startTime % 1_000_000_007) + Math.round((a.distanceKm ?? 0) * 1000) + (a.avgHr ?? 0) + (a.runType?.type.length ?? 0)) % 2_147_483_647
  }
  const s = streams.filter((x) => ids.has(x.activityId)).length
  return `${n}:${s}:${h}:${physio.maxHr ?? ''}:${physio.restHr ?? ''}:${physio.lthr ?? ''}:${physio.ageMax ?? ''}`
}

/** Pakai nilai tersimpan bila bulan & sidiknya sama; selain itu pakai hasil hitung dan minta disimpan. */
export function pickBaseline(stored: unknown, ym: string, sig: string, computed: BaselineValues): { v: BaselineValues; save: Baseline | null } {
  const b = stored as Partial<Baseline> | null
  if (b && typeof b === 'object' && b.ym === ym && b.sig === sig && b.v && typeof b.v === 'object') return { v: b.v, save: null }
  return { v: computed, save: { ym, sig, v: computed } }
}
