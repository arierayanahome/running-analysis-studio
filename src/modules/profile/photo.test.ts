import { describe, expect, it } from 'vitest'
import { panPhoto, photoCrop, PHOTO_MAX_CHARS, validPhoto } from './photo'

describe('foto profil', () => {
  it('hanya JPEG base64 yang wajar ukurannya', () => {
    expect(validPhoto('data:image/jpeg;base64,/9j/4AAQ==')).toBe(true)
    for (const v of ['data:image/svg+xml;base64,AAAA', 'https://contoh.id/a.jpg', 'data:image/jpeg;base64,"><script>', '', null, 5, `data:image/jpeg;base64,${'A'.repeat(PHOTO_MAX_CHARS)}`]) expect(validPhoto(v)).toBe(false)
  })
  it('potongan persegi tidak pernah keluar dari foto', () => {
    expect(photoCrop(600, 1000, { zoom: 1, cx: 300, cy: 500 })).toEqual({ x: 0, y: 200, size: 600 })
    expect(photoCrop(600, 1000, { zoom: 2, cx: 0, cy: 5000 })).toEqual({ x: 0, y: 700, size: 300 })
    expect(photoCrop(600, 1000, { zoom: 0.1, cx: 300, cy: 500 }).size).toBe(600)
  })
  it('geser mengikuti jari dan berhenti di tepi', () => {
    const v = { zoom: 1, cx: 300, cy: 500 }
    expect(panPhoto(600, 1000, v, 0, 100, 200)).toEqual({ zoom: 1, cx: 300, cy: 300 })
    expect(panPhoto(600, 1000, v, 500, -900, 200)).toEqual({ zoom: 1, cx: 300, cy: 700 })
  })
})
