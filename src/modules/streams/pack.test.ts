import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb } from '../storage'
import type { ActivityStream } from '../storage/types'
import { analyzeStream, setStreamSig, streamSig } from './analyze'
import { channelsOf } from './channels'
import { clearPack, packStream, readPack, unpackStream, writePack } from './pack'
import { allStreams } from './repo'

const mk = (id: string, over: Partial<ActivityStream> = {}): ActivityStream => {
  const n = 900
  const t = Array.from({ length: n }, (_, i) => i * 1.5)
  return {
    activityId: id, version: 1, source: 'gpx', fileName: 'uji.gpx', startTime: 1_750_000_000_000,
    t, d: t.map((x) => Math.round(x * 27) / 10), moving: t.map((_, i) => i > 0 && i % 50 !== 0),
    ele: t.map((_, i) => (i % 9 ? Math.round(Math.sin(i / 50) * 300) / 10 : null)), hr: t.map((_, i) => (i % 7 ? 120 + (i % 60) : null)), cad: null,
    quality: { points: n, medianSampleSec: 1.5, gaps: 0, jumps: 0, cadDoubled: false }, importedAt: 1, ...over,
  }
}
const plain = (s: ActivityStream) => ({ ...s })

describe('0.11.60: salinan ringkas rekaman', () => {
  it('bolak-balik tanpa kehilangan angka, termasuk jarak jauh, null, dan angka di luar satu desimal', () => {
    for (const s of [mk('a'), mk('b', { d: mk('b').t.map((x) => x * 60), cad: mk('b').t.map(() => 172) }), mk('c', { t: mk('c').t.map((x) => x + 0.123456), ele: mk('c').t.map((_, i) => (i ? 0.05 * i : null)) }), mk('d', { hr: null, ele: null })]) {
      const back = unpackStream(structuredClone(packStream(s)))
      expect(plain(back)).toEqual(s)
      expect(streamSig(back)).toBe(streamSig(s))
      expect(channelsOf(back)).toEqual(channelsOf(s))
      expect(analyzeStream(back)).toEqual(analyzeStream(s))
      expect(structuredClone(plain(back))).toEqual(s)
    }
  })
  it('tanda & kanal dibaca tanpa mengurai isi rekaman', () => {
    const p = packStream(mk('a'))
    const boom = new Proxy(p.t, { get: () => { throw new Error('terurai') } })
    const s = unpackStream({ ...p, t: boom, d: boom, hr: boom, ele: boom })
    expect(streamSig(s)).toBe(p.sig)
    expect(channelsOf(s)).toEqual({ hr: true, cad: false, ele: true })
    expect(() => s.t).toThrow('terurai')
  })
  it('tanda hanya diingat untuk rekaman beku', () => {
    const s = mk('a')
    const before = streamSig(s)
    s.d[s.d.length - 1]! += 10
    expect(streamSig(s)).not.toBe(before)
    setStreamSig(s, 'x')
    expect(streamSig(s)).toBe('x')
  })
})

describe('0.11.60: salinan hanya dipakai bila masih sama dengan tabelnya', () => {
  const store = new Map<string, string>()
  beforeEach(async () => {
    store.clear()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) })
    await clearPack()
    await getDb().activityStreams.clear()
  })
  afterEach(async () => {
    await getDb().activityStreams.clear()
    vi.unstubAllGlobals()
  })
  const gen = () => store.get('rt40-streams-gen')!
  const sync = async () => {
    const rows = await getDb().activityStreams.toArray()
    await writePack(gen(), rows, () => true)
    return rows.map((r) => r.activityId)
  }
  it('sah sesudah ditulis; batal sesudah tambah, ganti isi, atau hapus', async () => {
    const db = getDb()
    await db.activityStreams.bulkAdd([mk('b'), mk('a')])
    let ids = await sync()
    expect((await readPack(gen(), ids))!.map((s) => s.activityId)).toEqual(['a', 'b'])
    // isi diganti dengan id yang sama (gabung lari, pulihkan cadangan)
    await db.activityStreams.put(mk('a', { hr: null }))
    expect(await readPack(gen(), ids)).toBeNull()
    expect((await allStreams(db)).find((s) => s.activityId === 'a')!.hr).toBeNull()
    ids = await sync()
    expect(await readPack(gen(), ids)).toHaveLength(2)
    await db.activityStreams.update('a', { fileName: 'lain.gpx' })
    expect(await readPack(gen(), ids)).toBeNull()
    ids = await sync()
    await db.activityStreams.delete('b')
    expect(await readPack(gen(), ids)).toBeNull()
    expect(await allStreams(db)).toHaveLength(1)
  })
  it('daftar id berbeda, penanda hilang, atau data berubah saat menulis → tidak dipakai', async () => {
    await getDb().activityStreams.add(mk('a'))
    const ids = await sync()
    expect(await readPack(gen(), [...ids, 'x'])).toBeNull()
    expect(await readPack(gen(), ['x'])).toBeNull()
    expect(await readPack(null, ids)).toBeNull()
    await clearPack()
    await writePack(gen(), [mk('a')], () => false)
    expect(await readPack(gen(), ids)).toBeNull()
  })
})
