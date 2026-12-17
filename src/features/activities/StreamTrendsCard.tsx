import { TrendingUp } from 'lucide-react'
import { useMemo } from 'react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { formatDate } from '../../lib/format'
import { formatPace } from '../../modules/journal'
import { formatDuration } from '../../modules/plan'
import { getDb, useLiveQuery } from '../../modules/storage'
import { listStreamRuns, streamTrends } from '../../modules/streams'
import { Sparkline } from '../progress/Sparkline'

/** "Farm data": ringkasan antar lari yang punya rekaman detail. */
export function StreamTrendsCard() {
  const q = useLiveQuery(() => listStreamRuns(getDb()), [])
  const tr = useMemo(() => (q.status === 'ready' ? streamTrends(q.data) : null), [q])
  if (!tr || !tr.runs.length) return null
  const comp = tr.runs.filter((r) => r.comparable && r.ef !== null)
  const best1k = tr.runs.filter((r) => r.best1k !== null).sort((a, b) => a.best1k! - b.best1k!)[0]
  const best5k = tr.runs.filter((r) => r.best5k !== null).sort((a, b) => a.best5k! - b.best5k!)[0]
  const recent = [...tr.runs].reverse().slice(0, 8)
  return (
    <Card title={`Data per sesi (${tr.runs.length} lari)`} icon={<TrendingUp size={14} aria-hidden />}>
      <div data-stream-trends className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-surface-2 p-3">
            <p className="text-xs text-ink-3">1 km tercepat (segmen)</p>
            <p className="text-lg font-semibold tabular-nums">{best1k ? formatDuration(best1k.best1k!) : '—'}</p>
            {best1k && <p className="text-xs text-ink-2">{formatDate(best1k.date)}</p>}
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            <p className="text-xs text-ink-3">5 km tercepat (segmen)</p>
            <p className="text-lg font-semibold tabular-nums">{best5k ? formatDuration(best5k.best5k!) : '—'}</p>
            {best5k && <p className="text-xs text-ink-2">{formatDate(best5k.date)}</p>}
          </div>
        </div>
        <div>
          <p className="text-xs font-medium text-ink-2">Efisiensi aerobik (m/menit per denyut) — lari sebanding</p>
          {comp.length >= 2 ? <Sparkline values={comp.map((r) => r.ef!)} label="Tren efisiensi aerobik" /> : null}
          <p className="mt-1 text-xs text-ink-3" data-ef-note>
            {tr.efNote}
          </p>
        </div>
        <ul className="divide-y divide-line text-xs tabular-nums">
          {recent.map((r) => (
            <li key={r.activityId}>
              <a href={hrefFor('training', 'runs', r.activityId)} className="flex justify-between gap-2 py-1.5">
                <span className="text-ink">
                  {formatDate(r.date)} · {r.distanceKm.toLocaleString('id-ID')} km
                </span>
                <span className="text-ink-2">
                  {r.paceSec ? `${formatPace(r.paceSec)}/km` : '—'}
                  {r.hr ? ` · HR ${r.hr}` : ''}
                  {r.decouplingPct !== null ? ` · drift ${r.decouplingPct.toLocaleString('id-ID')}%` : ''}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  )
}
