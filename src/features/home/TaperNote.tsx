import { hrefFor } from '../../app/router'
import { cn } from '../../lib/cn'
import type { TaperStatus } from '../../modules/race'

const DAY = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
const dow = (iso: string) => DAY[new Date(`${iso}T00:00:00Z`).getUTCDay()]!

/** Paket L: panel masa taper — menempel di bawah chip lomba (Ringkas & Lengkap), hanya selama masa taper. */
export function TaperNote({ t }: { t: TaperStatus }) {
  const raceId = t.raceId
  const recovering = t.warnings[0]?.startsWith('Pulih dulu')
  const head = recovering ? `Pulih → taper mini · ${t.raceName}` : `Masa taper · ${t.raceName}`
  const body = (
    <div className="rounded-2xl border border-violet-400/45 bg-violet-400/10 px-3 py-2.5" data-taper data-taper-days={t.daysLeft} data-taper-warn={t.warnings.length}>
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-xs font-semibold uppercase tracking-wide text-violet-300">{head}</p>
        <span className="shrink-0 text-xs font-semibold text-violet-300">{t.daysLeft === 0 ? 'Hari ini' : `H-${t.daysLeft}`}</span>
      </div>
      <p className="mt-1 text-sm text-ink" data-taper-volume>
        7 hari terakhir {t.weekKm.toLocaleString('id-ID')} km
        {t.baseKm ? ` · biasanya ${t.baseKm.toLocaleString('id-ID')} km/minggu` : ''}
        {t.drop !== null && t.drop > 0 ? ` (turun ${Math.round(t.drop * 100)}%)` : ''}
      </p>
      {t.warnings.slice(0, 2).map((w) => (
        <p key={w} className="mt-1.5 flex gap-1.5 rounded-lg bg-warn/10 px-2 py-1.5 text-xs text-ink" data-taper-warning>
          <span aria-hidden>⚠️</span>
          <span>{w}</span>
        </p>
      ))}
      {!t.warnings.length && <p className="mt-1 text-xs text-ink-2">Volume turun ±40% dari biasanya, tetap ada 1 sesi pendek di pace lomba. Jangan menambah sesi untuk mengejar.</p>}
      <div className="mt-2 flex gap-1" aria-label="Sisa hari sampai lomba">
        {t.days.map((d) => (
          <div key={d.date} className={cn('min-w-0 flex-1 rounded-lg py-1 text-center text-[10px]', d.kind === 'race' ? 'bg-volt font-semibold text-volt-ink' : d.kind === 'hard' ? 'bg-warn/15 text-warn' : d.kind === 'done' ? 'bg-ok/15 text-ok' : 'bg-surface-2 text-ink-3')} data-taper-day={d.kind}>
            <b className={cn('block text-[11px]', d.kind === 'race' ? 'text-volt-ink' : 'text-ink')}>{dow(d.date)}</b>
            <span className="block truncate px-0.5">{d.label || '\u00a0'}</span>
          </div>
        ))}
      </div>
    </div>
  )
  return raceId ? <a href={hrefFor('training', 'plan', 'race', raceId)}>{body}</a> : body
}
