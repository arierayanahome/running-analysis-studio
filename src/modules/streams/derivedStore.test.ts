import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { memoCache } from './analyze'
import { clearDerived, DERIVED_DB, DERIVED_VERSION, derivedStamp, flushDerived, liveKey, readDerived, resetDerivedForTest, storeKey, warmDerived, writeDerived } from './derivedStore'

const putRaw = (rows: [string, unknown][]) =>
  new Promise<void>((res) => {
    const r = indexedDB.open(DERIVED_DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore('kv')
    r.onsuccess = () => {
      const tx = r.result.transaction('kv', 'readwrite')
      for (const [k, v] of rows) tx.objectStore('kv').put({ v, at: 1 }, k)
      tx.oncomplete = () => (r.result.close(), res())
    }
  })

const raw = () =>
  new Promise<{ keys: string[]; n: number }>((res) => {
    const r = indexedDB.open(DERIVED_DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore('kv')
    r.onsuccess = () => {
      const q = r.result.transaction('kv').objectStore('kv').getAllKeys()
      q.onsuccess = () => {
        r.result.close()
        res({ keys: q.result.map(String), n: q.result.length })
      }
    }
  })

describe('cache hasil olahan GPX (0.11.16)', () => {
  beforeEach(async () => {
    await clearDerived()
    resetDerivedForTest()
  })

  it('hasil dihitung sekali, disimpan, dan dipakai lagi di sesi berikutnya tanpa menghitung ulang', async () => {
    await warmDerived()
    let calls = 0
    const memo1 = memoCache<{ v: number; arr: number[] } | null>(10, 'uji')
    expect(memo1('a|1', () => (calls++, { v: 42, arr: [1, 2] }))).toEqual({ v: 42, arr: [1, 2] })
    expect(memo1('kosong', () => (calls++, null))).toBeNull()
    await flushDerived()
    expect(calls).toBe(2)

    // "aplikasi dibuka lagi": memori kosong, memo baru
    resetDerivedForTest()
    await warmDerived()
    const memo2 = memoCache<{ v: number; arr: number[] } | null>(10, 'uji')
    expect(memo2('a|1', () => (calls++, { v: 0, arr: [] }))).toEqual({ v: 42, arr: [1, 2] })
    expect(memo2('kosong', () => (calls++, { v: 0, arr: [] }))).toBeNull()
    expect(calls).toBe(2)
    // kunci lain (rekaman berubah) → dihitung
    expect(memo2('a|2', () => (calls++, { v: 7, arr: [] }))?.v).toBe(7)
    expect(calls).toBe(3)
  })

  it('memo tanpa persist tidak menulis apa pun', async () => {
    await warmDerived()
    const memo = memoCache<number>(10)
    memo('x', () => 1)
    await flushDerived()
    expect((await raw()).n).toBe(0)
  })

  it('entri versi aplikasi lain dibuang saat dimuat', async () => {
    await warmDerived()
    writeDerived('uji:baru', 1)
    await flushDerived()
    await new Promise<void>((res) => {
      const r = indexedDB.open(DERIVED_DB, 1)
      r.onsuccess = () => {
        const tx = r.result.transaction('kv', 'readwrite')
        tx.objectStore('kv').put({ v: 99, at: 1 }, '0.0.1#1|uji:lama')
        tx.oncomplete = () => (r.result.close(), res())
      }
    })
    resetDerivedForTest()
    await warmDerived()
    expect(readDerived('uji:baru')).toBe(1)
    expect(readDerived('uji:lama')).toBeUndefined()
    const { keys } = await raw()
    expect(keys.some((k) => k.endsWith('uji:lama'))).toBe(false)
    expect(keys.some((k) => k.endsWith('uji:baru'))).toBe(true)
  })

  it('Hapus semua data → cache hilang', async () => {
    await warmDerived()
    writeDerived('uji:z', 5)
    await flushDerived()
    await clearDerived()
    expect(readDerived('uji:z')).toBeUndefined()
    expect((await raw()).n).toBe(0)
  })

  describe('bertahan antar-update (0.11.20)', () => {
    it('kode pengolah GPX punya sidik jari dari build; memo tanpa sidik jari memakai versi aplikasi', () => {
      for (const n of ['analyze', 'classify', 'zones']) expect(derivedStamp(n)).toMatch(/^[0-9a-f]{12}$/)
      expect(derivedStamp('uji')).toBe(`app-${__APP_VERSION__}`)
      expect(storeKey('analyze:a|1')).toBe(`v${DERIVED_VERSION}#${derivedStamp('analyze')}|analyze:a|1`)
      expect(liveKey(storeKey('zones:s|185|60'))).toBe('zones:s|185|60')
    })

    it('hasil dari versi aplikasi LAIN tetap dipakai bila sidik jari kodenya sama; sidik jari lain atau format lama dibuang', async () => {
      const fp = derivedStamp('analyze')
      await putRaw([
        [`v${DERIVED_VERSION}#${fp}|analyze:tetap`, { km: 5 }], // ditulis versi aplikasi sebelumnya, rumus sama
        [`v${DERIVED_VERSION}#000000000000|analyze:rumus-lama`, { km: 9 }], // rumus berubah sejak ditulis
        [`v${DERIVED_VERSION}#${fp}|classify:salah-nama`, 'x'], // sidik jari milik memo lain
        [`v${DERIVED_VERSION + 1}#${fp}|analyze:versi-bentuk`, 'x'], // DERIVED_VERSION lain
        ['0.11.19#1|analyze:format-0.11.16', 'x'], // format kunci 0.11.16–0.11.19
        [`v${DERIVED_VERSION}#app-0.0.1|uji:app-lama`, 'x'], // memo tanpa sidik jari, versi aplikasi lain
      ])
      await warmDerived()
      expect(readDerived('analyze:tetap')).toEqual({ km: 5 })
      for (const k of ['analyze:rumus-lama', 'classify:salah-nama', 'analyze:versi-bentuk', 'analyze:format-0.11.16', 'uji:app-lama']) expect(readDerived(k)).toBeUndefined()
      const { keys } = await raw()
      expect(keys).toEqual([`v${DERIVED_VERSION}#${fp}|analyze:tetap`])
    })

    it('memo analisis sungguhan tidak menghitung ulang setelah "update" yang tidak mengubah rumus', async () => {
      await warmDerived()
      let calls = 0
      memoCache<number>(10, 'analyze')('rekaman-1', () => (calls++, 1))
      await flushDerived()
      resetDerivedForTest() // aplikasi diperbarui & dibuka lagi: memori kosong, sidik jari sama
      await warmDerived()
      expect(memoCache<number>(10, 'analyze')('rekaman-1', () => (calls++, 2))).toBe(1)
      expect(calls).toBe(1)
    })
  })
})
