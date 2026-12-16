/** Query sesi + metrik untuk Riwayat, Perbandingan, Grafik, dan Dashboard. */
import { resultToMetric } from '../report/format'
import type { StudioDB } from '../storage/db'
import type { CameraAngle } from '../storage/types'
import type { SessionWithMetrics } from './types'

export interface SessionFilter {
  /** yyyy-mm-dd, inklusif */
  from?: string | null
  to?: string | null
  angle?: CameraAngle | 'side' | 'frontal' | null
}

const matchAngle = (a: CameraAngle, f: SessionFilter['angle']) =>
  !f || (f === 'side' ? a === 'side-left' || a === 'side-right' : f === 'frontal' ? a === 'front' || a === 'rear' : a === f)

/** Sesi (terbaru dulu) beserta metriknya. Tidak memuat landmark. */
export async function loadSessionsWithMetrics(db: StudioDB, filter: SessionFilter = {}, limit = 500): Promise<SessionWithMetrics[]> {
  const from = filter.from || '0000-01-01'
  const to = filter.to || '9999-12-31'
  const sessions = (await db.sessions.where('date').between(from, to, true, true).toArray())
    .filter((s) => matchAngle(s.cameraAngle, filter.angle))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    .slice(0, limit)
  if (!sessions.length) return []
  const results = await db.analysisResults.where('sessionId').anyOf(sessions.map((s) => s.id)).toArray()
  const by = new Map<string, SessionWithMetrics>(sessions.map((s) => [s.id, { session: s, metrics: [] }]))
  for (const r of results) by.get(r.sessionId)?.metrics.push(resultToMetric(r))
  return [...by.values()]
}

export async function loadSessionWithMetrics(db: StudioDB, id: string): Promise<SessionWithMetrics | null> {
  const session = await db.sessions.get(id)
  if (!session) return null
  const results = await db.analysisResults.where('sessionId').equals(id).toArray()
  return { session, metrics: results.map(resultToMetric) }
}
