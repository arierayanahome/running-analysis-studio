import { Gauge } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Card } from '../../components/ui/Card'
import { localDate } from '../../modules/activities'
import { mondayOf } from '../../modules/insights'
import { ACWR_HIGH, ACWR_LOW, acwr, loadInsight, loadWeeks, METHOD_LABEL, type LoadMethod } from '../../modules/load'
import { useLiveQuery } from '../../modules/storage'
import { dd } from '../home/PredictionCard'
import { ConfPill } from '../physio/PhysioPanel'
import { loadTrainingLoad } from './data'

const DAY = 86_400_000
const shiftDay = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
const METHODS: LoadMethod[] = ['hr', 'avgHr', 'rpe', 'type', 'assumed']

/** Lari › Progres: beban latihan 7 hari vs 4 minggu + 12 minggu terakhir. */
export function LoadPanel() {
  const [today] = useState(() => localDate(Date.now()))
  const q = useLiveQuery(() => loadTrainingLoad(today), [today])
  const d = q.status === 'ready' ? q.data : null
  const view = useMemo(() => {
    if (!d || !d.loads.length) return null
    const a = acwr(d.loads, d.firstRun, today)
    const weeks = loadWeeks(d.loads, d.strength, d.workouts, mondayOf(today), 12)
    const daysToRace = d.nextRace ? Math.round((Date.parse(`${d.nextRace.date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY) : null
    const from28 = shiftDay(today, -27)
    const counts = METHODS.map((m) => ({ m, n: d.loads.filter((l) => l.method === m && l.date >= from28 && l.date <= today).length })).filter((x) => x.n)
    return { a, weeks, insight: loadInsight(a, daysToRace), counts, max: Math.max(1, ...weeks.map((w) => w.run)) }
  }, [d, today])
  if (!d || !view) return null
  const { a, weeks, insight, counts, max } = view
  const tone = a.ratio === null ? 'text-ink' : a.ratio > ACWR_HIGH ? 'text-warn' : 'text-ink'
  return (
    <Card title="Beban latihan" icon={<Gauge size={14} aria-hidden />}>
      <div className="space-y-3" data-load-panel>
        <div className="flex items-start justify-between gap-2" data-load-ratio={a.ratio ?? 'none'} data-confidence={a.confidence}>
          <div>
            <p className={`text-2xl font-semibold tabular-nums ${tone}`}>{a.ratio !== null ? `${a.ratio.toLocaleString('id-ID')}×` : '—'}</p>
            <p className="text-xs text-ink-2">beban 7 hari dibanding rata-rata mingguan 4 minggu</p>
          </div>
          {a.ratio !== null && <ConfPill c={a.confidence} />}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-surface-2 p-3">
            <p className="text-xs text-ink-3">7 hari terakhir</p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums text-ink" data-load-acute>
              {a.acute}
            </p>
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            <p className="text-xs text-ink-3">Rata-rata / minggu (4 mgg)</p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums text-ink" data-load-chronic>
              {a.chronic}
            </p>
          </div>
        </div>
        {a.missing && (
          <p className="text-xs text-ink-2" data-load-missing>
            {a.missing}
          </p>
        )}
        {insight && (
          <p className={`text-xs ${insight.tone === 'warn' ? 'text-warn' : 'text-ok'}`} data-load-insight={insight.id}>
            {insight.title}. {insight.advice ?? ''}
          </p>
        )}
        {a.ratio !== null && !insight && (
          <p className="text-xs text-ink-2">
            Dalam rentang umum ({ACWR_LOW.toLocaleString('id-ID')}–{ACWR_HIGH.toLocaleString('id-ID')}×).
          </p>
        )}
        <p className="text-[11px] text-ink-3" data-load-methods>
          4 minggu: {a.runs} lari — {counts.map((c) => `${c.n} ${METHOD_LABEL[c.m]}`).join(', ') || '—'}. {a.measuredPct}% beban dari HR terukur
          {a.confidence === 'low' && a.ratio !== null ? '; sisanya perkiraan, jadi keyakinan rendah dan tanpa saran' : ''}.
        </p>

        <div data-load-weeks>
          <p className="mb-1.5 text-xs font-medium text-ink-3">12 minggu (beban lari · strength sRPE)</p>
          <ul className="space-y-1 text-xs">
            {weeks.map((w) => (
              <li key={w.week} className="grid grid-cols-[3.5rem_1fr_2.5rem_2.75rem] items-center gap-2" data-week={w.week} data-light={w.light}>
                <span className="text-ink-3">{dd(w.week)}</span>
                <div className="h-2 overflow-hidden rounded-full bg-surface-2">
                  <div className={`h-full rounded-full ${w.light ? 'bg-ink-3' : 'bg-volt'}`} style={{ width: `${(w.run / max) * 100}%` }} />
                </div>
                <span className="text-right tabular-nums text-ink">{w.runs ? w.run : '—'}</span>
                <span className="text-right tabular-nums text-ink-3" data-week-strength>
                  {w.strength !== null ? w.strength : w.strengthSessions ? '?' : ''}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-[11px] text-ink-3">Batang abu-abu = minggu ringan/taper menurut program. “?” = sesi strength tanpa RPE.</p>
        </div>

        <p className="text-[11px] text-ink-3">
          Beban = menit × bobot zona HR (Z1 = 1 … Z5 = 5). Tanpa rekaman HR dipakai perkiraan (HR rata-rata, RPE jurnal, jenis lari). Strength dihitung terpisah (menit × RPE) dan tidak masuk rasio. Rasio di atas ±1,5× dikaitkan dengan risiko cedera berlebih — pola umum, bukan prediksi atau diagnosis.
        </p>
      </div>
    </Card>
  )
}
