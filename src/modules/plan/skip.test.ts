import { describe, expect, it } from 'vitest'
import { validPlanWorkout } from '../backup/backup'
import { buildSkip, canSubmitSkip, healthSkip, SKIP_REASONS, skipText } from './skip'

describe('alasan lewati sesi', () => {
  it('alasan wajib; "Lainnya" wajib keterangan', () => {
    expect(canSubmitSkip(null, 'apa saja')).toBe(false)
    expect(canSubmitSkip('family', '')).toBe(true)
    expect(canSubmitSkip('other', '  ')).toBe(false)
    expect(canSubmitSkip('other', 'hujan deras')).toBe(true)
    expect(SKIP_REASONS.map((r) => r.id)).toContain('family')
  })
  it('keterangan dirapikan & dipotong; teks badge', () => {
    expect(buildSkip('family', '  nikahan  ', 5)).toEqual({ reason: 'family', note: 'nikahan', at: 5 })
    expect(buildSkip('sick', '', 5)).toEqual({ reason: 'sick', at: 5 })
    expect(buildSkip('other', 'x'.repeat(300), 5).note).toHaveLength(120)
    expect(skipText({ skip: { reason: 'family', note: 'nikahan', at: 1 } })).toBe('Dilewati · Acara keluarga: nikahan')
    expect(skipText({})).toBe('Dilewati')
  })
  it('sakit/cedera = alasan kesehatan', () => {
    expect(healthSkip({ status: 'skipped', skip: { reason: 'injury', at: 1 } })).toBe(true)
    expect(healthSkip({ status: 'skipped', skip: { reason: 'work', at: 1 } })).toBe(false)
    expect(healthSkip({ status: 'planned', skip: { reason: 'sick', at: 1 } })).toBe(false)
  })
  it('cadangan: alasan opsional & divalidasi', () => {
    const base = { id: '11111111-1111-4111-8111-111111111111', planId: '22222222-2222-4222-8222-222222222222', date: '2026-12-21', week: '2026-12-21', phase: 'base', kind: 'easy', title: 'Easy', distanceKm: 5, durationMin: null, paceSec: null, effort: '', description: '', key: false, strengthTemplateId: null, status: 'skipped' }
    expect(validPlanWorkout(base)).toBe(true)
    expect(validPlanWorkout({ ...base, skip: { reason: 'family', note: 'x', at: 1 } })).toBe(true)
    expect(validPlanWorkout({ ...base, skip: { reason: 'lupa', at: 1 } })).toBe(false)
  })
})
