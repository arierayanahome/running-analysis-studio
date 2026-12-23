import { describe, expect, it } from 'vitest'
import { doseText, exerciseById, EXERCISES, hasUpper, POSES, poseFor, summaryLine, TEMPLATES, templateById, templateForPlace, templatesForEquipment, templateSummary } from '.'
import { heatAdjusted, HEAT_PCT, validRacePlans } from '../race'

describe('12C ringkasan sesi strength', () => {
  it('Kaki & pinggul: menit, gerakan, total set, rentang repetisi', () => {
    const s = templateSummary(templateById('hip-leg')!)
    expect(s).toMatchObject({ minutes: 30, exercises: 5, sets: 13, reps: [6, 15] })
    expect(summaryLine(s)).toBe('Kaki & pinggul · ±30 menit · 5 gerakan · 13 set · 6–15 repetisi')
    expect(summaryLine(s, false)).toBe('±30 menit · 5 gerakan · 13 set · 6–15 repetisi')
  })
  it('dosis template menimpa dosis latihan; gerakan tahan → detik', () => {
    const s = templateSummary(templateById('beginner-bw')!)
    expect(s.items[0]!.dose.sets).toBe(2)
    const core = templateSummary({ id: 'x', name: 'Tahan', minutes: 5, description: '', items: [{ exerciseId: 'plank' }] })
    expect(core.reps).toBeNull()
    expect(summaryLine(core)).toMatch(/tahan 30–45 detik$/)
    expect(doseText(exerciseById('split-squat')!, { sets: 2, range: [8, 12], restSec: 60 })).toBe('2 × 8–12 rep per sisi')
  })
  it('perkiraan menit per gerakan masuk akal (1–15 menit)', () => {
    for (const t of TEMPLATES) for (const i of templateSummary(t).items) expect(i.minutes, `${t.id}/${i.exercise.id}`).toBeGreaterThanOrEqual(1)
    for (const t of TEMPLATES) for (const i of templateSummary(t).items) expect(i.minutes).toBeLessThanOrEqual(15)
  })
})

describe('12C badan atas, core lanjutan, full body', () => {
  it('template baru ada versi rumah & gym, semua latihannya ada', () => {
    for (const id of ['upper-push-home', 'upper-push-gym', 'upper-pull-home', 'upper-pull-gym', 'core-advanced', 'full-body-home', 'full-body-gym']) expect(templateById(id), id).toBeDefined()
    expect(EXERCISES.filter((e) => e.group === 'upper-push').length).toBeGreaterThanOrEqual(3)
    expect(EXERCISES.filter((e) => e.group === 'upper-pull').length).toBeGreaterThanOrEqual(3)
    // versi rumah tanpa alat gym (dumbel/barbel)
    for (const id of ['upper-push-home', 'upper-pull-home', 'full-body-home']) for (const it of templateById(id)!.items) expect(exerciseById(it.exerciseId)!.needs.some((n) => n === 'dumbbell' || n === 'barbell'), `${id}/${it.exerciseId}`).toBe(false)
  })
  it('tukar Rumah/Gym untuk badan atas & full body', () => {
    expect(templateForPlace('full-body-home', 'gym', { home: [] })).toBe('full-body-gym')
    expect(templateForPlace('full-body-gym', 'home', { home: [] })).toBe('full-body-home')
    expect(templateForPlace('upper-pull-gym', 'home', { home: ['band'] })).toBe('upper-pull-home')
  })
  it('opsi badan atas di program: full body masuk rotasi (bukan template badan atas terpisah)', () => {
    expect(templatesForEquipment({ home: [], gym: false })).toEqual(['beginner-bw', 'calf-foot'])
    const up = templatesForEquipment({ home: [], gym: false }, true)
    expect(up).toEqual(['beginner-bw', 'full-body-home', 'calf-foot'])
    expect(hasUpper(up)).toBe(true)
    expect(templatesForEquipment({ home: [], gym: true }, true)[1]).toBe('full-body-gym')
  })
})

describe('12C ilustrasi gerakan', () => {
  it('pose lengkap: semua sendi di dalam kanvas, 1–2 posisi + keterangan', () => {
    for (const [k, p] of Object.entries(POSES)) {
      expect(p.frames.length, k).toBeGreaterThanOrEqual(1)
      expect(p.caption.length, k).toBe(p.frames.length)
      for (const f of p.frames) for (const v of Object.values(f)) expect(v[0] >= 0 && v[0] <= 100 && v[1] >= 0 && v[1] <= 80, `${k} ${v}`).toBe(true)
    }
  })
  it('semua latihan di library punya ilustrasi; alat (bangku/kursi/dinding) di dalam kanvas', () => {
    expect(EXERCISES.filter((e) => !poseFor(e.id)).map((e) => e.id)).toEqual([])
    expect(poseFor('goblet-squat')).toBe('squat')
    expect(poseFor('copenhagen-plank')).toBe('copenhagen')
    for (const [k, p] of Object.entries(POSES)) for (const [x, y, w, h] of p.props ?? []) expect(x >= 0 && y >= 0 && x + w <= 100 && y + h <= 80, k).toBe(true)
  })
})

describe('12C+ gerakan dinding & paha depan', () => {
  it('wall sit, wall sit satu kaki lurus, sissy squat, soleus raise ada + template tanpa alat', () => {
    expect(exerciseById('wall-sit')).toMatchObject({ measure: 'seconds', unilateral: false, needs: [] })
    expect(exerciseById('single-leg-wall-sit')).toMatchObject({ measure: 'seconds', unilateral: true, needs: [] })
    expect(exerciseById('sissy-squat')).toMatchObject({ measure: 'reps', needs: [] })
    expect(exerciseById('bent-knee-calf-raise')?.name).toMatch(/^Soleus raise/)
    expect([poseFor('wall-sit'), poseFor('single-leg-wall-sit'), poseFor('sissy-squat'), poseFor('bent-knee-calf-raise')]).toEqual(['wallsit', 'wallsit1', 'sissy', 'soleus'])
    const t = templateById('quad-knee')!
    expect(t.items.every((i) => exerciseById(i.exerciseId)!.needs.length === 0)).toBe(true)
    expect(summaryLine(templateSummary(t), false)).toMatch(/5 gerakan/)
  })
})

describe('12C kelonggaran panas lomba', () => {
  it('waktu dilonggarkan sesuai suhu; setelan lama tanpa heat tetap valid', () => {
    expect(heatAdjusted(1800, 0)).toBe(1800)
    expect(heatAdjusted(1800, 2)).toBe(Math.round(1800 * (1 + HEAT_PCT[2])))
    expect(validRacePlans({ r: { strategy: 'even', checked: [], activityId: null } })).toBe(true)
    expect(validRacePlans({ r: { strategy: 'even', checked: [], activityId: null, heat: 3 } })).toBe(true)
    expect(validRacePlans({ r: { strategy: 'even', checked: [], activityId: null, heat: 9 } })).toBe(false)
  })
})

describe('12C dosis set dari program', () => {
  it('"Dosis: 2 set × 10" → semua gerakan 2 set, menit diskalakan; tanpa angka → apa adanya', async () => {
    const { planSets, withPlanSets } = await import('.')
    expect(planSets('Dosis: 2 set × 10, beban ringan — fokus teknik.')).toBe(2)
    expect(planSets('Minggu ringan: 2 set, beban ringan.')).toBe(2)
    expect(planSets('Latihan kekuatan.')).toBeNull()
    const t = templateById('hip-leg')!
    const two = withPlanSets(t, 'Dosis: 2 set × 10')
    expect(templateSummary(two).sets).toBe(10)
    expect(two.minutes).toBe(25)
    expect(two.id).toBe(t.id)
    expect(withPlanSets(t, null)).toBe(t)
  })
})

describe('program pencegahan (v0.10.51)', () => {
  it('semua merujuk latihan yang ada, punya area, durasi wajar, tidak masuk rotasi jadwal', async () => {
    const { PREVENTION_TEMPLATES, preventionFor } = await import('.')
    expect(PREVENTION_TEMPLATES.map((t) => t.id)).toEqual(['prevent-shin', 'prevent-ankle', 'prevent-knee', 'prevent-achilles'])
    for (const t of PREVENTION_TEMPLATES) {
      expect(t.prevent?.length, t.id).toBeGreaterThan(0)
      for (const it of t.items) expect(exerciseById(it.exerciseId), `${t.id}/${it.exerciseId}`).toBeDefined()
      expect(templateById(t.id)).toBe(t)
      const total = templateSummary(t).items.reduce((a, i) => a + i.minutes, 0)
      expect(total, t.id).toBeLessThanOrEqual(t.minutes + 10)
    }
    const all = [{ home: [], gym: false }, { home: ['dumbbell'], gym: false }, { home: ['band'], gym: true }] as const
    for (const eq of all) for (const id of [...templatesForEquipment(eq), ...templatesForEquipment(eq, true)]) expect(id.startsWith('prevent-')).toBe(false)
    expect(preventionFor('shin').map((t) => t.id)).toEqual(['prevent-shin'])
    expect(preventionFor('knee').map((t) => t.id)).toEqual(['prevent-knee'])
    expect(preventionFor('foot').map((t) => t.id)).toEqual(['prevent-ankle', 'prevent-achilles'])
    expect(preventionFor('achilles')[0]!.id).toBe('prevent-achilles')
    expect(preventionFor('other')).toEqual([])
    expect(preventionFor('lower-back')).toEqual([])
  })
})
