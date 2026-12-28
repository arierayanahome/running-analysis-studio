import { describe, expect, it } from 'vitest'
import type { GaitEvent, IcMark } from '../biomechanics/types'
import { footPosText, groundOf, icNav, markAt, pelvisOf, trailPoints } from './guides'
import { L, LANDMARK_COUNT, LANDMARK_STRIDE } from './landmarks'

/** frame landmark: semua titik tak terlihat kecuali yang diisi */
const frame = (pts: Record<number, [number, number, number?]>) => {
  const d = new Float32Array(LANDMARK_COUNT * LANDMARK_STRIDE)
  for (const [i, [x, y, v = 0.9]] of Object.entries(pts)) {
    const o = Number(i) * LANDMARK_STRIDE
    d[o] = x
    d[o + 1] = y
    d[o + 3] = v
    d[o + 4] = v
  }
  return d
}
const hips = (x: number, y: number) => frame({ [L.leftHip]: [x - 0.01, y], [L.rightHip]: [x + 0.01, y] })

describe('alat bantu video (0.11.15)', () => {
  it('titik tengah pinggul butuh kedua pinggul; tanah = titik kaki terendah yang terbaca', () => {
    expect(pelvisOf(hips(0.5, 0.4))).toEqual({ x: expect.closeTo(0.5, 6), y: expect.closeTo(0.4, 6) })
    expect(pelvisOf(frame({ [L.leftHip]: [0.5, 0.4] }))).toBeNull()
    expect(pelvisOf(frame({ [L.leftHip]: [0.5, 0.4], [L.rightHip]: [0.52, 0.4, 0.3] }))).toBeNull()
    expect(groundOf(frame({ [L.leftAnkle]: [0.5, 0.8], [L.rightHeel]: [0.6, 0.86], [L.leftFootIndex]: [0.5, 0.95, 0.2] }))).toBeCloseTo(0.86, 6)
    expect(groundOf(null)).toBeNull()
  })

  it('jejak pinggul: hanya 1 detik terakhir, celah memutus garis', () => {
    const ts = Array.from({ length: 61 }, (_, k) => k / 30)
    const data = ts.map((t, k) => (k >= 40 && k < 45 ? null : hips(0.2 + t * 0.2, 0.4 + 0.01 * Math.sin(t * 12))))
    const pts = trailPoints(ts, data, 60, 1 / 30)
    // frame 30..60 (1 dtk) minus 5 frame tanpa pose
    expect(pts.length).toBe(26)
    expect(pts[0]!.age).toBeCloseTo(0, 6)
    expect(pts.at(-1)!.age).toBe(1)
    expect(pts.filter((p) => p.gap).length).toBe(1)
    expect(trailPoints(ts, data, 99, 1 / 30)).toEqual([])
  })

  it('navigasi IC: urut waktu kiri & kanan, posisi sekarang, sebelum & sesudah', () => {
    const ev = (type: GaitEvent['type'], side: GaitEvent['side'], t: number): GaitEvent => ({ type, side, timestamp: t, frameIndex: Math.round(t * 30) })
    const events = [ev('IC', 'left', 1.0), ev('TO', 'left', 1.2), ev('IC', 'right', 1.35), ev('IC', 'left', 1.7), ev('MS', 'right', 1.4)]
    expect(icNav(events, 1.35, 0.017)).toEqual({ total: 3, current: { n: 2, side: 'right', timestamp: 1.35 }, prev: 1.0, next: 1.7 })
    expect(icNav(events, 0.2, 0.017)).toEqual({ total: 3, current: null, prev: null, next: 1.0 })
    expect(icNav(events, 2.5, 0.017)).toMatchObject({ current: null, prev: 1.7, next: null })
    expect(icNav(null, 1, 0.01)).toEqual({ total: 0, current: null, prev: null, next: null })
  })

  it('tanda IC dalam toleransi setengah frame & teksnya', () => {
    const m = (t: number, fp: number): IcMark => ({ side: 'right', timestamp: t, frameIndex: 0, pelvis: { x: 0.5, y: 0.5 }, heel: { x: 0.6, y: 0.9 }, footPos: fp })
    const marks = [m(1, 18.4), m(1.4, -3)]
    expect(markAt(marks, 1.01, 0.017)?.timestamp).toBe(1)
    expect(markAt(marks, 1.2, 0.017)).toBeNull()
    expect(footPosText(marks[0]!)).toBe('kaki kanan 18% tungkai di depan pinggul')
    expect(footPosText(marks[1]!)).toBe('kaki kanan 3% tungkai di belakang pinggul')
  })
})
