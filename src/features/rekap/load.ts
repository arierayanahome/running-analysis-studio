/** Paket B: data rekap tahunan dari IndexedDB (semua dihitung di HP, hanya saat kartu dibuka). */
import { listCheckins } from '../../modules/checkin'
import { listCross } from '../../modules/cross'
import { predict } from '../../modules/insights'
import { EMPTY_PHYSIO, estimateVdot, PHYSIO_KEY, type PhysioSettings } from '../../modules/physio'
import { RACE_CALENDAR_KEY, validCalendar } from '../../modules/race'
import { raceRun } from '../../modules/rapor'
import { buildRekap, rekapYears, type Rekap, type RekapRaceIn, type RekapSegment } from '../../modules/rekap'
import { listShoes, shoeFor } from '../../modules/shoes'
import { getDb, getSetting } from '../../modules/storage'
import type { BestEffort } from '../../modules/streams/analyze'
import { analyzeStream } from '../../modules/streams/analyze'
import { listStrength } from '../../modules/strength'
import { runTypes } from '../home/runTypes'
import { getActivePlan } from '../../modules/plan'
import { DAY_MS as DAY } from '../../lib/dates'
import { allStreams } from '../../modules/streams/repo'


export interface RekapData {
  years: string[]
  rekap: Rekap
}

export async function loadRekap(year: string, today: string): Promise<RekapData> {
  const db = getDb()
  const [all, streams, plans, active, strength, cross, shoes, checkins, cal, physio] = await Promise.all([
    db.activities.toArray(),
    allStreams(db),
    db.trainingPlans.toArray(),
    getActivePlan(db),
    listStrength(db),
    listCross(db, `${year}-01-01`),
    listShoes(db),
    listCheckins(db, `${year}-01-01`),
    getSetting<unknown>(db, RACE_CALENDAR_KEY, []),
    getSetting<PhysioSettings>(db, PHYSIO_KEY, EMPTY_PHYSIO),
  ])
  const activities = all.filter((a) => a.date <= today)
  const runs = activities.filter((a) => (a.distanceKm ?? 0) > 0)
  const dateOf = new Map(activities.map((a) => [a.id, a.date]))
  const end = `${year}-12-31`
  const until = today < end ? today : end

  // GPS dianalisis sekali: rekor tahun ini + segmen untuk prediksi (6 minggu sebelum 1 Jan ikut)
  const from = Date.parse(`${year}-01-01T00:00:00Z`) - 42 * DAY
  const to = Date.parse(`${until}T23:59:59Z`) + DAY
  const best = new Map<string, BestEffort[]>()
  streams.forEach((s) => {
    if (s.startTime < from || s.startTime > to) return
    const b = analyzeStream(s).best
    if (b.length) best.set(s.activityId, b)
  })
  const segments: RekapSegment[] = [...best].flatMap(([id, bs]) => {
    const date = dateOf.get(id)
    return date ? bs.map((b) => ({ label: b.label, timeSec: b.timeSec, date })) : []
  })

  // kebugaran: akhir Januari vs sekarang (nilai awal hanya bila keyakinannya bukan rendah)
  const { types } = runTypes(activities, streams, active, Date.now())
  const plainTypes = new Map([...types].map(([k, v]) => [k, v.type]))
  const seg = new Map([...best].map(([id, bs]) => [id, bs.filter((b) => b.distM >= 3000)] as const).filter(([, bs]) => bs.length))
  const pin = { activities, types: plainTypes, segments: seg, maxHr: physio.maxHr ?? null }
  const startAt = `${year}-01-31` < until ? `${year}-01-31` : until
  const vS = estimateVdot({ ...pin, asOf: startAt })
  const vE = estimateVdot({ ...pin, asOf: until })
  const pS = predict({ ...pin, asOf: startAt, distanceKm: 5 })
  const pE = predict({ ...pin, asOf: until, distanceKm: 5 })

  // lomba: semua program (aktif & lama) + jadwal lomba, tanpa dobel
  const raceIn: { name: string; date: string; distanceKm: number; targetSec: number | null }[] = []
  const same = (a: { date: string; distanceKm: number }, b: { date: string; distanceKm: number }) => a.date === b.date && Math.abs(a.distanceKm - b.distanceKm) <= 0.5
  plans.flatMap((p) => p.races ?? []).forEach((r) => { if (!raceIn.some((x) => same(x, r))) raceIn.push({ name: r.name, date: r.date, distanceKm: r.distanceKm, targetSec: r.targetSec }) })
  ;(validCalendar(cal) ? cal : []).forEach((c) => { if (!raceIn.some((x) => same(x, c))) raceIn.push({ name: c.name, date: c.date, distanceKm: c.distanceKm, targetSec: c.targetSec ?? null }) })
  const races: RekapRaceIn[] = raceIn.map((r) => ({ ...r, timeSec: raceRun(r, runs) }))

  const shoeKm = new Map<string, number>()
  runs.filter((a) => a.date.startsWith(year) && a.date <= until).forEach((a) => {
    const s = shoeFor(a, shoes)
    if (s) shoeKm.set(s.name, (shoeKm.get(s.name) ?? 0) + (a.distanceKm ?? 0))
  })

  const rekap = buildRekap({
    year,
    today,
    runs,
    segments,
    races,
    fitness: {
      vdotStart: vS && vS.confidence !== 'low' && startAt < until ? vS.value : null,
      vdotEnd: vE && vE.confidence !== 'low' ? vE.value : null,
      vdotConfidence: vE && vE.confidence !== 'low' ? vE.confidence : null,
      p5Start: pS.confidence !== 'low' && startAt < until ? pS.timeSec : null,
      p5End: pE.confidence !== 'low' ? pE.timeSec : null,
      p5Confidence: pE.timeSec !== null && pE.confidence !== 'low' ? pE.confidence : null,
    },
    strength: strength.map((s) => ({ date: s.date, finished: s.finishedAt !== null })),
    cross: cross.map((c) => ({ date: c.date, durationSec: c.durationSec })),
    shoes: [...shoeKm].map(([name, km]) => ({ name, km })),
    checkins,
  })
  return { years: rekapYears(runs, today), rekap }
}
