import { describe, expect, it } from 'vitest'
import { formatClock, frameToSeekTime, stepTime, timeToFrame } from './frameClock'

describe('frameClock', () => {
  it('waktu <-> frame pada 25 FPS', () => {
    expect(timeToFrame(0, 25)).toBe(0)
    expect(timeToFrame(0.04, 25)).toBe(1)
    expect(timeToFrame(0.0399, 25)).toBe(0)
    expect(frameToSeekTime(1, 25)).toBeCloseTo(0.06)
    expect(timeToFrame(frameToSeekTime(123, 25), 25)).toBe(123)
  })

  it('stepTime maju/mundur & dibatasi di ujung', () => {
    expect(timeToFrame(stepTime(0.06, 1, 25, 3), 25)).toBe(2)
    expect(timeToFrame(stepTime(0.06, -1, 25, 3), 25)).toBe(0)
    expect(timeToFrame(stepTime(0, -1, 25, 3), 25)).toBe(0)
    expect(timeToFrame(stepTime(2.99, 1, 25, 3), 25)).toBe(74)
  })

  it('bolak-balik stabil untuk 120 FPS', () => {
    for (const i of [0, 1, 59, 119, 1000]) expect(timeToFrame(frameToSeekTime(i, 120), 120)).toBe(i)
  })

  it('formatClock', () => {
    expect(formatClock(0)).toBe('0:00.000')
    expect(formatClock(65.04)).toBe('1:05.040')
  })
})
