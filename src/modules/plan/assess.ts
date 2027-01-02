/**
 * Cek realistis program: waktu persiapan, target vs perkiraan, long run tertinggi.
 * Semua perkiraan berasal dari SATU lari acuan (rumus Riegel) dan tidak menghitung kemajuan latihan —
 * jadi diberi label "perkiraan", bukan prediksi hasil.
 */
import type { PlanRace, PlanWorkout } from '../storage/types'
import { formatDuration } from './defaults'
import { daysBetween, distClass, isFunRace, RULES, riegel, upcomingRaces, type DistClass, type PlanInput } from './generate'

export interface RaceAssessment {
  race: PlanRace
  cls: DistClass
  weeks: number
  minWeeks: number
  /** Perkiraan waktu dari lari acuan (detik); null = tidak ada acuan */
  predictedSec: number | null
  verdict: 'ok' | 'ambitious' | 'short' | 'unknown' | 'no-target' | 'fun'
  /** Rentang target yang lebih realistis (detik) */
  suggested: [number, number] | null
  messages: string[]
}

export interface PlanAssessment {
  races: RaceAssessment[]
  warnings: string[]
  peakWeekKm: number
  maxLongKm: number
}


export function assessPlan(input: PlanInput, workouts: readonly Pick<PlanWorkout, 'week' | 'kind' | 'distanceKm' | 'date'>[]): PlanAssessment {
  const { start, today } = input
  // 12B: tujuan non-lomba dicek oleh coach (coachReview), bukan per lomba
  const goalPlan = !!input.goal && input.goal.kind !== 'race'
  const races = goalPlan ? [] : upcomingRaces(input.races, today)
  const warnings: string[] = []
  const byWeek = new Map<string, number>()
  let maxLongKm = 0
  for (const w of workouts) {
    if (w.kind === 'strength' || w.kind === 'race') continue
    byWeek.set(w.week, (byWeek.get(w.week) ?? 0) + (w.distanceKm ?? 0))
    if (w.kind === 'long') maxLongKm = Math.max(maxLongKm, w.distanceKm ?? 0)
  }
  const peakWeekKm = Math.round(Math.max(0, ...byWeek.values()) * 10) / 10

  if (!goalPlan && !races.length) warnings.push('Belum ada lomba di masa depan — tambahkan minimal satu lomba.')
  else if (!goalPlan && races.every(isFunRace)) warnings.push('Semua lomba santai — program dibangun menuju lomba terakhir tanpa taper. Tandai satu lomba sebagai "Kejar PB" bila ingin ada puncak & taper.')
  if (start.weeklyKm <= 0) warnings.push('Belum ada volume lari terbaru. Program dimulai dari volume kecil; dengarkan badan di minggu-minggu awal.')
  if (!start.ref) warnings.push('Belum ada lari cepat untuk acuan pace (12 minggu terakhir) — pace ditampilkan sebagai panduan effort saja.')
  else {
    const age = daysBetween(start.ref.date, today)
    if (age > 56) warnings.push(`Lari acuan sudah ${Math.round(age / 7)} minggu lalu — perkiraan pace bisa meleset dari kondisi sekarang.`)
  }

  let prev: string = today
  let idx = -1
  const out: RaceAssessment[] = races.map((race) => {
    const cls = distClass(race.distanceKm)
    const rule = RULES[cls]
    if (isFunRace(race))
      return {
        race,
        cls,
        weeks: Math.floor(daysBetween(today, race.date) / 7),
        minWeeks: 0,
        predictedSec: null,
        verdict: 'fun',
        suggested: null,
        messages: ['Lomba santai: tanpa taper & minggu pemulihan; menggantikan satu lari di minggu itu. Target waktu tidak dicek dan pace target tidak dipakai untuk sesi latihan.'],
      }
    idx++
    const weeks = Math.floor(daysBetween(prev, race.date) / 7)
    const minWeeks = idx === 0 ? (cls === 'FM' && start.weeklyKm < 30 ? 18 : rule.minWeeks) : RULES[cls].recovery + Math.ceil(rule.minWeeks / 2)
    const messages: string[] = []
    let verdict: RaceAssessment['verdict'] = race.targetSec ? 'ok' : 'no-target'
    if (weeks < minWeeks) {
      verdict = 'short'
      messages.push(
        idx === 0
          ? `Waktu persiapan ${weeks} minggu; umumnya ${minWeeks}+ minggu untuk ${cls}. Program tetap dibuat, tapi peningkatan volume dibatasi — anggap lomba ini sebagai pengalaman, bukan target waktu.`
          : `Hanya ${weeks} minggu setelah lomba sebelumnya. Prioritaskan pemulihan; target waktu di lomba ini sebaiknya fleksibel.`,
      )
    }
    const predictedSec = start.ref ? Math.round(riegel(start.ref.timeSec, start.ref.distanceKm, race.distanceKm)) : null
    let suggested: [number, number] | null = null
    if (predictedSec && start.ref) {
      const ratio = race.distanceKm / start.ref.distanceKm
      if (ratio > 3 || ratio < 1 / 3) messages.push('Lari acuan jaraknya jauh berbeda dari jarak lomba — perkiraan kurang akurat.')
    }
    if (race.targetSec) {
      if (!predictedSec) {
        verdict = verdict === 'short' ? 'short' : 'unknown'
        messages.push('Target tidak bisa dicek: belum ada lari acuan.')
      } else {
        const thr = weeks >= 16 ? 0.12 : 0.08
        const gap = (predictedSec - race.targetSec) / predictedSec
        if (gap > thr) {
          if (verdict !== 'short') verdict = 'ambitious'
          suggested = [Math.round(predictedSec * (1 - thr)), predictedSec]
          messages.push(`Target ${Math.round(gap * 100)}% lebih cepat dari perkiraan saat ini (${formatDuration(predictedSec)}). Kisaran yang lebih realistis: ${formatDuration(suggested[0])}–${formatDuration(suggested[1])}.`)
        } else if (gap < -0.05) messages.push(`Target lebih lambat dari perkiraan saat ini (${formatDuration(predictedSec)}) — terlihat aman.`)
        else messages.push(`Target masih dalam jangkauan perkiraan saat ini (${formatDuration(predictedSec)}).`)
      }
    } else if (predictedSec) messages.push(`Perkiraan dari lari acuan: ${formatDuration(predictedSec)} (bukan target, belum memperhitungkan hasil latihan).`)
    // audit program 31 Des nomor 5: jelaskan kenapa long run lebih pendek — dibatasi ±40% volume mingguan
    const capNote = `Long run dibatasi ±40% volume mingguan (puncak program ${peakWeekKm.toLocaleString('id-ID')} km) agar tidak terlalu berat dibanding total latihan; lebih banyak hari lari atau volume lebih tinggi membuat long run lebih panjang.`
    if (cls === 'HM' && maxLongKm > 0 && maxLongKm < 15) messages.push(`Long run tertinggi di program ${maxLongKm.toLocaleString('id-ID')} km; untuk half marathon biasanya ±16–19 km. ${capNote}`)
    if (cls === 'FM' && maxLongKm > 0 && maxLongKm < 28) messages.push(`Long run tertinggi di program ${maxLongKm.toLocaleString('id-ID')} km; banyak program marathon memuncak di ±28–32 km. ${capNote}`)
    prev = race.date
    return { race, cls, weeks, minWeeks, predictedSec, verdict, suggested, messages }
  })
  return { races: out, warnings, peakWeekKm, maxLongKm }
}
