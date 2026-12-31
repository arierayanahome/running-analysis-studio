/**
 * "Farm data": satu titik per lari dari rekaman detail (dipakai tren progres). Hanya data faktual;
 * `comparable` menandai lari usaha rata yang layak dibandingkan untuk efisiensi.
 */
import type { Activity, RunType } from '../storage/types'
import type { StreamAnalysis } from './analyze'
import { STEADY_TYPES } from './classify'

export interface RunPoint {
  activityId: string
  date: string
  name: string
  distanceKm: number
  paceSec: number | null
  hr: number | null
  /** Efisiensi aerobik: meter per menit per denyut (lebih tinggi = lebih cepat di HR yang sama) */
  ef: number | null
  /** Jenis lari: dikonfirmasi pengguna, atau saran otomatis */
  runType: RunType
  runTypeConfirmed: boolean
  /** true = lari dengan usaha rata (cocok dibandingkan untuk EF) */
  comparable: boolean
  decouplingPct: number | null
  best1k: number | null
  best5k: number | null
}

/** type: jenis efektif (dikonfirmasi atau saran). Fartlek/interval/tempo/progresif/lari-jalan tidak dibandingkan untuk EF. */
export function runPoint(a: Activity, an: StreamAnalysis, type: RunType = a.runType?.type ?? 'easy'): RunPoint {
  const speedMpm = an.movingSec > 0 ? an.distanceM / (an.movingSec / 60) : 0
  const comparable =
    STEADY_TYPES.has(type) && an.distanceM >= 3000 && an.hr !== null && an.hr.coveragePct >= 80 && an.paceCvPct !== null && an.paceCvPct <= 10 && (an.confidence === 'high' || an.confidence === 'medium')
  return {
    activityId: a.id,
    date: a.date,
    name: a.name,
    distanceKm: Math.round(an.distanceM / 100) / 10,
    paceSec: an.avgPaceSec,
    hr: an.hr?.avg ?? null,
    ef: an.hr && speedMpm > 0 ? Math.round((speedMpm / an.hr.avg) * 100) / 100 : null,
    runType: type,
    runTypeConfirmed: a.runType !== undefined,
    comparable,
    decouplingPct: an.decoupling?.pct ?? null,
    best1k: an.best.find((b) => b.distM === 1000)?.timeSec ?? null,
    best5k: an.best.find((b) => b.distM === 5000)?.timeSec ?? null,
  }
}
