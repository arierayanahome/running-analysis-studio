import { LineChart as LineIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { formatPace } from '../../modules/journal'
import { formatDuration, getActivePlan } from '../../modules/plan'
import { getDb, useLiveQuery } from '../../modules/storage'
import {
  bandOptions,
  bestSeries,
  cadAtPace,
  decouplingSeries,
  hrAtPace,
  listStreamRuns,
  paceAtHr,
  progressRuns,
  recordsOf,
  trendOf,
  type ProgressPoint,
  type ProgressRun,
  type Trend,
} from '../../modules/streams'
import { runTypeOf, runTypeRef } from '../home/runTypes'

type Tab = 'paceHr' | 'hrPace' | 'cad' | 'dec' | 'best'
const TABS: { id: Tab; label: string }[] = [
  { id: 'paceHr', label: 'Pace @ HR' },
  { id: 'hrPace', label: 'HR @ pace' },
  { id: 'cad', label: 'Cadence' },
  { id: 'dec', label: 'Decoupling' },
  { id: 'best', label: 'Segmen' },
]
const C = { line: 'var(--color-volt)', grid: 'var(--color-line)', axis: 'var(--color-ink-3)', surface: 'var(--color-surface-2)' }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const short = (d: string) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`

async function load(): Promise<ProgressRun[]> {
  const db = getDb()
  // 0.11.6: jenis lari dengan acuan pace yang sama dengan halaman lain (dulu tanpa acuan → tempo rata terbaca easy)
  const [pairs, active, activities] = await Promise.all([listStreamRuns(db), getActivePlan(db), db.activities.toArray()])
  const ref = runTypeRef(active, activities, Date.now())
  return progressRuns(pairs.map((p) => ({ ...p, type: runTypeOf(p.activity, p.stream, ref)! })))
}

const TREND_TEXT: Record<NonNullable<Trend['direction']>, { label: string; tone: string }> = {
  better: { label: 'Membaik', tone: 'text-ok' },
  worse: { label: 'Menurun', tone: 'text-warn' },
  flat: { label: 'Relatif sama', tone: 'text-ink-2' },
  up: { label: 'Naik', tone: 'text-ink' },
  down: { label: 'Turun', tone: 'text-ink' },
}

/** Tren progres antar sesi — hanya membandingkan bagian lari yang sebanding. Dimuat terpisah (Recharts). */
export default function ProgressCard() {
  const q = useLiveQuery(load, [])
  const runs = useMemo(() => (q.status === 'ready' ? q.data : []), [q])
  const [picked, setTab] = useState<Tab | null>(null)
  const hrBands = useMemo(() => bandOptions(runs, 'hr'), [runs])
  const paceBands = useMemo(() => bandOptions(runs, 'pace'), [runs])
  // tab awal: yang pertama punya data
  const firstWithData = useMemo<Tab>(() => {
    if (hrBands[0] && paceAtHr(runs, hrBands[0]).length) return 'paceHr'
    if (paceBands[0] && hrAtPace(runs, paceBands[0]).length) return 'hrPace'
    if (decouplingSeries(runs).length) return 'dec'
    if (bestSeries(runs, 1000).length) return 'best'
    return paceBands[0] && cadAtPace(runs, paceBands[0]).length ? 'cad' : 'paceHr'
  }, [runs, hrBands, paceBands])
  const tab = picked ?? firstWithData
  const [hrSel, setHrSel] = useState<number | null>(null)
  const [paceSel, setPaceSel] = useState<number | null>(null)
  const hrBand = hrBands.find((b) => b[0] === hrSel) ?? hrBands[0] ?? null
  const paceBand = paceBands.find((b) => b[0] === paceSel) ?? paceBands[0] ?? null
  const [bestDist, setBestDist] = useState<1000 | 5000>(1000)

  const view = useMemo(() => {
    switch (tab) {
      case 'paceHr': {
        const pts = hrBand ? paceAtHr(runs, hrBand) : []
        return { pts, fmt: (v: number) => `${formatPace(v)} /km`, reversed: true, trend: trendOf(pts, true, { label: 'dtk/km', words: ['lebih cepat', 'lebih lambat'] }), desc: hrBand ? `Pace saat HR ${hrBand[0]}–${hrBand[1] - 1} bpm. Lebih cepat di HR yang sama = aerobik membaik.` : '' }
      }
      case 'hrPace': {
        const pts = paceBand ? hrAtPace(runs, paceBand) : []
        return { pts, fmt: (v: number) => `${v} bpm`, reversed: false, trend: trendOf(pts, true, { label: 'bpm', absolute: true, flatPct: 2, words: ['lebih rendah', 'lebih tinggi'] }), desc: paceBand ? `HR saat pace ${formatPace(paceBand[0])}–${formatPace(paceBand[1])} /km. Lebih rendah di pace yang sama = lebih efisien.` : '' }
      }
      case 'cad': {
        const pts = paceBand ? cadAtPace(runs, paceBand) : []
        return { pts, fmt: (v: number) => `${v} spm`, reversed: false, trend: trendOf(pts, null, { label: 'spm', absolute: true, flatPct: 3 }), desc: paceBand ? `Cadence saat pace ${formatPace(paceBand[0])}–${formatPace(paceBand[1])} /km (semua jenis lari). Tidak ada angka "benar" — catatan untuk dilihat bersama analisa video.` : '' }
      }
      case 'dec': {
        const pts = decouplingSeries(runs)
        return { pts, fmt: (v: number) => `${v.toLocaleString('id-ID')}%`, reversed: false, trend: trendOf(pts, true, { label: 'poin %', absolute: true, flatPct: 1, words: ['lebih kecil', 'lebih besar'] }), desc: 'Decoupling pace:HR pada lari rata ≥ 30 menit dengan HR lengkap. Lebih kecil = HR lebih stabil terhadap pace (daya tahan).' }
      }
      case 'best': {
        const pts = bestSeries(runs, bestDist)
        const rec = recordsOf(pts)
        return {
          pts,
          fmt: (v: number) => formatDuration(v),
          reversed: true,
          trend: { direction: null, changePct: null, note: rec.length ? `Rekor ${bestDist === 1000 ? '1 km' : '5 km'}: ${formatDuration(rec.at(-1)!.value)} (${short(rec.at(-1)!.date)}). Pecah rekor ${rec.length}×. Segmen tercepat tergantung jenis lari (fartlek/tempo vs easy) — catatan, bukan tren kebugaran.` : 'Belum ada lari sepanjang ini.' } as Trend,
          desc: `Segmen ${bestDist === 1000 ? '1 km' : '5 km'} tercepat di tiap lari (waktu bergerak).`,
        }
      }
    }
  }, [tab, runs, hrBand, paceBand, bestDist])

  if (q.status !== 'ready' || runs.length === 0) return null
  return (
    <Card title="Tren progres" icon={<LineIcon size={14} aria-hidden />}>
      <div data-progress data-progress-tab={tab}>
        <div role="tablist" aria-label="Jenis tren" className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto pb-1">
          {TABS.map((t) => (
            <button key={t.id} role="tab" type="button" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`shrink-0 rounded-full px-3 py-1.5 text-xs ${tab === t.id ? 'bg-volt text-volt-ink' : 'bg-surface-2 text-ink-2'}`}>
              {t.label}
            </button>
          ))}
        </div>

        {(tab === 'paceHr' || tab === 'hrPace' || tab === 'cad' || tab === 'best') && (
          <div role="group" aria-label="Rentang" className="mt-2 flex flex-wrap gap-1.5" data-progress-bands>
            {tab === 'paceHr' &&
              hrBands.map((b) => (
                <Chip key={b[0]} on={b === hrBand} onClick={() => setHrSel(b[0])}>
                  HR {b[0]}–{b[1] - 1}
                </Chip>
              ))}
            {(tab === 'hrPace' || tab === 'cad') &&
              paceBands.map((b) => (
                <Chip key={b[0]} on={b === paceBand} onClick={() => setPaceSel(b[0])}>
                  {formatPace(b[0])}–{formatPace(b[1])}
                </Chip>
              ))}
            {tab === 'best' &&
              ([1000, 5000] as const).map((d) => (
                <Chip key={d} on={bestDist === d} onClick={() => setBestDist(d)}>
                  {d === 1000 ? '1 km' : '5 km'}
                </Chip>
              ))}
          </div>
        )}

        <p className="mt-2 text-xs text-ink-2">{view.desc}</p>
        {view.pts.length === 0 ? (
          <p className="py-6 text-center text-sm text-ink-3" data-progress-empty>
            Belum ada lari yang memenuhi syarat (butuh ≥ 5 menit data di rentang ini{tab === 'paceHr' || tab === 'hrPace' || tab === 'dec' ? ', lari rata' : ''}).
          </p>
        ) : (
          <>
            <Chart pts={view.pts} fmt={view.fmt} reversed={view.reversed} />
            <TrendLine t={view.trend} />
            <ul className="mt-2 divide-y divide-line text-sm" data-progress-points>
              {[...view.pts].reverse().slice(0, 6).map((p) => (
                <li key={p.activityId}>
                  <a href={hrefFor('runs', p.activityId)} className="flex justify-between gap-2 py-1.5">
                    <span className="min-w-0 truncate text-ink-2">
                      {short(p.date)} · {p.name}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      <b className="text-ink">{view.fmt(p.value)}</b>
                      {tab !== 'best' && <span className="text-xs text-ink-3"> · {p.minutes.toLocaleString('id-ID')} mnt</span>}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Card>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`rounded-full border px-2.5 py-1 text-xs tabular-nums ${on ? 'border-volt text-ink' : 'border-line text-ink-3'}`}>
      {children}
    </button>
  )
}

function TrendLine({ t }: { t: Trend }) {
  return (
    <p className="mt-2 rounded-xl bg-surface-2 p-3 text-xs text-ink-2" data-progress-trend={t.direction ?? 'none'}>
      {t.direction && <b className={`mr-1 ${TREND_TEXT[t.direction].tone}`}>{TREND_TEXT[t.direction].label}.</b>}
      {t.note}
    </p>
  )
}

function Chart({ pts, fmt, reversed }: { pts: ProgressPoint[]; fmt: (v: number) => string; reversed: boolean }) {
  const data = pts.map((p) => ({ x: short(p.date), v: p.value, name: p.name }))
  const vals = pts.map((p) => p.value)
  const pad = Math.max(1, (Math.max(...vals) - Math.min(...vals)) * 0.15)
  return (
    <div className="mt-2 h-44" data-progress-chart>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="x" tick={{ fill: C.axis, fontSize: 10 }} tickLine={false} axisLine={false} minTickGap={16} />
          <YAxis
            reversed={reversed}
            domain={[Math.floor(Math.min(...vals) - pad), Math.ceil(Math.max(...vals) + pad)]}
            tickFormatter={(v: number) => fmt(v).replace(/ \/km| bpm| spm/, '')}
            tick={{ fill: C.axis, fontSize: 10 }}
            width={40}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            contentStyle={{ background: C.surface, border: `1px solid ${C.grid}`, borderRadius: 8, fontSize: 12 }}
            formatter={(v) => [fmt(Number(v)), '']}
            labelFormatter={(l, p) => `${l} · ${(p?.[0]?.payload as { name?: string } | undefined)?.name ?? ''}`}
          />
          <Line type="monotone" dataKey="v" stroke={C.line} strokeWidth={2} dot={{ r: 3, fill: C.line }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
