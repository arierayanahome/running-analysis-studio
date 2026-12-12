import { describe, expect, it } from 'vitest'
import { formatBytes, formatDate, orUnknown } from './format'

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
