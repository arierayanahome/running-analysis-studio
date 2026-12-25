/** Paket L: lomba yang sudah lewat beserta lari lombanya (program + Jadwal lomba, tanpa duplikat). */
import type { Activity, PlanRace } from '../storage/types'
import { calendarAsPlanRace, sameRace, type CalendarRace } from './calendar'
import { DEFAULT_RACE_PLAN, findRaceActivity, type RacePlans, type RacePlanState } from './race'

export interface RaceRun {
  source: 'plan' | 'calendar'
  race: PlanRace
  state: RacePlanState
  activity: Activity | null
}

export function pastRaceRuns(planRaces: readonly PlanRace[], calendar: readonly CalendarRace[], plans: RacePlans, activities: readonly Activity[], today: string): RaceRun[] {
  const races = [
    ...planRaces.filter((r) => r.date <= today).map((race) => ({ source: 'plan' as const, race })),
    ...calendar.filter((c) => c.date <= today && !planRaces.some((p) => sameRace(p, c))).map((c) => ({ source: 'calendar' as const, race: calendarAsPlanRace(c) })),
  ]
  return races
    .map(({ source, race }) => {
      const state: RacePlanState = { ...DEFAULT_RACE_PLAN, ...plans[race.id] }
      const activity = state.activityId ? (activities.find((a) => a.id === state.activityId) ?? null) : findRaceActivity(race, activities)
      return { source, race, state, activity }
    })
    .sort((a, b) => b.race.date.localeCompare(a.race.date))
}

/** Popup hanya untuk lari yang baru di-import (≤ sekian hari) — data lama tidak memunculkan popup. */
export const REVIEW_IMPORT_DAYS = 3

/**
 * Lomba (≤ 14 hari lalu) yang lari lombanya baru di-import — di-import pada/sesudah hari lomba dan ≤ 3 hari lalu —
 * dan belum dievaluasi / belum dinyatakan bukan lomba.
 */
export function pendingReview(runs: readonly RaceRun[], today: string, now: number): RaceRun | null {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - 14 * 86_400_000).toISOString().slice(0, 10)
  const fresh = (r: RaceRun) => {
    const t = r.activity!.importedAt
    // hari lomba dihitung dari 00:00 UTC dikurangi 1 hari agar aman untuk zona waktu
    return t >= Date.parse(`${r.race.date}T00:00:00Z`) - 86_400_000 && t >= now - REVIEW_IMPORT_DAYS * 86_400_000
  }
  return runs.find((r) => r.race.date >= from && r.activity && fresh(r) && !r.state.review && !r.state.dismissed) ?? null
}
