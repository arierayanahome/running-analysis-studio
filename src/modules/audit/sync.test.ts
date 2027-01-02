/**
 * Audit relasi nilai antar halaman (0.11.4): angka rencana yang sama harus sama di semua halaman
 * setelah saran harian dipakai (istirahat / dipendekkan).
 */
import { describe, expect, it } from 'vitest'
import { ringkasWeek } from '../ringkas/ringkas'
import { weekSummaries } from '../plan/track'
import { buildMonthly } from '../streams/monthly'
import { buildWeekly } from '../insights/weekly'
import { matchWorkouts } from '../plan/track'
import { buildRecap } from '../streams/recap'
import { weeklyVolume } from '../training/fitness'
import { buildTrainingMap } from '../trainingmap'
import { addDays } from '../../lib/dates'
import type { Activity, PlanSettings, PlanWorkout } from '../storage/types'

const W = (id: string, date: string, week: string, km: number, extra: Partial<PlanWorkout> = {}): PlanWorkout =>
  ({ id, planId: 'p', date, week, phase: 'build', kind: 'easy', title: 'Easy run', distanceKm: km, durationMin: null, paceSec: [450, 430], effort: '', description: '', key: false, strengthTemplateId: null, status: 'planned', ...extra }) as PlanWorkout
const rest = { adjustment: { decision: 'applied', to: 'rest' } } as unknown as Partial<PlanWorkout>
const shorten = { adjustment: { decision: 'applied', to: 'shorten', km: 10 } } as unknown as Partial<PlanWorkout>

describe('rencana efektif sama di Ringkas, Jadwal, Progres bulanan, Rekap mingguan', () => {
  const ws = [
    W('a', '2026-12-28', '2026-12-28', 6, rest),
    W('b', '2026-12-31', '2026-12-28', 8, { kind: 'quality', title: 'Tempo', key: true }),
    W('c', '2027-01-02', '2026-12-28', 16, { kind: 'long', title: 'Long run', key: true, ...shorten }),
  ]
  it('Beranda Ringkas = kolom Rencana Jadwal (istirahat & dipendekkan ikut)', () => {
    const r = ringkasWeek({ today: '2026-12-28', activities: [], workouts: ws, matches: new Map(), planRaces: [] })
    const j = weekSummaries(ws, [], new Map(), '2026-12-28')[0]!
    expect(j.plannedKm).toBe(18)
    expect(r.plannedKm).toBe(j.plannedKm)
    expect(r.sessionsPlanned).toBe(2)
  })
  it('Progres bulanan memakai rencana efektif', () => {
    const m = buildMonthly({ activities: [], types: new Map(), ym: '2026-12', today: '2026-12-28', workouts: ws })
    expect(m.plan?.plannedKm).toBe(8)
  })
  it('Rekap mingguan: fokus minggu ini memakai rencana efektif', () => {
    const settings = { runDays: [1, 4, 6], longRunDay: 6, strengthPerWeek: 0, recoveryEvery: 4, strengthTemplates: [] } as unknown as PlanSettings
    const r = buildWeekly({ week: '2026-12-21', today: '2026-12-28', activities: [], types: new Map(), strength: [], plan: { settings, workouts: ws, holds: [] }, checkins: [], shoes: [] })
    expect(r.focus.plannedKm).toBe(18)
    expect(r.focus.keySessions.map((k) => k.km)).toEqual([8, 10])
  })
})

describe('0.11.53: km & jumlah sesi minggu ini sama di semua tampilan', () => {
  const MON = '2027-01-04'
  const today = '2027-01-09'
  const run = (i: number, km: number) =>
    ({ id: `a${i}`, date: addDays(MON, i), startTime: Date.parse(addDays(MON, i)), distanceKm: km, movingSec: Math.round(km * 420), name: 'Lari', sport: 'run' }) as unknown as Activity
  const all = (ws: PlanWorkout[], as: Activity[]) => {
    const m = matchWorkouts(ws, as, [])
    return {
      r: ringkasWeek({ today, activities: as, workouts: ws, matches: m, planRaces: [] }),
      f: buildRecap({ from: MON, to: addDays(MON, 7), today, activities: as, types: new Map(), workouts: ws }),
      j: weekSummaries(ws, as, m, today)[0]!,
      map: buildTrainingMap({ activities: as, today }),
      vol: weeklyVolume(as, today).at(-1)!,
    }
  }

  it('3 lari 5,04 + 6,04 + 5,04 km = 16,1 km; sesi istirahat tidak dihitung', () => {
    const ws = [W('a', addDays(MON, 1), MON, 5), W('b', addDays(MON, 2), MON, 5, rest), W('c', addDays(MON, 3), MON, 6), W('d', today, MON, 5), W('e', addDays(MON, 6), MON, 9)]
    const x = all(ws, [run(1, 5.04), run(3, 6.04), run(5, 5.04)])
    expect([x.r.km, x.f.actualKm, x.j.actualKm, x.vol.km, x.map.weeks.at(-1)!.doneKm, x.map.totalKm, x.map.heaviest!.km]).toEqual(Array(7).fill(16.1))
    expect([x.f.counts.done, x.f.counts.planned, x.f.counts.adjusted]).toEqual([3, 4, 1])
    expect(x.f.headline).toContain('3 dari 3 sesi terencana dijalani')
  })

  it('tetap lari di hari istirahat = lari tambahan, bukan sesi program', () => {
    const x = all([W('a', addDays(MON, 1), MON, 5, rest), W('b', addDays(MON, 4), MON, 8)], [run(1, 3)])
    expect([x.r.sessionsDone, x.r.sessionsPlanned]).toEqual([0, 1])
    expect(x.f.counts).toMatchObject({ done: 0, planned: 1, adjusted: 1 })
    expect(x.f.extras.map((e) => e.activityId)).toEqual(['a1'])
  })

  it('1.000 minggu acak (istirahat, dilewati, lari di luar jadwal)', () => {
    let s = 7
    const R = () => (s = (s * 16807) % 2147483647) / 2147483647
    for (let n = 0; n < 1000; n++) {
      const ws: PlanWorkout[] = []
      const as: Activity[] = []
      for (let d = 0; d < 7; d++) {
        if (d === 6 || R() < 0.6) {
          const x = R()
          ws.push(W(`w${d}`, addDays(MON, d), MON, 5 + d, x < 0.2 ? rest : x < 0.3 ? { edit: { rest: true } as PlanWorkout['edit'] } : x < 0.4 ? { status: 'skipped' } : {}))
        }
        if (d <= 5 && R() < 0.5) as.push(run(d, Math.round((3 + R() * 9) * 1000) / 1000))
      }
      const { r, f, j, map, vol } = all(ws, as)
      const got = { km: [f.actualKm, j.actualKm, vol.km, map.weeks.at(-1)!.doneKm], rencana: f.plannedKm, lari: f.runs.length, selesai: f.counts.done, sesi: f.counts.planned }
      expect(got, `minggu acak ke-${n}`).toEqual({ km: [r.km, r.km, r.km, r.km], rencana: r.plannedKm, lari: r.runs, selesai: r.sessionsDone, sesi: r.sessionsPlanned })
    }
  })
})
