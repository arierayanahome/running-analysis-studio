import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { shoeInsights } from '../insights/recovery'
import { StudioDB } from '../storage/db'
import type { Activity, Shoe } from '../storage/types'
import { deleteShoe, listShoes, saveShoe, setActivityShoe, setRetired, shoeFor, shoeTotals, validateShoe, emptyShoe } from './shoes'

const shoe = (id: string, o: Partial<Shoe> = {}): Shoe => ({ id, name: id, startDate: '2026-10-01', startKm: 0, limitKm: 700, isDefault: false, retired: false, createdAt: 0, ...o })
const run = (id: string, date: string, km: number, shoeId?: string | null): Activity => ({
  id, source: 'gpx', dedupeKey: id, name: id, sport: 'run', sportRaw: 'run', startTime: 0, date, distanceKm: km, movingSec: km * 360, elapsedSec: km * 360, elevationGainM: 0, avgHr: null, maxHr: null, importedAt: 0, ...(shoeId !== undefined ? { shoeId } : {}),
})

describe('sepatu', () => {
  const shoes = [shoe('shoe-aaaa', { isDefault: true, startKm: 500 }), shoe('shoe-bbbb', { startDate: '2026-01-01' })]
  it('otomatis ke default sejak mulai dipakai; pilihan manual & "tanpa sepatu" dihormati', () => {
    expect(shoeFor({ date: '2026-09-30' }, shoes)).toBeNull()
    expect(shoeFor({ date: '2026-10-01' }, shoes)?.id).toBe('shoe-aaaa')
    expect(shoeFor({ date: '2026-10-05', shoeId: 'shoe-bbbb' }, shoes)?.id).toBe('shoe-bbbb')
    expect(shoeFor({ date: '2026-10-05', shoeId: null }, shoes)).toBeNull()
    expect(shoeFor({ date: '2026-10-05' }, [shoe('x', { isDefault: true, retired: true })])).toBeNull()
  })

  it('total km = km awal + lari terhubung; insight mulai 85% batas', () => {
    const acts = [run('r1', '2026-09-20', 10), run('r2', '2026-10-02', 50), run('r3', '2026-10-03', 60), run('r4', '2026-10-04', 8, 'shoe-bbbb'), run('r5', '2026-10-05', 7, null)]
    const t = shoeTotals(shoes, acts)
    expect(t[0]).toMatchObject({ runs: 2, runKm: 110, totalKm: 610, lastRun: '2026-10-03' })
    expect(t[1]).toMatchObject({ runs: 1, totalKm: 8 })
    const ins = shoeInsights(t)
    expect(ins.map((i) => i.title)).toEqual(['Sepatu shoe-aaaa 610 / 700 km'])
    expect(shoeInsights(shoeTotals([shoe('z', { startKm: 720, isDefault: true })], []))[0]!.title).toBe('Sepatu z lewat batas: 720 / 700 km')
    expect(shoeInsights(shoeTotals([shoe('z', { startKm: 720, retired: true })], []))).toEqual([])
  })

  it('validasi form', () => {
    expect('errors' in validateShoe(emptyShoe('2026-12-17', true))).toBe(true)
    const ok = validateShoe({ ...emptyShoe('2026-12-17', true), name: ' Daily ', startKm: '120,5' })
    expect('value' in ok && ok.value).toMatchObject({ name: 'Daily', startKm: 120.5, limitKm: 700, isDefault: true })
    expect('errors' in validateShoe({ ...emptyShoe('2026-12-17', false), name: 'x', limitKm: '50' })).toBe(true)
  })

  it('repo: satu default, pensiun mencabut default, hapus mengembalikan lari ke otomatis', async () => {
    const db = new StudioDB(`shoe-${Math.random()}`)
    const a = await saveShoe(db, { name: 'A', startDate: '2026-10-01', startKm: 0, limitKm: 700, isDefault: true })
    const b = await saveShoe(db, { name: 'B', startDate: '2026-10-01', startKm: 0, limitKm: 700, isDefault: true })
    expect((await listShoes(db)).filter((s) => s.isDefault).map((s) => s.id)).toEqual([b.id])
    await setRetired(db, b.id, true)
    expect((await db.shoes.get(b.id))).toMatchObject({ retired: true, isDefault: false })
    await db.activities.add(run('r1', '2026-10-02', 5))
    await setActivityShoe(db, 'r1', a.id)
    expect((await db.activities.get('r1'))!.shoeId).toBe(a.id)
    await deleteShoe(db, a.id)
    expect('shoeId' in (await db.activities.get('r1'))!).toBe(false)
    db.close()
  })
})
