import { describe, expect, it } from 'vitest'
import { buildRekap, rekapChipYear, rekapYears, type RekapInput, type RekapRun } from './rekap'
import { drawStory, fmtTime, heroKm, storyFileName, storyHighlights, healthLine } from './draw'

const run = (date: string, km: number, o: Partial<RekapRun> = {}): RekapRun => ({ id: `r-${date}-${km}`, date, distanceKm: km, movingSec: km * 400, elapsedSec: km * 410, elevationGainM: 10, ...o })
const base = (o: Partial<RekapInput> = {}): RekapInput => ({
  year: '2026',
  today: '2026-12-24',
  runs: [],
  segments: [],
  races: [],
  fitness: { vdotStart: null, vdotEnd: null, vdotConfidence: null, p5Start: null, p5End: null, p5Confidence: null },
  strength: [],
  cross: [],
  shoes: [],
  checkins: [],
  ...o,
})

describe('rekap tahunan', () => {
  const runs = [
    run('2025-03-01', 7),
    run('2025-12-30', 4),
    run('2026-01-05', 5), // Senin
    run('2026-01-06', 6),
    run('2026-01-07', 4),
    run('2026-01-14', 21.1, { elevationGainM: null }),
    run('2026-10-03', 10),
    run('2026-10-03', 3),
    run('2026-12-25', 8), // setelah "hari ini" → tidak dihitung
    run('2026-11-02', 0),
  ]
  const r = buildRekap(base({ runs }))
  it('total s.d. hari ini, lari 0 km & masa depan tidak ikut', () => {
    expect(r.partial).toBe(true)
    expect(r.until).toBe('2026-12-24')
    expect(r.total).toMatchObject({ km: 49.1, runs: 6, days: 5, longest: { km: 21.1, date: '2026-01-14' }, elevationM: 50 })
    expect(r.total.movingSec).toBe(Math.round(49.1 * 400))
  })
  it('bulan & bulan terbaik', () => {
    expect(r.months).toHaveLength(12)
    expect(r.months[0]).toMatchObject({ km: 36.1, runs: 4 })
    expect(r.bestMonth).toEqual({ ym: '2026-01', km: 36.1 })
  })
  it('konsistensi: minggu & beruntun', () => {
    expect(r.consistency.weeksActive).toBe(3)
    expect(r.consistency.weeks3).toBe(1)
    expect(r.consistency.weekStreak).toBe(2)
    expect(r.consistency.dayStreak).toBe(3)
    expect(r.consistency.weeks).toBe(52) // 29 Des 2025 … 21 Des 2026
  })
  it('pembanding tahun lalu s.d. tanggal yang sama', () => {
    expect(r.vsLast).toEqual({ km: 7, runs: 1 })
  })
  it('tahun penuh (lewat)', () => {
    const p = buildRekap(base({ year: '2025', runs }))
    expect(p.partial).toBe(false)
    expect(p.total.km).toBe(11)
    expect(p.vsLast).toBeNull()
  })
  it('tahun kosong', () => {
    const e = buildRekap(base({ runs: [] }))
    expect(e.total).toMatchObject({ km: 0, runs: 0, longest: null, movingSec: null, elevationM: null })
    expect(e.bestMonth).toBeNull()
    expect(e.consistency.weekStreak).toBe(0)
  })
})

describe('rekor: GPS vs lomba, sumber disebut', () => {
  const r = buildRekap(
    base({
      runs: [run('2026-04-01', 5)],
      segments: [
        { label: '5 km', timeSec: 1700, date: '2026-03-01' },
        { label: '5 km', timeSec: 1650.4, date: '2026-05-01' },
        { label: '1 km', timeSec: 300, date: '2026-05-01' },
        { label: '10 km', timeSec: 3500, date: '2025-11-01' }, // tahun lalu
      ],
      races: [
        { name: 'BTN 5K', date: '2026-06-01', distanceKm: 5, targetSec: 1800, timeSec: 1680 },
        { name: 'JIM 10K', date: '2026-08-01', distanceKm: 10, targetSec: 3600, timeSec: 3550 },
        { name: 'Jekate 10K', date: '2026-12-28', distanceKm: 10, targetSec: 4200, timeSec: null }, // belum
        { name: 'Trail', date: '2026-09-01', distanceKm: 15, targetSec: null, timeSec: null },
      ],
    }),
  )
  it('yang tercepat menang', () => {
    expect(r.bests.map((b) => `${b.key}:${b.timeSec}:${b.source}`)).toEqual(['1k:300:gps', '5k:1650:gps', '10k:3550:race'])
  })
  it('lomba tahun ini s.d. hari ini + selisih target', () => {
    expect(r.races.map((x) => `${x.name}:${x.vsTargetSec}`)).toEqual(['BTN 5K:-120', 'JIM 10K:-50', 'Trail:null'])
  })
})

describe('tahun, chip, story', () => {
  it('daftar tahun', () => {
    expect(rekapYears([{ date: '2024-05-01' }, { date: '2026-01-01' }, { date: '2027-01-01' }], '2026-12-24')).toEqual(['2026', '2024'])
  })
  it('chip 20 Des – 31 Jan, hilang setelah dibuka', () => {
    expect(rekapChipYear('2026-12-19', [])).toBeNull()
    expect(rekapChipYear('2026-12-20', [])).toBe('2026')
    expect(rekapChipYear('2027-01-31', [])).toBe('2026')
    expect(rekapChipYear('2027-02-01', [])).toBeNull()
    expect(rekapChipYear('2026-12-24', ['2026'])).toBeNull()
  })
  it('format & sorotan hanya yang ada datanya', () => {
    expect(heroKm(812.4)).toBe('812')
    expect(heroKm(1204)).toBe('1.204')
    expect(heroKm(45.26)).toBe('45,3')
    expect(fmtTime(1662)).toBe('27:42')
    expect(fmtTime(3725)).toBe('1:02:05')
    const r = buildRekap(base({ runs: [run('2026-02-02', 5), run('2026-02-09', 6)] }))
    expect(storyHighlights(r).map((h) => h.label)).toEqual(['Lari terjauh', 'Minggu aktif beruntun'])
    expect(storyFileName(r, 'volt')).toBe('rekap-lari-2026-volt.png')
    expect(healthLine(r)).toBeNull()
    const h = buildRekap(base({ checkins: [{ date: '2026-03-01', sleepHours: 7, rhr: 55 }, { date: '2026-03-02', sleepHours: 7.4, rhr: 53 }] }))
    expect(healthLine(h)).toBe('Rata-rata tidur 7,2 j · RHR 54')
  })
})

describe('story volt: label sel', () => {
  it('5K tetap huruf besar, lari terjauh jadi "km terjauh"', () => {
    const calls: string[] = []
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (_t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'fillText' ? (s: string) => calls.push(s) : () => undefined),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D
    const r = buildRekap(base({ runs: [run('2026-02-02', 5)], segments: [{ label: '5 km', timeSec: 1650, date: '2026-02-02' }] }))
    drawStory(ctx, r, 'volt', { display: 'x', body: 'y' })
    expect(calls).toContain('5K terbaik')
    expect(calls).toContain('km terjauh')
  })
})
