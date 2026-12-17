import { LineChart as LineIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import type { NameType, ValueType } from 'recharts/types/component/DefaultTooltipContent'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { CONFIDENCE } from '../../components/ui/ConfidenceBadge'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { CAMERA_ANGLE_LABEL } from '../../lib/labels'
import { angleGroups, buildSeries, chartableKeys, loadSessionsWithMetrics, type AngleGroup, type SeriesPoint } from '../../modules/progress'
import { getDb, useLiveQuery } from '../../modules/storage'
import { DOT, fmtWithUnit, HistoryNav } from './shared'

/** Warna token tema (Recharts butuh nilai warna nyata untuk SVG). */
const C = { line: 'var(--color-volt)', grid: 'var(--color-line)', axis: 'var(--color-ink-3)', surface: 'var(--color-surface)', high: 'var(--color-ok)', medium: 'var(--color-warn)', low: 'var(--color-low)' }

interface Row {
  i: number
  label: string
  /** titik High/Medium (garis) */
  v: number | null
  /** titik Low (cincin, tanpa garis) */
  lo: number | null
  p: SeriesPoint
}

const shortDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })

/** Pilihan bertahan selama aplikasi terbuka. */
const saved: { angle: AngleGroup | null; key: string | null } = { angle: null, key: null }
const remember = (patch: Partial<typeof saved>) => Object.assign(saved, patch)

export function ProgressPage() {
  const q = useLiveQuery(() => loadSessionsWithMetrics(getDb(), {}), [])
  const list = useMemo(() => (q.status === 'ready' ? q.data.filter((s) => s.metrics.length > 0) : []), [q])
  const groups = useMemo(() => angleGroups(list), [list])
  const [angleSel, setAngleSel] = useState<AngleGroup | null>(saved.angle)
  const angle = groups.find((g) => g.angle === angleSel)?.angle ?? groups[0]?.angle ?? null
  const keys = useMemo(() => (angle ? chartableKeys(list, angle) : []), [list, angle])
  const [keySel, setKeySel] = useState<string | null>(saved.key)
  const metricKey = keys.find((k) => k.key === keySel)?.key ?? keys.find((k) => k.key === 'cadence')?.key ?? keys[0]?.key ?? null
  const meta = keys.find((k) => k.key === metricKey)
  const series = useMemo(() => (angle && metricKey ? buildSeries(list, metricKey, angle) : []), [list, angle, metricKey])
  const rows: Row[] = series.map((p, i) => ({ i, label: shortDate(p.date), v: p.usable ? p.value : null, lo: !p.usable && p.value !== null ? p.value : null, p }))
  const usableCount = series.filter((p) => p.usable).length

  const pickAngle = (a: AngleGroup) => {
    remember({ angle: a })
    setAngleSel(a)
  }
  const pickKey = (k: string) => {
    remember({ key: k })
    setKeySel(k)
  }

  return (
    <div className="space-y-3">
      <PageHeader eyebrow="Progress Tracker" title="Riwayat" />
      <HistoryNav active="progress" />

      {q.status === 'loading' && <p className="py-6 text-center text-sm text-ink-3">Memuat…</p>}
      {q.status === 'ready' && !angle && (
        <Card>
          <EmptyState icon={<LineIcon size={22} />} title="Belum ada data" description="Grafik progres muncul setelah ada sesi dengan metrik biomekanika." />
        </Card>
      )}

      {angle && (
        <>
          <div data-no-swipe className="space-y-2">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Sudut kamera">
              {groups.map((g) => (
                <button
                  key={g.angle}
                  type="button"
                  aria-pressed={g.angle === angle}
                  onClick={() => pickAngle(g.angle)}
                  className={cn('h-9 rounded-full border px-3.5 text-sm', g.angle === angle ? 'border-volt/50 bg-volt/10 text-volt' : 'border-line text-ink-2')}
                >
                  {CAMERA_ANGLE_LABEL[g.angle]} <span className="text-ink-3">· {g.count}</span>
                </button>
              ))}
            </div>
            {keys.length > 0 && (
              <>
                <label htmlFor="metric-select" className="sr-only">
                  Metrik
                </label>
                <select
                  id="metric-select"
                  value={metricKey ?? ''}
                  onChange={(e) => pickKey(e.target.value)}
                  className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                >
                  {keys.map((k) => (
                    <option key={k.key} value={k.key}>
                      {k.label} ({k.points} sesi)
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>

          <Card title={meta?.label ?? 'Metrik'} icon={<LineIcon size={14} aria-hidden />}>
            {usableCount < 2 ? (
              <p data-chart-empty className="py-4 text-sm text-ink-2">
                Butuh minimal 2 sesi {CAMERA_ANGLE_LABEL[angle].toLowerCase()} dengan confidence High/Medium untuk metrik ini
                {usableCount === 1 ? ' (baru ada 1).' : '.'}
              </p>
            ) : (
              <div data-chart className="h-56" role="img" aria-label={`Grafik ${meta?.label ?? ''} per sesi`}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
                    <CartesianGrid stroke={C.grid} vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: C.axis, fontSize: 11 }} tickLine={false} axisLine={{ stroke: C.grid }} interval="preserveStartEnd" />
                    <YAxis
                      tick={{ fill: C.axis, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={44}
                      domain={['auto', 'auto']}
                      unit={meta?.unit === '°' ? '°' : ''}
                    />
                    <Tooltip content={TooltipBox} cursor={{ stroke: C.axis, strokeDasharray: '3 3' }} />
                    <Line
                      dataKey="v"
                      stroke={C.line}
                      strokeWidth={2}
                      connectNulls
                      isAnimationActive={false}
                      dot={(props) => <Dot key={props.index} {...props} />}
                      activeDot={{ r: 6, stroke: C.surface, strokeWidth: 2, fill: C.line }}
                    />
                    <Line
                      dataKey="lo"
                      stroke="none"
                      isAnimationActive={false}
                      dot={(props) => <LowRing key={`lo-${props.index}`} cx={props.cx} cy={props.cy} />}
                      activeDot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-3">
              <span className="inline-flex items-center gap-1">
                <span className="size-2.5 rounded-full bg-ok" aria-hidden /> High
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="size-2.5 rounded-full bg-warn" aria-hidden /> Medium
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="size-2.5 rounded-full border-2 border-low" aria-hidden /> Low (tidak disambung garis)
              </span>
            </div>
          </Card>

          {series.length > 0 && (
            <Card title="Data per sesi">
              <table className="w-full text-sm" data-table>
                <thead>
                  <tr className="text-left text-[11px] text-ink-3">
                    <th className="pb-1 font-normal">Tanggal</th>
                    <th className="pb-1 text-right font-normal">Nilai</th>
                    <th className="pb-1 text-right font-normal">Confidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {[...series].reverse().map((p) => (
                    <tr key={p.sessionId}>
                      <td className="py-1.5">
                        <a href={hrefFor('history', p.sessionId)} className="text-ink underline decoration-line underline-offset-2">
                          {formatDate(p.date)}
                        </a>
                      </td>
                      <td className="py-1.5 text-right tabular-nums text-ink">{p.value === null ? 'Tidak diketahui' : fmtWithUnit(p.value, meta?.unit ?? '')}</td>
                      <td className="py-1.5 text-right text-xs text-ink-2">
                        <span className="inline-flex items-center gap-1">
                          <span className={cn('size-1.5 rounded-full', DOT[p.confidence])} aria-hidden />
                          {CONFIDENCE[p.confidence].label}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          <p className="px-1 text-xs text-ink-3">
            Grafik hanya memuat sesi dengan sudut kamera yang sama ({CAMERA_ANGLE_LABEL[angle]}). FPS, kamera bergerak, dan kualitas video bisa tetap
            berbeda antar-sesi — buka Bandingkan untuk catatan keterbandingannya. Pola di beberapa sesi lebih bermakna daripada satu titik.
          </p>
        </>
      )}
    </div>
  )
}

function Dot(props: { cx?: number; cy?: number; payload?: Row }) {
  const { cx, cy, payload } = props
  if (cx == null || cy == null || !payload || payload.v === null) return null
  const fill = payload.p.confidence === 'high' ? C.high : C.medium
  return <circle cx={cx} cy={cy} r={5} fill={fill} stroke={C.surface} strokeWidth={2} />
}

function LowRing({ cx, cy }: { cx?: number; cy?: number }) {
  if (cx == null || cy == null) return <g />
  return <circle cx={cx} cy={cy} r={5} fill={C.surface} stroke={C.low} strokeWidth={2} />
}

function TooltipBox({ active, payload }: TooltipContentProps<ValueType, NameType>) {
  const row = active ? (payload?.[0]?.payload as Row | undefined) : undefined
  if (!row) return null
  const p = row.p
  return (
    <div className="rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs shadow-lg">
      <p className="text-ink-3">{formatDate(p.date)}</p>
      <p className="font-medium tabular-nums text-ink">{p.value === null ? 'Tidak diketahui' : p.value.toLocaleString('id-ID', { maximumFractionDigits: 1 })}</p>
      <p className="text-ink-2">{CONFIDENCE[p.confidence].label}</p>
    </div>
  )
}
