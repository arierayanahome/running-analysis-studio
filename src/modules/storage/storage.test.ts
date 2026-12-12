import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { StudioDB, newId } from './db'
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

describe('schema v1', () => {
  it('memiliki seluruh tabel spesifikasi §14', () => {
    expect(db.tables.map((t) => t.name).sort()).toEqual(
      ['analysisResults', 'landmarks', 'performanceJournal', 'sessions', 'settings'].sort(),
    )
    expect(db.verno).toBe(1)
  })

  it('menyimpan sourceFps null apa adanya (tidak mengarang nilai)', async () => {
    const s = session({ sourceFps: null })
    await db.sessions.add(s)
    expect((await db.sessions.get(s.id))?.sourceFps).toBeNull()
  })

  it('menyimpan landmark sebagai Float32Array', async () => {
    const data = new Float32Array(33 * 4).fill(0.5)
    await db.landmarks.add({
      id: newId(),
      sessionId: 's1',
      timestamp: 1.04,
      frameIndex: 26,
      landmarkData: data,
      detectionConfidence: 0.9,
    })
    const row = await db.landmarks.where('sessionId').equals('s1').first()
    expect(row?.landmarkData).toBeInstanceOf(Float32Array)
    expect(row?.landmarkData.length).toBe(132)
  })
})

describe('getDashboardSummary', () => {
  it('database kosong -> nol, tanpa data karangan', async () => {
    const s = await getDashboardSummary(db)
    expect(s).toEqual({ totalSessions: 0, completedSessions: 0, latest: null, recent: [] })
  })

  it('menghitung total & selesai, mengurutkan terbaru dulu, membatasi jumlah', async () => {
    for (let i = 0; i < 7; i++) {
      await db.sessions.add(
        session({ createdAt: 1000 + i, videoName: `v${i}.mp4`, analysisStatus: i % 2 ? 'completed' : 'draft' }),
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
    expect(Object.keys(s.recent[0]!).sort()).toEqual(
      ['analysisStatus', 'cameraAngle', 'createdAt', 'date', 'id', 'videoName'].sort(),
    )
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
