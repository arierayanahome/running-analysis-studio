/**
 * 10Q: hasil lari hari ini (dari rekaman/ringkasan aktivitas) dibanding rencana sesi.
 * Hanya angka & perbandingan — bukan penilaian bagus/buruk. Nilai yang tidak ada → null ("—").
 */
import type { Activity } from '../storage/types'

export interface ActualRun {
  id: string
  name: string
  km: number | null
  sec: number | null
  paceSec: number | null
  avgHr: number | null
}
export interface DayActual {
  runs: ActualRun[]
  km: number | null
  sec: number | null
  paceSec: number | null
  /** rata-rata HR tertimbang waktu dari lari yang punya HR */
  avgHr: number | null
}

const RUN = new Set<Activity['sport']>(['run', 'trail-run', 'virtual-run'])
/** toleransi pace terhadap rentang target (dtk/km) */
export const PACE_TOL = 5

/** Lari pada tanggal `date` (urut jam mulai). null bila tidak ada. */
export function dayActual(activities: readonly Activity[], date: string): DayActual | null {
  const list = activities.filter((a) => a.date === date && RUN.has(a.sport)).sort((a, b) => a.startTime - b.startTime)
  if (!list.length) return null
  const runs = list.map((a): ActualRun => {
    const sec = a.movingSec ?? a.elapsedSec ?? null
    const km = a.distanceKm && a.distanceKm > 0 ? a.distanceKm : null
    return { id: a.id, name: a.name || 'Lari', km, sec, paceSec: km && sec ? sec / km : null, avgHr: a.avgHr ?? null }
  })
  const kmList = runs.filter((r) => r.km !== null)
  const km = kmList.length ? kmList.reduce((t, r) => t + r.km!, 0) : null
  const secList = runs.filter((r) => r.sec !== null)
  const sec = secList.length ? secList.reduce((t, r) => t + r.sec!, 0) : null
  // pace total hanya dari lari yang punya jarak & waktu
  const both = runs.filter((r) => r.km !== null && r.sec !== null)
  const paceSec = both.length ? both.reduce((t, r) => t + r.sec!, 0) / both.reduce((t, r) => t + r.km!, 0) : null
  const hr = runs.filter((r) => r.avgHr !== null && r.sec !== null)
  const avgHr = hr.length ? Math.round(hr.reduce((t, r) => t + r.avgHr! * r.sec!, 0) / hr.reduce((t, r) => t + r.sec!, 0)) : runs.find((r) => r.avgHr !== null)?.avgHr ?? null
  return { runs, km, sec, paceSec, avgHr }
}

export type PaceVs = 'in' | 'fast' | 'slow'
/** Pace aktual vs rentang target [cepat, lambat] ± toleransi. null bila salah satu tidak ada. */
export function paceVsTarget(pace: number | null, target: [number, number] | null): PaceVs | null {
  if (pace === null || !target) return null
  const lo = Math.min(...target) - PACE_TOL
  const hi = Math.max(...target) + PACE_TOL
  return pace < lo ? 'fast' : pace > hi ? 'slow' : 'in'
}
export const PACE_VS_LABEL: Record<PaceVs, string> = { in: 'masuk target', fast: 'lebih cepat dari target', slow: 'lebih lambat dari target' }

/** Selisih jarak aktual − target (km, 1 desimal). */
export function kmDiff(km: number | null, target: number | null): number | null {
  if (km === null || target === null) return null
  return Math.round((km - target) * 10) / 10
}
