import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { addDays, dayMs, daysBetween, isoOfMs, mondayOf, weekdayOf } from './dates'

describe('lib/dates', () => {
  it('geser hari melewati bulan, tahun & kabisat', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
    expect(addDays('2026-12-19', -365)).toBe('2025-12-19')
  })
  it('selisih hari, Senin, bolak-balik ms', () => {
    expect(daysBetween('2026-12-19', '2027-01-17')).toBe(29)
    expect(mondayOf('2026-12-19')).toBe('2026-12-14')
    expect(mondayOf('2026-12-14')).toBe('2026-12-14')
    expect(mondayOf('2026-12-20')).toBe('2026-12-14')
    expect(isoOfMs(dayMs('2026-02-28'))).toBe('2026-02-28')
  })
})

describe('audit 31 Des nomor 11 (0.11.28): satu sumber rumus hari Senin', () => {
  it('weekdayOf: 0 = Senin … 6 = Minggu; mondayOf memakai itu', () => {
    expect(['2026-12-28', '2026-12-31', '2027-01-03'].map(weekdayOf)).toEqual([0, 3, 6])
    expect(mondayOf('2027-01-03')).toBe('2026-12-28')
    expect(mondayOf('2026-12-28')).toBe('2026-12-28')
  })
  it('rumus (getUTCDay() + 6) % 7 tidak disalin di file lain', () => {
    const root = fileURLToPath(new URL('../', import.meta.url))
    const files = (readdirSync(root, { recursive: true }) as string[]).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f))
    const copies = files.filter((f) => /get(UTC)?Day\(\)\s*\+\s*6\)\s*%\s*7/.test(readFileSync(join(root, f), 'utf8')))
    expect(copies).toEqual([join('lib', 'dates.ts')])
  })
})
