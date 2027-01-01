import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { StudioDB, newId } from './db'
import { createSession, deleteSession, deleteStaleProcessing, loadPoseFrames, savePoseFrames } from './poseRepo'
import { getDashboardSummary, listSessions } from './sessionsRepo'
import { getSetting, setSetting } from './settingsRepo'
import type { Session } from './types'

let db: StudioDB

function session(overrides: Partial<Session> = {}): Session {
  return {
    id: newId(),
    date: '2026-12-01',
    videoName: 'DJI_0001.MP4',
    videoDuration: 12.4,
    videoWidth: 1920,
    videoHeight: 1080,
    sourceFps: null,
    cameraAngle: 'side-left',
    analysisStatus: 'completed',
    createdAt: Date.now(),
    ...overrides,
  }
}

beforeEach(async () => {
  db = new StudioDB(`test-${newId()}`)
  await db.open()
})

afterEach(async () => {
  db.close()
  await db.delete()
})

describe('schema', () => {
  it('memiliki seluruh tabel spesifikasi §14', () => {
    expect(db.tables.map((t) => t.name).sort()).toEqual(['activities', 'analysisResults', 'landmarks', 'performanceJournal', 'sessions', 'settings', 'strengthSessions', 'trainingPlans', 'planWorkouts', 'activityStreams', 'checkins', 'shoes', 'crossSessions', 'battleProfiles', 'checkups', 'parq', 'injuries', 'aiMemories', 'aiChats'].sort())
    expect(db.verno).toBe(13)
  })

  it('menyimpan sourceFps null apa adanya (tidak mengarang nilai)', async () => {
    const s = session({ sourceFps: null })
    await db.sessions.add(s)
    expect((await db.sessions.get(s.id))?.sourceFps).toBeNull()
  })

  it('menyimpan landmark sebagai Float32Array', async () => {
    const data = new Float32Array(33 * 5).fill(0.5)
    await db.landmarks.add({
      id: newId(),
      sessionId: 's1',
      timestamp: 1.04,
      frameIndex: 26,
      landmarkData: data,
      detectionConfidence: 0.9,
      kind: 'pose',
      confidence: 'high',
      bodyComplete: true,
      duplicateOf: null,
    })
    const row = await db.landmarks.where('sessionId').equals('s1').first()
    expect(row?.landmarkData).toBeInstanceOf(Float32Array)
    expect(row?.landmarkData.length).toBe(165)
  })

  it('savePoseFrames menyimpan frame berurutan & menandai sesi pose-ready; deleteSession membersihkan', async () => {
    const s = await createSession(db, {
      date: '2026-12-05',
      videoName: 'a.mp4',
      videoDuration: 10,
      videoWidth: 1920,
      videoHeight: 1080,
      sourceFps: 30,
      cameraAngle: 'side-right',
      analysisStatus: 'processing',
      segmentStart: 0,
      segmentEnd: 1,
    })
    const frames = Array.from({ length: 450 }, (_, i) => ({
      timestamp: (449 - i) / 30,
      frameIndex: 449 - i,
      landmarkData: new Float32Array(0),
      detectionConfidence: 0,
      kind: 'no-pose' as const,
      confidence: 'insufficient' as const,
      bodyComplete: false,
      duplicateOf: null,
    }))
    await savePoseFrames(db, s.id, frames)
    expect((await db.sessions.get(s.id))?.analysisStatus).toBe('pose-ready')
    const loaded = await loadPoseFrames(db, s.id)
    expect(loaded).toHaveLength(450)
    expect(loaded[0]!.frameIndex).toBe(0)
    await deleteSession(db, s.id)
    expect(await db.landmarks.count()).toBe(0)
    expect(await db.sessions.get(s.id)).toBeUndefined()
  })
})

describe('getDashboardSummary', () => {
  it('database kosong -> nol, tanpa data karangan', async () => {
    const s = await getDashboardSummary(db)
    expect(s).toEqual({
      totalSessions: 0,
      completedSessions: 0,
      latest: null,
      recent: [],
    })
  })

  it('menghitung total & selesai, mengurutkan terbaru dulu, membatasi jumlah', async () => {
    for (let i = 0; i < 7; i++) {
      await db.sessions.add(
        session({
          createdAt: 1000 + i,
          videoName: `v${i}.mp4`,
          analysisStatus: i % 2 ? 'completed' : 'draft',
        }),
      )
    }
    const s = await getDashboardSummary(db, 3)
    expect(s.totalSessions).toBe(7)
    expect(s.completedSessions).toBe(3)
    expect(s.recent.map((r) => r.videoName)).toEqual(['v6.mp4', 'v5.mp4', 'v4.mp4'])
    expect(s.latest?.videoName).toBe('v6.mp4')
  })

  it('ringkasan tidak membawa field berat', async () => {
    await db.sessions.add(session())
    const s = await getDashboardSummary(db)
    expect(Object.keys(s.recent[0]!).sort()).toEqual(['analysisStatus', 'cameraAngle', 'createdAt', 'date', 'id', 'videoName'].sort())
  })
})

describe('listSessions', () => {
  it('paginasi offset/limit', async () => {
    for (let i = 0; i < 5; i++) await db.sessions.add(session({ createdAt: i, videoName: `v${i}` }))
    expect((await listSessions(db, 1, 2)).map((s) => s.videoName)).toEqual(['v3', 'v2'])
  })
})

describe('settings', () => {
  it('fallback bila belum ada, lalu upsert', async () => {
    expect(await getSetting(db, 'smoothing', 0.5)).toBe(0.5)
    await setSetting(db, 'smoothing', 0.7)
    await setSetting(db, 'smoothing', 0.8)
    expect(await getSetting(db, 'smoothing', 0)).toBe(0.8)
    expect(await db.settings.count()).toBe(1)
  })
})

describe('schema v2 (Phase 5)', () => {
  it('migrasi v1 → v2 mempertahankan sesi lama dan menandai dataVersion 1', async () => {
    const { default: Dexie } = await import('dexie')
    const name = `mig-${newId()}`
    const v1 = new Dexie(name)
    v1.version(1).stores({
      sessions: 'id, date, createdAt, cameraAngle, analysisStatus',
      analysisResults: 'id, sessionId, [sessionId+category], metricName',
      landmarks: 'id, sessionId, [sessionId+timestamp]',
      performanceJournal: 'id, sessionId, date',
      settings: 'id, &key',
    })
    const old = session()
    await v1.table('sessions').add(old)
    v1.close()

    const v2 = new StudioDB(name)
    await v2.open()
    expect(v2.verno).toBe(13)
    const got = await v2.sessions.get(old.id)
    expect(got?.videoName).toBe(old.videoName)
    expect(got?.dataVersion).toBe(1)
    expect(got?.qualitySummary).toBeUndefined()
    v2.close()
    await v2.delete()
  })

  it('sesi baru bertanda dataVersion 2 dan ringkasan dapat disimpan', async () => {
    const { updateSessionSummary, setSessionNotes, getSession } = await import('./poseRepo')
    const s = await createSession(db, {
      date: '2026-12-10',
      videoName: 'a.mp4',
      videoDuration: 5,
      videoWidth: 1280,
      videoHeight: 720,
      sourceFps: 30,
      cameraAngle: 'side-right',
      analysisStatus: 'processing',
    })
    expect(s.dataVersion).toBe(2)
    await updateSessionSummary(db, s.id, {
      poseSummary: {
        analyzed: 100,
        duplicates: 0,
        unread: 0,
        poseDetectedPct: 98,
        bodyCompletePct: 95,
        readablePct: 90,
        levels: { high: 80, medium: 10, low: 5, insufficient: 5 },
        delegate: 'GPU',
        elapsedMs: 4000,
        stride: 1,
      },
      qualitySummary: undefined,
    })
    await setSessionNotes(db, s.id, 'Lari pagi, kaki kanan agak pegal')
    const got = await getSession(db, s.id)
    expect(got?.poseSummary?.readablePct).toBe(90)
    expect(got?.notes).toContain('pegal')
    expect('qualitySummary' in (got ?? {})).toBe(false)
  })
})

describe('hapus sesi & jurnal', () => {
  it('jurnal terkait tidak ikut terhapus, hanya tautannya dilepas', async () => {
    const s = session()
    await db.sessions.add(s)
    const jid = newId()
    await db.performanceJournal.add({ id: jid, sessionId: s.id, date: s.date, distance: 5, averagePace: null, averageHeartRate: null, maxHeartRate: null, cadence: null, rpe: null, bodyCondition: '', notes: '' })
    await deleteSession(db, s.id)
    expect((await db.performanceJournal.get(jid))?.sessionId).toBeNull()
  })
})

describe('deleteStaleProcessing', () => {
  it('hanya menghapus sesi processing yang sudah lama', async () => {
    const now = 10_000_000
    const old = session({ analysisStatus: 'processing', createdAt: now - 60 * 60_000 })
    const fresh = session({ analysisStatus: 'processing', createdAt: now - 60_000 })
    const done = session({ analysisStatus: 'completed', createdAt: now - 60 * 60_000 })
    await db.sessions.bulkAdd([old, fresh, done])
    await db.landmarks.add({ id: newId(), sessionId: old.id, timestamp: 0, frameIndex: 0, landmarkData: new Float32Array(0), detectionConfidence: null, kind: 'none', confidence: 'low', bodyComplete: false, duplicateOf: null } as never)
    expect(await deleteStaleProcessing(db, 30 * 60_000, now)).toBe(1)
    expect((await db.sessions.toArray()).map((s) => s.id).sort()).toEqual([fresh.id, done.id].sort())
    expect(await db.landmarks.count()).toBe(0)
  })
})
