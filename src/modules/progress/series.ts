/**
 * Deret waktu satu metrik untuk grafik progres. Hanya sesi dalam SATU kelompok
 * sudut kamera (sebanding); garis hanya menyambung titik High/Medium.
 */
import type { CameraAngle } from '../storage/types'
import type { SeriesPoint, SessionWithMetrics } from './types'

export type AngleGroup = Exclude<CameraAngle, 'unknown'>

export function sortChrono<T extends SessionWithMetrics>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => a.session.date.localeCompare(b.session.date) || a.session.createdAt - b.session.createdAt)
}

export function buildSeries(list: readonly SessionWithMetrics[], key: string, angle: AngleGroup): SeriesPoint[] {
  return sortChrono(list.filter((s) => s.session.cameraAngle === angle)).flatMap(({ session, metrics }) => {
    const m = metrics.find((x) => x.key === key)
    if (!m) return []
    const usable = m.value !== null && (m.confidence === 'high' || m.confidence === 'medium')
    return [{ sessionId: session.id, date: session.date, createdAt: session.createdAt, value: m.value, confidence: m.confidence, usable }]
  })
}

/** Metrik yang punya nilai High/Medium di ≥ 1 sesi kelompok ini (pilihan grafik). */
export function chartableKeys(list: readonly SessionWithMetrics[], angle: AngleGroup): { key: string; label: string; unit: string; points: number }[] {
  const out = new Map<string, { key: string; label: string; unit: string; points: number }>()
  for (const { session, metrics } of list) {
    if (session.cameraAngle !== angle) continue
    for (const m of metrics) {
      if (m.value === null || (m.confidence !== 'high' && m.confidence !== 'medium')) continue
      const e = out.get(m.key) ?? { key: m.key, label: m.label, unit: m.unit, points: 0 }
      e.points++
      out.set(m.key, e)
    }
  }
  return [...out.values()]
}

/** Kelompok sudut kamera yang punya sesi, terbanyak dulu. */
export function angleGroups(list: readonly SessionWithMetrics[]): { angle: AngleGroup; count: number }[] {
  const c = new Map<AngleGroup, number>()
  for (const { session } of list) if (session.cameraAngle !== 'unknown') c.set(session.cameraAngle, (c.get(session.cameraAngle) ?? 0) + 1)
  return [...c.entries()].map(([angle, count]) => ({ angle, count })).sort((a, b) => b.count - a.count)
}
