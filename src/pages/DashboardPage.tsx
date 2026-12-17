import { Settings, WifiOff } from 'lucide-react'
import { useCallback, useState } from 'react'
import { hrefFor, navigate, useRoute } from '../app/router'
import { CheckinCard } from '../features/checkin/CheckinCard'
import { CheckinSheet } from '../features/checkin/CheckinSheet'
import { LAST_BACKUP_KEY } from '../modules/backup'
import { listCheckins } from '../modules/checkin'
import { listShoes } from '../modules/shoes'
import { BrandMark } from '../components/BrandMark'
import { StatusBadge } from '../components/ui/StatusBadge'
import { FitnessCard, InsightsCard, MonthCard, MonthlyVolumeCard, RaceChip, RaceDoneChip, StartCard, StrengthCard, WeekCard } from '../features/home/HomeCards'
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
  const [activities, streams, active, strength, checkins, lastBackupAt, otherData, shoes, weeklyDismissed, physio, journal] = await Promise.all([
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
  const extra = [hrLow, loadIns, ...recIns].filter((x): x is NonNullable<typeof x> => x !== null)
  const home = buildHome({ today, activities, types, pending, strength, plan, segments, checkins, lastBackupDate, hasOtherData: otherData || strength.length > 0, shoes, extra })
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
  return { home, fitness: summarizeFitness(activities, today), monthly: monthlyVolume(activities, today), lastStrength, hasRuns: activities.length > 0, hasPlan: !!active, hasTarget: !!nextRace?.targetSec, checkinToday: checkins.find((c) => c.date === today) ?? null, weekly, weeklyMix, weeklyLoad, raceDone, recovery }
}

/** Beranda: pusat insight semua latihan — program, minggu ini, insight, kondisi, progres, strength. Teknik lari video ada di tab Video. */
export default function DashboardPage() {
  const online = useOnlineStatus()
  const [today] = useState(() => localDate(Date.now()))
  const q = useLiveQuery(() => load(today), [today])
  const d = q.status === 'ready' ? q.data : null
  // #dashboard/checkin membuka form (dari aksi cepat ＋)
  const { params } = useRoute()
  const [sheet, setSheet] = useState(false)
  const open = sheet || params[0] === 'checkin'
  const close = useCallback(() => {
    setSheet(false)
    if (window.location.hash.startsWith('#dashboard/checkin')) navigate('dashboard')
  }, [])

  return (
    <div className="space-y-4">
      <header className="flex items-center gap-3 pb-1 pt-4">
        <BrandMark size={40} />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-volt">Road To 40</p>
          <h1 className="truncate text-lg font-semibold tracking-tight">Running Analysis Studio</h1>
        </div>
        {/* Status online hanya ditampilkan saat offline (kondisi yang perlu diketahui) */}
        {!online && (
          <StatusBadge tone="none">
            <WifiOff size={12} aria-hidden />
            Offline
          </StatusBadge>
        )}
        <a href={hrefFor('settings')} aria-label="Setelan" className="grid size-10 place-items-center rounded-xl border border-line text-ink-2" data-settings-link>
          <Settings size={18} aria-hidden />
        </a>
      </header>

      {q.status === 'error' && (
        <p role="alert" className="rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad">
          Gagal membaca database lokal: {q.error.message}
        </p>
      )}

      {d && (
        <>
          {/* 1. Arah: lomba */}
          {!d.hasRuns && !d.hasPlan && <StartCard />}
          {d.recovery ? <RecoveryCard r={d.recovery.r} readiness={d.recovery.readiness} checkedInToday={!!d.checkinToday} onCheckin={() => setSheet(true)} /> : d.raceDone && <RaceDoneChip race={d.raceDone} />}
          {d.home.race && <RaceChip race={d.home.race} />}
          {/* 2. Hari ini: kondisi badan → latihan → hal penting */}
          <CheckinCard today={d.checkinToday} onOpen={() => setSheet(true)} />
          <TodayCard />
          <InsightsCard insights={d.home.insights} hasRuns={d.hasRuns} />
          {/* 3. Volume: minggu ini → minggu lalu → bulan → 12 minggu */}
          {(d.hasRuns || d.hasPlan) && <WeekCard home={d.home} fitness={d.fitness} hasPlan={d.hasPlan} />}
          {d.weekly && <WeeklyCard r={d.weekly} mix={d.weeklyMix} load={d.weeklyLoad} onDismiss={() => void setSetting(getDb(), WEEKLY_DISMISSED_KEY, d.weekly!.week)} />}
          {d.hasRuns && <MonthlyVolumeCard v={d.monthly} />}
          {d.hasRuns && <FitnessCard s={d.fitness} />}
          {/* 4. Progres & target */}
          <MonthCard home={d.home} />
          {d.hasRuns && <PredictionCard p={d.home.prediction} target={d.home.target} raceName={d.home.predRaceName} hasTarget={d.hasTarget} />}
          {/* 5. Pelengkap lari */}
          <StrengthCard home={d.home} last={d.lastStrength} />
        </>
      )}

      {d?.home.lastRunDate && (
        <p className="text-center text-[11px] text-ink-3" data-home-data>
          Lari terakhir tercatat {formatDate(d.home.lastRunDate)} · data tersimpan di perangkat ini
        </p>
      )}

      {d && <CheckinSheet open={open} date={today} existing={d.checkinToday} onClose={close} />}

    </div>
  )
}
