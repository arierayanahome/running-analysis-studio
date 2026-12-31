import { describe, expect, it } from 'vitest'
import { hrefFor, parseHash } from './router'

describe('router', () => {
  it.each([
    ['', 'dashboard'],
    ['#/', 'dashboard'],
    ['#/analysis', 'analysis'],
    ['#/history', 'history'],
    ['#/training', 'training'],
    ['#runs', 'runs'],
    ['#/journal', 'training'],
    ['#/settings', 'settings'],
    ['#/tidak-ada', 'dashboard'],
  ])('parseHash(%j) -> %s', (hash, name) => {
    expect(parseHash(hash).name).toBe(name)
  })

  it('tautan lama #journal → tab Jurnal di Latihan', () => {
    expect(parseHash('#journal')).toEqual({ name: 'training', params: ['journal'] })
  })

  it('tautan lama #training/runs/... → tab Lari', () => {
    expect(parseHash('#training/runs')).toEqual({ name: 'runs', params: [] })
    expect(parseHash('#training/runs/history/pending')).toEqual({ name: 'runs', params: ['history', 'pending'] })
    expect(parseHash('#training/strength')).toEqual({ name: 'training', params: ['strength'] })
  })

  it('membaca parameter tambahan', () => {
    expect(parseHash('#/history/abc-123')).toEqual({ name: 'history', params: ['abc-123'] })
  })

  it('hrefFor bolak-balik dengan parseHash', () => {
    expect(hrefFor('dashboard')).toBe('#dashboard')
    expect(hrefFor('analysis')).toBe('#analysis')
    expect(parseHash('#analysis').name).toBe('analysis')
    expect(parseHash(hrefFor('history', 'a b'))).toEqual({ name: 'history', params: ['a b'] })
  })
})

describe('audit 31 Des (0.11.27)', () => {
  it('tautan rusak (%) tidak melempar URIError → Beranda', () => {
    expect(() => parseHash('#runs/100%')).not.toThrow()
    expect(parseHash('#runs/100%')).toEqual({ name: 'dashboard', params: [] })
    expect(parseHash('#runs/%E2%82')).toEqual({ name: 'dashboard', params: [] })
    expect(parseHash('#runs/a%20b')).toEqual({ name: 'runs', params: ['a b'] })
  })
})
