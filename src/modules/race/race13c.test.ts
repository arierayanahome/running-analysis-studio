import { describe, expect, it } from 'vitest'
import { calendarAsPlanRace, findRaceById, recentRaces, type CalendarRace } from './calendar'
import { clockMinus, hDayItem, raceChecklist, raceReview } from './race'
import type { Activity, PlanRace } from '../storage/types'

const cal = (o: Partial<CalendarRace> = {}): CalendarRace => ({ id: 'c1', name: 'Lomba Kota 10K', date: '2026-12-13', distanceKm: 10, registered: true, createdAt: 1, ...o })
const plan = (o: Partial<PlanRace> = {}): PlanRace => ({ id: 'p1', name: 'BTN 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, goal: 'pb', ...o })
const act = (o: Partial<Activity> = {}) => ({ id: 'a', date: '2026-12-13', distanceKm: 10, movingSec: 3500, elapsedSec: 3540, ...o }) as Activity

describe('Hari H (13C)', () => {
  it('jam dihitung dari jam start, melewati tengah malam', () => {
    expect(clockMinus('05:30', 150)).toBe('03:00')
    expect(clockMinus('05:30', 45)).toBe('04:45')
    expect(clockMinus('01:00', 150)).toBe('22:30')
    expect(hDayItem('05:30', false).title).toBe('Hari H: sarapan 03:00, tiba 04:45')
    expect(hDayItem(null, false).detail).toMatch(/Isi jam start/)
  })
  it('checklist memakai jam start & alasan sepatu', () => {
    const shoe = { shoe: { id: 's', name: 'Racer', startDate: '2026-01-01', startKm: 0, limitKm: 600, isDefault: false, retired: false, createdAt: 0 }, runs: 20, runKm: 120, totalKm: 120, ratio: 0.2, lastRun: null }
    const items = raceChecklist({ race: plan(), today: '2027-01-16', workouts: null, checkins: [], pain: [], shoe, shoeReason: 'hard', startTime: '05:30' })
    expect(items.find((i) => i.id === 'hday')!.title).toMatch(/03:00/)
    expect(items.find((i) => i.id === 'shoe')!.detail).toMatch(/sesi keras\/lomba/)
    expect(items.find((i) => i.id === 'shoe')!.status).toBe('ok')
  })
})

describe('lomba Jadwal lomba (13C)', () => {
  it('tanpa target → santai; dengan target → pb', () => {
    expect(calendarAsPlanRace(cal()).goal).toBe('fun')
    expect(calendarAsPlanRace(cal({ targetSec: 3300 }))).toMatchObject({ goal: 'pb', targetSec: 3300 })
  })
  it('cari per id: program dulu, jam start dari jadwal yang sama', () => {
    const calendar = [cal(), cal({ id: 'c2', name: 'BTN', date: '2027-01-17', distanceKm: 5, startTime: '05:30' })]
    expect(findRaceById([plan()], calendar, 'p1')).toMatchObject({ source: 'plan', startTime: '05:30' })
    expect(findRaceById([plan()], calendar, 'c1')).toMatchObject({ source: 'calendar', race: { name: 'Lomba Kota 10K' } })
    expect(findRaceById([plan()], calendar, 'x')).toBeNull()
  })
  it('lomba selesai ≤ 7 hari: gabung tanpa dobel, terbaru dulu', () => {
    const calendar = [cal(), cal({ id: 'dup', date: '2026-12-10', distanceKm: 5 }), cal({ id: 'old', date: '2026-12-01' })]
    const r = recentRaces([plan({ date: '2026-12-10' })], calendar, '2026-12-15')
    expect(r.map((x) => `${x.source}:${x.race.id}`)).toEqual(['calendar:c1', 'plan:p1'])
    expect(recentRaces([], [cal({ date: '2026-12-15' })], '2026-12-15')).toEqual([])
  })
  it('review: waktu total & selisih target; tanpa lari → found false', () => {
    expect(raceReview(calendarAsPlanRace(cal({ targetSec: 3600 })), act())).toEqual({ timeSec: 3540, vsTargetSec: -60, found: true })
    expect(raceReview(calendarAsPlanRace(cal()), act({ elapsedSec: undefined }))).toEqual({ timeSec: 3500, vsTargetSec: null, found: true })
    expect(raceReview(plan(), null)).toEqual({ timeSec: null, vsTargetSec: null, found: false })
  })
})
