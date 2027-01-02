/** Kumpulkan data lokal → ringkasan angka untuk Tanya AI (lihat modules/coach/context). */
import { readPhysio } from '../physio/readPhysio'
import { localDate } from '../../modules/activities'
import { listCheckins, rhrCheckins } from '../../modules/checkin'
import { buildCoachContext, contextText, emptyDays, monthlyHistory, proposalEnd, runRef, runSuggestions, SPLIT_RUNS, suggestions, type ChatRun, type HistoryInput, type Suggestion, type TypeSource } from '../../modules/coach'
import { badmintonDates, listCross, readBadmintonPlan } from '../../modules/cross'
import { bestSegments, predict, raceTiles } from '../../modules/insights'
import { acwr, computeLoads, rpeByDate } from '../../modules/load'
import { streamCadence } from '../../modules/metronome'
import { EMPTY_PHYSIO, estimateHrVo2, estimateVdot, timeInZones, zoneContext } from '../../modules/physio'
import { effectiveAll, getActivePlan, isRestLike } from '../../modules/plan'
import { readinessSummary } from '../../modules/readiness'
import type { PlanWorkout, RunType } from '../../modules/storage/types'
import { getDb } from '../../modules/storage'
import { analyzeStream, type Split } from '../../modules/streams'
import { runTypes } from '../home/runTypes'
import { listStrength } from '../../modules/strength'
import { summarizeFitness } from '../../modules/training'
import { loadProgramStatus } from '../plan/programStatus'
import { loadSchedule } from './schedule'
import { allStreams } from '../../modules/streams/repo'

/** 0.11.34: seluruh riwayat (dipakai ringkasan bulanan & alat riwayat_latihan). */
export async function loadHistory(now = Date.now()): Promise<HistoryInput> {
  const db = getDb()
  const [activities, streams, active, checkins, strength, cross] = await Promise.all([db.activities.toArray(), allStreams(db), getActivePlan(db), db.checkins.toArray(), listStrength(db), listCross(db)])
  const cadence = new Map<string, number>()
  streams.forEach((s) => {
    const c = streamCadence(s)
    if (c !== null) cadence.set(s.activityId, c)
  })
  const types: ReadonlyMap<string, { type: RunType; source: TypeSource }> = runTypes(activities, streams, active, now).types
  return { today: localDate(now), activities, types, cadence, checkins, strength, cross }
}

/** Sesi lari efektif di satu tanggal (sama dengan "Rencana hari itu" di detail lari). */
const plannedOn = (ws: readonly PlanWorkout[], date: string) => effectiveAll(ws).filter((w) => w.date === date && w.kind !== 'strength' && !isRestLike(w))

/** 0.11.50: lari yang dibahas (dari #coach/run/<id>) + contoh pertanyaan. Lari tidak ditemukan → contoh umum. */
export async function loadAsk(today: string, runId: string | null): Promise<{ run: ChatRun | null; list: Suggestion[] }> {
  const db = getDb()
  const active = await getActivePlan(db)
  const a = runId ? await db.activities.get(runId) : undefined
  if (a) {
    const stream = (await db.activityStreams.where('activityId').equals(a.id).count()) > 0
    const run = runRef(a)
    return { run, list: runSuggestions(run, { hr: a.avgHr !== null, stream, planned: plannedOn(active?.workouts ?? [], a.date).length > 0 }) }
  }
  return { run: null, list: suggestions({ today, activities: await db.activities.toArray(), workouts: effectiveAll(active?.workouts ?? []).filter((w) => !isRestLike(w)), races: active?.plan.races ?? [] }) }
}

export async function loadCoachContext(now = Date.now(), withHistory = false, focusId: string | null = null): Promise<string> {
  const db = getDb()
  const today = localDate(now)
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 20 * 86_400_000).toISOString().slice(0, 10)
  const [activities, streams, active, strength, checkins, physio, journal, cross] = await Promise.all([
    db.activities.toArray(),
    allStreams(db),
    getActivePlan(db),
    listStrength(db),
    listCheckins(db, since),
    readPhysio(db),
    db.performanceJournal.toArray(),
    listCross(db),
  ])
  const streamById = new Map(streams.map((s) => [s.activityId, s]))
  const { types } = runTypes(activities, streams, active, now)
  const cadence = new Map<string, number>()
  streams.forEach((s) => {
    const c = streamCadence(s)
    if (c !== null) cadence.set(s.activityId, c)
  })
  const plainTypes = new Map([...types].map(([k, v]) => [k, v.type]))
  const zctx = zoneContext({ ...EMPTY_PHYSIO, ...physio }, activities, streams, (id) => plainTypes.get(id) ?? null, today, await rhrCheckins(db, today))
  const loads = computeLoads(activities, { zones: zctx.zones, maxHr: zctx.maxHr.value, streams: zctx.streamMap, types: plainTypes, rpeByDate: rpeByDate(journal, activities) })
  const firstRun = activities.reduce<string | null>((m, a) => (m === null || a.date < m ? a.date : m), null)
  const runs = activities.filter((a) => a.date <= today)
  const segments = bestSegments(streams, Date.parse(`${today}T00:00:00Z`) - 42 * 86_400_000)
  const races = (active?.plan.races ?? []).filter((r) => r.date >= today)
  const predictions = races.map((r) => ({ raceId: r.id, p: predict({ activities: runs, types: plainTypes, segments, asOf: today, distanceKm: r.distanceKm, maxHr: physio.maxHr, ageMax: physio.ageMax }) }))
  const nextPb = [...races].sort((a, b) => a.date.localeCompare(b.date)).find((r) => r.goal !== 'fun') ?? null
  const tiles = raceTiles({ activities: runs, types: plainTypes, segments, asOf: today, maxHr: physio.maxHr, ageMax: physio.ageMax }, nextPb)
  // split per km hanya untuk rekaman lari terbaru (lihat SPLIT_RUNS)
  const recentIds = runs
    .filter((a) => streamById.has(a.id))
    .sort((a, b) => b.startTime - a.startTime)
    .slice(0, SPLIT_RUNS)
  const splits = new Map<string, Split[]>()
  recentIds.forEach((a) => {
    try {
      const sp = analyzeStream(streamById.get(a.id)!).splits
      if (sp.length) splits.set(a.id, sp)
    } catch {
      /* rekaman rusak: lewati, AI tetap dapat ringkasan */
    }
  })
  // v0.10.55: angka fisiologis seperti kartu Profil fisiologis. Profil tubuh (umur/jenis kelamin) sengaja tidak dibaca (10U).
  const physioSet = { ...EMPTY_PHYSIO, ...physio }
  const vdot = estimateVdot({ activities: runs, types: plainTypes, segments, asOf: today, maxHr: physio.maxHr, ageMax: physio.ageMax })
  const hrFrom = new Date(Date.parse(`${today}T00:00:00Z`) - 42 * 86_400_000).toISOString().slice(0, 10)
  const hrRuns = runs.flatMap((a) => {
    const s = streamById.get(a.id)
    if (!s?.hr || a.date < hrFrom) return []
    try {
      return [{ activity: a, type: plainTypes.get(a.id) ?? null, an: analyzeStream(s) }]
    } catch {
      return []
    }
  })
  const hrVo2 = estimateHrVo2(hrRuns, zctx.maxHr, zctx.restHr.value, today)
  const program = await loadProgramStatus(today, true).catch(() => null)
  const history = withHistory ? monthlyHistory({ today, activities, types, cadence, checkins: await db.checkins.toArray(), strength, cross }) : null
  const fa = focusId ? activities.find((a) => a.id === focusId) : undefined
  const fs = fa && streamById.get(fa.id)
  let fSplits: Split[] = []
  try {
    if (fs) fSplits = analyzeStream(fs).splits
  } catch {
    /* rekaman rusak: cukup ringkasan */
  }
  const sched = await loadSchedule(today)
  const ctx = buildCoachContext({
    focus: fa ? { activity: fa, splits: fSplits, zoneSec: fs?.hr && zctx.zones ? (timeInZones(fs, zctx.zones, zctx.maxHr.value)?.sec ?? null) : null, planned: plannedOn(active?.workouts ?? [], fa.date) } : null,
    history,
    today,
    activities,
    types,
    cadence,
    fitness: summarizeFitness(activities, today),
    load: activities.length ? acwr(loads, firstRun, today) : null,
    readiness: readinessSummary(checkins, today),
    checkins,
    races,
    predictions,
    workouts: active?.workouts ?? [],
    doneIds: sched?.doneIds,
    emptyDays: sched ? emptyDays(sched.workouts, today, sched.plan.startDate) : [],
    strength,
    cross,
    badmintonPlanned: badmintonDates(await readBadmintonPlan(db), today, proposalEnd(today)),
    splits,
    tiles,
    physio: {
      vdot,
      hrVo2,
      zeppVo2: physioSet.zeppVo2,
      maxHr: zctx.maxHr,
      restHr: zctx.restHr,
      lthr: zctx.lthr,
      lthrSource: zctx.usedSource,
      zones: zctx.zones,
      zeppLt: physioSet.zeppLt,
    },
    program: program ? { goal: program.plan.goal ?? null, progress: program.progress, discipline: program.discipline } : null,
  })
  return contextText(ctx)
}
