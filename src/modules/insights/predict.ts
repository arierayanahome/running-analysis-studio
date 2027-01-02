/**
 * Prediksi waktu lomba (Phase 9 tahap 7A).
 *
 * Dasar: usaha TERCEPAT (bukan rata-rata) dalam 6 minggu terakhir, dikonversi ke jarak lomba dengan
 * rumus Riegel (T2 = T1 × (D2/D1)^1,06). Sumber usaha: ringkasan lari ≥ 3 km (Strava/GPX) dan segmen
 * 5/10 km tercepat dari rekaman GPX.
 *
 * Kejujuran data:
 * - Usaha diberi tingkat: keras (lomba/tempo/interval atau HR rata-rata ≥ 88% HR maks tercatat),
 *   sedang (≥ 82%), santai/tidak diketahui. Prediksi dari lari santai hampir pasti TERLALU LAMBAT
 *   → keyakinan rendah + catatan.
 * - Tanpa lari ≥ 3 km dalam 6 minggu → tidak ada angka.
 * - Hasil berupa rentang; makin rendah keyakinan, makin lebar.
 * - Bukan janji hasil lomba: cuaca, rute, taper & strategi pacing ikut menentukan.
 */
import type { Activity, ActivityStream, RunType } from '../storage/types'
import { analyzeStream, type BestEffort } from '../streams/analyze'
import type { Confidence } from '../streams/monthly'
import { estimateMaxHr } from '../physio/baseHr'
import { DAY_MS as DAY, dayMs as dms } from '../../lib/dates'

export const RIEGEL_EXP = 1.06
export const riegelTime = (timeSec: number, fromKm: number, toKm: number) => timeSec * (toKm / fromKm) ** RIEGEL_EXP

export type EffortLevel = 'hard' | 'moderate' | 'easy'
export const EFFORT_LABEL: Record<EffortLevel, string> = { hard: 'usaha keras', moderate: 'usaha sedang', easy: 'santai / tidak diketahui' }
const HARD_TYPES: ReadonlySet<RunType> = new Set<RunType>(['race', 'tempo', 'interval'])

export interface Effort {
  activityId: string
  date: string
  name: string
  kind: 'run' | 'segment'
  km: number
  timeSec: number
  avgHr: number | null
  level: EffortLevel
  /** waktu setara di jarak target (detik) */
  equivSec: number
}

export interface Prediction {
  distanceKm: number
  /** null = belum bisa diprediksi */
  timeSec: number | null
  range: [number, number] | null
  confidence: Confidence
  basis: Effort | null
  /** jumlah usaha yang dipertimbangkan */
  considered: number
  notes: string[]
}

export type TargetStatus = 'within' | 'ahead' | 'behind'
export interface TargetCheck {
  targetSec: number
  status: TargetStatus
  /** detik/km lebih cepat yang dibutuhkan (hanya 'behind') */
  needSecPerKm: number | null
  text: string
}

export interface PredictInput {
  activities: readonly Activity[]
  /** jenis lari dikonfirmasi atau saran */
  types: ReadonlyMap<string, RunType>
  /** segmen tercepat dari rekaman GPX per lari */
  segments: ReadonlyMap<string, readonly BestEffort[]>
  /** yyyy-mm-dd — prediksi memakai 6 minggu sampai tanggal ini */
  asOf: string
  distanceKm: number
  /** lebar jendela (hari), bawaan 42 */
  windowDays?: number
  /** Paket I: HR maks isian manual (Fisiologi). Tanpa ini dipakai HR maks tercatat yang sudah disaring dari lonjakan sensor. */
  maxHr?: number | null
  /** 0.11.49: HR maks dari umur, dipakai bila belum diisi & datanya belum cukup (aturan estimateMaxHr) */
  ageMax?: number | null
}


/**
 * HR maks tercatat (12 bulan) untuk menilai tingkat usaha. Paket I (audit): sama dengan halaman Fisiologi —
 * lonjakan sensor dibuang (estimateMaxHr), dulu nilai mentah tertinggi yang dipakai sehingga lari keras bisa
 * terbaca "sedang".
 */
export function observedMaxHr(activities: readonly Activity[], asOf: string, ageMax: number | null = null): number | null {
  return estimateMaxHr(activities, asOf, ageMax)?.value ?? null
}

function levelOf(a: Activity, type: RunType | undefined, maxHr: number | null): EffortLevel {
  if (type && HARD_TYPES.has(type)) return 'hard'
  if (a.avgHr && maxHr) {
    const p = a.avgHr / maxHr
    if (p >= 0.88) return 'hard'
    if (p >= 0.82) return 'moderate'
  }
  return 'easy'
}

/** Semua usaha dalam jendela, dikonversi ke jarak target. */
export function effortsFor(input: PredictInput): Effort[] {
  const { activities, types, segments, asOf, distanceKm } = input
  const to = dms(asOf)
  const from = to - (input.windowDays ?? 42) * DAY
  const maxHr = input.maxHr ?? observedMaxHr(activities, asOf, input.ageMax)
  const out: Effort[] = []
  activities.forEach((a) => {
    const t = dms(a.date)
    if (t < from || t > to || a.sport === 'trail-run') return
    const level = levelOf(a, types.get(a.id), maxHr)
    if (a.distanceKm && a.distanceKm >= 3 && a.movingSec && a.movingSec / a.distanceKm >= 150) {
      out.push({ activityId: a.id, date: a.date, name: a.name, kind: 'run', km: a.distanceKm, timeSec: a.movingSec, avgHr: a.avgHr, level, equivSec: riegelTime(a.movingSec, a.distanceKm, distanceKm) })
    }
    // segmen 5/10 km di dalam lari: tingkat usaha mengikuti larinya (segmen dari lari santai tetap "santai")
    for (const b of segments.get(a.id) ?? []) {
      const km = b.distM / 1000
      if (km < 3 || (a.distanceKm !== null && km >= a.distanceKm - 0.05)) continue
      out.push({ activityId: a.id, date: a.date, name: a.name, kind: 'segment', km, timeSec: b.timeSec, avgHr: null, level, equivSec: riegelTime(b.timeSec, km, distanceKm) })
    }
  })
  return out
}

const fmt = (sec: number) => {
  const s = Math.round(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}
export const formatRaceTime = fmt

/** Selisih maksimal (fraksi) agar usaha keras/sedang boleh menopang keyakinan dasar yang lebih cepat. */
export const SUPPORT_PCT = 0.03

export function predict(input: PredictInput): Prediction {
  const efforts = effortsFor(input)
  const D = input.distanceKm
  if (!efforts.length)
    return { distanceKm: D, timeSec: null, range: null, confidence: 'low', basis: null, considered: 0, notes: [`Belum ada lari ≥ 3 km dalam ${(input.windowDays ?? 42) / 7} minggu terakhir — belum bisa diprediksi.`] }
  // 11L: usaha tercepat dari semua tingkat (usaha tidak maksimal pun membuktikan kemampuan minimal);
  // seri → utamakan yang lebih keras, lalu terbaru. Dulu usaha keras selalu didahulukan walau lebih lambat.
  const rank = (l: EffortLevel) => (l === 'hard' ? 0 : l === 'moderate' ? 1 : 2)
  const basis = [...efforts].sort((a, b) => Math.round(a.equivSec) - Math.round(b.equivSec) || rank(a.level) - rank(b.level) || b.date.localeCompare(a.date))[0]!
  const near = (e: Effort) => D / e.km >= 0.5 && D / e.km <= 2.1
  const confOf = (e: Effort): Confidence => (e.level === 'hard' ? (near(e) ? 'high' : 'medium') : e.level === 'moderate' && near(e) ? 'medium' : 'low')
  const CONF_RANK: Record<Confidence, number> = { low: 0, medium: 1, high: 2 }
  // audit program 31 Des: lari cepat tanpa data usaha tidak lagi menurunkan keyakinan. Bila usaha keras/sedang yang
  // selisihnya ≤ 3% dari dasar memberi keyakinan lebih tinggi, keyakinan mengikuti usaha itu (waktu tetap dari yang tercepat).
  const support = efforts
    .filter((e) => e.level !== 'easy' && e.equivSec <= basis.equivSec * (1 + SUPPORT_PCT) && CONF_RANK[confOf(e)] > CONF_RANK[confOf(basis)])
    .sort((a, b) => CONF_RANK[confOf(b)] - CONF_RANK[confOf(a)] || a.equivSec - b.equivSec)[0]
  const confidence: Confidence = support ? confOf(support) : confOf(basis)
  const t = basis.equivSec
  // santai → kemampuan sebenarnya kemungkinan lebih cepat: rentang condong ke cepat
  const range: [number, number] =
    confidence === 'high' ? [t * 0.98, t * 1.02] : confidence === 'medium' ? [t * 0.96, t * 1.04] : basis.level === 'easy' ? [t * 0.9, t * 1.01] : [t * 0.94, t * 1.05]
  const notes: string[] = []
  if (support) notes.push(`Keyakinan mengikuti ${support.kind === 'segment' ? 'segmen' : 'lari'} ${support.name} (${fmt(support.timeSec)} untuk ${support.km.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km) yang hasilnya hampir sama (selisih ≤ ${SUPPORT_PCT * 100}%).`)
  if (basis.level === 'easy') notes.push('Dasarnya lari santai / tanpa data usaha — kemampuan lomba kemungkinan lebih cepat dari ini. Lari tempo atau lomba tes akan mempertajam prediksi.')
  if (!near(basis)) notes.push(`Dikonversi dari ${basis.km.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km ke ${D.toLocaleString('id-ID')} km — makin jauh jaraknya, makin kasar perkiraannya.`)
  if (D >= 21 && basis.km < 15) notes.push('Untuk half/full marathon, daya tahan (long run) sangat menentukan — rumus dari jarak pendek cenderung terlalu optimis.')
  notes.push('Perkiraan, bukan janji hasil lomba: cuaca, rute, taper & strategi pacing ikut menentukan.')
  return { distanceKm: D, timeSec: Math.round(t), range: [Math.round(range[0]), Math.round(range[1])], confidence, basis, considered: efforts.length, notes }
}

/** Target vs prediksi — hanya bermakna bila keyakinan bukan rendah (pemanggil yang memutuskan menampilkan). */
/**
 * audit program 31 Des: SATU aturan posisi target untuk semua layar (Beranda, Progres, Prediksi): dibanding rentang prediksi.
 * Dulu halaman Prediksi memakai aturan lain (selisih < 5% = mepet) sehingga label bisa berlawanan dengan Beranda.
 */
export function targetPosition(p: Pick<Prediction, 'range' | 'timeSec'>, targetSec: number): 'within' | 'ahead' | 'behind' | null {
  if (!p.range || p.timeSec === null) return null
  const [lo, hi] = p.range
  return targetSec < lo ? 'behind' : targetSec > hi ? 'ahead' : 'within'
}

export function checkTarget(p: Prediction, targetSec: number): TargetCheck | null {
  const pos = targetPosition(p, targetSec)
  if (!pos || p.timeSec === null) return null
  if (pos === 'within') return { targetSec, status: 'within', needSecPerKm: null, text: `Target ${fmt(targetSec)} ada di dalam rentang prediksi — sesuai jalur.` }
  if (pos === 'ahead') return { targetSec, status: 'ahead', needSecPerKm: null, text: `Prediksi sudah lebih cepat dari target ${fmt(targetSec)}.` }
  const need = Math.round((p.timeSec - targetSec) / p.distanceKm)
  return { targetSec, status: 'behind', needSecPerKm: need, text: `Target ${fmt(targetSec)} butuh ±${need} dtk/km lebih cepat dari prediksi saat ini.` }
}

export interface PredictionPoint {
  /** yyyy-mm */
  ym: string
  timeSec: number | null
  /** Paket K: rentang untuk pita di grafik */
  range: [number, number] | null
  confidence: Confidence
  level: EffortLevel | null
}

/** Prediksi per akhir bulan (jendela 6 minggu ke belakang) — untuk melihat arah. */
export function predictionSeries(input: Omit<PredictInput, 'asOf'>, months: readonly string[], today: string): PredictionPoint[] {
  return months.map((ym) => {
    const [y, m] = ym.split('-').map(Number) as [number, number]
    const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
    const asOf = end < today ? end : today
    const p = predict({ ...input, asOf })
    return { ym, timeSec: p.timeSec, range: p.range, confidence: p.confidence, level: p.basis?.level ?? null }
  })
}

/** Segmen 5/10 km tercepat per lari dari rekaman GPX (hanya rekaman sejak `fromMs`). */
export function bestSegments(streams: readonly ActivityStream[], fromMs: number): Map<string, BestEffort[]> {
  const out = new Map<string, BestEffort[]>()
  streams.forEach((s) => {
    if (s.startTime < fromMs) return
    // Paket L: segmen 7 km (rekor pribadi) tidak dipakai prediksi — dasar prediksi tetap 5/10 km/half
    const best = analyzeStream(s).best.filter((b) => b.distM >= 3000 && b.distM !== 7000)
    if (best.length) out.set(s.activityId, best)
  })
  return out
}

/** Badge target di kartu lomba (10J): menit bulat → "sub-30" / "sub-1:00"; selain itu waktu lengkap ("27:30"). */
export function targetBadge(sec: number): string {
  if (!(sec > 0)) return '—'
  const s = Math.round(sec)
  if (s % 60 !== 0) return fmt(s)
  const m = s / 60
  return m < 60 ? `sub-${m}` : `sub-${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
}

/** Jarak dasar pace program: pace easy/tempo/interval dihitung dari prediksi 10K (lihat plan/generate pacesFrom). */
export const PACE_BASIS_KM = 10

/**
 * Dasar pace (0.11.5): prediksi 10K yang SAMA dengan Beranda/Prediksi dijadikan lari acuan program.
 * ref null bila belum bisa diprediksi atau keyakinan Rendah (dasarnya hanya lari santai) — pace tidak dibuat dari tebakan.
 */
export function paceBasisFrom(pred: Prediction): { distanceKm: number; timeSec: number; date: string } | null {
  if (pred.timeSec === null || !pred.basis || pred.confidence === 'low') return null
  return { distanceKm: pred.distanceKm, timeSec: pred.timeSec, date: pred.basis.date }
}

