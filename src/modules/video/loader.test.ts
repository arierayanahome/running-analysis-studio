import { describe, expect, it } from 'vitest'
import { codecWarning, describeMediaError, isFileUnreadable, readIntoMemory } from './loader'
import { capsSummary, capsText, decideCap, type Cap, type CodecCaps } from './capabilities'
import type { Mp4Info } from './mp4/parseMp4'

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

describe('10N pesan error video & kemampuan codec', () => {
  const info = (codecFamily: 'h264' | 'hevc', bitDepth: number | null): Mp4Info => ({
    majorBrand: 'isom', durationSec: 10, creationTime: null, moovAtEnd: false,
    video: { codecTag: codecFamily === 'hevc' ? 'hvc1' : 'avc1', codecFamily, codecString: codecFamily === 'hevc' ? 'hvc1.2.4.L153.90' : 'avc1.640028', profileLabel: null, bitDepth, codedWidth: 1920, codedHeight: 1080, rotation: 0, displayWidth: 1920, displayHeight: 1080, durationSec: 10, timing: null, keyframeCount: null, averageGop: null, encoderName: null },
  })
  const caps = (hevc8: Cap, hevc10: Cap): CodecCaps => ({ h264: 'yes', hevc8, hevc10 })
  const NR = 'NotReadableError: The requested file could not be read, typically due to permission problems'

  it('decideCap: WebCodecs/MediaCapabilities menang; canPlayType "" = tidak; selain itu tidak diketahui', () => {
    expect(decideCap({ canPlay: '', mediaCap: true, webCodecs: null })).toBe('yes')
    expect(decideCap({ canPlay: 'maybe', mediaCap: false, webCodecs: false })).toBe('no')
    expect(decideCap({ canPlay: '', mediaCap: null, webCodecs: null })).toBe('no')
    expect(decideCap({ canPlay: 'maybe', mediaCap: null, webCodecs: null })).toBe('unknown')
  })
  it('file tidak terbaca (NotReadableError) dilaporkan lebih dulu, bukan menyalahkan codec', () => {
    expect(isFileUnreadable(NR)).toBe(true)
    expect(isFileUnreadable('QuotaExceededError: x')).toBe(false)
    const m = describeMediaError(4, info('hevc', 8), { copyError: NR, caps: caps('yes', 'no') })
    expect(m).toMatch(/^Chrome tidak bisa membaca file video ini secara utuh/)
    expect(m).toMatch(/Galeri\/File Manager/)
    expect(m).not.toMatch(/HEVC/)
  })
  it('file tidak terbaca + HEVC 10-bit tak didukung → keduanya disebut', () => {
    const m = describeMediaError(4, info('hevc', 10), { copyError: NR, caps: caps('yes', 'no') })
    expect(m).toMatch(/secara utuh/)
    expect(m).toMatch(/HEVC 10-bit yang tidak didukung HP ini/)
  })
  it('HEVC: tips umum kamera HP & DJI, bukan hanya DJI; didukung → bukan salah codec', () => {
    const no = describeMediaError(4, info('hevc', 10), { caps: caps('yes', 'no') })
    expect(no).toMatch(/tidak dapat memutar video HEVC \(H\.265\) 10-bit\./)
    expect(no).toMatch(/kamera HP \(Realme, Samsung, Xiaomi/)
    expect(no).toMatch(/kamera DJI/)
    expect(describeMediaError(4, info('hevc', 8), {})).toMatch(/HEVC \(H\.265\) 8-bit \(kemungkinan\)/)
    expect(describeMediaError(4, info('hevc', 8), { caps: caps('yes', 'no') })).toMatch(/^HP ini mendukung HEVC 8-bit, tapi Chrome gagal/)
  })
  it('peringatan sebelum diputar hanya bila HP menjawab tidak bisa', () => {
    expect(codecWarning(info('hevc', 10), caps('yes', 'no'))).toMatch(/HEVC \(H\.265\) 10-bit/)
    expect(codecWarning(info('hevc', 8), caps('yes', 'no'))).toBeNull()
    expect(codecWarning(info('hevc', 8), caps('unknown', 'unknown'))).toBeNull()
    expect(codecWarning(info('h264', 8), caps('no', 'no'))).toBeNull()
    expect(capsText(caps('yes', 'no'))).toBe('H.264 ✓ · HEVC 8-bit ✓ · HEVC 10-bit ✗')
  })
  it('14X: ringkasan codec satu baris yang ramah', () => {
    expect(capsSummary({ h264: 'yes', hevc8: 'no', hevc10: 'no' })).toBe('HP ini bisa memutar H.264 ✓ · HEVC belum didukung')
    expect(capsSummary({ h264: 'yes', hevc8: 'yes', hevc10: 'no' })).toBe('HP ini bisa memutar H.264 ✓ · HEVC ✓')
    expect(capsSummary({ h264: 'unknown', hevc8: 'unknown', hevc10: 'unknown' })).toBe('Dukungan H.264 belum pasti · HEVC belum pasti')
  })
})
