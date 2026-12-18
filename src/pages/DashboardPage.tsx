import { useCallback, useState } from 'react'
import { navigate, useRoute } from '../app/router'
import { CheckinSheet } from '../features/checkin/CheckinSheet'
import { DaySheet } from '../features/home/DaySheet'
import { DotCalendarCard, HomeHeader, RaceTilesCard, ReadinessCard } from '../features/home/HomeTop'
import { dayIntensities, runTotals } from '../modules/calendar'
import { listCross } from '../modules/cross'
import { greeting, PROFILE_NAME_KEY } from '../modules/profile'
import { readinessSummary } from '../modules/readiness'
import { LAST_BACKUP_KEY } from '../modules/backup'
import { listCheckins, painKey } from '../modules/checkin'
import { checkupDue, checkupInsight, injuryDay, injuryInsights, injuryName, injurySuggestions, isActive, listCheckups, listInjuries, listParq, parqDue, parqInsight } from '../modules/health'
import { listShoes } from '../modules/shoes'
import { FitnessCard, InjuryChip, MonthCard, MonthlyVolumeCard, RaceChip, RaceDoneChip, StartCard, StrengthCard, WeekCard } from '../features/home/HomeCards'
import { PredictionCard } from '../features/home/PredictionCard'
import { TodayCard } from '../features/plan/TodayCard'
import { formatDate } from '../lib/format'
import { localDate } from '../modules/activities'
import { EMPTY_PHYSIO, lastFourWeeksMix, mixInsight, PHYSIO_KEY, weekMix, zoneContext, type PhysioSettings } from '../modules/physio'
import { acwr, computeLoads, loadInsight, rpeByDate, weekLoad } from '../modules/load'
import { bestSegments, buildHome, buildWeekly, lastWeekOf, showWeeklyOnHome } from '../modules/insights'
import { getActivePlan, pacesFrom } from '../modules/plan'
import { useOnlineStatus } from '../modules/pwa/useOnlineStatus'
import { getDb, getSetting, setSetting, useLiveQuery } from '../modules/storage'
import { WeeklyCard } from '../features/home/WeeklySummary'
import { RecoveryCard } from '../features/recovery/RecoveryCard'
import { currentRecovery, hardInWindow, postRaceDays, recoveryInsights, returnReadiness, showRecovery } from '../modules/recovery'
import type { RunType } from '../modules/storage/types'
import { classifyRun, paceReference, type TypeSource } from '../modules/streams'
import { listStrength } from '../modules/strength'
import { monthlyVolume, summarizeFitness } from '../modules/training'

/** Setelan: Senin minggu yang ringkasannya sudah ditutup di Beranda. */
const WEEKLY_DISMISSED_KEY = 'weeklyDismissed'

async function load(today: string) {
  const db = getDb()
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 13 * 86_400_000).toISOString().slice(0, 10)
  const [activities, streams, active, strength, checkins, lastBackupAt, otherData, shoes, weeklyDismissed, physio, journal, cross, profileName, checkups, parq, injuries] = await Promise.all([
    db.activities.toArray(),
    db.activityStreams.toArray(),
    getActivePlan(db),
    listStrength(db),
    listCheckins(db, since),
    getSetting<number | null>(db, LAST_BACKUP_KEY, null),
    Promise.all([db.sessions.count(), db.performanceJournal.count()]).then(([a, b]) => a + b > 0),
    listShoes(db),
    getSetting<string | null>(db, WEEKLY_DISMISSED_KEY, null),
    getSetting<PhysioSettings>(db, PHYSIO_KEY, EMPTY_PHYSIO),
    db.performanceJournal.toArray(),
    listCross(db),
    getSetting<string | null>(db, PROFILE_NAME_KEY, null),
    listCheckups(db),
    listParq(db),
    listInjuries(db),
  ])
  const ref = paceReference(active ? pacesFrom(active.plan.start.ref) : null, activities, Date.now())
  const byId = new Map(activities.map((a) => [a.id, a]))
  const types = new Map<string, { type: RunType; source: TypeSource }>()
  let pending = 0
  activities.forEach((a) => a.runType && types.set(a.id, { type: a.runType.type, source: 'confirmed' }))
  streams.forEach((s) => {
    const a = byId.get(s.activityId)
    if (!a || a.runType) return
    pending++
    types.set(a.id, { type: classifyRun(s, ref).type, source: 'suggested' })
  })
  const plan = active ? { races: active.plan.races, settings: active.plan.settings, workouts: active.workouts } : null
  const segments = bestSegments(streams, Date.parse(`${today}T00:00:00Z`) - 42 * 86_400_000)
  const lastBackupDate = lastBackupAt ? localDate(lastBackupAt) : null
  const zctx = zoneContext({ ...EMPTY_PHYSIO, ...physio }, activities, streams, (id) => types.get(id)?.type ?? null, today)
  const hrLow = mixInsight(lastFourWeeksMix(zctx, activities, today), zctx.reliable)
  const plainTypes = new Map([...types].map(([k, v]) => [k, v.type]))
  const loads = computeLoads(activities, { zones: zctx.zones, maxHr: zctx.maxHr.value, streams: zctx.streamMap, types: plainTypes, rpeByDate: rpeByDate(journal, activities) })
  const firstRun = activities.reduce<string | null>((m, a) => (m === null || a.date < m ? a.date : m), null)
  const raceNext = active?.plan.races.filter((r) => r.date >= today && r.goal !== 'fun').sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
  const loadIns = loadInsight(acwr(loads, firstRun, today), raceNext ? Math.round((Date.parse(`${raceNext.date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) : null)
  const rec = active ? currentRecovery(active.plan.races, today) : null
  const readiness = rec ? returnReadiness(rec, checkins, activities, today) : null
  const recIns = rec ? recoveryInsights(rec, postRaceDays(rec.race.date, checkins, today), hardInWindow(rec, active!.workouts, today)) : []
  const recovery = rec && readiness && showRecovery(rec, readiness.ready) ? { r: rec, readiness } : null
  const suggestions = injurySuggestions(checkins, injuries, today)
  const extra = [hrLow, loadIns, ...recIns, ...injuryInsights(injuries, suggestions, today), activities.length ? checkupInsight(checkupDue(checkups, today)) : null, activities.length || parq.length ? parqInsight(parqDue(parq, today)) : null].filter((x): x is NonNullable<typeof x> => x !== null)
  const home0 = buildHome({ today, activities, types, pending, strength, plan, segments, checkins, lastBackupDate, hasOtherData: otherData || strength.length > 0, shoes, extra })
  // ajakan catat cedera menggantikan insight nyeri untuk area+sisi yang sama (nasihatnya sama, tidak dobel)
  const dupPain = new Set(suggestions.map((g) => `pain-${painKey(g)}`))
  const home = { ...home0, insights: home0.insights.filter((i) => !dupPain.has(i.id)) }
  const lastWeek = lastWeekOf(today)
  const weekly =
    showWeeklyOnHome(today) && weeklyDismissed !== lastWeek && activities.some((a) => a.date < today)
      ? buildWeekly({ week: lastWeek, today, activities, types, strength, plan: active ? { settings: active.plan.settings, workouts: active.workouts, holds: active.plan.holds } : null, checkins, shoes })
      : null
  const weeklyMix = weekly ? weekMix(zctx, activities, lastWeek) : null
  const weeklyLoad = weekly ? weekLoad(loads, lastWeek, firstRun) : null
  const nextRace = active?.plan.races.filter((r) => r.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
  const raceDone = active?.plan.races.filter((r) => r.date < today && r.date >= new Date(Date.parse(`${today}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10)).sort((a, b) => b.date.localeCompare(a.date))[0] ?? null
  const lastStrength = strength.filter((s) => s.finishedAt !== null).sort((a, b) => b.date.localeCompare(a.date))[0] ?? null
  const intensity = dayIntensities({ activities, types, zones: zctx.zones, maxHr: zctx.maxHr.value, reliable: zctx.reliable, streams: zctx.streamMap, loads, today })
  const calendar = { activities, strength, cross, workouts: active?.workouts ?? [], intensity }
  return { greeting: greeting(profileName), totals: runTotals(activities.filter((a) => a.date <= today)), readiness: readinessSummary(checkins, today), calendar, home, fitness: summarizeFitness(activities, today), monthly: monthlyVolume(activities, today), lastStrength, hasRuns: activities.length > 0, hasPlan: !!active, hasTarget: !!nextRace?.targetSec, checkinToday: checkins.find((c) => c.date === today) ?? null, weekly, weeklyMix, weeklyLoad, raceDone, recovery, activeInjuries: injuries.filter(isActive).map((i) => ({ id: i.id, name: injuryName(i), day: injuryDay(i, today) })) }
}

/** Beranda (9A): layar pertama ringkas untuk tangkapan layar; insight di popup 💡, check-in di ikon 🫀. Teknik lari video ada di tab Video. */
export default function DashboardPage() {
  const online = useOnlineStatus()
  const [today] = useState(() => localDate(Date.now()))
  const q = useLiveQuery(() => load(today), [today])
  const d = q.status === 'ready' ? q.data : null
  // #dashboard/checkin membuka form check-in; #dashboard/badminton membuka detail hari ini (catat badminton)
  const { params } = useRoute()
  const [sheet, setSheet] = useState(false)
  const [day, setDay] = useState<string | null>(null)
  const open = sheet || params[0] === 'checkin'
  const dayOpen = day ?? (params[0] === 'badminton' ? today : null)
  const close = useCallback(() => {
    setSheet(false)
    if (window.location.hash.startsWith('#dashboard/checkin')) navigate('dashboard')
  }, [])
  const closeDay = useCallback(() => {
    setDay(null)
    if (window.location.hash.startsWith('#dashboard/badminton')) navigate('dashboard')
  }, [])

  return (
    <div className="space-y-2.5">
      {d ? (
        <HomeHeader greeting={d.greeting} totals={d.totals} online={online} checkedIn={!!d.checkinToday} insights={d.home.insights} hasRuns={d.hasRuns} onCheckin={() => setSheet(true)} />
      ) : (
        <div className="h-[52px] pt-3" aria-busy="true" />
      )}

      {q.status === 'error' && (
        <p role="alert" className="rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad">
          Gagal membaca database lokal: {q.error.message}
        </p>
      )}

      {d && (
        <>
          {/* Layar pertama (±1 tangkapan layar): lomba → prediksi → kesiapan → kalender → latihan hari ini → minggu ini */}
          {!d.hasRuns && !d.hasPlan && <StartCard />}
          {d.recovery ? <RecoveryCard r={d.recovery.r} readiness={d.recovery.readiness} checkedInToday={!!d.checkinToday} onCheckin={() => setSheet(true)} /> : d.raceDone && <RaceDoneChip race={d.raceDone} />}
          {d.activeInjuries.length > 0 && <InjuryChip injuries={d.activeInjuries} />}
          {d.home.race && <RaceChip race={d.home.race} />}
          {d.hasRuns && <RaceTilesCard tiles={d.home.tiles} />}
          <ReadinessCard r={d.readiness} onOpen={() => setSheet(true)} />
          <DotCalendarCard input={d.calendar} today={today} onDay={setDay} />
          <TodayCard />
          {(d.hasRuns || d.hasPlan) && <WeekCard home={d.home} fitness={d.fitness} hasPlan={d.hasPlan} />}
          {/* Di bawah layar pertama: grafik progres */}
          {d.weekly && <WeeklyCard r={d.weekly} mix={d.weeklyMix} load={d.weeklyLoad} onDismiss={() => void setSetting(getDb(), WEEKLY_DISMISSED_KEY, d.weekly!.week)} />}
          {d.hasRuns && <MonthlyVolumeCard v={d.monthly} />}
          {d.hasRuns && <FitnessCard s={d.fitness} />}
          <MonthCard home={d.home} />
          {d.hasRuns && <PredictionCard p={d.home.prediction} target={d.home.target} raceName={d.home.predRaceName} hasTarget={d.hasTarget} />}
          <StrengthCard home={d.home} last={d.lastStrength} />
        </>
      )}

      {d?.home.lastRunDate && (
        <p className="text-center text-[11px] text-ink-3" data-home-data>
          Lari terakhir tercatat {formatDate(d.home.lastRunDate)} · data tersimpan di perangkat ini
        </p>
      )}

      {d && <CheckinSheet open={open} date={today} existing={d.checkinToday} onClose={close} />}
      {d && <DaySheet date={dayOpen} data={d.calendar} today={today} onClose={closeDay} />}

    </div>
  )
}
