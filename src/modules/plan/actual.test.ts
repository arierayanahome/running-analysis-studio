import { describe, expect, it } from 'vitest'
import type { Activity } from '../storage/types'
import { cadenceOf, cadPos, dayActual, kmDiff, paceVsTarget } from './actual'

const act = (id: string, date: string, km: number | null, sec: number | null, hr: number | null, start = 0, sport: Activity['sport'] = 'run'): Activity =>
  ({ id, source: 'gpx', dedupeKey: id, name: `Lari ${id}`, sport, sportRaw: 'running', startTime: start, date, distanceKm: km, movingSec: sec, elapsedSec: sec, elevationGainM: null, avgHr: hr, maxHr: null, importedAt: 1 }) as unknown as Activity

describe('10Q hasil lari hari ini', () => {
  it('satu lari: jarak, waktu, pace, HR', () => {
    const d = dayActual([act('a', '2026-12-20', 5.2, 2246, 148), act('b', '2026-12-19', 8, 3000, 150)], '2026-12-20')!
    expect(d.runs).toHaveLength(1)
    expect(d).toMatchObject({ km: 5.2, sec: 2246, avgHr: 148 })
    expect(Math.round(d.paceSec!)).toBe(432)
  })
  it('dua lari: total & HR tertimbang waktu, urut jam mulai', () => {
    const d = dayActual([act('pm', '2026-12-20', 3, 1200, 160, 2), act('am', '2026-12-20', 5, 1800, 140, 1)], '2026-12-20')!
    expect(d.runs.map((r) => r.id)).toEqual(['am', 'pm'])
    expect(d).toMatchObject({ km: 8, sec: 3000, avgHr: 148 })
    expect(d.paceSec).toBe(375)
  })
  it('tanpa HR / tanpa jarak → null, bukan angka palsu; tidak ada lari → null', () => {
    const d = dayActual([act('a', '2026-12-20', null, 1800, null)], '2026-12-20')!
    expect(d).toMatchObject({ km: null, paceSec: null, avgHr: null, sec: 1800 })
    expect(dayActual([], '2026-12-20')).toBeNull()
  })
  it('pace vs target dengan toleransi 5 dtk; selisih jarak', () => {
    expect(paceVsTarget(432, [420, 450])).toBe('in')
    expect(paceVsTarget(416, [420, 450])).toBe('in')
    expect(paceVsTarget(410, [420, 450])).toBe('fast')
    expect(paceVsTarget(460, [450, 420])).toBe('slow')
    expect(paceVsTarget(null, [420, 450])).toBeNull()
    expect(paceVsTarget(430, null)).toBeNull()
    expect(kmDiff(5.24, 5)).toBe(0.2)
    expect(kmDiff(5, null)).toBeNull()
  })
})

describe('10R geometri bar', () => {
  it('jarak: lebih dari rencana → isi penuh, garis di posisi rencana', async () => {
    const { distBar } = await import('./actual')
    expect(distBar(4.99, 3)).toEqual({ fill: 100, tick: 60.1, pct: 166 })
    expect(distBar(2.5, 5)).toEqual({ fill: 50, tick: 100, pct: 50 })
  })
  it('kelebihan jarak: kurang/pas → null, sampai 110% sedikit, di atasnya banyak', async () => {
    const { distOver } = await import('./actual')
    expect(distOver(6, 8.5)).toBeNull()
    expect(distOver(8.54, 8.5)).toBeNull()
    expect(distOver(9, 8.5)).toEqual({ km: 0.5, much: false })
    expect(distOver(11, 10)).toEqual({ km: 1, much: false })
    expect(distOver(11, 8.5)).toEqual({ km: 2.5, much: true })
  })
  it('pace: pita target, titik kiri bila lebih cepat, selisih ke batas terdekat', async () => {
    const { paceBar, paceDiffText } = await import('./actual')
    const b = paceBar(403, [420, 450])
    expect(b.diff).toBe(-17)
    expect(b.dot).toBeLessThan(b.bandLeft)
    expect(paceDiffText(b.diff)).toBe('17 dtk lebih cepat')
    const inBand = paceBar(432, [420, 450])
    expect(inBand.diff).toBe(0)
    expect(inBand.dot).toBeGreaterThan(inBand.bandLeft)
    expect(inBand.dot).toBeLessThan(inBand.bandLeft + inBand.bandWidth)
    expect(paceDiffText(paceBar(470, [420, 450]).diff)).toBe('20 dtk lebih lambat')
  })
  it('HR: posisi per zona sama lebar', async () => {
    const { hrPos } = await import('./actual')
    const bounds = [114, 133, 152, 171] as const
    expect(hrPos(133, bounds)).toBe(40)
    expect(hrPos(142.5, bounds)).toBe(50)
    expect(hrPos(154, bounds)).toBeCloseTo(62.1, 1)
    expect(hrPos(80, bounds)).toBe(0)
    expect(hrPos(230, bounds)).toBe(100)
  })
})

describe('10T cadence', () => {
  const mk = (cad: (number | null)[], moving = cad.map(() => true)) => ({ t: cad.map((_, i) => i), moving, cad })
  it('rata-rata berbobot waktu & maks = puncak rata-rata 10 dtk (bukan lonjakan satu titik)', () => {
    const cad = Array.from({ length: 40 }, (_, i) => (i < 20 ? 160 : 170)) as (number | null)[]
    cad[5] = 240 // lonjakan sensor
    const r = cadenceOf([mk(cad)])!
    expect(r.avg).toBe(167)
    expect(r.max).toBe(170)
  })
  it('titik berhenti & null diabaikan; tanpa kanal → null', () => {
    const r = cadenceOf([mk([null, 150, 150, 150], [true, true, false, true])])
    expect(r).toEqual({ avg: 150, max: 150 })
    expect(cadenceOf([{ t: [0, 1], moving: [true, true], cad: null }, null])).toBeNull()
  })
  it('posisi bar 140–200', () => {
    expect(cadPos(150)).toBe(50)
    expect(cadPos(133)).toBe(33)
    expect(cadPos(180)).toBe(80)
    expect(cadPos(90)).toBe(0)
    expect(cadPos(210)).toBe(100)
  })
})
