import { describe, expect, it } from 'vitest'
import type { Activity, RunType } from '../storage/types'
import type { BestEffort } from '../streams/analyze'
import { checkTarget, effortsFor, observedMaxHr, predict, predictionSeries, riegelTime } from './predict'

let seq = 0
const run = (date: string, km: number, pace: number, hr: number | null, maxHr: number | null = null, extra: Partial<Activity> = {}): Activity => ({
  id: `a${++seq}`,
  source: 'strava',
  dedupeKey: `k${seq}`,
  name: `Lari ${date}`,
  sport: 'run',
  sportRaw: 'Run',
  startTime: Date.parse(`${date}T06:00:00Z`),
  date,
  distanceKm: km,
  movingSec: km * pace,
  elapsedSec: km * pace,
  elevationGainM: 20,
  avgHr: hr,
  maxHr,
  importedAt: 0,
  ...extra,
})
const none = new Map<string, RunType>()
const noSeg = new Map<string, BestEffort[]>()

describe('predict', () => {
  it('Riegel: 5K 25:00 → 10K ±52:07', () => {
    expect(Math.round(riegelTime(1500, 5, 10))).toBe(3127)
  })

  it('tanpa lari ≥ 3 km dalam 6 minggu → tidak ada angka', () => {
    const p = predict({ activities: [run('2026-09-01', 10, 360, 150)], types: none, segments: noSeg, asOf: '2026-12-16', distanceKm: 10 })
    expect(p.timeSec).toBeNull()
    expect(p.range).toBeNull()
    expect(p.notes[0]).toMatch(/belum bisa diprediksi/)
  })

  it('usaha keras (HR ≥ 88% maks) dipilih walau ada lari santai; keyakinan tinggi', () => {
    const acts = [run('2026-11-20', 8, 420, 140, 185), run('2026-12-06', 5, 330, 168, 186), run('2026-12-10', 12, 430, 142, 170)]
    const p = predict({ activities: acts, types: none, segments: noSeg, asOf: '2026-12-16', distanceKm: 10 })
    expect(observedMaxHr(acts, '2026-12-16')).toBe(186)
    expect(p.basis?.level).toBe('hard')
    expect(p.basis?.km).toBe(5)
    expect(p.confidence).toBe('high')
    expect(p.timeSec).toBe(Math.round(riegelTime(1650, 5, 10)))
    expect(p.range![1] - p.range![0]).toBeLessThan(p.timeSec! * 0.05)
  })

  it('hanya lari santai → keyakinan rendah, rentang condong ke cepat, catatan jujur', () => {
    const acts = [run('2026-12-01', 6, 430, 140, 185), run('2026-12-08', 8, 425, 141, 180)]
    const p = predict({ activities: acts, types: none, segments: noSeg, asOf: '2026-12-16', distanceKm: 10 })
    expect(p.confidence).toBe('low')
    expect(p.range![0]).toBeLessThan(p.timeSec! * 0.92)
    expect(p.notes.join(' ')).toMatch(/kemungkinan lebih cepat/)
  })

  it('jenis tempo dikonfirmasi = usaha keras; segmen 5 km dari GPX ikut dihitung', () => {
    const a = run('2026-12-05', 8, 360, null)
    const seg: BestEffort[] = [{ label: '5 km', distM: 5000, timeSec: 1700, paceSec: 340, startM: 1000 }]
    const types = new Map<string, RunType>([[a.id, 'tempo']])
    const eff = effortsFor({ activities: [a], types, segments: new Map([[a.id, seg]]), asOf: '2026-12-16', distanceKm: 10 })
    expect(eff.map((e) => e.kind).sort()).toEqual(['run', 'segment'])
    const p = predict({ activities: [a], types, segments: new Map([[a.id, seg]]), asOf: '2026-12-16', distanceKm: 10 })
    expect(p.basis?.kind).toBe('segment')
    expect(p.confidence).toBe('high')
  })

  it('konversi jauh (5 km → 21 km) menurunkan keyakinan & memberi catatan daya tahan', () => {
    const acts = [run('2026-12-06', 5, 330, 168, 186)]
    const p = predict({ activities: acts, types: none, segments: noSeg, asOf: '2026-12-16', distanceKm: 21.1 })
    expect(p.confidence).toBe('medium')
    expect(p.notes.join(' ')).toMatch(/daya tahan/)
  })

  it('trail run tidak dipakai', () => {
    const p = predict({ activities: [run('2026-12-06', 10, 500, 170, 186, { sport: 'trail-run' })], types: none, segments: noSeg, asOf: '2026-12-16', distanceKm: 10 })
    expect(p.timeSec).toBeNull()
  })
})

describe('target & deret', () => {
  const p = predict({ activities: [run('2026-12-06', 10, 360, 168, 186)], types: none, segments: noSeg, asOf: '2026-12-16', distanceKm: 10 })
  it('target di dalam / lebih lambat / lebih cepat dari rentang', () => {
    expect(checkTarget(p, 3600)?.status).toBe('within')
    expect(checkTarget(p, 3900)?.status).toBe('ahead')
    const b = checkTarget(p, 3300)!
    expect(b.status).toBe('behind')
    expect(b.needSecPerKm).toBe(30)
    expect(b.text).toMatch(/30 dtk\/km/)
  })
  it('deret per bulan memakai jendela 6 minggu ke belakang', () => {
    const acts = [run('2026-10-10', 10, 400, 168, 186), run('2026-12-06', 10, 360, 168, 186)]
    const s = predictionSeries({ activities: acts, types: none, segments: noSeg, distanceKm: 10 }, ['2026-10', '2026-11', '2026-12'], '2026-12-16')
    expect(s.map((x) => x.timeSec)).toEqual([4000, null, 3600]) // akhir Nov: lari Okt di luar 6 minggu
  })
})

describe('badge target kartu lomba (10J)', () => {
  it('menit bulat → sub-N / sub-J:MM, selain itu waktu lengkap', async () => {
    const { targetBadge } = await import('./predict')
    expect(targetBadge(1800)).toBe('sub-30')
    expect(targetBadge(2700)).toBe('sub-45')
    expect(targetBadge(3600)).toBe('sub-1:00')
    expect(targetBadge(4800)).toBe('sub-1:20')
    expect(targetBadge(1650)).toBe('27:30')
    expect(targetBadge(0)).toBe('—')
  })
  it('11L: prediksi memakai usaha tercepat dari semua tingkat, bukan lari keras yang lambat', () => {
    const slowHard = run('2026-12-14', 6, 570, 150, null, { id: 'slow-hard' })
    const goodEasy = run('2026-12-08', 5, 360, 140, null, { id: 'good-easy' })
    const p = predict({ activities: [slowHard, goodEasy], types: new Map([['slow-hard', 'tempo'], ['good-easy', 'easy']]), segments: noSeg, asOf: '2026-12-16', distanceKm: 5 })
    expect(p.basis?.activityId).toBe('good-easy')
    expect(p.timeSec).toBeLessThan(1900)
  })
})

describe('audit program 31 Des: keyakinan & target', () => {
  // nomor 3: lari cepat tanpa data usaha tidak boleh menurunkan keyakinan yang sudah didukung lomba
  const race10 = { ...run('2027-01-10', 10, 300, 172), id: 'lomba' }
  const easy = [run('2027-01-12', 8, 380, 140), run('2027-01-14', 6, 385, 138)]
  const types = new Map<string, RunType>([['lomba', 'race']])
  const base = { types, segments: noSeg, asOf: '2027-01-20', distanceKm: 10, maxHr: 185 }
  it('lomba 10K saja → keyakinan tinggi', () => {
    expect(predict({ ...base, activities: [race10, ...easy] }).confidence).toBe('high')
  })
  it('ditambah lari 5 km sedikit lebih cepat tanpa HR → waktu ikut yang tercepat, keyakinan tetap tinggi + catatan', () => {
    const p = predict({ ...base, activities: [race10, ...easy, { ...run('2027-01-17', 5, 285, null), id: 'cepat' }] })
    expect(p.basis?.activityId).toBe('cepat')
    expect(p.timeSec).toBeLessThan(3000)
    expect(p.confidence).toBe('high')
    expect(p.notes.join(' ')).toMatch(/Keyakinan mengikuti/)
  })
  it('lari santai jauh lebih cepat (> 3%) → keyakinan tetap dari dasarnya (rendah)', () => {
    const p = predict({ ...base, activities: [race10, ...easy, { ...run('2027-01-17', 5, 270, null), id: 'cepat' }] })
    expect(p.confidence).toBe('low')
  })
})
