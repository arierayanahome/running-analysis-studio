import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { bufferByteSource, type ByteSource } from './byteSource'
import { Mp4ParseError, parseMp4 } from './parseMp4'

const fixture = (name: string) =>
  bufferByteSource(new Uint8Array(readFileSync(new URL(`../../../../tests/fixtures/video/${name}`, import.meta.url))))

/** Menghitung byte yang dibaca untuk memastikan parser tidak membaca seluruh file. */
function counting(src: ByteSource) {
  const stats = { bytes: 0 }
  return {
    stats,
    src: { size: src.size, read: (o: number, l: number) => src.read(o, l).then((b) => ((stats.bytes += b.byteLength), b)) },
  }
}

describe('parseMp4', () => {
  it('H.264 25 FPS CFR + tanggal rekam', async () => {
    const info = await parseMp4(fixture('h264-25fps.mp4'))
    const v = info.video!
    expect(v.codecFamily).toBe('h264')
    expect(v.codecString).toMatch(/^avc1\.64/)
    expect(v.profileLabel).toBe('High')
    expect(v.bitDepth).toBe(8)
    expect([v.codedWidth, v.codedHeight]).toEqual([320, 180])
    expect(v.rotation).toBe(0)
    expect(v.timing).toMatchObject({ sampleCount: 75, nominalFps: 25, constant: true })
    expect(v.timing!.averageFps).toBeCloseTo(25, 1)
    expect(v.durationSec).toBeCloseTo(3, 1)
    expect(v.averageGop).toBeCloseTo(25, 0)
    expect(info.creationTime?.toISOString()).toBe('2026-12-01T06:30:00.000Z')
    expect(info.moovAtEnd).toBe(false)
  })

  it('moov di akhir file (seperti hasil WhatsApp) tetap terbaca, tanpa membaca mdat', async () => {
    const { src, stats } = counting(fixture('h264-30fps-dup-moov-end.mp4'))
    const info = await parseMp4(src)
    expect(info.moovAtEnd).toBe(true)
    expect(info.video!.timing).toMatchObject({ sampleCount: 90, nominalFps: 30 })
    expect(stats.bytes).toBeLessThan(src.size / 10)
  })

  it('HEVC 10-bit: codec string hvc1 & bit depth', async () => {
    const v = (await parseMp4(fixture('hevc-10bit-25fps.mp4'))).video!
    expect(v.codecFamily).toBe('hevc')
    expect(v.codecTag).toBe('hvc1')
    expect(v.bitDepth).toBe(10)
    expect(v.profileLabel).toBe('Main 10')
    expect(v.codecString).toMatch(/^hvc1\.2\.4\.L\d+/)
    expect(v.timing!.nominalFps).toBe(25)
  })

  it('rotasi: dimensi tampilan ditukar', async () => {
    const v = (await parseMp4(fixture('h264-50fps-rot90.mp4'))).video!
    expect([90, 270]).toContain(v.rotation)
    expect([v.displayWidth, v.displayHeight]).toEqual([180, 320])
    expect(v.timing!.nominalFps).toBe(50)
  })

  it('VFR terdeteksi sebagai tidak konstan', async () => {
    const v = (await parseMp4(fixture('h264-vfr.mp4'))).video!
    expect(v.timing!.constant).toBe(false)
    expect(v.timing!.maxFrameDuration).toBeGreaterThan(v.timing!.minFrameDuration)
  })

  it('file bukan video -> Mp4ParseError (bukan crash)', async () => {
    await expect(parseMp4(fixture('not-a-video.mp4'))).rejects.toBeInstanceOf(Mp4ParseError)
  })

  it('file terpotong (moov hilang) -> Mp4ParseError', async () => {
    const full = new Uint8Array(readFileSync(new URL('../../../../tests/fixtures/video/h264-30fps-dup-moov-end.mp4', import.meta.url)))
    await expect(parseMp4(bufferByteSource(full.subarray(0, 50_000)))).rejects.toBeInstanceOf(Mp4ParseError)
  })
})
