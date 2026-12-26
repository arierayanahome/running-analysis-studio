import { ArrowLeft, ChevronRight, Gauge, HeartPulse, ListOrdered, Mountain, Timer, TriangleAlert } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { ConfidenceBadge } from '../../components/ui/ConfidenceBadge'
import { EmptyState } from '../../components/ui/EmptyState'
import { formatDate } from '../../lib/format'
import { runDisplayName } from '../../modules/activities'
import { formatPace } from '../../modules/journal'
import { DAY_LONG, dayOfWeek, formatDuration, formatPaceRange, getActivePlan, pacesFrom, pickPlanned } from '../../modules/plan'
import { getDb, useLiveQuery } from '../../modules/storage'
import type { RunType } from '../../modules/storage/types'
import { analyzeStream, classifyRun, getStream, paceReference, RUN_TYPE_LABEL, STEADY_TYPES, type StreamAnalysis } from '../../modules/streams'
import { ComparePicker } from './ComparePicker'
import { DeleteRun } from './DeleteRun'
import { backToHealth, FROM_HEALTH } from '../settings/healthReturn'
import { RunTypeCard } from './RunTypeCard'
import { RunFeelCard } from '../journal/RunFeelCard'
import { ShoePicker } from '../shoes/ShoePicker'
import { RunZones } from '../physio/RunZones'
import { TargetVsCard } from './TargetVsCard'
import { MergedParts } from './MergeRuns'

const C = { line: 'var(--color-volt)', hr: 'var(--color-bad)', ele: 'var(--color-sky)', grid: 'var(--color-line)', axis: 'var(--color-ink-3)', surface: 'var(--color-surface-2)' }
const km = (m: number, d = 2) => `${(m / 1000).toLocaleString('id-ID', { maximumFractionDigits: d })} km`

async function load(id: string) {
  const db = getDb()
  const [activity, stream, plan, activities] = await Promise.all([db.activities.get(id), getStream(db, id), getActivePlan(db), db.activities.toArray()])
  const planned = activity && plan ? plan.workouts.filter((w) => w.date === activity.date && w.kind !== 'strength') : []
  const ref = paceReference(plan ? pacesFrom(plan.plan.start.ref) : null, activities, Date.now())
  const cls = stream ? classifyRun(stream, ref) : null
  return { activity, stream, planned, cls }
}

type Metric = 'pace' | 'hr' | 'ele'

/** Detail satu lari: ringkasan, grafik, split per km, usaha terbaik, decoupling, kualitas data. */
export default function RunDetail({ id, from }: { id: string; from?: string }) {
  const fromHealth = from === FROM_HEALTH
  const q = useLiveQuery(() => load(id), [id])
  const an = useMemo(() => (q.status === 'ready' && q.data.stream ? analyzeStream(q.data.stream) : null), [q])
  const back = (
    <a
      href={fromHealth ? hrefFor('settings') : hrefFor('runs', 'history')}
      onClick={fromHealth ? (e) => { e.preventDefault(); backToHealth() } : undefined}
      className="inline-flex items-center gap-1 text-sm text-ink-2"
      data-run-back={fromHealth ? 'health' : 'history'}
    >
      <ArrowLeft size={15} aria-hidden /> {fromHealth ? 'Cek kesehatan data' : 'Riwayat lari'}
    </a>
  )
  if (q.status === 'loading') return <p className="py-6 text-center text-sm text-ink-3">Memuat…</p>
  if (q.status === 'error')
    return (
      <p role="alert" className="text-sm text-bad">
        Gagal membaca database: {q.error.message}
      </p>
    )
  const { activity, planned, cls } = q.data
  const effType = activity?.runType?.type ?? cls?.type ?? null
  if (!activity)
    return (
      <div className="space-y-3">
        {back}
        <Card>
          <EmptyState icon={<ListOrdered size={22} />} title="Lari tidak ditemukan" description="Mungkin sudah dihapus." />
        </Card>
      </div>
    )

  return (
    <div className="space-y-3" data-run-detail>
      {back}
      <div>
        <p className="text-xs text-ink-3">
          {DAY_LONG[dayOfWeek(activity.date)]}, {formatDate(activity.date)}
        </p>
        <h2 className="text-lg font-semibold text-ink">{runDisplayName(activity)}</h2>
      </div>

      {activity.merged && <MergedParts activity={activity} />}
      {/* 14U: jenis lari jadi banner 1 baris; Ringkasan (jarak, pace, waktu, HR) langsung di bawahnya */}
      <RunTypeCard activity={activity} cls={cls} planned={planned} />
      {an && <Summary an={an} />}
      <RunFeelCard activity={activity} guess={cls?.type ?? null} />
      {!an ? (
        <Card>
          <EmptyState
            icon={<Timer size={22} />}
            title="Belum ada rekaman detail"
            description="Lari ini hanya punya ringkasan. Import file GPX lari yang sama (mis. export dari Zepp) di tab Lari — rekaman otomatis ditautkan ke lari ini."
          />
        </Card>
      ) : (
        <>
          {planned.length > 0 && (
            <Card title="Rencana hari itu">
              <ul className="space-y-1 text-sm" data-planned>
                {planned.map((w) => (
                  <li key={w.id}>
                    <b className="text-ink">{w.title}</b>
                    <span className="text-ink-2">
                      {w.distanceKm !== null ? ` · ${w.distanceKm.toLocaleString('id-ID')} km` : ''}
                      {w.paceSec ? ` · ${formatPaceRange(w.paceSec)} (perkiraan)` : ''}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-ink-3">
                Aktual: {km(an.distanceM, 1)}
                {an.avgPaceSec ? ` · ${formatPace(an.avgPaceSec)} /km rata-rata` : ''}. Perbandingan ini hanya informasi, bukan penilaian.
              </p>
            </Card>
          )}
          {(() => {
            const w = pickPlanned(planned, activity.distanceKm)
            return w ? <TargetVsCard an={an} workout={w} /> : null
          })()}
          <Charts an={an} />
          {q.data.stream && <RunZones stream={q.data.stream} />}
          <Splits an={an} />
          <BestAndHalves an={an} type={effType} />
          <Quality an={an} />
          <ComparePicker id={activity.id} type={effType} />
        </>
      )}
      <ShoePicker activity={activity} />
      <DeleteRun activity={activity} hasStream={!!an} onDone={fromHealth ? backToHealth : undefined} />
    </div>
  )
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl bg-surface-2 p-3">
      <p className="text-xs text-ink-3">{label}</p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums text-ink">{value}</p>
      {hint && <p className="text-xs text-ink-2">{hint}</p>}
    </div>
  )
}

function Summary({ an }: { an: StreamAnalysis }) {
  return (
    <Card title="Ringkasan" icon={<Gauge size={14} aria-hidden />} action={<ConfidenceBadge level={an.confidence} lang="id" />}>
      <div className="grid grid-cols-2 gap-2" data-run-summary>
        <Stat label="Jarak" value={km(an.distanceM)} />
        <Stat label="Pace rata-rata" value={an.avgPaceSec ? `${formatPace(an.avgPaceSec)} /km` : '—'} hint="dari waktu bergerak" />
        <Stat label="Waktu bergerak" value={formatDuration(an.movingSec)} hint={an.stoppedSec > 0 ? `berhenti ${formatDuration(an.stoppedSec)}` : undefined} />
        <Stat label="HR rata-rata" value={an.hr ? `${an.hr.avg}` : '—'} hint={an.hr ? `maks ${an.hr.max} · data ${an.hr.coveragePct}%` : 'tidak ada di file'} />
        <Stat label="Cadence" value={an.cad ? `${an.cad.avg} spm` : '—'} hint={an.cad ? `data ${an.cad.coveragePct}%` : 'tidak ada di file'} />
        <Stat label="Naik / turun" value={an.ele ? `${an.ele.gain} / ${an.ele.loss} m` : '—'} hint={an.ele ? `${an.ele.min}–${an.ele.max} m dpl` : 'tidak ada di file'} />
      </div>
    </Card>
  )
}

const METRIC: Record<Metric, { label: string; color: string; unit: string }> = {
  pace: { label: 'Pace', color: C.line, unit: '/km' },
  hr: { label: 'HR', color: C.hr, unit: 'bpm' },
  ele: { label: 'Elevasi', color: C.ele, unit: 'm' },
}

function Charts({ an }: { an: StreamAnalysis }) {
  const avail = (['pace', 'hr', 'ele'] as Metric[]).filter((m) => an.series.some((p) => p[m] !== null))
  const [metric, setMetric] = useState<Metric>('pace')
  const m = avail.includes(metric) ? metric : 'pace'
  const vals = an.series.map((p) => p[m]).filter((v): v is number => v !== null)
  if (!vals.length) return null
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  const pad = Math.max(1, (hi - lo) * 0.1)
  const fmt = (v: number) => (m === 'pace' ? formatPace(v) : String(Math.round(v)))
  return (
    <Card title="Grafik sepanjang jarak">
      <div className="mb-2 flex gap-1.5" role="group" aria-label="Pilih grafik" data-no-swipe>
        {avail.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === m}
            onClick={() => setMetric(k)}
            className={`rounded-lg border px-2.5 py-1 text-xs ${k === m ? 'border-volt bg-volt/15 text-ink' : 'border-line text-ink-2'}`}
          >
            {METRIC[k].label}
          </button>
        ))}
      </div>
      <div className="h-48" data-run-chart={m}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={an.series} margin={{ top: 6, right: 8, bottom: 0, left: -10 }}>
            <CartesianGrid stroke={C.grid} vertical={false} />
            <XAxis dataKey="km" type="number" domain={[0, 'dataMax']} tick={{ fill: C.axis, fontSize: 11 }} tickLine={false} axisLine={{ stroke: C.grid }} unit=" km" />
            <YAxis
              domain={[Math.floor(lo - pad), Math.ceil(hi + pad)]}
              reversed={m === 'pace'}
              tick={{ fill: C.axis, fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={46}
              tickFormatter={fmt}
            />
            <Tooltip
              contentStyle={{ background: C.surface, border: `1px solid ${C.grid}`, borderRadius: 8, fontSize: 12 }}
              labelFormatter={(v) => `${v} km`}
              formatter={(v) => [`${fmt(Number(v))} ${METRIC[m].unit}`, METRIC[m].label]}
            />
            <Line dataKey={m} stroke={METRIC[m].color} strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {m === 'pace' && <p className="mt-1 text-xs text-ink-3">Pace per segmen dari GPS (atas = lebih cepat). Lonjakan pendek bisa karena sinyal, belokan, atau berhenti.</p>}
    </Card>
  )
}

const SPLITS_SHOWN = 5

function Splits({ an }: { an: StreamAnalysis }) {
  const [all, setAll] = useState(false)
  if (!an.splits.length) return null
  const more = an.splits.length - SPLITS_SHOWN
  const paces = an.splits.filter((s) => s.paceSec !== null && s.distM >= 999).map((s) => s.paceSec!)
  const fastest = paces.length > 1 ? Math.min(...paces) : null
  return (
    <Card title="Split per km" icon={<ListOrdered size={14} aria-hidden />}>
      <table className="w-full text-xs tabular-nums" data-splits>
        <thead className="text-left text-ink-3">
          <tr>
            <th className="py-1 font-normal">Km</th>
            <th className="text-right font-normal">Pace</th>
            <th className="text-right font-normal">HR</th>
            <th className="text-right font-normal">Cad</th>
            <th className="text-right font-normal">Naik/turun</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line text-ink-2">
          {an.splits.map((s, i) => (
            <tr key={s.index} className={!all && i >= SPLITS_SHOWN ? 'hidden' : undefined}>
              <td className="py-1.5">{s.distM >= 999 ? s.index : `${s.index - 1}+${Math.round(s.distM)} m`}</td>
              <td className={`text-right ${s.paceSec === fastest ? 'font-semibold text-volt' : 'text-ink'}`}>{s.paceSec ? formatPace(s.paceSec) : '—'}</td>
              <td className="text-right">{s.hr ?? '—'}</td>
              <td className="text-right">{s.cad ?? '—'}</td>
              <td className="text-right">{s.gainM === null ? '—' : `+${s.gainM}/−${s.lossM}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {more > 0 && (
        <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="mt-1 py-1 text-xs font-medium text-volt" data-splits-more>
          {all ? 'Tampilkan 5 km pertama' : `Lihat ${more} km lainnya`}
        </button>
      )}
      {an.paceCvPct !== null && <p className="mt-2 text-xs text-ink-3">Variasi pace antar km: {an.paceCvPct.toLocaleString('id-ID')}% (makin kecil makin rata; interval/fartlek wajar tinggi).</p>}
    </Card>
  )
}

/** 14U: kartu terlipat — judul + ringkasan 1 baris di kanan; isi dibuka bila perlu. */
function FoldCard({ title, icon, hint, children, ...rest }: { title: string; icon: ReactNode; hint?: ReactNode; children: ReactNode; [k: `data-${string}`]: string | boolean | undefined }) {
  return (
    <details className="group snap-start rounded-2xl border border-line bg-surface px-3 py-2.5" {...rest}>
      <summary className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2 text-[12px] font-medium uppercase tracking-wide text-ink-2">
          {icon}
          {title}
        </span>
        <span className="ml-auto truncate text-xs text-ink-3">{hint}</span>
        <ChevronRight size={15} className="shrink-0 text-ink-3 transition-transform group-open:rotate-90" aria-hidden />
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  )
}

const HALF_LABEL = { negative: 'Negative split (paruh akhir lebih cepat)', even: 'Pace rata', positive: 'Positive split (paruh akhir lebih lambat)' } as const

function BestAndHalves({ an, type }: { an: StreamAnalysis; type: RunType | null }) {
  const steady = type === null || STEADY_TYPES.has(type)
  const hint = an.halves.type ? `${an.halves.type === 'negative' ? 'negative split' : an.halves.type === 'positive' ? 'positive split' : 'pace rata'} ${an.halves.diffPct! > 0 ? '+' : ''}${an.halves.diffPct!.toLocaleString('id-ID')}%` : undefined
  return (
    <FoldCard title="Pola usaha" icon={<HeartPulse size={14} aria-hidden />} hint={hint} data-fold="effort">
      {an.best.length > 0 && (
        <>
          <p className="text-xs font-medium text-ink-3">Segmen tercepat di lari ini (waktu bergerak)</p>
          <ul className="mt-1 divide-y divide-line text-sm" data-best-efforts>
            {an.best.map((b) => (
              <li key={b.label} className="flex justify-between py-1.5 tabular-nums">
                <span className="text-ink">{b.label}</span>
                <span className="text-ink-2">
                  {formatDuration(b.timeSec)} · <b className="text-ink">{formatPace(b.paceSec)} /km</b> · mulai km {(b.startM / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 })}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {an.halves.type && (
        <p className="mt-3 text-sm text-ink" data-halves={an.halves.type}>
          {HALF_LABEL[an.halves.type]}: {formatPace(an.halves.first!)} → {formatPace(an.halves.second!)} /km ({an.halves.diffPct! > 0 ? '+' : ''}
          {an.halves.diffPct!.toLocaleString('id-ID')}%)
        </p>
      )}
      <div className="mt-3 rounded-xl bg-surface-2 p-3 text-sm" data-decoupling>
        <p className="font-medium text-ink">Decoupling pace:HR</p>
        {!steady ? (
          <p className="mt-0.5 text-ink-2" data-decoupling-skipped>
            Tidak ditampilkan untuk lari {RUN_TYPE_LABEL[type!].toLowerCase()}: dorongan/perubahan pace membuat HR paruh akhir naik karena usaha, bukan tanda daya tahan menurun. Decoupling dibaca pada lari dengan usaha rata.
          </p>
        ) : an.decoupling ? (
          <>
            <p className="mt-0.5 text-ink-2">
              <b className="text-ink">{an.decoupling.pct.toLocaleString('id-ID')}%</b> — efisiensi paruh awal {an.decoupling.ef1.toLocaleString('id-ID')} vs akhir {an.decoupling.ef2.toLocaleString('id-ID')} m/menit per denyut.
            </p>
            <p className="mt-1 text-xs text-ink-3">Angka positif = HR naik relatif terhadap pace di paruh akhir. Umumnya dibaca pada lari santai yang panjang dengan usaha rata; panas, tanjakan & kurang minum ikut memengaruhi.</p>
            {an.decoupling.caution.map((c) => (
              <p key={c} className="mt-1 flex gap-1.5 text-xs text-warn">
                <TriangleAlert size={12} className="mt-0.5 shrink-0" aria-hidden /> {c}
              </p>
            ))}
          </>
        ) : (
          <p className="mt-0.5 text-ink-2">Tidak dihitung: {an.decouplingReason}</p>
        )}
      </div>
    </FoldCard>
  )
}

function Quality({ an }: { an: StreamAnalysis }) {
  return (
    <FoldCard title="Kualitas data" icon={<Mountain size={14} aria-hidden />} hint={<ConfidenceBadge level={an.confidence} lang="id" />} data-fold="quality">
      <p className="text-sm text-ink-2">{an.confidence === 'high' ? 'Rekaman rapat & bersih.' : 'Gunakan angka dengan hati-hati.'}</p>
      <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-ink-2" data-quality-notes>
        {an.confidenceNotes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-ink-3">Rute/koordinat GPS tidak disimpan — hanya waktu, jarak, elevasi, HR, dan cadence.</p>
    </FoldCard>
  )
}
