import { describe, expect, it } from 'vitest'
import type { StrengthSession } from '../storage/types'
import { addSet, exerciseById, EXERCISES, exerciseHistory, finishSession, lastPerformance, progressionHint, startSession, summarizeSets, TEMPLATES, templateById } from '.'

const done = (s: StrengthSession, rpe: number | null, at: number, mutate?: (s: StrengthSession) => void) => {
  const c: StrengthSession = structuredClone(s)
  c.entries.forEach((e) => e.sets.forEach((x) => (x.done = true)))
  mutate?.(c)
  return finishSession(c, rpe, '', at)
}

describe('library & template', () => {
  it('id unik, semua template merujuk latihan yang ada, dosis masuk akal', () => {
    expect(new Set(EXERCISES.map((e) => e.id)).size).toBe(EXERCISES.length)
    for (const t of TEMPLATES) for (const it of t.items) expect(exerciseById(it.exerciseId), `${t.id}/${it.exerciseId}`).toBeDefined()
    for (const e of EXERCISES) {
      expect(e.steps.length).toBeGreaterThanOrEqual(2)
      expect(e.dose.range[0]).toBeLessThanOrEqual(e.dose.range[1])
      expect(e.needs.every((n) => ['dumbbell', 'barbell', 'band', 'plate', 'bench'].includes(n))).toBe(true)
    }
  })
  it('teks tidak mengklaim mencegah/menyembuhkan cedera', () => {
    const all = JSON.stringify(EXERCISES).toLowerCase()
    expect(all).not.toMatch(/mencegah cedera|menyembuhkan|anti cedera|bebas cedera/)
  })
})

describe('sesi', () => {
  const t = templateById('beginner-bw')!
  it('dibuat dari template; latihan satu sisi punya set kiri & kanan; isian awal = batas bawah target', () => {
    const s = startSession({ id: 's1', date: '2026-12-16', now: 1, template: t, history: [] })
    const split = s.entries[0]!
    expect(split.exerciseId).toBe('split-squat')
    expect(split.sets).toHaveLength(4) // 2 set × kiri/kanan
    expect(split.sets.map((x) => x.side)).toEqual(['L', 'R', 'L', 'R'])
    expect(split.sets[0]!.reps).toBe(8)
    const plank = s.entries.find((e) => e.exerciseId === 'side-plank')!
    expect(plank.sets[0]!.seconds).toBe(20)
    expect(plank.sets[0]!.reps).toBeNull()
    expect(s.finishedAt).toBeNull()
  })

  it('selesai: set yang tidak dicentang & latihan kosong dibuang', () => {
    const s = startSession({ id: 's1', date: '2026-12-16', now: 1, exerciseIds: ['goblet-squat', 'plank'], history: [] })
    s.entries[0]!.sets[0]!.done = true
    const f = finishSession(s, 6, '  ok  ', 99)
    expect(f.entries).toHaveLength(1)
    expect(f.entries[0]!.sets).toHaveLength(1)
    expect(f).toMatchObject({ rpe: 6, notes: 'ok', finishedAt: 99 })
  })

  it('isian awal & ringkasan mengikuti latihan terakhir (beban, rep per sisi)', () => {
    const first = done(startSession({ id: 'a', date: '2026-12-01', now: 1, exerciseIds: ['split-squat'], history: [] }), 6, 2, (c) => {
      c.entries[0]!.sets.forEach((x, i) => {
        x.reps = 10 - (i >> 1)
        x.weightKg = 8
      })
    })
    expect(lastPerformance([first], 'split-squat')?.sets).toHaveLength(6)
    const next = startSession({ id: 'b', date: '2026-12-05', now: 3, exerciseIds: ['split-squat'], history: [first] })
    expect(next.entries[0]!.sets.slice(0, 4).map((x) => [x.side, x.reps, x.weightKg])).toEqual([
      ['L', 10, 8],
      ['R', 10, 8],
      ['L', 9, 8],
      ['R', 9, 8],
    ])
    expect(summarizeSets(exerciseById('split-squat')!, first.entries[0]!.sets)).toBe('Ki 10 · 9 · 8 @ 8 kg | Ka 10 · 9 · 8 @ 8 kg')
    expect(addSet(next.entries[0]!).sets).toHaveLength(8)
  })

  it('riwayat per latihan kronologis: beban terberat & total rep', () => {
    const mk = (id: string, at: number, kg: number) =>
      done(startSession({ id, date: `2026-12-0${at}`, now: at, exerciseIds: ['goblet-squat'], history: [] }), 6, at + 0.5, (c) => c.entries[0]!.sets.forEach((x) => ((x.weightKg = kg), (x.reps = 10))))
    const h = exerciseHistory([mk('b', 3, 12), mk('a', 1, 10)], 'goblet-squat')
    expect(h.map((p) => [p.date, p.bestKg, p.total])).toEqual([
      ['2026-12-01', 10, 30],
      ['2026-12-03', 12, 30],
    ])
  })
})

describe('saran naik level (dari catatan sendiri)', () => {
  const ex = exerciseById('goblet-squat')!
  const base = () => startSession({ id: 'x', date: '2026-12-01', now: 1, exerciseIds: ['goblet-squat'], history: [] })
  const target = base().entries[0]!.target
  const at = (n: number, rpe: number | null, reps = 12) => done({ ...base(), id: `s${n}`, startedAt: n }, rpe, n + 0.5, (c) => c.entries[0]!.sets.forEach((x) => (x.reps = reps)))

  it('2 sesi semua set di batas atas & RPE ≤ 7 → saran tambah beban', () => {
    expect(progressionHint([at(1, 7), at(2, 6)], ex, target)).toMatch(/menambah beban/)
  })
  it('tidak ada saran bila: hanya 1 sesi, RPE tinggi, RPE kosong, atau rep di bawah target', () => {
    expect(progressionHint([at(1, 6)], ex, target)).toBeNull()
    expect(progressionHint([at(1, 6), at(2, 8)], ex, target)).toBeNull()
    expect(progressionHint([at(1, 6), at(2, null)], ex, target)).toBeNull()
    expect(progressionHint([at(1, 6), at(2, 6, 11)], ex, target)).toBeNull()
  })
  it('latihan tanpa beban → saran versi lebih berat', () => {
    const p = exerciseById('dead-bug')!
    const mk = (n: number) => done(startSession({ id: `d${n}`, date: '2026-12-01', now: n, exerciseIds: ['dead-bug'], history: [] }), 5, n + 0.5, (c) => c.entries[0]!.sets.forEach((x) => (x.reps = 10)))
    expect(progressionHint([mk(1), mk(2)], p, mk(1).entries[0]!.target)).toMatch(/versi lebih berat/)
  })
})
