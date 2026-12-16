import { describe, expect, it } from 'vitest'
import { hrefFor, parseHash } from './router'

describe('router', () => {
  it.each([
    ['', 'dashboard'],
    ['#/', 'dashboard'],
    ['#/analysis', 'analysis'],
    ['#/history', 'history'],
    ['#/training', 'training'],
    ['#/journal', 'training'],
    ['#/settings', 'settings'],
    ['#/tidak-ada', 'dashboard'],
  ])('parseHash(%j) -> %s', (hash, name) => {
    expect(parseHash(hash).name).toBe(name)
  })

  it('tautan lama #journal → tab Jurnal di Latihan', () => {
    expect(parseHash('#journal')).toEqual({ name: 'training', params: ['journal'] })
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
