import { CalendarDays } from 'lucide-react'
import { useToday } from '../../lib/today'
import { useEffect, useMemo, useState } from 'react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { listActivities } from '../../modules/activities'
import { evaluateHold, getActivePlan, saveHold, startFromFitness } from '../../modules/plan'
import { getDb, useLiveQuery } from '../../modules/storage'
import { listStrength } from '../../modules/strength'
import { summarizeFitness } from '../../modules/training'
import { useCoachFacts } from './coachFacts'
import { PlanArchive } from './PlanArchive'
import { PlanForm } from './PlanForm'
import { PlanView } from './PlanView'

async function loadAll() {
  const db = getDb()
  const [active, activities, strength] = await Promise.all([getActivePlan(db), listActivities(db), listStrength(db)])
  return { active, activities, strength }
}

/** Tab "Jadwal": buat program bila belum ada, selain itu tampilkan jadwal aktif. */
export function PlanPanel() {
  const q = useLiveQuery(loadAll, [])
  const today = useToday()
  const [editing, setEditing] = useState(false)
  const [creating, setCreating] = useState(false)
  const data = q.status === 'ready' ? q.data : null
  const acts = data?.activities
  const suggested = useMemo(() => startFromFitness(acts?.length ? summarizeFitness(acts, today) : null), [acts, today])
  // 12B: asesmen coach dibaca sekali saat form dibuka
  const facts = useCoachFacts(today, suggested, creating || editing)

  // Penahanan volume otomatis: dievaluasi sekali per minggu saat jadwal dibuka.
  useEffect(() => {
    if (!data?.active) return
    const r = evaluateHold(data.active.plan, data.active.workouts, data.activities, data.strength, today)
    if (r) void saveHold(getDb(), r.plan, r.changed)
  }, [data, today])

  if (q.status === 'loading') return <p className="py-6 text-center text-sm text-ink-3">Memuat…</p>
  if (q.status === 'error')
    return (
      <p role="alert" className="text-sm text-bad">
        Gagal membaca database: {q.error.message}
      </p>
    )
  const { active, activities, strength } = q.data

  if (!active)
    return (
      <div className="space-y-3">
        {!creating && (
        <Card>
          <EmptyState
            icon={<CalendarDays size={22} />}
            title="Belum ada program"
            description="3 langkah singkat: lomba, hari latihan, titik awal. Aplikasi menyusun jadwal mingguan yang bisa dicek dulu sebelum disimpan."
            action={
              <button type="button" onClick={() => setCreating(true)} className="rounded-lg bg-volt px-4 py-2 text-sm font-semibold text-volt-ink" data-plan-start>
                Buat program
              </button>
            }
          />
          {!activities.length && (
            <p className="mt-1 text-center text-xs text-ink-3">
              Tip: <a href={hrefFor('runs')} className="text-volt">import riwayat Strava</a> dulu agar titik awal terisi otomatis.
            </p>
          )}
        </Card>
        )}
        {creating && <PlanForm key="new" today={today} suggestedStart={suggested} initial={null} existing={null} facts={facts} onDone={() => setCreating(false)} />}
        <PlanArchive />
      </div>
    )

  if (creating)
    return (
      <div className="space-y-3">
        <button type="button" onClick={() => setCreating(false)} className="text-xs font-medium text-volt" data-plan-cancel-new>
          ← Kembali ke program berjalan
        </button>
        <PlanForm key="replace" today={today} suggestedStart={suggested} initial={null} existing={null} facts={facts} replacing onDone={() => setCreating(false)} />
      </div>
    )

  if (editing)
    return (
      <PlanForm
        key="edit"
        today={today}
        suggestedStart={suggested}
        initial={{ races: active.plan.races, settings: active.plan.settings, start: suggested.source === 'strava' ? suggested : active.plan.start, goal: active.plan.goal }}
        facts={facts}
        existing={active.plan}
        onDone={() => setEditing(false)}
      />
    )

  return (
    <div className="space-y-3">
      <PlanView plan={active.plan} workouts={active.workouts} activities={activities} strength={strength} today={today} onEdit={() => setEditing(true)} onNew={() => setCreating(true)} />
      <PlanArchive />
    </div>
  )
}
