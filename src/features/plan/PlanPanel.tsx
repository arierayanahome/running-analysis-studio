import { CalendarDays } from 'lucide-react'
import { useToday } from '../../lib/today'
import { useMemo, useState } from 'react'
import { hrefFor, navigate } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { listActivities } from '../../modules/activities'
import { getActivePlan, QUICK_PROGRAMS, quickProgram, startFromFitness, type QuickId } from '../../modules/plan'
import { getDb, useLiveQuery } from '../../modules/storage'
import { listStrength } from '../../modules/strength'
import { summarizeFitness } from '../../modules/training'
import { useCoachFacts } from './coachFacts'
import { PlanArchive } from './PlanArchive'
import { PlanForm } from './PlanForm'
import { PlanView } from './PlanView'
import { QuickPrograms } from './QuickPrograms'

async function loadAll() {
  const db = getDb()
  const [active, activities, strength] = await Promise.all([getActivePlan(db), listActivities(db), listStrength(db)])
  return { active, activities, strength }
}

/** Tab "Jadwal": buat program bila belum ada, selain itu tampilkan jadwal aktif. */
export function PlanPanel({ manage = false }: { manage?: boolean }) {
  const q = useLiveQuery(loadAll, [])
  const today = useToday()
  const [editing, setEditing] = useState(false)
  const [creating, setCreating] = useState(false)
  // 12C: program cepat (langsung ke Cek coach)
  const [quick, setQuick] = useState<QuickId | null>(null)
  // 0.11.9: form dibuka dari Kelola program → selesai kembali ke Jadwal
  const toSchedule = () => manage && navigate('training', 'plan')
  const data = q.status === 'ready' ? q.data : null
  const acts = data?.activities
  const suggested = useMemo(() => startFromFitness(acts?.length ? summarizeFitness(acts, today) : null), [acts, today])
  // 12B: asesmen coach dibaca sekali saat form dibuka
  const facts = useCoachFacts(today, suggested, creating || editing || quick !== null)
  const quickForm = (replacing: boolean) => {
    if (!quick) return null
    if (!facts) return <p className="py-6 text-center text-sm text-ink-3">Membaca riwayat…</p>
    const r = quickProgram(quick, today, facts)
    return (
      <PlanForm
        key={`quick-${quick}`}
        today={today}
        suggestedStart={suggested}
        initial={{ races: [], settings: r.settings, start: r.start, goal: r.goal }}
        existing={null}
        facts={facts}
        replacing={replacing}
        quickTitle={QUICK_PROGRAMS.find((p) => p.id === quick)?.title}
        onDone={() => {
          setQuick(null)
          setCreating(false)
          toSchedule()
        }}
      />
    )
  }

  // 15P: penahanan volume otomatis kini dievaluasi di App (useAutoRepace), tidak hanya saat Jadwal dibuka.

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
        {quick && (
          <button type="button" onClick={() => setQuick(null)} className="text-xs font-medium text-volt" data-quick-cancel>
            ← Pilih program lain
          </button>
        )}
        {quickForm(false)}
        {!creating && !quick && (
        <Card>
          <EmptyState
            icon={<CalendarDays size={22} />}
            title="Belum ada program"
            description="Asesmen coach 5 langkah (tujuan, hari, titik awal, strength, cek coach) — atau pilih program cepat di bawah."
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
        {!creating && !quick && <QuickPrograms onPick={setQuick} />}
        {creating && <PlanForm key="new" today={today} suggestedStart={suggested} initial={null} existing={null} facts={facts} onDone={() => setCreating(false)} />}
        <PlanArchive />
      </div>
    )

  if (quick)
    return (
      <div className="space-y-3">
        <button type="button" onClick={() => setQuick(null)} className="text-xs font-medium text-volt" data-quick-cancel>
          ← Kembali
        </button>
        {quickForm(true)}
      </div>
    )

  if (creating)
    return (
      <div className="space-y-3">
        <button type="button" onClick={() => setCreating(false)} className="text-xs font-medium text-volt" data-plan-cancel-new>
          ← Kembali ke program berjalan
        </button>
        <QuickPrograms onPick={setQuick} />
        <PlanForm key="replace" today={today} suggestedStart={suggested} initial={null} existing={null} facts={facts} replacing onDone={() => { setCreating(false); toSchedule() }} />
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
        onDone={() => { setEditing(false); toSchedule() }}
      />
    )

  return (
    <div className="space-y-3">
      <PlanView plan={active.plan} workouts={active.workouts} activities={activities} strength={strength} today={today} onEdit={() => setEditing(true)} onNew={() => setCreating(true)} manage={manage} />
      {manage && <PlanArchive />}
    </div>
  )
}
