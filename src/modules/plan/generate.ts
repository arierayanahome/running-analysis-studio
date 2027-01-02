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
import type { PlanGoal, PlanPhase, PlanRace, PlanSettings, PlanStart, PlanWorkout, PlanWorkoutKind } from '../storage/types'
import { templateForPlace } from '../strength/templates'
import { addDays, daysBetween, weekdayOf } from '../../lib/dates'
export { addDays, daysBetween }

export interface PlanInput {
  /** Hari ini (yyyy-mm-dd): workout sebelum tanggal ini tidak dibuat */
  today: string
  races: PlanRace[]
  settings: PlanSettings
  start: PlanStart
  /** 12B: tujuan & opsi coach; kosong = program lomba lama */
  goal?: PlanGoal | null
}

/** Id lomba sintetis untuk uji akhir tujuan non-lomba (tidak disimpan di plan.races). */
export const GOAL_TEST_ID = 'goal-test'
const isAerobicGoal = (g: PlanGoal | null | undefined) => g?.kind === 'hr' || g?.kind === 'base'

/**
 * Lomba yang membentuk siklus. Tujuan non-lomba (pace/hr/base) = satu "uji akhir" sintetis di tanggal akhir:
 * pace → uji waktu di jarak target (PB: ada puncak & taper), hr/base → tes aerobik santai (tanpa taper).
 */
export function planRaces(input: Pick<PlanInput, 'races' | 'goal'>): PlanRace[] {
  const g = input.goal
  if (!g || g.kind === 'race' || !g.endDate) return input.races
  // v0.10.56: lomba santai tambahan ikut (tidak membentuk siklus)
  const extra = input.races.filter((r) => isFunRace(r) && r.id !== GOAL_TEST_ID && r.date < g.endDate!)
  if (g.kind === 'pace' || g.kind === 'vo2') {
    const km = g.kind === 'vo2' ? 5 : (g.distanceKm ?? 5)
    return [{ id: GOAL_TEST_ID, name: `Uji ${km.toLocaleString('id-ID')} km`, date: g.endDate, distanceKm: km, targetSec: g.targetPaceSec ? Math.round(g.targetPaceSec * km) : null, goal: 'pb' }, ...extra]
  }
  return [...extra, { id: GOAL_TEST_ID, name: 'Tes akhir', date: g.endDate, distanceKm: 5, targetSec: null, goal: 'fun' }]
}

/** Tanggal uji akhir untuk program N minggu: hari long run di minggu terakhir. */
export const goalEndDate = (today: string, weeks: number, longRunDay: number) => addDays(weekStart(today), (Math.max(1, weeks) - 1) * 7 + longRunDay)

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
/** 0 = Senin … 6 = Minggu */
export const dayOfWeek = (iso: string) => weekdayOf(iso)

export const round05 = (v: number) => Math.round(v * 2) / 2
/** 0.11.38: jarak dipendekkan ke `f`, minimal 3 km — tapi tidak pernah lebih jauh dari jarak semula. */
export const shortenKm = (km: number, f: number) => Math.min(km, Math.max(3, round05(km * f)))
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

/** Porsi long run maksimal untuk half/full marathon (5K/10K: 33%, atau 40% bila ≤ 3 hari lari). */
export const LONG_SHARE_ENDURANCE = 0.4
/** Batas bawah long run (lari terpanjang 8 minggu) tidak boleh melebihi porsi ini dari volume minggu itu. */
export const LONG_FLOOR_MAX = 0.5

export function buildFrames(input: PlanInput): WeekFrame[] {
  const { settings, start, today } = input
  const cautious = !!input.goal?.conservative
  const all = upcomingRaces(planRaces(input), today)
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
    // audit program 31 Des: sisa 0 minggu → tanpa taper. Dulu slice(-0) = seluruh daftar → minggu melebihi yang ada → crash (layar hitam).
    const taperN = Math.max(0, Math.min(TAPER_FACTORS[cls].length, n - rec.length - 1))
    const taper = fun || taperN === 0 ? [] : TAPER_FACTORS[cls].slice(-taperN)
    const buildN = n - rec.length - taper.length - (fun ? 0 : 1)
    const peakN = buildN >= 6 ? Math.min(3, Math.floor(buildN / 4)) : buildN >= 3 ? 1 : 0
    const baseN = Math.round((buildN - peakN) * (first ? 0.45 : 0.25))
    const peakVol = Math.max(start.weeklyKm, Math.min(rule.peak, runs * 12))
    // audit program 31 Des nomor 5: HM/FM — long run boleh 40% volume (dulu 33% → marathon mentok ±21 km) dan di minggu
    // bangun tidak turun di bawah lari terpanjang 8 minggu terakhir (tetap ≤ batas jarak & ≤ 50% volume minggu itu).
    const endurance = cls === 'HM' || cls === 'FM'
    const sh = endurance ? Math.max(share, LONG_SHARE_ENDURANCE) : share
    const longFloor = (lv: number) => (endurance ? Math.min(rule.longCap, start.longestKm, lv * LONG_FLOOR_MAX) : 0)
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
        frames.push({ week: weeks[i++]!, phase, race, easyWeek, volKm: r1(level * 0.75), longKm: r1(Math.min(long * 0.75, level * 0.75 * sh)), phaseWeek, afterRace: null })
        continue
      }
      // 12B mode hati-hati: naik murni ±10% (min. 1 km), tanpa lompatan 3 km
      if (!first && level < peakVol) level = Math.min(peakVol, level + (cautious ? Math.max(level * 0.1, 1) : Math.max(level * 0.1, 3)))
      first = false
      long = Math.max(longFloor(level), Math.min(rule.longCap, level * sh, long + 2))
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
export const EFFORT = {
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

export type Draft = Omit<PlanWorkout, 'id' | 'planId' | 'status'>
const RUN_WALK = 'Run-walk: 4 menit lari santai, 1 menit jalan, ulangi. Mulai hati-hati — hentikan bila nyeri bertambah.'

interface Quality {
  title: string
  km: number
  description: string
  pace: [number, number] | null
  effort: string
}

export function qualitySession(type: 'tempo' | 'interval' | 'race-pace', km: number, cls: DistClass, rp: number | null, paces: Paces | null): Quality {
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

/** gap = jarak hari minimum antar sesi berat (2 = tidak bersebelahan; 40+: 3 = minimal 2 hari santai di antaranya). */
export function pickQualityDays(runDays: number[], longDay: number, count: number, gap = 2): number[] {
  const out: number[] = []
  const near = (a: number, b: number) => Math.min(Math.abs(a - b), 7 - Math.abs(a - b)) < gap
  for (const d of QUALITY_PREF) {
    if (out.length >= count) break
    if (!runDays.includes(d) || d === longDay || adjacent(d, longDay) || out.some((o) => near(o, d))) continue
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

/** 12C: tujuan VO2max — interval di tiap minggu berat (2 sesi: interval + tempo/pace lomba bergantian). */
function vo2Types(count: number, weekNo: number): ('tempo' | 'interval' | 'race-pace')[] {
  if (count >= 2) return ['interval', weekNo % 2 ? 'race-pace' : 'tempo']
  return ['interval']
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

export function raceDraft(r: PlanRace, f: Pick<WeekFrame, 'week' | 'phase'>, input: Pick<PlanInput, 'start'>): Draft {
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
  const goal = input.goal
  // 12B: mode hati-hati = 3 minggu pertama tanpa sesi berat & strides, easy run sebagai run-walk
  const cautious = !!goal?.conservative && weekNo < 3
  const aerobic = isAerobicGoal(goal)
  const hard = f.phase !== 'base' && !f.easyWeek && !cautious
  const qCount = f.phase === 'taper' || aerobic ? 1 : hard ? (runDays.length <= 3 ? 1 : 2) : 1
  const qDays = pickQualityDays(runDays, long ? settings.longRunDay : -9, qCount, goal?.masters ? 3 : 2)
  let fixed = long
  const qualities: Draft[] = []
  if (hard) {
    const types = f.phase === 'taper' ? (['race-pace'] as const) : aerobic ? (['tempo'] as const) : goal?.kind === 'vo2' ? vo2Types(qDays.length, weekNo) : qualityTypes(f, qDays.length, weekNo, cls)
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
  const stridesDay = hard || cautious ? undefined : qDays[0]
  for (const d of others) {
    if (cautious) out.push(easy(dateOf(d), f, each, paces, RUN_WALK))
    else if (d === stridesDay) {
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
      description: f.phase === 'taper' ? 'Long run dipersingkat (taper). Santai.' : cautious ? `${RUN_WALK} Ini long run minggu ini — boleh lebih pendek bila badan belum siap.` : 'Lari jauh santai. Bawa minum bila > 75 menit.',
      key: true,
      strengthTemplateId: null,
    })
  trimToPlan(out, f.volKm, f.easyWeek)
  return out
}

/**
 * Audit program 31 Des nomor 6–7: pembulatan 0,5 km dan batas minimal sesi (easy 3 km, sesi berat 5 km) dulu membuat
 * total minggu lewat rencana. Easy run dipotong 0,5 km per langkah (yang terpanjang dulu, tidak di bawah 3 km) sampai
 * total ≤ rencana + 0,5 km. Di minggu ringan, bila masih lewat, easy run dijadikan istirahat (minimal 1 tersisa).
 */
function trimToPlan(out: Draft[], planKm: number, mayDrop: boolean): void {
  const runKm = () => out.reduce((a, w) => a + (w.kind === 'strength' ? 0 : (w.distanceKm ?? 0)), 0)
  const easies = () => out.filter((w) => w.kind === 'easy' || w.kind === 'strides')
  for (let guard = 0; guard < 200 && runKm() > planKm + 0.5; guard++) {
    const longest = easies().filter((w) => (w.distanceKm ?? 0) > MIN_EASY).sort((a, b) => (b.distanceKm ?? 0) - (a.distanceKm ?? 0))[0]
    if (longest) {
      longest.distanceKm = round05((longest.distanceKm ?? 0) - 0.5)
      continue
    }
    const list = easies()
    if (!mayDrop || list.length <= 1) break
    const plain = list.filter((w) => w.kind === 'easy')
    out.splice(out.indexOf(plain[plain.length - 1] ?? list[list.length - 1]!), 1)
  }
}

/** Hari terlarang untuk strength: hari & sehari sebelum sesi kunci/fun run, 3 hari menjelang lomba, setelah lomba, 2 hari pasca-lomba. */
function blockedDays(f: WeekFrame, runs: Draft[], allowBeforeQuality = false): (d: number) => boolean {
  const keyDays = runs.filter((w) => w.key).map((w) => dayOfWeek(w.date))
  const beforeOk = allowBeforeQuality ? runs.filter((w) => w.key && w.kind === 'quality').map((w) => dayOfWeek(w.date)) : []
  const raceDay = runs.find((w) => w.kind === 'race' && w.key)
  const funDays = runs.filter((w) => w.kind === 'race' && !w.key).map((w) => dayOfWeek(w.date))
  return (d: number) =>
    keyDays.includes(d) ||
    (keyDays.includes(d + 1) && !beforeOk.includes(d + 1)) ||
    funDays.includes(d) ||
    funDays.includes(d + 1) ||
    (raceDay !== undefined && dayOfWeek(raceDay.date) - d >= 0 && dayOfWeek(raceDay.date) - d <= 3) ||
    (raceDay !== undefined && d > dayOfWeek(raceDay.date)) ||
    (f.afterRace !== null && daysBetween(f.afterRace, addDays(f.week, d)) <= 2)
}

/**
 * v0.10.53: 1 sesi program pencegahan per minggu (bukan minggu taper/lomba). Hari libur atau easy run yang tidak
 * terlarang & bukan hari strength lain; utamakan berjarak ≥ 1 hari dari strength. Bila penuh, boleh sehari sebelum
 * interval/tempo (tidak sebelum long run/lomba). null = tidak ada hari yang cocok.
 */
export function preventionDay(f: WeekFrame, runs: Draft[], strengthDays: readonly number[]): number | null {
  if (f.phase === 'taper' || f.phase === 'race') return null
  const runOn = (d: number) => runs.find((w) => dayOfWeek(w.date) === d)
  const rest = (ds: number[]) => [...ds.filter((d) => !runOn(d)), ...ds.filter((d) => runOn(d))]
  // ketat dulu; bila tidak ada hari, boleh sehari sebelum interval/tempo (program ringan tanpa beban) — tidak sebelum long run/lomba
  for (const loose of [false, true]) {
    const blocked = blockedDays(f, runs, loose)
    const ok = (d: number) => !blocked(d) && !strengthDays.includes(d) && (!runOn(d) || runOn(d)!.kind === 'easy' || runOn(d)!.kind === 'strides')
    const pref = [3, 1, 5, 0, 2, 4, 6].filter(ok)
    const apart = pref.filter((d) => strengthDays.every((s) => Math.abs(s - d) >= 2))
    const day = rest(apart)[0] ?? rest(pref)[0]
    if (day !== undefined) return day
  }
  return null
}

/** Hari strength: hindari hari & sehari sebelum sesi kunci; utamakan hari tanpa lari; jarak ≥ 2 hari. */
function strengthDays(f: WeekFrame, runs: Draft[], settings: PlanSettings): number[] {
  let count: number = settings.strengthPerWeek
  if (f.phase === 'taper' || f.phase === 'race' || (f.phase === 'recovery' && f.phaseWeek === 0)) count = Math.min(1, count)
  if (!count) return []
  const runDays = new Set(runs.map((w) => dayOfWeek(w.date)))
  const blocked = blockedDays(f, runs)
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
  const races = upcomingRaces(planRaces(input), input.today)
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
          (input.goal && !light ? ` ${strengthDose(weekNo, f.easyWeek)}` : '') +
          (runs.some((r) => r.date === addDays(f.week, d)) ? ' Lakukan setelah lari (jeda beberapa jam bila bisa).' : ''),
        key: false,
        strengthTemplateId: tpl,
      }
    })
    const prevId = input.settings.preventTemplate
    const pd = prevId ? preventionDay(f, runs, str.map((w) => dayOfWeek(w.date))) : null
    const prev: Draft[] =
      pd === null
        ? []
        : [
            {
              date: addDays(f.week, pd),
              week: f.week,
              phase: f.phase,
              kind: 'strength',
              title: 'Pencegahan',
              distanceKm: null,
              durationMin: null,
              paceSec: null,
              effort: EFFORT.strength,
              description:
                'Program pencegahan ±20 menit, tanpa beban berat — untuk mencegah, bukan mengobati. Lewati bila sedang nyeri di area itu.' +
                (runs.some((r) => r.date === addDays(f.week, pd)) ? ' Boleh setelah easy run.' : ''),
              key: false,
              strengthTemplateId: prevId!,
            },
          ]
    workouts.push(...[...runs, ...str, ...prev].filter((w) => w.date >= input.today))
  })
  if (input.goal) applyGoal(workouts, frames, input, paces)
  workouts.sort((a, b) => a.date.localeCompare(b.date) || kindOrder(a.kind) - kindOrder(b.kind))
  return { frames, workouts }
}
const kindOrder = (k: PlanWorkoutKind) => (k === 'strength' ? 1 : 0)

export const runKm = (ws: readonly Pick<PlanWorkout, 'kind' | 'distanceKm'>[]) => r1(ws.reduce((s, w) => s + (w.kind !== 'strength' ? (w.distanceKm ?? 0) : 0), 0))

// ---------- 12B: tujuan & coach ----------

/** Progres strength: 2×10 → 3×10 → 3×8–12 (+beban); minggu ringan lari = 2 set ringan. */
export function strengthDose(weekNo: number, easyWeek: boolean): string {
  if (easyWeek) return 'Minggu ringan: 2 set, beban ringan.'
  if (weekNo < 2) return 'Dosis: 2 set × 10, beban ringan — fokus teknik.'
  if (weekNo < 4) return 'Dosis: 3 set × 10.'
  return 'Dosis: 3 set × 8–12; naikkan beban sedikit bila set terakhir masih sisa ≥ 3 repetisi.'
}

const isWeekend = (iso: string) => dayOfWeek(iso) >= 5
/** Pace (detik/km) untuk menghitung durasi: sisi lambat pace easy, atau 7:30/km bila tanpa acuan. */
const slowPace = (paces: Paces | null) => (paces ? Math.max(...paces.easy) : 450)

/** Volume minggu (km) minimum untuk checkpoint uji 5 km. */
const CHECKPOINT_TT_MIN_KM = 20

function checkpointDraft(base: Draft, goal: PlanGoal, kind: 'tt' | 'hr', paces: Paces | null): Draft {
  if (kind === 'hr') {
    const hr = goal.targetHr ?? goal.hr?.easy[1] ?? null
    return {
      ...base,
      kind: 'quality',
      key: true,
      title: 'Checkpoint: tes aerobik 30 menit',
      paceSec: paces?.easy ?? null,
      effort: hr ? `Santai, jaga HR ≤ ${hr} bpm` : 'Santai — masih bisa ngobrol',
      description: `Pemanasan 10 menit jalan/jogging, lalu 30 menit lari stabil${hr ? ` di HR ≤ ${hr} bpm` : ' santai'}. Catat pace rata-rata: makin cepat di HR yang sama = aerobik membaik.`,
      strengthTemplateId: null,
    }
  }
  const km = Math.min(goal.kind === 'pace' && goal.distanceKm ? goal.distanceKm : 5, 5)
  return {
    ...base,
    kind: 'quality',
    key: true,
    title: `Checkpoint: uji ${km.toLocaleString('id-ID')} km`,
    distanceKm: round05(km + 3.5),
    paceSec: null,
    effort: 'Usaha penuh terkendali — mulai sedikit lebih pelan dari target',
    description: `Pemanasan 2 km + 3 akselerasi, uji ${km.toLocaleString('id-ID')} km usaha penuh (rute datar, pagi), pendinginan 1,5 km. Hasilnya dipakai menilai progres & menyesuaikan pace.`,
    strengthTemplateId: null,
  }
}

/**
 * Sesudah jadwal dasar: tes minggu 1, checkpoint tiap 4 minggu, uji akhir, batas waktu luang, panduan HR, Rumah/Gym strength.
 * Mengubah `workouts` di tempat.
 */
function applyGoal(workouts: Draft[], frames: WeekFrame[], input: PlanInput, paces: Paces | null) {
  const goal = input.goal!
  const longDay = input.settings.longRunDay
  const swappable = (w: Draft) => (w.kind === 'easy' || w.kind === 'strides' || (w.kind === 'quality' && !w.title.startsWith('Checkpoint'))) && dayOfWeek(w.date) !== longDay
  const replaceIn = (week: string, make: (w: Draft) => Draft) => {
    const i = workouts.findIndex((w) => w.week === week && w.kind !== 'strength' && swappable(w) && w.date >= input.today && Math.abs(dayOfWeek(w.date) - longDay) >= 2)
    if (i >= 0) workouts[i] = make(workouts[i]!)
  }
  const ckKind: 'tt' | 'hr' = isAerobicGoal(goal) ? 'hr' : 'tt'
  // tes minggu 1 (opsional)
  if (goal.weekOneTest !== 'none' && frames[0]) {
    replaceIn(frames[0].week, (w) =>
      goal.weekOneTest === 'lthr30'
        ? {
            ...w,
            kind: 'quality',
            key: true,
            title: 'Tes LTHR 30 menit',
            paceSec: null,
            effort: 'Usaha lomba 30 menit, sendirian, stabil',
            description: 'Pemanasan 15 menit. Lari 30 menit seperti lomba (sendiri, rute datar). Rata-rata HR 20 menit terakhir ≈ LTHR — aplikasi membacanya dari rekaman jam (Profil fisiologis).',
            strengthTemplateId: null,
          }
        : { ...checkpointDraft(w, goal, 'tt', paces), title: 'Tes awal: uji 5 km' },
    )
  }
  // checkpoint tiap 4 minggu (minggu ke-4, 8, …) di fase dasar/bangun/puncak
  frames.forEach((f, k) => {
    if (!goal.checkpoints || (k + 1) % 4 !== 0 || k === frames.length - 1) return
    if (f.phase !== 'base' && f.phase !== 'build' && f.phase !== 'peak') return
    // 0.11.47: uji 5 km (±8,5 km) terlalu besar untuk minggu kecil → tes aerobik santai dulu
    replaceIn(f.week, (w) => checkpointDraft(w, goal, f.volKm < CHECKPOINT_TT_MIN_KM ? 'hr' : ckKind, paces))
  })
  // uji akhir tujuan non-lomba
  const end = workouts.findIndex((w) => w.kind === 'race' && goal.kind !== 'race' && w.date === goal.endDate)
  if (end >= 0 && isAerobicGoal(goal)) workouts[end] = { ...checkpointDraft(workouts[end]!, goal, 'hr', paces), title: 'Tes akhir: aerobik 30 menit' }
  else if (end >= 0) workouts[end] = { ...workouts[end]!, title: `Uji akhir — ${workouts[end]!.distanceKm} km`, description: 'Uji akhir program: lari usaha penuh di jarak target. Bandingkan dengan tes awal & checkpoint.' }
  // batas waktu luang (easy/long/strides saja; sesi berat tidak dipotong)
  if (goal.minutes) {
    const sp = slowPace(paces)
    workouts.forEach((w, i) => {
      if ((w.kind !== 'easy' && w.kind !== 'long' && w.kind !== 'strides') || !w.distanceKm) return
      const min = isWeekend(w.date) ? goal.minutes!.weekend : goal.minutes!.weekday
      if (!min) return
      const cap = Math.max(MIN_EASY, round05((min * 60) / sp))
      if (w.distanceKm > cap) workouts[i] = { ...w, distanceKm: cap, description: `${w.description} (Dibatasi waktu luang ±${min} menit.)` }
    })
  }
  // panduan HR
  if (goal.intensity === 'hr' && goal.hr) {
    const hr = goal.hr
    workouts.forEach((w, i) => {
      if (w.kind === 'strength' || w.kind === 'race') return
      const band = w.kind === 'quality' ? (w.title === 'Interval' ? hr.interval : w.title.startsWith('Checkpoint') || w.title.startsWith('Tes') ? null : hr.tempo) : hr.easy
      if (band) workouts[i] = { ...w, hrBpm: band, effort: `HR ${band[0]}–${band[1]} bpm · ${w.effort}` }
    })
  }
  // strength: tempat default (gym bila ada akses) & template setara
  workouts.forEach((w, i) => {
    if (w.kind !== 'strength' || !w.strengthTemplateId) return
    const place: 'home' | 'gym' = goal.equipment.gym ? 'gym' : 'home'
    workouts[i] = { ...w, strengthPlace: place, strengthTemplateId: templateForPlace(w.strengthTemplateId, place, goal.equipment) }
  })
}
