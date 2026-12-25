import { bubbleLabel, bubbleScale, raceShort, type MapWeek, type TrainingMap } from '../../modules/trainingmap'

export const RUN_COLOR = '#f5c044'
export const RACE_COLOR = '#ff6a3d'
const DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
const MAX_D = 26

const n0 = (v: number) => Math.round(v).toLocaleString('id-ID')

function weekLabel(w: MapWeek): { text: string; plan: boolean } {
  const done = w.days.reduce((s, d) => s + (d.km !== null && !d.race ? d.km : 0), 0)
  if (w.race && done === 0 && w.planKm === 0) return { text: 'lomba', plan: false }
  if (w.planKm > 0 && done > 0) return { text: `${n0(done)}/${n0(done + w.planKm)}`, plan: false }
  if (w.planKm > 0) return { text: n0(w.planKm), plan: true }
  // minggu yang belum datang tanpa rencana: tidak ada angka (bukan "0 km")
  if (done === 0 && w.days.every((d) => d.future)) return { text: '—', plan: false }
  return { text: `${n0(done)} km`, plan: false }
}

/**
 * Paket P: peta bulatan 12 minggu. Penuh = lari tercatat, garis = rencana Jadwal, oranye = lomba.
 * Hari tanpa lari = titik kecil (bukan "0 km").
 */
export function MapGrid({ map, onWeek }: { map: TrainingMap; onWeek?: (start: string) => void }) {
  return (
    <div className="mt-2 grid grid-cols-[18px_repeat(7,minmax(0,1fr))_54px] items-center" data-map-grid={map.weeks.length}>
      <span />
      {DAYS.map((d) => (
        <span key={d} className="pb-1 text-center text-[10px] text-ink-3">
          {d}
        </span>
      ))}
      <span />
      {map.weeks.map((w, i) => {
        const wl = weekLabel(w)
        const row = (
          <>
            <span className="text-[10px] tabular-nums text-ink-3">{i + 1}</span>
            {w.days.map((d) => {
              const km = d.km ?? d.planKm
              const kind = d.race ? 'race' : d.km !== null ? 'run' : d.planKm !== null ? 'plan' : 'empty'
              const title = d.race ? `Lomba ${map.race ? raceShort(map.race.distanceKm) : ''}` : km !== null ? `${km.toLocaleString('id-ID')} km${kind === 'plan' ? ' (rencana)' : ''}` : 'Tanpa lari'
              return (
                <span key={d.date} className="grid h-[29px] place-items-center" data-map-day={d.date} data-kind={kind} data-km={km ?? ''} title={title}>
                  {kind === 'race' ? (
                    <span className={`grid place-items-center rounded-full text-[9px] font-extrabold ${d.future ? 'border-[1.5px] border-dashed' : 'text-white'}`} style={d.future ? { width: MAX_D, height: MAX_D, borderColor: RACE_COLOR, color: RACE_COLOR } : { width: MAX_D, height: MAX_D, background: RACE_COLOR }}>
                      {raceShort(map.race?.distanceKm ?? 0)}
                    </span>
                  ) : km !== null ? (
                    <span
                      className={`grid place-items-center rounded-full text-[9.5px] font-extrabold tabular-nums ${d.today ? 'ring-[1.5px] ring-volt ring-offset-1 ring-offset-surface' : ''}`}
                      style={{ width: MAX_D * bubbleScale(km, map.maxKm), height: MAX_D * bubbleScale(km, map.maxKm), ...(kind === 'plan' ? { border: `1.5px solid ${RUN_COLOR}`, color: RUN_COLOR } : { background: RUN_COLOR, color: '#1a1300' }) }}
                    >
                      {bubbleLabel(km)}
                    </span>
                  ) : d.today ? (
                    <span className="size-2 rounded-full ring-[1.5px] ring-volt" data-map-today />
                  ) : (
                    <span className="size-[3px] rounded-full bg-line-strong" />
                  )}
                </span>
              )
            })}
            <span className={`text-right text-[11px] font-bold tabular-nums ${wl.plan ? 'text-[#f5c044]' : 'text-ink'}`} data-map-week-km={i}>
              {wl.text}
            </span>
          </>
        )
        return onWeek ? (
          <button key={w.start} type="button" onClick={() => onWeek(w.start)} className="col-span-9 grid grid-cols-subgrid items-center rounded-lg text-left active:bg-surface-2" data-map-week={i} aria-label={`Minggu ${i + 1}`}>
            {row}
          </button>
        ) : (
          <div key={w.start} className="col-span-9 grid grid-cols-subgrid items-center" data-map-week={i}>
            {row}
          </div>
        )
      })}
    </div>
  )
}

export function MapLegend({ plan }: { plan: boolean }) {
  const dot = 'inline-block size-2.5 rounded-full align-middle'
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-ink-2" data-map-legend>
      <span>
        <span className={dot} style={{ background: RUN_COLOR }} /> {plan ? 'sudah lari' : 'lari'}
      </span>
      {plan && (
        <span>
          <span className={dot} style={{ border: `1.5px solid ${RUN_COLOR}` }} /> rencana
        </span>
      )}
      <span>
        <span className={dot} style={{ background: RACE_COLOR }} /> lomba
      </span>
      <span className="text-ink-3">angka = lari ≥ 10 km</span>
    </p>
  )
}
