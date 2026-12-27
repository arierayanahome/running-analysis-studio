import { addDays, mondayOf } from '../../lib/dates'
import type { Activity, PlanWorkout } from '../storage/types'
import { overlappingIds, type RunWindowFields } from '../activities/duplicates'

/** Paket P (Peta latihan): N minggu Senin–Minggu, satu bulatan per hari = jarak lari hari itu. */
export const MAP_WEEKS = 12
/** Angka di dalam bulatan hanya untuk lari sejauh ini atau lebih. */
export const LABEL_MIN_KM = 10

export interface MapRace {
  date: string
  distanceKm: number
  name?: string
}

export interface MapDay {
  date: string
  /** km lari yang benar-benar tercatat (lari ganda di hari yang sama dijumlah); null = tidak ada lari */
  km: number | null
  /** km rencana dari Jadwal untuk hari yang belum lewat; null = tidak ada rencana lari */
  planKm: number | null
  race: boolean
  today: boolean
  /** setelah hari ini (atau setelah lomba di peta lomba): tidak ada data lari */
  future: boolean
  /** 15E: jumlah lari tercatat di hari itu */
  runs: number
  /** 15E: ada lari yang jamnya tumpang tindih → kemungkinan dobel */
  dupe: boolean
}

export interface MapWeek {
  start: string
  days: MapDay[]
  doneKm: number
  planKm: number
  race: boolean
}

export interface TrainingMap {
  weeks: MapWeek[]
  from: string
  to: string
  runDays: number
  plannedDays: number
  totalKm: number
  longestKm: number | null
  heaviest: { index: number; km: number } | null
  /** km terbesar (lari atau rencana) — dasar ukuran bulatan */
  maxKm: number
  race: MapRace | null
}

/** Label singkat jarak lomba di bulatan: 5K, 10K, HM, FM. */
export function raceShort(km: number): string {
  if (Math.abs(km - 21.1) <= 0.3) return 'HM'
  if (Math.abs(km - 42.2) <= 0.4) return 'FM'
  return `${Math.round(km * 10) / 10}K`.replace('.', ',')
}

/** km rencana sebuah sesi lari (penyesuaian yang dipakai ikut dihitung); null = bukan lari / dilewati / istirahat. */
export function plannedRunKm(w: PlanWorkout): number | null {
  if (w.kind === 'strength' || w.status === 'skipped') return null
  const a = w.adjustment
  if (a?.decision === 'applied') {
    if (a.to === 'rest') return null
    if (a.km !== null) return a.km > 0 ? a.km : null
  }
  return w.distanceKm !== null && w.distanceKm > 0 ? w.distanceKm : null
}

const round1 = (v: number) => Math.round(v * 10) / 10

export interface BuildMapInput {
  /** id/startTime/durasi opsional: bila ada, dipakai untuk menandai lari yang kemungkinan dobel (15E) */
  activities: readonly (Pick<Activity, 'date' | 'distanceKm'> & Partial<RunWindowFields>)[]
  today: string
  /** hari terakhir peta (minggunya jadi baris terakhir); default hari ini atau tanggal lomba */
  end?: string
  weeks?: number
  race?: MapRace | null
  /** sesi Jadwal: dipakai untuk hari yang belum lewat */
  plan?: readonly PlanWorkout[]
}

export function buildTrainingMap({ activities, today, end, weeks = MAP_WEEKS, race = null, plan = [] }: BuildMapInput): TrainingMap {
  const last = end ?? race?.date ?? today
  const firstMon = addDays(mondayOf(last), -7 * (weeks - 1))
  const to = addDays(mondayOf(last), 6)
  // lari tercatat hanya s.d. hari ini, dan s.d. hari lomba bila peta lomba
  const actualUntil = race && race.date < today ? race.date : today
  const byDay = new Map<string, number>()
  const runsOf = new Map<string, BuildMapInput['activities'][number][]>()
  for (const a of activities) {
    if (a.date < firstMon || a.date > to || a.date > actualUntil) continue
    const km = a.distanceKm ?? 0
    if (km > 0) {
      byDay.set(a.date, (byDay.get(a.date) ?? 0) + km)
      runsOf.set(a.date, [...(runsOf.get(a.date) ?? []), a])
    }
  }
  const dupeDays = new Set<string>()
  for (const [date, rs] of runsOf) {
    if (rs.length < 2) continue
    const full = rs.filter((r): r is typeof r & RunWindowFields => r.id !== undefined && r.startTime !== undefined)
    if (full.length >= 2 && overlappingIds(full).size > 0) dupeDays.add(date)
  }
  const planDay = new Map<string, number>()
  for (const w of plan) {
    if (w.date < today || w.date < firstMon || w.date > to) continue
    if (race && w.date > race.date) continue
    const km = plannedRunKm(w)
    if (km !== null) planDay.set(w.date, (planDay.get(w.date) ?? 0) + km)
  }
  const out: MapWeek[] = []
  let runDays = 0
  let plannedDays = 0
  let total = 0
  let longest: number | null = null
  let maxKm = 0
  for (let i = 0; i < weeks; i++) {
    const start = addDays(firstMon, 7 * i)
    const days: MapDay[] = []
    let done = 0
    let pl = 0
    for (let d = 0; d < 7; d++) {
      const date = addDays(start, d)
      const raw = byDay.get(date)
      const km = raw !== undefined ? round1(raw) : null
      const isRace = !!race && date === race.date
      // rencana hanya bila belum ada lari tercatat di hari itu
      const p = km === null ? planDay.get(date) : undefined
      const planKm = p !== undefined ? round1(p) : null
      if (km !== null) {
        runDays++
        done += km
        longest = Math.max(longest ?? 0, km)
        maxKm = Math.max(maxKm, km)
      }
      if (planKm !== null && !isRace) {
        plannedDays++
        pl += planKm
        maxKm = Math.max(maxKm, planKm)
      }
      days.push({ date, km, planKm: isRace ? null : planKm, race: isRace, today: date === today, future: date > actualUntil, runs: runsOf.get(date)?.length ?? 0, dupe: dupeDays.has(date) })
    }
    total += done
    out.push({ start, days, doneKm: round1(done), planKm: round1(pl), race: days.some((x) => x.race) })
  }
  // minggu terberat tidak menghitung lomba itu sendiri (biar jelas porsi latihannya)
  let heaviest: TrainingMap['heaviest'] = null
  out.forEach((w, index) => {
    const km = round1(w.days.reduce((s, x) => s + (x.km !== null && !x.race ? x.km : 0), 0))
    if (km > 0 && (!heaviest || km > heaviest.km)) heaviest = { index, km }
  })
  return { weeks: out, from: firstMon, to, runDays, plannedDays, totalKm: round1(total), longestKm: longest, heaviest, maxKm, race }
}

/** 0..1 — ukuran bulatan; luas sebanding jarak (akar), lari pendek tetap kelihatan. */
export function bubbleScale(km: number, maxKm: number): number {
  const top = Math.max(maxKm, 10)
  return 0.38 + 0.62 * Math.sqrt(Math.min(1, km / top))
}

/** Judul otomatis: "12 minggu, 41 hari lari". */
export const mapTitle = (m: TrainingMap) => `${m.weeks.length} minggu, ${m.runDays} hari lari`

/** Angka di dalam bulatan (lari ≥ 10 km), dibulatkan. */
export const bubbleLabel = (km: number | null) => (km !== null && km >= LABEL_MIN_KM ? String(Math.round(km)) : '')

/** Minggu ke berapa (1-based) hari ini di peta; null bila di luar peta. */
export function weekOfToday(m: TrainingMap, today: string): number | null {
  const i = m.weeks.findIndex((w) => w.days.some((d) => d.date === today))
  return i < 0 ? null : i + 1
}
