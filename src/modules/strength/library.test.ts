import { describe, expect, it } from 'vitest'
import type { StrengthSession } from '../storage/types'
import { EXERCISES } from './exercises'
import { exerciseUse, filterExercises, GROUP_POSE, isFiltered, lastDoneText, mergeLibraryPrefs, toggleFavorite, validLibraryPrefs, EMPTY_LIBRARY } from './library'
import { POSES, poseFor } from './poses'
import { TEMPLATES } from './templates'

const f = (p: Partial<Parameters<typeof filterExercises>[1]>) => ({ term: '', equip: 'all' as const, level: 0 as const, ...p })

describe('Paket M: library kartu', () => {
  it('semua 46 latihan punya ilustrasi; gambar kategori ada', () => {
    expect(EXERCISES.filter((e) => !poseFor(e.id))).toEqual([])
    expect(Object.values(GROUP_POSE).every((k) => !!POSES[k])).toBe(true)
  })
  it('filter alat, level, kata kunci', () => {
    expect(filterExercises(EXERCISES, f({ equip: 'none' })).length).toBe(27)
    expect(filterExercises(EXERCISES, f({ equip: 'band' })).every((e) => e.needs.includes('band'))).toBe(true)
    expect(filterExercises(EXERCISES, f({ level: 3 })).every((e) => e.level === 3)).toBe(true)
    expect(filterExercises(EXERCISES, f({ term: 'GLUTE' })).length).toBeGreaterThan(0)
    expect(isFiltered(f({}))).toBe(false)
    expect(isFiltered(f({ term: ' ' }))).toBe(false)
    expect(isFiltered(f({ equip: 'none' }))).toBe(true)
  })
  it('favorit: toggle, maksimal, validasi, gabung backup', () => {
    const a = toggleFavorite(EMPTY_LIBRARY, 'glute-bridge')
    expect(a.favorites).toEqual(['glute-bridge'])
    expect(toggleFavorite(a, 'glute-bridge').favorites).toEqual([])
    expect(validLibraryPrefs(a)).toBe(true)
    expect(validLibraryPrefs({ favorites: [1], equip: 'all' })).toBe(false)
    expect(validLibraryPrefs({ favorites: [], equip: 'kettlebell' })).toBe(false)
    expect(mergeLibraryPrefs({ favorites: ['a'], equip: 'band' }, { favorites: ['b', 'a'], equip: 'none' })).toEqual({ favorites: ['a', 'b'], equip: 'band' })
  })
  it('terakhir dikerjakan & "di template" hanya untuk template yang pernah dipakai', () => {
    const t = TEMPLATES[0]!
    const ex = t.items[0]!.exerciseId
    const set = { side: null, reps: 10, seconds: null, weightKg: null, done: true }
    const s = (date: string, done: boolean, fin: number | null = 1): StrengthSession => ({ id: date, date, startedAt: 1, finishedAt: fin, templateId: t.id, name: t.name, entries: [{ exerciseId: ex, target: { sets: 2, range: [8, 12], restSec: 60 }, sets: [{ ...set, done }] }] as never, rpe: null, notes: '' })
    expect(exerciseUse([]).size).toBe(0)
    const u = exerciseUse([s('2026-12-10', true), s('2026-12-15', false), s('2026-12-18', true, null)])
    expect(u.get(ex)).toEqual({ last: '2026-12-10', inUsedTemplate: true })
    expect(u.get(t.items[1]!.exerciseId)).toEqual({ last: null, inUsedTemplate: true })
    expect([...u.keys()].length).toBe(new Set(t.items.map((i) => i.exerciseId)).size)
  })
  it('teks terakhir dikerjakan', () => {
    expect(['2026-12-19', '2026-12-18', '2026-12-16', '2026-12-10', '2026-11-28', '2026-09-01'].map((d) => lastDoneText(d, '2026-12-19'))).toEqual(['hari ini', 'kemarin', '3 hari lalu', 'minggu lalu', '3 minggu lalu', '3 bulan lalu'])
  })
})
