import { Activity } from 'lucide-react'
import { useMemo } from 'react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { CAMERA_ANGLE_LABEL } from '../../lib/labels'
import { latestVsPrevious, loadSessionsWithMetrics } from '../../modules/progress'
import { getDb, useLiveQuery } from '../../modules/storage'
import { DOT, fmtNum, fmtWithUnit, KEY_METRICS, viewOfAngle } from './shared'

const CONF = { high: 'High', medium: 'Medium', low: 'Low', insufficient: 'Insufficient' } as const
const SHORT: Record<string, string> = { 'Condong samping': 'Condong' }

/**
 * 14X: sesi terakhir dibandingkan dengan sesi sebelumnya yang sudut kameranya sama (pengganti kartu "Teknik lari (video)"
 * yang isinya sama dengan baris pertama daftar). Bahasa netral: naik/turun; "dalam variasi" = tidak berubah bermakna.
 */
export function LatestCompare() {
  const q = useLiveQuery(() => loadSessionsWithMetrics(getDb(), {}, 60), [])
  const r = useMemo(() => (q.status === 'ready' ? latestVsPrevious(q.data) : null), [q])
  if (!r) return null
  const { latest, prev, result } = r
  const view = viewOfAngle(latest.session.cameraAngle)
  const angle = CAMERA_ANGLE_LABEL[latest.session.cameraAngle]
  const keys = view ? KEY_METRICS[view] : []
  const reason = result?.comparability.level === 'partial' ? result.comparability.reasons[0] : null
  return (
    <Card
      title={`Sesi terakhir · ${angle}`}
      icon={<Activity size={14} aria-hidden />}
      action={
        <a href={hrefFor('history', latest.session.id)} className="text-xs font-medium text-volt">
          Laporan ›
        </a>
      }
    >
      <div data-latest-compare={prev ? 'prev' : 'none'}>
        <p className="mb-2 text-xs text-ink-2" data-latest-sub>
          {formatDate(latest.session.date)}
          {prev
            ? ` vs sesi ${angle.toLowerCase()} sebelumnya (${formatDate(prev.session.date)})`
            : view
              ? ` · belum ada sesi ${view === 'side' ? 'samping' : 'depan/belakang'} sebelumnya untuk dibandingkan`
              : ' · sudut kamera tidak diketahui'}
        </p>
        <div className="grid grid-cols-3 gap-2" data-dashboard-latest>
          {keys.map((k) => {
            const m = latest.metrics.find((x) => x.key === k.key)
            const c = result?.metrics.find((x) => x.key === k.key)
            return (
              <div key={k.key} className="min-w-0 rounded-xl bg-surface-2 px-2.5 py-2" data-latest-metric={k.key}>
                <p className="truncate text-[11px] text-ink-3">{SHORT[k.short] ?? k.short}</p>
                <p className="truncate text-base font-semibold tabular-nums text-ink">{m && m.value !== null ? fmtWithUnit(m.value, m.unit) : '—'}</p>
                {m && (
                  <p className="flex items-center gap-1 text-[10px] text-ink-3">
                    <span className={cn('size-1.5 rounded-full', DOT[m.confidence])} aria-hidden />
                    {CONF[m.confidence]}
                  </p>
                )}
                {prev && (
                  <p className={cn('mt-0.5 truncate text-[11px]', c?.status === 'changed' ? 'font-semibold text-ink' : 'text-ink-3')} data-delta={c?.status ?? 'not-compared'}>
                    {c?.status === 'changed' && c.delta !== null
                      ? `${c.delta > 0 ? '▲ +' : '▼ −'}${fmtNum(Math.abs(c.delta), c.unit)}${c.unit === '°' ? '°' : ` ${c.unit}`}`
                      : c?.status === 'no-change'
                        ? 'dalam variasi'
                        : 'tidak dibandingkan'}
                  </p>
                )}
              </div>
            )
          })}
        </div>
        {prev && (
          <p className="mt-2 text-[11px] text-ink-3">
            {reason && <span className="block text-warn">Sebagian sebanding: {reason}</span>}
            Hanya sudut kamera yang sama &amp; confidence High/Medium. Naik/turun belum tentu berarti membaik.
          </p>
        )}
      </div>
    </Card>
  )
}
