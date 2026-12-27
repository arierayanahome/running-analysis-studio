/**
 * Perbandingan antar-sesi (Phase 5 tahap 2).
 *
 * - Keterbandingan dinilai dari sudut kamera, FPS efektif, kamera bergerak, kualitas video.
 * - Delta "berubah" hanya bila |b − a| melebihi variasi gabungan kedua sesi (dan resolusi
 *   minimum satuan). Metrik Low/Insufficient tidak dibandingkan.
 * - Bahasa netral: naik/turun, bukan membaik/memburuk.
 */
import type { Metric } from '../biomechanics/types'
import type { CameraAngle, Session } from '../storage/types'
import type { ComparabilityResult, MetricComparison, SessionWithMetrics } from './types'
import { PACE_GAP_MAX, paceGap } from './videoRun'

/** Resolusi minimum per satuan: selisih lebih kecil dari ini tidak dianggap perubahan. */
export const MIN_DELTA: Record<string, number> = {
  '°': 2,
  spm: 3,
  '%': 2,
  ms: 15,
  '% tungkai': 5,
  '% bahu': 5,
}
/** Batas FPS: di bawah ini event gait ±1 frame cukup kasar (selaras mesin biomekanika). */
const FPS_CLASS = 50

const viewOf = (a: CameraAngle) => (a === 'side-left' || a === 'side-right' ? 'side' : a === 'front' || a === 'rear' ? 'frontal' : 'unknown')
const fpsOf = (s: Session) => s.bioSummary?.effectiveFps ?? s.qualitySummary?.analysisFps ?? s.sourceFps ?? null

export function comparability(a: Session, b: Session): ComparabilityResult {
  const va = viewOf(a.cameraAngle)
  const vb = viewOf(b.cameraAngle)
  if (va === 'unknown' || vb === 'unknown') return { level: 'not-comparable', reasons: ['Sudut kamera salah satu sesi tidak diketahui.'] }
  if (va !== vb) return { level: 'not-comparable', reasons: ['Sudut pandang berbeda (samping vs depan/belakang): metrik yang diukur berbeda.'] }

  const reasons: string[] = []
  if (a.cameraAngle !== b.cameraAngle) reasons.push('Kamera di sisi berbeda: sisi tubuh yang terdekat kamera berbeda, metrik per sisi kurang sebanding.')
  const fa = fpsOf(a)
  const fb = fpsOf(b)
  if (fa === null || fb === null) reasons.push('FPS salah satu sesi tidak diketahui.')
  else if (fa >= FPS_CLASS !== fb >= FPS_CLASS || Math.max(fa, fb) / Math.min(fa, fb) > 1.5)
    reasons.push(`FPS berbeda (${Math.round(fa)} vs ${Math.round(fb)}): resolusi waktu event tidak sama.`)
  const ma = a.bioSummary?.cameraMoving ?? null
  const mb = b.bioSummary?.cameraMoving ?? null
  if (ma !== null && mb !== null && ma !== mb) reasons.push('Satu sesi direkam dengan kamera bergerak.')
  const qa = a.qualitySummary?.overall ?? null
  const qb = b.qualitySummary?.overall ?? null
  if (qa === null || qb === null) reasons.push('Ringkasan kualitas video salah satu sesi tidak tersedia.')
  else if (qa !== qb) reasons.push('Status kualitas video berbeda.')
  if (a.bioSummary?.viewConsistent === false || b.bioSummary?.viewConsistent === false)
    reasons.push('Posisi tubuh di salah satu sesi tidak cocok dengan sudut kamera yang dipilih.')
  return { level: reasons.length ? 'partial' : 'comparable', reasons }
}

const usable = (m: Metric | null | undefined): m is Metric & { value: number } =>
  !!m && m.value !== null && Number.isFinite(m.value) && (m.confidence === 'high' || m.confidence === 'medium')

export function compareMetric(a: Metric | null, b: Metric | null): Omit<MetricComparison, 'key' | 'label' | 'unit' | 'category'> {
  const base = { a, b, delta: null, threshold: null }
  if (!a || !b) return { ...base, status: 'not-compared', reason: 'Hanya ada di salah satu sesi.' }
  if (a.value === null || b.value === null) return { ...base, status: 'not-compared', reason: 'Nilai tidak diketahui di salah satu sesi.' }
  if (!usable(a) || !usable(b)) return { ...base, status: 'not-compared', reason: 'Confidence Low/Insufficient di salah satu sesi.' }
  const delta = b.value - a.value
  const threshold = Math.max(Math.hypot(a.variation ?? 0, b.variation ?? 0), MIN_DELTA[a.unit] ?? 0)
  return { a, b, delta, threshold, status: Math.abs(delta) > threshold ? 'changed' : 'no-change', reason: null }
}

/** Bandingkan semua metrik dua sesi (a = lebih lama, b = lebih baru). */
export function compareSessions(a: SessionWithMetrics, b: SessionWithMetrics): { comparability: ComparabilityResult; metrics: MetricComparison[] } {
  const comp = comparability(a.session, b.session)
  const keys: string[] = []
  for (const m of [...a.metrics, ...b.metrics]) if (!keys.includes(m.key)) keys.push(m.key)
  const find = (s: SessionWithMetrics, k: string) => s.metrics.find((m) => m.key === k) ?? null
  const metrics = keys.map((key) => {
    const ma = find(a, key)
    const mb = find(b, key)
    const ref = (mb ?? ma)!
    const head = { key, label: ref.label, unit: ref.unit, category: ref.category }
    if (comp.level === 'not-comparable') return { ...head, a: ma, b: mb, delta: null, threshold: null, status: 'not-compared' as const, reason: 'Sesi tidak sebanding.' }
    return { ...head, ...compareMetric(ma, mb) }
  })
  return { comparability: comp, metrics }
}

/** Urutkan dua sesi: yang lebih lama lebih dulu. */
export function chronological<T extends { session: Session }>(x: T, y: T): [T, T] {
  const kx = `${x.session.date}|${String(x.session.createdAt).padStart(15, '0')}`
  const ky = `${y.session.date}|${String(y.session.createdAt).padStart(15, '0')}`
  return kx <= ky ? [x, y] : [y, x]
}

/**
 * 14X: sesi terakhir (yang punya metrik) vs sesi sebelumnya dengan sudut pandang yang sama.
 * `list` boleh urutan apa pun. Bila tidak ada pembanding → prev & result null (tanpa angka karangan).
 * Sesi dengan sisi kamera yang sama (mis. samping kanan) diutamakan; bila tidak ada, sisi lain dari sudut pandang yang sama.
 */
export function latestVsPrevious(list: readonly SessionWithMetrics[]): {
  latest: SessionWithMetrics
  prev: SessionWithMetrics | null
  result: ReturnType<typeof compareSessions> | null
  /** v0.10.97: sesi sudut sama yang dilewati karena pace selisih > PACE_GAP_MAX dtk/km */
  skippedPace: SessionWithMetrics[]
} | null {
  const withM = list.filter((s) => s.metrics.length > 0)
  if (!withM.length) return null
  const sorted = [...withM].sort((x, y) => (chronological(x, y)[0] === x ? 1 : -1))
  const latest = sorted[0]!
  const view = viewOf(latest.session.cameraAngle)
  if (view === 'unknown') return { latest, prev: null, result: null, skippedPace: [] }
  const sameView = sorted.slice(1).filter((s) => viewOf(s.session.cameraAngle) === view)
  // bentuk lari berubah di pace berbeda: lewati sesi yang pace-nya diketahui & selisih > 20 dtk/km
  const far = (s: SessionWithMetrics) => (paceGap(s.session.run, latest.session.run) ?? 0) > PACE_GAP_MAX
  const older = sameView.filter((s) => !far(s))
  const prev = older.find((s) => s.session.cameraAngle === latest.session.cameraAngle) ?? older[0] ?? null
  // hanya sesi yang lebih baru dari pembanding terpilih (yang "seharusnya" dipakai) yang disebut
  const cut = prev ? sameView.indexOf(prev) : sameView.length
  const skippedPace = sameView.slice(0, cut).filter(far)
  return { latest, prev, result: prev ? compareSessions(prev, latest) : null, skippedPace }
}
