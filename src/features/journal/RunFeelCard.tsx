import { NotebookPen } from 'lucide-react'
import { hrefFor } from '../../app/router'
import { getDb, useLiveQuery } from '../../modules/storage'

/** Detail lari (11C): rasa badan dari Jurnal untuk lari ini, atau tombol untuk mencatatnya. */
export function RunFeelCard({ activityId }: { activityId: string }) {
  const q = useLiveQuery(() => getDb().performanceJournal.filter((e) => e.activityId === activityId).first(), [activityId])
  if (q.status !== 'ready') return null
  const e = q.data
  const href = hrefFor('training', 'journal', 'run', activityId)
  return (
    <section className="snap-start rounded-2xl border border-line bg-surface px-3 py-2.5" data-run-feel={e ? 'filled' : 'empty'}>
      <div className="flex items-center gap-2">
        <NotebookPen size={14} className="shrink-0 text-ink-3" aria-hidden />
        {e ? (
          <p className="min-w-0 flex-1 text-sm text-ink">
            <span className="text-ink-3">Rasa badan: </span>
            {[e.rpe !== null && `RPE ${e.rpe}`, e.bodyCondition].filter(Boolean).join(' · ') || 'tercatat'}
          </p>
        ) : (
          <p className="min-w-0 flex-1 text-sm text-ink-2">Seberapa berat rasanya? Catat RPE & kondisi badan.</p>
        )}
        <a href={href} className="shrink-0 rounded-full border border-line px-3 py-1 text-xs text-ink" data-run-feel-edit>
          {e ? 'Ubah' : 'Catat'}
        </a>
      </div>
      {e?.notes && <p className="mt-1 line-clamp-2 pl-6 text-xs text-ink-3">{e.notes}</p>}
    </section>
  )
}
