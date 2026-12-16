import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newId, StudioDB } from '../storage/db'
import type { Session } from '../storage/types'
import { BackupError, buildBackup, clearAllData, importBackup, parseBackup } from '.'

let db: StudioDB
beforeEach(async () => {
  db = new StudioDB(`b-${newId()}`)
  await db.open()
})
afterEach(async () => {
  db.close()
  await db.delete()
})

const session = (o: Partial<Session> = {}): Session => ({
  id: newId(),
  date: '2026-12-10',
  videoName: 'a.mp4',
  videoDuration: 10,
  videoWidth: 1920,
  videoHeight: 1080,
  sourceFps: 30,
  cameraAngle: 'side-right',
  analysisStatus: 'completed',
  createdAt: 1,
  dataVersion: 2,
  ...o,
})

async function seed(target: StudioDB) {
  const s = session()
  await target.sessions.add(s)
  await target.analysisResults.add({ id: newId(), sessionId: s.id, category: 'running-metrics', metricName: 'Cadence', value: 172, unit: 'spm', confidence: 'high', timestamp: null, notes: '', key: 'cadence' })
  const data = new Float32Array(165).fill(0.5)
  data[3] = NaN
  await target.landmarks.add({ id: newId(), sessionId: s.id, timestamp: 1.25, frameIndex: 30, landmarkData: data, detectionConfidence: 0.9, kind: 'pose', confidence: 'high', bodyComplete: true, duplicateOf: null })
  await target.performanceJournal.add({ id: newId(), sessionId: s.id, date: '2026-12-10', distance: 10, averagePace: 330, averageHeartRate: 150, maxHeartRate: 170, cadence: 172, rpe: 6, bodyCondition: '', notes: '' })
  await target.activities.add({ id: newId(), source: 'strava', dedupeKey: 'strava:1', name: 'Lari pagi', sport: 'run', sportRaw: 'Run', startTime: 1, date: '2026-12-10', distanceKm: 10, movingSec: 3300, elapsedSec: 3400, elevationGainM: null, avgHr: 150, maxHr: null, importedAt: 1 })
  await target.strengthSessions.add({ id: newId(), date: '2026-12-10', startedAt: 1, finishedAt: 2, templateId: 'core', name: 'Core', entries: [{ exerciseId: 'plank', target: { sets: 2, range: [30, 45], restSec: 30 }, sets: [{ side: null, reps: null, seconds: 40, weightKg: null, done: true }] }], rpe: 6, notes: '' })
  await target.settings.put({ id: 'pose.view', key: 'pose.view', value: { show: true } })
  return s
}

describe('export', () => {
  it('berisi sesi, metrik, jurnal; landmark hanya bila diminta; tanpa video & setelan', async () => {
    await seed(db)
    const without = await buildBackup(db, { landmarks: false })
    expect(without.counts).toEqual({ sessions: 1, analysisResults: 1, performanceJournal: 1, activities: 1, strengthSessions: 1, landmarks: 0 })
    expect(without.data.landmarks).toBeUndefined()
    expect(JSON.stringify(without)).not.toMatch(/blob:|pose\.view/)
    const withLm = await buildBackup(db, { landmarks: true })
    expect(withLm.data.landmarks![0]!.landmarkData[3]).toBeNull()
    expect(withLm.data.landmarks![0]!.landmarkData[0]).toBe(0.5)
  })
})

describe('import', () => {
  it('ke perangkat kosong: semua ditambahkan, landmark kembali Float32Array (null → NaN)', async () => {
    const src = new StudioDB(`src-${newId()}`)
    await src.open()
    await seed(src)
    const text = JSON.stringify(await buildBackup(src, { landmarks: true }))
    src.close()
    await src.delete()

    const r = await importBackup(db, text)
    expect(r.added).toEqual({ sessions: 1, analysisResults: 1, performanceJournal: 1, activities: 1, strengthSessions: 1, landmarks: 1 })
    const lm = (await db.landmarks.toArray())[0]!
    expect(lm.landmarkData).toBeInstanceOf(Float32Array)
    expect(Number.isNaN(lm.landmarkData[3])).toBe(true)
  })

  it('import ulang file yang sama: semua dilewati (merge berdasarkan UUID)', async () => {
    await seed(db)
    const text = JSON.stringify(await buildBackup(db, { landmarks: true }))
    const r = await importBackup(db, text)
    expect(r.added).toEqual({ sessions: 0, analysisResults: 0, performanceJournal: 0, activities: 0, strengthSessions: 0, landmarks: 0 })
    expect(r.skipped).toEqual({ sessions: 1, analysisResults: 1, performanceJournal: 1, activities: 1, strengthSessions: 1, landmarks: 1 })
    expect(await db.sessions.count()).toBe(1)
  })

  it('baris rusak dilewati & dihitung; metrik tanpa sesi tidak diimpor; jurnal tanpa sesi dilepas tautannya', async () => {
    const s = session()
    const text = JSON.stringify({
      app: 'running-analysis-studio',
      format: 1,
      data: {
        sessions: [s, { id: 'x' }, { ...session(), video: 'blob:abc' }],
        analysisResults: [
          { id: newId(), sessionId: s.id, category: 'posture', metricName: 'Lean', value: 5, unit: '°', confidence: 'medium' },
          { id: newId(), sessionId: newId(), category: 'posture', metricName: 'Lean', value: 5, unit: '°', confidence: 'medium' },
        ],
        performanceJournal: [{ id: newId(), sessionId: newId(), date: '2026-12-01', distance: 5, averagePace: null, averageHeartRate: null, maxHeartRate: null, cadence: null, rpe: null, bodyCondition: '', notes: '' }],
      },
    })
    const r = await importBackup(db, text)
    expect(r.added.sessions).toBe(1)
    expect(r.invalid.sessions).toBe(2)
    expect(r.added.analysisResults).toBe(1)
    expect(r.invalid.analysisResults).toBe(1)
    expect((await db.performanceJournal.toArray())[0]!.sessionId).toBeNull()
    expect((await db.sessions.get(s.id))?.dataVersion).toBe(2)
  })

  it('menolak file yang bukan cadangan aplikasi ini', () => {
    expect(() => parseBackup('bukan json')).toThrow(BackupError)
    expect(() => parseBackup('{"app":"lain","format":1,"data":{}}')).toThrow(/Bukan file cadangan/)
    expect(() => parseBackup('{"app":"running-analysis-studio","format":99,"data":{}}')).toThrow(/lebih baru/)
  })
})

describe('riwayat lari (Phase 7)', () => {
  it('ikut export/import; lari yang sama dengan UUID lain dilewati; cadangan lama tanpa activities tetap bisa', async () => {
    await seed(db)
    const file = await buildBackup(db, { landmarks: false })
    expect(file.counts.activities).toBe(1)
    const other = new StudioDB(`b2-${newId()}`)
    await other.open()
    await other.activities.add({ ...file.data.activities![0]!, id: newId() })
    const r = await importBackup(other, JSON.stringify(file))
    expect(r.added.activities).toBe(0)
    expect(r.skipped.activities).toBe(1)
    expect(await other.activities.count()).toBe(1)
    const oldData: Record<string, unknown> = { ...file.data, sessions: [] }
    delete oldData.activities
    const r2 = await importBackup(other, JSON.stringify({ ...file, data: oldData }))
    expect(r2.added.activities).toBe(0)
    other.close()
    await other.delete()
  })
})

describe('hapus semua', () => {
  it('mengosongkan seluruh tabel', async () => {
    await seed(db)
    await clearAllData(db)
    for (const t of db.tables) expect(await t.count()).toBe(0)
  })
})
