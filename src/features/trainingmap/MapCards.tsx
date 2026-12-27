import { Map as MapIcon, Share2 } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { daysBetween } from '../../lib/dates'
import { formatDate } from '../../lib/format'
import { listActivities } from '../../modules/activities'
import { getDb, useLiveQuery } from '../../modules/storage'
import type { Activity, PlanRace, PlanWorkout } from '../../modules/storage/types'
import { buildTrainingMap, mapTitle, MAP_WEEKS, weekOfToday, type TrainingMap } from '../../modules/trainingmap'
import { MapGrid, MapLegend } from './MapGrid'
import { UntypedRunsLink } from '../activities/UntypedRuns'
import { MapShareSheet } from './MapShareSheet'
import { useMapDaySheet, useRunTypeOf } from './MapDaySheet'

const n0 = (v: number) => Math.round(v).toLocaleString('id-ID')
const SUB = 'Warna = jenis lari · makin besar bulatannya, makin jauh larinya.'

/** Ada hari dengan ≥2 lari di peta → legenda tanda "2"/"!" ikut tampil (15E). */
const hasMulti = (m: TrainingMap) => m.weeks.some((w) => w.days.some((d) => d.runs > 1))
const TAP_HINT = 'Ketuk bulatan untuk melihat lari hari itu.'

export function useActivities(): Activity[] | null {
  const q = useLiveQuery(() => listActivities(getDb()), [])
  return q.status === 'ready' ? q.data : null
}

export function MapStats({ map }: { map: TrainingMap }) {
  const st = 'rounded-xl bg-surface-2 px-2.5 py-2'
  return (
    <div className="mt-3 grid grid-cols-3 gap-1.5" data-map-stats>
      <div className={st} data-map-stat="total">
        <b className="block text-[15px] tabular-nums text-ink">{n0(map.totalKm)} km</b>
        <span className="text-[10.5px] text-ink-3">total {map.weeks.length} minggu</span>
      </div>
      <div className={st} data-map-stat="heaviest">
        <b className="block text-[15px] tabular-nums text-ink">{map.heaviest ? `${n0(map.heaviest.km)} km` : '—'}</b>
        <span className="text-[10.5px] text-ink-3">{map.heaviest ? `minggu terberat (mg ${map.heaviest.index + 1})` : 'minggu terberat'}</span>
      </div>
      <div className={st} data-map-stat="longest">
        <b className="block text-[15px] tabular-nums text-ink">{map.longestKm !== null ? `${map.longestKm.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km` : '—'}</b>
        <span className="text-[10.5px] text-ink-3">lari terjauh</span>
      </div>
    </div>
  )
}

function ShareButton({ map, label = 'Bagikan gambar' }: { map: TrainingMap; label?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="mt-3 flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-line text-sm font-medium text-ink active:bg-surface-2" data-map-share-open>
        <Share2 size={15} aria-hidden /> {label}
      </button>
      <MapShareSheet open={open} onClose={() => setOpen(false)} map={map} />
    </>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="mt-2 rounded-xl bg-surface-2 px-3 py-3 text-sm text-ink-2" data-map-empty>
      {children}
    </p>
  )
}

/** Paket P · tempat 1: "Perjalanan ke lomba" di kartu Hasil lomba — 12 minggu sebelum hari lomba. */
export function RaceJourneyCard({ race, today }: { race: PlanRace; today: string }) {
  const acts = useActivities()
  const typeOf = useRunTypeOf()
  const map = useMemo(() => (acts ? buildTrainingMap({ activities: acts, today, race: { date: race.date, distanceKm: race.distanceKm, name: race.name }, typeOf }) : null), [acts, today, race.date, race.distanceKm, race.name, typeOf])
  const day = useMapDaySheet()
  if (!map) return null
  return (
    <div className="space-y-0 border-t border-line pt-3" data-race-journey>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-ink-3">
          <MapIcon size={13} aria-hidden /> PERJALANAN KE LOMBA
        </p>
        <span className="text-[11px] text-ink-3">{MAP_WEEKS} minggu</span>
      </div>
      {map.runDays === 0 ? (
        <Empty>Belum ada lari tercatat dalam {MAP_WEEKS} minggu sebelum lomba ini.</Empty>
      ) : (
        <>
          <p className="mt-1 text-base font-bold text-ink" data-map-title>
            {mapTitle(map)}
          </p>
          <p className="text-[11.5px] text-ink-3">{SUB}</p>
          <MapGrid map={map} onDay={day.open} />
          <MapLegend plan={false} dupes={hasMulti(map)} />
          <UntypedRunsLink className="mt-2" />
          {day.notice}
          <MapStats map={map} />
          <ShareButton map={map} />
        </>
      )}
      {day.sheet}
    </div>
  )
}

/** Paket P · tempat 3: Jadwal — 12 minggu menuju lomba berikutnya (penuh = sudah lari, garis = rencana). */
export function NextRaceMapCard({ race, workouts, today, onWeek }: { race: PlanRace; workouts: readonly PlanWorkout[]; today: string; onWeek?: (start: string) => void }) {
  const acts = useActivities()
  const typeOf = useRunTypeOf()
  const map = useMemo(() => (acts ? buildTrainingMap({ activities: acts, today, race: { date: race.date, distanceKm: race.distanceKm, name: race.name }, plan: workouts, typeOf }) : null), [acts, today, race.date, race.distanceKm, race.name, workouts, typeOf])
  if (!map) return null
  const wk = weekOfToday(map, today)
  const left = daysBetween(today, race.date)
  return <NextRaceMapBody race={race} map={map} wk={wk} left={left} onWeek={onWeek} />
}

function NextRaceMapBody({ race, map, wk, left, onWeek }: { race: PlanRace; map: TrainingMap; wk: number | null; left: number; onWeek?: (start: string) => void }) {
  const day = useMapDaySheet()
  return (
    <Card title={`Menuju ${race.name}`} icon={<MapIcon size={14} aria-hidden />} action={<span className="text-[11px] font-semibold text-ink-2">{left === 0 ? 'Hari ini' : `H-${left}`}</span>}>
      <div data-next-race-map={race.id}>
        <p className="text-base font-bold text-ink" data-map-title>
          {wk ? `Minggu ${wk} dari ${map.weeks.length}` : `Mulai ${formatDate(map.from)}`}
        </p>
        <p className="text-[11.5px] text-ink-3" data-map-sub>
          Sudah {map.runDays} hari lari · rencana {map.plannedDays} lagi
        </p>
        <MapGrid map={map} onWeek={onWeek} onDay={day.open} />
        <MapLegend plan dupes={hasMulti(map)} />
        <UntypedRunsLink className="mt-2" />
        {day.notice}
        <p className="mt-1.5 text-[10.5px] text-ink-3">Kolom kanan: km sudah dijalani / total minggu itu bila ada rencana. Ketuk bulatan = lari hari itu{onWeek ? ' · ketuk angka km (›) = buka minggu itu' : ''}.</p>
      </div>
      {day.sheet}
    </Card>
  )
}

type Mode = 'recent' | 'next' | 'race'
const MODES: { id: Mode; label: string }[] = [
  { id: 'recent', label: '12 minggu terakhir' },
  { id: 'next', label: 'Menuju lomba' },
  { id: 'race', label: 'Per lomba' },
]

export interface MapRaceOption {
  id: string
  name: string
  date: string
  distanceKm: number
}

/** Paket P · tempat 4: Lari › Progres › Peta latihan. */
export function TrainingMapPanel({ today, next, past, workouts, bare = false }: { today: string; next: MapRaceOption | null; past: MapRaceOption[]; workouts: readonly PlanWorkout[]; bare?: boolean }) {
  const acts = useActivities()
  const day = useMapDaySheet()
  const typeOf = useRunTypeOf()
  const [mode, setMode] = useState<Mode>('recent')
  const [raceId, setRaceId] = useState<string | null>(past[0]?.id ?? null)
  const picked = past.find((r) => r.id === raceId) ?? past[0] ?? null
  const map = useMemo(() => {
    if (!acts) return null
    if (mode === 'next') return next ? buildTrainingMap({ activities: acts, today, race: next, plan: workouts, typeOf }) : null
    if (mode === 'race') return picked ? buildTrainingMap({ activities: acts, today, race: picked, typeOf }) : null
    return buildTrainingMap({ activities: acts, today, typeOf })
  }, [acts, mode, next, picked, today, workouts, typeOf])

  const body = (
      <div data-training-map={mode}>
        <div className="flex rounded-full bg-surface-2 p-[3px] text-[12px]" role="radiogroup" aria-label="Rentang peta">
          {MODES.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} onClick={() => setMode(m.id)} className={cn('flex-1 rounded-full px-1 py-1.5 leading-tight', mode === m.id ? 'bg-bg font-semibold text-ink' : 'text-ink-2')} data-map-mode={m.id}>
              {m.label}
            </button>
          ))}
        </div>
        {mode === 'race' && past.length > 0 && (
          <select value={picked?.id ?? ''} onChange={(e) => setRaceId(e.currentTarget.value)} className="mt-2 h-10 w-full rounded-xl bg-surface-2 px-3 text-sm text-ink" aria-label="Pilih lomba" data-map-race-pick>
            {past.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} · {formatDate(r.date)}
              </option>
            ))}
          </select>
        )}
        {!map ? (
          acts && <Empty>{mode === 'next' ? 'Belum ada lomba berikutnya di program atau Jadwal lomba.' : 'Belum ada lomba yang sudah lewat.'}</Empty>
        ) : (
          <>
            <p className="mt-3 text-base font-bold text-ink" data-map-title>
              {mode === 'next' && map.race ? `Menuju ${map.race.name}` : mapTitle(map)}
            </p>
            <p className="text-[11.5px] text-ink-3" data-map-sub>
              {mode === 'next' ? `${mapTitle(map)} · rencana ${map.plannedDays} lagi` : `${formatDate(map.from)} – ${formatDate(mode === 'race' && map.race ? map.race.date : map.to)} · ${n0(map.totalKm)} km`}
            </p>
            <MapGrid map={map} onDay={day.open} />
            <MapLegend plan={mode === 'next'} dupes={hasMulti(map)} />
            <UntypedRunsLink className="mt-2" />
            {day.notice}
            <p className="mt-1 text-[10.5px] text-ink-3" data-map-tap-hint>
              {TAP_HINT}
            </p>
            {mode !== 'next' && <MapStats map={map} />}
            <ShareButton map={map} />
            <p className="mt-2 text-[10.5px] text-ink-3">Badminton & strength tidak dihitung. Hari tanpa lari tercatat = titik kecil.</p>
          </>
        )}
        {day.sheet}
      </div>
  )
  return bare ? body : (
    <Card title="Peta latihan" icon={<MapIcon size={14} aria-hidden />}>
      {body}
    </Card>
  )
}
