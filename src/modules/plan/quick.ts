/**
 * 12C — program cepat sekali ketuk (untuk yang tidak mau isi asesmen). Semua angka dibaca diam-diam dari riwayat
 * (volume, VDOT, zona HR, cedera, PAR-Q, umur); coach tetap menampilkan peringatan sebelum disimpan.
 */
import type { PlanGoal, PlanSettings, PlanStart } from '../storage/types'
import { templatesForEquipment } from '../strength/templates'
import { defaultGoal, expectedGain, hrBands, paceForVdot, readyForTest, spreadRunDays, suggestRunDays, type CoachFacts } from './coach'
import { goalEndDate } from './generate'

export type QuickId = 'vo2' | 'pace5k' | 'aerobic' | 'comeback' | 'fit40' | 'tenk'

export interface QuickProgram {
  id: QuickId
  title: string
  hint: string
  weeks: number
}

export const QUICK_PROGRAMS: QuickProgram[] = [
  { id: 'vo2', title: 'Kejar VO2max', hint: '8 minggu · interval 1–2×/minggu · uji 5 km', weeks: 8 },
  { id: 'pace5k', title: 'Kejar pace 5K', hint: '10 minggu · target dari VDOT sekarang', weeks: 10 },
  { id: 'aerobic', title: 'Aerobik / HR rendah', hint: '10 minggu · lari santai di Z2', weeks: 10 },
  { id: 'comeback', title: 'Kembali lari / pemula', hint: '8 minggu · run-walk, 3 hari', weeks: 8 },
  { id: 'fit40', title: 'Jaga kebugaran 40+', hint: '12 minggu · 2 naik 1 turun, strength 2×', weeks: 12 },
  { id: 'tenk', title: 'Persiapan 10K', hint: '12 minggu · diakhiri uji 10 km', weeks: 12 },
]

/** Pace target (detik/km) dari VDOT sekarang + perkiraan kenaikan; tanpa VDOT pakai patokan pemula. */
function targetPace(facts: CoachFacts, km: number, weeks: number, masters: boolean, fallback: number): number {
  // 0.11.47: VDOT keyakinan rendah (dari lari santai) tetap lebih dekat ke kenyataan daripada patokan tetap
  const v = facts.vdot?.value ?? null
  if (v === null) return fallback
  return paceForVdot(v + expectedGain(weeks, 'some', masters) * 0.7, km)
}

export interface QuickResult {
  goal: PlanGoal
  settings: PlanSettings
  start: PlanStart
}

/** Susun tujuan + setelan dari template program cepat. */
export function quickProgram(id: QuickId, today: string, facts: CoachFacts): QuickResult {
  const q = QUICK_PROGRAMS.find((p) => p.id === id)!
  const longRunDay = 6
  const base = defaultGoal(today, facts, longRunDay)
  const masters = base.masters || id === 'fit40'
  const start = facts.start
  // 0.11.47: tes usaha penuh di minggu 1 hanya bila badan sudah terbiasa dengan jaraknya
  const ready = readyForTest(start)
  const needTest = ready && (!facts.vdot || facts.vdot.confidence === 'low')
  let goal: PlanGoal = { ...base, masters, endDate: goalEndDate(today, q.weeks, longRunDay), experience: start.runsPerWeek >= 4 ? 'regular' : start.runsPerWeek >= 2 ? 'some' : 'new' }
  let runDays = suggestRunDays(start.runsPerWeek)
  switch (id) {
    case 'vo2':
      goal = { ...goal, kind: 'vo2', distanceKm: 5, weekOneTest: needTest ? 'tt5k' : 'none' }
      runDays = Math.max(3, runDays)
      break
    case 'pace5k':
      goal = { ...goal, kind: 'pace', distanceKm: 5, targetPaceSec: targetPace(facts, 5, q.weeks, masters, 480), weekOneTest: needTest ? 'tt5k' : 'none' }
      break
    case 'tenk':
      goal = { ...goal, kind: 'pace', distanceKm: 10, targetPaceSec: targetPace(facts, 10, q.weeks, masters, 510), weekOneTest: needTest ? 'tt5k' : 'none' }
      runDays = Math.max(3, runDays)
      break
    case 'aerobic':
      goal = facts.zoneBounds
        ? { ...goal, kind: 'hr', targetHr: facts.zoneBounds[1] - 1, intensity: 'hr', hr: hrBands(facts.zoneBounds) }
        : { ...goal, kind: 'base', weekOneTest: ready ? 'lthr30' : 'none' }
      break
    case 'comeback':
      goal = { ...goal, kind: 'base', conservative: true, experience: 'new', checkpoints: false }
      runDays = 3
      break
    case 'fit40':
      goal = { ...goal, kind: 'base', masters: true }
      runDays = Math.min(4, Math.max(3, runDays))
      break
  }
  const settings: PlanSettings = {
    runDays: spreadRunDays(runDays, longRunDay),
    longRunDay,
    strengthPerWeek: 2,
    recoveryEvery: goal.masters ? 3 : 4,
    strengthTemplates: templatesForEquipment(goal.equipment),
  }
  return { goal, settings, start }
}
