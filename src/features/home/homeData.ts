import { readPhysio } from '../physio/readPhysio'
import { addDays } from '../../lib/dates'
import { runTypes } from './runTypes'
import { dayIntensities, hrNoteOf, runTotals, type IntensityReason } from '../../modules/calendar'
import { listCross, readBadmintonPlan } from '../../modules/cross'
import { greeting, initialsOf, PROFILE_NAME_KEY } from '../../modules/profile'
import { readinessSummary } from '../../modules/readiness'
import { LAST_BACKUP_KEY } from '../../modules/backup'
import { listCheckins, painKey, rhrCheckins } from '../../modules/checkin'
import { checkupDue, checkupInsight, injuryDay, injuryInsights, injuryName, injurySuggestions, isActive, PREVENT_WINDOW, preventionHint, preventionInsight, listCheckups, listInjuries, listParq, parqDue, parqInsight } from '../../modules/health'
import { listShoes } from '../../modules/shoes'
import { dupeDates, localDate, streamChannels } from '../../modules/activities'
import { EMPTY_PHYSIO, lastFourWeeksMix, mixInsight, weekMix, zoneContext, zoneStats } from '../../modules/physio'
import { acwr, computeLoads, loadInsight, rpeByDate, weekLoad } from '../../modules/load'
import { bestSegments, buildHome, buildWeekly, lastWeekOf, seasonRaces, showWeeklyOnHome } from '../../modules/insights'
import { getActivePlan, matchWorkouts, nextUp, VERDICT_LABEL, type WorkoutMatch } from '../../modules/plan'
import { loadProgramStatus } from '../plan/programStatus'
import { getDb, getSetting } from '../../modules/storage'
import { findRaceActivity, pastRaceRuns, taperStatus, RACE_CALENDAR_KEY, RACE_PLANS_KEY, raceReview, recentRaces, validCalendar, validRacePlans, type RacePlans } from '../../modules/race'
import { HOME_LAYOUT_KEY, normalizeLayout } from '../../modules/layout'
import { REKAP_SEEN_KEY, rekapChipYear } from '../../modules/rekap/rekap'
import { raceChips, ringkasWeek } from '../../modules/ringkas'
import { currentRecovery, hardInWindow, postRaceDays, recoveryInsights, returnReadiness, showRecovery } from '../../modules/recovery'
import { listStrength } from '../../modules/strength'
import { CHALLENGES_KEY } from '../../modules/tantangan'
import { challengeRuns, monthItems, readStore } from '../tantangan/load'
import { monthlyVolume, summarizeFitness, weeklyVolume, yearlyVolume } from '../../modules/training'
import { buildMonthly, type MonthlyReport } from '../../modules/streams'
import { allStreams } from '../../modules/streams/repo'

/** Setelan: Senin minggu yang ringkasannya sudah ditutup di Beranda. */
export const WEEKLY_DISMISSED_KEY = 'weeklyDismissed'

/** Semua data Beranda + header global (dimuat sekali di kerangka app). */
export async function loadHome(today: string) {
  const db = getDb()
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 13 * 86_400_000).toISOString().slice(0, 10)
  // saran pencegahan (v0.10.52) melihat pola nyeri 28 hari; bagian lain tetap 14 hari
  const since28 = new Date(Date.parse(`${today}T00:00:00Z`) - (PREVENT_WINDOW - 1) * 86_400_000).toISOString().slice(0, 10)
  const [activities, streams, active, strength, checkins28, lastBackupAt, otherData, shoes, weeklyDismissed, physio, journal, cross, profileName, checkups, parq, injuries, layoutRaw, calendarRaw, racePlansRaw, program, rekapSeenRaw, challengesRaw, badmintonPlan] = await Promise.all([
    db.activities.toArray(),
    allStreams(db),
    getActivePlan(db),
    listStrength(db),
    listCheckins(db, since28),
    getSetting<number | null>(db, LAST_BACKUP_KEY, null),
    Promise.all([db.sessions.count(), db.performanceJournal.count()]).then(([a, b]) => a + b > 0),
    listShoes(db),
    getSetting<string | null>(db, WEEKLY_DISMISSED_KEY, null),
    readPhysio(db),
    db.performanceJournal.toArray(),
    listCross(db),
    getSetting<string | null>(db, PROFILE_NAME_KEY, null),
    listCheckups(db),
    listParq(db),
    listInjuries(db),
    getSetting<unknown>(db, HOME_LAYOUT_KEY, null),
    getSetting<unknown>(db, RACE_CALENDAR_KEY, []),
    getSetting<unknown>(db, RACE_PLANS_KEY, {}),
    loadProgramStatus(today).catch(() => null),
    getSetting<unknown>(db, REKAP_SEEN_KEY, []),
    getSetting<unknown>(db, CHALLENGES_KEY, {}),
    readBadmintonPlan(db),
  ])
  const checkins = checkins28.filter((c) => c.date >= since)
  const raceCalendar = validCalendar(calendarRaw) ? calendarRaw : []
  const racePlans: RacePlans = validRacePlans(racePlansRaw) ? racePlansRaw : {}
  const { types, pending, suggestions: typeHints } = runTypes(activities, streams, active, Date.now())
  const plan = active ? { races: active.plan.races, settings: active.plan.settings, workouts: active.workouts } : null
  const segments = bestSegments(streams, Date.parse(`${today}T00:00:00Z`) - 42 * 86_400_000)
  const lastBackupDate = lastBackupAt ? localDate(lastBackupAt) : null
  const zctx = zoneContext({ ...EMPTY_PHYSIO, ...physio }, activities, streams, (id) => types.get(id)?.type ?? null, today, await rhrCheckins(db, today))
  const hrLow = mixInsight(lastFourWeeksMix(zctx, activities, today), zctx.reliable)
  const plainTypes = new Map([...types].map(([k, v]) => [k, v.type]))
  const loads = computeLoads(activities, { zones: zctx.zones, maxHr: zctx.maxHr.value, streams: zctx.streamMap, types: plainTypes, rpeByDate: rpeByDate(journal, activities) })
  const firstRun = activities.reduce<string | null>((m, a) => (m === null || a.date < m ? a.date : m), null)
  const raceNext = active?.plan.races.filter((r) => r.date >= today && r.goal !== 'fun').sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
  const loadA = acwr(loads, firstRun, today)
  // 15P: rasio beban ikut ke Latihan hari ini — hanya bila keyakinannya bukan rendah (sama dengan aturan saran)
  const loadRatio = loadA.ratio !== null && loadA.confidence !== 'low' ? loadA.ratio : null
  const loadIns = loadInsight(loadA, raceNext ? Math.round((Date.parse(`${raceNext.date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) : null)
  const rec = active ? currentRecovery(active.plan.races, today) : null
  const readiness = rec ? returnReadiness(rec, checkins, activities, today) : null
  const recIns = rec ? recoveryInsights(rec, postRaceDays(rec.race.date, checkins, today), hardInWindow(rec, active!.workouts, today)) : []
  const recovery = rec && readiness && showRecovery(rec, readiness.ready) ? { r: rec, readiness } : null
  const suggestions = injurySuggestions(checkins, injuries, today)
  const extra = [hrLow, loadIns, ...recIns, ...injuryInsights(injuries, suggestions, today), preventionInsight(preventionHint({ checkins: checkins28, injuries, suggestions, strength, today })), activities.length ? checkupInsight(checkupDue(checkups, today)) : null, activities.length || parq.length ? parqInsight(parqDue(parq, today)) : null].filter((x): x is NonNullable<typeof x> => x !== null)
  const home0 = buildHome({ today, activities, types, pending, strength, plan, segments, maxHr: physio.maxHr ?? null, ageMax: physio.ageMax, checkins, lastBackupDate, hasOtherData: otherData || strength.length > 0, shoes, extra, calendar: raceCalendar })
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
  // 13C: lomba program + Jadwal lomba yang selesai ≤ 7 hari, dengan ringkasan hasil
  const done0 = recentRaces(active?.plan.races ?? [], raceCalendar, today)[0] ?? null
  const raceDone = done0
    ? (() => {
        const pick = racePlans[done0.race.id]?.activityId
        const chosen = pick ? (activities.find((a) => a.id === pick) ?? null) : findRaceActivity(done0.race, activities)
        const rv = raceReview(done0.race, chosen)
        // Paket L: waktu resmi (evaluasi lomba) didahulukan
        const off = racePlans[done0.race.id]?.review?.officialSec ?? null
        const fixed = off && rv.found ? { ...rv, timeSec: off, vsTargetSec: done0.race.targetSec ? off - done0.race.targetSec : null } : rv
        return { id: done0.race.id, name: done0.race.name, date: done0.race.date, source: done0.source, fun: done0.race.goal === 'fun', ...fixed }
      })()
    : null
  // Paket L: masa taper lomba (bukan santai) terdekat — program + Jadwal lomba
  const season = seasonRaces(active?.plan.races ?? [], raceCalendar, today).filter((r) => !r.fun)
  const past = pastRaceRuns(active?.plan.races ?? [], raceCalendar, racePlans, [], today).map((r) => r.race).filter((r) => r.date < today)
  const taper = season[0] ? taperStatus({ race: { id: season[0].id, name: season[0].name, date: season[0].date, distanceKm: season[0].distanceKm, goal: 'pb' }, today, activities, workouts: active?.workouts ?? [], pastRaces: past }) : null
  const intensity = dayIntensities({ activities, types, zones: zctx.zones, maxHr: zctx.maxHr.value, reliable: zctx.reliable, streams: zctx.streamMap, loads, today })
  // 10L: catatan HR untuk lari yang dikonfirmasi ringan + sumber rekaman per lari (popup hari)
  const hrNotes = new Map<string, IntensityReason>()
  const intIn = { types, zones: zctx.zones, maxHr: zctx.maxHr.value, reliable: zctx.reliable, streams: zctx.streamMap }
  for (const a of activities) {
    const n = hrNoteOf(a, intIn)
    if (n) hrNotes.set(a.id, n)
  }
  const streamInfo = new Map(streams.map((s) => [s.activityId, streamChannels(s)]))
  const matches = active ? matchWorkouts(active.workouts, activities, strength) : new Map<string, WorkoutMatch>()
  const calendar = { activities, strength, cross, workouts: active?.workouts ?? [], matches, badmintonPlan, planStart: active?.plan.startDate, intensity, types, typeHints, hrNotes, streamInfo }
  // 10J: Progres bulanan bisa pilih bulan — daftar bulan yang ada larinya (terbaru dulu, maks. 24) + laporan dihitung saat dipilih
  const pastRuns = activities.filter((a) => a.date <= today)
  const runMonths = [...new Set(pastRuns.filter((a) => (a.distanceKm ?? 0) > 0).map((a) => a.date.slice(0, 7)))].sort().reverse().slice(0, 24)
  const monthCache = new Map<string, MonthlyReport>()
  const monthReport = (ym: string) => {
    let r = monthCache.get(ym)
    if (!r) monthCache.set(ym, (r = buildMonthly({ activities: pastRuns, types: plainTypes, ym, today, workouts: active?.workouts ?? null })))
    return r
  }
  // Paket A: data tampilan Ringkas (dihitung dari data yang sama dengan Lengkap)
  const ringkas = {
    chips: raceChips(active?.plan.races ?? [], raceCalendar, today),
    week: ringkasWeek({ today, activities: activities.filter((a) => a.date <= today), workouts: active?.workouts ?? null, matches, planRaces: active?.plan.races ?? [] }),
  }
  // 15I: skor disiplin minggu berjalan untuk kotak ke-3 Ringkas (sama dengan baris program di Latihan hari ini)
  const discipline = program ? { score: program.discipline.current?.score ?? null, verdict: VERDICT_LABEL[program.progress.verdict] } : null
  // Paket B: chip rekap 20 Des – 31 Jan, hanya bila tahun itu ada lari & rekapnya belum dibuka
  const ry = rekapChipYear(today, rekapSeenRaw)
  const rekapChip = ry && activities.some((a) => a.date.startsWith(ry) && a.date <= today && (a.distanceKm ?? 0) > 0) ? ry : null
  // Paket C: tantangan bulan ini (progres dari data yang sama)
  const challenges = {
    items: monthItems(readStore(challengesRaw), today.slice(0, 7), {
      today,
      runs: challengeRuns(activities, active?.workouts ?? null, strength, today),
      strength: strength.filter((s) => s.date <= today).map((s) => ({ date: s.date, finished: s.finishedAt !== null })),
    }),
    rest: rec !== null || injuries.some(isActive),
  }
  // 0.11.5: kotak prediksi 10K = dasar pace Jadwal (bila pelari memilih prediksi)
  const pacePrediction = active?.plan.paceMode === 'prediction'
  return { pacePrediction, loadRatio, challenges, rekapChip, ringkas, discipline, greeting: greeting(profileName), initials: initialsOf(profileName), zoneStats: zoneStats(zctx, activities, today), runMonths, monthReport, totals: runTotals(activities.filter((a) => a.date <= today)), nextUp: active ? nextUp(active.workouts, matches, today) : null, readiness: readinessSummary(checkins, today), calendar, home, fitness: summarizeFitness(activities, today), monthly: monthlyVolume(activities, today), weeks: weeklyVolume(activities, today), yearly: yearlyVolume(activities, today), dupes: dupeDates(activities, addDays(today, -365), today), hasRuns: activities.length > 0, hasPlan: !!active, checkinToday: checkins.find((c) => c.date === today) ?? null, weekly, weeklyMix, weeklyLoad, raceDone, taper, recovery, layout: normalizeLayout(layoutRaw), activeInjuries: injuries.filter(isActive).map((i) => ({ id: i.id, name: injuryName(i), day: injuryDay(i, today) })) }
}

export type HomeData = Awaited<ReturnType<typeof loadHome>>
