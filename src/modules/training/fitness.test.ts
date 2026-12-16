import { describe, expect, it } from 'vitest'
import type { Activity } from '../storage/types'
import { summarizeFitness, weekStart } from '.'

let n = 0
const run = (date: string, km: number | null, paceSec = 360, o: Partial<Activity> = {}): Activity => ({
  id: `a${++n}`,
  source: 'strava',
  dedupeKey: `strava:${n}`,
  name: 'Lari',
  sport: 'run',
  sportRaw: 'Run',
  startTime: Date.parse(`${date}T06:00:00Z`),
  date,
  distanceKm: km,
  movingSec: km ? Math.round(km * paceSec) : null,
  elapsedSec: null,
  elevationGainM: null,
  avgHr: 150,
  maxHr: 170,
  importedAt: 0,
  ...o,
})

/** 10 minggu: tiap minggu Selasa 6 km, Kamis 8 km, Minggu long run 10+w km. Hari ini Rabu 2026-12-16. */
const TODAY = '2026-12-16'
const history = (): Activity[] => {
  const out: Activity[] = []
  for (let w = 0; w < 10; w++) {
    const monday = new Date(Date.UTC(2026, 11, 14) - (10 - w) * 7 * 86400000)
    const d = (k: number) => new Date(monday.getTime() + k * 86400000).toISOString().slice(0, 10)
    out.push(run(d(1), 6, 360), run(d(3), 8, 340), run(d(6), 10 + w, 380))
  }
  return out
}

describe('weekStart', () => {
  it('Senin sebagai awal minggu', () => {
    expect(weekStart('2026-12-16')).toBe('2026-12-14')
    expect(weekStart('2026-12-14')).toBe('2026-12-14')
    expect(weekStart('2026-12-20')).toBe('2026-12-14')
  })
})

describe('summarizeFitness', () => {
  it('tanpa data: semua null + ajakan import', () => {
    const s = summarizeFitness([], TODAY)
    expect(s.level).toBe('none')
    expect(s.avg4Km).toBeNull()
    expect(s.notes[0]).toMatch(/Import arsip Strava/)
  })

  it('riwayat 10 minggu: rata-rata, konsistensi, long run, pace tipikal, tren', () => {
    const s = summarizeFitness([...history(), run(TODAY, 5)], TODAY)
    expect(s.level).toBe('ok')
    // 4 minggu terakhir: long run 16..19 → (14+16 + 14+17 + 14+18 + 14+19)/4 = 31.5
    expect(s.avg4Km).toBe(31.5)
    expect(s.avg8Km).toBe(29.5)
    expect(s.runsPerWeek4).toBe(3)
    expect(s.activeWeeks8).toBe(8)
    expect(s.change4Pct).toBe(Math.round(((31.5 - 27.5) / 27.5) * 100))
    expect(s.longest8).toEqual({ km: 19, date: '2026-12-13' })
    expect(s.typicalPaceSec).toBe(360)
    expect(s.thisWeek).toMatchObject({ start: '2026-12-14', runs: 1, km: 5 })
    expect(s.weeks).toHaveLength(12)
    expect(s.weeks.slice(0, 2).every((w) => w.runs === 0)).toBe(true)
    expect(s.best.find((b) => b.label === '10K')).toMatchObject({ distanceKm: 10.0, paceSec: 380 })
    expect(s.hrCoveragePct).toBe(100)
  })

  it('riwayat < 4 minggu → rata-rata tidak dihitung (bukan dianggap 0)', () => {
    const s = summarizeFitness([run('2026-12-01', 5), run('2026-12-03', 6), run('2026-12-08', 7)], TODAY)
    expect(s.avg4Km).toBeNull()
    expect(s.level).toBe('limited')
    expect(s.notes.join(' ')).toMatch(/kurang dari 4 minggu/)
  })

  it('data basi → catatan import ulang; GPS ngaco & lari pendek tidak masuk pace', () => {
    const s = summarizeFitness([...history().map((a) => ({ ...a })), run('2026-11-30', 5, 100)], '2027-01-20')
    expect(s.daysSinceLast).toBeGreaterThan(14)
    expect(s.notes.join(' ')).toMatch(/import ulang/)
    const fresh = summarizeFitness([run('2026-12-10', 2), run('2026-12-11', 5, 100), run('2026-12-12', 4)], TODAY)
    expect(fresh.typicalPaceSec).toBeNull()
    expect(fresh.best).toEqual([])
  })
})
