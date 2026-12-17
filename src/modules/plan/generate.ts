/**
 * Generator program lari multi-lomba (Phase 7 tahap 3).
 *
 * Aturan sengaja sederhana & bisa dijelaskan (lihat docs/PLAN.md):
 * - Volume naik maks. max(10%, 3 km)/minggu, minggu ringan tiap N minggu (×0,75).
 * - Long run ≤ 33% volume (40% bila ≤ 3 lari/minggu), naik ≤ 2 km/minggu, dibatasi per jarak lomba.
 * - Sesi berat (quality) 1–2/minggu, tidak bersebelahan dengan long run.
 * - Taper & minggu pemulihan setelah lomba sesuai jarak.
 * - Pace = PERKIRAAN dari lari acuan (rumus Riegel); tanpa acuan → panduan effort saja.
 */
import { weekStart } from '../training/fitness'
import type { PlanPhase, PlanRace, PlanSettings, PlanStart, PlanWorkout, PlanWorkoutKind } from '../storage/types'

export interface PlanInput {
  /** Hari ini (yyyy-mm-dd): workout sebelum tanggal ini tidak dibuat */
  today: string
  races: PlanRace[]
  settings: PlanSettings
  start: PlanStart
}

export type DistClass = '5K' | '10K' | 'HM' | 'FM'
export const distClass = (km: number): DistClass => (km <= 7 ? '5K' : km <= 15 ? '10K' : km <= 30 ? 'HM' : 'FM')
export const DIST_LABEL: Record<DistClass, string> = { '5K': '5K', '10K': '10K', HM: 'Half marathon', FM: 'Marathon' }

export const RULES: Record<DistClass, { peak: number; longCap: number; taper: number; recovery: number; minWeeks: number }> = {
  '5K': { peak: 30, longCap: 12, taper: 1, recovery: 1, minWeeks: 6 },
  '10K': { peak: 40, longCap: 16, taper: 1, recovery: 1, minWeeks: 8 },
  HM: { peak: 50, longCap: 19, taper: 2, recovery: 2, minWeeks: 10 },
  FM: { peak: 65, longCap: 32, taper: 3, recovery: 3, minWeeks: 16 },
}
/** Faktor volume minggu taper sebelum minggu lomba (dari jauh → dekat). */
const TAPER_FACTORS: Record<DistClass, number[]> = { '5K': [], '10K': [], HM: [0.75], FM: [0.8, 0.65] }
/** Faktor volume minggu lomba (di luar jarak lomba itu sendiri). */
const RACE_WEEK_FACTOR: Record<DistClass, number> = { '5K': 0.65, '10K': 0.6, HM: 0.5, FM: 0.45 }
/** Faktor minggu pemulihan setelah lomba, per jumlah minggu pemulihan. */
const RECOVERY_FACTORS: Record<number, number[]> = { 1: [0.7], 2: [0.5, 0.75], 3: [0.45, 0.65, 0.8] }
const RIEGEL = 1.06
const MIN_EASY = 3

// ---------- tanggal ----------
const DAY = 86_400_000
const toUtc = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10)
export const addDays = (iso: string, n: number) => toIso(toUtc(iso) + n * DAY)
export const daysBetween = (a: string, b: string) => Math.round((toUtc(b) - toUtc(a)) / DAY)
/** 0 = Senin … 6 = Minggu */
export const dayOfWeek = (iso: string) => (new Date(toUtc(iso)).getUTCDay() + 6) % 7

export const round05 = (v: number) => Math.round(v * 2) / 2
const r1 = (v: number) => Math.round(v * 10) / 10

// ---------- pace ----------
/** Perkiraan waktu di jarak lain (Riegel, eksponen 1,06). */
export const riegel = (timeSec: number, fromKm: number, toKm: number) => timeSec * (toKm / fromKm) ** RIEGEL

export interface Paces {
  /** pace 10K setara (detik/km) */
  p10: number
  easy: [number, number]
  tempo: [number, number]
  interval: [number, number]
}
export function pacesFrom(ref: PlanStart['ref']): Paces | null {
  if (!ref || ref.distanceKm <= 0 || ref.timeSec <= 0) return null
  const p10 = Math.round(riegel(ref.timeSec, ref.distanceKm, 10) / 10)
  return { p10, easy: [p10 + 55, p10 + 95], tempo: [p10 + 10, p10 + 20], interval: [p10 - 8, p10] }
}
/** Pace lomba: dari target bila ada, kalau tidak perkiraan dari acuan. */
export function racePace(race: PlanRace, ref: PlanStart['ref']): number | null {
  if (race.targetSec) return Math.round(race.targetSec / race.distanceKm)
  if (!ref) return null
  return Math.round(riegel(ref.timeSec, ref.distanceKm, race.distanceKm) / race.distanceKm)
}

// ---------- kerangka mingguan ----------
export interface WeekFrame {
  week: string
  phase: PlanPhase
  race: PlanRace
  /** Minggu ringan di tengah siklus */
  easyWeek: boolean
  volKm: number
  longKm: number
  /** Indeks minggu di dalam fase (0-based) */
  phaseWeek: number
  /** Tanggal lomba sebelumnya (untuk minggu pemulihan) */
  afterRace: string | null
}

/** Lomba santai (fun run): tidak membentuk siklus latihan. */
export const isFunRace = (r: Pick<PlanRace, 'goal'>) => r.goal === 'fun'

export function upcomingRaces(races: PlanRace[], today: string) {
  return races.filter((r) => r.date >= today && r.distanceKm > 0).sort((a, b) => a.date.localeCompare(b.date))
}

export function buildFrames(input: PlanInput): WeekFrame[] {
  const { settings, start, today } = input
  const all = upcomingRaces(input.races, today)
  // Hanya lomba PB yang membentuk siklus (base → build → taper → lomba → pemulihan).
  // Bila semua lomba santai, lomba terakhir jadi acuan siklus tanpa taper.
  const pb = all.filter((r) => !isFunRace(r))
  const races = pb.length ? pb : all.slice(-1)
  const runs = Math.max(1, settings.runDays.length)
  const share = runs <= 3 ? 0.4 : 0.33
  const frames: WeekFrame[] = []
  let cursor = weekStart(today)
  let level = Math.max(start.weeklyKm, runs * MIN_EASY)
  let long = start.longestKm > 0 ? start.longestKm : level * 0.3
  let recover: number[] = []
  let lastRace: string | null = null
  let first = true

  for (const race of races) {
    const raceWeek = weekStart(race.date)
    if (raceWeek < cursor) continue // dua lomba di minggu yang sama: lomba kedua hanya ditambahkan sebagai hari lomba
    const fun = isFunRace(race)
    const cls = distClass(race.distanceKm)
    const rule = RULES[cls]
    const weeks: string[] = []
    for (let w = cursor; w <= raceWeek; w = addDays(w, 7)) weeks.push(w)
    const n = weeks.length
    const rec = recover.slice(0, Math.max(0, n - 1))
    const taper = fun ? [] : TAPER_FACTORS[cls].slice(-Math.max(0, Math.min(TAPER_FACTORS[cls].length, n - rec.length - 1)))
    const buildN = n - rec.length - taper.length - (fun ? 0 : 1)
    const peakN = buildN >= 6 ? Math.min(3, Math.floor(buildN / 4)) : buildN >= 3 ? 1 : 0
    const baseN = Math.round((buildN - peakN) * (first ? 0.45 : 0.25))
    const peakVol = Math.max(start.weeklyKm, Math.min(rule.peak, runs * 12))
    let i = 0

    rec.forEach((f, k) => {
      frames.push({ week: weeks[i++]!, phase: 'recovery', race, easyWeek: false, volKm: r1(level * f), longKm: 0, phaseWeek: k, afterRace: lastRace })
    })
    // Setelah pemulihan: kembali ke ±85% level sebelum lomba tanpa kenaikan di minggu pertama.
    if (rec.length) {
      level = Math.max(level * 0.85, Math.min(start.weeklyKm, level))
      first = true
    }

    let since = 0
    for (let b = 0; b < buildN; b++) {
      const phase: PlanPhase = b < baseN ? 'base' : b < buildN - peakN ? 'build' : 'peak'
      const phaseWeek = phase === 'base' ? b : phase === 'build' ? b - baseN : b - (buildN - peakN)
      since++
      const easyWeek = since === settings.recoveryEvery && b < buildN - 1
      if (easyWeek) {
        since = 0
        frames.push({ week: weeks[i++]!, phase, race, easyWeek, volKm: r1(level * 0.75), longKm: r1(Math.min(long * 0.75, level * 0.75 * share)), phaseWeek, afterRace: null })
        continue
      }
      if (!first && level < peakVol) level = Math.min(peakVol, level + Math.max(level * 0.1, 3))
      first = false
      long = Math.min(rule.longCap, level * share, long + 2)
      frames.push({ week: weeks[i++]!, phase, race, easyWeek, volKm: r1(level), longKm: r1(long), phaseWeek, afterRace: null })
    }
    first = false
    taper.forEach((f, k) => {
      frames.push({ week: weeks[i++]!, phase: 'taper', race, easyWeek: false, volKm: r1(level * f), longKm: r1(long * (k === 0 && taper.length > 1 ? 0.75 : 0.6)), phaseWeek: k, afterRace: null })
    })
    if (!fun) {
      frames.push({ week: weeks[i++]!, phase: 'race', race, easyWeek: false, volKm: r1(level * RACE_WEEK_FACTOR[cls]), longKm: 0, phaseWeek: 0, afterRace: null })
      recover = RECOVERY_FACTORS[rule.recovery] ?? [0.7]
      lastRace = race.date
    }
    cursor = addDays(raceWeek, 7)
  }
  // Lomba santai setelah lomba PB terakhir: pemulihan lalu minggu pemeliharaan (±85% volume, tanpa kenaikan) sampai lomba santai terakhir.
  const tail = all.at(-1)
  if (tail && weekStart(tail.date) >= cursor) {
    const weeks: string[] = []
    for (let w = cursor; w <= weekStart(tail.date); w = addDays(w, 7)) weeks.push(w)
    const rec = recover.slice(0, weeks.length)
    weeks.forEach((week, k) => {
      if (k < rec.length) frames.push({ week, phase: 'recovery', race: tail, easyWeek: false, volKm: r1(level * rec[k]!), longKm: 0, phaseWeek: k, afterRace: lastRace })
      else frames.push({ week, phase: 'base', race: tail, easyWeek: false, volKm: r1(level * 0.85), longKm: r1(long * 0.85), phaseWeek: k - rec.length, afterRace: null })
    })
  }
  return frames
}

// ---------- sesi ----------
const EFFORT = {
  easy: 'Santai — masih bisa ngobrol kalimat penuh',
  long: 'Santai & stabil — masih bisa ngobrol',
  tempo: 'Agak berat tapi terkendali — bicara hanya beberapa kata',
  interval: 'Berat — napas cepat, bentuk lari tetap rapi',
  racePace: 'Pace target lomba — terkendali',
  strides: 'Santai, ditambah akselerasi singkat ringan (bukan sprint penuh)',
  race: 'Lomba — mulai terkendali, jangan terlalu cepat di km awal',
  funRace: 'Santai — nikmati, masih bisa ngobrol',
  strength: 'Terkendali — sisakan 2–3 repetisi (RPE ±7)',
}

type Draft = Omit<PlanWorkout, 'id' | 'planId' | 'status'>

interface Quality {
  title: string
  km: number
  description: string
  pace: [number, number] | null
  effort: string
}

function qualitySession(type: 'tempo' | 'interval' | 'race-pace', km: number, cls: DistClass, rp: number | null, paces: Paces | null): Quality {
  const work = Math.max(2, km - 3.5)
  const wu = 'Pemanasan 2 km santai'
  const cd = 'pendinginan 1,5 km santai'
  if (type === 'tempo') {
    const t = round05(Math.min(8, work))
    const body = t > 5 ? `2 × ${round05(t / 2)} km tempo (jogging 3 menit di antaranya)` : `${t} km tempo kontinu`
    return { title: 'Tempo', km, description: `${wu}, ${body}, ${cd}.`, pace: paces?.tempo ?? null, effort: EFFORT.tempo }
  }
  if (type === 'interval') {
    const short = cls === '5K'
    const reps = short ? Math.min(10, Math.max(4, Math.floor(work / 1.1))) : Math.min(8, Math.max(3, Math.floor(work / 1.4)))
    const body = short ? `${reps} × 800 m (jogging 2 menit di antaranya)` : `${reps} × 1 km (jogging 2–3 menit di antaranya)`
    return { title: 'Interval', km, description: `${wu}, ${body}, ${cd}.`, pace: paces?.interval ?? null, effort: EFFORT.interval }
  }
  const pace: [number, number] | null = rp ? [rp - 3, rp + 3] : null
  let body: string
  if (cls === 'FM') body = `${round05(Math.min(12, work))} km kontinu di pace marathon`
  else if (cls === 'HM') body = `2 × ${round05(Math.min(5, work / 2))} km di pace lomba (jogging 3 menit di antaranya)`
  else if (cls === '10K') body = work >= 6 ? `3 × 2 km di pace lomba (jogging 2 menit di antaranya)` : `${Math.max(3, Math.floor(work / 1.3))} × 1 km di pace lomba (jogging 90 detik)`
  else body = `${Math.max(4, Math.floor(work / 1.2))} × 1 km di pace lomba (jogging 2 menit)`
  return { title: 'Pace lomba', km, description: `${wu}, ${body}, ${cd}.`, pace, effort: EFFORT.racePace }
}

/** Urutan preferensi hari untuk sesi berat: Selasa, Kamis, Rabu, Jumat, Senin, Sabtu, Minggu. */
const QUALITY_PREF = [1, 3, 2, 4, 0, 5, 6]
const adjacent = (a: number, b: number) => Math.abs(a - b) === 1 || Math.abs(a - b) === 6

export function pickQualityDays(runDays: number[], longDay: number, count: number): number[] {
  const out: number[] = []
  for (const d of QUALITY_PREF) {
    if (out.length >= count) break
    if (!runDays.includes(d) || d === longDay || adjacent(d, longDay) || out.some((o) => adjacent(o, d))) continue
    out.push(d)
  }
  return out.sort((a, b) => a - b)
}

function qualityTypes(f: WeekFrame, count: number, weekNo: number, cls: DistClass): ('tempo' | 'interval' | 'race-pace')[] {
  if (f.phase === 'peak') {
    if (count >= 2) return cls === 'FM' ? ['interval', 'race-pace'] : ['race-pace', 'tempo']
    return [weekNo % 2 ? 'interval' : 'race-pace']
  }
  if (count >= 2) return ['tempo', 'interval']
  return [weekNo % 2 ? 'interval' : 'tempo']
}

function easy(date: string, f: WeekFrame, km: number, paces: Paces | null, note?: string): Draft {
  return {
    date,
    week: f.week,
    phase: f.phase,
    kind: 'easy',
    title: 'Easy run',
    distanceKm: km,
    durationMin: null,
    paceSec: paces?.easy ?? null,
    effort: EFFORT.easy,
    description: note ?? 'Lari santai. Kalau badan terasa berat, boleh dipersingkat.',
    key: false,
    strengthTemplateId: null,
  }
}

/** Isi satu minggu menjadi workout harian, lalu sisipkan lomba santai minggu itu. */
function weekWorkouts(f: WeekFrame, input: PlanInput, paces: Paces | null, weekNo: number, races: PlanRace[]): Draft[] {
  const out = cycleWeek(f, input, paces, weekNo, races)
  const funHere = races.filter((r) => isFunRace(r) && weekStart(r.date) === f.week)
  return funHere.length ? insertFunRaces(out, funHere, f, input) : out
}

/**
 * Lomba santai menggantikan lari di hari itu. Bila hari lomba bukan hari lari, satu easy run lain minggu itu dihapus
 * agar volume tidak bertambah. Lomba santai ≥ 8 km juga menggantikan long run minggu itu.
 */
export function insertFunRaces(week: Draft[], fun: readonly PlanRace[], f: WeekFrame, input: PlanInput): Draft[] {
  let out = [...week]
  for (const r of fun) {
    const before = out.length
    out = out.filter((w) => w.kind === 'strength' || w.date !== r.date)
    if (out.length === before) {
      const i = out.findIndex((w) => w.kind === 'easy' && w.date !== addDays(r.date, -1))
      if (i >= 0) out.splice(i, 1)
    }
    if (r.distanceKm >= 8) out = out.filter((w) => w.kind !== 'long')
    out.push(raceDraft(r, f, input))
  }
  return out
}

function raceDraft(r: PlanRace, f: WeekFrame, input: PlanInput): Draft {
  const rpx = racePace(r, input.start.ref)
  if (isFunRace(r))
    return {
      date: r.date,
      week: f.week,
      phase: f.phase,
      kind: 'race',
      title: `${r.name || 'Lomba'} — ${r.distanceKm} km (santai)`,
      distanceKm: r.distanceKm,
      durationMin: r.targetSec ? Math.round(r.targetSec / 60) : null,
      paceSec: r.targetSec ? [rpx! - 10, rpx! + 10] : null,
      effort: EFFORT.funRace,
      description: 'Lomba santai (fun run): tanpa taper, dihitung sebagai lari santai minggu ini. Nikmati — bukan untuk mengejar waktu.',
      key: false,
      strengthTemplateId: null,
    }
  return {
    date: r.date,
    week: f.week,
    phase: 'race',
    kind: 'race',
    title: `${r.name || 'Lomba'} — ${r.distanceKm} km`,
    distanceKm: r.distanceKm,
    durationMin: r.targetSec ? Math.round(r.targetSec / 60) : null,
    paceSec: rpx ? [rpx - 2, rpx + 2] : null,
    effort: EFFORT.race,
    description: r.targetSec ? 'Hari lomba. Pace di atas berasal dari target yang kamu isi.' : 'Hari lomba. Pace (bila ada) adalah perkiraan dari lari acuan, bukan janji hasil.',
    key: true,
    strengthTemplateId: null,
  }
}

function cycleWeek(f: WeekFrame, input: PlanInput, paces: Paces | null, weekNo: number, races: PlanRace[]): Draft[] {
  const { settings, start } = input
  const cls = distClass(f.race.distanceKm)
  const runDays = [...new Set([...settings.runDays, settings.longRunDay])].filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b)
  const out: Draft[] = []
  const dateOf = (d: number) => addDays(f.week, d)
  const rp = racePace(f.race, start.ref)
  const racesHere = races.filter((r) => weekStart(r.date) === f.week && !isFunRace(r))

  if (f.phase === 'race') {
    const raceDays = racesHere.map((r) => dayOfWeek(r.date))
    const firstRaceDay = Math.min(...raceDays)
    for (const r of racesHere) out.push(raceDraft(r, f, input))
    const before = runDays.filter((d) => d < firstRaceDay)
    const tune = cls === '5K' || cls === '10K' || cls === 'HM' ? before.find((d) => firstRaceDay - d >= 3) : undefined
    const easyDays = before.filter((d) => d !== tune)
    let fixed = 0
    if (tune !== undefined) {
      const tuneKm = round05(Math.max(5, Math.min(7, f.volKm * 0.35)))
      fixed += tuneKm
      out.push({
        date: dateOf(tune),
        week: f.week,
        phase: 'race',
        kind: 'quality',
        title: 'Penajaman ringan',
        distanceKm: tuneKm,
        durationMin: null,
        paceSec: rp ? [rp - 3, rp + 3] : null,
        effort: EFFORT.racePace,
        description: 'Pemanasan 2 km, 3–4 × 1 km di pace lomba (jogging 2 menit), pendinginan. Terasa segar, bukan capek.',
        key: true,
        strengthTemplateId: null,
      })
    }
    const cap = cls === '5K' || cls === '10K' ? 6 : 8
    const each = easyDays.length ? Math.min(cap, Math.max(MIN_EASY, round05((f.volKm - fixed) / easyDays.length))) : 0
    for (const d of easyDays) {
      const eve = firstRaceDay - d === 1
      out.push(easy(dateOf(d), f, eve ? MIN_EASY : each, paces, eve ? 'Opsional: jogging pendek 15–20 menit + 3–4 akselerasi ringan, atau istirahat.' : undefined))
    }
    return out
  }

  if (f.phase === 'recovery') {
    const days = runDays.filter((d) => !f.afterRace || daysBetween(f.afterRace, dateOf(d)) > 2)
    const each = days.length ? Math.max(MIN_EASY, round05(f.volKm / days.length)) : 0
    for (const d of days)
      out.push(easy(dateOf(d), f, each, paces, f.phaseWeek === 0 ? 'Pemulihan setelah lomba: benar-benar santai. Kalau masih pegal/nyeri, istirahat saja.' : 'Lari santai pemulihan.'))
    return out
  }

  // base / build / peak / taper
  const long = f.longKm >= MIN_EASY ? round05(f.longKm) : 0
  const hard = f.phase !== 'base' && !f.easyWeek
  const qCount = f.phase === 'taper' ? 1 : hard ? (runDays.length <= 3 ? 1 : 2) : 1
  const qDays = pickQualityDays(runDays, long ? settings.longRunDay : -9, qCount)
  let fixed = long
  const qualities: Draft[] = []
  if (hard) {
    const types = f.phase === 'taper' ? (['race-pace'] as const) : qualityTypes(f, qDays.length, weekNo, cls)
    qDays.forEach((d, k) => {
      const km = round05(Math.min(12, Math.max(5, f.volKm * (f.phase === 'taper' ? 0.18 : 0.2))))
      const q = qualitySession(types[k] ?? 'tempo', km, cls, rp, paces)
      fixed += km
      qualities.push({ date: dateOf(d), week: f.week, phase: f.phase, kind: 'quality', title: q.title, distanceKm: km, durationMin: null, paceSec: q.pace, effort: q.effort, description: q.description, key: true, strengthTemplateId: null })
    })
  }
  const others = runDays.filter((d) => !(long && d === settings.longRunDay) && !(hard && qDays.includes(d)))
  // Easy run tidak melebihi 80% long run (sisa volume tidak dipaksakan).
  const easyCap = long ? Math.max(MIN_EASY, round05(long * 0.8)) : Infinity
  const each = others.length ? Math.min(easyCap, Math.max(MIN_EASY, round05((f.volKm - fixed) / others.length))) : 0
  const stridesDay = hard ? undefined : qDays[0]
  for (const d of others) {
    if (d === stridesDay) {
      out.push({
        ...easy(dateOf(d), f, each, paces),
        kind: 'strides',
        title: 'Easy + strides',
        effort: EFFORT.strides,
        description: 'Lari santai, lalu 6 × 20 detik akselerasi ringan (jalan/jogging 1 menit di antaranya). Melatih kelincahan tanpa capek.',
      })
    } else out.push(easy(dateOf(d), f, each, paces))
  }
  out.push(...qualities)
  if (long)
    out.push({
      date: dateOf(settings.longRunDay),
      week: f.week,
      phase: f.phase,
      kind: 'long',
      title: 'Long run',
      distanceKm: Math.max(long, each),
      durationMin: null,
      paceSec: paces ? [paces.easy[0] + 5, paces.easy[1] + 5] : null,
      effort: EFFORT.long,
      description: f.phase === 'taper' ? 'Long run dipersingkat (taper). Santai.' : 'Lari jauh santai. Bawa minum bila > 75 menit.',
      key: true,
      strengthTemplateId: null,
    })
  return out
}

/** Hari strength: hindari hari & sehari sebelum sesi kunci; utamakan hari tanpa lari; jarak ≥ 2 hari. */
function strengthDays(f: WeekFrame, runs: Draft[], settings: PlanSettings): number[] {
  let count: number = settings.strengthPerWeek
  if (f.phase === 'taper' || f.phase === 'race' || (f.phase === 'recovery' && f.phaseWeek === 0)) count = Math.min(1, count)
  if (!count) return []
  const keyDays = runs.filter((w) => w.key).map((w) => dayOfWeek(w.date))
  const runDays = new Set(runs.map((w) => dayOfWeek(w.date)))
  const raceDay = runs.find((w) => w.kind === 'race' && w.key)
  const funDays = runs.filter((w) => w.kind === 'race' && !w.key).map((w) => dayOfWeek(w.date))
  const blocked = (d: number) =>
    keyDays.includes(d) ||
    keyDays.includes(d + 1) ||
    funDays.includes(d) ||
    funDays.includes(d + 1) ||
    (raceDay !== undefined && dayOfWeek(raceDay.date) - d >= 0 && dayOfWeek(raceDay.date) - d <= 3) ||
    (raceDay !== undefined && d > dayOfWeek(raceDay.date)) ||
    (f.afterRace !== null && daysBetween(f.afterRace, addDays(f.week, d)) <= 2)
  const pref = [0, 2, 4, 1, 3, 5, 6]
  const cands = [...pref.filter((d) => !runDays.has(d)), ...pref.filter((d) => runDays.has(d))].filter((d) => !blocked(d))
  const out: number[] = []
  const take = (ds: number[]) => {
    for (const d of ds) {
      if (out.length >= count) break
      if (out.some((o) => Math.abs(o - d) < 2)) continue
      out.push(d)
    }
  }
  take(cands)
  // Belum cukup: boleh di hari sesi berat (setelah lari, "hari berat sekalian berat"), asal bukan hari/sehari sebelum long run atau lomba.
  if (out.length < count && f.phase !== 'race' && f.phase !== 'taper') {
    const heavy = runs.filter((w) => w.kind === 'long').map((w) => dayOfWeek(w.date))
    take(runs.filter((w) => w.kind === 'quality').map((w) => dayOfWeek(w.date)).filter((d) => !heavy.includes(d) && !heavy.includes(d + 1)))
  }
  return out.sort((a, b) => a - b)
}

export interface Generated {
  frames: WeekFrame[]
  workouts: Draft[]
}

/** Buat seluruh jadwal dari hari ini sampai lomba terakhir. */
export function generatePlan(input: PlanInput): Generated {
  const races = upcomingRaces(input.races, input.today)
  const frames = buildFrames(input)
  const paces = pacesFrom(input.start.ref)
  const templates = input.settings.strengthTemplates.length ? input.settings.strengthTemplates : ['hip-leg']
  const workouts: Draft[] = []
  let rot = 0
  frames.forEach((f, weekNo) => {
    const runs = weekWorkouts(f, input, paces, weekNo, races)
    const str = strengthDays(f, runs, input.settings).map((d): Draft => {
      const light = f.phase === 'taper' || f.phase === 'race' || f.phase === 'recovery'
      const tpl = light ? 'core' : templates[rot++ % templates.length]!
      return {
        date: addDays(f.week, d),
        week: f.week,
        phase: f.phase,
        kind: 'strength',
        title: 'Strength',
        distanceKm: null,
        durationMin: null,
        paceSec: null,
        effort: EFFORT.strength,
        description:
          (light ? 'Versi ringan (core & stabilitas) — menjelang/setelah lomba jangan sampai pegal.' : 'Latihan kekuatan sesuai template. Hentikan bila ada nyeri tajam.') +
          (runs.some((r) => r.date === addDays(f.week, d)) ? ' Lakukan setelah lari (jeda beberapa jam bila bisa).' : ''),
        key: false,
        strengthTemplateId: tpl,
      }
    })
    workouts.push(...[...runs, ...str].filter((w) => w.date >= input.today))
  })
  workouts.sort((a, b) => a.date.localeCompare(b.date) || kindOrder(a.kind) - kindOrder(b.kind))
  return { frames, workouts }
}
const kindOrder = (k: PlanWorkoutKind) => (k === 'strength' ? 1 : 0)

export const runKm = (ws: readonly Pick<PlanWorkout, 'kind' | 'distanceKm'>[]) => r1(ws.reduce((s, w) => s + (w.kind !== 'strength' ? (w.distanceKm ?? 0) : 0), 0))
