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
/** 15E: tanda kecil di pojok bulatan — "2" = 2 lari, "!" = kemungkinan dobel (jam tumpang tindih). */
function Badge({ runs, dupe }: { runs: number; dupe: boolean }) {
  if (!dupe && runs < 2) return null
  return (
    <span
      className={`absolute right-0 top-0 grid h-3 min-w-3 place-items-center rounded-full border-[1.5px] border-surface px-[2px] text-[8px] font-extrabold leading-none ${dupe ? 'bg-bad text-white' : 'bg-ink text-bg'}`}
      data-map-badge={dupe ? 'dupe' : runs}
      aria-hidden
    >
      {dupe ? '!' : runs}
    </span>
  )
}

/**
 * onDay (15E): bulatan lari/lomba/rencana bisa diketuk → popup hari. Titik kecil (hari kosong) tidak.
 * onWeek: tanpa onDay seluruh baris diketuk; dengan onDay hanya angka km kanan (›) yang membuka minggu.
 */
export function MapGrid({ map, onWeek, onDay }: { map: TrainingMap; onWeek?: (start: string) => void; onDay?: (date: string) => void }) {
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
              const tappable = !!onDay && kind !== 'empty'
              const label = `${title}${d.runs > 1 ? `, ${d.runs} lari` : ''}${d.dupe ? ', kemungkinan dobel' : ''}`
              const inner = (
                <>
                  <Badge runs={d.runs} dupe={d.dupe} />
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
                </>
              )
              const common = { 'data-map-day': d.date, 'data-kind': kind, 'data-km': km ?? '', 'data-runs': d.runs || undefined, title: label }
              return tappable ? (
                <button key={d.date} type="button" onClick={() => onDay(d.date)} aria-label={label} className="relative grid h-[29px] place-items-center rounded-lg active:bg-surface-2" {...common}>
                  {inner}
                </button>
              ) : (
                <span key={d.date} className="relative grid h-[29px] place-items-center" {...common}>
                  {inner}
                </span>
              )
            })}
            {onWeek && onDay ? (
              <button type="button" onClick={() => onWeek(w.start)} className={`flex h-[29px] items-center justify-end gap-0.5 rounded-lg text-[11px] font-bold tabular-nums active:bg-surface-2 ${wl.plan ? 'text-[#f5c044]' : 'text-ink'}`} data-map-week-open={i} aria-label={`Buka minggu ${i + 1}`}>
                <span data-map-week-km={i}>{wl.text}</span>
                <span className="font-normal text-ink-3" aria-hidden>
                  ›
                </span>
              </button>
            ) : (
              <span className={`text-right text-[11px] font-bold tabular-nums ${wl.plan ? 'text-[#f5c044]' : 'text-ink'}`} data-map-week-km={i}>
                {wl.text}
              </span>
            )}
          </>
        )
        return onWeek && !onDay ? (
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

/** dupes (15E): tampilkan arti tanda "2" / "!" bila ada di peta. */
export function MapLegend({ plan, dupes = false }: { plan: boolean; dupes?: boolean }) {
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
      {dupes && (
        <>
          <span data-map-legend-badge>
            <span className="inline-grid h-3 min-w-3 place-items-center rounded-full bg-ink px-[2px] align-middle text-[8px] font-extrabold text-bg">2</span> 2 lari
          </span>
          <span>
            <span className="inline-grid h-3 min-w-3 place-items-center rounded-full bg-bad px-[2px] align-middle text-[8px] font-extrabold text-white">!</span> mungkin dobel
          </span>
        </>
      )}
      <span className="text-ink-3">angka = lari ≥ 10 km</span>
    </p>
  )
}
