import { describe, expect, it } from 'vitest'
import { readIntoMemory } from './loader'

/** Blob palsu: potongan pertama gagal dibaca `failTimes` kali (meniru file galeri Android yang belum siap). */
function flaky(bytes: Uint8Array, failTimes: number) {
  let fails = 0
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'video/mp4' })
  return {
    size: blob.size,
    type: blob.type,
    slice(start?: number, end?: number) {
      const part = blob.slice(start, end)
      return {
        arrayBuffer: () => (start === 0 && fails++ < failTimes ? Promise.reject(new DOMException('belum siap', 'NotReadableError')) : part.arrayBuffer()),
      } as Blob
    },
  }
}

describe('readIntoMemory', () => {
  const data = Uint8Array.from({ length: 9 * 1024 * 1024 }, (_, i) => i % 251)

  it('menyalin seluruh isi per potongan, utuh', async () => {
    const out = await readIntoMemory(new Blob([data]))
    expect(out.size).toBe(data.length)
    expect(new Uint8Array(await out.arrayBuffer())[5_000_000]).toBe(data[5_000_000])
  })

  it('mencoba ulang potongan yang gagal dibaca sementara', async () => {
    const out = await readIntoMemory(flaky(data, 2))
    expect(out.size).toBe(data.length)
  }, 10_000)

  it('menyerah setelah batas percobaan → error asli diteruskan', async () => {
    await expect(readIntoMemory(flaky(data, 99))).rejects.toThrow('belum siap')
  }, 10_000)
})
