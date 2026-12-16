/**
 * Penyimpanan hasil deteksi pose (Phase 3). Video tidak pernah disimpan:
 * hanya metadata sesi + landmark per frame.
 */
import type { StudioDB } from './db'
import { newId, SESSION_DATA_VERSION } from './db'
import type { AnalysisResult, LandmarkFrame, Session, SessionBioSummary, SessionPoseSummary, SessionQualitySummary } from './types'

export type PoseFrameInput = Omit<LandmarkFrame, 'id' | 'sessionId'>

const CHUNK = 200

export async function createSession(db: StudioDB, s: Omit<Session, 'id' | 'createdAt'>): Promise<Session> {
  const session: Session = {
    dataVersion: SESSION_DATA_VERSION,
    ...s,
    id: newId(),
    createdAt: Date.now(),
  }
  await db.sessions.add(session)
  return session
}

/** Simpan seluruh frame lalu tandai sesi 'pose-ready' dalam satu transaksi. */
export async function savePoseFrames(db: StudioDB, sessionId: string, frames: readonly PoseFrameInput[]): Promise<void> {
  await db.transaction('rw', db.landmarks, db.sessions, async () => {
    await db.landmarks.where('sessionId').equals(sessionId).delete()
    for (let i = 0; i < frames.length; i += CHUNK) {
      await db.landmarks.bulkAdd(frames.slice(i, i + CHUNK).map((f) => ({ ...f, id: newId(), sessionId })))
    }
    await db.sessions.update(sessionId, { analysisStatus: 'pose-ready' })
  })
}

export async function setSessionStatus(db: StudioDB, sessionId: string, status: Session['analysisStatus']): Promise<void> {
  await db.sessions.update(sessionId, { analysisStatus: status })
}

/** Hapus sesi beserta seluruh data turunannya (jurnal terkait dilepas tautannya, tidak dihapus). */
export async function deleteSession(db: StudioDB, sessionId: string): Promise<void> {
  await db.transaction('rw', [db.sessions, db.landmarks, db.analysisResults, db.performanceJournal], async () => {
    await db.landmarks.where('sessionId').equals(sessionId).delete()
    await db.analysisResults.where('sessionId').equals(sessionId).delete()
    // Catatan jurnal tetap ada; hanya tautannya ke sesi yang dilepas.
    await db.performanceJournal.where('sessionId').equals(sessionId).modify({ sessionId: null })
    await db.sessions.delete(sessionId)
  })
}

/**
 * Bersihkan sesi 'processing' yang tertinggal (aplikasi ditutup/crash di tengah analisis).
 * Hanya yang lebih tua dari `olderThanMs` agar analisis di tab lain yang masih jalan tidak tersentuh.
 */
export async function deleteStaleProcessing(db: StudioDB, olderThanMs = 30 * 60_000, now = Date.now()): Promise<number> {
  const stale = await db.sessions.filter((s) => s.analysisStatus === 'processing' && now - s.createdAt > olderThanMs).primaryKeys()
  for (const id of stale) await deleteSession(db, id)
  return stale.length
}

export async function loadPoseFrames(db: StudioDB, sessionId: string): Promise<LandmarkFrame[]> {
  return db.landmarks.where('[sessionId+timestamp]').between([sessionId, -Infinity], [sessionId, Infinity]).toArray()
}

export type AnalysisResultInput = Omit<AnalysisResult, 'id' | 'sessionId'>

/** Ganti seluruh hasil metrik sesi lalu tandai 'completed' (satu transaksi). */
export async function saveAnalysisResults(db: StudioDB, sessionId: string, results: readonly AnalysisResultInput[]): Promise<void> {
  await db.transaction('rw', db.analysisResults, db.sessions, async () => {
    // Sesi sudah dihapus pengguna (mis. dari Riwayat) saat Studio masih terbuka: jangan buat data yatim.
    if (!(await db.sessions.get(sessionId))) return
    await db.analysisResults.where('sessionId').equals(sessionId).delete()
    if (results.length) await db.analysisResults.bulkAdd(results.map((r) => ({ ...r, id: newId(), sessionId })))
    await db.sessions.update(sessionId, { analysisStatus: 'completed' })
  })
}

export async function loadAnalysisResults(db: StudioDB, sessionId: string): Promise<AnalysisResult[]> {
  return db.analysisResults.where('sessionId').equals(sessionId).toArray()
}

export interface SessionSummaryPatch {
  qualitySummary?: SessionQualitySummary | null
  poseSummary?: SessionPoseSummary | null
  bioSummary?: SessionBioSummary | null
  cameraAngle?: Session['cameraAngle']
}

/** Simpan ringkasan analisis pada sesi (dipanggil Studio setelah pose/biomekanika/Quality Check). */
export async function updateSessionSummary(db: StudioDB, sessionId: string, patch: SessionSummaryPatch): Promise<void> {
  const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined))
  if (Object.keys(clean).length) await db.sessions.update(sessionId, clean)
}

export async function setSessionNotes(db: StudioDB, sessionId: string, notes: string): Promise<void> {
  await db.sessions.update(sessionId, { notes })
}

export async function getSession(db: StudioDB, sessionId: string): Promise<Session | undefined> {
  return db.sessions.get(sessionId)
}
