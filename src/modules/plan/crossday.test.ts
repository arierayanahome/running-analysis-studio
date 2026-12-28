import { describe, expect, it } from 'vitest'
import type { PlanWorkout } from '../storage/types'
import { effectiveStatus, firstWeek, matchWorkouts, type MatchRun } from './track'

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
  it('sesi tempo/interval hanya dipenuhi lari berat; jenis belum diketahui tetap boleh', () => {
    const q = [w('q', '2026-12-15', 'quality', 8)]
    for (const t of ['tempo', 'interval', 'fartlek'] as const) expect(matchWorkouts(q, [run('r1', '2026-12-16', 8, t)], []).has('q')).toBe(true)
    for (const t of ['easy', 'long', 'recovery', 'progression'] as const) expect(matchWorkouts(q, [run('r1', '2026-12-16', 8, t)], []).has('q')).toBe(false)
    expect(matchWorkouts(q, [run('r1', '2026-12-16', 8)], []).has('q')).toBe(true)
    // hari yang sama tidak berubah
    expect(matchWorkouts(q, [run('r1', '2026-12-15', 8, 'long')], []).has('q')).toBe(true)
  })
  it('easy ↔ long tetap longgar; sesi berat yang diubah jadi easy boleh dipenuhi lari easy; lari pindah ke sesi lain yang cocok', () => {
    expect(matchWorkouts([w('l', '2026-12-17', 'long', 12)], [run('r1', '2026-12-16', 11, 'easy')], []).has('l')).toBe(true)
    const eased = w('q', '2026-12-15', 'quality', 8, { adjustment: { decision: 'applied', to: 'easy', km: 5, reason: '', at: 1 } })
    expect(matchWorkouts([eased], [run('r1', '2026-12-16', 5, 'easy')], []).has('q')).toBe(true)
    const m = matchWorkouts([w('q', '2026-12-15', 'quality', 8), w('l', '2026-12-17', 'long', 12)], [run('r1', '2026-12-16', 6, 'easy')], [])
    expect([...m.keys()]).toEqual(['l'])
  })
  it('lari sebelum minggu pertama program tidak dipakai; antarminggu di dalam program tetap', () => {
    const mon = w('mon', '2026-12-14', 'easy', 5)
    const sun = [run('r1', '2026-12-13', 5, 'easy')]
    expect(matchWorkouts([mon], sun, []).size).toBe(0)
    const earlier = w('wk0', '2026-12-08', 'easy', 5, { week: '2026-12-07' })
    expect(matchWorkouts([earlier, mon], sun, []).get('mon')?.runDate).toBe('2026-12-13')
    // pemanggil yang hanya memberi sebagian program
    expect(matchWorkouts([mon], sun, [], firstWeek([earlier, mon])).has('mon')).toBe(true)
  })
  it('sesi sudah ditandai Selesai manual tidak memakai lari lain', () => {
    const ws = [w('tue', '2026-12-15', 'easy', 5, { status: 'done' }), w('thu', '2026-12-17', 'easy', 5)]
    expect(matchWorkouts(ws, [run('r1', '2026-12-16', 5)], []).get('thu')?.activityId).toBe('r1')
  })
})
