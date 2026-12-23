import { Target } from 'lucide-react'
import { useMemo, useState } from 'react'
import { CartesianGrid, ComposedChart, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { useToday } from '../../lib/today'
import { formatPace } from '../../modules/journal'
import { compareSplits, formatPaceRange, isIntervalWorkout, workoutTarget, type SplitVsRow } from '../../modules/plan'
import type { PlanWorkout } from '../../modules/storage/types'
import { useLiveQuery } from '../../modules/storage'
import type { StreamAnalysis } from '../../modules/streams'
import { loadPhysioBase } from '../physio/load'

const C = { pace: 'var(--color-volt)', hr: 'var(--color-bad)', band: 'var(--color-ok)', grid: 'var(--color-line)', axis: 'var(--color-ink-3)', surface: 'var(--color-surface-2)' }
type M = 'hr' | 'pace'

/** Lari vs target sesi di jadwal: pace & HR per km sebagai garis, target sebagai pita. */
export function TargetVsCard({ an, workout }: { an: StreamAnalysis; workout: PlanWorkout }) {
  const today = useToday()
  const q = useLiveQuery(() => loadPhysioBase(today), [today])
  const bounds = q.status === 'ready' && q.data.zones ? q.data.zones.bounds : null
  const t = useMemo(() => workoutTarget(workout, bounds), [workout, bounds])
  const vs = useMemo(() => compareSplits(an.splits, t), [an, t])
  const hasHr = vs.rows.some((r) => r.hr !== null)
  const hasPace = vs.rows.some((r) => r.pace !== null)
  const avail = ([hasHr && 'hr', hasPace && 'pace'] as const).filter((x): x is M => !!x)
  const [pick, setPick] = useState<M>('hr')
  const m: M | null = avail.includes(pick) ? pick : (avail[0] ?? null)
  if (q.status === 'loading' || vs.rows.length < 2 || !m) return null

  const band = m === 'hr' ? t.hr : t.pace
  const vals = [...vs.rows.map((r) => r[m]).filter((v): v is number => v !== null), ...(band ?? [])]
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  const pad = Math.max(m === 'hr' ? 3 : 5, (hi - lo) * 0.12)
  const fmt = (v: number) => (m === 'pace' ? formatPace(v) : String(Math.round(v)))
  const interval = isIntervalWorkout(workout)

  return (
    <Card title="Target vs real" icon={<Target size={14} aria-hidden />}>
      <p className="text-xs text-ink-2" data-target-session>
        Sesi: <b className="text-ink">{workout.title}</b>
        {t.pace ? ` · pace ${formatPaceRange(t.pace)}` : ''}
        {t.hr ? ` · HR ${t.hr[0]}–${t.hr[1]} bpm${t.hrFrom === 'zona' ? ' (dari zona HR)' : ''}` : ''}
      </p>
      <div className="mt-2 flex gap-1.5" role="group" aria-label="Pilih grafik target" data-no-swipe>
        {avail.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === m}
            onClick={() => setPick(k)}
            className={`rounded-lg border px-2.5 py-1 text-xs ${k === m ? 'border-volt bg-volt/15 text-ink' : 'border-line text-ink-2'}`}
            data-target-tab={k}
          >
            {k === 'hr' ? 'HR' : 'Pace'}
          </button>
        ))}
      </div>
      <div className="mt-2 h-48" data-target-chart={m} data-target-band={band ? `${band[0]}-${band[1]}` : 'none'}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={vs.rows} margin={{ top: 6, right: 8, bottom: 0, left: -10 }}>
            <CartesianGrid stroke={C.grid} vertical={false} />
            {band && <ReferenceArea y1={band[0]} y2={band[1]} fill={C.band} fillOpacity={0.18} stroke={C.band} strokeOpacity={0.5} strokeDasharray="4 3" ifOverflow="extendDomain" />}
            <XAxis dataKey="x" type="number" domain={['dataMin', 'dataMax']} tick={{ fill: C.axis, fontSize: 11 }} tickLine={false} axisLine={{ stroke: C.grid }} allowDecimals={false} unit=" km" />
            <YAxis domain={[Math.floor(lo - pad), Math.ceil(hi + pad)]} reversed={m === 'pace'} tick={{ fill: C.axis, fontSize: 11 }} tickLine={false} axisLine={false} width={46} tickFormatter={fmt} />
            <Tooltip
              contentStyle={{ background: C.surface, border: `1px solid ${C.grid}`, borderRadius: 8, fontSize: 12 }}
              labelFormatter={(_, p) => (p?.[0]?.payload as SplitVsRow | undefined)?.label ?? ''}
              formatter={(v) => [`${fmt(Number(v))} ${m === 'pace' ? '/km' : 'bpm'}`, 'Real']}
            />
            <Line dataKey={m} stroke={m === 'hr' ? C.hr : C.pace} strokeWidth={2} dot={{ r: 2.5 }} connectNulls={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-3">
        <span className="flex items-center gap-1">
          <i className="block h-0.5 w-4 rounded" style={{ background: m === 'hr' ? C.hr : C.pace }} /> Real per km
        </span>
        <span className="flex items-center gap-1">
          <i className="block h-2.5 w-4 rounded-sm border border-dashed" style={{ borderColor: C.band, background: 'color-mix(in srgb, var(--color-ok) 18%, transparent)' }} /> Target
        </span>
        {m === 'pace' && <span>atas = lebih cepat</span>}
      </p>
      <ul className="mt-2 space-y-1 text-sm text-ink" data-target-summary>
        {m === 'hr' &&
          (vs.hr ? (
            <li data-target-hr={`${vs.hr.in}/${vs.hr.n}`}>
              HR di target <b className="tabular-nums">{vs.hr.in}</b> dari {vs.hr.n} km
              {vs.hr.high > 0 && (
                <span className="text-ink-2">
                  {' '}
                  · di atas target {vs.hr.high} km, mulai {vs.hr.firstHigh}
                </span>
              )}
              {vs.hr.low > 0 && <span className="text-ink-2"> · di bawah target {vs.hr.low} km</span>}
            </li>
          ) : (
            <li className="text-ink-2" data-target-hr-none>
              Target HR belum ada.{' '}
              {!bounds && (
                <a href={hrefFor('runs', 'progress', 'physio')} className="underline">
                  Isi HR maks di Progres
                </a>
              )}
            </li>
          ))}
        {m === 'pace' &&
          (vs.pace ? (
            <li data-target-pace={`${vs.pace.in}/${vs.pace.n}`}>
              Pace di target <b className="tabular-nums">{vs.pace.in}</b> dari {vs.pace.n} km
              {vs.pace.fast > 0 && <span className="text-ink-2"> · lebih cepat {vs.pace.fast} km</span>}
              {vs.pace.slow > 0 && <span className="text-ink-2"> · lebih lambat {vs.pace.slow} km</span>}
            </li>
          ) : (
            <li className="text-ink-2" data-target-pace-none>
              Sesi ini tidak punya target pace (pakai rasa usaha).
            </li>
          ))}
      </ul>
      <p className="mt-1.5 text-xs text-ink-3">
        {interval ? 'Sesi interval: rata-rata per km mencampur repetisi & istirahat, jadi garis wajar keluar-masuk pita. ' : ''}
        Toleransi pace ±5 dtk/km, HR ±2 bpm. Hanya informasi, bukan penilaian.
      </p>
    </Card>
  )
}
