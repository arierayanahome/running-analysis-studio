import { Flame, Info } from 'lucide-react'
import { useState } from 'react'
import { bubbleLabel, bubbleScale, CAT_COLOR, raceShort, type MapDay, type MapWeek, type RunCat, type TrainingMap } from '../../modules/trainingmap'

export const RUN_COLOR = '#f5c044'
export const RACE_COLOR = CAT_COLOR.race
const DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
const MAX_D = 27
const INK = '#0d1117'
const CAT_LABEL: Record<RunCat, string> = { easy: 'easy', other: 'long/lainnya', quality: 'tempo/interval', race: 'lomba', unknown: 'jenis belum diketahui' }

const n0 = (v: number) => Math.round(v).toLocaleString('id-ID')

function weekLabel(w: MapWeek): { text: string; plan: boolean; sub: string | null; subKind: 'missed' | 'easy' | 'plan' | null } {
  const done = w.days.reduce((s, d) => s + (d.km !== null && !d.race ? d.km : 0), 0)
  // baris kedua (15F): jadwal terlewat didahulukan, lalu % santai
  const sub = w.missed > 0 ? { sub: `${w.missed} terlewat`, subKind: 'missed' as const } : done > 0 && w.easyPct !== null ? { sub: `santai ${w.easyPct}%`, subKind: 'easy' as const } : { sub: null, subKind: null }
  if (w.race && done === 0 && w.planKm === 0) return { text: 'lomba', plan: false, ...sub }
  if (w.planKm > 0 && done > 0) return { text: `${n0(done)}/${n0(done + w.planKm)}`, plan: false, ...sub }
  if (w.planKm > 0) return { text: n0(w.planKm), plan: true, ...(sub.sub ? sub : { sub: 'rencana', subKind: 'plan' as const }) }
  // minggu yang belum datang tanpa rencana: tidak ada angka (bukan "0 km")
  if (done === 0 && w.days.every((d) => d.future)) return { text: '—', plan: false, ...sub }
  return { text: `${n0(done)} km`, plan: false, ...sub }
}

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

type Kind = 'race' | 'run' | 'plan' | 'missed' | 'empty'
const kindOf = (d: MapDay): Kind => (d.race || (d.cat === 'race' && d.km !== null) ? 'race' : d.km !== null ? 'run' : d.planKm !== null ? 'plan' : d.missedKm !== null ? 'missed' : 'empty')

function Bubble({ d, kind }: { d: MapDay; kind: Kind }) {
  const ring = d.today ? 'ring-[1.5px] ring-volt ring-offset-1 ring-offset-surface' : ''
  if (kind === 'race') {
    const future = d.km === null && d.future
    return (
      <span className={`grid place-items-center rounded-full ${ring}`} style={{ width: MAX_D, height: MAX_D, ...(future ? { border: `1.8px solid ${RACE_COLOR}` } : { background: RACE_COLOR }) }} data-map-race={future ? 'future' : 'done'}>
        <Flame size={15} strokeWidth={2.4} color={future ? RACE_COLOR : '#ffffff'} fill={future ? 'none' : '#ffffff'} aria-hidden />
      </span>
    )
  }
  const km = (kind === 'run' ? d.km : kind === 'plan' ? d.planKm : d.missedKm)!
  const size = MAX_D * bubbleScale(km)
  const cat = kind === 'run' ? (d.cat ?? 'unknown') : kind === 'plan' ? (d.planCat ?? 'other') : 'unknown'
  const c = CAT_COLOR[cat]
  const style =
    kind === 'run' ? { background: c, color: INK } : kind === 'plan' ? { border: `1.6px solid ${c}`, color: c } : { border: `1.6px dashed ${CAT_COLOR.unknown}`, color: CAT_COLOR.unknown }
  const label = bubbleLabel(km)
  return (
    <span className={`relative grid place-items-center rounded-full text-[9.5px] font-extrabold tabular-nums ${ring}`} style={{ width: size, height: size, ...style }} data-map-cat={kind === 'missed' ? 'missed' : cat}>
      {label}
      {/* tempo/interval tanpa angka: titik putih — tidak hanya mengandalkan warna */}
      {kind === 'run' && cat === 'quality' && !label && <span className="size-[5px] rounded-full bg-white" aria-hidden />}
    </span>
  )
}

/**
 * Paket P + 15F: peta bulatan 12 minggu. Warna = jenis lari, ukuran = jarak (3 tingkat), oranye + api = lomba,
 * garis = rencana Jadwal, garis putus-putus abu-abu = jadwal terlewat. Hari tanpa lari = titik kecil (bukan "0 km").
 * onDay (15E): bulatan bisa diketuk → popup hari. Titik kecil (hari kosong) tidak.
 * onWeek: tanpa onDay seluruh baris diketuk; dengan onDay hanya angka km kanan (›) yang membuka minggu.
 */
export function MapGrid({ map, onWeek, onDay }: { map: TrainingMap; onWeek?: (start: string) => void; onDay?: (date: string) => void }) {
  return (
    <div className="mt-2 grid grid-cols-[18px_repeat(7,minmax(0,1fr))_58px] items-center" data-map-grid={map.weeks.length}>
      <span />
      {DAYS.map((d) => (
        <span key={d} className="pb-1 text-center text-[10px] text-ink-3">
          {d}
        </span>
      ))}
      <span />
      {map.weeks.map((w, i) => {
        const wl = weekLabel(w)
        const kmText = (
          <span className="flex flex-col items-end leading-tight">
            <span className={`text-[11px] font-bold tabular-nums ${wl.plan ? 'text-[#f5c044]' : 'text-ink'}`} data-map-week-km={i}>
              {wl.text}
            </span>
            {wl.sub && (
              <span className={`text-[9px] font-medium ${wl.subKind === 'easy' ? 'text-ok' : 'text-ink-3'}`} data-map-week-sub={wl.subKind ?? undefined}>
                {wl.sub}
              </span>
            )}
          </span>
        )
        const row = (
          <>
            <span className="text-[10px] tabular-nums text-ink-3">{i + 1}</span>
            {w.days.map((d) => {
              const kind = kindOf(d)
              const km = kind === 'run' || kind === 'race' ? d.km : kind === 'plan' ? d.planKm : kind === 'missed' ? d.missedKm : null
              const what =
                kind === 'race'
                  ? `Lomba${map.race && d.race ? ` ${raceShort(map.race.distanceKm)}` : ''}`
                  : kind === 'run'
                    ? `${km!.toLocaleString('id-ID')} km, ${CAT_LABEL[d.cat ?? 'unknown']}`
                    : kind === 'plan'
                      ? `${km!.toLocaleString('id-ID')} km (rencana)`
                      : kind === 'missed'
                        ? `${km!.toLocaleString('id-ID')} km (jadwal terlewat)`
                        : 'Tanpa lari'
              const label = `${what}${d.runs > 1 ? `, ${d.runs} lari` : ''}${d.dupe ? ', kemungkinan dobel' : ''}`
              const tappable = !!onDay && kind !== 'empty'
              const inner = (
                <>
                  <Badge runs={d.runs} dupe={d.dupe} />
                  {kind !== 'empty' ? (
                    <Bubble d={d} kind={kind} />
                  ) : d.today ? (
                    <span className="size-2 rounded-full ring-[1.5px] ring-volt" data-map-today />
                  ) : (
                    <span className="size-[3px] rounded-full bg-line-strong" />
                  )}
                </>
              )
              const common = { 'data-map-day': d.date, 'data-kind': kind, 'data-km': km ?? '', 'data-runs': d.runs || undefined, title: label }
              return tappable ? (
                <button key={d.date} type="button" onClick={() => onDay(d.date)} aria-label={label} className="relative grid h-[31px] place-items-center rounded-lg active:bg-surface-2" {...common}>
                  {inner}
                </button>
              ) : (
                <span key={d.date} className="relative grid h-[31px] place-items-center" {...common}>
                  {inner}
                </span>
              )
            })}
            {onWeek && onDay ? (
              <button type="button" onClick={() => onWeek(w.start)} className="flex h-[31px] items-center justify-end gap-0.5 rounded-lg active:bg-surface-2" data-map-week-open={i} aria-label={`Buka minggu ${i + 1}`}>
                {kmText}
                <span className="text-[11px] text-ink-3" aria-hidden>
                  ›
                </span>
              </button>
            ) : (
              <span className="flex justify-end">{kmText}</span>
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

const dotCls = 'inline-block size-2.5 rounded-full align-middle'
const SHORT: Record<RunCat, string> = { easy: 'easy', other: 'long', quality: 'tempo', race: 'lomba', unknown: 'belum diketahui' }

/** 15I: simbol yang benar-benar muncul di peta ini (legenda ringkas hanya memuat ini). */
export function mapSymbols(map: TrainingMap, plan: boolean) {
  const days = map.weeks.flatMap((w) => w.days)
  const cats = new Set<RunCat>()
  for (const d of days) {
    if (d.cat) cats.add(d.cat)
    if (plan && d.planKm !== null && d.planCat) cats.add(d.planCat)
  }
  return {
    cats,
    race: cats.has('race') || days.some((d) => d.race),
    planned: plan && days.some((d) => d.planKm !== null && !d.race),
    missed: plan && days.some((d) => d.missedKm !== null),
    multi: days.some((d) => d.runs > 1),
    dupe: days.some((d) => d.dupe),
  }
}

/**
 * Legenda peta. 15I: satu baris ringkas berisi simbol yang tampil di peta ini saja (warna jenis, lomba, rencana, terlewat)
 * + tombol ⓘ untuk legenda lengkap (semua warna, tanda "2"/"!", ukuran bulatan, cara ketuk).
 */
export function MapLegend({ map, plan }: { map: TrainingMap; plan: boolean }) {
  const [open, setOpen] = useState(false)
  const sym = mapSymbols(map, plan)
  const sw = (cat: RunCat, text: string, attr = true) => (
    <span key={cat} data-map-legend-cat={attr ? cat : undefined}>
      <span className={dotCls} style={{ background: CAT_COLOR[cat] }} /> {text}
    </span>
  )
  const fire = (
    <span key="race">
      <Flame size={11} className="inline align-[-1px]" color={RACE_COLOR} aria-hidden /> lomba
    </span>
  )
  const planned = <span className={dotCls} style={{ border: `1.5px solid ${CAT_COLOR.easy}` }} />
  const missed = <span className={dotCls} style={{ border: `1.5px dashed ${CAT_COLOR.unknown}` }} />
  const order: RunCat[] = ['easy', 'other', 'quality', 'unknown']
  return (
    <div className="mt-2 text-[10.5px] text-ink-2" data-map-legend>
      <div className="flex items-center gap-2">
        <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1" data-map-legend-short>
          {order.filter((c) => sym.cats.has(c)).map((c) => sw(c, SHORT[c], false))}
          {sym.race && fire}
          {sym.planned && <span>{planned} rencana</span>}
          {sym.missed && <span>{missed} terlewat</span>}
        </p>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? 'Tutup keterangan peta' : 'Keterangan peta lengkap'} className="grid size-8 shrink-0 place-items-center rounded-full text-ink-2" data-map-legend-info>
          <Info size={16} aria-hidden />
        </button>
      </div>
      {open && (
        <div className="mt-1.5 space-y-1 rounded-xl border border-line bg-surface-2 p-2.5" data-map-legend-full>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {sw('easy', 'easy')}
            {sw('other', 'long/lainnya')}
            {sw('quality', 'tempo/interval')}
            {sw('unknown', 'belum diketahui')}
            {fire}
          </p>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{planned} rencana</span>
            <span data-map-legend-missed>{missed} terlewat</span>
            <span data-map-legend-badge>
              <span className="inline-grid h-3 min-w-3 place-items-center rounded-full bg-ink px-[2px] align-middle text-[8px] font-extrabold text-bg">2</span> 2 lari
            </span>
            <span>
              <span className="inline-grid h-3 min-w-3 place-items-center rounded-full bg-bad px-[2px] align-middle text-[8px] font-extrabold text-white">!</span> mungkin dobel
            </span>
          </p>
          <p className="flex flex-wrap items-center gap-x-2 text-ink-3" data-map-legend-size>
            ukuran:
            <span>
              <span className="inline-block size-[6px] rounded-full bg-ink-3 align-middle" /> &lt;5 km
            </span>
            <span>
              <span className="inline-block size-[9px] rounded-full bg-ink-3 align-middle" /> 5–10 km
            </span>
            <span>
              <span className="inline-block size-3 rounded-full bg-ink-3 align-middle" /> ≥10 km (angka)
            </span>
          </p>
          <p className="text-ink-3" data-map-tap-hint>Ketuk bulatan untuk melihat lari hari itu.</p>
        </div>
      )}
    </div>
  )
}
