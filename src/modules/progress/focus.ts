/**
 * v0.10.97: "rekam ulang setelah drill" & kemajuan fokus perbaikan.
 * - Fokus = area perbaikan teratas laporan (sama dengan kartu "Fokus berikutnya"); hanya bila data memadai.
 * - Pengingat muncul ≥ 28 hari setelah sesi berfokus, bila belum ada sesi baru dengan sudut pandang yang sama.
 * - Kemajuan: "tidak lagi di luar kisaran umum" hanya bila metrik fokus di sesi baru High/Medium dan temuan
 *   yang sama tidak muncul lagi; bila masih muncul → "masih di luar kisaran"; selain itu "belum bisa dinilai".
 */
import { generateFindings, recommendDrills } from '../report'
import type { Finding } from '../report/types'
import { chronological, compareMetric, comparability } from './compare'
import type { MetricComparison, SessionWithMetrics } from './types'

export const RERECORD_DAYS = 28

const viewOf = (a: string) => (a === 'side-left' || a === 'side-right' ? 'side' : a === 'front' || a === 'rear' ? 'frontal' : 'unknown')
const dayMs = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))

export function focusOf(s: SessionWithMetrics): Finding | null {
  const f = generateFindings(s.metrics)
  return f.sufficient ? (f.improvements[0] ?? null) : null
}

export interface RerecordReminder {
  sessionId: string
  date: string
  days: number
  cameraAngle: string
  finding: Finding
  drills: string[]
}

/** Sesi berfokus terbaru (per sudut pandang) yang sudah ≥ 28 hari dan belum direkam ulang. */
export function rerecordReminder(list: readonly SessionWithMetrics[], today: string, dismissed: readonly string[] = []): RerecordReminder | null {
  const sorted = [...list].filter((s) => s.metrics.length).sort((x, y) => (chronological(x, y)[0] === x ? 1 : -1))
  for (let i = 0; i < sorted.length; i++) {
    const s = sorted[i]!
    const view = viewOf(s.session.cameraAngle)
    if (view === 'unknown') continue
    // sudah ada sesi lebih baru dengan sudut pandang sama → fokus sudah "direkam ulang"
    if (sorted.slice(0, i).some((n) => viewOf(n.session.cameraAngle) === view)) continue
    const f = focusOf(s)
    if (!f) continue
    const days = Math.round((dayMs(today) - dayMs(s.session.date)) / 86_400_000)
    if (days < RERECORD_DAYS || dismissed.includes(s.session.id)) continue
    return { sessionId: s.session.id, date: s.session.date, days, cameraAngle: s.session.cameraAngle, finding: f, drills: recommendDrills([f], 2).map((d) => d.drill.name) }
  }
  return null
}

export type FocusStatus = 'resolved' | 'still' | 'unknown'
export interface FocusProgress {
  finding: Finding
  status: FocusStatus
  rows: MetricComparison[]
}

/** Kemajuan fokus sesi `prev` di sesi `latest` (urut waktu). null bila sesi lama tanpa fokus / tidak sebanding. */
export function focusProgress(prev: SessionWithMetrics, latest: SessionWithMetrics): FocusProgress | null {
  const f = focusOf(prev)
  if (!f || comparability(prev.session, latest.session).level === 'not-comparable') return null
  const find = (s: SessionWithMetrics, k: string) => s.metrics.find((m) => m.key === k) ?? null
  const rows = f.metricKeys.map((key) => {
    const a = find(prev, key)
    const b = find(latest, key)
    const ref = (b ?? a)!
    return { key, label: ref.label, unit: ref.unit, category: ref.category, ...compareMetric(a, b) }
  })
  const usableNow = f.metricKeys.every((k) => {
    const m = find(latest, k)
    return !!m && m.value !== null && (m.confidence === 'high' || m.confidence === 'medium')
  })
  const now = generateFindings(latest.metrics)
  const status: FocusStatus = !now.sufficient || !usableNow ? 'unknown' : now.improvements.some((x) => x.id === f.id) ? 'still' : 'resolved'
  return { finding: f, status, rows }
}
