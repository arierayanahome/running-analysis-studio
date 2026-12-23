import { describe, expect, it } from 'vitest'
import type { Checkin, Injury, PainEntry, StrengthSession } from '../storage/types'
import { injurySuggestions, preventionHint, preventionInsight } from '.'

const TODAY = '2026-12-23'
const ci = (date: string, pain: PainEntry[] = []): Checkin =>
  ({ id: `c-${date}`, date, sleepHours: 7, sleepQuality: 3, fatigue: 2, soreness: 2, pain, notes: '', createdAt: 1, updatedAt: 1 }) as Checkin
const shin = (score = 3, side: 'L' | 'R' = 'L'): PainEntry => ({ area: 'shin', side, score })
// nyeri tulang kering kiri ringan di 4 hari, terakhir 8 hari lalu → berulang, tidak akut
const base = [ci('2026-11-30', [shin()]), ci('2026-12-05', [shin(4)]), ci('2026-12-10', [shin()]), ci('2026-12-15', [shin(2)]), ci('2026-12-22'), ci('2026-12-23')]
const hint = (o: Partial<{ checkins: Checkin[]; injuries: Injury[]; strength: StrengthSession[] }> = {}) => {
  const checkins = o.checkins ?? base
  const injuries = o.injuries ?? []
  return preventionHint({ checkins, injuries, suggestions: injurySuggestions(checkins, injuries, TODAY), strength: o.strength ?? [], today: TODAY })
}

describe('saran pencegahan dari check-in (v0.10.52)', () => {
  it('nyeri berulang ≥ 4 dari 28 hari, tidak akut → program yang cocok', () => {
    const h = hint()!
    expect(h).toMatchObject({ area: 'shin', side: 'L', days: 4, maxScore: 4, templateId: 'prevent-shin' })
    const ins = preventionInsight(h)!
    expect(ins.title).toBe('Nyeri tulang kering kiri berulang: 4 dari 28 hari')
    expect(ins.tone).toBe('info')
    expect(ins.to).toEqual(['training', 'strength', 'prevent', 'prevent-shin'])
    expect(ins.advice).toMatch(/bukan pengobatan/)
  })
  it('3 hari saja, atau di luar 28 hari → tidak ada', () => {
    expect(hint({ checkins: base.filter((c) => c.date !== '2026-12-15') })).toBeNull()
    expect(hint({ checkins: [ci('2026-11-20', [shin()]), ...base.filter((c) => c.date !== '2026-12-15')] })).toBeNull()
  })
  it('sedang akut (insight nyeri aktif) → tidak menyarankan penguatan', () => {
    expect(hint({ checkins: [...base.slice(0, 4), ci('2026-12-22', [shin(5)]), ci('2026-12-23')] })).toBeNull()
  })
  it('cedera aktif di area itu → tidak; cedera sudah pulih → tetap', () => {
    const inj = (recoveredDate: string | null): Injury => ({ id: 'i', area: 'shin', side: 'L', label: '', startDate: '2026-11-01', recoveredDate, notes: '', createdAt: 1, updatedAt: 1 })
    expect(hint({ injuries: [inj(null)] })).toBeNull()
    expect(hint({ injuries: [inj('2026-11-20')] })?.templateId).toBe('prevent-shin')
  })
  it('program sudah dikerjakan 14 hari terakhir → program lain untuk area itu, atau tidak ada', () => {
    const done = (templateId: string, date: string): StrengthSession => ({ id: templateId + date, date, startedAt: 1, finishedAt: 2, templateId, name: '', entries: [], rpe: null, notes: '' })
    expect(hint({ strength: [done('prevent-shin', '2026-12-18')] })).toBeNull()
    expect(hint({ strength: [done('prevent-shin', '2026-12-01')] })?.templateId).toBe('prevent-shin')
    const foot = base.map((c) => ({ ...c, pain: c.pain.map((p) => ({ ...p, area: 'foot' as const })) }))
    expect(hint({ checkins: foot, strength: [done('prevent-ankle', '2026-12-20')] })?.templateId).toBe('prevent-achilles')
  })
  it('kiri & kanan bergantian → satu saran tanpa sisi; area tanpa program → tidak ada', () => {
    const both = base.map((c, i) => ({ ...c, pain: c.pain.map((p) => ({ ...p, side: (i % 2 ? 'R' : 'L') as 'L' | 'R' })) }))
    expect(hint({ checkins: both })).toMatchObject({ side: null, days: 4 })
    expect(preventionInsight(hint({ checkins: both }))!.title).toMatch(/^Nyeri tulang kering berulang/)
    const back = base.map((c) => ({ ...c, pain: c.pain.map(() => ({ area: 'lower-back' as const, side: null, score: 3 })) }))
    expect(hint({ checkins: back })).toBeNull()
  })
  it('beberapa area → yang paling sering', () => {
    const knee = () => ({ area: 'knee' as const, side: 'R' as const, score: 2 })
    const cs = [...base.map((c) => (c.pain.length ? { ...c, pain: [...c.pain, knee()] } : c)), ci('2026-12-01', [knee()]), ci('2026-12-02', [knee()])]
    expect(hint({ checkins: cs })?.area).toBe('knee')
  })
})
