import { addDays, mondayOf } from '../../lib/dates'
import type { Activity, PlanWorkout, RunType } from '../storage/types'
import { effectiveStatus, matchWorkouts } from '../plan/track'
import { overlappingIds, type RunWindowFields } from '../activities/duplicates'

/** Paket P (Peta latihan): N minggu Senin–Minggu, satu bulatan per hari = jarak lari hari itu. */
export const MAP_WEEKS = 12
/** Angka di dalam bulatan hanya untuk lari sejauh ini atau lebih. */
export const LABEL_MIN_KM = 10

/**
 * 15F: kategori warna bulatan. easy = easy/recovery (hijau), quality = tempo/interval/fartlek (merah),
 * other = long run, moderate, progresif, lari-jalan, lainnya (kuning), race = lomba (api), unknown = jenis belum diketahui (abu-abu).
 */
export type RunCat = 'easy' | 'other' | 'quality' | 'race' | 'unknown'
export const CAT_COLOR: Record<RunCat, string> = { easy: '#3ddc97', other: '#f5c044', quality: '#ff4f6d', race: '#ff6a3d', unknown: '#6f7c8c' }
/** Urutan "paling berat" bila sehari ada beberapa lari. */
const CAT_RANK: Record<RunCat, number> = { unknown: 0, easy: 1, other: 2, quality: 3, race: 4 }

export function runCat(t: RunType | null | undefined): RunCat {
  if (!t) return 'unknown'
  if (t === 'easy' || t === 'recovery') return 'easy'
  if (t === 'tempo' || t === 'interval' || t === 'fartlek') return 'quality'
  if (t === 'race') return 'race'
  return 'other'
}
export function planCat(w: Pick<PlanWorkout, 'kind'>): RunCat {
  if (w.kind === 'easy' || w.kind === 'strides') return 'easy'
  if (w.kind === 'quality') return 'quality'
  if (w.kind === 'race') return 'race'
  return 'other'
}
const harder = (a: RunCat | null, b: RunCat): RunCat => (a === null || CAT_RANK[b] > CAT_RANK[a] ? b : a)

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
  /** 15F: warna lari hari itu (yang paling berat); null = tidak ada lari */
  cat: RunCat | null
  /** 15F: warna rencana (hari yang belum lewat) */
  planCat: RunCat | null
  /** 15F: km jadwal yang terlewat (sudah lewat, tidak ada lari, tidak dilewati/diistirahatkan) */
  missedKm: number | null
}

export interface MapWeek {
  start: string
  days: MapDay[]
  doneKm: number
  planKm: number
  race: boolean
  /** 15F: % km lari santai (easy/recovery); null bila tidak ada lari atau > separuh km belum diketahui jenisnya */
  easyPct: number | null
  /** 15F: jumlah sesi lari terlewat */
  missed: number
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
  /** 15F: jenis lari (konfirmasi / tebakan yang cukup yakin); tanpa ini semua lari abu-abu */
  typeOf?: (a: BuildMapInput['activities'][number]) => RunType | null
}

export function buildTrainingMap({ activities, today, end, weeks = MAP_WEEKS, race = null, plan = [], typeOf }: BuildMapInput): TrainingMap {
  const last = end ?? race?.date ?? today
  const firstMon = addDays(mondayOf(last), -7 * (weeks - 1))
  const to = addDays(mondayOf(last), 6)
  // lari tercatat hanya s.d. hari ini, dan s.d. hari lomba bila peta lomba
  const actualUntil = race && race.date < today ? race.date : today
  const byDay = new Map<string, number>()
  const runsOf = new Map<string, BuildMapInput['activities'][number][]>()
  const catOf = new Map<string, RunCat>()
  const easyKm = new Map<string, number>()
  const unknownKm = new Map<string, number>()
  const trainKm = new Map<string, number>()
  for (const a of activities) {
    if (a.date < firstMon || a.date > to || a.date > actualUntil) continue
    const km = a.distanceKm ?? 0
    if (km > 0) {
      byDay.set(a.date, (byDay.get(a.date) ?? 0) + km)
      runsOf.set(a.date, [...(runsOf.get(a.date) ?? []), a])
      const c = runCat(typeOf?.(a))
      catOf.set(a.date, harder(catOf.get(a.date) ?? null, c))
      if (c === 'easy') easyKm.set(a.date, (easyKm.get(a.date) ?? 0) + km)
      if (c === 'unknown') unknownKm.set(a.date, (unknownKm.get(a.date) ?? 0) + km)
      // lomba tidak dihitung ke % santai (bukan latihan)
      if (c !== 'race') trainKm.set(a.date, (trainKm.get(a.date) ?? 0) + km)
    }
  }
  const dupeDays = new Set<string>()
  for (const [date, rs] of runsOf) {
    if (rs.length < 2) continue
    const full = rs.filter((r): r is typeof r & RunWindowFields => r.id !== undefined && r.startTime !== undefined)
    if (full.length >= 2 && overlappingIds(full).size > 0) dupeDays.add(date)
  }
  const planDay = new Map<string, number>()
  const planCatOf = new Map<string, RunCat>()
  const missedDay = new Map<string, number>()
  // 15G: pencocokan sama dengan Jadwal (termasuk lari ±1 hari di hari tanpa rencana)
  const matches = plan.length ? matchWorkouts(plan, activities.filter((a) => a.date <= actualUntil), []) : new Map()
  for (const w of plan) {
    if (w.date < firstMon || w.date > to) continue
    if (w.date < today) {
      // terlewat: aturan Jadwal (effectiveStatus) — tanpa lari di tanggal itu, tidak dilewati / diistirahatkan
      const km = w.kind === 'race' ? null : plannedRunKm(w)
      if (km !== null && effectiveStatus(w, matches.get(w.id), today) === 'missed') missedDay.set(w.date, (missedDay.get(w.date) ?? 0) + km)
      continue
    }
    if (race && w.date > race.date) continue
    const km = plannedRunKm(w)
    if (km !== null) {
      planDay.set(w.date, (planDay.get(w.date) ?? 0) + km)
      planCatOf.set(w.date, harder(planCatOf.get(w.date) ?? null, planCat(w)))
    }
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
    let easy = 0
    let unknown = 0
    let plainKm = 0
    let missed = 0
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
        // 0.11.53: jumlahkan jarak asli, baru dibulatkan — sama dengan Beranda & Jadwal
        done += raw!
        longest = Math.max(longest ?? 0, km)
        maxKm = Math.max(maxKm, km)
      }
      if (planKm !== null && !isRace) {
        plannedDays++
        pl += planKm
        maxKm = Math.max(maxKm, planKm)
      }
      const mk = missedDay.get(date)
      if (mk !== undefined) missed++
      if (km !== null && !isRace) {
        plainKm += trainKm.get(date) ?? 0
        easy += easyKm.get(date) ?? 0
        unknown += unknownKm.get(date) ?? 0
      }
      days.push({
        date,
        km,
        planKm: isRace ? null : planKm,
        race: isRace,
        today: date === today,
        future: date > actualUntil,
        runs: runsOf.get(date)?.length ?? 0,
        dupe: dupeDays.has(date),
        cat: km !== null ? (catOf.get(date) ?? 'unknown') : null,
        planCat: planKm !== null && !isRace ? (planCatOf.get(date) ?? 'other') : null,
        missedKm: mk !== undefined ? round1(mk) : null,
      })
    }
    total += done
    const easyPct = plainKm > 0 && unknown <= plainKm / 2 ? Math.round((easy / plainKm) * 100) : null
    out.push({ start, days, doneKm: round1(done), planKm: round1(pl), race: days.some((x) => x.race), easyPct, missed })
  }
  // minggu terberat tidak menghitung lomba itu sendiri (biar jelas porsi latihannya)
  let heaviest: TrainingMap['heaviest'] = null
  out.forEach((w, index) => {
    const km = round1(w.days.reduce((s, x) => s + (x.km !== null && !x.race ? byDay.get(x.date)! : 0), 0))
    if (km > 0 && (!heaviest || km > heaviest.km)) heaviest = { index, km }
  })
  return { weeks: out, from: firstMon, to, runDays, plannedDays, totalKm: round1(total), longestKm: longest, heaviest, maxKm, race }
}

/** 0..1 — ukuran bulatan (15F): 3 tingkat yang mudah dibedakan — < 5 km kecil, 5–< 10 km sedang, ≥ 10 km besar. */
export function bubbleScale(km: number): number {
  return km >= 10 ? 1 : km >= 5 ? 0.72 : 0.48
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
