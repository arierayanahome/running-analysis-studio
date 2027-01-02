/**
 * 0.11.20: sidik jari kode pengolah rekaman, dihitung saat build (vite.config.ts → __DERIVED_FP__).
 *
 * Cache hasil olahan GPX (src/modules/streams/derivedStore.ts) dulu diberi kunci versi aplikasi, jadi SETIAP update
 * menghitung ulang semua rekaman. Sekarang kuncinya = hash isi file sumber fungsi pengolah + semua file yang
 * di-impor-nya (relatif, rekursif, kecuali `import type`). Rumus berubah di file mana pun dalam rantai itu → sidik
 * jari berubah → hitung ulang. Update yang tidak menyentuh rantai itu → hasil lama tetap dipakai.
 * Sengaja konservatif: perubahan komentar pun dihitung "berubah".
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

const EXT = ['.ts', '.tsx', '/index.ts', '/index.tsx']
/** import/export … from '…' (bukan `import type`/`export type`), import '…' (efek samping), import('…') */
const STATIC = /(?:^|[\n;])\s*(?:import|export)\s+(?!type\s)(?:[^'"`;]*?\sfrom\s*)?['"]([^'"]+)['"]/g
const DYNAMIC = /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g

function resolveRel(from: string, spec: string): string | null {
  const base = resolve(dirname(from), spec)
  if (existsSync(base) && statSync(base).isFile()) return base
  for (const e of EXT) if (existsSync(base + e)) return base + e
  return null
}

/** Spesifikasi impor (relatif & paket) dari satu file sumber. */
export function importsOf(src: string): string[] {
  const out: string[] = []
  for (const re of [STATIC, DYNAMIC]) for (const m of src.matchAll(re)) out.push(m[1]!)
  return out
}

/** Semua file sumber yang dipakai entri (rekursif) + nama paket npm yang di-impor. */
export function sourceClosure(entries: string[]): { files: string[]; packages: string[] } {
  const seen = new Set<string>()
  const packages = new Set<string>()
  const stack = entries.map((e) => resolve(e))
  while (stack.length) {
    const f = stack.pop()!
    if (seen.has(f)) continue
    seen.add(f)
    for (const spec of importsOf(readFileSync(f, 'utf8'))) {
      if (spec.startsWith('.')) {
        const r = resolveRel(f, spec)
        if (!r) throw new Error(`derivedFingerprint: impor tak ditemukan "${spec}" di ${f}`)
        stack.push(r)
      } else packages.add(spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]!)
    }
  }
  return { files: [...seen].sort(), packages: [...packages].sort() }
}

/** Hash pendek (12 hex) isi rantai file + versi paket npm yang dipakai. */
export function fingerprint(entry: string, root = process.cwd()): string {
  const { files, packages } = sourceClosure([entry])
  const h = createHash('sha256')
  for (const f of files) h.update(relative(root, f).replaceAll('\\', '/')).update('\0').update(readFileSync(f)).update('\0')
  for (const p of packages) {
    const pj = join(root, 'node_modules', p, 'package.json')
    h.update(p).update('@').update(existsSync(pj) ? (JSON.parse(readFileSync(pj, 'utf8')) as { version: string }).version : '?').update('\0')
  }
  return h.digest('hex').slice(0, 12)
}

/** Nama memo (lihat `memoCache(…, persist)`) → file tempat fungsi pengolahnya. */
export const DERIVED_SOURCES = {
  analyze: 'src/modules/streams/analyze.ts',
  classify: 'src/modules/streams/classify.ts',
  zones: 'src/modules/physio/physio.ts',
  lthr: 'src/modules/physio/physio.ts',
} as const

export function derivedFingerprints(root = process.cwd()): Record<keyof typeof DERIVED_SOURCES, string> {
  const out = {} as Record<keyof typeof DERIVED_SOURCES, string>
  for (const [k, f] of Object.entries(DERIVED_SOURCES)) out[k as keyof typeof DERIVED_SOURCES] = fingerprint(join(root, f), root)
  return out
}
