import { describe, expect, it } from 'vitest'
import { parseDuration } from '../plan/defaults'
import type { PlanRace } from '../storage/types'
import { emptyCalendarForm, nextRace, parseCalendarForm, raceReminder, removeRace, splitCalendar, upsertRace, validCalendar, type CalendarRace } from './calendar'

const TODAY = '2026-12-21'
const c = (id: string, date: string, km = 10, extra: Partial<CalendarRace> = {}): CalendarRace => ({ id, name: `Lomba ${id}`, date, distanceKm: km, registered: true, createdAt: 1, ...extra })
const p = (id: string, date: string, km = 10): PlanRace => ({ id, name: `Program ${id}`, date, distanceKm: km, targetSec: 3000, goal: 'pb' })

describe('jadwal lomba', () => {
  it('isian: nama, tanggal, jarak wajib; jam & target opsional tapi harus valid', () => {
    const ids = { id: 'r1', createdAt: 5 }
    expect(parseCalendarForm(emptyCalendarForm(), parseDuration, ids).errors).toHaveLength(2)
    const ok = parseCalendarForm({ ...emptyCalendarForm(), name: ' BTN 10K ', date: '2027-03-01', distance: '10', startTime: '05:30', location: ' GBK ', target: '55:00', registered: true }, parseDuration, ids)
    expect(ok.errors).toEqual([])
    expect(ok.race).toMatchObject({ id: 'r1', name: 'BTN 10K', distanceKm: 10, startTime: '05:30', location: 'GBK', targetSec: 3300, registered: true, createdAt: 5 })
    expect(ok.race).not.toHaveProperty('note')
    const bad = parseCalendarForm({ ...emptyCalendarForm(), name: 'x', date: '2027-03-01', distance: '21,1', startTime: '25:00', target: 'abc' }, parseDuration, ids)
    expect(bad.errors).toHaveLength(2)
    expect(validCalendar([ok.race])).toBe(true)
    expect(validCalendar([{ ...ok.race, startTime: '5:30' }])).toBe(false)
    expect(validCalendar('x')).toBe(false)
  })
  it('urut tanggal, pisah akan datang / sudah lewat, simpan & hapus', () => {
    const list = upsertRace(upsertRace([], c('b', '2027-02-01')), c('a', '2026-12-01'))
    expect(list.map((r) => r.id)).toEqual(['a', 'b'])
    const { upcoming, past } = splitCalendar(list, TODAY)
    expect(upcoming.map((r) => r.id)).toEqual(['b'])
    expect(past.map((r) => r.id)).toEqual(['a'])
    expect(upsertRace(list, { ...c('b', '2027-02-01'), name: 'baru' }).find((r) => r.id === 'b')!.name).toBe('baru')
    expect(removeRace(list, 'a').map((r) => r.id)).toEqual(['b'])
  })
  it('lomba berikutnya: terdekat dari program + jadwal; yang sama dianggap satu (program diutamakan)', () => {
    expect(nextRace([], [], TODAY)).toBeNull()
    expect(nextRace([p('x', '2027-04-04')], [c('a', '2027-01-10')], TODAY)).toMatchObject({ source: 'calendar', race: { id: 'a' } })
    expect(nextRace([p('x', '2027-01-05')], [c('a', '2027-01-10')], TODAY)).toMatchObject({ source: 'plan', race: { id: 'x' }, extra: null })
    const same = nextRace([p('x', '2027-01-10', 10)], [c('a', '2027-01-10', 10.2, { startTime: '05:00' })], TODAY)
    expect(same).toMatchObject({ source: 'plan', race: { id: 'x' }, extra: { id: 'a', startTime: '05:00' } })
    expect(nextRace([], [c('old', '2026-12-01')], TODAY)).toBeNull()
  })
  it('pengingat menurut hari', () => {
    expect(raceReminder(0, true)).toMatch(/Hari ini/)
    expect(raceReminder(1, true)).toMatch(/Besok/)
    expect(raceReminder(5, true)).toMatch(/Minggu lomba/)
    expect(raceReminder(30, false)).toMatch(/Belum daftar/)
    expect(raceReminder(30, true)).toBeNull()
    expect(raceReminder(90, false)).toBeNull()
  })
})
