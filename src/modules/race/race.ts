/**
 * Rencana hari lomba (Phase 9 tahap 8B).
 *
 * - Waktu acuan: target pengguna → tengah rentang prediksi (bila keyakinan bukan rendah) → tidak ada (hanya rentang).
 * - Pacing per km dengan 3 strategi; total waktu selalu sama dengan waktu acuan.
 * - Panduan HR hanya bila zona berbasis LTHR (pola umum per jarak lomba, bukan aturan).
 * - Checklist race week: data aplikasi (taper, tidur, sepatu, nyeri) + item manual. Bukan diagnosis.
 * - Setelah lomba: rencana vs aktual per km dari rekaman GPX.
 */
import { painKey, painLabel, type PainFlag } from '../checkin/checkin'
import type { Prediction } from '../insights/predict'
import type { ShoeTotal } from '../shoes/shoes'
import type { Activity, Checkin, PlanRace, PlanWorkout } from '../storage/types'
import type { Split } from '../streams/analyze'
import { addDays as addD, daysBetween as daysTo } from '../../lib/dates'
export { daysTo }


// ---------- Setelan per lomba ----------

export type RaceStrategy = 'even' | 'conservative' | 'negative'
export const STRATEGY_LABEL: Record<RaceStrategy, string> = { even: 'Rata', conservative: 'Start konservatif', negative: 'Negative split' }
export const STRATEGY_HINT: Record<RaceStrategy, string> = {
  even: 'Pace sama dari awal sampai akhir.',
  conservative: 'Awal sedikit lebih lambat (±3%), tengah rata, dorong di akhir. Paling aman untuk lomba pertama / cuaca panas.',
  negative: 'Paruh kedua ±2% lebih cepat dari paruh pertama.',
}
/** 12C: kelonggaran panas — pace target diperlambat sesuai suhu pagi lomba (patokan umum, bukan rumus pasti). */
export type HeatLevel = 0 | 1 | 2 | 3
export const HEAT_LABEL: Record<HeatLevel, string> = { 0: '≤ 22°C', 1: '23–26°C', 2: '27–29°C', 3: '≥ 30°C' }
export const HEAT_PCT: Record<HeatLevel, number> = { 0: 0, 1: 0.015, 2: 0.03, 3: 0.05 }
export const HEAT_HINT = 'Panas & lembap membuat HR naik di pace yang sama. Pakai waktu yang sudah dilonggarkan, minum sedikit-sedikit, dan jangan kejar waktu target di cuaca terik.'
/** Waktu total setelah kelonggaran panas. */
export const heatAdjusted = (totalSec: number, heat: HeatLevel) => Math.round(totalSec * (1 + HEAT_PCT[heat]))
export const RACE_PLANS_KEY = 'racePlans'
export interface RacePlanState {
  strategy: RaceStrategy
  /** id item checklist yang sudah dicentang */
  checked: string[]
  /** lari hasil lomba yang dipilih manual (null = otomatis) */
  activityId: string | null
  /** 12C: kelonggaran panas (0 = tidak ada) */
  heat?: HeatLevel
  /** Paket L: jawaban evaluasi setelah lomba */
  review?: RaceAnswers
  /** Paket L: pengguna menyatakan lari yang terdeteksi bukan lomba — popup tidak muncul lagi */
  dismissed?: boolean
}
export type RacePlans = Record<string, RacePlanState>

// ---------- Paket L: jawaban evaluasi lomba ----------
export type RaceWeather = 'cool' | 'hot' | 'rain'
export type RaceStart = 'fast' | 'ok' | 'crowd'
export type RaceSleep = 'lt5' | '5to7' | 'gt7'
export type RacePain = 'none' | 'mild' | 'bad'
export interface RaceAnswers {
  /** waktu resmi (chip time) dari panitia, detik; null = tidak diisi */
  officialSec: number | null
  rpe: number | null
  weather: RaceWeather | null
  start: RaceStart | null
  sleep: RaceSleep | null
  pain: RacePain | null
  at: number
}
const inSet = (v: unknown, xs: readonly string[]) => v === null || (typeof v === 'string' && xs.includes(v))
export function validAnswers(v: unknown): v is RaceAnswers {
  if (typeof v !== 'object' || v === null) return false
  const a = v as RaceAnswers
  return (
    (a.officialSec === null || (typeof a.officialSec === 'number' && a.officialSec > 0)) &&
    (a.rpe === null || (typeof a.rpe === 'number' && a.rpe >= 1 && a.rpe <= 10)) &&
    inSet(a.weather, ['cool', 'hot', 'rain']) &&
    inSet(a.start, ['fast', 'ok', 'crowd']) &&
    inSet(a.sleep, ['lt5', '5to7', 'gt7']) &&
    inSet(a.pain, ['none', 'mild', 'bad']) &&
    typeof a.at === 'number'
  )
}
export const DEFAULT_RACE_PLAN: RacePlanState = { strategy: 'conservative', checked: [], activityId: null }

export function validRacePlans(v: unknown): v is RacePlans {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  return Object.values(v).every(
    (p) =>
      typeof p === 'object' &&
      p !== null &&
      ['even', 'conservative', 'negative'].includes((p as RacePlanState).strategy) &&
      Array.isArray((p as RacePlanState).checked) &&
      (p as RacePlanState).checked.every((c) => typeof c === 'string') &&
      ((p as RacePlanState).activityId === null || typeof (p as RacePlanState).activityId === 'string') &&
      ((p as RacePlanState).heat === undefined || [0, 1, 2, 3].includes((p as RacePlanState).heat as number)) &&
      ((p as RacePlanState).review === undefined || validAnswers((p as RacePlanState).review)) &&
      ((p as RacePlanState).dismissed === undefined || typeof (p as RacePlanState).dismissed === 'boolean'),
  )
}

// ---------- Waktu acuan ----------

export interface Goal {
  sec: number | null
  source: 'target' | 'prediction' | null
  /** cek target terhadap prediksi */
  note: string | null
  warn: boolean
}

export function goalTime(race: PlanRace, p: Prediction | null): Goal {
  if (race.goal === 'fun')
    return race.targetSec
      ? { sec: race.targetSec, source: 'target', note: 'Lomba santai — target hanya patokan, tidak dibandingkan dengan prediksi. Sesuaikan dengan ritme keluarga.', warn: false }
      : { sec: null, source: null, note: 'Santai — tanpa target waktu. Nikmati larinya.', warn: false }
  const reliable = p && p.range && p.timeSec !== null && p.confidence !== 'low'
  if (race.targetSec) {
    if (!reliable) return { sec: race.targetSec, source: 'target', note: 'Prediksi belum cukup yakin untuk menilai target ini.', warn: false }
    const [fast, slow] = p.range!
    if (race.targetSec < fast) {
      const need = Math.round((fast - race.targetSec) / race.distanceKm)
      return { sec: race.targetSec, source: 'target', note: `Target lebih cepat dari ujung tercepat prediksi (±${need} dtk/km). Pace awal yang terlalu cepat berisiko “meledak” di akhir — pertimbangkan strategi konservatif.`, warn: true }
    }
    if (race.targetSec > slow) return { sec: race.targetSec, source: 'target', note: 'Target lebih lambat dari prediksi — terasa nyaman bila kondisi baik.', warn: false }
    return { sec: race.targetSec, source: 'target', note: 'Target ada di dalam rentang prediksi.', warn: false }
  }
  if (reliable) return { sec: Math.round((p.range![0] + p.range![1]) / 2), source: 'prediction', note: 'Belum ada target — memakai tengah rentang prediksi.', warn: false }
  return { sec: null, source: null, note: 'Belum ada target dan prediksi belum cukup yakin. Isi target di program, atau lakukan time trial 5K untuk acuan.', warn: false }
}

// ---------- Pacing ----------

export interface PaceRow {
  /** 1-based; baris terakhir bisa parsial */
  km: number
  distM: number
  paceSec: number
  /** waktu kumulatif di akhir baris */
  cumSec: number
}

function factors(n: number, strategy: RaceStrategy): number[] {
  if (strategy === 'even') return Array(n).fill(1)
  if (strategy === 'negative') return Array.from({ length: n }, (_, i) => (i < n / 2 ? 1.02 : 0.98))
  const start = n <= 4 ? 1 : 2
  const finish = n <= 4 ? 1 : 2
  return Array.from({ length: n }, (_, i) => (i < start ? 1.03 : i >= n - finish ? 0.98 : 1))
}

/** Pace per km yang totalnya tepat `totalSec`. */
export function pacePlan(distanceKm: number, totalSec: number, strategy: RaceStrategy): PaceRow[] {
  const full = Math.floor(distanceKm + 1e-9)
  const rest = Math.round((distanceKm - full) * 1000)
  const dists = [...Array(full).fill(1000), ...(rest >= 10 ? [rest] : [])] as number[]
  const f = factors(dists.length, strategy)
  const weighted = dists.reduce((s, d, i) => s + (d / 1000) * f[i]!, 0)
  const base = totalSec / weighted
  let cum = 0
  return dists.map((d, i) => {
    const pace = base * f[i]!
    cum += (pace * d) / 1000
    return { km: i + 1, distM: d, paceSec: Math.round(pace), cumSec: Math.round(cum) }
  })
}

/** Rentang HR umum per jarak lomba (fraksi LTHR). Bagian akhir lomba (± 15% terakhir) boleh di atasnya. */
export function hrBand(distanceKm: number, lthr: number): [number, number] {
  const [lo, hi] = distanceKm <= 6 ? [1.0, 1.05] : distanceKm <= 12 ? [0.95, 1.01] : distanceKm <= 25 ? [0.9, 0.96] : [0.84, 0.9]
  return [Math.round(lthr * lo), Math.round(lthr * hi)]
}

// ---------- Checklist race week ----------

export type CheckStatus = 'ok' | 'warn' | 'info'
export interface CheckItem {
  id: string
  title: string
  detail: string
  /** status otomatis dari data (null = item manual) */
  status: CheckStatus | null
  /** tampil mulai H-n */
  fromDay: number
}

export interface ChecklistInput {
  race: PlanRace
  today: string
  workouts: readonly PlanWorkout[] | null
  checkins: readonly Checkin[]
  pain: readonly PainFlag[]
  /** sepatu default/aktif + totalnya */
  shoe: ShoeTotal | null
  /** 13C: 'hard' = sepatu ini paling sering dipakai di sesi keras/lomba (bukan sekadar default) */
  shoeReason?: 'hard' | 'default'
  /** 13C: jam start "HH:MM" dari Jadwal lomba (bila diisi) */
  startTime?: string | null
}

/** "HH:MM" dikurangi sejumlah menit (melewati tengah malam ikut berputar). */
export function clockMinus(hhmm: string, min: number): string {
  const [h, m] = hhmm.split(':').map(Number) as [number, number]
  const t = (((h * 60 + m - min) % 1440) + 1440) % 1440
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

/** 13C: item Hari H — jam sarapan & tiba dihitung dari jam start bila ada. */
export function hDayItem(startTime: string | null | undefined, fun: boolean): CheckItem {
  const st = startTime && /^\d{2}:\d{2}$/.test(startTime) ? startTime : null
  const why = fun ? 'untuk parkir, toilet, dan kumpul bersama' : 'untuk parkir, toilet, dan pemanasan'
  return {
    id: 'hday',
    title: st ? `Hari H: sarapan ${clockMinus(st, 150)}, tiba ${clockMinus(st, 45)}` : 'Hari H: sarapan & tiba di lokasi',
    detail: st
      ? `Start ${st}. Sarapan ringan ±2½ jam sebelum start, tiba di lokasi ±45 menit sebelum start ${why}.`
      : `Sarapan ringan ±2½ jam sebelum start, tiba di lokasi ±45 menit sebelum start ${why}. Isi jam start di Jadwal lomba supaya jamnya dihitung.`,
    status: null,
    fromDay: 1,
  }
}

export function raceChecklist(x: ChecklistInput): CheckItem[] {
  if (x.race.goal === 'fun') return funChecklist(x)
  const { race } = x
  const out: CheckItem[] = []
  const weekFrom = addD(race.date, -7)
  const sessions = (x.workouts ?? []).filter((w) => w.date >= weekFrom && w.date < race.date && w.kind !== 'strength')
  out.push({
    id: 'taper',
    title: 'Taper minggu lomba',
    detail: sessions.length
      ? `${sessions.length} sesi di 7 hari terakhir program (${sessions.map((w) => w.title).join(', ')}). Jangan menambah sesi untuk “mengejar” — kebugaran tidak naik dalam seminggu.`
      : 'Kurangi volume ±40–50%, pertahankan 1 sesi pendek di pace lomba. Jangan menambah sesi baru.',
    status: 'info',
    fromDay: 14,
  })
  const recent = x.checkins.filter((c) => c.date >= addD(x.today, -6) && c.date <= x.today && c.sleepHours !== null)
  if (recent.length >= 3) {
    const avg = Math.round((recent.reduce((s, c) => s + c.sleepHours!, 0) / recent.length) * 10) / 10
    out.push({
      id: 'sleep',
      title: `Tidur rata-rata ${avg.toLocaleString('id-ID')} jam (${recent.length} hari)`,
      detail: avg < 6.5 ? 'Kurang dari ±7 jam. Tidur 2 malam sebelum lomba lebih berpengaruh daripada malam terakhir — usahakan lebih awal.' : 'Sudah cukup. Malam terakhir sering sulit tidur; itu wajar.',
      status: avg < 6.5 ? 'warn' : 'ok',
      fromDay: 7,
    })
  } else out.push({ id: 'sleep', title: 'Tidur', detail: 'Check-in tidur belum cukup (< 3 hari). Usahakan ±7–8 jam di minggu lomba.', status: 'info', fromDay: 7 })
  if (x.shoe) {
    const km = Math.round(x.shoe.totalKm)
    // 13C: sepatu yang sudah dipakai di sesi keras/lomba tidak lagi dianggap "baru" walau km < 30
    const fresh = km < 30 && x.shoeReason !== 'hard'
    const warn = fresh || x.shoe.ratio >= 0.85
    out.push({
      id: 'shoe',
      title: `Sepatu: ${x.shoe.shoe.name} (${km} km)`,
      detail: `${x.shoeReason === 'hard' ? 'Paling sering dipakai di sesi keras/lomba 90 hari terakhir. ' : ''}${fresh ? 'Masih baru — coba dulu di 1–2 lari termasuk sedikit di pace lomba sebelum dipakai lomba.' : x.shoe.ratio >= 0.85 ? 'Mendekati batas km. Pakai bila masih nyaman; jangan ganti ke sepatu yang belum pernah dipakai.' : 'Sudah teruji. Jangan ganti sepatu di hari lomba.'}`,
      status: warn ? 'warn' : 'ok',
      fromDay: 14,
    })
  } else out.push({ id: 'shoe', title: 'Sepatu', detail: 'Pakai sepatu yang sudah teruji di lari panjang. Catat sepatu di Lari › Ringkasan untuk cek km.', status: 'info', fromDay: 14 })
  const pains = x.pain.filter((p) => p.max3 > 0)
  if (pains.length)
    out.push({
      id: 'pain',
      title: `Nyeri tercatat: ${pains.map((p) => `${p.label} ${p.max3}/10`).join(', ')}`,
      detail: 'Lari dengan nyeri yang tajam, bertambah saat lari, atau membuat langkah berubah tidak disarankan. Bila ragu, konsultasikan ke dokter/fisioterapis. Aplikasi tidak mendiagnosis cedera.',
      status: 'warn',
      fromDay: 14,
    })
  out.push({ id: 'h1', title: 'H-1: jogging 15–20 menit + 3–4 akselerasi, atau istirahat', detail: 'Makan malam yang biasa (tidak mencoba makanan baru). Siapkan semua perlengkapan malam sebelumnya.', status: null, fromDay: 3 })
  out.push(hDayItem(x.startTime, false))
  out.push({ id: 'gear', title: 'Perlengkapan', detail: 'Nomor dada + peniti/chip, jam terisi penuh (tali HR dikencangkan), baju & kaus kaki yang sudah pernah dipakai, sepatu.', status: null, fromDay: 3 })
  out.push({ id: 'warmup', title: 'Pemanasan', detail: '10 menit jogging santai, drill ringan (A-skip, high knee), 3–4 akselerasi 15–20 detik. Selesai ±10 menit sebelum start.', status: null, fromDay: 3 })
  if (race.distanceKm >= 15)
    out.push({ id: 'fuel', title: 'Asupan', detail: 'Gel/karbohidrat tiap ±40–45 menit, mulai sebelum terasa lapar; minum di pos air. Pakai produk yang sudah dicoba saat latihan.', status: null, fromDay: 7 })
  else out.push({ id: 'fuel', title: 'Asupan', detail: 'Untuk jarak ini cukup sarapan ringan 2–3 jam sebelum start dan minum secukupnya. Gel biasanya tidak diperlukan.', status: null, fromDay: 3 })
  return out
}

/** Checklist lomba santai (bareng keluarga): tanpa taper/target, fokus logistik & kenyamanan. */
export function funChecklist(x: ChecklistInput): CheckItem[] {
  const out: CheckItem[] = []
  out.push({ id: 'family', title: 'Bareng keluarga', detail: 'Sepakati titik kumpul bila terpisah, bawa air & camilan untuk anak, topi dan sunscreen. Ikuti ritme yang paling lambat — ini bukan hari mengejar waktu.', status: null, fromDay: 7 })
  const pains = x.pain.filter((p) => p.max3 > 0)
  if (pains.length)
    out.push({
      id: 'pain',
      title: `Nyeri tercatat: ${pains.map((p) => `${p.label} ${p.max3}/10`).join(', ')}`,
      detail: 'Bila nyeri tajam atau bertambah saat lari, jalan kaki atau berhenti. Aplikasi tidak mendiagnosis cedera.',
      status: 'warn',
      fromDay: 14,
    })
  out.push(hDayItem(x.startTime, true))
  out.push({ id: 'gear', title: 'Perlengkapan', detail: 'Nomor dada semua anggota keluarga, sepatu yang sudah nyaman, jam terisi, HP untuk foto.', status: null, fromDay: 3 })
  out.push({ id: 'fuel', title: 'Sarapan & minum', detail: 'Sarapan ringan 2–3 jam sebelum start; minum secukupnya di pos air.', status: null, fromDay: 3 })
  out.push({ id: 'warmup', title: 'Pemanasan ringan', detail: '5–10 menit jalan cepat/jogging pelan bersama, gerakan sendi ringan.', status: null, fromDay: 3 })
  return out
}

/** Nyeri apa pun (skor > 0) dalam 3 hari terakhir — di minggu lomba ambang pengingat lebih rendah dari insight harian. */
export function recentPain(checkins: readonly Checkin[], today: string): PainFlag[] {
  const out = new Map<string, PainFlag>()
  for (const c of checkins) {
    const ago = daysTo(c.date, today)
    if (ago < 0 || ago > 2) continue
    for (const p of c.pain) {
      if (p.score <= 0) continue
      const k = painKey(p)
      const e = out.get(k) ?? { key: k, label: painLabel(p), days: 0, max3: 0, today: 0 }
      e.days++
      e.max3 = Math.max(e.max3, p.score)
      if (ago === 0) e.today = p.score
      out.set(k, e)
    }
  }
  return [...out.values()].sort((a, b) => b.max3 - a.max3)
}

// ---------- Setelah lomba ----------

/** Lari di tanggal lomba dengan jarak ±15% (paling dekat jaraknya). */
const pace = (a: Activity) => (a.elapsedSec ?? a.movingSec ?? Infinity) / (a.distanceKm || 1)

export function findRaceActivity(race: PlanRace, activities: readonly Activity[]): Activity | null {
  return (
    activities
      .filter((a) => a.date === race.date && a.distanceKm !== null && Math.abs(a.distanceKm - race.distanceKm) <= race.distanceKm * 0.15)
      // lari bertanda lomba diutamakan, lalu pace tercepat (pemanasan/jogging di hari yang sama lebih lambat)
      .sort((a, b) => Number(b.runType?.type === 'race') - Number(a.runType?.type === 'race') || pace(a) - pace(b))[0] ?? null
  )
}

export interface SplitCompare {
  km: number
  planPace: number
  actualPace: number | null
  /** + = lebih lambat dari rencana */
  deltaSec: number | null
}

export function compareSplits(plan: readonly PaceRow[], splits: readonly Split[]): SplitCompare[] {
  return plan.map((r) => {
    const s = splits.find((x) => x.index === r.km)
    const actual = s && s.paceSec !== null && s.distM >= Math.min(500, r.distM * 0.8) ? s.paceSec : null
    return { km: r.km, planPace: r.paceSec, actualPace: actual, deltaSec: actual !== null ? Math.round(actual - r.paceSec) : null }
  })
}

export interface RaceResult {
  timeSec: number
  /** elapsed dipakai bila ada (mendekati waktu resmi) */
  basis: 'elapsed' | 'moving'
  vsGoalSec: number | null
  /** relatif terhadap rentang prediksi sebelum lomba */
  vsPrediction: 'faster' | 'within' | 'slower' | null
  /** pola pacing aktual: paruh 2 vs paruh 1 (dtk/km, − = lebih cepat) */
  halfDiff: number | null
}

export function raceResult(a: Activity, goalSec: number | null, before: Prediction | null, splits: readonly Split[] | null): RaceResult | null {
  const timeSec = a.elapsedSec ?? a.movingSec
  if (!timeSec) return null
  const r = before?.range && before.confidence !== 'low' ? before.range : null
  let halfDiff: number | null = null
  const full = (splits ?? []).filter((s) => s.distM >= 900 && s.paceSec !== null)
  if (full.length >= 2) {
    const h = Math.floor(full.length / 2)
    const avg = (xs: Split[]) => xs.reduce((s, x) => s + x.paceSec!, 0) / xs.length
    halfDiff = Math.round(avg(full.slice(full.length - h)) - avg(full.slice(0, h)))
  }
  return {
    timeSec,
    basis: a.elapsedSec ? 'elapsed' : 'moving',
    vsGoalSec: goalSec ? timeSec - goalSec : null,
    vsPrediction: r ? (timeSec < r[0] ? 'faster' : timeSec > r[1] ? 'slower' : 'within') : null,
    halfDiff,
  }
}

/** 13C: ringkasan hasil untuk Beranda — waktu & selisih dari target (detik; negatif = lebih cepat). */
export interface RaceReview {
  timeSec: number | null
  vsTargetSec: number | null
  found: boolean
}

export function raceReview(race: PlanRace, chosen: Activity | null): RaceReview {
  if (!chosen) return { timeSec: null, vsTargetSec: null, found: false }
  const t = chosen.elapsedSec ?? chosen.movingSec ?? null
  return { timeSec: t, vsTargetSec: t !== null && race.targetSec ? t - race.targetSec : null, found: true }
}
