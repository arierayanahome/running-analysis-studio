import { ArrowLeft, GitCompareArrows, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { formatDate } from '../../lib/format'
import { runDisplayName } from '../../modules/activities'
import { formatPace } from '../../modules/journal'
import { formatDuration, getActivePlan } from '../../modules/plan'
import { getDb, useLiveQuery } from '../../modules/storage'
import type { Activity, ActivityStream, RunType } from '../../modules/storage/types'
import { compareRuns, RUN_TYPE_LABEL, STEADY_TYPES, type CompareSide, type RunComparison } from '../../modules/streams'
import { runTypeOf, runTypeRef } from '../home/runTypes'

const C = { a: 'var(--color-sky)', b: 'var(--color-volt)', grid: 'var(--color-line)', axis: 'var(--color-ink-3)', surface: 'var(--color-surface-2)' }

async function load(ida: string, idb: string): Promise<RunComparison | string> {
  const db = getDb()
  const [all, plan, sa, sb] = await Promise.all([db.activities.toArray(), getActivePlan(db), db.activityStreams.get(ida), db.activityStreams.get(idb)])
  const aa = all.find((x) => x.id === ida)
  const ab = all.find((x) => x.id === idb)
  if (!aa || !ab) return 'Salah satu lari tidak ditemukan (mungkin sudah dihapus).'
  if (!sa || !sb) return 'Kedua lari perlu rekaman detail (GPX) untuk dibandingkan.'
  const ref = runTypeRef(plan, all, Date.now())
  const side = (activity: Activity, stream: ActivityStream) => ({ activity, stream, type: runTypeOf(activity, stream, ref)! })
  return compareRuns(side(aa, sa), side(ab, sb))
}

const sign = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '±')
const dPace = (a: number | null, b: number | null) => (a === null || b === null ? '—' : `${sign(b - a)}${formatPace(Math.abs(b - a))}`)
const dNum = (a: number | null | undefined, b: number | null | undefined, unit = '', digits = 0) =>
  a === null || a === undefined || b === null || b === undefined ? '—' : `${sign(b - a)}${Math.abs(b - a).toLocaleString('id-ID', { maximumFractionDigits: digits })}${unit}`

/** Bandingkan 2 lari berdampingan: A = lebih lama, B = lebih baru. */
export default function RunCompare({ a, b }: { a: string; b: string }) {
  const q = useLiveQuery(() => load(a, b), [a, b])
  const back = (
    <a href={hrefFor('runs', b)} className="inline-flex items-center gap-1 text-sm text-ink-2">
      <ArrowLeft size={15} aria-hidden /> Kembali ke detail lari
    </a>
  )
  if (q.status === 'loading') return <p className="py-6 text-center text-sm text-ink-3">Memuat…</p>
  if (q.status === 'error')
    return (
      <p role="alert" className="text-sm text-bad">
        Gagal membaca database: {q.error.message}
      </p>
    )
  if (typeof q.data === 'string')
    return (
      <div className="space-y-3">
        {back}
        <Card>
          <p className="text-sm text-ink-2" data-compare-error>
            {q.data}
          </p>
        </Card>
      </div>
    )
  const c = q.data
  return (
    <div className="space-y-3" data-compare>
      {back}
      <h2 className="flex items-center gap-2 text-lg font-semibold text-ink">
        <GitCompareArrows size={18} aria-hidden /> Bandingkan 2 lari
      </h2>
      <div className="grid grid-cols-2 gap-2">
        <Who s={c.a} tag="A · lebih lama" color={C.a} />
        <Who s={c.b} tag="B · lebih baru" color={C.b} />
      </div>
      <Caveats c={c} />
      <SummaryTable c={c} />
      <SameConditions c={c} />
      <Overlay c={c} />
      <SplitsTable c={c} />
    </div>
  )
}

function Who({ s, tag, color }: { s: CompareSide; tag: string; color: string }) {
  return (
    <a href={hrefFor('runs', s.activity.id)} className="rounded-2xl border border-line bg-surface p-3">
      <p className="text-[11px] font-medium" style={{ color }}>
        {tag}
      </p>
      <p className="truncate text-sm font-medium text-ink">{runDisplayName(s.activity)}</p>
      <p className="text-xs text-ink-2">{formatDate(s.activity.date)}</p>
      <p className="mt-1 text-xs text-ink">
        {RUN_TYPE_LABEL[s.type]}
        {s.activity.runType ? '' : <span className="text-ink-3"> (saran)</span>}
      </p>
    </a>
  )
}

function Caveats({ c }: { c: RunComparison }) {
  return (
    <ul className="space-y-1 rounded-xl bg-warn/10 p-3 text-xs text-ink-2" data-compare-caveats>
      {c.caveats.map((t) => (
        <li key={t} className="flex gap-1.5">
          <TriangleAlert size={12} className="mt-0.5 shrink-0 text-warn" aria-hidden /> {t}
        </li>
      ))}
    </ul>
  )
}

function SummaryTable({ c }: { c: RunComparison }) {
  const A = c.a.an
  const B = c.b.an
  const hrA = c.a.activity.avgHr ?? A.hr?.avg
  const hrB = c.b.activity.avgHr ?? B.hr?.avg
  const steady = (t: RunType) => STEADY_TYPES.has(t)
  const decA = steady(c.a.type) ? (A.decoupling?.pct ?? null) : null
  const decB = steady(c.b.type) ? (B.decoupling?.pct ?? null) : null
  const best = (an: typeof A) => an.best.find((x) => x.distM === 1000)?.timeSec ?? null
  const rows: [string, string, string, string][] = [
    ['Jarak', `${(A.distanceM / 1000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} km`, `${(B.distanceM / 1000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} km`, dNum(A.distanceM / 1000, B.distanceM / 1000, ' km', 2)],
    ['Pace rata-rata', A.avgPaceSec ? formatPace(A.avgPaceSec) : '—', B.avgPaceSec ? formatPace(B.avgPaceSec) : '—', dPace(A.avgPaceSec, B.avgPaceSec)],
    ['Waktu bergerak', formatDuration(A.movingSec), formatDuration(B.movingSec), `${sign(B.movingSec - A.movingSec)}${formatDuration(Math.abs(B.movingSec - A.movingSec))}`],
    ['HR rata-rata', hrA ? `${hrA}` : '—', hrB ? `${hrB}` : '—', dNum(hrA, hrB)],
    ['HR maks', A.hr ? `${A.hr.max}` : '—', B.hr ? `${B.hr.max}` : '—', dNum(A.hr?.max, B.hr?.max)],
    ['Cadence', A.cad ? `${A.cad.avg}` : '—', B.cad ? `${B.cad.avg}` : '—', dNum(A.cad?.avg, B.cad?.avg, ' spm')],
    ['Naik', A.ele ? `${A.ele.gain} m` : '—', B.ele ? `${B.ele.gain} m` : '—', dNum(A.ele?.gain, B.ele?.gain, ' m')],
    ['1 km tercepat', best(A) ? formatDuration(best(A)!) : '—', best(B) ? formatDuration(best(B)!) : '—', dPace(best(A), best(B))],
    ['Decoupling', decA !== null ? `${decA.toLocaleString('id-ID')}%` : '—', decB !== null ? `${decB.toLocaleString('id-ID')}%` : '—', dNum(decA, decB, ' poin', 1)],
  ]
  return (
    <Card title="Ringkasan">
      <table className="w-full text-sm tabular-nums" data-compare-summary>
        <thead>
          <tr className="text-left text-xs text-ink-3">
            <th className="py-1 font-normal" />
            <th className="font-normal" style={{ color: C.a }}>
              A
            </th>
            <th className="font-normal" style={{ color: C.b }}>
              B
            </th>
            <th className="text-right font-normal">B − A</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map(([k, x, y, d]) => (
            <tr key={k}>
              <td className="py-1.5 text-ink-2">{k}</td>
              <td className="text-ink">{x}</td>
              <td className="text-ink">{y}</td>
              <td className="text-right text-ink-2">{d}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-ink-3">Pace per km: minus = B lebih cepat. Decoupling hanya untuk lari rata. Selisih adalah fakta, bukan nilai.</p>
    </Card>
  )
}

function SameConditions({ c }: { c: RunComparison }) {
  if (!c.sameHr && !c.samePace) return null
  return (
    <Card title="Di kondisi yang sama">
      <div className="space-y-2 text-sm" data-compare-same>
        {c.sameHr && (
          <p className="text-ink" data-compare-same-hr>
            Di HR {c.sameHr.band[0]}–{c.sameHr.band[1] - 1}: A {formatPace(c.sameHr.paceA)} → B <b>{formatPace(c.sameHr.paceB)}</b> /km ({dPace(c.sameHr.paceA, c.sameHr.paceB)})
          </p>
        )}
        {c.samePace && (
          <p className="text-ink" data-compare-same-pace>
            Di pace {formatPace(c.samePace.band[0])}–{formatPace(c.samePace.band[1])}: HR A {c.samePace.hrA} → B <b>{c.samePace.hrB}</b> ({dNum(c.samePace.hrA, c.samePace.hrB, ' bpm')})
          </p>
        )}
        <p className="text-xs text-ink-3">Hanya bagian lari (tanpa jalan & 5 menit pertama) dengan ≥ 5 menit data di rentang itu pada kedua lari. Ini perbandingan paling adil antar dua lari rata.</p>
      </div>
    </Card>
  )
}

type M = 'pace' | 'hr' | 'cad'
function Overlay({ c }: { c: RunComparison }) {
  const avail = (['pace', 'hr', 'cad'] as M[]).filter((m) => c.overlay.some((p) => p[`${m}A`] !== null && p[`${m}B`] !== null))
  const [metric, setMetric] = useState<M>('pace')
  const m = avail.includes(metric) ? metric : 'pace'
  const data = useMemo(() => c.overlay.map((p) => ({ km: p.km, A: p[`${m}A`], B: p[`${m}B`] })), [c, m])
  const vals = data.flatMap((d) => [d.A, d.B]).filter((v): v is number => v !== null)
  if (!vals.length) return null
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  const fmt = (v: number) => (m === 'pace' ? formatPace(v) : `${Math.round(v)}`)
  const LABEL: Record<M, string> = { pace: 'Pace', hr: 'HR', cad: 'Cadence' }
  return (
    <Card title="Grafik sepanjang jarak">
      <div role="group" aria-label="Pilih grafik banding" className="mb-2 flex gap-1.5">
        {avail.map((k) => (
          <button key={k} type="button" aria-pressed={k === m} onClick={() => setMetric(k)} className={`rounded-full border px-3 py-1 text-xs ${k === m ? 'border-volt text-ink' : 'border-line text-ink-3'}`}>
            {LABEL[k]}
          </button>
        ))}
      </div>
      <div className="h-52" data-compare-chart={m}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={C.grid} vertical={false} />
            <XAxis dataKey="km" type="number" domain={[0, 'dataMax']} tickFormatter={(v: number) => `${v} km`} tick={{ fill: C.axis, fontSize: 10 }} tickLine={false} axisLine={false} />
            <YAxis reversed={m === 'pace'} domain={[Math.floor(lo - (hi - lo) * 0.1), Math.ceil(hi + (hi - lo) * 0.1)]} tickFormatter={fmt} tick={{ fill: C.axis, fontSize: 10 }} width={40} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={{ background: C.surface, border: `1px solid ${C.grid}`, borderRadius: 8, fontSize: 12 }} formatter={(v, n) => [v === null || v === undefined ? '—' : fmt(Number(v)), String(n)]} labelFormatter={(l) => `${l} km`} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Line type="monotone" dataKey="A" stroke={C.a} strokeWidth={1.8} dot={false} connectNulls isAnimationActive={false} />
            <Line type="monotone" dataKey="B" stroke={C.b} strokeWidth={1.8} dot={false} connectNulls isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {m === 'pace' && <p className="mt-1 text-xs text-ink-3">Atas = lebih cepat. Lonjakan pendek bisa karena sinyal GPS, belokan, atau berhenti.</p>}
    </Card>
  )
}

function SplitsTable({ c }: { c: RunComparison }) {
  return (
    <Card title="Split per km">
      <table className="w-full text-sm tabular-nums" data-compare-splits>
        <thead>
          <tr className="text-left text-xs text-ink-3">
            <th className="py-1 font-normal">Km</th>
            <th className="font-normal" style={{ color: C.a }}>
              Pace A
            </th>
            <th className="font-normal" style={{ color: C.b }}>
              Pace B
            </th>
            <th className="font-normal">B − A</th>
            <th className="text-right font-normal">HR A / B</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {c.splits.map((s) => (
            <tr key={s.km}>
              <td className="py-1.5 text-ink-3">{s.label}</td>
              <td className="text-ink">{s.paceA !== null ? formatPace(s.paceA) : '—'}</td>
              <td className="text-ink">{s.paceB !== null ? formatPace(s.paceB) : '—'}</td>
              <td className="text-ink-2">{dPace(s.paceA, s.paceB)}</td>
              <td className="text-right text-ink-2">
                {s.hrA ?? '—'} / {s.hrB ?? '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}
