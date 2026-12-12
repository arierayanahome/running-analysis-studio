import type { StudioDB } from './db'
import type { Session } from './types'

export interface SessionSummary {
  id: string
  date: string
  videoName: string
  cameraAngle: Session['cameraAngle']
  analysisStatus: Session['analysisStatus']
  createdAt: number
}

export interface DashboardSummary {
  totalSessions: number
  completedSessions: number
  latest: SessionSummary | null
  recent: SessionSummary[]
}

function toSummary(s: Session): SessionSummary {
  return {
    id: s.id,
    date: s.date,
    videoName: s.videoName,
    cameraAngle: s.cameraAngle,
    analysisStatus: s.analysisStatus,
    createdAt: s.createdAt,
  }
}

/**
 * Ringkasan untuk Dashboard.
 * Sengaja ringan: hanya count + N sesi terbaru. Tidak memuat hasil analisis
 * maupun landmark (spesifikasi §5 Module 1).
 */
export async function getDashboardSummary(db: StudioDB, recentLimit = 5): Promise<DashboardSummary> {
  const [totalSessions, completedSessions, recentRows] = await Promise.all([
    db.sessions.count(),
    db.sessions.where('analysisStatus').equals('completed').count(),
    db.sessions.orderBy('createdAt').reverse().limit(recentLimit).toArray(),
  ])
  const recent = recentRows.map(toSummary)
  return {
    totalSessions,
    completedSessions,
    latest: recent[0] ?? null,
    recent,
  }
}

/** Daftar sesi untuk halaman History, terbaru dulu, dengan paginasi. */
export async function listSessions(db: StudioDB, offset = 0, limit = 50): Promise<SessionSummary[]> {
  const rows = await db.sessions.orderBy('createdAt').reverse().offset(offset).limit(limit).toArray()
  return rows.map(toSummary)
}
