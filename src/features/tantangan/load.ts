import { isActive, listInjuries } from '../../modules/health'
import { getActivePlan } from '../../modules/plan'
import { currentRecovery } from '../../modules/recovery'
import { getDb, getSetting, setSetting } from '../../modules/storage'
import { listStrength } from '../../modules/strength'
import { challengeProgress, challengeTitle, CHALLENGES_KEY, progressLine, validStore, type Challenge, type ChallengeProgress, type ChallengeStore, type HistoryInput } from '../../modules/tantangan'

export interface ChallengeItem {
  c: Challenge
  p: ChallengeProgress
  title: string
  line: string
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
    runs: acts.filter((a) => a.date <= today && (a.distanceKm ?? 0) > 0).map((a) => ({ date: a.date, distanceKm: a.distanceKm })),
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
