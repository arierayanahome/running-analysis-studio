import { describe, expect, it } from 'vitest'
import { raceShoe, rotationLine, shoeBucket, shoeMainUse, shoeTotals, shoeUsage } from './shoes'
import type { Activity, RunType, Shoe } from '../storage/types'

const shoe = (id: string, o: Partial<Shoe> = {}): Shoe => ({ id, name: id === 'a' ? 'Harian' : 'Racer', startDate: '2026-01-01', startKm: 0, limitKm: 600, isDefault: id === 'a', retired: false, createdAt: 0, ...o })
const run = (id: string, date: string, km: number, shoeId: string) => ({ id, date, distanceKm: km, shoeId }) as Activity

describe('sepatu per jenis sesi (13C)', () => {
  const shoes = [shoe('a'), shoe('b')]
  const acts = [run('1', '2026-12-01', 8, 'a'), run('2', '2026-12-03', 12, 'a'), run('3', '2026-12-05', 6, 'b'), run('4', '2026-12-13', 10, 'b'), run('5', '2026-12-14', 5, 'a'), run('old', '2026-08-01', 20, 'a')]
  const types = new Map<string, RunType>([['1', 'easy'], ['2', 'long'], ['3', 'interval'], ['4', 'race']])
  const usage = shoeUsage(shoes, acts, types, '2026-12-24')
  it('kelompok jenis lari', () => {
    expect(shoeBucket('long')).toBe('easy')
    expect(shoeBucket('tempo')).toBe('hard')
    expect(shoeBucket('progression')).toBe('moderate')
    expect(shoeBucket(null)).toBe('unknown')
    expect(shoeBucket('other')).toBe('unknown')
  })
  it('km 90 hari per sepatu; lari lama tidak ikut; tanpa jenis = belum diketahui', () => {
    const a = usage.find((u) => u.shoeId === 'a')!
    expect(a).toMatchObject({ totalKm: 25, runs: 3, races: 0 })
    expect(a.km).toEqual({ easy: 20, moderate: 0, hard: 0, race: 0, unknown: 5 })
    expect(usage.find((u) => u.shoeId === 'b')!.km).toMatchObject({ hard: 6, race: 10 })
    expect(shoeMainUse(a)).toEqual({ bucket: 'easy', pct: 80 })
  })
  it('baris rotasi hanya fakta, ≥ 2 sepatu aktif', () => {
    expect(rotationLine(usage, shoes)).toBe('Harian: 80% santai · Racer: dipakai di 1 lomba')
    expect(rotationLine(usage, [shoes[0]!, shoe('b', { retired: true })])).toBeNull()
  })
  it('sepatu lomba: paling banyak km keras/lomba, bukan sekadar default', () => {
    const totals = shoeTotals(shoes, acts)
    expect(raceShoe(totals, usage)).toMatchObject({ total: { shoe: { id: 'b' } }, reason: 'hard' })
    expect(raceShoe(totals, shoeUsage(shoes, acts, new Map(), '2026-12-24'))).toMatchObject({ total: { shoe: { id: 'a' } }, reason: 'default' })
    expect(raceShoe([], [])).toBeNull()
  })
})
