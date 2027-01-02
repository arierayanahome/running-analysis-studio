import { describe, expect, it } from 'vitest'
import type { Activity } from '../storage/types'
import { summarizeFitness, weeklyVolume, monthlyVolume, yearlyVolume } from './fitness'
import { periodVolumes } from '../history/periods'
import { runTotals } from '../calendar/calendar'
import { buildMonthly } from '../streams/monthly'
import { ringkasWeek } from '../ringkas/ringkas'
import { dupeDates } from '../activities/duplicates'
import { predict } from '../insights/predict'
import { estimateVdot } from '../physio/physio'

/** Audit 15L: angka yang sama harus sama di semua kartu, termasuk kasus tepi. */
const TODAY = '2026-12-27'
let n = 0
const A = (date: string, km: number | null, o: Partial<Activity> = {}): Activity => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  n++
  return { id: `a${n}`, source: 'strava', dedupeKey: `k${n}`, name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: Date.UTC(y, m - 1, d, 23 - 7 - n % 3), date, distanceKm: km, movingSec: km ? Math.round(km * 400) : 1800, elapsedSec: km ? Math.round(km * 420) : 1900, elevationGainM: 0, avgHr: 140, maxHr: 170, importedAt: 1, ...o }
}
const acts = [
  A('2025-12-31', 10),
  A('2026-11-30', 5.05),
  A('2026-12-01', 7.33),
  A('2026-12-20', 6.66),
  A('2026-12-21', 5.55),
  A('2026-12-22', 12.04, { sport: 'trail-run' }),
  A('2026-12-23', 3.33, { sport: 'virtual-run' }),
  A('2026-12-24', null),
  A('2026-12-26', 4.44),
  A('2026-12-26', 2.22),
  A('2026-12-28', 9.99),
]

describe('konsistensi antar kartu (audit 15L)', () => {
  it('km & jumlah lari minggu ini sama: Kondisi, Volume, Riwayat, Beranda Ringkas', () => {
    const r = ringkasWeek({ today: TODAY, activities: acts.filter((a) => a.date <= TODAY), workouts: null, matches: new Map(), planRaces: [] })
    const all = [summarizeFitness(acts, TODAY).thisWeek, weeklyVolume(acts, TODAY).at(-1)!, periodVolumes(acts, 'week', TODAY).at(-1)!, r]
    for (const x of all) expect({ km: x.km, runs: x.runs }).toEqual({ km: 27.6, runs: 5 })
  })
  it('bulan ini sama: Volume, Riwayat, Laporan bulanan', () => {
    const m = buildMonthly({ activities: acts, types: new Map(), ym: '2026-12', today: TODAY }).current
    for (const x of [monthlyVolume(acts, TODAY).current, periodVolumes(acts, 'month', TODAY).at(-1)!, m]) expect({ km: x.km, runs: x.runs }).toEqual({ km: 41.6, runs: 7 })
  })
  it('tahun ini & total: lari tanpa jarak / bertanggal ke depan tidak dihitung', () => {
    expect(yearlyVolume(acts, TODAY).current).toEqual({ km: 46.6, runs: 8 })
    expect(periodVolumes(acts, 'year', TODAY).at(-1)).toMatchObject({ km: 46.6, runs: 8 })
    expect(runTotals(acts.filter((a) => a.date <= TODAY))).toEqual({ days: 8, km: 56.6, since: '2025' })
  })
  it('lari dobel: jam tumpang tindih → tanggalnya disebut', () => {
    const t = Date.UTC(2026, 11, 14, 22)
    const d = [A('2026-12-15', 8, { startTime: t }), A('2026-12-15', 8.1, { startTime: t + 90_000 }), A('2026-12-16', 5, { startTime: t + 86_400_000 }), A('2026-12-16', 3, { startTime: t + 86_400_000 + 4 * 3600e3 })]
    expect(dupeDates(d, '2026-01-01', TODAY)).toEqual(['2026-12-15'])
  })
  it('prediksi & VDOT: HR maks dari Setelan menentukan tingkat usaha → keyakinan sama di semua halaman yang mengisinya', () => {
    const runs = [A('2026-12-10', 10, { avgHr: 160, movingSec: 3300 }), A('2026-12-05', 5, { avgHr: 155, maxHr: 176, movingSec: 1650 })]
    const base = { activities: runs, types: new Map(), segments: new Map(), asOf: TODAY }
    expect(predict({ ...base, distanceKm: 5, maxHr: 190 }).confidence).toBe('medium')
    expect(predict({ ...base, distanceKm: 5 }).confidence).toBe('high')
    expect(estimateVdot({ ...base, maxHr: 190 })!.confidence).toBe('low')
    expect(estimateVdot(base)!.confidence).toBe('high')
  })
})

describe('audit relasi antar halaman (15N)', () => {
  it('bulan lari pertama dihitung sejak lari pertama → tidak ada "Naik tajam" palsu', async () => {
    // lari 4×/minggu ±8 km sejak 20 Okt, stabil
    const since = (day: number) => {
      const runs: Activity[] = []
      for (let d = Date.UTC(2026, 9, day); d <= Date.UTC(2026, 11, 27); d += 86_400_000) {
        const iso = new Date(d).toISOString().slice(0, 10)
        if ([1, 3, 5, 6].includes(new Date(d).getUTCDay())) runs.push(A(iso, 8))
      }
      return buildMonthly({ activities: runs, types: new Map(), ym: '2026-12', today: TODAY }).load
    }
    // mulai 15 Okt: Oktober dihitung 17 hari → volume stabil
    expect(since(15).status).toBe('stable')
    expect(since(15).baseMonths).toBe(2)
    // mulai 20 Okt: Oktober cuma 12 hari → dilewati, belum bisa dinilai (dulu: "Naik tajam")
    expect(since(20).status).toBeNull()
  })
  it('target hari lari ikut program aktif; tanpa program ikut kebiasaan (0.11.48)', async () => {
    const { weekTargetFor } = await import('../widget/summary')
    const runs = (n: number) => [7, 14, 21, 28].flatMap((w) => Array.from({ length: n }, (_, i) => ({ date: new Date(Date.parse('2026-12-14T00:00:00Z') + (i - w) * 86_400_000).toISOString().slice(0, 10), distanceKm: 4, avgHr: null })))
    expect(weekTargetFor(null)).toBe(3)
    expect(weekTargetFor(null, [], '2026-12-16')).toBe(3)
    expect(weekTargetFor(null, runs(1), '2026-12-16')).toBe(2)
    expect(weekTargetFor(null, runs(3), '2026-12-16')).toBe(3)
    expect(weekTargetFor(null, runs(7), '2026-12-16')).toBe(5)
    expect(weekTargetFor([1, 3, 5, 6])).toBe(4)
  })
  it('pace ambang dari jam berlaku per tanggal (riwayat angka jam)', async () => {
    const { watchValueAt } = await import('../physio/watchLog')
    const s = { zeppVo2: 45, zeppLt: { hr: 168, paceSec: 312, date: '2026-12-02' }, watchLog: [
      { id: 'a', date: '2026-10-01', vo2: 43, ltHr: 164, ltPace: 330 },
      { id: 'b', date: '2026-12-02', vo2: 45, ltHr: 168, ltPace: 312 },
    ] }
    expect(watchValueAt(s, 'ltPace', '2026-11-30')).toBe(330)
    expect(watchValueAt(s, 'ltPace', TODAY)).toBe(312)
    expect(watchValueAt(s, 'ltPace', '2026-09-01')).toBeNull()
    expect(watchValueAt({ zeppVo2: null, zeppLt: { hr: 168, paceSec: 312, date: '2026-12-02' } }, 'ltPace', '2026-11-01')).toBeNull()
  })
  it('prediksi Kejar PB memakai HR maks Setelan (sama dengan ubin Prediksi)', async () => {
    const { racePrediction } = await import('../insights/home')
    const runs = [A('2026-12-10', 10, { avgHr: 160, movingSec: 3300 }), A('2026-12-05', 5, { avgHr: 155, maxHr: 176, movingSec: 1650 })]
    const base = { today: TODAY, activities: runs, types: new Map(), segments: new Map(), races: [] }
    const tile = predict({ activities: runs, types: new Map(), segments: new Map(), asOf: TODAY, distanceKm: 10, maxHr: 190 })
    expect(racePrediction({ ...base, maxHr: 190 }).prediction.confidence).toBe(tile.confidence)
  })
})
