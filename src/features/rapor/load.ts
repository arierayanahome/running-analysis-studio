/** 13B: data rapor bulanan dari IndexedDB (semua dihitung di HP). */
import { weekTargetFor } from '../../modules/widget'
import { listCheckins } from '../../modules/checkin'
import { listCross } from '../../modules/cross'
import { bestSegments, predict } from '../../modules/insights'
import { EMPTY_PHYSIO, estimateVdot, monthChange, PHYSIO_KEY, type PhysioSettings } from '../../modules/physio'
import { disciplineSummary, getActivePlan, matchWorkouts } from '../../modules/plan'
import { RACE_CALENDAR_KEY, validCalendar } from '../../modules/race'
import { buildRapor, monthEnd, type Rapor, type RaporRaceIn } from '../../modules/rapor'
import { listShoes, shoeFor } from '../../modules/shoes'
import { getDb, getSetting } from '../../modules/storage'
import { CHALLENGES_KEY, challengeProgress, challengeTitle, progressLine, validStore } from '../../modules/tantangan'
import { buildMonthly, shiftMonth } from '../../modules/streams'
import { listStrength } from '../../modules/strength'
import { runTypes } from '../home/runTypes'
import { challengeRuns } from '../tantangan/load'
import { DAY_MS as DAY } from '../../lib/dates'
import { allStreams } from '../../modules/streams/repo'


export interface RaporData {
  /** bulan pertama yang punya lari (untuk batas tombol bulan sebelumnya) */
  firstYm: string | null
  rapor: Rapor
}

export async function loadRapor(ym: string, today: string): Promise<RaporData> {
  const db = getDb()
  const [all, streams, active, strength, cross, shoes, checkins, cal, physio] = await Promise.all([
    db.activities.toArray(),
    allStreams(db),
    getActivePlan(db),
    listStrength(db),
    listCross(db, `${ym}-01`),
    listShoes(db),
    listCheckins(db, `${ym}-01`),
    getSetting<unknown>(db, RACE_CALENDAR_KEY, []),
    getSetting<PhysioSettings>(db, PHYSIO_KEY, EMPTY_PHYSIO),
  ])
  const end = monthEnd(ym)
  const until = today < end ? today : end
  const activities = all.filter((a) => a.date <= today)
  const runs = activities.filter((a) => (a.distanceKm ?? 0) > 0)
  const { types } = runTypes(activities, streams, active, Date.now())
  const plainTypes = new Map([...types].map(([k, v]) => [k, v.type]))
  const monthly = buildMonthly({ activities, types: plainTypes, ym, today, workouts: active?.workouts ?? null })

  // program: skor disiplin per minggu (hanya bila ada program aktif)
  let discipline = null
  if (active) {
    const planChecks = await listCheckins(db, active.plan.startDate)
    const matches = matchWorkouts(active.workouts, activities, strength)
    discipline = disciplineSummary({ workouts: active.workouts, activities, matches, checkins: planChecks, today }).weeks
  }

  // kebugaran: VDOT & prediksi 5K di hari sebelum bulan mulai vs akhir bulan (atau hari ini)
  const before = new Date(Date.parse(`${ym}-01T00:00:00Z`) - DAY).toISOString().slice(0, 10)
  const segments = bestSegments(streams, Date.parse(`${shiftMonth(ym, -1)}-01T00:00:00Z`) - 42 * DAY)
  const pin = { activities, types: plainTypes, segments, maxHr: physio.maxHr ?? null }
  const vS = estimateVdot({ ...pin, asOf: before })
  const vE = estimateVdot({ ...pin, asOf: until })
  const pS = predict({ ...pin, asOf: before, distanceKm: 5 })
  const pE = predict({ ...pin, asOf: until, distanceKm: 5 })

  // lomba: program + jadwal lomba (yang sama — tanggal sama, jarak ±0,5 km — sekali saja)
  const planRaces: RaporRaceIn[] = (active?.plan.races ?? []).map((r) => ({ name: r.name, date: r.date, distanceKm: r.distanceKm, targetSec: r.targetSec }))
  const calRaces: RaporRaceIn[] = (validCalendar(cal) ? cal : [])
    .filter((c) => !planRaces.some((p) => p.date === c.date && Math.abs(p.distanceKm - c.distanceKm) <= 0.5))
    .map((c) => ({ name: c.name, date: c.date, distanceKm: c.distanceKm, targetSec: c.targetSec ?? null }))

  // sepatu: km bulan ini per sepatu
  const shoeKm = new Map<string, number>()
  runs
    .filter((a) => a.date.slice(0, 7) === ym)
    .forEach((a) => {
      const s = shoeFor(a, shoes)
      if (s) shoeKm.set(s.name, (shoeKm.get(s.name) ?? 0) + (a.distanceKm ?? 0))
    })

  const rapor = buildRapor({
    ym,
    today,
    monthly,
    runs,
    discipline,
    races: [...planRaces, ...calRaces],
    strength: strength.map((s) => ({ date: s.date, finished: s.finishedAt !== null })),
    cross: cross.map((c) => ({ date: c.date, durationSec: c.durationSec })),
    shoes: [...shoeKm].map(([name, km]) => ({ name, km })),
    checkins,
    weekTarget: weekTargetFor(active?.plan.settings.runDays, runs, today),
    fitness: {
      // nilai awal hanya bila keyakinannya sendiri bukan rendah
      vdotStart: vS && vS.confidence !== 'low' ? vS.value : null,
      vdotEnd: vE?.value ?? null,
      vdotConfidence: vE?.confidence ?? null,
      p5Start: pS.confidence !== 'low' ? pS.timeSec : null,
      p5End: pE.timeSec,
      p5Confidence: pE.timeSec !== null ? pE.confidence : null,
    },
  })
  const store = await getSetting<unknown>(db, CHALLENGES_KEY, {})
  const chs = validStore(store) ? (store[ym] ?? []) : []
  if (chs.length) {
    const px = { ym, today, runs: challengeRuns(all, active?.workouts ?? null, strength, today), strength: strength.map((s) => ({ date: s.date, finished: s.finishedAt !== null })) }
    rapor.challenges = chs.map((c) => {
      const p = challengeProgress(c, px)
      return { title: challengeTitle(c), status: p.done ? 'Tercapai' : p.closed ? 'Belum' : 'Berjalan', line: progressLine(c, p) }
    })
  }
  rapor.watch = monthChange(physio.watchLog ?? [], ym)
  const firstYm = runs.reduce<string | null>((m, a) => (m === null || a.date < m ? a.date : m), null)?.slice(0, 7) ?? null
  return { firstYm, rapor }
}
