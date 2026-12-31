import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/** Audit 31 Des nomor 12 (0.11.29): kode yang tidak dipakai sudah dihapus dan tidak kembali tanpa pemakai. */
const REMOVED = ['BrandMark', 'SessionList', 'PhaseNotice', 'StatTile', 'deleteStream', 'minLevel', 'medianOf', 'racePaceFromVdot', 'easyPaceFromVdot', 'streamTrends']

describe('kode tidak dipakai (audit 31 Des nomor 12)', () => {
  it('nama yang sudah dihapus tidak dideklarasikan lagi di src', () => {
    const root = fileURLToPath(new URL('../', import.meta.url))
    const files = (readdirSync(root, { recursive: true }) as string[]).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f))
    const found = files.flatMap((f) => {
      const s = readFileSync(join(root, f), 'utf8')
      return REMOVED.filter((n) => new RegExp(`(function|const|class|interface|type)\\s+${n}\\b`).test(s)).map((n) => `${f}: ${n}`)
    })
    expect(found).toEqual([])
  })
})
