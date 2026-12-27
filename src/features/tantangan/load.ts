import { isActive, listInjuries } from '../../modules/health'
import { getActivePlan, matchWorkouts } from '../../modules/plan'
import type { Activity, PlanWorkout, StrengthSession } from '../../modules/storage/types'
import { currentRecovery } from '../../modules/recovery'
import { getDb, getSetting, setSetting } from '../../modules/storage'
import { listStrength } from '../../modules/strength'
import { challengeProgress, challengeTitle, CHALLENGES_KEY, progressLine, validStore, type Challenge, type ChallengeProgress, type ChallengeRun, type ChallengeStore, type HistoryInput } from '../../modules/tantangan'

export interface ChallengeItem {
  c: Challenge
  p: ChallengeProgress
  title: string
  line: string
}

const QUALITY = new Set(['interval', 'tempo', 'fartlek'])

/** 15J: lari untuk tantangan + tanda kualitas (jenis dikonfirmasi atau cocok ke sesi kualitas Jadwal). */
export function challengeRuns(acts: readonly Activity[], workouts: readonly PlanWorkout[] | null, strength: readonly StrengthSession[], today: string): ChallengeRun[] {
  const qual = new Set<string>()
  const matched = new Set<string>()
  if (workouts) {
    const m = matchWorkouts(workouts, acts, strength)
    for (const w of workouts) {
      const id = m.get(w.id)?.activityId
      if (!id) continue
      matched.add(id)
      if (w.kind === 'quality') qual.add(id)
    }
  }
  return acts
    .filter((a) => a.date <= today && (a.distanceKm ?? 0) > 0)
    .map((a) => ({ date: a.date, distanceKm: a.distanceKm, quality: qual.has(a.id) || (!!a.runType && QUALITY.has(a.runType.type)), typed: !!a.runType || matched.has(a.id) }))
}

export const readStore = (raw: unknown): ChallengeStore => (validStore(raw) ? raw : {})

/** Progres semua tantangan satu bulan. */
export function monthItems(store: ChallengeStore, ym: string, h: HistoryInput): ChallengeItem[] {
  return (store[ym] ?? []).map((c) => {
    const p = challengeProgress(c, { ym, today: h.today, runs: h.runs, strength: h.strength })
    return { c, p, title: challengeTitle(c), line: progressLine(c, p) }
  })
}

/** "Sedang pemulihan" = masa pemulihan setelah lomba program, atau ada cedera aktif. */
export async function loadChallenges(today: string) {
  const db = getDb()
  const [acts, strength, active, injuries, raw] = await Promise.all([db.activities.toArray(), listStrength(db), getActivePlan(db), listInjuries(db), getSetting<unknown>(db, CHALLENGES_KEY, {})])
  const h: HistoryInput = {
    today,
    runs: challengeRuns(acts, active?.workouts ?? null, strength, today),
    strength: strength.filter((s) => s.date <= today).map((s) => ({ date: s.date, finished: s.finishedAt !== null })),
  }
  const rest = (active ? currentRecovery(active.plan.races, today) !== null : false) || injuries.some(isActive)
  return { store: readStore(raw), h, rest }
}

export async function saveMonth(ym: string, list: Challenge[]) {
  const db = getDb()
  const store = readStore(await getSetting<unknown>(db, CHALLENGES_KEY, {}))
  const next = { ...store }
  if (list.length) next[ym] = list
  else delete next[ym]
  await setSetting(db, CHALLENGES_KEY, next)
}
