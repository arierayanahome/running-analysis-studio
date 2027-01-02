import { Activity as Pulse } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Card } from '../../components/ui/Card'
import { useToday } from '../../lib/today'
import { checkinTrend, cycleNote, fmtTrend, TREND_LABEL, TREND_UNIT, type CheckinTrend, type TrendKey } from '../../modules/checkin'
import { useLiveQuery } from '../../modules/storage'
import { CONFIDENCE_LABEL } from '../../modules/streams'
import { CONF_TONE } from '../../components/ui/confTone'
import { loadCheckinTrend } from './trendLoad'

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const SPANS = [30, 90, 180] as const
const TONE = { ok: 'text-ok', warn: 'text-warn', info: 'text-ink-2' } as const

function TrendChart({ t, k, haid }: { t: CheckinTrend; k: TrendKey; haid: ReadonlySet<string> }) {
  const W = 320
  const H = 150
  const L = 34
  const vals = t.days.flatMap((d) => [d.value, d.avg7]).filter((v): v is number => v !== null)
  if (t.band) vals.push(t.band.lo, t.band.hi)
  if (!vals.length) return null
  const pad = k === 'sleep' ? 0.3 : 2
  const lo = Math.min(...vals) - pad
  const hi = Math.max(...vals) + pad
  const n = t.days.length
  const X = (i: number) => L + (i / Math.max(1, n - 1)) * (W - L - 6)
  const Y = (v: number) => 6 + ((hi - v) / (hi - lo)) * (H - 34)
  // garis bantu di kelipatan rapi (1/2/5/10 …; tidur 0,5/1 jam), maksimal ±4 garis
  const raw = (hi - lo) / 3
  const steps = k === 'sleep' ? [0.25, 0.5, 1, 2] : [1, 2, 5, 10, 20, 50]
  const step = steps.find((x) => x >= raw) ?? steps.at(-1)!
  const ticks: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(Math.round(v * 100) / 100)
  const line: string[] = []
  const segs: string[][] = []
  t.days.forEach((d, i) => {
    if (d.avg7 === null) {
      if (line.length) segs.push(line.splice(0))
      return
    }
    line.push(`${X(i)},${Y(d.avg7)}`)
  })
  if (line.length) segs.push(line)
  const every = n > 120 ? 30 : n > 45 ? 14 : 7
  const dotR = n > 120 ? 1.6 : 2.4
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label={`Grafik ${TREND_LABEL[k]} ${n} hari`} data-trend-chart={k}>
      {t.band && <rect x={L} width={W - L - 6} y={Y(t.band.hi)} height={Math.max(1, Y(t.band.lo) - Y(t.band.hi))} className="fill-ok/10" data-trend-band />}
      {ticks.map((v) => (
        <g key={v}>
          <line x1={L} x2={W - 4} y1={Y(v)} y2={Y(v)} className="stroke-line" />
          <text x={2} y={Y(v) + 3} fontSize={9} className="fill-ink-3">
            {fmtTrend(k, v)}
          </text>
        </g>
      ))}
      {t.days.map((d, i) =>
        d.value !== null ? <circle key={d.date} cx={X(i)} cy={Y(d.value)} r={d.unusual ? dotR + 1 : dotR} className={d.unusual ? 'fill-warn' : 'fill-ink-3/60'} data-trend-unusual={d.unusual || undefined} /> : null,
      )}
      {segs.map((s, i) => (
        <polyline key={i} fill="none" strokeWidth={2} className="stroke-volt" points={s.join(' ')} />
      ))}
      {t.days.map((d, i) => (d.hard ? <rect key={`h${d.date}`} x={X(i) - 1.5} y={H - 26} width={3} height={6} rx={1} className="fill-bad/80" data-trend-hard /> : null))}
      {t.days.map((d, i) => (haid.has(d.date) ? <circle key={`m${d.date}`} cx={X(i)} cy={H - 30} r={1.8} className="fill-sky" data-trend-haid /> : null))}
      {t.days.map((d, i) =>
        i % every === 0 ? (
          <text key={`x${d.date}`} x={X(i) - 10} y={H - 6} fontSize={9} className="fill-ink-3">
            {`${Number(d.date.slice(8, 10))} ${SHORT[Number(d.date.slice(5, 7)) - 1]}`}
          </text>
        ) : null,
      )}
    </svg>
  )
}

/** 15O: tren check-in pagi — HRV / RHR / tidur, rata-rata 7 hari vs kisaran normal 60 hari, hari tidak biasa, sesi keras. */
export function CheckinTrendCard() {
  const today = useToday()
  const [k, setK] = useState<TrendKey>('hrv')
  const [span, setSpan] = useState<(typeof SPANS)[number]>(90)
  const q = useLiveQuery(() => loadCheckinTrend(today), [today])
  const d = q.status === 'ready' ? q.data : null
  const t = useMemo(() => (d ? checkinTrend(d.checkins, k, today, span, d.hard) : null), [d, k, today, span])
  const haid = useMemo(() => new Set((d?.checkins ?? []).filter((c) => c.haid).map((c) => c.date)), [d])
  if (!d || !t) return null
  const any = d.checkins.length > 0
  const cycle = k === 'sleep' ? null : cycleNote(d.checkins, today)
  return (
    <Card title="Tren check-in pagi" icon={<Pulse size={14} aria-hidden />} action={t && any ? <span className={`rounded-full border px-1.5 py-0.5 text-[10px] ${CONF_TONE[t.confidence]}`} data-trend-conf={t.confidence}>{CONFIDENCE_LABEL[t.confidence]}</span> : undefined}>
      <div className="space-y-2.5" data-checkin-trend>
        {!any ? (
          <p className="text-xs text-ink-2" data-trend-empty>
            Isi check-in pagi (tidur, HRV, RHR dari jam) — grafik & analisa tren muncul di sini setelah beberapa hari.
          </p>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <div role="tablist" className="flex rounded-full bg-surface-2 p-0.5 text-[11px]">
                {(['hrv', 'rhr', 'sleep'] as const).map((x) => (
                  <button key={x} type="button" role="tab" aria-selected={k === x} onClick={() => setK(x)} className={`rounded-full px-3 py-1 ${k === x ? 'bg-volt font-semibold text-volt-ink' : 'text-ink-2'}`} data-trend-tab={x}>
                    {TREND_LABEL[x]}
                  </button>
                ))}
              </div>
              <div className="flex gap-1 text-[11px]">
                {SPANS.map((s) => (
                  <button key={s} type="button" aria-pressed={span === s} onClick={() => setSpan(s)} className={`rounded-md px-1.5 py-0.5 ${span === s ? 'bg-surface-2 font-semibold text-ink' : 'text-ink-3'}`} data-trend-span={s}>
                    {s} h
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-baseline gap-2">
              <p className="text-2xl font-semibold tabular-nums text-ink" data-trend-now>
                {t.now7 !== null ? fmtTrend(k, t.now7) : '—'}
              </p>
              <p className="text-xs text-ink-3">
                {TREND_UNIT[k]} · rata-rata 7 hari{t.band ? ` · biasanya ${fmtTrend(k, t.band.lo)}–${fmtTrend(k, t.band.hi)}` : ''}
              </p>
            </div>
            <TrendChart t={t} k={k} haid={haid} />
            <p className="flex flex-wrap gap-x-3 text-[11px] text-ink-3">
              <span><i className="mr-1 inline-block h-0.5 w-3 bg-volt align-middle" />rata-rata 7 hari</span>
              {t.band && <span><i className="mr-1 inline-block h-2 w-3 bg-ok/20 align-middle" />kisaran normal 60 hari</span>}
              <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-warn align-middle" />tidak biasa</span>
              <span><i className="mr-1 inline-block h-2 w-1 bg-bad/80 align-middle" />lari keras</span>
              {haid.size > 0 && <span><i className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-sky align-middle" />haid</span>}
            </p>
            <ul className="space-y-1" data-trend-lines>
              {t.lines.map((l) => (
                <li key={l.text} className={`text-xs ${TONE[l.tone]}`}>
                  {l.text}
                </li>
              ))}
              {cycle && (
                <li className="text-xs text-ink-2" data-trend-cycle>
                  {cycle}
                </li>
              )}
            </ul>
            <p className="text-[11px] text-ink-3" data-trend-filled>
              {t.filled.days} dari 30 hari terakhir terisi. Dibandingkan dengan pola kamu sendiri — bukan diagnosis medis.
            </p>
          </>
        )}
      </div>
    </Card>
  )
}
