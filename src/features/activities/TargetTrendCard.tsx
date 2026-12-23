import { useMemo, useState } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { useToday } from '../../lib/today'
import { formatPace } from '../../modules/journal'
import { getActivePlan, weeklyHrNote, weeklyTargetVs } from '../../modules/plan'
import { getDb, useLiveQuery } from '../../modules/storage'
import { loadPhysioBase } from '../physio/load'

const C = { pace: 'var(--color-volt)', hr: 'var(--color-bad)', band: 'var(--color-ok)', grid: 'var(--color-line)', axis: 'var(--color-ink-3)', surface: 'var(--color-surface-2)' }
type M = 'hr' | 'pace'

async function load(today: string) {
  const [base, active] = await Promise.all([loadPhysioBase(today), getActivePlan(getDb())])
  return { weeks: active ? weeklyTargetVs(active.workouts, base.activities, base.zones?.bounds ?? null, today) : null }
}

const weekLabel = (week: string) => `${Number(week.slice(8, 10))}/${Number(week.slice(5, 7))}`

/** Progres: HR & pace lari easy/long per minggu dibanding target (pita) dari jadwal. */
export function TargetTrendCard() {
  const today = useToday()
  const q = useLiveQuery(() => load(today), [today])
  const [pick, setPick] = useState<M>('hr')
  const weeks = useMemo(() => (q.status === 'ready' ? q.data.weeks : null), [q])
  if (q.status === 'loading') return <p className="py-4 text-center text-sm text-ink-3">Memuat…</p>
  if (!weeks)
    return (
      <Card>
        <p className="text-sm text-ink-2" data-target-trend-empty>
          Butuh program latihan aktif untuk punya target.{' '}
          <a href={hrefFor('training', 'plan')} className="underline">
            Buka Jadwal
          </a>
        </p>
      </Card>
    )
  const rows = weeks.map((w) => ({ label: weekLabel(w.week), hr: w.hr, hrBand: w.hrBand, pace: w.pace, paceBand: w.paceBand, runs: w.runs }))
  const hasHr = rows.filter((r) => r.hr !== null).length >= 2
  const hasPace = rows.filter((r) => r.pace !== null).length >= 2
  const avail = ([hasHr && 'hr', hasPace && 'pace'] as const).filter((x): x is M => !!x)
  const m: M | null = avail.includes(pick) ? pick : (avail[0] ?? null)
  if (!m)
    return (
      <Card>
        <p className="text-sm text-ink-2" data-target-trend-empty>
          Grafik muncul setelah ada lari easy/long di minimal 2 minggu program.
        </p>
      </Card>
    )
  const bandKey = m === 'hr' ? 'hrBand' : 'paceBand'
  const vals = rows.flatMap((r) => [r[m], ...(r[bandKey] ?? [])]).filter((v): v is number => v !== null)
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  const pad = Math.max(m === 'hr' ? 3 : 5, (hi - lo) * 0.12)
  const fmt = (v: number) => (m === 'pace' ? formatPace(v) : String(Math.round(v)))
  const note = m === 'hr' ? weeklyHrNote(weeks) : null
  return (
    <Card>
      <p className="text-xs text-ink-2">Lari di hari sesi easy & long run, rata-rata per minggu (8 minggu terakhir).</p>
      <div className="mt-2 flex gap-1.5" role="group" aria-label="Pilih grafik tren target" data-no-swipe>
        {avail.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === m}
            onClick={() => setPick(k)}
            className={`rounded-lg border px-2.5 py-1 text-xs ${k === m ? 'border-volt bg-volt/15 text-ink' : 'border-line text-ink-2'}`}
            data-target-trend-tab={k}
          >
            {k === 'hr' ? 'HR' : 'Pace'}
          </button>
        ))}
      </div>
      <div className="mt-2 h-48" data-target-trend={m} data-target-trend-weeks={rows.length}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 6, right: 8, bottom: 0, left: -10 }}>
            <CartesianGrid stroke={C.grid} vertical={false} />
            <XAxis dataKey="label" tick={{ fill: C.axis, fontSize: 11 }} tickLine={false} axisLine={{ stroke: C.grid }} />
            <YAxis domain={[Math.floor(lo - pad), Math.ceil(hi + pad)]} reversed={m === 'pace'} tick={{ fill: C.axis, fontSize: 11 }} tickLine={false} axisLine={false} width={46} tickFormatter={fmt} />
            <Tooltip
              contentStyle={{ background: C.surface, border: `1px solid ${C.grid}`, borderRadius: 8, fontSize: 12 }}
              labelFormatter={(l) => `Minggu ${l}`}
              formatter={(v, name) => {
                const unit = m === 'pace' ? '/km' : 'bpm'
                if (Array.isArray(v)) return [`${fmt(Number(v[0]))}–${fmt(Number(v[1]))} ${unit}`, 'Target']
                return [`${fmt(Number(v))} ${unit}`, name === 'real' ? 'Real' : String(name)]
              }}
            />
            <Area dataKey={bandKey} type="monotone" stroke={C.band} strokeOpacity={0.6} strokeDasharray="4 3" fill={C.band} fillOpacity={0.18} connectNulls isAnimationActive={false} />
            <Line dataKey={m} name="real" stroke={m === 'hr' ? C.hr : C.pace} strokeWidth={2} dot={{ r: 3 }} connectNulls isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-3">
        <span className="flex items-center gap-1">
          <i className="block h-0.5 w-4 rounded" style={{ background: m === 'hr' ? C.hr : C.pace }} /> Real
        </span>
        <span className="flex items-center gap-1">
          <i className="block h-2.5 w-4 rounded-sm border border-dashed" style={{ borderColor: C.band, background: 'color-mix(in srgb, var(--color-ok) 18%, transparent)' }} /> Target
        </span>
        {m === 'pace' && <span>atas = lebih cepat</span>}
      </p>
      {note && (
        <p className="mt-2 text-sm text-ink" data-target-trend-note>
          {note}
        </p>
      )}
      <p className="mt-1.5 text-xs text-ink-3">
        {m === 'hr' ? 'HR easy yang turun di pace yang sama = tanda aerobik membaik. Panas, kurang tidur & tanjakan ikut menaikkan HR.' : 'Pace easy yang lebih cepat dari pita sering bikin lari santai diam-diam jadi berat.'} Target HR dari program atau zona HR.
      </p>
    </Card>
  )
}
