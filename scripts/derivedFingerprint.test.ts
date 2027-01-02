import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DERIVED_SOURCES, derivedFingerprints, fingerprint, importsOf, sourceClosure } from './derivedFingerprint'

let dir = ''
const w = (f: string, s: string) => {
  mkdirSync(join(dir, f, '..'), { recursive: true })
  writeFileSync(join(dir, f), s)
}
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }))
const setup = () => {
  dir = mkdtempSync(join(tmpdir(), 'fp-'))
  w('src/a.ts', "import { b } from './b'\nimport type { C } from './c'\nexport { d } from './lib'\nimport './efek'\nconst e = () => import('./dinamis')\nimport pkg from 'paket-uji'\nexport const a = b + 1")
  w('src/b.ts', 'export const b = 1')
  w('src/c.ts', 'export type C = number')
  w('src/lib/index.ts', "import { type T, x } from '../x'\nexport const d = x")
  w('src/x.ts', 'export type T = 1; export const x = 2')
  w('src/efek.ts', '')
  w('src/dinamis.ts', 'export default 1')
  w('node_modules/paket-uji/package.json', '{"version":"1.0.0"}')
}

describe('sidik jari kode pengolah GPX (0.11.20)', () => {
  it('membaca impor biasa, re-export, efek samping, dinamis & paket — bukan `import type`', () => {
    expect(importsOf("import type { A } from './a'\nexport type { B } from './b'\nimport { c, type D } from './c'\nimport './e'\nimport('./f')").sort()).toEqual(['./c', './e', './f'])
  })

  it('rantai file mengikuti impor rekursif; file khusus tipe tidak ikut', () => {
    setup()
    const { files, packages } = sourceClosure([join(dir, 'src/a.ts')])
    expect(files.map((f) => f.slice(dir.length + 1).replaceAll('\\', '/')).sort()).toEqual(['src/a.ts', 'src/b.ts', 'src/dinamis.ts', 'src/efek.ts', 'src/lib/index.ts', 'src/x.ts'])
    expect(packages).toEqual(['paket-uji'])
  })

  it('berubah bila file dalam rantai atau versi paket berubah; tetap bila file di luar rantai berubah', () => {
    setup()
    const fp = () => fingerprint(join(dir, 'src/a.ts'), dir)
    const f0 = fp()
    expect(f0).toMatch(/^[0-9a-f]{12}$/)
    w('src/c.ts', 'export type C = string') // khusus tipe
    w('src/lain.ts', 'export const z = 9') // tidak di-impor
    expect(fp()).toBe(f0)
    w('src/x.ts', 'export type T = 1; export const x = 3') // rumus di file yang di-impor tak langsung
    const f1 = fp()
    expect(f1).not.toBe(f0)
    w('node_modules/paket-uji/package.json', '{"version":"1.0.1"}')
    expect(fp()).not.toBe(f1)
  })

  it('impor relatif yang tak ditemukan → build gagal (bukan sidik jari diam-diam salah)', () => {
    setup()
    w('src/b.ts', "import './hilang'\nexport const b = 1")
    expect(() => fingerprint(join(dir, 'src/a.ts'), dir)).toThrow(/tak ditemukan/)
  })

  it('setiap nama memo menunjuk file yang benar-benar memakai memoCache dengan nama itu', () => {
    for (const [name, file] of Object.entries(DERIVED_SOURCES)) expect(readFileSync(file, 'utf8')).toMatch(new RegExp(`memoCache<[^>]+>\\(\\d+, '${name}'\\)`))
    const fps = derivedFingerprints()
    expect(Object.keys(fps).sort()).toEqual(['analyze', 'classify', 'lthr', 'zones'])
    expect(new Set(Object.values(fps)).size).toBe(3) // lthr & zones dari file yang sama
  })
})
