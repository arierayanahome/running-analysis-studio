import { describe, expect, it } from 'vitest'
import { resolveTheme, THEME_BG } from './theme'

describe('tema', () => {
  it('pilihan → tema aktif', () => {
    expect(resolveTheme('dark', true)).toBe('dark')
    expect(resolveTheme('light', false)).toBe('light')
    expect(resolveTheme('system', true)).toBe('light')
    expect(resolveTheme('system', false)).toBe('dark')
  })
  it('warna bar status sama dengan latar tema', () => {
    expect(THEME_BG).toEqual({ dark: '#0a0d12', light: '#f2f4f7' })
  })
})
