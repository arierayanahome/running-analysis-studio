import { GitCompareArrows } from 'lucide-react'
import { useState } from 'react'
import { hrefFor } from '../../app/router'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { formatDate } from '../../lib/format'
import { runDisplayName } from '../../modules/activities'
import { getDb, useLiveQuery } from '../../modules/storage'
import type { Activity, RunType } from '../../modules/storage/types'
import { RUN_TYPE_LABEL, streamIds } from '../../modules/streams'

async function candidates(id: string): Promise<Activity[]> {
  const db = getDb()
  const ids = await streamIds(db)
  ids.delete(id)
  return (await db.activities.bulkGet([...ids])).filter((a): a is Activity => !!a).sort((a, b) => b.startTime - a.startTime)
}

/** Tombol + daftar lari ber-rekaman untuk dibandingkan dengan lari ini. Yang sejenis (dikonfirmasi) di atas. */
export function ComparePicker({ id, type }: { id: string; type: RunType | null }) {
  const [open, setOpen] = useState(false)
  const q = useLiveQuery(() => (open ? candidates(id) : Promise.resolve([] as Activity[])), [open, id])
  const list = q.status === 'ready' ? q.data : []
  const same = type ? list.filter((a) => a.runType?.type === type) : []
  const other = list.filter((a) => !same.includes(a))
  const item = (a: Activity) => (
    <li key={a.id}>
      <a href={hrefFor('runs', 'compare', id, a.id)} className="flex justify-between gap-2 py-2.5" data-compare-candidate>
        <span className="min-w-0">
          <span className="block truncate text-sm text-ink">{runDisplayName(a)}</span>
          <span className="text-xs text-ink-2">
            {formatDate(a.date)} · {a.distanceKm !== null ? `${a.distanceKm.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km` : '—'}
            {a.runType ? ` · ${RUN_TYPE_LABEL[a.runType.type]}` : ''}
          </span>
        </span>
      </a>
    </li>
  )
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center justify-center gap-2 rounded-2xl border border-line bg-surface p-3 text-sm text-ink" data-compare-open>
        <GitCompareArrows size={16} aria-hidden /> Bandingkan dengan lari lain
      </button>
      <BottomSheet open={open} title="Bandingkan dengan…" onClose={() => setOpen(false)}>
        {q.status === 'ready' && list.length === 0 ? (
          <p className="py-4 text-sm text-ink-2">Belum ada lari lain yang punya rekaman detail (GPX).</p>
        ) : (
          <div className="space-y-3">
            {same.length > 0 && (
              <div>
                <p className="text-xs font-medium text-ink-3">Sejenis ({RUN_TYPE_LABEL[type!]}) — paling setara</p>
                <ul className="divide-y divide-line">{same.map(item)}</ul>
              </div>
            )}
            {other.length > 0 && (
              <div>
                {same.length > 0 && <p className="text-xs font-medium text-ink-3">Lainnya</p>}
                <ul className="divide-y divide-line">{other.map(item)}</ul>
              </div>
            )}
          </div>
        )}
      </BottomSheet>
    </>
  )
}
