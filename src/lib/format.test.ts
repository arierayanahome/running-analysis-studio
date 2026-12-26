import { describe, expect, it } from 'vitest'
import { clock, formatBytes, formatDate, orUnknown } from './format'

describe('format', () => {
  it('formatBytes', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1536)).toBe('1,5 KB')
    expect(formatBytes(null)).toBe('Tidak diketahui')
  })

  it('formatDate', () => {
    expect(formatDate('2026-12-12')).toMatch(/12 Des 2026/)
    expect(formatDate('bukan-tanggal')).toBe('—')
  })

  it('orUnknown tidak mengarang nilai', () => {
    expect(orUnknown(null)).toBe('Tidak diketahui')
    expect(orUnknown(25, (v) => `${v} FPS`)).toBe('25 FPS')
  })
})

describe('clock (m:ss)', () => {
  it('membulatkan total detik dulu: 359,6 dtk → 6:00, bukan 5:60', () => {
    expect(clock(359.6)).toBe('6:00')
    expect(clock(359.4)).toBe('5:59')
    expect(clock(330)).toBe('5:30')
    expect(clock(59.5)).toBe('1:00')
    expect(clock(0)).toBe('0:00')
  })
})
