import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { useToday } from '../../lib/today'
import { canUsePersonal, HEAT_GROUP_LABEL, HEAT_MIN_RUNS, HEAT_PCT, HEAT_PERSONAL_KEY, heatEffect, pctText, validHeatPersonal, type HeatPersonal } from '../../modules/heat'
import { formatPace } from '../../modules/journal'
import { getActivePlan } from '../../modules/plan'
import { getDb, getSetting, setSetting, useLiveQuery } from '../../modules/storage'
import { CONFIDENCE_LABEL } from '../../modules/streams'
import { plainRunTypes } from '../home/runTypes'
import { allStreams } from '../../modules/streams/repo'

async function load(today: string) {
  const db = getDb()
  const [activities, streams, active, personal] = await Promise.all([db.activities.toArray(), allStreams(db), getActivePlan(db), getSetting<unknown>(db, HEAT_PERSONAL_KEY, {})])
  return { effect: heatEffect(activities, plainRunTypes(activities, streams, active, Date.now()), today), personal: validHeatPersonal(personal) ? personal : ({} as HeatPersonal) }
}

async function setPersonal(cur: HeatPersonal, key: '2' | '3', pct: number | null) {
  const next: HeatPersonal = { ...cur }
  if (pct === null) delete next[key]
  else next[key] = pct
  await setSetting(getDb(), HEAT_PERSONAL_KEY, next)
}

const sec = (s: number) => `${s >= 0 ? '+' : '−'}${Math.abs(s)} dtk/km`

/**
 * 0.11.7: pengaruh panas dari data sendiri — lari easy/long 12 minggu bertanda suhu, di pita HR yang sama.
 * Angka pribadi menggantikan patokan umum hanya bila pengguna menekan "Pakai".
 */
export function HeatEffectCard() {
  const today = useToday()
  const q = useLiveQuery(() => load(today), [today])
  if (q.status !== 'ready') return null
  const { effect: e, personal } = q.data
  const warm = e.groups['2']
  const headline = warm.sec !== null && warm.pct !== null ? `Di 27–29°C kamu ${warm.sec >= 0 ? '±' : ''}${Math.abs(warm.sec)} dtk/km ${warm.sec >= 0 ? 'lebih lambat' : 'lebih cepat'} di HR yang sama` : null
  const rows = [
    { key: 'base' as const, g: e.base, c: null },
    { key: '2' as const, g: warm, c: warm },
    { key: '3' as const, g: e.groups['3'], c: e.groups['3'] },
  ]
  const missing = rows.filter((r) => r.g.n < HEAT_MIN_RUNS).map((r) => `${HEAT_GROUP_LABEL[r.key]} ${r.g.n}`)
  return (
    <Card title="Pengaruh panas · 12 minggu">
      <div data-heat-effect={headline ? 'ready' : 'empty'}>
        <p className={cn('font-semibold', headline ? 'text-sm text-ink' : 'text-lg text-ink')} data-heat-headline>
          {headline ?? '—'}
        </p>
        {e.band ? (
          <table className="mt-2 w-full text-xs tabular-nums" data-heat-table>
            <thead>
              <tr className="text-ink-3">
                <td className="py-1">
                  Lari easy/long, HR {e.band[0]}–{e.band[1]}
                </td>
                <td className="py-1 text-right">pace</td>
                <td className="w-10 py-1 text-right">lari</td>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ key, g, c }) => (
                <tr key={key} className="border-t border-line" data-heat-row={key}>
                  <td className="py-1.5 text-ink-2">{HEAT_GROUP_LABEL[key]}</td>
                  <td className="py-1.5 text-right font-semibold text-ink">
                    {g.n >= HEAT_MIN_RUNS && g.pace !== null && (key === 'base' || c?.pct !== null) ? formatPace(g.pace) : '—'}
                    {c?.pct != null && <span className="ml-1 font-normal text-warn">{pctText(c.pct).replace('+-', '−')}</span>}
                  </td>
                  <td className="py-1.5 text-right text-ink-2">{g.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {headline && warm.confidence && (
          <p className="mt-1.5 text-xs text-ink-2">
            Keyakinan <span className={warm.confidence === 'high' ? 'text-ok' : 'text-warn'}>{CONFIDENCE_LABEL[warm.confidence]}</span>
            {warm.sec !== null && ` · ${sec(warm.sec)}`}
          </p>
        )}
        {missing.length > 0 && (
          <p className="mt-1.5 text-xs text-ink-3" data-heat-missing>
            Butuh ≥ {HEAT_MIN_RUNS} lari easy/long bertanda suhu di tiap kelompok (sekarang: {missing.join(' · ')}). Isi suhu di Cek lari baru, atau import ulang arsip Strava (suhu dari cuaca Strava terisi otomatis; suhu sensor jam perlu dikonfirmasi di Cek lari).
          </p>
        )}
        {(['2', '3'] as const).map((k) => {
          const c = e.groups[k]
          const used = personal[k]
          const lvl = Number(k) as 2 | 3
          if (used !== undefined)
            return (
              <div key={k} className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-2.5 py-2 text-xs" data-heat-used={k}>
                <span className="text-ink-2">
                  {HEAT_GROUP_LABEL[k]} memakai angka pribadi <b className="text-ink">{pctText(used)}</b> (patokan umum {pctText(HEAT_PCT[lvl])})
                </span>
                <button type="button" onClick={() => void setPersonal(personal, k, null)} className="shrink-0 text-volt" data-heat-reset={k}>
                  Kembalikan
                </button>
              </div>
            )
          if (!canUsePersonal(c)) return null
          return (
            <div key={k} className="mt-2">
              <button type="button" onClick={() => void setPersonal(personal, k, c.pct!)} className="h-10 w-full rounded-full bg-volt text-sm font-semibold text-volt-ink" data-heat-use={k}>
                Pakai {pctText(c.pct!)} untuk {HEAT_GROUP_LABEL[k]}
              </button>
              <p className="mt-1 text-center text-[11px] text-ink-3">Patokan umum {pctText(HEAT_PCT[lvl])}. Bisa dikembalikan kapan saja.</p>
            </div>
          )
        })}
        <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
          Hanya lari easy/long dengan HR rata-rata di pita yang sama (median ± 5 bpm), median pace per kelompok suhu. Sedang: ≥ 5 lari per kelompok; Tinggi: ≥ 10. Sampai cukup, kelonggaran di Latihan hari ini memakai patokan umum (+1,5 / +3 / +5%).
        </p>
      </div>
    </Card>
  )
}
