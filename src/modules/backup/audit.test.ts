/** Audit 31 Des 2026 (0.11.27): impor cadangan tidak menggandakan jadwal/lari dan tidak memutus catatan lari. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newId, StudioDB } from '../storage/db'
import type { Activity, PlanWorkout, TrainingPlan } from '../storage/types'
import { buildBackup, importBackup } from '.'
import { clearActivities, saveActivities, type ActivityInput } from '../activities'

const SHOE = newId()
const SHOE9 = newId()
let db: StudioDB
let other: StudioDB
beforeEach(async () => {
  db = new StudioDB(`au-${newId()}`)
  other = new StudioDB(`au2-${newId()}`)
  await db.open()
  await other.open()
})
afterEach(async () => {
  for (const d of [db, other]) {
    d.close()
    await d.delete()
  }
})

const plan = (id = newId()): TrainingPlan => ({ id, status: 'active', createdAt: 1, updatedAt: 1, startDate: '2026-12-07', races: [{ id: 'r', name: '10K', date: '2027-04-04', distanceKm: 10, targetSec: null }], settings: { runDays: [1, 3, 6], longRunDay: 6, strengthPerWeek: 1, recoveryEvery: 4, strengthTemplates: ['core'] }, start: { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: null, source: 'manual' }, evaluatedWeeks: [], holds: [] })
const workout = (planId: string, i: number): PlanWorkout => {
  const date = new Date(Date.UTC(2026, 11, 7 + i)).toISOString().slice(0, 10)
  return { id: newId(), planId, date, week: '2026-12-07', phase: 'base', kind: 'easy', title: 'Easy run', distanceKm: 5, durationMin: null, paceSec: null, effort: 'Santai', description: '', key: false, strengthTemplateId: null, status: 'planned' }
}
const run = (o: Partial<Activity> = {}): Activity => ({ id: newId(), source: 'strava', dedupeKey: 'strava:1', name: 'Lari pagi', sport: 'run', sportRaw: 'Run', startTime: Date.parse('2026-12-10T23:00:00Z'), date: '2026-12-11', distanceKm: 10, movingSec: 3300, elapsedSec: 3400, elevationGainM: null, avgHr: 150, maxHr: null, importedAt: 1, ...o })
const input = (a: Activity): ActivityInput => {
  const { id: _i, importedAt: _t, runType: _r, shoeId: _s, ...rest } = a
  void [_i, _t, _r, _s]
  return rest
}
const journal = (activityId: string | null, date = '2026-12-11') => ({ id: newId(), sessionId: null, date, distance: null, averagePace: null, averageHeartRate: null, maxHeartRate: null, cadence: null, rpe: 7, bodyCondition: 'Segar', notes: 'enak', ...(activityId ? { activityId } : {}) })

describe('1. cadangan lama setelah jadwal disusun ulang', () => {
  it('sesi program yang sudah ada tidak masuk lagi (dulu 60 jadi 120)', async () => {
    const p = plan()
    await db.trainingPlans.add(p)
    await db.planWorkouts.bulkAdd(Array.from({ length: 60 }, (_, i) => workout(p.id, i)))
    const text = JSON.stringify(await buildBackup(db, { landmarks: false }))
    // susun ulang: sesi lama dihapus, sesi baru ber-ID baru di bawah program yang sama
    await db.planWorkouts.clear()
    await db.planWorkouts.bulkAdd(Array.from({ length: 60 }, (_, i) => workout(p.id, i)))
    const r = await importBackup(db, text)
    expect(await db.planWorkouts.count()).toBe(60)
    expect(r.added.planWorkouts).toBe(0)
    expect(r.skipped.planWorkouts).toBe(60)
    // program baru dari cadangan tetap membawa sesinya
    expect((await importBackup(other, text)).added.planWorkouts).toBe(60)
  })
})

describe('2. Strava diimpor dulu, baru cadangan', () => {
  it('sepatu, jenis lari & suhu terisi ke lari yang sudah ada; jurnal & rencana lomba ditautkan ke ID baru; isian yang ada tidak ditimpa', async () => {
    const a = run({ shoeId: SHOE, runType: { type: 'long', confirmedAt: 5 }, heat: 2, checkedAt: 5 })
    const b = run({ dedupeKey: 'strava:2', startTime: a.startTime + 86_400_000, date: '2026-12-12', shoeId: SHOE, runType: { type: 'tempo', confirmedAt: 6 } })
    await db.activities.bulkAdd([a, b])
    await db.shoes.add({ id: SHOE, name: 'Sepatu uji', startDate: '2026-01-01', startKm: 0, limitKm: 700, isDefault: true, retired: false, createdAt: 1 })
    const j = journal(a.id)
    await db.performanceJournal.add(j)
    await db.settings.put({ id: 'racePlans', key: 'racePlans', value: { r: { strategy: 'even', checked: [], activityId: a.id } } })
    const text = JSON.stringify(await buildBackup(db, { landmarks: false }))
    // HP baru: arsip Strava diimpor dulu → lari sama dengan ID lain; lari b sudah diberi jenis sendiri
    await saveActivities(other, [input(a), input(b)])
    const bNew = (await other.activities.toArray()).find((x) => x.dedupeKey === 'strava:2')!
    await other.activities.update(bNew.id, { runType: { type: 'easy', confirmedAt: 9 } })
    const r = await importBackup(other, text)
    expect(r.added.activities).toBe(0)
    const by = new Map((await other.activities.toArray()).map((x) => [x.dedupeKey, x]))
    const aNew = by.get('strava:1')!
    expect(aNew.id).not.toBe(a.id)
    expect(aNew).toMatchObject({ shoeId: SHOE, runType: { type: 'long' }, heat: 2, checkedAt: 5 })
    expect(by.get('strava:2')!.runType!.type).toBe('easy') // pilihan di HP ini tidak ditimpa
    expect((await other.performanceJournal.get(j.id))!.activityId).toBe(aNew.id)
    const rp = (await other.settings.get('racePlans'))!.value as Record<string, { activityId: string }>
    expect(rp.r!.activityId).toBe(aNew.id)
  })
})

describe('3. hapus riwayat lari lalu impor ulang', () => {
  it('jurnal yatim disambungkan lagi bila tanggal cocok dengan tepat satu lari', async () => {
    const a = run()
    const twin1 = run({ dedupeKey: 'strava:3', date: '2026-12-13', startTime: a.startTime + 2 * 86_400_000 })
    const twin2 = run({ dedupeKey: 'strava:4', date: '2026-12-13', startTime: a.startTime + 2 * 86_400_000 + 4 * 3600_000, distanceKm: 5 })
    await saveActivities(db, [input(a), input(twin1), input(twin2)])
    const ids = new Map((await db.activities.toArray()).map((x) => [x.dedupeKey, x.id]))
    const ja = journal(ids.get('strava:1')!)
    const jt = journal(ids.get('strava:3')!, '2026-12-13')
    const manual = journal(null)
    await db.performanceJournal.bulkAdd([ja, jt, manual])
    await clearActivities(db)
    await saveActivities(db, [input(a), input(twin1), input(twin2)])
    const now = new Map((await db.activities.toArray()).map((x) => [x.dedupeKey, x.id]))
    expect((await db.performanceJournal.get(ja.id))!.activityId).toBe(now.get('strava:1'))
    expect((await db.performanceJournal.get(jt.id))!.activityId).toBe(ids.get('strava:3')) // 2 lari di tanggal itu → tidak ditebak
    expect((await db.performanceJournal.get(manual.id))!.activityId).toBeUndefined()
  })
})

describe('4. lari yang sama lewat cadangan', () => {
  it('versi GPX di cadangan + versi Strava di HP → tetap 1 lari (sameRun)', async () => {
    const gpx = run({ source: 'gpx', dedupeKey: 'gpx:abc', startTime: Date.parse('2026-12-10T23:00:40Z'), distanceKm: 10.1, shoeId: SHOE9 })
    await db.activities.add(gpx)
    const text = JSON.stringify(await buildBackup(db, { landmarks: false }))
    await saveActivities(other, [input(run())])
    const r = await importBackup(other, text)
    expect(await other.activities.count()).toBe(1)
    expect(r.skipped.activities).toBe(1)
    expect((await other.activities.toArray())[0]!.shoeId).toBe(SHOE9)
  })
})
