import 'fake-indexeddb/auto'
import { liveQuery } from 'dexie'
import { describe, expect, it } from 'vitest'
import { StudioDB } from '../storage/db'
import type { ActivityStream } from '../storage/types'
import { allStreams } from './repo'

const st = (id: string, km = 5): ActivityStream =>
  ({ activityId: id, version: 1, source: 'gpx', fileName: `${id}.gpx`, startTime: 1, t: [0, 1], d: [0, km * 1000], moving: [true, true], ele: null, hr: null, cad: null, quality: { points: 2, medianSampleSec: 1, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1 }) as never

describe('allStreams (0.11.18)', () => {
  it('dibaca sekali dan dipakai bersama; salinan array boleh diurutkan; objek read-only', async () => {
    const db = new StudioDB(`s-${Math.random()}`)
    await db.activityStreams.bulkAdd([st('b'), st('a')])
    const one = await allStreams(db)
    const two = await allStreams(db)
    expect(one.map((s) => s.activityId).sort()).toEqual(['a', 'b'])
    expect(one).not.toBe(two)
    expect(one[0]).toBe(two[0]) // objek yang sama, tanpa salinan
    two.sort((x, y) => x.activityId.localeCompare(y.activityId))
    expect(Object.isFrozen(one[0])).toBe(true)
    expect(() => {
      ;(one[0] as { fileName: string }).fileName = 'x'
    }).toThrow()
  })

  it('tambah, ubah isi (put) dan hapus rekaman langsung terbaca', async () => {
    const db = new StudioDB(`s-${Math.random()}`)
    await db.activityStreams.add(st('a'))
    expect((await allStreams(db)).length).toBe(1)
    await db.activityStreams.add(st('b'))
    expect((await allStreams(db)).map((s) => s.activityId).sort()).toEqual(['a', 'b'])
    await db.activityStreams.put(st('a', 9))
    expect((await allStreams(db)).find((s) => s.activityId === 'a')!.d[1]).toBe(9000)
    await db.activityStreams.delete('b')
    expect((await allStreams(db)).map((s) => s.activityId)).toEqual(['a'])
    await db.activityStreams.clear()
    expect(await allStreams(db)).toEqual([])
  })

  it('basis data lain tidak tercampur', async () => {
    const a = new StudioDB(`s-${Math.random()}`)
    const b = new StudioDB(`s-${Math.random()}`)
    await a.activityStreams.add(st('x'))
    expect((await allStreams(a)).length).toBe(1)
    expect((await allStreams(b)).length).toBe(0)
  })

  it('live query terpicu ulang saat rekaman berubah', async () => {
    const db = new StudioDB(`s-${Math.random()}`)
    await db.activityStreams.add(st('a'))
    const seen: number[] = []
    const sub = liveQuery(async () => (await allStreams(db)).reduce((n, s) => n + s.d[1]!, 0)).subscribe((v) => seen.push(v))
    const until = async (v: number) => {
      for (let i = 0; i < 100 && seen.at(-1) !== v; i++) await new Promise((r) => setTimeout(r, 10))
    }
    await until(5000)
    await db.activityStreams.put(st('a', 7))
    await until(7000)
    await db.activityStreams.add(st('b', 3))
    await until(10000)
    sub.unsubscribe()
    expect(seen.at(0)).toBe(5000)
    expect(seen).toContain(7000)
    expect(seen.at(-1)).toBe(10000)
  })

  it('di dalam transaksi Dexie tetap aman', async () => {
    const db = new StudioDB(`s-${Math.random()}`)
    await db.activityStreams.add(st('a'))
    const n = await db.transaction('rw', [db.activityStreams, db.activities], async () => {
      const rows = await allStreams(db)
      await db.activityStreams.add(st('b'))
      return rows.length
    })
    expect(n).toBe(1)
    expect((await allStreams(db)).length).toBe(2)
  })
})
