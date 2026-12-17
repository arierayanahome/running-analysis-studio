import { Activity, LineChart } from 'lucide-react'
import { useMemo } from 'react'
import { hrefFor as href, navigate } from '../../app/router'
import { SUMMARY, SummaryTile, toItems } from '../../components/metrics/MetricItems'
import { Card } from '../../components/ui/Card'
import { formatDate } from '../../lib/format'
import { CAMERA_ANGLE_LABEL } from '../../lib/labels'
import { buildSeries, loadSessionsWithMetrics, type AngleGroup } from '../../modules/progress'
import { getDb } from '../../modules/storage/db'
import { useLiveQuery } from '../../modules/storage/useLiveQuery'
import { fmtWithUnit, KEY_METRICS, viewOfAngle } from '../progress/shared'
import { Sparkline } from '../progress/Sparkline'

/** Sesi terakhir yang punya metrik — dipakai kartu biomekanika & tren. */
function useRecent() {
  return useLiveQuery(() => loadSessionsWithMetrics(getDb(), {}, 60), [])
}

export function LatestBiomechanics() {
  const q = useRecent()
  const latest = q.status === 'ready' ? (q.data.find((s) => s.metrics.length > 0) ?? null) : null
  const items = useMemo(() => (latest ? toItems(latest.metrics) : []), [latest])
  const view = latest ? viewOfAngle(latest.session.cameraAngle) : null
  return (
    <Card
      title="Teknik lari (video)"
      icon={<Activity size={14} aria-hidden />}
      action={
        latest ? (
          <a href={href('history', latest.session.id)} className="text-xs font-medium text-volt">
            Laporan
          </a>
        ) : undefined
      }
    >
      {latest && view ? (
        <>
          <p className="mb-2 text-xs text-ink-2">
            {formatDate(latest.session.date)} · {CAMERA_ANGLE_LABEL[latest.session.cameraAngle]}
          </p>
          <div className="grid grid-cols-2 gap-2" data-dashboard-latest>
            {SUMMARY[view].map((t) => (
              <SummaryTile key={t.key} title={t.title} it={items.find((it) => it.key === t.key)} onOpen={() => navigate('history', latest.session.id)} />
            ))}
          </div>
        </>
      ) : (
        <div className="flex items-center justify-between gap-3" data-home-video-empty>
          <p className="text-xs text-ink-2">Belum ada analisa video. Metrik postur, tungkai, lengan & gait muncul setelah analisa pertama — dengan label confidence.</p>
          <a href={href('analysis')} className="shrink-0 rounded-lg border border-line px-2.5 py-1.5 text-xs text-ink-2">
            Analisa
          </a>
        </div>
      )}
    </Card>
  )
}

export function TechniqueTrend() {
  const q = useRecent()
  const list = useMemo(() => (q.status === 'ready' ? q.data.filter((s) => s.metrics.length > 0) : []), [q])
  const latest = list[0]
  const angle = latest && latest.session.cameraAngle !== 'unknown' ? (latest.session.cameraAngle as AngleGroup) : null
  const view = angle ? viewOfAngle(angle) : null
  const trends = useMemo(
    () =>
      angle && view
        ? KEY_METRICS[view].slice(0, 2).map((k) => {
            const pts = buildSeries(list, k.key, angle).filter((p) => p.usable && p.value !== null)
            const unit = list.flatMap((s) => s.metrics).find((m) => m.key === k.key)?.unit ?? ''
            return { ...k, values: pts.map((p) => p.value!), unit }
          })
        : [],
    [list, angle, view],
  )
  const enough = trends.some((t) => t.values.length >= 2)
  if (!enough) return null
  return (
    <Card
      title="Perkembangan teknik"
      icon={<LineChart size={14} aria-hidden />}
      action={
        enough ? (
          <a href={href('history', 'progress')} className="text-xs font-medium text-volt">
            Grafik
          </a>
        ) : undefined
      }
    >
      {enough && angle && (
        <div className="space-y-3" data-dashboard-trend>
          {trends.map((t) => (
            <div key={t.key} className="flex items-center gap-3">
              <div className="w-28 shrink-0">
                <p className="text-xs text-ink-3">{t.short}</p>
                <p className="text-sm font-medium tabular-nums text-ink">{t.values.length ? fmtWithUnit(t.values.at(-1)!, t.unit) : '—'}</p>
              </div>
              <div className="min-w-0 flex-1">
                {t.values.length >= 2 ? (
                  <Sparkline values={t.values} label={`${t.short}: ${t.values.length} sesi`} />
                ) : (
                  <p className="text-xs text-ink-3">Belum cukup data</p>
                )}
              </div>
              <span className="w-12 shrink-0 text-right text-[11px] text-ink-3">{t.values.length} sesi</span>
            </div>
          ))}
          <p className="text-[11px] text-ink-3">
            Hanya sesi {CAMERA_ANGLE_LABEL[angle].toLowerCase()} dengan confidence High/Medium. Garis naik/turun belum tentu berarti teknik membaik.
          </p>
        </div>
      )}
    </Card>
  )
}
