import { Archive, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Card } from '../../components/ui/Card'
import { formatDate } from '../../lib/format'
import { appDate } from '../../lib/tz'
import { deletePlan, GOAL_LABEL, listArchivedPlans } from '../../modules/plan'
import { getDb, useLiveQuery } from '../../modules/storage'

const load = () => listArchivedPlans(getDb())

/** 12B: program lama yang diarsipkan (riwayat). Bisa dihapus permanen. */
export function PlanArchive() {
  const q = useLiveQuery(load, [])
  const [confirm, setConfirm] = useState<string | null>(null)
  if (q.status !== 'ready' || !q.data.length) return null
  return (
    <Card title={`Arsip program (${q.data.length})`} icon={<Archive size={14} aria-hidden />}>
      <ul className="space-y-2" data-plan-archive>
        {q.data.map(({ plan, total, done, firstDate, lastDate }) => {
          const name = plan.goal ? GOAL_LABEL[plan.goal.kind] : 'Lomba'
          const races = plan.races.map((r) => r.name).join(', ')
          return (
            <li key={plan.id} className="rounded-xl bg-surface-2 p-3 text-xs" data-archived={plan.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-ink">
                    {name}
                    {races ? ` · ${races}` : ''}
                  </p>
                  <p className="text-ink-2">
                    {firstDate && lastDate ? `${formatDate(firstDate)} – ${formatDate(lastDate)}` : 'tanpa jadwal'} · {done}/{total} sesi ditandai selesai
                    {plan.archivedAt ? ` · diarsipkan ${formatDate(appDate(plan.archivedAt))}` : ''}
                  </p>
                </div>
                {confirm === plan.id ? (
                  <button type="button" onClick={() => void deletePlan(getDb(), plan.id).then(() => setConfirm(null))} className="shrink-0 rounded-lg bg-bad px-2 py-1 text-[11px] font-semibold text-white">
                    Hapus permanen
                  </button>
                ) : (
                  <button type="button" aria-label="Hapus arsip" onClick={() => setConfirm(plan.id)} className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-3">
                    <Trash2 size={14} aria-hidden />
                  </button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
