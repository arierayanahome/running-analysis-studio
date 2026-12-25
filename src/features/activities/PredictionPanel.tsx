import { Lightbulb, Timer } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { addDays, daysBetween } from '../../lib/dates'
import { useToday } from '../../lib/today'
import {
  bestSegments,
  confidenceTip,
  formatRaceTime,
  longestRecentKm,
  predict,
  predictionSeries,
  seasonRaces,
  targetGap,
  type Prediction,
  type PredictInput,
  type PredictionPoint,
  type SeasonRace,
  type TargetGap,
} from '../../modules/insights'
import { formatPace } from '../../modules/journal'
import { EMPTY_PHYSIO, PHYSIO_KEY, type PhysioSettings } from '../../modules/physio'
import { getActivePlan, pacesFrom } from '../../modules/plan'
import { RACE_CALENDAR_KEY, validCalendar } from '../../modules/race'
import { getDb, getSetting, useLiveQuery } from '../../modules/storage'
import type { RunType } from '../../modules/storage/types'
import { classifyRun, CONFIDENCE_LABEL, paceReference, shiftMonth } from '../../modules/streams'
import { CONF_TONE, dd, PredictionBody } from '../home/PredictionCard'

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const DISTANCES = [5, 10, 21.1]
const CHART_D = [
  { km: 5, l: '5K' },
  { km: 10, l: '10K' },
  { km: 21.1, l: '21K' },
]
const km = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })
const nearestChart = (D: number) => CHART_D.reduce((b, x) => (Math.abs(Math.log(x.km / D)) < Math.abs(Math.log(b.km / D)) ? x : b)).km

async function load(today: string) {
  const db = getDb()
  const [activities, streams, active, physio, cal] = await Promise.all([
    db.activities.toArray(),
    db.activityStreams.toArray(),
    getActivePlan(db),
    getSetting<PhysioSettings>(db, PHYSIO_KEY, EMPTY_PHYSIO),
    getSetting<unknown>(db, RACE_CALENDAR_KEY, []),
  ])
  const ref = paceReference(active ? pacesFrom(active.plan.start.ref) : null, activities, Date.now())
  const byId = new Map(streams.map((s) => [s.activityId, s]))
  const types = new Map<string, RunType>()
  activities.forEach((a) => {
    if (a.runType) types.set(a.id, a.runType.type)
    else if (byId.has(a.id)) types.set(a.id, classifyRun(byId.get(a.id)!, ref).type)
  })
  const from = Date.parse(`${shiftMonth(today.slice(0, 7), -6)}-01T00:00:00Z`) - 42 * 86_400_000
  const races = seasonRaces(active?.plan.races ?? [], validCalendar(cal) ? cal : [], today)
  return { activities, types, segments: bestSegments(streams, from), races, maxHr: physio?.maxHr ?? null, longest: longestRecentKm(activities, today, addDays(today, -42)) }
}

/** Paket K: race predictor — lomba berikutnya vs target, grafik arah, semua lomba musim ini, pace yang dikejar, petunjuk data. */
export function PredictionPanel() {
  const today = useToday()
  const q = useLiveQuery(() => load(today), [today])
  const d = q.status === 'ready' ? q.data : null
  const [chartPick, setChartPick] = useState<number | null>(null)
  const view = useMemo(() => {
    if (!d) return null
    const base: Omit<PredictInput, 'asOf' | 'distanceKm'> = { activities: d.activities, types: d.types, segments: d.segments, maxHr: d.maxHr }
    const cache = new Map<number, Prediction>()
    const at = (D: number) => cache.get(D) ?? cache.set(D, predict({ ...base, asOf: today, distanceKm: D })).get(D)!
    const hero = d.races.find((r) => !r.fun) ?? null
    const D = hero?.distanceKm ?? 10
    const main = at(D)
    const gap = targetGap(main, hero?.targetSec ?? null)
    const table = DISTANCES.map(at)
    const rows = d.races.map((r) => ({ r, p: at(r.distanceKm), gap: targetGap(at(r.distanceKm), r.targetSec) }))
    const chase = rows.find((x) => !x.r.fun && x.gap.status === 'behind') ?? null
    const months = [5, 4, 3, 2, 1, 0].map((i) => shiftMonth(today.slice(0, 7), -i))
    return { base, months, hero, D, main, gap, table, rows, chase, tip: confidenceTip(main, d.longest) }
  }, [d, today])
  const chartD = chartPick ?? (view ? nearestChart(view.D) : 10)
  const series = useMemo(() => (view ? predictionSeries({ ...view.base, distanceKm: chartD }, view.months, today) : []), [view, chartD, today])
  if (!d || !view) return null
  const { hero, main, gap, table, rows, chase, tip } = view
  const lines = d.races.filter((r) => !r.fun && r.targetSec && Math.abs(r.distanceKm - chartD) <= 0.5).map((r) => ({ name: r.name, sec: r.targetSec! }))
  return (
    <div className="space-y-3">
      <Card title={`Prediksi ${hero ? hero.name : '10K'}`} icon={<Timer size={14} aria-hidden />}>
        <div className="space-y-3" data-prediction-panel>
          {hero && (
            <p className="text-xs text-ink-2" data-prediction-race>
              {dd(hero.date)} · {daysBetween(today, hero.date) === 0 ? 'hari ini' : `${daysBetween(today, hero.date)} hari lagi`} · {km(hero.distanceKm)} km
            </p>
          )}
          <PredictionBody p={main} target={null} hasTarget={false} />
          {hero?.targetSec && main.timeSec !== null && <TargetBlock p={main} gap={gap} targetSec={hero.targetSec} />}
          {tip && (
            <p className="flex gap-2 rounded-xl border border-dashed border-volt/40 bg-volt/5 p-3 text-xs text-ink-2" data-prediction-tip>
              <Lightbulb size={15} className="mt-0.5 shrink-0 text-volt" aria-hidden />
              <span>{tip}</span>
            </p>
          )}
          <details className="rounded-xl border border-line px-3 py-2" data-prediction-table>
            <summary className="cursor-pointer text-xs font-medium text-ink-2">Jarak lain (5K · 10K · 21K)</summary>
            <table className="mt-2 w-full text-xs">
              <tbody>
                {table.map((p) => (
                  <tr key={p.distanceKm} className="border-t border-line first:border-0">
                    <td className="py-1.5 text-ink-3">{p.distanceKm.toLocaleString('id-ID')} km</td>
                    <td className="py-1.5 tabular-nums text-ink">{p.range ? `${formatRaceTime(p.range[0])}–${formatRaceTime(p.range[1])}` : '—'}</td>
                    <td className="py-1.5 text-right">{p.range && <span className={`rounded-full border px-1.5 text-[10px] ${CONF_TONE[p.confidence]}`}>{CONFIDENCE_LABEL[p.confidence]}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
          <ul className="space-y-1 text-[11px] text-ink-3">
            {main.notes.filter((n) => !n.includes('kemungkinan lebih cepat')).map((n) => (
              <li key={n}>• {n}</li>
            ))}
            <li>• Rumus Riegel (T₂ = T₁ × (D₂/D₁)^1,06) dari usaha tercepat. Usaha keras = lomba/tempo/interval atau HR rata-rata ≥ 88% HR maks.</li>
          </ul>
        </div>
      </Card>

      <Card title={`Arah prediksi ${CHART_D.find((x) => x.km === chartD)?.l ?? ''} · 6 bulan`}>
        <div data-prediction-series={chartD}>
          <div role="tablist" aria-label="Jarak grafik" className="mb-2 flex rounded-xl bg-surface-2 p-0.5">
            {CHART_D.map((x) => (
              <button key={x.km} type="button" role="tab" aria-selected={chartD === x.km} onClick={() => setChartPick(x.km)} className={cn('h-8 flex-1 rounded-lg text-xs font-medium', chartD === x.km ? 'bg-volt text-volt-ink' : 'text-ink-2')} data-chart-distance={x.km}>
                {x.l}
              </button>
            ))}
          </div>
          <SeriesChart series={series} lines={lines} />
          <p className="mt-2 text-[11px] text-ink-3">Area hijau = rentang · titik kuning = keyakinan sedang · titik abu = rendah. Tiap bulan memakai usaha tercepat 6 minggu sampai akhir bulan itu — garis datar/naik karena tidak ada lari keras bukan berarti kemampuan turun.</p>
        </div>
      </Card>

      {rows.length > 0 && (
        <Card title={`Semua lomba musim ini · ${rows.length}`}>
          <ul data-prediction-season={rows.length}>
            {rows.map(({ r, p, gap: g }) => (
              <SeasonRow key={r.id} r={r} p={p} g={g} />
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-ink-3">Prediksi = kemampuan hari ini, bukan perkiraan hari H. Mepet = di depan target kurang dari 5%. Keyakinan rendah tidak dibandingkan.</p>
        </Card>
      )}

      {chase && chase.gap.needPace !== null && (
        <Card title={`Yang dikejar · ${chase.r.name}`}>
          <div data-prediction-chase={chase.r.id}>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <Stat label="Pace target" value={formatPace(chase.gap.needPace)} />
              <Stat label="Setara sekarang" value={formatPace(chase.gap.nowPace!)} />
              <Stat label="Selisih" value={`${chase.gap.nowPace! - chase.gap.needPace} dtk`} bad />
            </div>
            <p className="mt-2 text-xs text-ink-2">
              Target {formatRaceTime(chase.r.targetSec!)} · prediksi {formatRaceTime(chase.p.timeSec!)} (VDOT setara {km(chase.gap.vdotNow!)} → butuh ±{km(chase.gap.vdotNeed!)}). Lomba {monthsLeft(today, chase.r.date)} — pantau arah grafik tiap bulan.
            </p>
          </div>
        </Card>
      )}
    </div>
  )
}

const monthsLeft = (today: string, date: string) => {
  const n = daysBetween(today, date)
  return n < 45 ? `${n} hari lagi` : `±${Math.round(n / 30)} bulan lagi`
}

function Stat({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  return (
    <div className="rounded-xl bg-surface-2 p-2.5">
      <p className="text-[10px] text-ink-3">{label}</p>
      <p className={cn('text-base font-semibold tabular-nums', bad ? 'text-bad' : 'text-ink')}>{value}</p>
      <p className="text-[10px] text-ink-3">/km</p>
    </div>
  )
}

/** Bar rentang prediksi + garis target + kesimpulan. */
function TargetBlock({ p, gap, targetSec }: { p: Prediction; gap: TargetGap; targetSec: number }) {
  if (gap.status === 'unsure' || !p.range || p.timeSec === null)
    return <p className="text-xs text-ink-3">Keyakinan rendah — perbandingan dengan target {formatRaceTime(targetSec)} belum ditampilkan.</p>
  const lo = Math.min(p.range[0], targetSec) * 0.93
  const hi = Math.max(p.range[1], targetSec) * 1.07
  const x = (s: number) => `${((s - lo) / (hi - lo)) * 100}%`
  const abs = formatRaceTime(Math.abs(gap.gapSec!))
  const text =
    gap.status === 'ahead'
      ? { t: `▲ ${abs} lebih cepat dari target ${formatRaceTime(targetSec)}`, s: '— masih ada ruang kalau hari H kurang ideal.' }
      : gap.status === 'close'
        ? { t: `▲ ${abs} lebih cepat dari target ${formatRaceTime(targetSec)}`, s: '— mepet, cuaca atau pacing bisa membuat meleset.' }
        : { t: `▼ ${abs} lebih lambat dari target ${formatRaceTime(targetSec)}`, s: `— butuh ±${gap.nowPace! - gap.needPace!} dtk/km lebih cepat.` }
  return (
    <div className="rounded-xl bg-surface-2 p-3" data-prediction-target={gap.status === 'behind' ? 'behind' : 'ahead'} data-prediction-gap={gap.status}>
      <div className="relative mx-1 mb-1.5 mt-5 h-2.5 rounded-full bg-line" role="img" aria-label={`Rentang prediksi ${formatRaceTime(p.range[0])}–${formatRaceTime(p.range[1])}, target ${formatRaceTime(targetSec)}`}>
        <div className={cn('absolute inset-y-0 rounded-full', gap.status === 'behind' ? 'bg-bad/40' : 'bg-ok/40')} style={{ left: x(p.range[0]), width: `calc(${x(p.range[1])} - ${x(p.range[0])})` }} />
        <div className={cn('absolute -top-1 size-4 -translate-x-1/2 rounded-full border-[3px] border-surface-2', gap.status === 'behind' ? 'bg-bad' : 'bg-ok')} style={{ left: x(p.timeSec) }} />
        <div className="absolute -top-1.5 h-5 w-0.5 bg-volt" style={{ left: x(targetSec) }}>
          <span className="absolute -top-4 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] text-volt">Target {formatRaceTime(targetSec)}</span>
        </div>
      </div>
      <div className="flex justify-between text-[10px] text-ink-3">
        <span>← lebih cepat</span>
        <span>lebih lambat →</span>
      </div>
      <p className="mt-1.5 text-xs text-ink-2">
        <b className={gap.status === 'behind' ? 'text-bad' : gap.status === 'close' ? 'text-warn' : 'text-ok'}>{text.t}</b> {text.s}
      </p>
    </div>
  )
}

const CHIP: Record<string, string> = { ahead: 'bg-ok/15 text-ok', close: 'bg-warn/15 text-warn', behind: 'bg-bad/15 text-bad', unsure: 'bg-surface-2 text-ink-3', none: 'bg-surface-2 text-ink-3' }

function SeasonRow({ r, p, g }: { r: SeasonRace; p: Prediction; g: TargetGap }) {
  const chip =
    g.status === 'ahead' || g.status === 'close'
      ? `▲ ${formatRaceTime(g.gapSec!)}${g.status === 'close' ? ' mepet' : ''}`
      : g.status === 'behind'
        ? `▼ ${formatRaceTime(-g.gapSec!)}`
        : g.status === 'unsure'
          ? 'keyakinan rendah'
          : r.fun
            ? 'fun run'
            : 'tanpa target'
  return (
    <li className="flex items-center gap-3 border-t border-line py-2.5 first:border-0" data-season-race={r.id} data-season-gap={g.status}>
      <div className="w-10 shrink-0 text-center">
        <p className="text-base font-bold leading-tight text-ink">{Number(r.date.slice(8, 10))}</p>
        <p className="text-[10px] uppercase text-ink-3">{SHORT[Number(r.date.slice(5, 7)) - 1]}</p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink">{r.name}</p>
        <p className="text-xs text-ink-2 tabular-nums">
          {p.timeSec !== null ? formatRaceTime(p.timeSec) : '—'}
          {r.targetSec ? ` · target ${formatRaceTime(r.targetSec)}` : ''} · {km(r.distanceKm)} km
        </p>
      </div>
      <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold', CHIP[g.status])}>{chip}</span>
    </li>
  )
}

/** Grafik garis prediksi per bulan: pita rentang, titik per keyakinan, garis target lomba berjarak sama. */
function SeriesChart({ series, lines }: { series: PredictionPoint[]; lines: { name: string; sec: number }[] }) {
  const W = 340
  const H = 170
  const L = 40
  const R = 8
  const T = 14
  const B = 22
  const data = series.flatMap((s) => (s.range ? s.range : s.timeSec !== null ? [s.timeSec] : []))
  if (!data.length)
    return <p className="rounded-xl bg-surface-2 p-4 text-center text-xs text-ink-2" data-series-empty>Belum ada lari ≥ 3 km dalam 6 bulan terakhir.</p>
  // target yang jauh dari data (mis. fun run) tidak digambar supaya skala tidak gepeng
  const shown = lines.filter((l) => l.sec >= Math.min(...data) * 0.8 && l.sec <= Math.max(...data) * 1.2)
  const vals = [...data, ...shown.map((l) => l.sec)]
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  const pad = Math.max(30, (max - min) * 0.12)
  const lo = min - pad
  const hi = max + pad
  const y = (s: number) => T + ((hi - s) / (hi - lo)) * (H - T - B)
  const x = (i: number) => L + (i * (W - L - R - 16)) / Math.max(1, series.length - 1) + 8
  const ticks = [0, 1, 2, 3].map((k) => hi - ((hi - lo) * (k + 0.5)) / 4)
  const pts = series.map((s, i) => (s.timeSec !== null ? { i, s } : null)).filter((v): v is { i: number; s: PredictionPoint } => v !== null)
  const band = pts.filter((v) => v.s.range)
  const bandPath = band.length > 1 ? `M${band.map((v) => `${x(v.i)} ${y(v.s.range![1])}`).join(' L')} L${[...band].reverse().map((v) => `${x(v.i)} ${y(v.s.range![0])}`).join(' L')} Z` : null
  const last = pts.at(-1)
  const dot = { high: '#34d399', medium: '#fbbf24', low: '#6f7b8f' } as const
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Prediksi per bulan: ${series.map((s) => `${SHORT[Number(s.ym.slice(5, 7)) - 1]} ${s.timeSec !== null ? formatRaceTime(s.timeSec) : 'belum ada'}`).join(', ')}`}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="stroke-line" strokeWidth="1" />
          <text x={0} y={y(t) + 3} className="fill-ink-3" fontSize="10">
            {formatRaceTime(Math.round(t / 60) * 60)}
          </text>
        </g>
      ))}
      {shown.map((l, k) => (
        <g key={l.name} data-chart-target={l.sec}>
          <line x1={L} x2={W - R} y1={y(l.sec)} y2={y(l.sec)} stroke="currentColor" className="text-volt" strokeDasharray="5 4" strokeWidth="1.3" />
          <text x={L + 4} y={y(l.sec) + 12 + k * 11} textAnchor="start" fontSize="10" className="fill-volt">
            {l.name} {formatRaceTime(l.sec)}
          </text>
        </g>
      ))}
      {bandPath && <path d={bandPath} fill="rgba(52,211,153,.16)" />}
      {pts.length > 1 && <polyline points={pts.map((v) => `${x(v.i)},${y(v.s.timeSec!)}`).join(' ')} fill="none" stroke="#34d399" strokeWidth="2.5" strokeLinejoin="round" />}
      {series.map((s, i) => (
        <g key={s.ym} data-series-month={s.ym}>
          {s.timeSec !== null && <circle cx={x(i)} cy={y(s.timeSec)} r={i === series.length - 1 ? 5 : 3.5} fill={dot[s.confidence]} />}
          <text x={x(i)} y={H - 5} textAnchor="middle" fontSize="10" className="fill-ink-3">
            {SHORT[Number(s.ym.slice(5, 7)) - 1]}
          </text>
        </g>
      ))}
      {last && (
        <text x={x(last.i) - 8} y={y(last.s.timeSec!) + 16} textAnchor="end" fontSize="11" fontWeight="700" className="fill-ink" data-series-last>
          {formatRaceTime(last.s.timeSec!)}
        </text>
      )}
    </svg>
  )
}
