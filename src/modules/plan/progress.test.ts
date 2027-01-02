import { describe, expect, it } from 'vitest'
import type { Activity, PlanStart, PlanWorkout, TrainingPlan } from '../storage/types'
import {
  coachReview,
  DEFAULT_SETTINGS,
  defaultGoal,
  disciplineLabel,
  disciplineSummary,
  disciplineTip,
  generatePlan,
  goalEndDate,
  matchWorkouts,
  offerInput,
  planRaces,
  programProgress,
  progressLine,
  QUICK_PROGRAMS,
  quickProgram,
  weekDiscipline,
  type CoachFacts,
  type DisciplineInput,
} from '.'

const WEEK = '2026-12-14' // Senin minggu lalu
const d = (n: number) => {
  const t = new Date(Date.parse(`${WEEK}T00:00:00Z`) + n * 86_400_000)
  return t.toISOString().slice(0, 10)
}
const w = (id: string, day: number, kind: PlanWorkout['kind'], km: number | null, extra: Partial<PlanWorkout> = {}): PlanWorkout => ({
  id,
  planId: 'p',
  date: d(day),
  week: d(Math.floor(day / 7) * 7),
  phase: 'build',
  kind,
  title: kind,
  distanceKm: km,
  durationMin: null,
  paceSec: kind === 'easy' || kind === 'long' ? [400, 430] : null,
  effort: '',
  description: '',
  key: kind === 'quality' || kind === 'long',
  strengthTemplateId: kind === 'strength' ? 'hip-leg' : null,
  status: 'planned',
  ...extra,
})
const run = (id: string, day: number, km: number, paceSec: number): Activity => ({
  id,
  source: 'gpx',
  dedupeKey: id,
  name: 'Lari',
  sport: 'run',
  sportRaw: 'Run',
  startTime: Date.parse(`${d(day)}T06:00:00Z`),
  date: d(day),
  distanceKm: km,
  movingSec: km * paceSec,
  elapsedSec: km * paceSec,
  elevationGainM: 0,
  avgHr: 140,
  maxHr: 160,
  importedAt: 0,
})
// Sen easy 5, Sel tempo 8 (kunci), Rab strength, Kam easy 5, Sab long 12 (kunci)
const WEEKWS = [w('e1', 0, 'easy', 5), w('q', 1, 'quality', 8), w('s', 2, 'strength', null), w('e2', 3, 'easy', 5), w('l', 5, 'long', 12)]
const TODAY = d(8) // Selasa minggu ini → minggu lalu lengkap
const inp = (ws: PlanWorkout[], acts: Activity[], checkins: string[] = [], today = TODAY): DisciplineInput => ({
  workouts: ws,
  activities: acts,
  matches: matchWorkouts(ws, acts, []),
  checkins: checkins.map((date) => ({ date })),
  today,
})

describe('12C skor disiplin', () => {
  it('label sesuai ambang', () => {
    expect(disciplineLabel(90)).toBe('Sangat disiplin')
    expect(disciplineLabel(85)).toBe('Sangat disiplin')
    expect(disciplineLabel(70)).toBe('Disiplin')
    expect(disciplineLabel(50)).toBe('Cukup')
    expect(disciplineLabel(49)).toBe('Perlu dibenahi')
  })

  it('semua lari selesai sesuai resep + 3 check-in, strength terlewat → 95', () => {
    const acts = [run('a', 0, 5, 415), run('b', 1, 8, 330), run('c', 3, 5, 420), run('d', 5, 12, 425)]
    const r = weekDiscipline(WEEK, inp(WEEKWS, acts, [d(0), d(2), d(4)]))
    // sesi: 6/7 (strength bobot 1 terlewat) → 42,9; resep 25; hari 15; extras (0 + 1)/2 → 5
    expect(r.parts.sessions).toBeCloseTo(6 / 7)
    expect(r.parts.prescription).toBe(1)
    expect(r.parts.extras).toBe(0.5)
    expect(r.score).toBe(Math.round((6 / 7) * 50 + 25 + 15 + 5))
    expect(r.complete).toBe(true)
    expect(r.label).toBe('Sangat disiplin')
  })

  it('easy terlalu cepat & pendek dihukum di "sesuai resep"; sesi kunci terlewat berbobot 2×', () => {
    const acts = [run('a', 0, 3, 360), run('c', 3, 5, 420)]
    const r = weekDiscipline(WEEK, inp(WEEKWS, acts))
    expect(r.parts.sessions).toBeCloseTo(2 / 7) // dua easy selesai, tempo+long (2×2) & strength terlewat
    expect(r.parts.prescription).toBeCloseTo(0.5) // e1: pendek (−0,5) & terlalu cepat (−0,5) = 0; e2 = 1
    expect(r.score).toBeLessThan(50)
    expect(disciplineTip(r)).toMatch(/sesi kunci/)
  })

  it('diubah jadi istirahat (sakit) tidak dihitung; disesuaikan check-in dihitung selesai; dipindah = setengah tepat hari', () => {
    const sick = { ...WEEKWS[1]!, edit: { original: { date: d(1), kind: 'quality' as const, title: 'Tempo', distanceKm: 8, durationMin: null, paceSec: null, effort: '', description: '', key: true, strengthTemplateId: null }, reason: 'sick' as const, rest: true, at: 1 } }
    const adj = { ...WEEKWS[2]!, adjustment: { decision: 'applied' as const, to: 'rest' as const, km: null, reason: 'lelah', at: 1 } }
    const moved = { ...WEEKWS[4]!, date: d(6), edit: { original: { date: d(5), kind: 'long' as const, title: 'Long run', distanceKm: 12, durationMin: null, paceSec: null, effort: '', description: '', key: true, strengthTemplateId: null }, reason: 'moved' as const, rest: false, at: 1 } }
    const ws = [WEEKWS[0]!, sick, adj, WEEKWS[3]!, moved]
    const acts = [run('a', 0, 5, 415), run('c', 3, 5, 420), run('d', 6, 12, 425)]
    const r = weekDiscipline(WEEK, inp(ws, acts, [d(0), d(1), d(2)]))
    expect(r.counted).toBe(4)
    expect(r.parts.sessions).toBe(1)
    expect(r.parts.accuracy).toBeCloseTo((1 + 1 + 0.5) / 3)
  })

  it('dilewati karena sakit/cedera tidak dinilai; dilewati karena acara keluarga tetap dinilai', () => {
    const acts = [run('a', 0, 5, 415), run('c', 3, 5, 420), run('d', 5, 12, 425)]
    const sick = { ...WEEKWS[1]!, status: 'skipped' as const, skip: { reason: 'sick' as const, at: 1 } }
    const family = { ...WEEKWS[1]!, status: 'skipped' as const, skip: { reason: 'family' as const, at: 1 } }
    const a = weekDiscipline(WEEK, inp([WEEKWS[0]!, sick, ...WEEKWS.slice(2)], acts))
    const b = weekDiscipline(WEEK, inp([WEEKWS[0]!, family, ...WEEKWS.slice(2)], acts))
    expect(a.counted).toBe(b.counted - 1)
    expect(a.score!).toBeGreaterThan(b.score!)
  })

  it('volume > 110% → peringatan; lari tambahan tidak menambah skor', () => {
    const acts = [run('a', 0, 5, 415), run('b', 1, 8, 330), run('c', 3, 5, 420), run('d', 5, 12, 425), run('x', 6, 10, 420)]
    const r = weekDiscipline(WEEK, inp(WEEKWS, acts))
    expect(r.overVolume).toBe(true)
    expect(r.actualKm).toBe(40)
  })

  it('minggu berjalan hanya menilai sesi sampai kemarin; ringkasan punya tren & total', () => {
    const next = [w('n1', 7, 'easy', 5), w('n2', 8, 'quality', 8), w('n3', 10, 'easy', 5)]
    const acts = [run('a', 0, 5, 415), run('b', 1, 8, 330), run('c', 3, 5, 420), run('d', 5, 12, 425), run('e', 7, 5, 415)]
    const s = disciplineSummary(inp([...WEEKWS, ...next], acts, [], TODAY))
    expect(s.current?.week).toBe(d(7))
    expect(s.current?.counted).toBe(1) // n1 (kemarin) — n2 hari ini belum selesai → belum dinilai
    expect(s.current?.score).not.toBeNull()
    expect(s.last?.week).toBe(WEEK)
    expect(s.trend).toHaveLength(2)
    expect(s.total).not.toBeNull()
  })
})

const START: PlanStart = { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: { distanceKm: 5, timeSec: 1800, date: '2026-12-10' }, source: 'manual' }
const FACTS: CoachFacts = { start: START, vdot: { value: 32, confidence: 'high' }, zoneBounds: [130, 145, 158, 170], maxHr: 185, cadence: 168, injuries: [], parqYes: false, age: 35 }
const plan = (p: Partial<TrainingPlan> = {}): TrainingPlan => ({
  id: 'p',
  status: 'active',
  createdAt: 0,
  updatedAt: 0,
  startDate: WEEK,
  races: [],
  settings: DEFAULT_SETTINGS,
  start: START,
  evaluatedWeeks: [],
  holds: [],
  goal: { ...defaultGoal(WEEK, FACTS, 6), kind: 'pace', distanceKm: 5, targetPaceSec: 330, endDate: goalEndDate(WEEK, 8, 6) },
  ...p,
})

describe('12C progres program & coach adaptif', () => {
  it('minggu X dari N, kepatuhan, vonis on track', () => {
    const acts = [run('a', 0, 5, 415), run('b', 1, 8, 330), run('c', 3, 5, 420), run('d', 5, 12, 425), run('e', 7, 5, 415)]
    const ws = [...WEEKWS.map((x) => (x.kind === 'strength' ? { ...x, status: 'done' as const } : x)), w('n1', 7, 'easy', 5), w('n2', 9, 'quality', 8)]
    const x = inp(ws, acts, [d(0), d(2), d(4), d(7)])
    const p = programProgress({ plan: plan(), workouts: ws, discipline: disciplineSummary(x), today: TODAY, vdotNow: 33, checkins: [] })
    expect(p.weekNo).toBe(2)
    expect(p.totalWeeks).toBe(2)
    expect(p.verdict).toBe('on-track')
    expect(p.goalLine).toMatch(/VDOT ±\d/)
    expect(p.weeks[1]).toMatchObject({ current: true, plannedKm: 13 })
    expect(progressLine(p)).toBe('Program minggu 2/2 · on track')
  })

  it('skor < 60 dua minggu → perlu penyesuaian + tawaran perpanjang & turunkan target', () => {
    const prev = [w('pe1', -7, 'easy', 5), w('pq', -6, 'quality', 8), w('pl', -2, 'long', 12)]
    const ws = [...prev, ...WEEKWS, w('n1', 7, 'easy', 5)]
    const x = inp(ws, [], [], TODAY)
    const p = programProgress({ plan: plan(), workouts: ws, discipline: disciplineSummary(x), today: TODAY, vdotNow: null, checkins: [] })
    expect(p.verdict).toBe('adjust')
    expect(p.offers.map((o) => o.id)).toEqual(['extend', 'lower'])
    const ext = offerInput('extend', plan(), TODAY)!
    expect(ext.goal!.endDate).toBe(goalEndDate(WEEK, 10, 6))
    expect(offerInput('lower', plan(), TODAY)!.goal!.targetPaceSec).toBe(337)
    expect(offerInput('extend', plan({ goal: undefined }), TODAY)).toBeNull()
  })

  it('check-in sangat lelah → perlu penyesuaian', () => {
    const acts = [run('a', 0, 5, 415), run('b', 1, 8, 330), run('c', 3, 5, 420), run('d', 5, 12, 425)]
    const x = inp(WEEKWS, acts)
    const p = programProgress({ plan: plan(), workouts: WEEKWS, discipline: disciplineSummary(x), today: TODAY, vdotNow: null, checkins: [{ date: d(6), fatigue: 5 }, { date: d(7), fatigue: 4 }] })
    expect(p.verdict).toBe('adjust')
    expect(p.reasons.join(' ')).toMatch(/lelah/)
  })
})

describe('12C program cepat & tujuan VO2max', () => {
  it('setiap template program cepat menghasilkan jadwal valid', () => {
    for (const q of QUICK_PROGRAMS) {
      const r = quickProgram(q.id, '2026-12-21', FACTS)
      const g = generatePlan({ today: '2026-12-21', races: [], settings: r.settings, start: r.start, goal: r.goal })
      expect(g.workouts.length, q.id).toBeGreaterThan(0)
      expect(r.goal.endDate, q.id).toBe(goalEndDate('2026-12-21', q.weeks, 6))
    }
  })

  it('0.11.47 pemula: tanpa tes usaha penuh di minggu 1, tidak ada sesi > 5 km, target mengikuti VDOT rendah', () => {
    const zero = { ...FACTS, vdot: null, zoneBounds: null, start: { weeklyKm: 0, longestKm: 0, runsPerWeek: 0, ref: null, source: 'manual' as const } }
    for (const q of QUICK_PROGRAMS) {
      const r = quickProgram(q.id, '2026-12-21', zero)
      expect(r.goal.weekOneTest, q.id).toBe('none')
      const g = generatePlan({ today: '2026-12-21', races: [], settings: r.settings, start: r.start, goal: r.goal })
      const w1 = g.workouts.filter((w) => w.week === '2026-12-21' && w.kind !== 'strength')
      expect(Math.max(...w1.map((w) => w.distanceKm ?? 0)), q.id).toBeLessThanOrEqual(5)
      for (const w of g.workouts.filter((x) => /uji 5 km/.test(x.title))) expect(g.workouts.filter((x) => x.week === w.week && x.kind !== 'strength').reduce((s, x) => s + (x.distanceKm ?? 0), 0), q.id).toBeGreaterThan(17)
    }
    const slow = quickProgram('pace5k', '2026-12-21', { ...zero, vdot: { value: 22.5, confidence: 'low' } })
    expect(slow.goal.targetPaceSec!).toBeGreaterThan(420)
    const rev = coachReview({ today: '2026-12-21', goal: { ...slow.goal, weekOneTest: 'tt5k' }, settings: slow.settings, endDate: slow.goal.endDate, facts: zero })
    expect(rev.notes.find((n) => n.id === 'test-early')!.fix!.goal).toEqual({ weekOneTest: 'none' })
    expect(rev.notes.find((n) => n.id === 'pace-unknown')!.fix).toBeUndefined()
  })

  it('pace 5K dari VDOT; tanpa VDOT → patokan + uji 5 km minggu 1; aerobik tanpa zona → base + tes LTHR', () => {
    const r = quickProgram('pace5k', '2026-12-21', FACTS)
    expect(r.goal).toMatchObject({ kind: 'pace', distanceKm: 5, weekOneTest: 'none' })
    expect(r.goal.targetPaceSec!).toBeLessThan(370)
    const none = quickProgram('pace5k', '2026-12-21', { ...FACTS, vdot: null, zoneBounds: null })
    expect(none.goal).toMatchObject({ targetPaceSec: 480, weekOneTest: 'tt5k' })
    expect(quickProgram('aerobic', '2026-12-21', { ...FACTS, zoneBounds: null }).goal).toMatchObject({ kind: 'base', weekOneTest: 'lthr30' })
    expect(quickProgram('aerobic', '2026-12-21', FACTS).goal).toMatchObject({ kind: 'hr', targetHr: 144, intensity: 'hr' })
    expect(quickProgram('comeback', '2026-12-21', FACTS)).toMatchObject({ goal: { kind: 'base', conservative: true }, settings: { runDays: expect.any(Array) } })
    expect(quickProgram('comeback', '2026-12-21', FACTS).settings.runDays).toHaveLength(3)
    expect(quickProgram('fit40', '2026-12-21', FACTS).goal.masters).toBe(true)
    expect(quickProgram('fit40', '2026-12-21', FACTS).settings.recoveryEvery).toBe(3)
  })

  it('VO2max: uji 5 km di akhir, interval di tiap minggu berat, coach memberi catatan', () => {
    const r = quickProgram('vo2', '2026-12-21', FACTS)
    const input = { today: '2026-12-21', races: [], settings: r.settings, start: r.start, goal: r.goal }
    expect(planRaces(input)[0]).toMatchObject({ distanceKm: 5, goal: 'pb', date: r.goal.endDate })
    const { workouts } = generatePlan(input)
    const hardWeeks = new Set(workouts.filter((x) => x.kind === 'quality' && ['Tempo', 'Interval', 'Pace lomba'].includes(x.title)).map((x) => x.week))
    const intervalWeeks = new Set(workouts.filter((x) => x.title === 'Interval').map((x) => x.week))
    expect(hardWeeks.size).toBeGreaterThan(0)
    for (const wk of hardWeeks) if (workouts.some((x) => x.week === wk && x.phase === 'build')) expect(intervalWeeks.has(wk), wk).toBe(true)
    const review = coachReview({ today: '2026-12-21', goal: r.goal, settings: r.settings, endDate: r.goal.endDate, facts: FACTS })
    expect(review.notes.some((n) => n.id === 'vo2')).toBe(true)
    const low = coachReview({ today: '2026-12-21', goal: r.goal, settings: r.settings, endDate: r.goal.endDate, facts: { ...FACTS, start: { ...START, weeklyKm: 8 } } })
    expect(low.notes.find((n) => n.id === 'vo2-base')?.tone).toBe('warn')
  })
})
