/**
 * Profil fisiologis (Phase 9 tahap 7E): VO2max (VDOT & dari HR), threshold pace, LTHR, zona HR, waktu per zona.
 *
 * Semua ESTIMASI dengan rentang & keyakinan — bukan hasil lab.
 * - VDOT: rumus Jack Daniels dari usaha keras tercepat (6 minggu).
 * - VO2max dari HR: biaya oksigen lari (ACSM, dikoreksi tanjakan) per split stabil dibanding %HR cadangan (Swain: %HRR ≈ %VO2R).
 *   Panas & lembap menaikkan HR → cenderung meremehkan.
 * - LTHR: tes 30 menit (Friel: rata-rata HR 20 menit terakhir) atau otomatis dari usaha keras stabil ≥ 20 menit.
 */
import { effortsFor, type EffortLevel } from '../insights/predict'
import type { Activity, ActivityStream, Checkin, RunType } from '../storage/types'
import { checkManualZones, effectiveRestHr, estimateMaxHr, estimateRestHr, type MaxHrEstimate } from './baseHr'
import { memoCache, streamSig, type BestEffort, type StreamAnalysis } from '../streams/analyze'
import { channelsOf } from '../streams/channels'
import { unheldStream } from '../streams/held'
import type { Insight } from '../insights/home'
import { formatPace, parsePace } from '../journal/validate'
import { DAY_MS as DAY, addDays as addD, dayMs as dms } from '../../lib/dates'

export type Conf = 'high' | 'medium' | 'low'
const r1 = (v: number) => Math.round(v * 10) / 10

// ---------- Setelan ----------

import { validWatchLog, type WatchEntry } from './watchLog'
export const PHYSIO_KEY = 'physio'
export interface PhysioSettings {
  maxHr: number | null
  restHr: number | null
  /** LTHR dari lari tes 30 menit yang dipilih (dihitung app dari rekaman). 10S: tanpa `lthrFrom` (ketikan manual lama) diabaikan. */
  lthr: number | null
  lthrFrom: { activityId: string; date: string } | null
  /** VO2max versi Zepp (pembanding) */
  zeppVo2: number | null
  /** Ambang laktat versi Zepp (10O): HR wajib, pace & tanggal opsional */
  zeppLt: ZeppLt | null
  /** LTHR yang dipakai untuk zona HR bila keduanya ada. Default 'zepp'. */
  ltSource: LtSource
  /** 11M: batas bawah Z2..Z5 disalin dari jam; bila ada, mengalahkan semua hitungan app */
  zonesManual?: [number, number, number, number] | null
  /** 15M: riwayat angka dari jam (VO2max & LT). Tidak ada = belum dimulai (dibuat dari angka saat ini). */
  watchLog?: WatchEntry[]
  /** 0.11.49: HR maks dari umur — dihitung saat dibaca (`readPhysio`), tidak disimpan. */
  ageMax?: number | null
}
export type LtSource = 'zepp' | 'app'
export interface ZeppLt {
  hr: number
  paceSec: number | null
  date: string | null
}
export const EMPTY_PHYSIO: PhysioSettings = { maxHr: null, restHr: null, lthr: null, lthrFrom: null, zeppVo2: null, zeppLt: null, ltSource: 'zepp', zonesManual: null }

const validZeppLt = (v: unknown): boolean => {
  if (v === undefined || v === null) return true
  if (typeof v !== 'object') return false
  const z = v as Record<string, unknown>
  return (
    typeof z.hr === 'number' &&
    z.hr >= 100 &&
    z.hr <= 220 &&
    (z.paceSec === null || (typeof z.paceSec === 'number' && z.paceSec >= 150 && z.paceSec <= 900)) &&
    (z.date === null || (typeof z.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(z.date)))
  )
}

export function validPhysio(v: unknown): v is PhysioSettings {
  if (typeof v !== 'object' || v === null) return false
  const s = v as Record<string, unknown>
  const n = (x: unknown, lo: number, hi: number) => x === null || (typeof x === 'number' && x >= lo && x <= hi)
  return (
    n(s.maxHr, 120, 230) &&
    n(s.restHr, 30, 100) &&
    n(s.lthr, 100, 220) &&
    n(s.zeppVo2, 20, 90) &&
    (s.lthrFrom === null || (typeof s.lthrFrom === 'object' && s.lthrFrom !== null)) &&
    validZeppLt(s.zeppLt) &&
    (s.ltSource === undefined || s.ltSource === 'zepp' || s.ltSource === 'app') &&
    (s.watchLog === undefined || validWatchLog(s.watchLog)) &&
    (s.zonesManual === undefined || s.zonesManual === null || (Array.isArray(s.zonesManual) && s.zonesManual.length === 4 && checkManualZones(s.zonesManual as number[], null) === null))
  )
}

export interface PhysioForm {
  maxHr: string
  restHr: string
  lthr: string
  zeppVo2: string
  zeppLtHr: string
  zeppLtPace: string
  zeppLtDate: string
  z2: string
  z3: string
  z4: string
  z5: string
}
export const toPhysioForm = (s: PhysioSettings): PhysioForm => ({
  maxHr: s.maxHr?.toString() ?? '',
  restHr: s.restHr?.toString() ?? '',
  lthr: s.lthr?.toString() ?? '',
  zeppVo2: s.zeppVo2?.toString().replace('.', ',') ?? '',
  zeppLtHr: s.zeppLt?.hr.toString() ?? '',
  zeppLtPace: s.zeppLt?.paceSec ? formatPace(s.zeppLt.paceSec) : '',
  zeppLtDate: s.zeppLt?.date ?? '',
  z2: s.zonesManual?.[0]?.toString() ?? '',
  z3: s.zonesManual?.[1]?.toString() ?? '',
  z4: s.zonesManual?.[2]?.toString() ?? '',
  z5: s.zonesManual?.[3]?.toString() ?? '',
})

/** Validasi isian. `lthrFrom` = sumber tes 30 menit; 10S: LTHR hanya disimpan bila berasal dari tes (analisa app tidak bisa diketik). */
export function validatePhysioForm(
  f: PhysioForm,
  lthrFrom: PhysioSettings['lthrFrom'],
  ltSource: LtSource = 'zepp',
  today?: string,
): { value: PhysioSettings | null; errors: Partial<Record<keyof PhysioForm, string>> } {
  const errors: Partial<Record<keyof PhysioForm, string>> = {}
  const num = (k: keyof PhysioForm, lo: number, hi: number, int = true): number | null => {
    const raw = f[k].trim().replace(',', '.')
    if (!raw) return null
    const v = Number(raw)
    if (!Number.isFinite(v) || v < lo || v > hi || (int && !Number.isInteger(v))) {
      errors[k] = `Isi angka ${lo}–${hi}.`
      return null
    }
    return int ? v : Math.round(v * 10) / 10
  }
  const maxHr = num('maxHr', 120, 230)
  const restHr = num('restHr', 30, 100)
  const lthr = num('lthr', 100, 220)
  const zeppVo2 = num('zeppVo2', 20, 90, false)
  if (maxHr && restHr && restHr > maxHr - 40) errors.restHr = 'HR istirahat terlalu dekat dengan HR maks.'
  if (maxHr && lthr && lthr >= maxHr) errors.lthr = 'LTHR harus di bawah HR maks.'
  // Ambang laktat Zepp
  const zHr = num('zeppLtHr', 100, 220)
  if (maxHr && zHr && zHr >= maxHr) errors.zeppLtHr = 'HR ambang harus di bawah HR maks.'
  const paceRaw = parsePace(f.zeppLtPace)
  let zPace: number | null = null
  if (paceRaw !== null) {
    if (Number.isNaN(paceRaw) || paceRaw < 150 || paceRaw > 900) errors.zeppLtPace = 'Tulis pace seperti 5:45 (2:30–15:00 /km).'
    else zPace = paceRaw
  }
  const dRaw = f.zeppLtDate.trim()
  let zDate: string | null = null
  if (dRaw) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dRaw) || Number.isNaN(Date.parse(dRaw))) errors.zeppLtDate = 'Tanggal tidak valid.'
    else if (today && dRaw > today) errors.zeppLtDate = 'Tanggal tes tidak boleh di masa depan.'
    else zDate = dRaw
  }
  if (!zHr && !errors.zeppLtHr && (zPace !== null || zDate !== null)) errors.zeppLtHr = 'Isi HR ambang dari Zepp (pace & tanggal opsional).'
  // 11M: zona manual dari jam — keempat batas atau tidak sama sekali
  const zRaw = (['z2', 'z3', 'z4', 'z5'] as const).map((k) => {
    const t = f[k].trim()
    return t ? Number(t) : null
  })
  const zErr = checkManualZones(zRaw.map((x) => (x !== null && Number.isNaN(x) ? -1 : x)), maxHr)
  if (zErr) errors.z2 = zErr
  if (Object.keys(errors).length) return { value: null, errors }
  const zonesManual = zRaw.every((x) => x !== null) ? (zRaw as [number, number, number, number]) : null
  const zeppLt: ZeppLt | null = zHr ? { hr: zHr, paceSec: zPace, date: zDate } : null
  return { value: { maxHr, restHr, lthr: lthr !== null && lthrFrom ? lthr : null, lthrFrom: lthr !== null && lthrFrom ? lthrFrom : null, zeppVo2, zeppLt, ltSource, zonesManual }, errors }
}

// ---------- VDOT (Daniels) ----------

/** VO2 (ml/kg/mnt) untuk kecepatan v (m/mnt). */
export const vo2Cost = (v: number) => -4.6 + 0.182258 * v + 0.000104 * v * v
/** Fraksi VO2max yang bisa dipertahankan selama t menit. */
export const pctMax = (t: number) => 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t)
export const vdotOf = (distM: number, timeSec: number) => {
  const t = timeSec / 60
  return vo2Cost(distM / t) / pctMax(t)
}
/** Waktu (detik) setara VDOT pada jarak distM — kebalikan vdotOf (bisection; VDOT turun bila waktu naik). */
export function timeAtVdot(distM: number, vdot: number): number {
  let lo = 60
  let hi = 10 * 3600 // audit program 31 Des nomor 8: dulu 6 jam → VDOT rendah untuk marathon mentok 6:00:00
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2
    if (vdotOf(distM, mid) > vdot) lo = mid
    else hi = mid
  }
  return Math.round((lo + hi) / 2)
}
/** Kecepatan (m/mnt) pada VO2 tertentu. */
export const velocityAt = (vo2: number) => (-0.182258 + Math.sqrt(0.182258 ** 2 + 4 * 0.000104 * (4.6 + vo2))) / (2 * 0.000104)
/** Pace (dtk/km) pada fraksi VDOT. */
export const paceAt = (vdot: number, frac: number) => Math.round(60000 / velocityAt(vdot * frac))

export interface VdotEstimate {
  value: number
  range: [number, number]
  confidence: Conf
  basis: { activityId: string; name: string; date: string; km: number; timeSec: number; kind: 'run' | 'segment'; level: EffortLevel }
  /** threshold pace (dtk/km) cepat–lambat, 89%–86% VDOT */
  thresholdPace: [number, number]
  notes: string[]
}

export interface PhysioInput {
  activities: readonly Activity[]
  types: ReadonlyMap<string, RunType>
  segments: ReadonlyMap<string, readonly BestEffort[]>
  asOf: string
  /** HR maks dari Setelan (null = perkiraan dari data). Semua halaman harus mengisi ini sama → tingkat usaha & keyakinan seragam. */
  maxHr?: number | null
  /** 0.11.49: lihat PredictInput.ageMax */
  ageMax?: number | null
}

const ORDER: EffortLevel[] = ['hard', 'moderate', 'easy']

/**
 * VDOT = usaha TERBAIK dalam 6 minggu dari semua tingkat usaha (11L). Usaha yang tidak maksimal pun membuktikan
 * kemampuan minimal setinggi itu, jadi lari "keras" yang lambat (mis. HR tinggi karena panas) tidak boleh
 * menurunkan angka di bawah lari lain yang lebih baik. Dulu usaha keras selalu didahulukan walau lebih lambat.
 * Seri: utamakan tingkat yang lebih keras, lalu yang terbaru. Keyakinan mengikuti tingkat usaha yang terpilih.
 */
export function estimateVdot(input: PhysioInput): VdotEstimate | null {
  const efforts = effortsFor({ ...input, distanceKm: 10 }).filter((e) => e.timeSec >= 720 && e.timeSec <= 150 * 60)
  if (!efforts.length) return null
  const pool = efforts.map((e) => ({ e, v: vdotOf(e.km * 1000, e.timeSec) }))
  const rank = (l: EffortLevel) => ORDER.indexOf(l)
  const { e, v } = pool.sort((a, b) => r1(b.v) - r1(a.v) || rank(a.e.level) - rank(b.e.level) || b.e.date.localeCompare(a.e.date))[0]!
  const lvl = e.level
  const mins = e.timeSec / 60
  const confidence: Conf = lvl === 'hard' ? (mins <= 60 ? 'high' : 'medium') : 'low'
  const value = r1(v)
  const range: [number, number] = confidence === 'high' ? [r1(v - 1.5), r1(v + 1.5)] : confidence === 'medium' ? [r1(v - 2.5), r1(v + 2.5)] : [value, r1(v * 1.12)]
  const notes: string[] = []
  if (lvl !== 'hard') notes.push('Dasarnya bukan usaha maksimal — VO2max sebenarnya kemungkinan lebih tinggi. Time trial 5K atau lomba memberi angka yang lebih tepat.')
  if (lvl === 'hard' && mins > 60) notes.push('Dasarnya usaha > 60 menit; daya tahan ikut berpengaruh.')
  return {
    value,
    range,
    confidence,
    basis: { activityId: e.activityId, name: e.name, date: e.date, km: e.km, timeSec: e.timeSec, kind: e.kind, level: e.level },
    thresholdPace: [paceAt(v, 0.89), paceAt(v, 0.86)],
    notes,
  }
}

/** VDOT terbaik per akhir bulan (6 minggu ke belakang dari tiap titik). */
export function vdotSeries(input: Omit<PhysioInput, 'asOf'>, months: readonly string[], today: string): { ym: string; value: number | null; confidence: Conf | null }[] {
  return months.map((ym) => {
    const [y, m] = ym.split('-').map(Number) as [number, number]
    const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
    const e = estimateVdot({ ...input, asOf: end < today ? end : today })
    return { ym, value: e?.value ?? null, confidence: e?.confidence ?? null }
  })
}

// ---------- HR maks ----------

export interface HrMax {
  value: number | null
  /** 'estimated' (0.11.47): belum ada lari yang mendekati HR maks, angkanya perkiraan; 'age' (0.11.49): dari umur */
  source: 'manual' | 'observed' | 'estimated' | 'age' | null
}
/** Isian manual, atau analisa app (11M: HR tertinggi tercatat tanpa lonjakan sensor). */
export function effectiveMaxHr(s: PhysioSettings, activities: readonly Activity[], asOf: string, est: MaxHrEstimate | null = estimateMaxHr(activities, asOf, s.ageMax)): HrMax {
  if (s.maxHr) return { value: s.maxHr, source: 'manual' }
  return est ? { value: est.value, source: est.fromAge ? 'age' : est.estimated ? 'estimated' : 'observed' } : { value: null, source: null }
}

// ---------- VO2max dari HR ----------

export interface HrVo2Estimate {
  value: number | null
  range: [number, number] | null
  confidence: Conf | null
  splits: number
  runs: number
  /** alasan bila tidak bisa dihitung */
  missing: string | null
  notes: string[]
}

const STEADY = new Set<RunType>(['recovery', 'easy', 'moderate', 'long'])

export function estimateHrVo2(analyses: readonly { activity: Activity; type: RunType | null; an: StreamAnalysis }[], maxHr: HrMax, restHr: number | null, asOf: string): HrVo2Estimate {
  const none = (missing: string): HrVo2Estimate => ({ value: null, range: null, confidence: null, splits: 0, runs: 0, missing, notes: [] })
  if (!restHr) return none('Isi HR istirahat (pagi, sebelum bangun) di "Ubah" untuk estimasi ini.')
  if (!maxHr.value) return none('HR maks belum diketahui.')
  const max = maxHr.value
  const from = dms(asOf) - 42 * DAY
  const ests: number[] = []
  const runs = new Set<string>()
  for (const { activity, type, an } of analyses) {
    const t = dms(activity.date)
    if (t < from || t > dms(asOf) || (type && !STEADY.has(type))) continue
    if (an.paceCvPct !== null && an.paceCvPct > 12) continue
    for (const sp of an.splits) {
      if (sp.index < 2 || sp.distM < 900 || !sp.hr || !sp.movingSec) continue
      const v = sp.distM / (sp.movingSec / 60)
      const grade = sp.gainM !== null && sp.lossM !== null ? (sp.gainM - sp.lossM) / sp.distM : 0
      if (Math.abs(grade) > 0.04) continue
      const cost = 3.5 + 0.2 * v + 0.9 * v * Math.max(0, grade)
      const hrr = (sp.hr - restHr) / (max - restHr)
      if (hrr < 0.5 || hrr > 0.9) continue
      ests.push(3.5 + (cost - 3.5) / hrr)
      runs.add(activity.id)
    }
  }
  if (ests.length < 6 || runs.size < 2) return { ...none('Butuh minimal 2 lari stabil ber-HR (6 minggu terakhir) dengan rekaman GPX.'), splits: ests.length, runs: runs.size }
  const s = [...ests].sort((a, b) => a - b)
  const q = (p: number) => s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]!
  const value = r1(q(0.5))
  const confidence: Conf = maxHr.source === 'manual' && ests.length >= 12 && runs.size >= 3 ? 'medium' : 'low'
  const notes = ['Udara panas & lembap menaikkan HR di pace yang sama, sehingga angka ini cenderung lebih rendah dari sebenarnya.']
  if (maxHr.source !== 'manual') notes.push(maxHr.source === 'age' ? 'HR maks masih perkiraan dari umur — isi HR maks yang diketahui agar lebih tepat.' : maxHr.source === 'estimated' ? 'HR maks masih perkiraan dari HR lari biasa — isi HR maks yang diketahui agar lebih tepat.' : 'HR maks memakai nilai tertinggi yang tercatat — isi HR maks yang diketahui agar lebih tepat.')
  return { value, range: [r1(q(0.25)), r1(q(0.75))], confidence, splits: ests.length, runs: runs.size, missing: null, notes }
}

// ---------- LTHR ----------

interface Window {
  avgHr: number
  paceSec: number
  cvPct: number
}

/** Rata-rata HR & pace pada jendela waktu-bergerak [fromSec, toSec). null bila HR < 80% terisi. */
export function windowStats(raw: ActivityStream, fromSec: number, toSec: number): Window | null {
  if (!raw.hr) return null
  const s = unheldStream(raw) as ActivityStream & { hr: NonNullable<ActivityStream['hr']> }
  let mv = 0
  let hrSum = 0
  let hrSec = 0
  let dist = 0
  const minutePaces: number[] = []
  let mStart = fromSec
  let mDist = 0
  for (let i = 1; i < s.t.length; i++) {
    const dt = s.t[i]! - s.t[i - 1]!
    if (!s.moving[i] || dt <= 0 || dt > 30) continue
    const at = mv
    mv += dt
    if (at < fromSec) continue
    if (at >= toSec) break
    const dd = s.d[i]! - s.d[i - 1]!
    dist += dd
    mDist += dd
    const h = s.hr[i]
    if (h !== null && h !== undefined && h >= 40 && h <= 230) {
      hrSum += h * dt
      hrSec += dt
    }
    if (mv - mStart >= 60) {
      if (mDist > 0) minutePaces.push((mv - mStart) / (mDist / 1000))
      mStart = mv
      mDist = 0
    }
  }
  const span = Math.min(mv, toSec) - fromSec
  if (span < (toSec - fromSec) * 0.95 || hrSec < span * 0.8 || dist <= 0) return null
  const mean = minutePaces.reduce((a, b) => a + b, 0) / (minutePaces.length || 1)
  const sd = Math.sqrt(minutePaces.reduce((a, b) => a + (b - mean) ** 2, 0) / (minutePaces.length || 1))
  return { avgHr: Math.round(hrSum / hrSec), paceSec: Math.round(span / (dist / 1000)), cvPct: mean ? r1((sd / mean) * 100) : 0 }
}

export const movingSecOf = (raw: ActivityStream) => {
  const s = unheldStream(raw)
  let mv = 0
  for (let i = 1; i < s.t.length; i++) {
    const dt = s.t[i]! - s.t[i - 1]!
    if (s.moving[i] && dt > 0 && dt <= 30) mv += dt
  }
  return mv
}

/** Tes 30 menit (Friel): rata-rata HR menit 10–30, pace 30 menit. */
export function lthrFromTest(s: ActivityStream): { lthr: number; paceSec: number } | null {
  if (movingSecOf(s) < 30 * 60) return null
  const last20 = windowStats(s, 600, 1800)
  const all = windowStats(s, 0, 1800)
  return last20 && all ? { lthr: last20.avgHr, paceSec: all.paceSec } : null
}

export interface LthrEstimate {
  value: number | null
  range: [number, number] | null
  confidence: Conf
  source: 'test' | 'auto' | 'rough' | 'zepp'
  basis: { activityId: string; date: string; name: string; paceSec: number } | null
  notes: string[]
}

const HARD = new Set<RunType>(['race', 'tempo'])

const hasHr = (s: ActivityStream | undefined) => !!s && channelsOf(s).hr

/** 0.11.60: jendela 20 menit yang stabil per rekaman, disimpan seperti hasil olahan lain (dulu dihitung ulang tiap buka aplikasi). */
const steadyMemo = memoCache<Window[]>(3000, 'lthr')
function steadyWindows(stream: ActivityStream): Window[] {
  return steadyMemo(streamSig(stream), () => {
    const mv = stream.hr ? movingSecOf(stream) : 0
    if (mv < 25 * 60) return []
    const out: Window[] = []
    // jendela 20 menit terakhir dari 30 menit pertama usaha (atau seluruh lari bila 25–30 menit)
    const end = Math.min(mv, 60 * 60)
    for (let start = Math.max(0, end - 20 * 60 - 40 * 60); start + 20 * 60 <= end; start += 120) {
      const w = windowStats(stream, start, start + 20 * 60)
      if (w && w.cvPct <= 10) out.push(w)
    }
    return out
  })
}

/** LTHR analisa app: tes 30 menit yang dipilih → otomatis dari usaha keras stabil 20 menit (12 minggu) → rentang kasar dari HR maks. */
export function estimateLthr(s: PhysioSettings, streams: readonly { activity: Activity; type: RunType | null; stream: ActivityStream }[], maxHr: HrMax, asOf: string): LthrEstimate | null {
  // 10S: hanya tes 30 menit yang dipilih; LTHR ketikan manual lama (tanpa lthrFrom) diabaikan
  if (s.lthr && s.lthrFrom) return { value: s.lthr, range: null, confidence: 'high', source: 'test', basis: null, notes: [] }
  const from = dms(asOf) - 84 * DAY
  let best: { w: Window; a: Activity; race: boolean } | null = null
  for (const { activity, type, stream } of streams) {
    const t = dms(activity.date)
    if (t < from || t > dms(asOf) || activity.sport === 'trail-run') continue
    for (const w of steadyWindows(stream)) {
      const qualifies = (type && HARD.has(type)) || (maxHr.value !== null && w.avgHr >= 0.85 * maxHr.value)
      if (!qualifies) continue
      if (!best || w.avgHr > best.w.avgHr) best = { w, a: activity, race: type === 'race' }
    }
  }
  if (best)
    return {
      value: best.w.avgHr,
      range: [best.w.avgHr - 3, best.w.avgHr + (best.race ? 3 : 6)],
      confidence: 'medium',
      source: 'auto',
      basis: { activityId: best.a.id, date: best.a.date, name: best.a.name, paceSec: best.w.paceSec },
      notes: best.race ? [] : ['Dari usaha keras stabil 20 menit, bukan tes maksimal — LTHR sebenarnya bisa sedikit lebih tinggi.'],
    }
  if (!maxHr.value) return null
  return {
    value: null,
    range: [Math.round(maxHr.value * 0.85), Math.round(maxHr.value * 0.92)],
    confidence: 'low',
    source: 'rough',
    basis: null,
    notes: ['Belum ada usaha keras stabil ≥ 20 menit. Rentang ini perkiraan kasar dari HR maks — lakukan tes 30 menit untuk angka yang bisa dipakai.'],
  }
}

// ---------- Zona HR ----------

export type ZoneMethod = 'lthr' | 'hrr' | 'hrmax' | 'manual'
export interface Zones {
  method: ZoneMethod
  /** batas bawah Z2..Z5 (bpm) */
  bounds: [number, number, number, number]
  /** asal LTHR bila method 'lthr' (10O) */
  lthrFrom?: 'zepp' | 'app'
}
export const ZONE_LABEL = ['Z1 Pemulihan', 'Z2 Aerobik', 'Z3 Tempo', 'Z4 Ambang', 'Z5 VO2max'] as const
export const ZONE_METHOD_LABEL: Record<ZoneMethod, string> = { lthr: 'berbasis LTHR (Friel)', hrr: 'HR cadangan / Karvonen', hrmax: '% HR maks', manual: 'isian manual dari jam' }

export function buildZones(lthr: number | null, maxHr: number | null, restHr: number | null): Zones | null {
  if (lthr) return { method: 'lthr', bounds: [0.85, 0.9, 0.95, 1.0].map((p) => Math.round(lthr * p)) as Zones['bounds'] }
  if (maxHr && restHr) return { method: 'hrr', bounds: [0.6, 0.7, 0.8, 0.9].map((p) => Math.round(restHr + p * (maxHr - restHr))) as Zones['bounds'] }
  if (maxHr) return { method: 'hrmax', bounds: [0.6, 0.7, 0.8, 0.9].map((p) => Math.round(maxHr * p)) as Zones['bounds'] }
  return null
}

/** Label metode zona, termasuk asal LTHR (Zepp / analisa app). */
export function zoneMethodText(z: Zones): string {
  if (z.method !== 'lthr' || !z.lthrFrom) return ZONE_METHOD_LABEL[z.method]
  return `berbasis LTHR ${z.lthrFrom === 'zepp' ? 'Zepp' : 'analisa app'} (Friel)`
}

export const zoneOf = (hr: number, z: Zones) => z.bounds.filter((b) => hr >= b).length

export interface ZoneTime {
  sec: [number, number, number, number, number]
  /** detik bergerak ber-HR valid */
  countedSec: number
  movingSec: number
  coveragePct: number
  /** detik dengan HR ≥ 95% HR maks */
  highSec: number
}

const zoneMemo = memoCache<ZoneTime | null>(3000, 'zones')

/** Waktu per zona (di-cache per isi rekaman + batas zona + HR maks: dipakai kalender, beban, fisiologi). */
export function timeInZones(s: ActivityStream, z: Zones, maxHr: number | null): ZoneTime | null {
  return zoneMemo(`${streamSig(s)}#${z.bounds.join(',')}#${maxHr ?? ''}`, () => timeInZonesRaw(s, z, maxHr))
}

function timeInZonesRaw(raw: ActivityStream, z: Zones, maxHr: number | null): ZoneTime | null {
  const s = unheldStream(raw)
  if (!s.hr) return null
  const sec: ZoneTime['sec'] = [0, 0, 0, 0, 0]
  let counted = 0
  let mv = 0
  let high = 0
  for (let i = 1; i < s.t.length; i++) {
    const dt = s.t[i]! - s.t[i - 1]!
    if (!s.moving[i] || dt <= 0 || dt > 30) continue
    mv += dt
    const h = s.hr[i]
    if (h === null || h === undefined || h < 40 || h > 230 || dt > 10) continue
    sec[zoneOf(h, z) as 0 | 1 | 2 | 3 | 4] += dt
    counted += dt
    if (maxHr && h >= 0.95 * maxHr) high += dt
  }
  if (!mv) return null
  return { sec, countedSec: counted, movingSec: mv, coveragePct: Math.round((counted / mv) * 100), highSec: high }
}

export interface IntensityMix {
  lowPct: number
  midPct: number
  highPct: number
  /** porsi waktu per zona Z1–Z5 (%) */
  zonePct: [number, number, number, number, number]
  /** lari yang dihitung (rekaman HR ≥ 60% terisi) */
  runs: number
  /** semua lari di periode */
  totalRuns: number
  sec: number
}

/** Distribusi rendah (Z1–2) / sedang (Z3) / tinggi (Z4–5) dari lari dalam [from, to). */
export function intensityMix(activities: readonly Activity[], streams: ReadonlyMap<string, ActivityStream>, z: Zones, maxHr: number | null, from: string, to: string): IntensityMix | null {
  const inRange = activities.filter((a) => a.date >= from && a.date < to)
  const acc: [number, number, number] = [0, 0, 0]
  const zs = [0, 0, 0, 0, 0]
  let runs = 0
  for (const a of inRange) {
    const s = streams.get(a.id)
    const t = s ? timeInZones(s, z, maxHr) : null
    if (!t || t.coveragePct < 60) continue
    runs++
    acc[0] += t.sec[0] + t.sec[1]
    acc[1] += t.sec[2]
    acc[2] += t.sec[3] + t.sec[4]
    for (let i = 0; i < 5; i++) zs[i]! += t.sec[i]!
  }
  const total = acc[0] + acc[1] + acc[2]
  if (!runs || !total) return null
  const pct = (x: number) => Math.round((x / total) * 100)
  return { lowPct: pct(acc[0]), midPct: pct(acc[1]), highPct: pct(acc[2]), zonePct: zs.map(pct) as IntensityMix['zonePct'], runs, totalRuns: inRange.length, sec: total }
}

/** LTHR versi Zepp sebagai estimasi (keyakinan sedang: perkiraan jam, bukan tes lab). */
export function zeppLthr(z: ZeppLt | null | undefined): LthrEstimate | null {
  if (!z) return null
  return { value: z.hr, range: null, confidence: 'medium', source: 'zepp', basis: null, notes: [] }
}

/**
 * Satu pintu: HR maks efektif, LTHR, dan zona yang dipakai (LTHR hanya bila keyakinan bukan rendah).
 * 10O: `lthrApp` selalu dihitung app (manual/tes/otomatis/kasar); `lthrZepp` dari isian Zepp.
 * `lthr` = yang dipilih (`ltSource`, default Zepp bila diisi; bila sumber terpilih kosong → sumber lain).
 */
export function resolveZones(
  s: PhysioSettings,
  activities: readonly Activity[],
  withStreams: readonly { activity: Activity; type: RunType | null; stream: ActivityStream }[],
  asOf: string,
  checkins: readonly Pick<Checkin, 'date' | 'rhr'>[] = [],
) {
  const maxApp = estimateMaxHr(activities, asOf, s.ageMax)
  const maxHr = effectiveMaxHr(s, activities, asOf, maxApp)
  // 11M: HR istirahat isian, atau median RHR check-in pagi
  const restApp = estimateRestHr(checkins, asOf)
  const restHr = effectiveRestHr(s.restHr, restApp)
  const lthrApp = estimateLthr(s, withStreams, maxHr, asOf)
  const lthrZepp = zeppLthr(s.zeppLt)
  const usedSource: LtSource = lthrZepp && (s.ltSource !== 'app' || !lthrApp) ? 'zepp' : 'app'
  const lthr = usedSource === 'zepp' ? lthrZepp : lthrApp
  const useLthr = lthr && lthr.value && lthr.confidence !== 'low' ? lthr.value : null
  const manual = s.zonesManual && checkManualZones(s.zonesManual, null) === null ? s.zonesManual : null
  const autoBase = buildZones(useLthr, maxHr.value, restHr.value)
  /** zona hitungan app (tanpa isian manual Z2–Z5), untuk pembanding */
  const zonesAuto = autoBase && autoBase.method === 'lthr' ? { ...autoBase, lthrFrom: usedSource } : autoBase
  const zones: Zones | null = manual ? { method: 'manual', bounds: [...manual] as Zones['bounds'] } : zonesAuto
  return { maxHr, maxApp, restHr, restApp, lthr, lthrApp, lthrZepp, usedSource, zones, zonesAuto }
}

export interface LtCompare {
  /** HR Zepp − HR app (bpm); null bila salah satu tidak punya angka tunggal */
  hrDiff: number | null
  /** jarak pace Zepp ke rentang threshold pace app (dtk/km; + = Zepp lebih lambat); 0 = di dalam rentang */
  paceDiff: number | null
  far: boolean
  text: string | null
}
export const LT_FAR_HR = 8
export const LT_FAR_PACE = 15

/** Selisih Zepp vs analisa app. Tidak menilai mana yang benar — keduanya perkiraan. */
export function compareLt(zepp: ZeppLt | null | undefined, app: LthrEstimate | null, appPace: [number, number] | null): LtCompare {
  if (!zepp) return { hrDiff: null, paceDiff: null, far: false, text: null }
  const hrDiff = app?.value ? zepp.hr - app.value : null
  let paceDiff: number | null = null
  if (zepp.paceSec && appPace) {
    const [fast, slow] = appPace
    paceDiff = zepp.paceSec < fast ? zepp.paceSec - fast : zepp.paceSec > slow ? zepp.paceSec - slow : 0
  }
  const parts: string[] = []
  if (hrDiff !== null) parts.push(hrDiff === 0 ? 'HR sama' : `HR Zepp ${Math.abs(hrDiff)} bpm lebih ${hrDiff > 0 ? 'tinggi' : 'rendah'}`)
  else if (app?.range) parts.push(zepp.hr >= app.range[0] && zepp.hr <= app.range[1] ? 'HR Zepp masuk rentang kasar app' : 'HR Zepp di luar rentang kasar app')
  if (paceDiff !== null) parts.push(paceDiff === 0 ? 'pace Zepp masuk rentang app' : `pace Zepp ${Math.abs(paceDiff)} dtk/km lebih ${paceDiff > 0 ? 'lambat' : 'cepat'}`)
  const far = (hrDiff !== null && Math.abs(hrDiff) > LT_FAR_HR) || (paceDiff !== null && Math.abs(paceDiff) > LT_FAR_PACE)
  return { hrDiff, paceDiff, far, text: parts.length ? parts.join(' · ') : null }
}

// ---------- Distribusi intensitas ----------


/** Distribusi per minggu (Senin) untuk `weeks` minggu terakhir s.d. minggu `lastMonday`. */
export function mixByWeek(activities: readonly Activity[], streams: ReadonlyMap<string, ActivityStream>, z: Zones, maxHr: number | null, lastMonday: string, weeks: number) {
  return Array.from({ length: weeks }, (_, i) => {
    const week = addD(lastMonday, -7 * (weeks - 1 - i))
    return { week, mix: intensityMix(activities, streams, z, maxHr, week, addD(week, 7)) }
  })
}

export const MIX_MIN_RUNS = 4
export const MIX_LOW_TARGET = 80
export const MIX_LOW_WARN = 72

/** Saran dari distribusi 30 hari. null bila data HR belum cukup (< 4 lari). */
export function mixAdvice(m: IntensityMix | null): { tone: 'warn' | 'ok'; text: string } | null {
  if (!m || m.runs < MIX_MIN_RUNS) return null
  if (m.lowPct < MIX_LOW_WARN)
    return {
      tone: 'warn',
      text: `Waktu di intensitas rendah (Z1–2) ${m.lowPct}% — pola umum pelari jarak jauh ±${MIX_LOW_TARGET}%. Coba perlambat lari easy/long sampai HR masuk Z2; sesi kerasnya tetap.`,
    }
  return { tone: 'ok', text: `Waktu di intensitas rendah ${m.lowPct}% — sudah dekat pola ±${MIX_LOW_TARGET}/20.` }
}

/**
 * Insight Beranda dari distribusi 30 hari. Hanya bila ≥ 4 lari ber-HR dan porsi rendah < 72%.
 * Saran hanya diberikan bila zona cukup dapat dipercaya (LTHR atau HR maks diisi manual).
 */
export function mixInsight(m: IntensityMix | null, reliableZones: boolean): Insight | null {
  const adv = mixAdvice(m)
  if (!m || !adv || adv.tone !== 'warn') return null
  return {
    id: 'hr-low',
    tone: 'info',
    title: `Intensitas rendah ${m.lowPct}% dalam 30 hari`,
    text: `Dari ${m.runs} dari ${m.totalRuns} lari yang punya rekaman HR. Pola umum pelari jarak jauh ±${MIX_LOW_TARGET}% waktu di Z1–2.${reliableZones ? '' : ' HR maks/LTHR belum diisi, jadi batas zona masih perkiraan.'}`,
    confidence: reliableZones ? 'medium' : 'low',
    advice: reliableZones ? 'Perlambat lari easy & long sampai HR masuk Z2; sesi keras tetap seperti program.' : null,
    to: ['runs', 'progress', 'intensity'],
  }
}

/** Konteks zona untuk halaman lain (Beranda/ringkasan): zona + peta rekaman + apakah zona bisa dipercaya. */
export function zoneContext(
  s: PhysioSettings,
  activities: readonly Activity[],
  streams: readonly ActivityStream[],
  typeOf: (id: string) => RunType | null,
  asOf: string,
  checkins: readonly Pick<Checkin, 'date' | 'rhr'>[] = [],
) {
  const byId = new Map(activities.map((a) => [a.id, a]))
  const withStreams = streams.flatMap((stream) => {
    const activity = byId.get(stream.activityId)
    return activity ? [{ activity, type: typeOf(activity.id), stream }] : []
  })
  const r = resolveZones(s, activities, withStreams, asOf, checkins)
  return { ...r, streamMap: new Map(streams.map((x) => [x.activityId, x])), reliable: r.zones?.method === 'lthr' || r.zones?.method === 'manual' || r.maxHr.source === 'manual' }
}

/** Distribusi 30 hari terakhir s.d. hari ini (0.11.58: dulu 28 hari; kini sama dengan kartu Zona HR). */
export function lastMonthMix(ctx: ReturnType<typeof zoneContext>, activities: readonly Activity[], today: string) {
  return ctx.zones ? intensityMix(activities, ctx.streamMap, ctx.zones, ctx.maxHr.value, addD(today, 1 - ZONE_PERIOD_DAYS.month), addD(today, 1)) : null
}
export const weekMix = (ctx: ReturnType<typeof zoneContext>, activities: readonly Activity[], week: string) =>
  ctx.zones ? intensityMix(activities, ctx.streamMap, ctx.zones, ctx.maxHr.value, week, addD(week, 7)) : null

// ---------- Distribusi zona HR per periode (Phase 10J, kartu "Zona HR" di Beranda) ----------

export type ZonePeriod = 'week' | 'month' | 'year'
/** Panjang periode bergulir (hari) s.d. hari ini. */
export const ZONE_PERIOD_DAYS: Record<ZonePeriod, number> = { week: 7, month: 30, year: 365 }

export interface ZoneDistribution {
  /** detik di Z1..Z5 (hanya lari dengan rekaman HR ≥ 60% terisi) */
  sec: [number, number, number, number, number]
  /** persen Z1..Z5 (dibulatkan; jumlah bisa 99–101) */
  pct: [number, number, number, number, number]
  totalSec: number
  /** lari yang dihitung */
  runs: number
  /** semua lari di periode */
  totalRuns: number
  /** porsi Z1–2 (mudah) dari total waktu */
  easyPct: number
}

/** Waktu di tiap zona, dijumlah atas semua lari ber-HR dalam [from, to). Ditimbang durasi, bukan rata-rata per lari. */
export function zoneDistribution(activities: readonly Activity[], streams: ReadonlyMap<string, ActivityStream>, z: Zones, maxHr: number | null, from: string, to: string): ZoneDistribution | null {
  const inRange = activities.filter((a) => a.date >= from && a.date < to)
  const sec: ZoneDistribution['sec'] = [0, 0, 0, 0, 0]
  let runs = 0
  for (const a of inRange) {
    const s = streams.get(a.id)
    const t = s ? timeInZones(s, z, maxHr) : null
    if (!t || t.coveragePct < 60) continue
    runs++
    t.sec.forEach((v, i) => (sec[i as 0] += v))
  }
  const totalSec = sec.reduce((x, y) => x + y, 0)
  if (!runs || !totalSec) return null
  const pct = sec.map((v) => Math.round((v / totalSec) * 100)) as ZoneDistribution['pct']
  return { sec, pct, totalSec, runs, totalRuns: inRange.length, easyPct: Math.round(((sec[0] + sec[1]) / totalSec) * 100) }
}

/** Rentang bpm tiap zona untuk label: "< 144", "144–152", …, "≥ 171". */
export function zoneRanges(z: Zones): [string, string, string, string, string] {
  const b = z.bounds
  return [`< ${b[0]}`, `${b[0]}–${b[1] - 1}`, `${b[1]}–${b[2] - 1}`, `${b[2]}–${b[3] - 1}`, `≥ ${b[3]}`]
}

export interface ZonePeriodStats {
  from: string
  /** eksklusif (besok) */
  to: string
  cur: ZoneDistribution | null
  /** periode sama panjang tepat sebelumnya — untuk selisih per zona */
  prev: ZoneDistribution | null
  confidence: 'high' | 'medium' | 'low'
  /** semua lari di periode */
  runsInPeriod: number
  /** 10K: lari yang hanya punya HR rata-rata (mis. dari activities.csv Strava) tanpa rekaman per detik */
  avgHrOnly: number
}

/** Keyakinan: rendah bila zona masih perkiraan atau lari ber-HR < 3; tinggi hanya bila zona andal, ≥ 8 lari & ≥ 70% lari terekam HR. */
export function zoneConfidence(d: ZoneDistribution | null, reliable: boolean): 'high' | 'medium' | 'low' {
  if (!d || !reliable || d.runs < 3) return 'low'
  return d.runs >= 8 && d.runs / Math.max(1, d.totalRuns) >= 0.7 ? 'high' : 'medium'
}

/** Statistik zona 7/30/365 hari terakhir (+ periode sebelumnya). null bila zona belum bisa ditentukan (HR maks belum diketahui). */
export function zoneStats(ctx: ReturnType<typeof zoneContext>, activities: readonly Activity[], today: string) {
  const z = ctx.zones
  if (!z) return null
  const runs = activities.filter((a) => a.date <= today)
  const to = addD(today, 1)
  const period = (days: number): ZonePeriodStats => {
    const from = addD(to, -days)
    const cur = zoneDistribution(runs, ctx.streamMap, z, ctx.maxHr.value, from, to)
    const inP = runs.filter((a) => a.date >= from && a.date < to)
    const avgHrOnly = inP.filter((a) => a.avgHr !== null && !hasHr(ctx.streamMap.get(a.id))).length
    return { from, to, cur, runsInPeriod: inP.length, avgHrOnly, prev: zoneDistribution(runs, ctx.streamMap, z, ctx.maxHr.value, addD(from, -days), from), confidence: zoneConfidence(cur, ctx.reliable) }
  }
  return {
    zones: z,
    ranges: zoneRanges(z),
    reliable: ctx.reliable,
    periods: { week: period(ZONE_PERIOD_DAYS.week), month: period(ZONE_PERIOD_DAYS.month), year: period(ZONE_PERIOD_DAYS.year) } as Record<ZonePeriod, ZonePeriodStats>,
  }
}
export type ZoneStats = NonNullable<ReturnType<typeof zoneStats>>

/** Selisih poin persen per zona vs periode sebelumnya; null bila salah satu periode < 2 lari ber-HR. */
/** Porsi Mudah (Z1–2) periode sebelumnya — hanya bila kedua periode punya ≥ 2 lari berekaman HR (sama dengan zoneDelta). */
export function easyPrevPct(p: ZonePeriodStats): number | null {
  if (!p.cur || !p.prev || p.cur.runs < 2 || p.prev.runs < 2) return null
  return p.prev.easyPct
}

export function zoneDelta(p: ZonePeriodStats): number[] | null {
  if (!p.cur || !p.prev || p.cur.runs < 2 || p.prev.runs < 2) return null
  return p.cur.pct.map((v, i) => v - p.prev!.pct[i]!)
}
