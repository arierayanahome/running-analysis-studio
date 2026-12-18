import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { StudioDB } from '../storage/db'
import type { BattleRun } from '../storage/types'
import { battleStats, battleWindows, metricRows, monthlySeries, toBattleRuns, validateProfileName } from './battle'
import { addBattleProfile, BattleError } from './repo'

const run = (date: string, km: number, min: number | null = km * 6): BattleRun => ({ date, distanceKm: km, movingSec: min === null ? null : min * 60, elapsedSec: min === null ? null : min * 60 + 30 })

describe('9F battle mode', () => {
  it('nama profil: wajib, ≤ 30, bukan "Saya", tidak dobel', () => {
    expect(validateProfileName('  ', [])).toMatch(/Isi/)
    expect(validateProfileName('x'.repeat(31), [])).toMatch(/30/)
    expect(validateProfileName('saya', [])).toMatch(/Saya/)
    expect(validateProfileName('Rina', ['rina'])).toMatch(/sudah dipakai/)
    expect(validateProfileName(' Kak  Rina ', [])).toBeNull()
  })
  it('hanya lari berjarak & tidak di masa depan, urut tanggal', () => {
    const r = toBattleRuns([{ date: '2026-12-20', distanceKm: 5, movingSec: 1, elapsedSec: 1 }, { date: '2026-12-02', distanceKm: null, movingSec: 1, elapsedSec: 1 }, { date: '2026-12-03', distanceKm: 4, movingSec: 1, elapsedSec: 1 }, { date: '2026-12-01', distanceKm: 3, movingSec: 1, elapsedSec: 1 }], '2026-12-18')
    expect(r.map((x) => x.date)).toEqual(['2026-12-01', '2026-12-03'])
  })
  it('jendela "sejak mulai" = N hari pertama masing-masing, N = yang lebih pendek', () => {
    const a = [run('2026-01-01', 5)]
    const b = [run('2026-12-09', 5)]
    const w = battleWindows('start', a, b, '2026-12-18')
    expect(w.days).toBe(10)
    expect(w.a).toEqual({ from: '2026-01-01', to: '2026-01-10' })
    expect(w.b).toEqual({ from: '2026-12-09', to: '2026-12-18' })
    expect(battleWindows('start', [], b, '2026-12-18').a).toBeNull()
    expect(battleWindows('year', a, b, '2026-12-18').a).toEqual({ from: '2026-01-01', to: '2026-12-18' })
    expect(battleWindows('12m', a, b, '2026-12-18').a?.from).toBe('2025-12-19')
  })
  it('statistik: km, hari aktif, terjauh, konsistensi & minggu beruntun', () => {
    // Senin 30 Nov – Minggu 20 Des 2026 = 3 minggu; lari di minggu 1 & 2 (dua lari sehari di minggu 2)
    const runs = [run('2026-12-01', 5), run('2026-12-08', 10), run('2026-12-08', 3), run('2026-11-01', 21)]
    const s = battleStats(runs, { from: '2026-11-30', to: '2026-12-20' })
    expect(s).toMatchObject({ km: 18, runs: 3, activeDays: 2, longestKm: 10, weekAvgKm: 6, consistencyPct: 67, streakWeeks: 2 })
  })
  it('5K/10K: lari utuh di rentang jarak, dinormalisasi; di luar rentang tidak dihitung', () => {
    const s = battleStats([run('2026-12-01', 5.5, 33), run('2026-12-02', 4.8, 30), run('2026-12-03', 6, 30), run('2026-12-04', 10, 60), run('2026-12-05', 10.5, null)], { from: '2026-12-01', to: '2026-12-31' })
    expect(s.best5k).toEqual({ sec: 1800, date: '2026-12-01', distanceKm: 5.5 })
    expect(s.best10k?.sec).toBe(3600)
    expect(battleStats([run('2026-12-03', 6, 30)], { from: '2026-12-01', to: '2026-12-31' }).best5k).toBeNull()
  })
  it('papan: pemenang per baris; waktu lebih kecil menang; seri & kosong tanpa pemenang', () => {
    const w = { from: '2026-12-01', to: '2026-12-31' }
    const A = battleStats([run('2026-12-01', 5, 25), run('2026-12-10', 5, 30)], w)
    const B = battleStats([run('2026-12-02', 12, 70)], w)
    const rows = Object.fromEntries(metricRows(A, B).map((r) => [r.key, r]))
    expect(rows.km!.lead).toBe('b')
    expect(rows.runs!.lead).toBe('a')
    expect(rows.best5k!.lead).toBeNull() // B tidak punya 5K
    expect(rows.consistencyPct!.lead).toBe('a')
    const empty = battleStats([], w)
    expect(metricRows(A, empty).every((r) => r.b === null && r.lead === null)).toBe(true)
    expect(metricRows(A, A).every((r) => r.lead === null)).toBe(true)
  })
  it('grafik bulanan: kalender per yyyy-mm; "sejak mulai" per blok 30 hari', () => {
    const a = [run('2026-10-05', 5), run('2026-12-01', 7)]
    const b = [run('2026-11-11', 4)]
    const cal = monthlySeries(a, b, { from: '2026-10-01', to: '2026-12-18' }, { from: '2026-10-01', to: '2026-12-18' }, false)
    expect(cal).toEqual([{ label: '2026-10', a: 5, b: 0 }, { label: '2026-11', a: 0, b: 4 }, { label: '2026-12', a: 7, b: 0 }])
    const al = monthlySeries(a, b, { from: '2026-10-05', to: '2026-11-13' }, { from: '2026-11-11', to: '2026-12-20' }, true)
    expect(al).toEqual([{ label: 'Bln 1', a: 5, b: 4 }, { label: 'Bln 2', a: 0, b: 0 }])
  })
  it('import profil: wajib izin, hanya lari, tanpa nama aktivitas', async () => {
    const db = new StudioDB(`battle-${Math.random()}`)
    const csv = 'Activity ID,Activity Date,Activity Name,Activity Type,Elapsed Time,Distance,Moving Time\n1,"Dec 1, 2026, 6:00:00 AM",Lari rahasia,Run,1830,5.0,1800\n2,"Dec 2, 2026, 6:00:00 AM",Gowes,Ride,3600,20.0,3500\n'
    const file = new File([csv], 'activities.csv')
    await expect(addBattleProfile(db, file, 'Rina', false, '2026-12-18')).rejects.toBeInstanceOf(BattleError)
    const p = await addBattleProfile(db, file, 'Rina', true, '2026-12-18')
    expect(p.runs).toHaveLength(1)
    expect(p.skipped).toBe(1)
    expect(JSON.stringify(p)).not.toMatch(/rahasia/)
    await expect(addBattleProfile(db, file, 'rina', true, '2026-12-18')).rejects.toThrow(/sudah dipakai/)
    db.close()
  })
})
