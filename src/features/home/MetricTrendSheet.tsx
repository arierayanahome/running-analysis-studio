import { useState } from 'react'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { cn } from '../../lib/cn'
import { useToday } from '../../lib/today'
import { formatRaceTime } from '../../modules/insights'
import { formatPace } from '../../modules/journal'
import { useLiveQuery } from '../../modules/storage'
import { TREND_BETTER, trendSummary, type TrendConf, type TrendGrain, type TrendMetric, type TrendPoint } from '../../modules/widget'
import { loadTrend, type TrendData } from '../widget/trend'

const n1 = (v: number) => v.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

interface Spec {
  name: string
  unit: string
  fmt: (v: number) => string
  /** format selisih (nilai mutlak) */
  diff: (v: number) => string
  /** pace/waktu: makin kecil makin cepat → sumbu dibalik (atas = lebih cepat) */
  invert?: boolean
  dp: number
  how: (d: TrendData) => string
}
const SPEC: Record<TrendMetric, Spec> = {
  vo2: { name: 'VO2max', unit: 'ml/kg/mnt', fmt: n1, diff: n1, dp: 1, how: () => 'Dari HR dan pace lari stabil dalam 6 minggu sampai akhir tiap periode.' },
  vdot: { name: 'VDOT', unit: '', fmt: n1, diff: n1, dp: 1, how: () => 'Usaha terbaik dalam 6 minggu sampai akhir tiap periode. Turun di periode tanpa lari cepat belum tentu berarti kebugaran turun.' },
  lt: { name: 'Lactate threshold', unit: '/km', fmt: (v) => formatPace(v), diff: (v) => `${v} dtk/km`, invert: true, dp: 0, how: () => 'Pace ambang = 89% VDOT pada akhir tiap periode; bila LTHR dari jam yang dipakai di Profil fisiologis, pakai riwayat pace ambang dari jam. Grafik: atas = lebih cepat.' },
  hr: { name: 'HR rata-rata / sesi', unit: 'bpm', fmt: String, diff: (v) => `${v} bpm`, dp: 0, how: () => 'Rata-rata HR semua lari dalam periode itu. Ikut dipengaruhi jenis lari: banyak lari keras menaikkan angkanya.' },
  cad: { name: 'Cadence rata-rata', unit: 'spm', fmt: String, diff: (v) => `${v} spm`, dp: 0, how: () => 'Rata-rata cadence (berbobot waktu) dari lari yang punya rekaman. Pita = patokan umum 170–180.' },
  easy: {
    name: 'HR di pace easy',
    unit: 'bpm',
    fmt: String,
    diff: (v) => `${v} bpm`,
    dp: 0,
    how: (d) => `Median HR lari santai yang sebanding${d.paceBand ? ` dengan pace ${formatPace(d.paceBand[0])}–${formatPace(d.paceBand[1])}/km` : ''}. Turun = jantung makin efisien di pace yang sama.`,
  },
  p5: { name: 'Prediksi 5K', unit: '', fmt: (v) => formatRaceTime(v), diff: (v) => formatRaceTime(v), invert: true, dp: 0, how: () => 'Prediksi dari usaha terbaik dalam 6 minggu sampai akhir tiap periode. Grafik: atas = lebih cepat.' },
}
const CONF: Record<TrendConf, string> = { high: 'tinggi', medium: 'sedang', low: 'rendah' }

/** 11O: grafik mingguan/bulanan satu angka kartu Progres. */
export function MetricTrendSheet({ metric, onClose }: { metric: TrendMetric | null; onClose: () => void }) {
  return (
    <BottomSheet open={metric !== null} title={metric ? SPEC[metric].name : ''} onClose={onClose}>
      {metric && <TrendBody metric={metric} />}
    </BottomSheet>
  )
}

function TrendBody({ metric }: { metric: TrendMetric }) {
  const today = useToday()
  const [grain, setGrain] = useState<TrendGrain>('month')
  const q = useLiveQuery(() => loadTrend(metric, grain, today), [metric, grain, today])
  const d = q.status === 'ready' ? q.data : null
  const spec = SPEC[metric]
  const sum = d ? trendSummary(d.points, TREND_BETTER[metric], spec.dp) : null
  const per = grain === 'week' ? 'minggu' : 'bulan'
  const sumText = sum
    ? sum.diff === 0
      ? `Tetap dalam ${sum.span} ${per}`
      : `${spec.invert ? (sum.diff < 0 ? 'Lebih cepat' : 'Lebih lambat') : sum.diff > 0 ? 'Naik' : 'Turun'} ${spec.diff(Math.abs(sum.diff))} dalam ${sum.span} ${per}`
    : 'Belum cukup titik untuk melihat arah.'
  return (
    <div className="space-y-3" data-trend={metric} data-trend-grain={grain}>
      <div className="flex gap-1 rounded-xl bg-surface-2 p-1" role="radiogroup" aria-label="Rentang">
        {(['week', 'month'] as const).map((g) => (
          <button
            key={g}
            type="button"
            role="radio"
            aria-checked={grain === g}
            onClick={() => setGrain(g)}
            className={cn('h-9 flex-1 rounded-lg text-sm font-medium', grain === g ? 'bg-surface text-ink shadow-sm' : 'text-ink-3')}
            data-trend-grain-opt={g}
          >
            {g === 'week' ? 'Mingguan (12 minggu)' : 'Bulanan (12 bulan)'}
          </button>
        ))}
      </div>
      {!d ? (
        <div className="h-44 animate-pulse rounded-xl bg-surface-2" aria-busy="true" />
      ) : (
        <>
          <p className={cn('text-sm font-semibold', sum?.good === true ? 'text-ok' : sum?.good === false ? 'text-low' : 'text-ink-2')} data-trend-summary>
            {sumText}
          </p>
          <TrendChart d={d} spec={spec} />
          <p className="text-[11px] text-ink-3">{spec.how(d)} Titik kosong = keyakinan rendah; celah = tidak ada data.</p>
          <table className="w-full text-xs" data-trend-table>
            <tbody>
              {[...d.points].reverse().map((p) => (
                <tr key={p.key} className="border-t border-line first:border-0" data-trend-row={p.key}>
                  <td className="py-1.5 text-ink-2">
                    {grain === 'week' ? `Mg ${p.label}` : p.label}
                    {p.current && <span className="ml-1 text-ink-3">(berjalan)</span>}
                  </td>
                  <td className="py-1.5 text-right font-semibold tabular-nums text-ink" data-trend-value={p.value ?? ''}>
                    {p.value !== null ? `${spec.fmt(p.value)}${spec.unit ? ` ${spec.unit}` : ''}` : '—'}
                  </td>
                  <td className="w-24 py-1.5 text-right text-ink-3">{p.value !== null ? (p.n !== null ? `${p.n} lari · ` : '') + (p.conf ? CONF[p.conf] : '') : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  )
}

function TrendChart({ d, spec }: { d: TrendData; spec: Spec }) {
  const W = 320
  const H = 150
  const L = 40
  const R = 8
  const T = 10
  const B = 22
  const vals = d.points.flatMap((p) => (p.value !== null ? [p.value] : []))
  if (!vals.length) return <p className="rounded-xl bg-surface-2 p-4 text-center text-sm text-ink-3" data-trend-empty>Belum ada data di rentang ini.</p>
  const refs = d.ref ? [d.ref.from, d.ref.to ?? d.ref.from] : []
  let lo = Math.min(...vals, ...refs)
  let hi = Math.max(...vals, ...refs)
  const pad = (hi - lo) * 0.12 || Math.max(1, Math.abs(hi) * 0.03)
  lo -= pad
  hi += pad
  const n = d.points.length
  const x = (i: number) => L + (i * (W - L - R)) / Math.max(1, n - 1)
  const y = (v: number) => {
    const t = (v - lo) / (hi - lo)
    return T + (spec.invert ? t : 1 - t) * (H - T - B)
  }
  // ruas garis: hanya titik berurutan yang sama-sama berisi
  const segs: string[] = []
  let cur: string[] = []
  d.points.forEach((p: TrendPoint, i) => {
    if (p.value === null) {
      if (cur.length > 1) segs.push(cur.join(' '))
      cur = []
    } else cur.push(`${x(i)},${y(p.value)}`)
  })
  if (cur.length > 1) segs.push(cur.join(' '))
  const ticks = [hi - pad, (hi + lo) / 2, lo + pad]
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Grafik ${spec.name}`} data-trend-chart>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--color-line)" strokeWidth={1} />
          <text x={L - 4} y={y(t) + 3} textAnchor="end" fontSize={9} fill="var(--color-ink-3)">
            {spec.fmt(Math.round(t * 10 ** spec.dp) / 10 ** spec.dp)}
          </text>
        </g>
      ))}
      {d.ref?.kind === 'band' && d.ref.to !== undefined && (
        <rect x={L} width={W - L - R} y={Math.min(y(d.ref.from), y(d.ref.to))} height={Math.abs(y(d.ref.to) - y(d.ref.from))} fill="var(--color-ok)" opacity={0.12} data-trend-ref="band" />
      )}
      {d.ref?.kind === 'line' && (
        <g data-trend-ref="line">
          <line x1={L} x2={W - R} y1={y(d.ref.from)} y2={y(d.ref.from)} stroke="var(--color-sky)" strokeDasharray="4 3" strokeWidth={1.2} />
          <text x={W - R} y={y(d.ref.from) - 3} textAnchor="end" fontSize={9} fill="var(--color-sky)">
            {d.ref.label}
          </text>
        </g>
      )}
      {segs.map((s) => (
        <polyline key={s} points={s} fill="none" stroke="var(--color-volt)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      ))}
      {d.points.map((p, i) =>
        p.value === null ? null : (
          <circle key={p.key} cx={x(i)} cy={y(p.value)} r={3.2} fill={p.conf === 'low' ? 'var(--color-surface)' : 'var(--color-volt)'} stroke="var(--color-volt)" strokeWidth={1.5} data-trend-dot={p.conf ?? ''} />
        ),
      )}
      {d.points.map((p, i) =>
        i % 3 === (n - 1) % 3 ? (
          <text key={p.key} x={x(i)} y={H - 6} textAnchor={i === n - 1 ? 'end' : 'middle'} fontSize={9} fill="var(--color-ink-3)">
            {p.label}
          </text>
        ) : null,
      )}
    </svg>
  )
}
