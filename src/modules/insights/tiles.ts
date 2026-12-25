/**
 * Prediksi 4 jarak untuk Beranda (Phase 9A): 5K, 10K, 21K, 42K.
 *
 * 21K & 42K "terkunci" sampai ada long run yang cukup panjang dalam 8 minggu terakhir — rumus dari jarak
 * pendek terlalu optimis untuk half/full marathon (daya tahan belum teruji), jadi angkanya tidak ditampilkan.
 */
import type { Activity, PlanRace } from '../storage/types'
import type { Confidence } from '../streams/monthly'
import { checkTarget, predict, type PredictInput, type TargetStatus } from './predict'
import { DAY_MS as DAY } from '../../lib/dates'

export const TILE_DISTANCES = [
  { key: '5K', km: 5, unlockKm: null },
  { key: '10K', km: 10, unlockKm: null },
  { key: '21K', km: 21.0975, unlockKm: 15 },
  { key: '42K', km: 42.195, unlockKm: 28 },
] as const
export const UNLOCK_WINDOW_DAYS = 56

export interface RaceTile {
  key: (typeof TILE_DISTANCES)[number]['key']
  km: number
  locked: boolean
  /** syarat buka kunci (km long run) */
  unlockKm: number | null
  /** long run terjauh 8 minggu (km), untuk teks syarat */
  longestKm: number | null
  timeSec: number | null
  range: [number, number] | null
  confidence: Confidence | null
  /** jarak lomba Kejar PB berikutnya */
  next: boolean
  /** status target lomba berikutnya (hanya bila keyakinan bukan rendah) */
  target: TargetStatus | null
}

const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.25, b * 0.03)

export function raceTiles(input: Omit<PredictInput, 'distanceKm'> & { activities: readonly Activity[] }, nextPb: Pick<PlanRace, 'distanceKm' | 'targetSec'> | null): RaceTile[] {
  const from = Date.parse(`${input.asOf}T00:00:00Z`) - UNLOCK_WINDOW_DAYS * DAY
  const to = Date.parse(`${input.asOf}T00:00:00Z`)
  const longest = input.activities.reduce<number | null>((m, a) => {
    const t = Date.parse(`${a.date}T00:00:00Z`)
    if (t < from || t > to || a.distanceKm === null) return m
    return m === null || a.distanceKm > m ? a.distanceKm : m
  }, null)
  return TILE_DISTANCES.map((d) => {
    const locked = d.unlockKm !== null && (longest === null || longest < d.unlockKm)
    const next = !!nextPb && near(nextPb.distanceKm, d.km)
    const base = { key: d.key, km: d.km, locked, unlockKm: d.unlockKm, longestKm: longest === null ? null : Math.round(longest * 10) / 10, next }
    if (locked) return { ...base, timeSec: null, range: null, confidence: null, target: null }
    const p = predict({ ...input, distanceKm: d.km })
    const t = next && nextPb?.targetSec && p.confidence !== 'low' ? checkTarget(p, nextPb.targetSec) : null
    return { ...base, timeSec: p.timeSec, range: p.range, confidence: p.timeSec === null ? null : p.confidence, target: t?.status ?? null }
  })
}
