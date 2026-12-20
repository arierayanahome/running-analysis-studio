import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newId, StudioDB } from '../storage/db'
import type { PlanGoal, PlanStart } from '../storage/types'
import {
  coachReview,
  createPlan,
  dayOfWeek,
  DEFAULT_SETTINGS,
  defaultGoal,
  expectedGain,
  generatePlan,
  getActivePlan,
  goalEndDate,
  GOAL_TEST_ID,
  hrBands,
  listArchivedPlans,
  paceForVdot,
  pickQualityDays,
  planRaces,
  spreadRunDays,
  suggestRunDays,
  vdotForPace,
  type CoachFacts,
  type PlanInput,
} from '.'
import { templateForPlace, templatesForEquipment } from '../strength'

const TODAY = '2026-12-21' // Senin
const START: PlanStart = { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: { distanceKm: 5, timeSec: 1800, date: '2026-12-10' }, source: 'manual' }
const BANDS: [number, number, number, number] = [130, 145, 158, 170]
const FACTS: CoachFacts = { start: START, vdot: { value: 32, confidence: 'high' }, zoneBounds: BANDS, maxHr: 185, cadence: 168, injuries: [], parqYes: false, age: 35 }
const goal = (p: Partial<PlanGoal> = {}): PlanGoal => ({ ...defaultGoal(TODAY, FACTS, 6), kind: 'base', endDate: goalEndDate(TODAY, 12, 6), ...p })
const input = (g: PlanGoal, extra: Partial<PlanInput> = {}): PlanInput => ({ today: TODAY, races: [], settings: DEFAULT_SETTINGS, start: START, goal: g, ...extra })

describe('12B tujuan non-lomba', () => {
  it('goalEndDate = hari long run minggu terakhir', () => {
    expect(goalEndDate(TODAY, 12, 6)).toBe('2027-03-14')
    expect(dayOfWeek(goalEndDate(TODAY, 4, 6))).toBe(6)
  })

  it('target pace → uji waktu sintetis di tanggal akhir', () => {
    const g = goal({ kind: 'pace', distanceKm: 5, targetPaceSec: 330 })
    const r = planRaces(input(g))
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ id: GOAL_TEST_ID, distanceKm: 5, targetSec: 1650, goal: 'pb', date: g.endDate })
    const { workouts } = generatePlan(input(g))
    const last = workouts.filter((w) => w.kind !== 'strength').at(-1)!
    expect(last.date).toBe(g.endDate)
    expect(last.title).toMatch(/^Uji akhir/)
  })

  it('tujuan HR: maks 1 sesi berat/minggu (tempo), tes akhir aerobik', () => {
    const g = goal({ kind: 'hr', targetHr: 144 })
    const { workouts } = generatePlan(input(g, { settings: { ...DEFAULT_SETTINGS, runDays: [0, 1, 3, 4, 6] } }))
    const byWeek = new Map<string, number>()
    for (const w of workouts) if (w.kind === 'quality' && !w.title.startsWith('Checkpoint') && !w.title.startsWith('Tes')) byWeek.set(w.week, (byWeek.get(w.week) ?? 0) + 1)
    expect(Math.max(...byWeek.values())).toBe(1)
    expect(workouts.filter((w) => w.kind === 'quality' && !w.title.startsWith('Checkpoint') && !w.title.startsWith('Tes')).every((w) => w.title === 'Tempo')).toBe(true)
    const end = workouts.find((w) => w.date === g.endDate && w.kind !== 'strength')!
    expect(end.title).toBe('Tes akhir: aerobik 30 menit')
    expect(end.description).toContain('144')
  })

  it('checkpoint tiap 4 minggu (bukan di minggu terakhir)', () => {
    const g = goal({ kind: 'pace', distanceKm: 5, targetPaceSec: 340, checkpoints: true })
    const { workouts, frames } = generatePlan(input(g))
    const ck = workouts.filter((w) => w.title.startsWith('Checkpoint'))
    expect(ck.length).toBeGreaterThanOrEqual(2)
    for (const w of ck) expect((frames.findIndex((f) => f.week === w.week) + 1) % 4).toBe(0)
    expect(generatePlan(input({ ...g, checkpoints: false })).workouts.some((w) => w.title.startsWith('Checkpoint'))).toBe(false)
  })

  it('tes minggu 1: uji 5 km atau LTHR 30 menit', () => {
    const tt = generatePlan(input(goal({ weekOneTest: 'tt5k' }))).workouts.filter((w) => w.week === '2026-12-21')
    expect(tt.some((w) => w.title === 'Tes awal: uji 5 km')).toBe(true)
    const lt = generatePlan(input(goal({ weekOneTest: 'lthr30' }))).workouts.filter((w) => w.week === '2026-12-21')
    expect(lt.some((w) => w.title === 'Tes LTHR 30 menit')).toBe(true)
  })

  it('mode hati-hati: 3 minggu pertama tanpa sesi berat, easy = run-walk, naik ≤ 10%', () => {
    const g = goal({ kind: 'pace', distanceKm: 10, targetPaceSec: 380, conservative: true, checkpoints: false })
    const { workouts, frames } = generatePlan(input(g))
    const early = new Set(frames.slice(0, 3).map((f) => f.week))
    const ws = workouts.filter((w) => early.has(w.week))
    expect(ws.some((w) => w.kind === 'quality' || w.kind === 'strides')).toBe(false)
    expect(ws.filter((w) => w.kind === 'easy').every((w) => w.description.startsWith('Run-walk'))).toBe(true)
    for (let i = 1; i < frames.length; i++) if (!frames[i]!.easyWeek && !frames[i - 1]!.easyWeek && frames[i]!.phase !== 'taper' && frames[i]!.phase !== 'race') expect(frames[i]!.volKm).toBeLessThanOrEqual(Math.max(frames[i - 1]!.volKm * 1.1, frames[i - 1]!.volKm + 1) + 0.11)
  })

  it('40+: sesi berat berjarak ≥ 3 hari', () => {
    expect(pickQualityDays([0, 1, 2, 3, 4, 6], 6, 2, 3)).toEqual([1, 4])
    expect(pickQualityDays([0, 1, 2, 3, 4, 6], 6, 2)).toEqual([1, 3])
  })

  it('panduan HR: easy di Z2, tempo Z3, interval Z4', () => {
    const g = goal({ kind: 'race', intensity: 'hr', hr: hrBands(BANDS) })
    const { workouts } = generatePlan(input(g, { races: [{ id: 'r', name: '10K', date: '2027-04-04', distanceKm: 10, targetSec: null }] }))
    expect(workouts.find((w) => w.kind === 'easy')!.hrBpm).toEqual([130, 144])
    expect(workouts.find((w) => w.title === 'Tempo')!.hrBpm).toEqual([145, 158])
    expect(workouts.find((w) => w.title === 'Interval')!.hrBpm).toEqual([158, 170])
    expect(workouts.find((w) => w.kind === 'easy')!.effort).toMatch(/^HR 130–144 bpm/)
  })

  it('waktu luang membatasi easy & long', () => {
    const g = goal({ kind: 'base', minutes: { weekday: 30, weekend: 60 } })
    const { workouts } = generatePlan(input(g, { start: { ...START, weeklyKm: 40, longestKm: 16 } }))
    // pace easy lambat dari acuan 5K 30:00 ≈ 7:50/km → 30 mnt ≈ 3,5–4 km, 60 mnt ≈ 7,5–8 km
    for (const w of workouts) {
      if (w.kind === 'easy' && dayOfWeek(w.date) < 5) expect(w.distanceKm!).toBeLessThanOrEqual(4)
      if (w.kind === 'long') expect(w.distanceKm!).toBeLessThanOrEqual(8)
    }
  })

  it('strength: dosis progresif & tempat Rumah/Gym', () => {
    const gym = generatePlan(input(goal({ equipment: { home: [], gym: true } }), { settings: { ...DEFAULT_SETTINGS, strengthTemplates: templatesForEquipment({ home: [], gym: true }) } })).workouts.filter((w) => w.kind === 'strength')
    expect(gym.every((w) => w.strengthPlace === 'gym')).toBe(true)
    expect(gym.some((w) => w.strengthTemplateId === 'barbell')).toBe(true)
    expect(gym[0]!.description).toContain('2 set × 10')
    const home = generatePlan(input(goal({ equipment: { home: [], gym: false } }), { settings: { ...DEFAULT_SETTINGS, strengthTemplates: ['barbell'] } })).workouts.filter((w) => w.kind === 'strength')
    expect(home.every((w) => w.strengthPlace === 'home' && w.strengthTemplateId !== 'barbell')).toBe(true)
  })

  it('templateForPlace & templatesForEquipment', () => {
    expect(templateForPlace('barbell', 'home', { home: ['dumbbell'] })).toBe('barbell-home-db')
    expect(templateForPlace('barbell', 'home', { home: ['band'] })).toBe('barbell-home-bw')
    expect(templateForPlace('barbell-home-bw', 'gym', { home: [] })).toBe('barbell')
    expect(templateForPlace('hip-leg', 'home', { home: [] })).toBe('beginner-bw')
    expect(templateForPlace('core', 'home', { home: [] })).toBe('core')
    expect(templatesForEquipment({ home: [], gym: false })).toEqual(['beginner-bw', 'calf-foot'])
    expect(templatesForEquipment({ home: ['kettlebell'], gym: false })[0]).toBe('dumbbell-full')
  })

  it('program lomba tanpa goal tetap sama seperti sebelumnya', () => {
    const races = [{ id: 'r', name: '10K', date: '2027-04-04', distanceKm: 10, targetSec: null }]
    const a = generatePlan({ today: TODAY, races, settings: DEFAULT_SETTINGS, start: START })
    expect(a.workouts.some((w) => w.hrBpm || w.strengthPlace)).toBe(false)
  })
})

describe('12B coach', () => {
  const settings = { ...DEFAULT_SETTINGS, runDays: [1, 3, 6] }
  const review = (g: PlanGoal, f: Partial<CoachFacts> = {}, s = settings) => coachReview({ today: TODAY, goal: g, settings: s, endDate: g.endDate, facts: { ...FACTS, ...f } })

  it('VDOT ↔ pace konsisten', () => {
    const v = vdotForPace(330, 5)
    expect(paceForVdot(v, 5)).toBeCloseTo(330, -1)
    expect(expectedGain(12, 'some', false)).toBe(3)
    expect(expectedGain(12, 'some', true)).toBeCloseTo(2.4)
    expect(expectedGain(100, 'new', false)).toBe(6)
  })

  it('target pace terlalu jauh → saran pace yang bisa dicapai', () => {
    const r = review(goal({ kind: 'pace', distanceKm: 5, targetPaceSec: 270 }))
    expect(r.pace!.verdict).toBe('far')
    const n = r.notes.find((x) => x.id === 'pace')!
    expect(n.tone).toBe('warn')
    expect(n.fix!.goal!.targetPaceSec).toBe(r.pace!.suggestedPaceSec)
    expect(r.pace!.suggestedPaceSec!).toBeGreaterThan(270)
    // saran = pace setara VDOT sekarang + kenaikan 12 minggu
    expect(r.pace!.suggestedPaceSec).toBe(paceForVdot(32 + 3, 5))
  })

  it('target pace realistis → ok', () => {
    const p = paceForVdot(33, 5)
    const r = review(goal({ kind: 'pace', distanceKm: 5, targetPaceSec: p }))
    expect(r.pace!.verdict).toBe('ok')
  })

  it('tanpa VDOT → saran uji 5 km minggu 1', () => {
    const r = review(goal({ kind: 'pace', distanceKm: 5, targetPaceSec: 330 }), { vdot: null })
    expect(r.notes.find((x) => x.id === 'pace-unknown')!.fix!.goal).toEqual({ weekOneTest: 'tt5k' })
  })

  it('cedera aktif / PAR-Q → saran mode hati-hati', () => {
    const r = review(goal({ conservative: false }), { injuries: ['Lutut kanan'] })
    expect(r.notes.find((x) => x.id === 'injury')!.fix!.goal).toEqual({ conservative: true })
    expect(review(goal({ conservative: false }), { parqYes: true }).notes.some((x) => x.id === 'parq')).toBe(true)
    expect(review(goal(), { parqYes: null }).notes.some((x) => x.id === 'parq-none')).toBe(true)
  })

  it('umur 40+ → saran pola 40+', () => {
    const r = review(goal({ masters: false }), { age: 42 })
    expect(r.notes.find((x) => x.id === 'masters')!.fix!.goal).toEqual({ masters: true })
    expect(defaultGoal(TODAY, { ...FACTS, age: 41 }, 6).masters).toBe(true)
  })

  it('loncatan hari lari diberi peringatan', () => {
    const r = review(goal(), {}, { ...DEFAULT_SETTINGS, runDays: [0, 1, 3, 4, 6] })
    expect(r.notes.find((x) => x.id === 'days-jump')!.fix!.runDays).toBe(4)
    expect(suggestRunDays(0)).toBe(3)
    expect(suggestRunDays(2.4)).toBe(3)
    expect(suggestRunDays(5)).toBe(5)
  })

  it('spreadRunDays menyebar & menyertakan hari long run', () => {
    expect(spreadRunDays(3, 6)).toEqual([1, 3, 6])
    const four = spreadRunDays(4, 6)
    expect(four).toHaveLength(4)
    expect(four).toContain(6)
  })

  it('HR target di bawah Z2 → saran batas atas Z2', () => {
    const r = review(goal({ kind: 'hr', targetHr: 120 }))
    expect(r.notes.find((x) => x.id === 'hr-low')!.fix!.goal).toEqual({ targetHr: 144 })
    expect(review(goal({ kind: 'hr', targetHr: 140 })).notes.some((x) => x.id === 'hr-ok')).toBe(true)
    expect(review(goal({ kind: 'hr', targetHr: 140 }), { zoneBounds: null }).notes.some((x) => x.id === 'zones-none')).toBe(true)
  })
})

describe('12B arsip program', () => {
  let db: StudioDB
  beforeEach(() => {
    db = new StudioDB(`goal-${Math.random()}`)
  })
  afterEach(async () => {
    db.close()
    await db.delete()
  })

  it('program baru: lama diarsipkan (jadwal & status tetap) atau dihapus', async () => {
    const ids = { newId, now: 1 }
    const a = await createPlan(db, input(goal({ kind: 'base' })), ids)
    const wa = (await getActivePlan(db))!.workouts
    await db.planWorkouts.update(wa[0]!.id, { status: 'done' })
    const b = await createPlan(db, input(goal({ kind: 'hr', targetHr: 140 })), { newId, now: 2 }, 'archive')
    expect((await getActivePlan(db))!.plan.id).toBe(b.id)
    const arch = await listArchivedPlans(db)
    expect(arch).toHaveLength(1)
    expect(arch[0]!.plan).toMatchObject({ id: a.id, status: 'archived', archivedAt: 2 })
    expect(arch[0]!.done).toBe(1)
    expect(arch[0]!.total).toBe(wa.length)
    await createPlan(db, input(goal({ kind: 'base' })), { newId, now: 3 }, 'delete')
    expect(await db.trainingPlans.get(b.id)).toBeUndefined()
    expect(await listArchivedPlans(db)).toHaveLength(1)
    expect((await getActivePlan(db))!.plan.goal!.kind).toBe('base')
  })
})
