import { describe, expect, it } from 'vitest'
import type { Activity } from '../storage/types'
import { buildMonthly } from '../streams/monthly'
import { raporColumns, raporHeight, RAPOR_MIN_H } from './draw'
import { buildRapor, defaultRaporMonth, monthEnd, raceRun, type RaporInput } from './rapor'
import { raporSections } from './rows'

let seq = 0
const run = (date: string, km: number, sec = km * 360, elapsed: number | null = null): Activity => ({
  id: `a${++seq}`,
  source: 'gpx',
  dedupeKey: `k${seq}`,
  name: 'Lari pagi',
  sport: 'run',
  sportRaw: 'Run',
  startTime: Date.parse(`${date}T06:00:00Z`),
  date,
  distanceKm: km,
  movingSec: sec,
  elapsedSec: elapsed,
  elevationGainM: null,
  avgHr: null,
  maxHr: null,
  importedAt: 0,
})

// Desember 2026: 1–6 Des tiap hari (minggu Senin 30 Nov), 7–11 Des 5 hari, 14–15 Des 2 hari
const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15']
const acts = [...days.map((d) => run(d, 5)), run('2026-12-13', 10.1, 3300, 3360)]

function input(over: Partial<RaporInput> = {}): RaporInput {
  const today = '2026-12-24'
  return {
    ym: '2026-12',
    today,
    monthly: buildMonthly({ activities: acts, types: new Map(), ym: '2026-12', today, workouts: null }),
    runs: acts,
    discipline: null,
    races: [],
    strength: [],
    cross: [],
    shoes: [],
    checkins: [],
    fitness: { vdotStart: null, vdotEnd: null, vdotConfidence: null, p5Start: null, p5End: null, p5Confidence: null },
    ...over,
  }
}

describe('rapor bulanan (13B)', () => {
  it('bulan default & akhir bulan', () => {
    expect(defaultRaporMonth('2027-01-05')).toBe('2026-12')
    expect(defaultRaporMonth('2026-12-24')).toBe('2026-12')
    expect(defaultRaporMonth('2026-03-07')).toBe('2026-02')
    expect(monthEnd('2028-02')).toBe('2028-02-29')
  })

  it('lari, konsistensi & bulan berjalan', () => {
    const r = buildRapor(input())
    expect(r.partial).toBe(true)
    expect(r.until).toBe('2026-12-24')
    expect(r.run.count).toBe(13)
    expect(r.run.km).toBeCloseTo(70.1, 1)
    expect(r.run.longestKm).toBeCloseTo(10.1, 1)
    // Senin di Desember s.d. 24 Des: 7, 14, 21 → minggu 7–13 Des = 6 hari lari
    expect(r.consistency).toEqual({ weeksHit: 1, weeks: 3, target: 5, streak: 0 })
    expect(r.program).toBeNull()
  })

  it('beruntun dihitung mundur dari akhir bulan', () => {
    const r = buildRapor(input({ today: '2026-12-13' }))
    expect(r.until).toBe('2026-12-13')
    expect(r.consistency.streak).toBe(2)
    // minggu 14 Des belum selesai & baru 2 hari lari → dilewati, tidak memutus beruntun
    expect(buildRapor(input({ today: '2026-12-16' })).consistency.streak).toBe(2)
    // bulan selesai: minggu terakhir (28 Des–3 Jan) tanpa lari → beruntun 0
    expect(buildRapor(input({ today: '2027-01-10' })).consistency.streak).toBe(0)
  })

  it('program: sesi & skor disiplin rata-rata tertimbang', () => {
    const r = buildRapor(input({
      discipline: [
        { week: '2026-11-30', score: 100, counted: 4, done: 4 },
        { week: '2026-12-07', score: 80, counted: 4, done: 3 },
        { week: '2026-12-14', score: 50, counted: 2, done: 1 },
        { week: '2026-12-28', score: 10, counted: 4, done: 0 },
      ],
    }))
    expect(r.program).toEqual({ done: 4, counted: 6, discipline: 70 })
  })

  it('lomba: cocokkan lari di tanggal lomba (jarak ±15%), elapsed dulu', () => {
    expect(raceRun({ name: 'L', date: '2026-12-13', distanceKm: 10, targetSec: null }, acts)).toBe(3360)
    expect(raceRun({ name: 'L', date: '2026-12-13', distanceKm: 21.1, targetSec: null }, acts)).toBeNull()
    const r = buildRapor(input({ races: [{ name: 'Lomba Kota 10K', date: '2026-12-13', distanceKm: 10, targetSec: 3600 }, { name: 'Lomba Akhir', date: '2026-12-31', distanceKm: 5, targetSec: null }] }))
    expect(r.races).toEqual([{ name: 'Lomba Kota 10K', date: '2026-12-13', distanceKm: 10, targetSec: 3600, timeSec: 3360, vsTargetSec: -240 }])
  })

  it('latihan lain, sepatu & kesehatan (rata-rata, abaikan kosong)', () => {
    const r = buildRapor(input({
      strength: [{ date: '2026-12-02', finished: true }, { date: '2026-12-03', finished: false }, { date: '2026-11-30', finished: true }],
      cross: [{ date: '2026-12-05', durationSec: 3600 }, { date: '2026-12-12', durationSec: null }],
      shoes: [{ name: 'Sepatu A', km: 12.34 }, { name: 'Sepatu B', km: 57.8 }, { name: 'Lama', km: 0 }],
      checkins: [
        { date: '2026-12-01', sleepHours: 7, rhr: 58, hrv: 40 },
        { date: '2026-12-02', sleepHours: 6, rhr: null, hrv: 50 },
        { date: '2026-11-29', sleepHours: 3, rhr: 90, hrv: 10 },
      ],
    }))
    expect(r.other).toEqual({ strength: 1, cross: 2, crossMin: 60 })
    expect(r.shoes).toEqual([{ name: 'Sepatu B', km: 57.8 }, { name: 'Sepatu A', km: 12.3 }])
    expect(r.health).toEqual({ days: 2, sleepHours: 6.5, rhr: 58, hrv: 45 })
  })

  it('baris: kesehatan hanya bila diminta; gambar membuang perkiraan berkeyakinan rendah', () => {
    const r = buildRapor(input({ fitness: { vdotStart: 34.2, vdotEnd: 35.04, vdotConfidence: 'medium', p5Start: 1900, p5End: 1850, p5Confidence: 'low' } }))
    const app = raporSections(r, { health: true })
    expect(app.map((s) => s.id)).toContain('health')
    const fit = app.find((s) => s.id === 'fitness')!
    expect(fit.rows.find((x) => x.id === 'vdot')).toMatchObject({ value: '34,2 → 35', confidence: 'medium' })
    expect(fit.rows.find((x) => x.id === 'p5')).toMatchObject({ value: '31:40 → 30:50', confidence: 'low' })
    const img = raporSections(r, { health: false, forImage: true })
    expect(img.map((s) => s.id)).not.toContain('health')
    expect(img.find((s) => s.id === 'fitness')!.rows.map((x) => x.id)).toEqual(['vdot'])
    expect(img.find((s) => s.id === 'other')).toBeUndefined()
  })

  it('tanpa data: nilai "—", bukan nol palsu', () => {
    const today = '2026-12-24'
    const r = buildRapor({ ...input(), runs: [], monthly: buildMonthly({ activities: [], types: new Map(), ym: '2026-12', today, workouts: null }) })
    const run = raporSections(r, { health: true }).find((s) => s.id === 'run')!
    expect(run.rows.map((x) => x.value)).toEqual(['—', '—', '—', '—'])
    const h = raporSections(r, { health: true }).find((s) => s.id === 'health')!
    expect(h.rows.map((x) => x.value)).toEqual(['0', '—', '—', '—'])
  })

  it('gambar: 2 kolom, tinggi minimal 1080×1350', () => {
    const r = buildRapor(input())
    const [a, b] = raporColumns(raporSections(r, { health: true, forImage: true }))
    expect(a.length).toBeGreaterThan(0)
    expect(b.length).toBeGreaterThan(0)
    expect(raporHeight(r, { health: false })).toBeGreaterThanOrEqual(RAPOR_MIN_H)
  })
})
