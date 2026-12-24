import { describe, expect, it } from 'vitest'
import type { CalendarRace } from '../race/calendar'
import type { PlanRace } from '../storage/types'
import { cleanName, encodeRaceWidget, RACE_WIDGET_MAX, widgetRaces } from './races'

const T = '2026-12-24'
const plan: PlanRace[] = [
  { id: 'p1', name: 'Lomba A 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800 },
  { id: 'p0', name: 'Lalu', date: '2026-12-01', distanceKm: 5, targetSec: null },
  { id: 'p2', name: 'Lomba C 10K', date: '2027-04-04', distanceKm: 10, targetSec: null, goal: 'fun' },
]
const cal = (o: Partial<CalendarRace>): CalendarRace => ({ id: 'c', name: 'X', date: '2027-02-01', distanceKm: 5, registered: false, createdAt: 1, ...o })
const calendar: CalendarRace[] = [
  cal({ id: 'c1', name: 'Lomba A', date: '2027-01-17', distanceKm: 5.2, registered: true, startTime: '05:30', targetSec: 1900, location: 'Kota', note: 'catatan' }),
  cal({ id: 'c2', name: 'Lomba B; spesial|~', date: '2027-01-31', distanceKm: 5, targetSec: 2700 }),
  cal({ id: 'c3', name: 'Lewat', date: '2026-11-01' }),
]

describe('widgetRaces', () => {
  it('gabung program + jadwal, buang yang lewat, urut tanggal', () => {
    const r = widgetRaces(plan, calendar, T)
    expect(r.map((x) => x.date)).toEqual(['2027-01-17', '2027-01-31', '2027-04-04'])
    expect(r[0]).toEqual({ name: 'Lomba A 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800, registered: true, startTime: '05:30' })
    expect(r[1]).toMatchObject({ registered: false, startTime: null, targetSec: 2700 })
    expect(r[2]).toMatchObject({ registered: null, targetSec: null })
  })
  it('lomba hari ini masih ikut', () => {
    expect(widgetRaces([], [cal({ date: T })], T)).toHaveLength(1)
  })
})

describe('encodeRaceWidget', () => {
  it('format persis, tanpa lokasi/catatan', () => {
    const line = encodeRaceWidget(widgetRaces(plan, calendar, T), T)
    expect(line).toBe('RAL1;t=2026-12-24;r=Lomba A 5K|2027-01-17|5|1800|1|05:30~Lomba B spesial|2027-01-31|5|2700|0|-~Lomba C 10K|2027-04-04|10|-|-|-')
    expect(line).not.toMatch(/Kota|catatan/)
  })
  it('kosong → r= kosong', () => {
    expect(encodeRaceWidget([], T)).toBe('RAL1;t=2026-12-24;r=')
  })
  it('paling banyak 6 lomba dan ≤ 500 karakter', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ name: 'N'.repeat(40), date: `2027-0${(i % 9) + 1}-01`, distanceKm: 42.195, targetSec: 99999, registered: true, startTime: '05:00' }))
    const line = encodeRaceWidget(many, T)
    expect(line.length).toBeLessThanOrEqual(RACE_WIDGET_MAX)
    expect(line.split('~')).toHaveLength(6)
  })
  it('cleanName', () => {
    expect(cleanName('  a;b|c~d=e\nf  ')).toBe('a b c d e f')
    expect(cleanName(';;')).toBe('Lomba')
    expect(cleanName('x'.repeat(40))).toHaveLength(24)
  })
})
