/**
 * Penyimpanan hasil deteksi pose (Phase 3). Video tidak pernah disimpan:
 * hanya metadata sesi + landmark per frame.
 */
import type { StudioDB } from './db'
import { newId } from './db'
import type { LandmarkFrame, Session } from './types'

export type PoseFrameInput = Omit<LandmarkFrame, 'id' | 'sessionId'>

const CHUNK = 200

export async function createSession(db: StudioDB, s: Omit<Session, 'id' | 'createdAt'>): Promise<Session> {
  const session: Session = { ...s, id: newId(), createdAt: Date.now() }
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

/** Hapus sesi beserta seluruh data turunannya. */
export async function deleteSession(db: StudioDB, sessionId: string): Promise<void> {
  await db.transaction('rw', db.sessions, db.landmarks, db.analysisResults, async () => {
    await db.landmarks.where('sessionId').equals(sessionId).delete()
    await db.analysisResults.where('sessionId').equals(sessionId).delete()
    await db.sessions.delete(sessionId)
  })
}

export async function loadPoseFrames(db: StudioDB, sessionId: string): Promise<LandmarkFrame[]> {
  return db.landmarks.where('[sessionId+timestamp]').between([sessionId, -Infinity], [sessionId, Infinity]).toArray()
}
