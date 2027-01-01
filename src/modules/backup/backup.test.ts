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
  await target.checkins.add({ id: 'checkin-2026-12-10', date: '2026-12-10', sleepHours: 7, sleepQuality: 4, fatigue: 2, soreness: 3, pain: [{ area: 'knee', side: 'L', score: 2 }], notes: '', createdAt: 1, updatedAt: 1 })
  const planId = newId()
  await target.trainingPlans.add({ id: planId, status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-10', races: [{ id: 'r', name: '10K', date: '2027-04-04', distanceKm: 10, targetSec: null }], settings: { runDays: [1, 3, 6], longRunDay: 6, strengthPerWeek: 1, recoveryEvery: 4, strengthTemplates: ['core'] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] })
  await target.planWorkouts.add({ id: newId(), planId, date: '2026-12-12', week: '2026-12-07', phase: 'base', kind: 'easy', title: 'Easy run', distanceKm: 5, durationMin: null, paceSec: null, effort: 'Santai', description: '', key: false, strengthTemplateId: null, status: 'planned' })
  await target.settings.put({ id: 'pose.view', key: 'pose.view', value: { show: true } })
  return s
}

describe('export', () => {
  it('berisi sesi, metrik, jurnal; landmark hanya bila diminta; tanpa video & setelan', async () => {
    await seed(db)
    const without = await buildBackup(db, { landmarks: false })
    expect(without.counts).toEqual({ sessions: 1, analysisResults: 1, performanceJournal: 1, activities: 1, strengthSessions: 1, trainingPlans: 1, planWorkouts: 1, activityStreams: 0, checkins: 1, shoes: 0, crossSessions: 0, checkups: 0, parq: 0, injuries: 0, aiMemories: 0, aiChats: 0, landmarks: 0 })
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
    expect(r.added).toEqual({ sessions: 1, analysisResults: 1, performanceJournal: 1, activities: 1, strengthSessions: 1, trainingPlans: 1, planWorkouts: 1, activityStreams: 0, checkins: 1, shoes: 0, crossSessions: 0, checkups: 0, parq: 0, injuries: 0, aiMemories: 0, aiChats: 0, landmarks: 1 })
    const lm = (await db.landmarks.toArray())[0]!
    expect(lm.landmarkData).toBeInstanceOf(Float32Array)
    expect(Number.isNaN(lm.landmarkData[3])).toBe(true)
  })

  it('import ulang file yang sama: semua dilewati (merge berdasarkan UUID)', async () => {
    await seed(db)
    const text = JSON.stringify(await buildBackup(db, { landmarks: true }))
    const r = await importBackup(db, text)
    expect(r.added).toEqual({ sessions: 0, analysisResults: 0, performanceJournal: 0, activities: 0, strengthSessions: 0, trainingPlans: 0, planWorkouts: 0, activityStreams: 0, checkins: 0, shoes: 0, crossSessions: 0, checkups: 0, parq: 0, injuries: 0, aiMemories: 0, aiChats: 0, landmarks: 0 })
    expect(r.skipped).toEqual({ sessions: 1, analysisResults: 1, performanceJournal: 1, activities: 1, strengthSessions: 1, trainingPlans: 1, planWorkouts: 1, activityStreams: 0, checkins: 1, shoes: 0, crossSessions: 0, checkups: 0, parq: 0, injuries: 0, aiMemories: 0, aiChats: 0, landmarks: 1 })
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

describe('program latihan (Phase 7 tahap 3)', () => {
  it('ikut export/import; program dari cadangan jadi arsip bila perangkat sudah punya program aktif', async () => {
    await seed(db)
    const file = await buildBackup(db, { landmarks: false })
    expect(file.counts.trainingPlans).toBe(1)
    const other = new StudioDB(`b3-${newId()}`)
    await other.open()
    await other.trainingPlans.add({ ...file.data.trainingPlans![0]!, id: newId() })
    const r = await importBackup(other, JSON.stringify(file))
    expect(r.added.trainingPlans).toBe(1)
    expect(r.added.planWorkouts).toBe(1)
    expect(await other.trainingPlans.where('status').equals('active').count()).toBe(1)
    expect((await other.trainingPlans.get(file.data.trainingPlans![0]!.id))!.status).toBe('archived')
    const bad = { ...file, data: { ...file.data, trainingPlans: [], planWorkouts: [{ ...file.data.planWorkouts![0]!, id: newId(), planId: newId() }, { kind: 'x' }] } }
    const r2 = await importBackup(other, JSON.stringify(bad))
    expect(r2.invalid.planWorkouts).toBe(2)
    // prioritas lomba (goal) ikut; nilai asing ditolak
    const p0 = file.data.trainingPlans![0]!
    const fun = { ...file, data: { ...file.data, planWorkouts: [], trainingPlans: [{ ...p0, id: newId(), races: [{ ...p0.races[0]!, goal: 'fun' }] }, { ...p0, id: newId(), races: [{ ...p0.races[0]!, goal: 'x' }] }] } }
    const r3 = await importBackup(other, JSON.stringify(fun))
    expect(r3.added.trainingPlans).toBe(1)
    expect(r3.invalid.trainingPlans).toBe(1)
    expect((await other.trainingPlans.get(fun.data.trainingPlans[0]!.id))!.races[0]!.goal).toBe('fun')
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

describe('profil HR (7E)', () => {
  it('ikut export; dipulihkan ke perangkat kosong; tidak menimpa profil yang sudah ada', async () => {
    const physio = { maxHr: 188, restHr: 50, lthr: 170, lthrFrom: null, zeppVo2: 47.5 }
    await db.settings.put({ id: 'physio', key: 'physio', value: physio })
    const file = await buildBackup(db, { landmarks: false })
    expect(file.data.physio).toEqual(physio)
    const text = JSON.stringify(file)
    const other = new StudioDB(`b-${newId()}`)
    await other.open()
    try {
      expect((await importBackup(other, text)).physio).toBe('added')
      expect((await other.settings.get('physio'))?.value).toEqual(physio)
      await other.settings.put({ id: 'physio', key: 'physio', value: { ...physio, maxHr: 190 } })
      expect((await importBackup(other, text)).physio).toBe('kept')
      expect(((await other.settings.get('physio'))?.value as typeof physio).maxHr).toBe(190)
    } finally {
      other.close()
      await other.delete()
    }
    // profil rusak diabaikan
    const bad = JSON.parse(text)
    bad.data.physio = { maxHr: 999 }
    expect(parseBackup(JSON.stringify(bad)).file.data.physio).toBeUndefined()
  })
})

describe('rencana lomba (8B)', () => {
  it('ikut export; import menggabungkan per lomba tanpa menimpa', async () => {
    await db.settings.put({ id: 'racePlans', key: 'racePlans', value: { a: { strategy: 'even', checked: ['gear'], activityId: null } } })
    const text = JSON.stringify(await buildBackup(db, { landmarks: false }))
    const other = new StudioDB(`b-${newId()}`)
    await other.open()
    try {
      await other.settings.put({ id: 'racePlans', key: 'racePlans', value: { a: { strategy: 'negative', checked: [], activityId: null }, b: { strategy: 'even', checked: [], activityId: null } } })
      await importBackup(other, text)
      const v = (await other.settings.get('racePlans'))?.value as Record<string, { strategy: string }>
      expect(v.a!.strategy).toBe('negative')
      expect(Object.keys(v).sort()).toEqual(['a', 'b'])
    } finally {
      other.close()
      await other.delete()
    }
  })
})

describe('tantangan bulanan (Paket C)', () => {
  it('ikut export; import menggabungkan per bulan tanpa menimpa bulan yang sudah ada', async () => {
    const ch = (id: string, target: number, createdAt: string) => ({ id, kind: 'km', target, createdAt })
    await db.settings.put({ id: 'challenges', key: 'challenges', value: { '2026-11': [ch('a', 80, '2026-11-01')], '2026-12': [ch('b', 100, '2026-12-01')] } })
    const text = JSON.stringify(await buildBackup(db, { landmarks: false }))
    expect(JSON.parse(text).data.challenges['2026-12'][0].target).toBe(100)
    const other = new StudioDB(`b-${newId()}`)
    await other.open()
    try {
      await other.settings.put({ id: 'challenges', key: 'challenges', value: { '2026-12': [ch('c', 50, '2026-12-02')] } })
      await importBackup(other, text)
      const v = (await other.settings.get('challenges'))?.value as Record<string, { id: string }[]>
      expect(Object.keys(v).sort()).toEqual(['2026-11', '2026-12'])
      expect(v['2026-12']!.map((c) => c.id)).toEqual(['c'])
    } finally {
      other.close()
      await other.delete()
    }
  })
})

describe('Keluarga (Paket I)', () => {
  const card = (id: string, name: string, t: string, km: number) => ({ id, name, t, km: [km], week: [null, null, null, null, null, null, null], streak: 0, target: 3, vo2: [null, null], p5: [null, null], last: null })
  it('ikut export; import menggabungkan per anggota, identitas saya di perangkat dipertahankan, kartu lebih baru menang', async () => {
    await db.settings.put({ id: 'family', key: 'family', value: { me: { id: 'meA12345', name: 'Budi' }, members: [{ card: card('ani12345', 'Ani', '2026-12-10', 20), receivedAt: 1 }, { card: card('eko12345', 'Eko', '2026-12-01', 5), receivedAt: 1 }] } })
    const text = JSON.stringify(await buildBackup(db, { landmarks: false }))
    expect(JSON.parse(text).data.family.members).toHaveLength(2)
    const other = new StudioDB(`b-${newId()}`)
    await other.open()
    try {
      await other.settings.put({ id: 'family', key: 'family', value: { me: { id: 'meB12345', name: 'Pelari' }, members: [{ card: card('ani12345', 'Ani', '2026-12-15', 30), receivedAt: 2 }] } })
      await importBackup(other, text)
      const v = (await other.settings.get('family'))?.value as { me: { id: string }; members: { card: { id: string; km: number[] } }[] }
      expect(v.me.id).toBe('meB12345')
      expect(v.members.map((m) => [m.card.id, m.card.km[0]]).sort()).toEqual([['ani12345', 30], ['eko12345', 5]])
    } finally {
      other.close()
      await other.delete()
    }
  })
  it('kosong → tidak ikut; data rusak di file dibuang', async () => {
    const f = await buildBackup(db, { landmarks: false })
    expect('family' in f.data).toBe(false)
    const bad = JSON.parse(JSON.stringify(f))
    bad.data.family = { me: { id: '!', name: 'x' }, members: [{ card: { id: 'zz' }, receivedAt: 1 }] }
    expect(parseBackup(JSON.stringify(bad)).file.data.family).toBeUndefined()
  })
})

describe('Library strength (Paket M)', () => {
  it('favorit ikut export; import menggabungkan favorit, filter perangkat dipertahankan; rusak dibuang', async () => {
    await db.settings.put({ id: 'strengthLibrary', key: 'strengthLibrary', value: { favorites: ['glute-bridge', 'dead-bug'], equip: 'none' } })
    const f = await buildBackup(db, { landmarks: false })
    expect(f.data.strengthLibrary).toEqual({ favorites: ['glute-bridge', 'dead-bug'], equip: 'none' })
    const other = new StudioDB(`b-${newId()}`)
    await other.open()
    try {
      await other.settings.put({ id: 'strengthLibrary', key: 'strengthLibrary', value: { favorites: ['calf-raise'], equip: 'band' } })
      await importBackup(other, JSON.stringify(f))
      expect((await other.settings.get('strengthLibrary'))?.value).toEqual({ favorites: ['calf-raise', 'glute-bridge', 'dead-bug'], equip: 'band' })
    } finally {
      other.close()
      await other.delete()
    }
    const bad = JSON.parse(JSON.stringify(f))
    bad.data.strengthLibrary = { favorites: [5], equip: 'all' }
    expect(parseBackup(JSON.stringify(bad)).file.data.strengthLibrary).toBeUndefined()
  })
})
