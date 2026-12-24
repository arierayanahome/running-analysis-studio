import { describe, expect, it } from 'vitest'
import type { PlanGoal, PlanRace, PlanStart, PlanWorkout, TrainingPlan } from '../storage/types'
import { addDays, addRaceWindow, dayOfWeek, DEFAULT_SETTINGS, defaultGoal, generatePlan, goalEndDate, planAddRace, planRaces, planRemoveRace, stripAdded, type CoachFacts, type PlanInput } from '.'

const TODAY = '2026-12-21' // Senin
const START: PlanStart = { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: { distanceKm: 5, timeSec: 1800, date: '2026-12-10' }, source: 'manual' }
const MAIN: PlanRace = { id: 'main', name: 'Lomba 10K', date: '2027-03-14', distanceKm: 10, targetSec: 3600, goal: 'pb' }
const FACTS: CoachFacts = { start: START, vdot: { value: 32, confidence: 'high' }, zoneBounds: [130, 145, 158, 170], maxHr: 185, cadence: 168, injuries: [], parqYes: false, age: 35 }

function build(extra: Partial<PlanInput> = {}): { plan: TrainingPlan; workouts: PlanWorkout[] } {
  const input: PlanInput = { today: TODAY, races: [MAIN], settings: DEFAULT_SETTINGS, start: START, ...extra }
  const workouts = generatePlan(input).workouts.map((w, i) => ({ ...w, id: `w${i}`, planId: 'p', status: 'planned' as const }))
  return { plan: { id: 'p', status: 'active', createdAt: 1, updatedAt: 1, startDate: TODAY, races: input.races, settings: input.settings, start: input.start, evaluatedWeeks: [], holds: [], ...(input.goal ? { goal: input.goal } : {}) }, workouts }
}
const apply = (ws: PlanWorkout[], r: Extract<ReturnType<typeof planAddRace>, { ok: true }>) => [...ws.filter((w) => !r.removed.includes(w)), { ...r.draft, id: 'race', planId: 'p', status: 'planned' as const }]
const runOn = (ws: PlanWorkout[], d: string) => ws.filter((w) => w.date === d && w.kind !== 'strength')

describe('tambah lomba tanpa ganti target (v0.10.56)', () => {
  const { plan, workouts } = build()
  const sat = '2027-01-09' // Sabtu, hari lari

  it('di hari lari: lari hari itu diganti lomba santai; minggu lain & lomba utama tidak berubah', () => {
    expect(dayOfWeek(sat)).toBe(5)
    const r = planAddRace(plan, workouts, { name: 'Fun 5K', date: sat, distanceKm: 5, targetSec: null }, TODAY, 'x1', 9)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.removed.map((w) => w.date)).toEqual([sat])
    expect(r.draft).toMatchObject({ date: sat, kind: 'race', key: false, distanceKm: 5, week: '2027-01-04' })
    expect(r.draft.title).toMatch(/Fun 5K — 5 km \(santai\)/)
    expect(r.race).toMatchObject({ goal: 'fun', added: { at: 9, removed: r.removed } })
    const after = apply(workouts, r)
    expect(after.filter((w) => w.week !== '2027-01-04')).toEqual(workouts.filter((w) => w.week !== '2027-01-04'))
    expect(after.filter((w) => w.kind === 'race' && w.date === MAIN.date)).toHaveLength(1)
  })
  it('bukan hari lari: satu easy run terdekat (bukan sehari sebelum) dihapus agar volume tidak bertambah', () => {
    const mon = '2027-01-11'
    expect(runOn(workouts, mon)).toEqual([])
    const r = planAddRace(plan, workouts, { name: '', date: mon, distanceKm: 5, targetSec: 1800 }, TODAY, 'x2', 9)
    if (!r.ok) throw new Error(r.error)
    expect(r.removed).toHaveLength(1)
    expect(r.removed[0]!.kind).toBe('easy')
    expect(r.removed[0]!.week).toBe('2027-01-11')
    expect(r.removed[0]!.date).not.toBe(addDays(mon, -1))
    expect(r.race.name).toBe('Lomba')
    expect(r.draft.paceSec).toEqual([350, 370])
  })
  it('lomba ≥ 8 km juga menggantikan long run minggu itu', () => {
    const r = planAddRace(plan, workouts, { name: 'Fun 10K', date: sat, distanceKm: 10, targetSec: null }, TODAY, 'x3', 9)
    if (!r.ok) throw new Error(r.error)
    expect(r.removed.some((w) => w.kind === 'long')).toBe(true)
    expect(runOn(apply(workouts, r), '2027-01-10')).toEqual([])
  })
  it('hapus lomba → jadwal kembali persis', () => {
    const r = planAddRace(plan, workouts, { name: 'Fun 10K', date: sat, distanceKm: 10, targetSec: null }, TODAY, 'x4', 9)
    if (!r.ok) throw new Error(r.error)
    const p2 = { ...plan, races: [...plan.races, r.race] }
    const after = apply(workouts, r)
    const d = planRemoveRace(p2, after, 'x4', TODAY)
    if (!d.ok) throw new Error(d.error)
    const back = [...after.filter((w) => !d.deleteIds.includes(w.id)), ...d.restore].sort((a, b) => a.id.localeCompare(b.id))
    expect(back).toEqual([...workouts].sort((a, b) => a.id.localeCompare(b.id)))
    expect(d.races).toEqual(plan.races)
    expect(planRemoveRace(plan, workouts, 'main', TODAY)).toMatchObject({ ok: false })
  })
  it('validasi: lewat, di luar program, tanggal yang sudah ada lomba, jarak', () => {
    const add = (date: string, km = 5) => planAddRace(plan, workouts, { name: 'x', date, distanceKm: km, targetSec: null }, TODAY, 'e', 1)
    expect(add('2026-12-20')).toMatchObject({ ok: false })
    expect(add('2027-12-31')).toMatchObject({ ok: false })
    expect(add(MAIN.date)).toMatchObject({ ok: false, error: /Sudah ada lomba/ })
    expect(add(sat, 0.5)).toMatchObject({ ok: false })
    expect(add(sat, 50)).toMatchObject({ ok: false })
  })
  it('peringatan: dekat lomba utama, lebih jauh dari lari terjauh', () => {
    const near = planAddRace(plan, workouts, { name: 'x', date: '2027-03-06', distanceKm: 5, targetSec: null }, TODAY, 'n', 1)
    expect(near.ok && near.warnings.some((w) => /8 hari sebelum Lomba 10K/.test(w))).toBe(true)
    const far = planAddRace(plan, workouts, { name: 'x', date: '2026-12-26', distanceKm: 21.1, targetSec: null }, TODAY, 'f', 1)
    expect(far.ok && far.warnings.some((w) => /Lebih jauh dari lari terjauh/.test(w))).toBe(true)
  })
  it('program tujuan non-lomba: lomba santai ikut tersimpan & ikut saat disusun ulang; tanggal sebelum tes akhir', () => {
    const g: PlanGoal = { ...defaultGoal(TODAY, FACTS, 6), kind: 'base', endDate: goalEndDate(TODAY, 12, 6) }
    const gp = build({ races: [], goal: g })
    const win = addRaceWindow(gp.plan, gp.workouts, TODAY)!
    expect(win.to < g.endDate!).toBe(true)
    const r = planAddRace(gp.plan, gp.workouts, { name: 'Fun 5K', date: '2027-01-09', distanceKm: 5, targetSec: null }, TODAY, 'g1', 1)
    if (!r.ok) throw new Error(r.error)
    const races = [r.race]
    expect(planRaces({ races, goal: g }).map((x) => x.id)).toEqual(['g1', 'goal-test'])
    const regen = generatePlan({ today: TODAY, races: stripAdded(races), settings: DEFAULT_SETTINGS, start: START, goal: g }).workouts
    expect(regen.some((w) => w.kind === 'race' && w.date === '2027-01-09')).toBe(true)
    const strip = (ws: readonly { week: string; id?: string; planId?: string; status?: string }[]) => ws.filter((w) => w.week !== '2027-01-04').map(({ id: _i, planId: _p, status: _s, ...w }) => w)
    expect(strip(regen)).toEqual(strip(gp.workouts))
    expect(stripAdded(races)[0]).not.toHaveProperty('added')
  })
})
