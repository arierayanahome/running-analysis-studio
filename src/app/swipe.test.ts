import { describe, expect, it } from 'vitest'
import { neighborRoute, swipeDirection } from './swipe'

const W = 400
const s = (x: number, y: number, t = 0) => ({ x, y, t })

describe('swipeDirection', () => {
  it('geser ke kiri -> tab berikutnya', () => {
    expect(swipeDirection(s(300, 300), s(150, 310, 250), W)).toBe(1)
  })
  it('geser ke kanan -> tab sebelumnya', () => {
    expect(swipeDirection(s(100, 300), s(260, 290, 250), W)).toBe(-1)
  })
  it('scroll vertikal tidak memicu pindah tab', () => {
    expect(swipeDirection(s(200, 500), s(150, 200, 250), W)).toBe(0)
  })
  it('diagonal tidak cukup dominan -> diabaikan', () => {
    expect(swipeDirection(s(300, 300), s(200, 370, 250), W)).toBe(0)
  })
  it('terlalu pendek -> diabaikan', () => {
    expect(swipeDirection(s(200, 300), s(150, 300, 100), W)).toBe(0)
  })
  it('terlalu lambat (seret) -> diabaikan', () => {
    expect(swipeDirection(s(300, 300), s(100, 300, 1200), W)).toBe(0)
  })
  it('dimulai di tepi layar (gesture kembali Android) -> diabaikan', () => {
    expect(swipeDirection(s(10, 300), s(200, 300, 200), W)).toBe(0)
    expect(swipeDirection(s(395, 300), s(200, 300, 200), W)).toBe(0)
  })
})

describe('neighborRoute', () => {
  it('mengikuti urutan navigasi bawah', () => {
    expect(neighborRoute('dashboard', 1)).toBe('runs')
    expect(neighborRoute('runs', 1)).toBe('training')
    expect(neighborRoute('history', -1)).toBe('training')
  })
  it('tidak berputar di ujung; Analisis & Setelan tidak ikut digeser', () => {
    expect(neighborRoute('dashboard', -1)).toBeNull()
    expect(neighborRoute('history', 1)).toBeNull()
    expect(neighborRoute('analysis', 1)).toBeNull()
    expect(neighborRoute('settings', -1)).toBeNull()
  })
})
