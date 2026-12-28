import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { memoCache } from './analyze'
import { clearDerived, DERIVED_DB, flushDerived, readDerived, resetDerivedForTest, warmDerived, writeDerived } from './derivedStore'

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
})
