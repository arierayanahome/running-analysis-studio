import { describe, expect, it } from 'vitest'
import { nameFromContent } from './sharedFiles'

const b = (s: string) => new TextEncoder().encode(s)
describe('file yang dibagikan ke aplikasi', () => {
  it('nama yang sudah berakhiran benar tidak diubah', () => {
    expect(nameFromContent('Pagi.GPX', b(''))).toBe('Pagi.GPX')
  })
  it('tanpa akhiran → dikenali dari isi file', () => {
    expect(nameFromContent('Zepp123', b('<?xml version="1.0"?>\n<gpx version="1.1">'))).toBe('Zepp123.gpx')
    expect(nameFromContent('', b('<TrainingCenterDatabase xmlns="x">'))).toBe('lari.tcx')
    expect(nameFromContent('a', new Uint8Array([14, 16, 0, 0, 0, 0, 0, 0, ...b('.FIT')]))).toBe('a.fit')
    expect(nameFromContent('a', new Uint8Array([0x50, 0x4b, 3, 4]))).toBe('a.zip')
    expect(nameFromContent('a', new Uint8Array([0x1f, 0x8b, 8]))).toBe('a.gz')
  })
  it('isi tidak dikenal → nama apa adanya (impor yang menjelaskan)', () => {
    expect(nameFromContent('foto.jpg', b('halo'))).toBe('foto.jpg')
  })
})
