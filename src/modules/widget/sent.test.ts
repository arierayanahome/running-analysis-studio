import { describe, expect, it } from 'vitest'
import { runsSinceSent, validWidgetSent } from './sent'

const run = (importedAt: number, distanceKm: number | null = 5) => ({ importedAt, distanceKm })

describe('widget sent', () => {
  it('validWidgetSent', () => {
    expect(validWidgetSent({ at: 1 })).toBe(true)
    expect(validWidgetSent({ at: Number.NaN })).toBe(false)
    expect(validWidgetSent(null)).toBe(false)
    expect(validWidgetSent({ at: '1' })).toBe(false)
  })

  it('belum pernah mengirim → 0 (tanpa pengingat)', () => {
    expect(runsSinceSent(null, [run(5), run(9)])).toBe(0)
  })

  it('menghitung lari yang di-import setelah pengiriman terakhir', () => {
    expect(runsSinceSent({ at: 100 }, [run(50), run(100), run(150), run(200)])).toBe(2)
  })

  it('aktivitas tanpa jarak tidak dihitung', () => {
    expect(runsSinceSent({ at: 100 }, [run(150, 0), run(160, null), run(170, 3.2)])).toBe(1)
  })
})
