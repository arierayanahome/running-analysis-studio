import { lazySheet } from '../../components/ui/lazySheet'
import { hrefFor } from '../../app/router'
import { useToday } from '../../lib/today'
import { getActivePlan } from '../../modules/plan'
import { pastRaceRuns, pendingReview, RACE_CALENDAR_KEY, RACE_PLANS_KEY, validCalendar, validRacePlans } from '../../modules/race'
import { getDb, getSetting, useLiveQuery } from '../../modules/storage'
import { setRaceLater, useRaceLater } from './raceLater'

const RaceReviewSheet = lazySheet(() => import('./RaceReviewSheet').then((m) => m.RaceReviewSheet))

async function load(today: string) {
  const db = getDb()
  const [active, cal, plans, activities] = await Promise.all([getActivePlan(db), getSetting<unknown>(db, RACE_CALENDAR_KEY, []), getSetting<unknown>(db, RACE_PLANS_KEY, {}), db.activities.toArray()])
  const runs = pastRaceRuns(active?.plan.races ?? [], validCalendar(cal) ? cal : [], validRacePlans(plans) ? plans : {}, activities, today)
  return pendingReview(runs, today, Date.now())
}

/** Paket L: setelah lari di tanggal lomba ter-import, tawarkan evaluasi sekali (sampai dijawab / "bukan lomba"). */
export function RaceReviewPrompt() {
  const today = useToday()
  const q = useLiveQuery(() => load(today), [today])
  const later = useRaceLater()
  const run = q.status === 'ready' ? q.data : null
  if (!run || later.has(run.race.id)) return null
  return (
    <RaceReviewSheet
      key={run.race.id}
      run={run}
      open
      onClose={() => setRaceLater(run.race.id)}
      onSaved={() => {
        window.location.hash = hrefFor('training', 'plan', 'race', run.race.id).replace(/^#/, '')
      }}
    />
  )
}
