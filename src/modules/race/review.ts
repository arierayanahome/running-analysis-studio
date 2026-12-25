/**
 * Paket L: analisa setelah lomba — gabungan data rekaman (split, HR) + jawaban pengguna.
 * Aturan sederhana & bisa dijelaskan; tidak ada skor keseluruhan, tidak ada diagnosis nyeri.
 */
import { formatRaceTime, riegelTime } from '../insights/predict'
import type { Split } from '../streams/analyze'
import type { RaceAnswers, RaceResult, SplitCompare } from './race'

export interface RaceInsight {
  id: 'pacing' | 'crowd' | 'fade' | 'even' | 'negative' | 'hr' | 'effort' | 'sleep' | 'pain' | 'gps' | 'next'
  icon: string
  title: string
  text: string
}

export interface ReviewInput {
  result: RaceResult
  /** waktu dipakai (resmi bila diisi) */
  timeSec: number
  distanceKm: number
  splits: readonly Split[] | null
  compare: readonly SplitCompare[] | null
  answers: RaceAnswers | null
  /** jarak menurut GPS (km) */
  gpsKm: number | null
  fun: boolean
  /** lomba berikutnya (bukan santai) ≤ 90 hari */
  next: { name: string; date: string; distanceKm: number; targetSec: number | null } | null
}

const full = (splits: readonly Split[] | null) => (splits ?? []).filter((s) => s.distM >= 900 && s.paceSec !== null)

/** Kenaikan HR dari split ke-2 ke split penuh terakhir (null = data kurang atau km akhir disprint). */
export function hrDrift(splits: readonly Split[] | null): number | null {
  const f = full(splits).filter((s) => s.hr !== null)
  if (f.length < 3) return null
  const a = f[1]!
  const b = f[f.length - 1]!
  // km terakhir jauh lebih cepat (sprint finis) → HR naik wajar, tidak dinilai sebagai drift
  if (b.paceSec! < a.paceSec! * 0.96) return null
  return Math.round(b.hr! - a.hr!)
}

export function raceInsights(x: ReviewInput): RaceInsight[] {
  const out: RaceInsight[] = []
  const a = x.answers
  const half = x.result.halfDiff
  const km1 = x.compare?.find((c) => c.km === 1)?.deltaSec ?? null
  // ---- pacing ----
  if (km1 !== null && km1 <= -8 && half !== null && half > 8)
    out.push({ id: 'pacing', icon: '⚡', title: 'Start terlalu cepat', text: `Km 1 ${-km1} dtk lebih cepat dari rencana${a?.start === 'fast' ? ' — cocok dengan jawaban "kecepatan"' : ''}, lalu paruh kedua melambat ${half} dtk/km.` })
  else if (a?.start === 'crowd' && km1 !== null && km1 >= 10)
    out.push({ id: 'crowd', icon: '🚶', title: 'Ketahan keramaian di awal', text: `Km 1 ${km1} dtk lebih lambat dari rencana. Lain kali ambil posisi start sesuai target waktu.` })
  else if (half !== null && half > 8)
    out.push({ id: 'fade', icon: '📉', title: 'Melambat di paruh kedua', text: `Paruh kedua ${half} dtk/km lebih lambat${a?.start === 'fast' ? ' — awal terasa kecepatan' : ''}. Bisa karena awal terlalu cepat, panas, atau tanjakan di akhir.` })
  else if (half !== null && half < -3) out.push({ id: 'negative', icon: '🚀', title: 'Negative split', text: `Paruh kedua ${-half} dtk/km lebih cepat — pembagian tenaga bagus.` })
  else if (half !== null) out.push({ id: 'even', icon: '⚖️', title: 'Pacing rata', text: `Selisih paruh kedua vs pertama hanya ${Math.abs(half)} dtk/km.` })
  // ---- HR ----
  const drift = hrDrift(x.splits)
  if (drift !== null && drift >= 6)
    out.push(
      a?.weather === 'hot'
        ? { id: 'hr', icon: '🌡️', title: 'Cuaca panas', text: `HR naik ${drift} bpm dari km 2 ke km terakhir — sebagian karena panas, bukan murni kebugaran.` }
        : { id: 'hr', icon: '❤️', title: 'HR naik di akhir', text: `HR naik ${drift} bpm dari km 2 ke km terakhir (cardiac drift). Wajar di lomba; makin kecil makin baik daya tahannya.` },
    )
  // ---- usaha vs hasil ----
  if (a?.rpe != null && !x.fun) {
    if (a.rpe <= 6 && (x.result.vsPrediction === 'faster' || x.result.vsPrediction === 'within'))
      out.push({ id: 'effort', icon: '🔋', title: 'Masih ada sisa tenaga', text: `RPE ${a.rpe} dengan hasil sesuai/lebih cepat dari prediksi — kemampuan sebenarnya kemungkinan lebih tinggi.` })
    else if (a.rpe >= 9 && x.result.vsPrediction === 'slower')
      out.push({ id: 'effort', icon: '🧭', title: 'Usaha maksimal, hasil di bawah prediksi', text: 'Cek faktor hari H (tidur, cuaca, pacing, rute) sebelum menyimpulkan kebugaran turun.' })
  }
  if (a?.sleep === 'lt5') out.push({ id: 'sleep', icon: '😴', title: 'Tidur kurang dari 5 jam', text: 'Kurang tidur bisa menurunkan performa, walau pengaruhnya tidak bisa dipisahkan dari faktor lain.' })
  if (a?.pain === 'mild' || a?.pain === 'bad')
    out.push({
      id: 'pain',
      icon: '🩹',
      title: a.pain === 'bad' ? 'Nyeri yang mengganggu' : 'Ada nyeri ringan',
      text: `${a.pain === 'bad' ? 'Catat di check-in/cedera dan jangan lari keras dulu. ' : ''}Ini bukan diagnosis — kalau nyeri berlanjut atau mengganggu, periksakan ke tenaga medis.`,
    })
  // ---- GPS vs resmi ----
  if (a?.officialSec && x.gpsKm && Math.abs(x.gpsKm - x.distanceKm) > x.distanceKm * 0.02)
    out.push({ id: 'gps', icon: '📍', title: 'Jarak GPS beda dengan jarak lomba', text: `GPS mencatat ${x.gpsKm.toLocaleString('id-ID', { maximumFractionDigits: 2 })} km. Waktu resmi dipakai untuk hasil & rekor.` })
  // ---- lomba berikutnya ----
  if (x.next && !x.fun) {
    const eq = Math.round(riegelTime(x.timeSec, x.distanceKm, x.next.distanceKm))
    const tgt = x.next.targetSec ? ` (target ${formatRaceTime(x.next.targetSec)})` : ''
    const pace = x.result.halfDiff !== null && x.result.halfDiff > 8 ? ' Jaga km pertama tidak lebih cepat dari pace rencana.' : ''
    out.push({ id: 'next', icon: '🎯', title: `Buat ${x.next.name}`, text: `Hasil ini setara ±${formatRaceTime(eq)} untuk ${x.next.distanceKm.toLocaleString('id-ID')} km${tgt} — perkiraan Riegel, belum memperhitungkan latihan sampai hari itu.${pace}` })
  }
  return out
}
