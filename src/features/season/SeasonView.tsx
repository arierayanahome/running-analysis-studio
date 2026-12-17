import { ArrowLeft, CalendarRange, Flag, TrendingUp } from 'lucide-react'
import { Fragment, useMemo, useState } from 'react'
import { hrefFor } from '../../app/router'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { formatDate } from '../../lib/format'
import { cn } from '../../lib/cn'
import { localDate } from '../../modules/activities'
import { bestSegments, formatRaceTime, predict, predictionSeries, type Prediction, type PredictionPoint } from '../../modules/insights'
import { formatDuration, getActivePlan, PHASE_LABEL } from '../../modules/plan'
import { RACE_PLANS_KEY, type RacePlans } from '../../modules/race'
import { monthsBetween, pbTrend, phaseBlocks, seasonRaces, seasonSummary, type PbTrend, type PhaseBlock, type SeasonRace } from '../../modules/season'
import { getDb, getSetting, useLiveQuery } from '../../modules/storage'
import { CONFIDENCE_LABEL } from '../../modules/streams'
import { CONF_TONE } from '../home/PredictionCard'
import { loadPhysioBase } from '../physio/load'
import { PHASE_TONE } from '../plan/PlanPreview'
import { GoalBadge } from '../plan/PlanView'

const DAY = 86_400_000
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const monthLabel = (ym: string) => `${LONG[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`
const shortMonth = (ym: string) => `${SHORT[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`
const shiftDay = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
const shiftYm = (ym: string, n: number) => {
  const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1))
  return d.toISOString().slice(0, 7)
}
const signed = (s: number) => `${s > 0 ? '+' : s < 0 ? '−' : '±'}${formatRaceTime(Math.abs(s))}`

interface PbRow {
  sr: SeasonRace
  points: PredictionPoint[]
  trend: PbTrend
  /** prediksi sehari sebelum lomba (untuk lomba yang sudah lewat) */
  before: Prediction | null
}

async function load(today: string) {
  const db = getDb()
  const [active, base, plans] = await Promise.all([getActivePlan(db), loadPhysioBase(today), getSetting<RacePlans>(db, RACE_PLANS_KEY, {})])
  if (!active) return null
  const { plan, workouts } = active
  const races = seasonRaces(plan.races, base.activities, plans, today)
  const first = [plan.startDate, ...plan.races.map((r) => r.date)].sort()[0]!
  const segments = bestSegments(base.streams, Date.parse(`${first.slice(0, 7)}-01T00:00:00Z`) - 42 * DAY)
  const pIn = { activities: base.activities, types: base.types, segments }
  const pb: PbRow[] = races
    .filter((r) => !r.fun)
    .map((sr) => {
      const done = sr.status === 'done'
      // bulan sampai bulan ini; untuk lomba yang sudah lewat, sampai bulan sebelum lomba (agar hasil lomba sendiri tidak ikut)
      const last = done ? shiftYm(sr.race.date.slice(0, 7), -1) : today.slice(0, 7) < sr.race.date.slice(0, 7) ? today.slice(0, 7) : sr.race.date.slice(0, 7)
      const months = last >= plan.startDate.slice(0, 7) ? monthsBetween(plan.startDate, `${last}-01`) : []
      const points = predictionSeries({ ...pIn, distanceKm: sr.race.distanceKm }, months, today)
      const before = done ? predict({ ...pIn, activities: base.activities.filter((a) => a.date < sr.race.date), asOf: shiftDay(sr.race.date, -1), distanceKm: sr.race.distanceKm }) : null
      return { sr, points, trend: pbTrend(points, sr.race.targetSec), before }
    })
  return { plan, blocks: phaseBlocks(workouts), races, pb }
}

type Entry = { date: string; kind: 'block'; block: PhaseBlock } | { date: string; kind: 'race'; sr: SeasonRace } | { date: string; kind: 'today' }

/** Timeline musim lomba: fase program, semua lomba (hasil / hitung mundur), arah prediksi menuju target PB. */
export function SeasonView() {
  const [today] = useState(() => localDate(Date.now()))
  const q = useLiveQuery(() => load(today), [today])
  const d = q.status === 'ready' ? q.data : null
  const entries = useMemo(() => {
    if (!d) return []
    const out: Entry[] = [...d.blocks.map((block) => ({ date: block.start, kind: 'block' as const, block })), ...d.races.map((sr) => ({ date: sr.race.date, kind: 'race' as const, sr }))]
    if (!d.races.some((r) => r.status === 'today')) out.push({ date: today, kind: 'today' })
    const rank = { block: 0, today: 1, race: 2 }
    return out.sort((a, b) => a.date.localeCompare(b.date) || rank[a.kind] - rank[b.kind])
  }, [d, today])

  const back = (
    <a href={hrefFor('training', 'plan')} className="inline-flex items-center gap-1 text-sm text-ink-2">
      <ArrowLeft size={15} aria-hidden /> Jadwal
    </a>
  )
  if (q.status === 'loading') return <p className="py-6 text-center text-sm text-ink-3">Memuat…</p>
  if (!d)
    return (
      <div className="space-y-3">
        {back}
        <Card>
          <EmptyState icon={<CalendarRange size={22} />} title="Belum ada program" description="Buat program dengan daftar lomba dulu di Jadwal." />
        </Card>
      </div>
    )

  const s = seasonSummary(d.races)
  const first = d.blocks[0]?.start ?? d.plan.startDate
  const last = d.races.at(-1)?.race.date ?? first

  return (
    <div className="space-y-3" data-season>
      {back}
      <div>
        <p className="text-xs uppercase tracking-wide text-volt">Road to 40</p>
        <h2 className="text-lg font-semibold text-ink">Musim lomba</h2>
        <p className="text-sm text-ink-2">
          {shortMonth(first.slice(0, 7))} – {shortMonth(last.slice(0, 7))} · {s.total} lomba
        </p>
      </div>

      <Card title="Ringkasan musim" icon={<Flag size={14} aria-hidden />}>
        <div className="grid grid-cols-3 gap-2 text-center" data-season-summary>
          <div className="rounded-xl bg-surface-2 p-2">
            <p className="text-lg font-semibold tabular-nums text-ink" data-sum-done>
              {s.done}/{s.total}
            </p>
            <p className="text-[11px] text-ink-3">lomba selesai</p>
          </div>
          <div className="rounded-xl bg-surface-2 p-2">
            <p className="text-lg font-semibold tabular-nums text-ink" data-sum-pb>
              {s.pbJudged ? `${s.pbHit}/${s.pbJudged}` : '—'}
            </p>
            <p className="text-[11px] text-ink-3">target PB tercapai</p>
          </div>
          <div className="rounded-xl bg-surface-2 p-2">
            <p className="text-lg font-semibold tabular-nums text-ink" data-sum-fun>
              {s.funDone}
            </p>
            <p className="text-[11px] text-ink-3">lomba santai selesai</p>
          </div>
        </div>
        {s.missing > 0 && (
          <p className="mt-2 text-xs text-warn" data-sum-missing>
            {s.missing} lomba sudah lewat tapi larinya belum ada.{' '}
            <a href={hrefFor('runs', 'import')} className="font-medium text-volt">
              Import GPX/Strava →
            </a>
          </p>
        )}
      </Card>

      <Card title="Timeline" icon={<CalendarRange size={14} aria-hidden />}>
        <ol className="relative space-y-2 border-l border-line pl-4" data-season-timeline>
          {entries.map((e, i) => {
            const ym = e.date.slice(0, 7)
            const header = i === 0 || entries[i - 1]!.date.slice(0, 7) !== ym ? ym : null
            return (
              <Fragment key={`${e.kind}-${e.date}-${i}`}>
                {header && (
                  <li className="-ml-4 pt-2 text-[11px] font-semibold uppercase tracking-wide text-ink-3" data-month={header}>
                    {monthLabel(header)}
                  </li>
                )}
                {e.kind === 'block' && (
                  <li className="flex items-center gap-2 text-xs text-ink-2" data-phase-block={e.block.phase}>
                    <span className={cn('-ml-[21px] h-4 w-1.5 shrink-0 rounded-sm', PHASE_TONE[e.block.phase])} aria-hidden />
                    <span className="font-medium text-ink">{PHASE_LABEL[e.block.phase]}</span>
                    <span className="text-ink-3">
                      {e.block.weeks} mgg · {formatDate(e.block.start)} – {formatDate(e.block.end)}
                    </span>
                  </li>
                )}
                {e.kind === 'today' && (
                  <li className="-ml-[21px] flex items-center gap-2 text-xs font-semibold text-volt" data-today-marker>
                    <span className="size-2.5 rounded-full bg-volt ring-4 ring-volt/20" aria-hidden /> Hari ini · {formatDate(today)}
                  </li>
                )}
                {e.kind === 'race' && <RaceItem sr={e.sr} />}
              </Fragment>
            )
          })}
        </ol>
        <p className="mt-3 text-[11px] text-ink-3">Fase dari program aktif. Susun ulang program akan menyesuaikan timeline ini.</p>
      </Card>

      <Card title="Menuju target PB" icon={<TrendingUp size={14} aria-hidden />}>
        {d.pb.length === 0 ? (
          <p className="text-sm text-ink-2">Semua lomba ditandai santai — tidak ada target PB untuk dilacak.</p>
        ) : (
          <ul className="space-y-3">
            {d.pb.map((row) => (
              <PbItem key={row.sr.race.id} row={row} />
            ))}
          </ul>
        )}
        <p className="mt-3 text-[11px] text-ink-3">
          Prediksi per akhir bulan dari usaha tercepat 6 minggu (Riegel). Titik abu-abu = keyakinan rendah, tidak dihitung. Bulan tanpa lari keras bisa membuat prediksi tampak melambat — itu bukan berarti kemampuan turun.
        </p>
      </Card>
    </div>
  )
}

function RaceItem({ sr }: { sr: SeasonRace }) {
  const { race } = sr
  return (
    <li className="-ml-[25px]" data-season-race={race.id} data-status={sr.status}>
      <a href={hrefFor('training', 'plan', 'race', race.id)} className={cn('flex gap-2 rounded-xl border p-3', sr.fun ? 'border-sky-400/30 bg-sky-400/5' : 'border-volt/30 bg-volt/5')}>
        <Flag size={14} className={cn('mt-0.5 shrink-0', sr.fun ? 'text-sky-300' : 'text-volt')} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-sm font-medium text-ink">
            <span className="truncate">{race.name}</span>
            <GoalBadge fun={sr.fun} />
          </p>
          <p className="text-xs text-ink-2">
            {formatDate(race.date)} · {race.distanceKm.toLocaleString('id-ID')} km · target {race.targetSec ? formatDuration(race.targetSec) : '—'}
          </p>
          {sr.status === 'upcoming' ? (
            <p className="text-xs text-ink-3" data-race-countdown>
              {sr.daysLeft} hari lagi
            </p>
          ) : sr.status === 'today' ? (
            <p className="text-xs font-semibold text-volt">Hari ini</p>
          ) : sr.timeSec !== null ? (
            <p className="text-xs text-ink" data-race-result-line>
              Hasil <span className="font-semibold tabular-nums">{formatRaceTime(sr.timeSec)}</span>
              {sr.vsTargetSec !== null && (
                <span className={cn('ml-1 tabular-nums', sr.fun ? 'text-ink-3' : sr.vsTargetSec <= 0 ? 'text-ok' : 'text-warn')}>({signed(sr.vsTargetSec)} vs target)</span>
              )}
            </p>
          ) : (
            <p className="text-xs text-ink-3" data-race-result-line="missing">
              Hasil — (lari belum di-import)
            </p>
          )}
        </div>
      </a>
    </li>
  )
}

function PbItem({ row }: { row: PbRow }) {
  const { sr, points, trend, before } = row
  const last = trend.reliable.at(-1)
  return (
    <li className="rounded-xl bg-surface-2 p-3" data-pb-progress={sr.race.id} data-trend={trend.direction ?? 'none'}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">{sr.race.name}</p>
          <p className="text-xs text-ink-2">
            {sr.race.distanceKm.toLocaleString('id-ID')} km · target {sr.race.targetSec ? formatDuration(sr.race.targetSec) : '—'}
          </p>
        </div>
        <div className="text-right">
          <p className="text-sm font-semibold tabular-nums text-ink" data-pb-latest>
            {last ? `±${formatRaceTime(last.timeSec!)}` : '—'}
          </p>
          <p className="text-[10px] text-ink-3">{last ? `prediksi ${shortMonth(last.ym)}` : 'belum ada prediksi yakin'}</p>
        </div>
      </div>
      {points.length > 0 && <Sparkline points={points} target={sr.race.targetSec} />}
      <p className="mt-1 text-xs text-ink-2" data-pb-trend>
        {trend.text}
      </p>
      {sr.status === 'done' && (
        <p className="mt-1 text-xs text-ink-2" data-pb-before>
          Prediksi sebelum lomba: {before?.range ? `${formatRaceTime(before.range[0])}–${formatRaceTime(before.range[1])}` : '—'}
          {before?.range && <span className={`ml-1 rounded-full border px-1.5 text-[10px] ${CONF_TONE[before.confidence]}`}>{CONFIDENCE_LABEL[before.confidence]}</span>}
          {' · '}hasil {sr.timeSec !== null ? formatRaceTime(sr.timeSec) : '—'}
        </p>
      )}
    </li>
  )
}

/** Grafik kecil: waktu lebih cepat = lebih tinggi. Garis putus-putus = target. */
function Sparkline({ points, target }: { points: PredictionPoint[]; target: number | null }) {
  const W = 300
  const H = 64
  const P = 8
  const vals = points.filter((p) => p.timeSec !== null).map((p) => p.timeSec!)
  if (target) vals.push(target)
  if (!vals.length) return null
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  const span = Math.max(hi - lo, 30)
  const x = (i: number) => (points.length === 1 ? W / 2 : P + (i * (W - 2 * P)) / (points.length - 1))
  const y = (t: number) => P + ((t - lo) / span) * (H - 2 * P)
  const reliable = points.map((p, i) => ({ p, i })).filter(({ p }) => p.timeSec !== null && p.confidence !== 'low')
  return (
    <svg viewBox={`0 0 ${W} ${H + 14}`} className="mt-2 w-full" role="img" aria-label="Arah prediksi per bulan" data-sparkline>
      {target && <line x1={0} x2={W} y1={y(target)} y2={y(target)} className="stroke-ok" strokeDasharray="4 4" strokeWidth={1} />}
      {reliable.length > 1 && <polyline points={reliable.map(({ p, i }) => `${x(i)},${y(p.timeSec!)}`).join(' ')} fill="none" className="stroke-volt" strokeWidth={2} />}
      {points.map((p, i) =>
        p.timeSec === null ? null : (
          <circle key={p.ym} cx={x(i)} cy={y(p.timeSec)} r={3} className={p.confidence === 'low' ? 'fill-none stroke-ink-3' : 'fill-volt'} data-point={p.confidence} />
        ),
      )}
      {points.map((p, i) => (
        <text key={`l-${p.ym}`} x={x(i)} y={H + 12} textAnchor="middle" className="fill-ink-3 text-[9px]">
          {SHORT[Number(p.ym.slice(5, 7)) - 1]}
        </text>
      ))}
    </svg>
  )
}
