import { describe, expect, it } from 'vitest'
import type { PerformanceJournalEntry, PlanWorkout, StrengthSession } from '../storage/types'
import { isNoEquipTemplate, matchesTemplateFilter, painBadge, painCounts, rankPrevention, searchTemplates, startTemplateId, templateLastDone, todayStrength, tomorrowHint, weekStrength } from './hub'
import { PREVENTION_TEMPLATES, TEMPLATES } from './templates'

const ses = (id: string, date: string, templateId: string | null, finished = true): StrengthSession => ({ id, date, startedAt: Date.parse(`${date}T10:00:00Z`), finishedAt: finished ? Date.parse(`${date}T10:30:00Z`) : null, templateId, name: id, entries: [], rpe: null, notes: '' })
const jr = (date: string, bodyCondition: string): PerformanceJournalEntry => ({ id: date + bodyCondition, sessionId: null, date, distance: null, averagePace: null, averageHeartRate: null, maxHeartRate: null, cadence: null, rpe: null, bodyCondition, notes: '', activityId: null })
const wo = (date: string, kind: PlanWorkout['kind'], o: Partial<PlanWorkout> = {}): PlanWorkout => ({ id: date + kind, planId: 'p', date, week: '2026-12-14', phase: 'base', kind, title: kind, distanceKm: null, durationMin: null, paceSec: null, effort: '', description: '', key: false, strengthTemplateId: null, status: 'planned', ...o })

describe('Strength baru: minggu & terakhir dikerjakan', () => {
  it('Senin–Minggu, hanya sesi selesai, sesi minggu lalu tidak dihitung', () => {
    const w = weekStrength([ses('a', '2026-12-14', 'core'), ses('b', '2026-12-14', 'core'), ses('c', '2026-12-17', null), ses('d', '2026-12-13', 'core'), ses('e', '2026-12-18', null, false)], '2026-12-19')
    expect(w).toEqual({ days: [true, false, false, true, false, false, false], count: 2, todayIdx: 5 })
    expect(weekStrength([], '2026-12-20').todayIdx).toBe(6)
  })
  it('tanggal terakhir per template', () => {
    const m = templateLastDone([ses('a', '2026-12-01', 'core'), ses('b', '2026-12-09', 'core'), ses('c', '2026-12-10', null), ses('d', '2026-12-12', 'hip-leg', false)])
    expect([...m]).toEqual([['core', '2026-12-09']])
  })
})

describe('Strength baru: saran pencegahan dari catatan nyeri', () => {
  it('hitung area 14 hari terakhir, satu kali per catatan', () => {
    const c = painCounts([jr('2026-12-15', 'Ada nyeri: Betis'), jr('2026-12-17', 'Ada nyeri: Betis, Lutut'), jr('2026-12-05', 'Ada nyeri: Betis'), jr('2026-12-18', 'Capek'), jr('2026-12-18', 'betis kencang')], '2026-12-19')
    expect([...c]).toEqual([['calf', 2], ['knee', 1]])
  })
  it('program yang cocok (≥2×) ke depan, urutan asli bila seri', () => {
    const r = rankPrevention(PREVENTION_TEMPLATES, new Map([['calf', 2], ['knee', 1]]))
    expect(r.map((p) => p.t.id)).toEqual(['prevent-ankle', 'prevent-achilles', 'prevent-shin', 'prevent-knee'])
    expect(painBadge(r[0]!)).toBe('Catatan nyeri: Betis 2×')
    expect(painBadge(r[3]!)).toBeNull()
    expect(rankPrevention(PREVENTION_TEMPLATES, new Map([['shin', 3], ['calf', 2]]))[0]!.t.id).toBe('prevent-shin')
    expect(rankPrevention(PREVENTION_TEMPLATES, new Map()).map((p) => p.t.id)).toEqual(PREVENTION_TEMPLATES.map((t) => t.id))
  })
})

describe('Strength baru: template', () => {
  it('filter rumah / gym / tanpa alat', () => {
    const gym = TEMPLATES.filter((t) => matchesTemplateFilter(t, 'gym')).map((t) => t.id)
    expect(gym).toEqual(['barbell', 'upper-push-gym', 'upper-pull-gym', 'full-body-gym'])
    expect(TEMPLATES.filter((t) => matchesTemplateFilter(t, 'home'))).toHaveLength(TEMPLATES.length - gym.length)
    expect(isNoEquipTemplate(TEMPLATES.find((t) => t.id === 'beginner-bw')!)).toBe(true)
    expect(isNoEquipTemplate(TEMPLATES.find((t) => t.id === 'hip-leg')!)).toBe(false)
  })
  it('cari nama, deskripsi & area', () => {
    const all = [...PREVENTION_TEMPLATES, ...TEMPLATES]
    expect(searchTemplates(all, 'lutut').map((t) => t.id)).toContain('prevent-knee')
    expect(searchTemplates(all, 'Tulang kering').map((t) => t.id)).toContain('prevent-shin')
    expect(searchTemplates(all, 'l')).toEqual([])
  })
  it('template utama: Jadwal → terakhir → pemula', () => {
    const ok = () => true
    expect(startTemplateId([ses('a', '2026-12-10', 'core')], 'hip-leg', ok)).toEqual({ id: 'hip-leg', why: 'plan' })
    expect(startTemplateId([ses('a', '2026-12-10', 'core'), ses('b', '2026-12-12', 'hip-leg')], null, ok)).toEqual({ id: 'hip-leg', why: 'last' })
    expect(startTemplateId([], 'hilang', (id) => id !== 'hilang')).toEqual({ id: 'beginner-bw', why: 'first' })
  })
})

describe('Strength baru: Jadwal', () => {
  it('strength hari ini, kecuali dilewati / jadi istirahat', () => {
    expect(todayStrength([wo('2026-12-19', 'strength', { strengthTemplateId: 'core' })], '2026-12-19')?.strengthTemplateId).toBe('core')
    expect(todayStrength([wo('2026-12-19', 'strength', { status: 'skipped' })], '2026-12-19')).toBeNull()
    expect(todayStrength([wo('2026-12-19', 'strength', { adjustment: { decision: 'applied', to: 'rest', km: null, reason: '', at: 1 } })], '2026-12-19')).toBeNull()
  })
  it('besok lari keras / long / lomba → catatan; easy atau sudah disesuaikan → tidak', () => {
    expect(tomorrowHint([wo('2026-12-20', 'quality')], '2026-12-19')).toMatch(/^Besok lari keras/)
    expect(tomorrowHint([wo('2026-12-20', 'race')], '2026-12-19')).toMatch(/^Besok lomba/)
    expect(tomorrowHint([wo('2026-12-20', 'easy'), wo('2026-12-21', 'long')], '2026-12-19')).toBeNull()
    expect(tomorrowHint([wo('2026-12-20', 'quality', { adjustment: { decision: 'applied', to: 'easy', km: 5, reason: '', at: 1 } })], '2026-12-19')).toBeNull()
  })
})
