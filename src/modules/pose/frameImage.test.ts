import { describe, expect, it } from 'vitest'
import type { Metric } from '../biomechanics/types'
import { captionHeight, captionLines, exportSize, frameFileName, metricLine, wrapLines } from './frameImage'

const m = (key: string, value: number | null, unit: string, confidence: Metric['confidence'] = 'high'): Metric => ({
  key, category: 'posture', label: key, unit, value, variation: null, side: null, confidence, samples: 10, reason: null, explanation: '', timestamp: 1,
})

describe('simpan frame PNG (0.11.15)', () => {
  it('ukuran: resolusi asli, dibatasi lebar 1080', () => {
    expect(exportSize(1920, 1080)).toEqual({ w: 1080, h: 608 })
    expect(exportSize(720, 1280)).toEqual({ w: 720, h: 1280 })
    expect(exportSize(3840, 2160)).toEqual({ w: 1080, h: 608 })
  })
  it('nama file tanpa nama video', () => {
    expect(frameFileName('2026-12-28', 3.476)).toBe('lari-2026-12-28-3-48s.png')
  })
  it('angka keterangan hanya keyakinan Tinggi/Sedang', () => {
    const ms = [
      m('trunk-lean', 6.8, '°'),
      m('foot-position-ic-left', 16.2, '% tungkai', 'medium'),
      m('foot-position-ic-right', 18, '% tungkai', 'low'),
      m('cadence', 176, 'spm', 'low'),
    ]
    expect(metricLine(ms, 'side')).toBe('Condong 7° · Posisi kaki 16 / –% tungkai (kiri / kanan)')
    expect(metricLine(ms, 'unknown')).toBeNull()
    expect(metricLine([m('cadence', 176, 'spm', 'low')], 'side')).toBeNull()
  })
  it('baris keterangan: IC, waktu, sudut, angka, aplikasi & tanggal; nama file hanya bila dipilih', () => {
    const base = { t: 3.48, ic: { n: 3, side: 'right' as const, timestamp: 3.48 }, view: 'side' as const, metrics: 'Condong 7°', date: '2026-12-28', fileName: null }
    const lines = captionLines(base)
    expect(lines[0]).toBe('IC 3 · kaki kanan · 3,48 s · tampak samping')
    expect(lines[1]).toBe('Condong 7°')
    expect(lines[2]).toMatch(/^Running Analysis Studio · 28 Des 2026$/)
    expect(captionLines({ ...base, ic: null, metrics: null, fileName: 'VID_1.mp4' })).toEqual(['3,48 s · tampak samping', expect.stringMatching(/VID_1\.mp4$/)])
    // baris panjang dipecah di " · " agar tidak terpotong
    const rows = wrapLines(['Condong 7° · Posisi kaki 40 / 40% tungkai (kiri / kanan) · Cadence 180 spm'], (x) => x.length <= 40)
    expect(rows.map((r) => r.text)).toEqual(['Condong 7° · Posisi kaki 40 / 40%', 'tungkai (kiri / kanan) · Cadence 180 spm'])
    expect(rows.every((r) => r.k === 0)).toBe(true)
    expect(captionHeight(1080, 0)).toBe(0)
    expect(captionHeight(1080, 3)).toBeGreaterThan(captionHeight(1080, 2))
  })
})
