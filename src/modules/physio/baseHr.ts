/**
 * 11M: angka dasar zona HR dari analisa app — HR maks, HR istirahat, HR cadangan.
 *
 * - HR maks: HR tertinggi per lari dalam 365 hari. Satu angka yang jauh di atas lari lain (> 8 bpm di atas
 *   angka tertinggi berikutnya) dianggap lonjakan sensor jam dan dilewati — hanya bila HR rata-rata lari itu
 *   rendah dibanding puncaknya (< 80%). Lari keras/lomba yang memang tinggi (rata-rata ≥ 80% puncak) tetap dipakai.
 * - HR istirahat: tidak bisa diukur dari rekaman lari (saat lari HR tidak pernah istirahat). Diambil dari RHR
 *   pagi di check-in harian (biasanya disalin dari jam): median 14 hari, atau 30 hari bila kurang.
 * - HR cadangan (Karvonen) = HR maks − HR istirahat.
 * - 0.11.49: bila larinya masih sedikit (< 10) atau belum pernah keras, HR tertinggi yang tercatat hanyalah batas bawah → dipakai
 *   perkiraan dari umur: 208 − 0,7 × umur (Tanaka, Monahan & Seals 2001; simpangan antar orang ±10 bpm).
 * Isian manual (dari jam/tes) selalu didahulukan; angka app tetap ditampilkan sebagai pembanding.
 */
import type { Activity, Checkin } from '../storage/types'
import { DAY_MS as DAY, dayMs as dms } from '../../lib/dates'

type Conf = 'high' | 'medium' | 'low'

/** Selisih (bpm) di atas angka tertinggi berikutnya yang dianggap lonjakan sensor. */
export const MAXHR_SPIKE_BPM = 8
/** HR rata-rata / HR maks lari itu di bawah ini → puncaknya tidak sejalan dengan usahanya (curiga sensor). */
export const MAXHR_SPIKE_AVG_RATIO = 0.8
/** 0.11.47: lari biasa (median HR rata-rata) tidak mungkin ≥ 88% HR maks; bila begitu, HR maks sebenarnya belum pernah tercatat. */
export const MAXHR_TYPICAL_LIMIT = 0.88
/** Patokan kasar HR rata-rata lari biasa terhadap HR maks, untuk memperkirakan HR maks yang belum tercatat. */
export const MAXHR_TYPICAL_SHARE = 0.8
const MAXHR_ESTIMATE_CAP = 200
/** 0.11.49: simpangan rumus umur antar orang (bpm). */
export const MAXHR_AGE_SPREAD = 10
/** Mulai sebanyak ini lari ber-HR, dan pernah ada lari keras, HR tertinggi yang tercatat dipercaya melebihi rumus umur. */
export const MAXHR_TRUST_RUNS = 10

export const ageMaxHr = (age: number): number => Math.round(208 - 0.7 * age)

export interface MaxHrEstimate {
  value: number
  /** HR tertinggi yang benar-benar tercatat (= value, kecuali value diperkirakan); null = belum ada lari ber-HR */
  recorded: number | null
  /** 0.11.47: value diperkirakan karena semua lari yang tercatat masih lari biasa */
  estimated: boolean
  /** 0.11.49: value dari rumus umur */
  fromAge: boolean
  confidence: Conf
  /** lari tempat HR maks tercatat */
  basis: { activityId: string; date: string } | null
  /** lari lain yang mendekati (±5 bpm) */
  near: number
  /** angka yang dilewati karena dianggap lonjakan */
  skipped: { hr: number; date: string } | null
  notes: string[]
}

export function estimateMaxHr(activities: readonly Pick<Activity, 'id' | 'date' | 'maxHr' | 'avgHr'>[], asOf: string, ageMax: number | null = null): MaxHrEstimate | null {
  const from = dms(asOf) - 365 * DAY
  const vals = activities
    .filter((a) => a.maxHr !== null && a.maxHr >= 120 && a.maxHr <= 230 && dms(a.date) >= from && dms(a.date) <= dms(asOf))
    .map((a) => ({ hr: a.maxHr!, date: a.date, id: a.id, avg: a.avgHr ?? null }))
    .sort((a, b) => b.hr - a.hr || b.date.localeCompare(a.date))
  const ageNote = `Perkiraan dari umur (208 − 0,7 × umur); tiap orang bisa beda ±${MAXHR_AGE_SPREAD} bpm. Isi HR maks sendiri bila tahu.`
  if (!vals.length) return ageMax ? { value: ageMax, recorded: null, estimated: true, fromAge: true, confidence: 'low', basis: null, near: 0, skipped: null, notes: [ageNote] } : null
  let i = 0
  let skipped: MaxHrEstimate['skipped'] = null
  const v0 = vals[0]!
  if (vals.length >= 2 && v0.hr - vals[1]!.hr > MAXHR_SPIKE_BPM && (v0.avg === null || v0.avg < v0.hr * MAXHR_SPIKE_AVG_RATIO)) {
    skipped = { hr: vals[0]!.hr, date: vals[0]!.date }
    i = 1
  }
  const top = vals[i]!
  const near = vals.slice(i + 1).filter((v) => top.hr - v.hr <= 5).length
  const notes: string[] = []
  if (skipped) notes.push(`${skipped.hr} bpm (${skipped.date}) jauh di atas lari lain — dianggap lonjakan sensor, tidak dipakai.`)
  notes.push('Dari HR tertinggi yang tercatat saat lari. Lari santai jarang mencapai HR maks, jadi angka sebenarnya bisa lebih tinggi.')
  // 0.11.47: pemula yang baru lari santai (rata-rata 150, tertinggi 156) — 156 bukan HR maks; tanpa ini lari santai terbaca keras & Z5
  const avgs = vals.flatMap((v) => (v.avg !== null ? [v.avg] : [])).sort((a, b) => a - b)
  const typical = avgs.length >= 3 ? avgs[avgs.length >> 1]! : null
  const basis = { activityId: top.id, date: top.date }
  const allEasy = typical !== null && typical >= top.hr * MAXHR_TYPICAL_LIMIT
  const byTypical = allEasy ? Math.min(MAXHR_ESTIMATE_CAP, Math.round(typical / MAXHR_TYPICAL_SHARE)) : 0
  const hadHard = !allEasy && avgs.length >= MAXHR_TRUST_RUNS && avgs[avgs.length - 1]! >= top.hr * MAXHR_TYPICAL_LIMIT
  // umur memberi rentang wajar; perkiraan dari lari biasa tetap dipakai selama masih di dalam rentang itu
  const byAge = ageMax && !hadHard ? Math.max(ageMax, Math.min(byTypical, ageMax + MAXHR_AGE_SPREAD)) : 0
  if (byAge > top.hr && byAge !== byTypical) return { value: byAge, recorded: top.hr, estimated: true, fromAge: true, confidence: 'low', basis, near, skipped, notes: [...notes, ageNote] }
  if (allEasy) {
    const value = Math.max(top.hr, byTypical)
    if (value > top.hr && !(ageMax && byAge <= top.hr)) {
      notes.push(`Diperkirakan dari HR lari biasa (±${Math.round(typical)} bpm) karena belum ada lari yang mendekati HR maks. Isi HR maks sendiri bila tahu.`)
      return { value, recorded: top.hr, estimated: true, fromAge: false, confidence: 'low', basis, near, skipped, notes }
    }
  }
  return { value: top.hr, recorded: top.hr, estimated: false, fromAge: false, confidence: near >= 2 ? 'medium' : 'low', basis, near, skipped, notes }
}

export interface RestHrEstimate {
  value: number
  confidence: Conf
  /** jumlah hari check-in ber-RHR yang dipakai */
  days: number
  windowDays: 14 | 30
  range: [number, number]
}

export function estimateRestHr(checkins: readonly Pick<Checkin, 'date' | 'rhr'>[], asOf: string): RestHrEstimate | null {
  const pick = (days: number) =>
    checkins
      .filter((c) => typeof c.rhr === 'number' && c.rhr >= 30 && c.rhr <= 100 && c.date <= asOf && dms(c.date) > dms(asOf) - days * DAY)
      .map((c) => c.rhr as number)
      .sort((a, b) => a - b)
  let windowDays: 14 | 30 = 14
  let v = pick(14)
  if (v.length < 3) {
    const w = pick(30)
    if (w.length > v.length) {
      v = w
      windowDays = 30
    }
  }
  if (!v.length) return null
  const mid = v.length % 2 ? v[(v.length - 1) / 2]! : (v[v.length / 2 - 1]! + v[v.length / 2]!) / 2
  return { value: Math.round(mid), confidence: v.length >= 7 && windowDays === 14 ? 'medium' : 'low', days: v.length, windowDays, range: [v[0]!, v[v.length - 1]!] }
}

export interface RestHr {
  value: number | null
  source: 'manual' | 'checkin' | null
}
export function effectiveRestHr(manual: number | null, est: RestHrEstimate | null): RestHr {
  if (manual) return { value: manual, source: 'manual' }
  return est ? { value: est.value, source: 'checkin' } : { value: null, source: null }
}

/** HR cadangan (Karvonen); null bila salah satu tidak diketahui atau tidak masuk akal. */
export function hrReserve(maxHr: number | null, restHr: number | null): number | null {
  if (!maxHr || !restHr || maxHr - restHr < 40) return null
  return maxHr - restHr
}

/** Validasi batas bawah Z2..Z5 isian manual: bulat 60–230, naik, (opsional) di bawah HR maks. */
export function checkManualZones(b: readonly (number | null)[], maxHr: number | null): string | null {
  if (b.every((x) => x === null)) return null
  if (b.some((x) => x === null)) return 'Isi keempat batas (Z2–Z5), atau kosongkan semua.'
  const n = b as number[]
  if (n.some((x) => !Number.isInteger(x) || x < 60 || x > 230)) return 'Batas zona berupa angka 60–230 bpm.'
  for (let i = 1; i < n.length; i++) if (n[i]! <= n[i - 1]!) return 'Batas zona harus naik: Z2 < Z3 < Z4 < Z5.'
  if (maxHr && n[3]! >= maxHr) return 'Batas Z5 harus di bawah HR maks.'
  return null
}
