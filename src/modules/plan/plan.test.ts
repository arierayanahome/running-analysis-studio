import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newId, StudioDB } from '../storage/db'
import type { Activity, PlanRace, PlanStart, PlanWorkout, StrengthSession, TrainingPlan } from '../storage/types'
import {
  finishRange,
  addDays,
  assessPlan,
  createPlan,
  dayOfWeek,
  DEFAULT_SETTINGS,
  deletePlan,
  distClass,
  effectiveStatus,
  evaluateHold,
  generatePlan,
  getActivePlan,
  matchWorkouts,
  pacesFrom,
  parseDuration,
  formatDuration,
  formatPaceRange,
  pickQualityDays,
  rebuildPlan,
  riegel,
  runKm,
  startFromFitness,
  weekSummaries,
  type PlanInput,
} from '.'
import { summarizeFitness } from '../training/fitness'

const START: PlanStart = { weeklyKm: 20, longestKm: 10, runsPerWeek: 3, ref: { distanceKm: 10, timeSec: 3600, date: '2026-12-01' }, source: 'manual' }
const RACES: PlanRace[] = [
  { id: 'a', name: '10K April', date: '2027-04-04', distanceKm: 10, targetSec: 3300 },
  { id: 'b', name: 'Juni', date: '2027-06-12', distanceKm: 21.1, targetSec: null },
  { id: 'c', name: 'Oktober', date: '2027-10-10', distanceKm: 21.1, targetSec: null },
  { id: 'd', name: 'Desember', date: '2027-12-05', distanceKm: 10, targetSec: null },
]
const INPUT: PlanInput = { today: '2026-12-16', races: RACES, settings: DEFAULT_SETTINGS, start: START }

const act = (date: string, km: number): Activity => ({
  id: newId(),
  source: 'strava',
  dedupeKey: `strava:${date}:${km}`,
  name: 'Lari',
  sport: 'run',
  sportRaw: 'Run',
  startTime: Date.parse(`${date}T06:00:00Z`),
  date,
  distanceKm: km,
  movingSec: km * 360,
  elapsedSec: km * 370,
  elevationGainM: null,
  avgHr: null,
  maxHr: null,
  importedAt: 1,
})

describe('dasar', () => {
  it('kelas jarak, Riegel, pace', () => {
    expect([5, 10, 21.1, 42.2].map(distClass)).toEqual(['5K', '10K', 'HM', 'FM'])
    expect(riegel(3600, 10, 10)).toBe(3600)
    expect(riegel(1500, 5, 10)).toBeGreaterThan(3000)
    const p = pacesFrom(START.ref)!
    expect(p.p10).toBe(360)
    expect(p.easy[0]).toBeGreaterThan(p.tempo[1])
    expect(p.interval[1]).toBeLessThanOrEqual(p.p10)
    expect(pacesFrom(null)).toBeNull()
    expect(dayOfWeek('2026-12-14')).toBe(0)
    expect(dayOfWeek('2026-12-20')).toBe(6)
  })
  it('parse & format durasi', () => {
    expect(parseDuration('55:00')).toBe(3300)
    expect(parseDuration('1:52:30')).toBe(6750)
    expect(parseDuration('50')).toBe(3000)
    expect(parseDuration('5:75')).toBeNull()
    expect(parseDuration('abc')).toBeNull()
    expect(parseDuration('')).toBeNull()
    expect(formatDuration(6750)).toBe('1:52:30')
    expect(formatPaceRange([330, 350])).toBe('5:30–5:50 /km')
  })
  it('hari sesi berat tidak bersebelahan dengan long run maupun satu sama lain', () => {
    const q = pickQualityDays([1, 3, 5, 6], 6, 2)
    expect(q).toEqual([1, 3])
    expect(pickQualityDays([0, 5, 6], 6, 2)).toEqual([])
  })
})

describe('generator', () => {
  const g = generatePlan(INPUT)
  const ws = g.workouts

  it('tidak ada workout sebelum hari ini; setiap lomba punya hari lomba', () => {
    expect(ws.every((w) => w.date >= INPUT.today)).toBe(true)
    for (const r of RACES) expect(ws.find((w) => w.kind === 'race' && w.date === r.date)?.distanceKm).toBe(r.distanceKm)
    expect(ws.at(-1)!.date).toBe('2027-12-05')
  })

  it('tidak ada lari setelah lomba di minggu yang sama & ≥ 2 hari pemulihan setelah lomba', () => {
    for (const r of RACES) {
      const after = ws.filter((w) => w.kind !== 'strength' && w.date > r.date && w.date <= addDays(r.date, 2))
      expect(after, r.name).toEqual([])
    }
  })

  it('kenaikan volume mingguan dibatasi max(10%, 3 km)', () => {
    const fr = g.frames.filter((f) => f.phase !== 'recovery' && f.phase !== 'taper' && f.phase !== 'race')
    for (let i = 1; i < fr.length; i++) {
      const prev = fr[i - 1]!
      if (prev.easyWeek || addDays(prev.week, 7) !== fr[i]!.week) continue
      expect(fr[i]!.volKm, fr[i]!.week).toBeLessThanOrEqual(prev.volKm + Math.max(prev.volKm * 0.1, 3) + 0.2)
    }
  })

  it('long run dibatasi per jarak & naik ≤ 2 km/minggu', () => {
    const longs = ws.filter((w) => w.kind === 'long')
    expect(Math.max(...longs.map((w) => w.distanceKm!))).toBeLessThanOrEqual(19)
    const before10k = longs.filter((w) => w.date < '2027-04-04')
    // dibanding long run tertinggi sebelumnya (minggu ringan di antaranya boleh lebih pendek)
    for (let i = 1; i < before10k.length; i++) expect(before10k[i]!.distanceKm!).toBeLessThanOrEqual(Math.max(...before10k.slice(0, i).map((w) => w.distanceKm!)) + 2.5)
    expect(Math.max(...before10k.map((w) => w.distanceKm!))).toBeLessThanOrEqual(16)
  })

  it('ada minggu ringan & sesi berat tidak bersebelahan dengan long run', () => {
    expect(g.frames.some((f) => f.easyWeek)).toBe(true)
    for (const q of ws.filter((w) => w.kind === 'quality')) {
      const long = ws.find((w) => w.kind === 'long' && w.week === q.week)
      if (long) expect(Math.abs(dayOfWeek(long.date) - dayOfWeek(q.date))).toBeGreaterThan(1)
    }
  })

  it('strength tidak di hari/sehari sebelum long run atau lomba, dan tidak di 3 hari menjelang lomba', () => {
    const strength = ws.filter((w) => w.kind === 'strength')
    expect(strength.length).toBeGreaterThan(20)
    for (const s of strength) {
      const heavy = ws.filter((w) => (w.kind === 'long' || w.kind === 'race') && (w.date === s.date || w.date === addDays(s.date, 1)))
      expect(heavy, s.date).toEqual([])
      for (const r of RACES) expect(s.date < r.date && s.date >= addDays(r.date, -3), `${s.date} vs ${r.date}`).toBe(false)
    }
    expect(new Set(strength.map((s) => s.strengthTemplateId))).toEqual(new Set(['barbell', 'hip-leg', 'calf-foot', 'core']))
  })

  it('tanpa acuan → pace null (panduan effort saja)', () => {
    const g2 = generatePlan({ ...INPUT, start: { ...START, ref: null } })
    expect(g2.workouts.filter((w) => ['easy', 'long', 'strides'].includes(w.kind) || /Tempo|Interval/.test(w.title)).every((w) => w.paceSec === null)).toBe(true)
    // lomba dengan target tetap punya pace (dari target), begitu juga sesi pace lomba
    expect(g2.workouts.find((w) => w.date === '2027-04-04')!.paceSec).not.toBeNull()
  })

  it('volume awal 0 tetap menghasilkan program kecil', () => {
    const g3 = generatePlan({ ...INPUT, start: { weeklyKm: 0, longestKm: 0, runsPerWeek: 0, ref: null, source: 'manual' }, races: [RACES[0]!] })
    const first = g3.workouts.filter((w) => w.week === g3.frames[1]!.week)
    expect(runKm(first)).toBeLessThan(20)
  })

  it('lomba di masa lalu diabaikan', () => {
    const g4 = generatePlan({ ...INPUT, races: [{ ...RACES[0]!, date: '2026-11-01' }] })
    expect(g4.workouts).toEqual([])
  })
})

describe('cek realistis', () => {
  it('target ambisius → saran kisaran; tanpa acuan → tidak bisa dicek; waktu pendek', () => {
    const g = generatePlan(INPUT)
    const a = assessPlan(INPUT, g.workouts)
    const r0 = a.races[0]!
    expect(r0.predictedSec).toBe(3600)
    expect(r0.verdict).toBe('ambitious') // 3300 vs 3600 = 8,3% > ambang 8% (persiapan < 16 minggu)
    expect(a.peakWeekKm).toBeGreaterThan(30)

    const amb = assessPlan({ ...INPUT, races: [{ ...RACES[0]!, targetSec: 3000 }] }, g.workouts)
    expect(amb.races[0]!.verdict).toBe('ambitious')
    expect(amb.races[0]!.suggested![1]).toBe(3600)

    const none = assessPlan({ ...INPUT, start: { ...START, ref: null } }, g.workouts)
    expect(none.races[0]!.verdict).toBe('unknown')
    expect(none.warnings.join(' ')).toMatch(/acuan/)

    const short = assessPlan({ ...INPUT, races: [{ ...RACES[0]!, date: '2027-01-10' }] }, [])
    expect(short.races[0]!.verdict).toBe('short')
  })
})

describe('pelacakan', () => {
  const g = generatePlan(INPUT)
  const planId = 'p1'
  const ws: PlanWorkout[] = g.workouts.map((w, i) => ({ ...w, id: `w${i}`, planId, status: 'planned' }))

  it('cocokkan lari & strength di tanggal yang sama', () => {
    const run = ws.find((w) => w.kind === 'long')!
    const str = ws.find((w) => w.kind === 'strength')!
    const s: StrengthSession = { id: 's', date: str.date, startedAt: 1, finishedAt: 2, templateId: 'core', name: 'Core', entries: [], rpe: 6, notes: '' }
    const m = matchWorkouts(ws, [act(run.date, 9.4)], [s, { ...s, id: 's2', finishedAt: null, date: '2026-12-31' }])
    expect(m.get(run.id)).toMatchObject({ by: 'activity', km: 9.4 })
    expect(m.get(str.id)?.by).toBe('strength')
    expect(effectiveStatus(run, m.get(run.id), '2030-01-01')).toBe('done')
    const other = ws.find((w) => w.kind === 'easy' && !m.has(w.id))!
    expect(effectiveStatus(other, undefined, '2030-01-01')).toBe('missed')
    expect(effectiveStatus({ ...other, status: 'skipped' }, undefined, '2030-01-01')).toBe('skipped')
    expect(effectiveStatus(other, undefined, '2020-01-01')).toBe('planned')
  })

  const plan: TrainingPlan = { id: planId, status: 'active', createdAt: 1, updatedAt: 1, startDate: INPUT.today, races: RACES, settings: DEFAULT_SETTINGS, start: START, evaluatedWeeks: [], holds: [] }
  // minggu build dengan volume naik dari minggu sebelumnya
  const buildWeeks = g.frames.filter((f, i) => i > 1 && !f.easyWeek && f.phase !== 'race' && f.phase !== 'recovery' && f.phase !== 'taper' && !g.frames[i - 1]!.easyWeek && f.volKm > g.frames[i - 1]!.volKm)
  const target = buildWeeks[2]!.week
  const prevWeek = addDays(target, -7)

  it('minggu lalu < 60% → volume minggu ini ditahan, alasan dicatat, sekali per minggu', () => {
    const prevRuns = ws.filter((w) => w.week === prevWeek && w.kind !== 'strength')
    const acts = [act(prevRuns[0]!.date, 3)]
    const r = evaluateHold(plan, ws, acts, [], target)!
    expect(r.changed.length).toBeGreaterThan(0)
    expect(r.plan.holds[0]!.week).toBe(target)
    expect(r.plan.holds[0]!.reason).toMatch(/tidak dikejar/)
    const after = ws.map((w) => r.changed.find((c) => c.id === w.id) ?? w)
    expect(runKm(after.filter((w) => w.week === target))).toBeLessThanOrEqual(runKm(ws.filter((w) => w.week === prevWeek)) + 3.5)
    expect(evaluateHold(r.plan, after, acts, [], target)).toBeNull()
  })

  it('minggu lalu lengkap → tidak ada penahanan', () => {
    const acts = ws.filter((w) => w.week === prevWeek && w.kind !== 'strength').map((w) => act(w.date, w.distanceKm!))
    const r = evaluateHold(plan, ws, acts, [], target)!
    expect(r.changed).toEqual([])
    expect(r.plan.holds).toEqual([])
    expect(r.plan.evaluatedWeeks).toContain(target)
  })

  it('tanpa data minggu lalu (Strava belum diperbarui) → tidak ditahan; tanda manual dihitung', () => {
    const r = evaluateHold(plan, ws, [act('2026-12-01', 5)], [], target)!
    expect(r.changed).toEqual([])
    const marked = ws.map((w) => (w.week === prevWeek && w.kind !== 'strength' ? { ...w, status: 'done' as const } : w))
    expect(evaluateHold(plan, marked, [], [], target)!.changed).toEqual([])
    const skipped = ws.map((w) => (w.week === prevWeek && w.kind !== 'strength' ? { ...w, status: 'skipped' as const } : w))
    expect(evaluateHold(plan, skipped, [], [], target)!.changed.length).toBeGreaterThan(0)
  })

  it('minggu pertama yang belum penuh tidak dievaluasi', () => {
    const r = evaluateHold(plan, ws, [], [], addDays(g.frames[1]!.week, 1))!
    expect(r.changed).toEqual([])
  })

  it('ringkasan mingguan', () => {
    const acts = [act(ws[0]!.date, 5)]
    const sums = weekSummaries(ws, acts, matchWorkouts(ws, acts, []), '2027-01-01')
    expect(sums[0]!.actualKm).toBe(5)
    expect(sums[0]!.compliance).not.toBeNull()
    expect(sums.at(-1)!.compliance).toBeNull()
  })
})

describe('titik awal dari Strava', () => {
  it('acuan = lari tercepat setara 10K; tanpa riwayat → manual 0', () => {
    expect(startFromFitness(null)).toMatchObject({ weeklyKm: 0, ref: null, source: 'manual' })
    const acts = [act('2026-12-01', 5), act('2026-12-05', 10), act('2026-12-08', 8), act('2026-12-12', 6)]
    acts[0]!.movingSec = 1500 // 5K 25:00 → setara 10K lebih cepat dari 10K 60:00
    const s = startFromFitness(summarizeFitness(acts, '2026-12-16'))
    expect(s.source).toBe('strava')
    expect(s.ref?.distanceKm).toBe(5)
    expect(s.longestKm).toBe(10)
  })

  it('0.11.47 semua lari santai → tanpa acuan pace (program memakai effort)', () => {
    const acts = ['2026-11-20', '2026-11-27', '2026-12-04', '2026-12-08', '2026-12-12'].map((x) => act(x, 5))
    acts.forEach((a) => (a.movingSec = 2400))
    expect(startFromFitness(summarizeFitness(acts, '2026-12-16'))).toMatchObject({ ref: null, source: 'strava' })
  })
})

describe('repo', () => {
  let db: StudioDB
  beforeEach(() => {
    db = new StudioDB(`plan-${newId()}`)
  })
  afterEach(async () => {
    db.close()
    await db.delete()
  })

  it('buat, ubah status, susun ulang (masa lalu tetap), hapus', async () => {
    const plan = await createPlan(db, INPUT, { newId, now: 1 })
    let got = (await getActivePlan(db))!
    expect(got.plan.id).toBe(plan.id)
    const n = got.workouts.length
    expect(n).toBeGreaterThan(100)
    const first = got.workouts[0]!
    await db.planWorkouts.update(first.id, { status: 'done' })

    // satu program aktif: membuat baru menggantikan yang lama
    await rebuildPlan(db, got.plan, { ...INPUT, today: addDays(first.date, 1), settings: { ...DEFAULT_SETTINGS, strengthPerWeek: 0 } }, { newId, now: 2, week: '2026-12-14' })
    got = (await getActivePlan(db))!
    expect(got.workouts.find((w) => w.id === first.id)?.status).toBe('done')
    expect(got.workouts.filter((w) => w.date > first.date && w.kind === 'strength')).toEqual([])
    expect(got.plan.settings.strengthPerWeek).toBe(0)
    expect(got.plan.evaluatedWeeks).toContain('2026-12-14')

    await createPlan(db, INPUT, { newId, now: 3 })
    expect(await db.trainingPlans.count()).toBe(1)
    const cur = (await getActivePlan(db))!
    await deletePlan(db, cur.plan.id)
    expect(await getActivePlan(db)).toBeNull()
    expect(await db.planWorkouts.count()).toBe(0)
  })
})

describe('perkiraan waktu selesai latihan (10I)', () => {
  it('jarak × rentang pace, dibulatkan ke menit; tanpa pace/jarak → null', () => {
    expect(finishRange({ paceSec: [420, 390], distanceKm: 5 })).toBe('±33–35 menit')
    expect(finishRange({ paceSec: [360, 360], distanceKm: 10 })).toBe('±60 menit')
    expect(finishRange({ paceSec: null, distanceKm: 5 })).toBeNull()
    expect(finishRange({ paceSec: [400, 420], distanceKm: null })).toBeNull()
  })
})
