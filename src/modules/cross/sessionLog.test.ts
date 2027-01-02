import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { monthCalendar, type CalendarInput } from '../calendar'
import { StudioDB } from '../storage/db'
import type { PlanWorkout } from '../storage/types'
import { BADMINTON_PLAN_KEY, badmintonOn, changeBadminton, NO_BADMINTON, readBadmintonPlan, saveBadmintonChange, validBadmintonPlan } from './badmintonPlan'
import { validCrossRow } from './cross'
import { crossForm, EMPTY_LOG, logLine, parseLog, saveCrossLog, saveStrengthLog, strengthForm, type LogValue } from './sessionLog'
import { buildBackup, importBackup, validStrength } from '../backup/backup'

// Senin 4 Jan 2027; hari ini Rabu 6 Jan
const MON = '2027-01-04'
const today = '2027-01-06'
const w = (id: string, date: string, kind: PlanWorkout['kind'], x: Partial<PlanWorkout> = {}) => ({ id, date, week: MON, kind, status: 'planned', ...x }) as PlanWorkout
const cal = (x: Partial<CalendarInput>) => {
  const c = monthCalendar('2027-01', { activities: [], strength: [], cross: [], workouts: [], ...x }, today)
  return (n: number) => c.days[n - 1]!
}

describe('rencana badminton', () => {
  it('sekali, tiap minggu, lewati satu tanggal, hentikan', () => {
    let p = changeBadminton(NO_BADMINTON, '2027-01-08', 'once', today)
    expect([badmintonOn(p, '2027-01-08'), badmintonOn(p, '2027-01-15')]).toEqual(['once', null])
    p = changeBadminton(p, '2027-01-08', 'weekly', today)
    expect([badmintonOn(p, '2027-01-08'), badmintonOn(p, '2027-01-15')]).toEqual(['weekly', 'weekly'])
    p = changeBadminton(p, '2027-01-15', 'skip', today)
    expect([badmintonOn(p, '2027-01-15'), badmintonOn(p, '2027-01-22')]).toEqual([null, 'weekly'])
    // direncanakan lagi setelah dilewati = kembali ke rutin
    expect(badmintonOn(changeBadminton(p, '2027-01-15', 'once', today), '2027-01-15')).toBe('weekly')
    p = changeBadminton(p, '2027-01-08', 'stop', today)
    expect(p).toEqual(NO_BADMINTON)
    expect(validBadmintonPlan(p)).toBe(true)
    expect(validBadmintonPlan({ days: [7], add: [], skip: [] })).toBe(false)
  })
})

describe('kalender: rencana per jenis', () => {
  const workouts = [
    w('r0', '2027-01-05', 'easy'),
    w('r1', today, 'easy'),
    w('s1', today, 'strength'),
    w('r2', '2027-01-07', 'long', { edit: { rest: true } as PlanWorkout['edit'] }),
    w('r3', '2027-01-08', 'easy', { status: 'skipped' }),
    w('r4', '2027-01-09', 'quality'),
  ]
  it('lari, strength, badminton, istirahat; yang sudah dijalani bukan rencana lagi', () => {
    const d = cal({ workouts, activities: [{ date: today }], badmintonPlan: { days: [5], add: [], skip: [] } })
    expect(d(5).plans).toEqual([]) // sudah lewat
    expect([d(6).kinds, d(6).plans, d(6).planned]).toEqual([['run'], ['strength'], true])
    expect([d(7).plans, d(7).planned]).toEqual([['rest'], false])
    expect(d(8).plans).toEqual([]) // dilewati: bukan istirahat program
    expect(d(9).plans).toEqual(['run', 'badminton'])
    expect(d(10).plans).toEqual(['rest'])
    expect(d(11).plans).toEqual([]) // di luar minggu program
    expect(d(16).plans).toEqual(['badminton'])
  })
  it('sesi yang sudah ditutup lari hari sebelah tidak tampil sebagai rencana', () => {
    expect(cal({ workouts, matches: new Map([['r4', {}]]) })(9).plans).toEqual([])
  })
})

describe('hasil sesi strength & badminton', () => {
  const val = (x: Partial<typeof EMPTY_LOG>): LogValue => {
    const r = parseLog({ ...EMPTY_LOG, ...x })
    if ('error' in r) throw new Error(r.error)
    return r.value
  }
  it('semua opsional; di luar rentang ditolak', () => {
    expect(val({})).toEqual({ minutes: null, calories: null, trainingLoad: null, avgHr: null, rpe: null, notes: '' })
    expect(val({ minutes: '75', calories: '520', load: '88,4', avgHr: '142', rpe: 7 })).toMatchObject({ minutes: 75, calories: 520, trainingLoad: 88, avgHr: 142, rpe: 7 })
    for (const x of [{ minutes: '0' }, { calories: 'abc' }, { load: '-1' }, { avgHr: '300' }]) expect('error' in parseLog({ ...EMPTY_LOG, ...x })).toBe(true)
  })
  it('simpan, lengkapi, dan ikut file cadangan', async () => {
    const db = new StudioDB('log-a')
    const full = val({ minutes: '75', calories: '520', load: '88', avgHr: '142', rpe: 7, notes: 'ganda' })
    await saveCrossLog(db, today, full, null)
    await db.crossSessions.add({ id: 'strava-row-1', dedupeKey: 'strava:1', source: 'strava', sport: 'badminton', date: MON, name: 'Malam', durationSec: 5432, createdAt: 1 })
    const strava = (await db.crossSessions.get('strava-row-1'))!
    await saveCrossLog(db, MON, { ...full, minutes: 91 }, strava)
    // menit tidak diubah → detik asli dari Strava tetap
    expect(await db.crossSessions.get('strava-row-1')).toMatchObject({ durationSec: 5432, calories: 520, avgHr: 142, source: 'strava' })

    await saveStrengthLog(db, today, val({ minutes: '40', rpe: 6 }), null, { templateId: null, name: 'Strength' })
    const s = (await db.strengthSessions.toArray())[0]!
    expect(logLine(strengthForm(s))).toBe('40 mnt · RPE 6')
    await saveStrengthLog(db, today, val({ minutes: '45', calories: '200', rpe: 6 }), s, { templateId: null, name: 'Strength' })
    expect(logLine(strengthForm((await db.strengthSessions.toArray())[0]!))).toBe('45 mnt · 200 kkal · RPE 6')
    await saveStrengthLog(db, MON, val({}), null, { templateId: null, name: 'Strength' })
    expect(logLine(strengthForm((await db.strengthSessions.where('date').equals(MON).toArray())[0]!))).toBe('')
    await saveBadmintonChange(db, '2027-01-08', 'weekly', today)

    const text = JSON.stringify(await buildBackup(db, { landmarks: false }))
    const other = new StudioDB('log-b')
    await importBackup(other, text)
    expect((await other.crossSessions.toArray()).map(crossForm).map(logLine).sort()).toEqual(['75 mnt · 520 kkal · load 88 · HR 142 · RPE 7', '91 mnt · 520 kkal · load 88 · HR 142 · RPE 7'])
    expect(await other.strengthSessions.count()).toBe(2)
    expect((await readBadmintonPlan(other)).days).toEqual([4])
    expect(await other.settings.get(BADMINTON_PLAN_KEY)).toBeTruthy()
    expect(validStrength({ ...s, avgHr: 999 })).toBe(false)
    expect(validCrossRow({ ...strava, rpe: 11 })).toBe(false)
  })
})
