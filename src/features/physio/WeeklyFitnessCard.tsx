/** 0.11.46: kartu "Kebugaran minggu ini" di paling atas Lari › Progres. */
import { useEffect, useState } from 'react'
import { cn } from '../../lib/cn'
import { useToday } from '../../lib/today'
import { appHour } from '../../lib/tz'
import { formatRaceTime } from '../../modules/insights'
import { basisKm, RECAP_HOUR, shortDate, type FitnessDelta } from '../../modules/physio'
import { useLiveQuery } from '../../modules/storage'
import { loadWeeklyFitness } from './weeklyFitnessLoad'

const n1 = (v: number) => v.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** true mulai jam 9; dicek tiap menit selama kartu terpasang supaya rekap muncul tanpa memuat ulang. */
function useAfterRecapHour() {
  const [after, setAfter] = useState(() => appHour(Date.now()) >= RECAP_HOUR)
  useEffect(() => {
    const t = setInterval(() => setAfter(appHour(Date.now()) >= RECAP_HOUR), 60_000)
    return () => clearInterval(t)
  }, [])
  return after
}

export function WeeklyFitnessCard() {
  const today = useToday()
  const after = useAfterRecapHour()
  const q = useLiveQuery(() => loadWeeklyFitness(today), [today, after])
  const d = q.status === 'ready' ? q.data : null
  if (!d) return null
  const b = d.basis
  return (
    <section className="snap-start rounded-2xl border border-line bg-surface p-3" data-weekly-fitness={d.sunday}>
      <header className="mb-2.5 flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-ink">{d.sunday === today ? 'Kebugaran minggu ini' : 'Kebugaran minggu lalu'}</h2>
        <span className="shrink-0 text-xs text-ink-2">
          {shortDate(d.from)} – {shortDate(d.sunday)}
        </span>
      </header>
      <div className="grid grid-cols-2 gap-2">
        <Num id="vdot" label="VDOT" d={d.vdot} first={d.first} last={d.sunday} missing="Butuh lari 12–150 menit dalam 6 minggu." />
        <Num id="vo2" label="VO2max (HR)" d={d.vo2} first={d.first} last={d.sunday} missing={d.vo2Missing ?? ''} />
      </div>
      <p className="mt-3 text-sm text-ink" data-fitness-text>
        {d.text}
      </p>
      {b && (
        <div className="mt-3 border-t border-line pt-2.5" data-fitness-basis={b.warn ? 'warn' : 'ok'}>
          <div className="flex justify-between gap-2 text-[13px] text-ink-2">
            <span>
              Dasar VDOT: {basisKm(b.km)} {formatRaceTime(b.timeSec)}, {shortDate(b.date)}
            </span>
            <b className={cn('shrink-0 font-semibold', b.warn ? 'text-warn' : 'text-ink')}>{b.daysLeft < 0 ? 'sudah lewat' : !b.warn ? `s.d. ${shortDate(b.until)}` : b.daysLeft === 0 ? 'hari terakhir' : `sisa ${b.daysLeft} hari`}</b>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
            <div className={cn('h-full rounded-full', b.warn ? 'bg-warn' : 'bg-ink-2')} style={{ width: `${Math.max(0, Math.min(100, (b.daysLeft / 42) * 100))}%` }} />
          </div>
          {b.warn && (
            <p className="mt-2 text-xs text-ink-2">
              Setelah {shortDate(b.until)}, VDOT memakai usaha terbaik berikutnya. Kalau badan fit dan jadwalnya cocok, ini waktu yang pas untuk time trial 5K.
            </p>
          )}
          {b.level !== 'hard' && <p className="mt-2 text-xs text-ink-3">Dasarnya bukan lari maksimal, jadi VDOT sebenarnya kemungkinan lebih tinggi.</p>}
        </div>
      )}
      <p className="mt-2 text-xs text-ink-3" data-fitness-foot>
        Dihitung s.d. Minggu {shortDate(d.sunday)}, {d.sundayRun ? `termasuk ${d.sundayRun.label} ${d.sundayRun.km.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km` : 'tanpa lari hari itu'}.
      </p>
    </section>
  )
}

function Num({ id, label, d, first, last, missing }: { id: string; label: string; d: FitnessDelta; first: string; last: string; missing: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-surface-2 p-2.5" data-fitness-num={id} data-dir={d.dir ?? 'none'}>
      <p className="text-xs text-ink-2">{label}</p>
      {d.value === null ? (
        <>
          <p className="text-3xl font-bold leading-tight text-ink">—</p>
          <p className="mt-1 text-xs text-ink-3">{missing}</p>
        </>
      ) : (
        <>
          <p className="text-3xl font-bold leading-tight text-ink">{n1(d.value)}</p>
          <p className={cn('text-[13px] font-semibold', d.dir === 'up' ? 'text-ok' : d.dir === 'down' ? 'text-low' : 'text-ink-2')}>
            {d.dir === null ? 'Angka pertama' : d.dir === 'same' ? 'Tetap' : `${d.dir === 'up' ? '▲' : '▼'} ${n1(Math.abs(d.diff!))}`}
            {d.dir !== null && <span className="font-normal text-ink-3"> vs minggu lalu</span>}
          </p>
          {d.low && <p className="text-[11px] text-ink-3">keyakinan rendah</p>}
          <Line values={d.series} label={`${label} ${shortDate(first)} sampai ${shortDate(last)}`} />
          <div className="flex justify-between text-[11px] text-ink-3">
            <span>{shortDate(first)}</span>
            <span>{shortDate(last)}</span>
          </div>
        </>
      )}
    </div>
  )
}

/** Garis 8 minggu; minggu tanpa angka = garis terputus. Rentang minimal 2 poin supaya gerak kecil tidak tampak dramatis. */
function Line({ values, label }: { values: readonly (number | null)[]; label: string }) {
  const ok = values.filter((v): v is number => v !== null)
  const mid = (Math.min(...ok) + Math.max(...ok)) / 2
  const span = Math.max(2, Math.max(...ok) - Math.min(...ok))
  const x = (i: number) => 5 + (i * 126) / (values.length - 1)
  const y = (v: number) => 19 - ((v - mid) / span) * 26
  let pen = false
  const path = values
    .map((v, i) => {
      if (v === null) {
        pen = false
        return ''
      }
      const c = `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`
      pen = true
      return c
    })
    .join('')
  const last = values[values.length - 1]
  return (
    <svg viewBox="0 0 136 38" className="mt-1 block w-full" role="img" aria-label={label}>
      <path d={path} fill="none" className="stroke-ink-3" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      {last != null && <circle cx={x(values.length - 1)} cy={y(last)} r={4} className="fill-volt" />}
    </svg>
  )
}
