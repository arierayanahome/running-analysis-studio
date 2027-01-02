import { lazySheet } from '../../components/ui/lazySheet'
import { useState } from 'react'
import { useToday } from '../../lib/today'
import { addDays, getActivePlan } from '../../modules/plan'
import { pastRaceRuns, pendingReview, RACE_CALENDAR_KEY, RACE_PLANS_KEY, validCalendar, validRacePlans } from '../../modules/race'
import { pendingRunChecks } from '../../modules/runcheck'
import { getDb, getSetting, useLiveQuery } from '../../modules/storage'
import type { Activity } from '../../modules/storage/types'
import { getStream } from '../../modules/streams'
import { useRaceLater } from '../race/raceLater'
import { runTypeOf, runTypeRef } from '../home/runTypes'

const RunSummarySheet = lazySheet(() => import('./RunSummary').then((m) => m.RunSummarySheet))
const RunCheckSheet = lazySheet(() => import('./RunCheckSheet').then((m) => m.RunCheckSheet))

async function load(today: string) {
  const db = getDb()
  const now = Date.now()
  const [active, cal, plans, activities, journal] = await Promise.all([getActivePlan(db), getSetting<unknown>(db, RACE_CALENDAR_KEY, []), getSetting<unknown>(db, RACE_PLANS_KEY, {}), db.activities.toArray(), db.performanceJournal.toArray()])
  const runs = pastRaceRuns(active?.plan.races ?? [], validCalendar(cal) ? cal : [], validRacePlans(plans) ? plans : {}, activities, today)
  const race = pendingReview(runs, today, now)
  // lari lomba yang belum dinyatakan "latihan biasa" ditangani popup lomba
  const raceIds = new Set(runs.filter((r) => r.activity && !r.state.dismissed).map((r) => r.activity!.id))
  const queue = pendingRunChecks(activities, { journalIds: new Set(journal.map((e) => e.activityId).filter((x): x is string => !!x)), raceIds, now, today })
  const first = queue[0] ?? null
  let guess = null
  if (first) {
    const stream = await getStream(db, first.id)
    guess = runTypeOf({}, stream, runTypeRef(active, activities, now))
  }
  return { race: race?.race.id ?? null, n: queue.length, first, guess }
}

/**
 * Setelah lari baru di-import: tanya jenis lari, RPE, sepatu & kondisi badan — satu per satu ("Lari 1 dari 2").
 * Menunggu popup lomba (Paket L) bila ada. "×" menunda sampai aplikasi dibuka lagi; "Lewati" tidak ditanyakan lagi.
 * 0.11.42: setelah lari terakhir di antrean disimpan, ringkasan muncul sekali — untuk lari terbaru yang disimpan, hanya hari ini/kemarin.
 */
export function RunCheckPrompt() {
  const today = useToday()
  const q = useLiveQuery(() => load(today), [today])
  const raceLater = useRaceLater()
  const [closed, setClosed] = useState(false)
  // lari yang sudah dijawab/dilewati di rangkaian ini, agar "Lari 2 dari 2" tetap benar setelah lari 1 tersimpan
  const [answered, setAnswered] = useState<ReadonlySet<string>>(new Set())
  const [summary, setSummary] = useState<Activity | null>(null)
  const d = q.status === 'ready' ? q.data : null
  if (summary && d && !d.first && !closed) return <RunSummarySheet activity={summary} onClose={() => setSummary(null)} />
  if (!d?.first || answered.has(d.first.id) || closed || (d.race && !raceLater.has(d.race))) return null
  const done = answered.size
  return (
    <RunCheckSheet
      key={d.first.id}
      activity={d.first}
      guess={d.guess}
      journal={null}
      step={{ i: done + 1, n: done + d.n }}
      onDone={(saved) => {
        const a = d.first!
        setAnswered((s) => new Set([...s, a.id]))
        if (saved && a.date >= addDays(today, -1)) setSummary(a)
      }}
      onClose={() => setClosed(true)}
    />
  )
}
