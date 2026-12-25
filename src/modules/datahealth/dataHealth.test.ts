import { describe, expect, it } from 'vitest'
import type { Activity, TrainingPlan } from '../storage/types'
import { checkDataHealth, type HealthInput } from './dataHealth'

let n = 0
const run = (date: string, km: number | null, sec: number | null, o: Partial<Activity> = {}): Activity =>
  ({ id: `a${n++}`, source: 'strava', dedupeKey: `k${n}`, name: 'Lari', sport: 'run', sportRaw: 'Run', startTime: Date.parse(`${date}T06:00:00+07:00`), date, distanceKm: km, movingSec: sec, elapsedSec: sec, elevationGainM: null, avgHr: 150, maxHr: 170, importedAt: 1, ...o }) as Activity
const plan = (id: string, status: 'active' | 'archived', races: TrainingPlan['races'] = []) => ({ id, status, races }) as unknown as TrainingPlan
const base = (o: Partial<HealthInput> = {}): HealthInput => ({ today: '2026-12-19', now: Date.parse('2026-12-19T00:00:00Z'), activities: [run('2026-12-10', 5, 1800)], plans: [], workouts: [], calendar: [], manualMaxHr: null, hasBody: true, lastBackupAt: Date.parse('2026-12-10T00:00:00Z'), ...o })
const ids = (i: HealthInput) => checkDataHealth(i).map((f) => f.id)

describe('Paket J: cek kesehatan data', () => {
  it('data bersih → tidak ada temuan', () => {
    expect(checkDataHealth(base())).toEqual([])
  })
  it('lari masa depan, tanpa pace, pace & HR tidak wajar', () => {
    const acts = [run('2026-12-25', 5, 1800), run('2026-12-01', null, 1800), run('2026-12-02', 20, 1800), run('2026-12-03', 5, 1800, { avgHr: 180, maxHr: 170 })]
    expect(ids(base({ activities: acts })).sort()).toEqual(['future', 'no-pace', 'odd-hr', 'odd-pace'])
  })
  it('lari dobel: hari, jam (±15 mnt) & jarak hampir sama', () => {
    const a = run('2026-12-05', 5, 1800)
    const b = run('2026-12-05', 5.1, 1810, { startTime: a.startTime + 5 * 60_000, source: 'gpx' })
    const c = run('2026-12-05', 5, 1800, { startTime: a.startTime + 8 * 3600_000 })
    const f = checkDataHealth(base({ activities: [a, b, c] })).find((x) => x.id === 'dup')!
    expect(f.items.map((x) => x.id).sort()).toEqual([a.id, b.id].sort())
  })
  it('program: >1 aktif, sesi tanpa program, lomba beda dengan Jadwal lomba', () => {
    const races = [{ id: 'r', name: 'Lomba 5K', date: '2027-01-17', distanceKm: 5, targetSec: 1800 }] as TrainingPlan['races']
    const i = base({ plans: [plan('p1', 'active', races), plan('p2', 'active')], workouts: [{ id: 'w', planId: 'gone' }], calendar: [{ id: 'c', name: 'Lomba 5K', date: '2027-01-17', distanceKm: 5, registered: true, targetSec: 1740, createdAt: 1 }] })
    expect(ids(i).sort()).toEqual(['orphan', 'plans', 'race-sync'])
  })
  it('HR maks isian terlalu rendah; profil kosong; backup lama / belum pernah', () => {
    const acts = [run('2026-12-01', 5, 1800, { maxHr: 188 }), run('2026-12-02', 5, 1800, { maxHr: 186 })]
    expect(ids(base({ activities: acts, manualMaxHr: 180 }))).toContain('maxhr')
    expect(ids(base({ activities: acts, manualMaxHr: 186 }))).not.toContain('maxhr')
    expect(ids(base({ hasBody: false }))).toContain('body')
    const never = checkDataHealth(base({ lastBackupAt: null })).find((f) => f.id === 'backup')!
    expect(never.level).toBe('warn')
    expect(checkDataHealth(base({ lastBackupAt: Date.parse('2026-10-01T00:00:00Z') })).find((f) => f.id === 'backup')!.level).toBe('info')
  })
  it('peringatan diurutkan sebelum info', () => {
    const lv = checkDataHealth(base({ hasBody: false, activities: [run('2026-12-25', 5, 1800)] })).map((f) => f.level)
    expect(lv).toEqual([...lv].sort((a, b) => (a === b ? 0 : a === 'warn' ? -1 : 1)))
  })
})
