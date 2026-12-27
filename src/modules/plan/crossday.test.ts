import { describe, expect, it } from 'vitest'
import type { PlanWorkout } from '../storage/types'
import { effectiveStatus, matchWorkouts, type MatchRun } from './track'

const w = (id: string, date: string, kind: PlanWorkout['kind'], km: number | null, extra: Partial<PlanWorkout> = {}): PlanWorkout => ({
  id, planId: 'p', date, week: '2026-12-14', phase: 'base', kind, title: kind, distanceKm: km, durationMin: null, paceSec: null, effort: '', description: '', key: false, strengthTemplateId: null, status: 'planned', ...extra,
})
const run = (id: string, date: string, km: number, type?: NonNullable<MatchRun['runType']>['type']): MatchRun => ({ id, date, distanceKm: km, name: `Lari ${id}`, ...(type ? { runType: { type, confirmedAt: 1 } } : {}) })
const T = '2026-12-20'

describe('15G pencocokan lintas hari (±1 hari)', () => {
  it('lari Rabu (hari tanpa rencana) dipakai untuk easy Selasa → Selesai, bukan terlewat', () => {
    const ws = [w('tue', '2026-12-15', 'easy', 5), w('thu', '2026-12-17', 'quality', 6)]
    const m = matchWorkouts(ws, [run('r1', '2026-12-16', 5.2), run('r2', '2026-12-17', 6)], [])
    expect(m.get('tue')).toMatchObject({ by: 'activity', km: 5.2, runDate: '2026-12-16', activityId: 'r1' })
    expect(m.get('thu')?.runDate).toBeUndefined()
    expect(effectiveStatus(ws[0]!, m.get('tue'), T)).toBe('done')
  })
  it('lari di hari yang punya rencana lari sendiri tidak dipindah ke hari lain', () => {
    const ws = [w('tue', '2026-12-15', 'easy', 5), w('wed', '2026-12-16', 'easy', 5)]
    const m = matchWorkouts(ws, [run('r1', '2026-12-16', 5)], [])
    expect(m.get('wed')?.runDate).toBeUndefined()
    expect(m.has('tue')).toBe(false)
  })
  it('hari dengan rencana Lewati boleh dipakai; strength di hari itu tidak menghalangi', () => {
    const ws = [w('tue', '2026-12-15', 'easy', 5), w('wed', '2026-12-16', 'easy', 5, { status: 'skipped' }), w('s', '2026-12-16', 'strength', null)]
    expect(matchWorkouts(ws, [run('r1', '2026-12-16', 5)], []).get('tue')?.runDate).toBe('2026-12-16')
  })
  it('lebih dari 1 hari, lomba, dilewati, istirahat, dan "Batalkan pencocokan" tidak dicocokkan', () => {
    const r = [run('r1', '2026-12-16', 5)]
    expect(matchWorkouts([w('a', '2026-12-14', 'easy', 5)], r, []).size).toBe(0)
    expect(matchWorkouts([w('a', '2026-12-15', 'race', 5)], r, []).size).toBe(0)
    expect(matchWorkouts([w('a', '2026-12-15', 'strength', null)], r, []).size).toBe(0)
    expect(matchWorkouts([w('a', '2026-12-15', 'easy', 5, { status: 'skipped' })], r, []).size).toBe(0)
    expect(matchWorkouts([w('a', '2026-12-15', 'easy', 5, { adjustment: { decision: 'applied', to: 'rest', km: null, reason: '', at: 1 } })], r, []).size).toBe(0)
    expect(matchWorkouts([w('a', '2026-12-15', 'easy', 5, { noAutoMatch: true })], r, []).size).toBe(0)
  })
  it('satu lari = satu sesi; jenis yang cocok didahulukan, lalu yang lebih dulu', () => {
    const ws = [w('tue', '2026-12-15', 'easy', 5), w('thu', '2026-12-17', 'long', 10)]
    expect(matchWorkouts(ws, [run('r1', '2026-12-16', 10, 'long')], []).has('thu')).toBe(true)
    const m = matchWorkouts(ws, [run('r1', '2026-12-16', 5)], [])
    expect([...m.keys()]).toEqual(['tue'])
    // dua lari bebas: masing-masing satu sesi
    const two = matchWorkouts([w('tue', '2026-12-15', 'easy', 5), w('thu', '2026-12-17', 'easy', 5)], [run('a', '2026-12-16', 5), run('b', '2026-12-18', 5)], [])
    expect(two.get('tue')?.activityId).toBe('a')
    expect(two.get('thu')?.activityId).toBe('b')
  })
  it('sesi sudah ditandai Selesai manual tidak memakai lari lain', () => {
    const ws = [w('tue', '2026-12-15', 'easy', 5, { status: 'done' }), w('thu', '2026-12-17', 'easy', 5)]
    expect(matchWorkouts(ws, [run('r1', '2026-12-16', 5)], []).get('thu')?.activityId).toBe('r1')
  })
})
