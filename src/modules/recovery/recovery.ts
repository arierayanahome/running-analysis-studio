/**
 * Pemulihan setelah lomba (Phase 9 tahap 8F).
 * Patokan umum (bukan saran medis): lama tanpa sesi berat menurut jarak & tujuan lomba,
 * tahap harian, cek nyeri H+1..H+3, dan daftar syarat transparan untuk kembali ke sesi berat — tanpa skor.
 */
import { painLabel } from '../checkin/checkin'
import type { Insight } from '../insights/home'
import type { Activity, Checkin, PlanRace, PlanWorkout } from '../storage/types'

const DAY = 86_400_000
const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`)
export const addDay = (iso: string, n: number) => new Date(toMs(iso) + n * DAY).toISOString().slice(0, 10)
export const daysBetween = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY)

/** Jendela tampil maksimal setelah lomba. */
export const RECOVERY_MAX_DAYS = 28

/** Lama (hari) tanpa sesi berat. Kejar PB: 5K 4, 10K 7, HM 12, FM 24. Santai jauh lebih pendek. */
export function recoveryDays(distanceKm: number, fun: boolean): number {
  if (fun) return distanceKm <= 7 ? 1 : distanceKm <= 15 ? 3 : distanceKm <= 30 ? 7 : 14
  return distanceKm <= 7 ? 4 : distanceKm <= 15 ? 7 : distanceKm <= 30 ? 12 : 24
}

export interface Recovery {
  race: PlanRace
  fun: boolean
  /** H+n (1 = sehari setelah lomba) */
  day: number
  windowDays: number
  /** hari pertama sesi berat boleh kembali (bila syarat lain terpenuhi) */
  hardFrom: string
}

/** Lomba terakhir yang sudah lewat (≤ 28 hari) — dasar pemulihan saat ini. */
export function currentRecovery(races: readonly PlanRace[], today: string): Recovery | null {
  const race = [...races].filter((r) => r.date < today && daysBetween(r.date, today) <= RECOVERY_MAX_DAYS).sort((a, b) => b.date.localeCompare(a.date))[0]
  if (!race) return null
  const fun = race.goal === 'fun'
  const windowDays = recoveryDays(race.distanceKm, fun)
  return { race, fun, day: daysBetween(race.date, today), windowDays, hardFrom: addDay(race.date, windowDays + 1) }
}

export type RecoveryStage = 'rest' | 'easy-short' | 'easy' | 'open'

export interface StageInfo {
  stage: RecoveryStage
  title: string
  text: string
}

export function recoveryStage(r: Pick<Recovery, 'day' | 'windowDays' | 'fun'>): StageInfo {
  const { day, windowDays, fun } = r
  if (day > windowDays) return { stage: 'open', title: 'Masa pemulihan lewat', text: 'Sesi berat boleh kembali bila syarat di bawah terpenuhi. Mulai dari sesi yang lebih ringan dari biasanya.' }
  if (fun) return { stage: 'easy-short', title: 'Santai dulu', text: 'Lari/jalan santai bila badan enak. Lomba santai biasanya cepat pulih.' }
  if (day <= 1) return { stage: 'rest', title: 'Istirahat / jalan kaki ringan', text: 'Jalan kaki 20–30 menit atau mobilitas ringan. Makan & tidur cukup. Belum perlu lari.' }
  if (day <= 3) return { stage: 'easy-short', title: 'Easy run pendek bila badan enak', text: '20–30 menit sangat santai (bisa ngobrol). Kalau masih pegal berat, jalan kaki saja.' }
  return { stage: 'easy', title: 'Easy saja, tanpa sesi berat', text: 'Lari santai boleh kembali ke volume biasa secara bertahap. Belum interval, tempo, atau long run.' }
}

export interface PostRaceDay {
  day: number
  date: string
  checkin: Checkin | null
  /** skor nyeri tertinggi hari itu (null = belum check-in) */
  pain: number | null
  painAreas: string[]
}

/** Status check-in H+1..H+3 (hanya hari yang sudah lewat/hari ini). */
export function postRaceDays(raceDate: string, checkins: readonly Checkin[], today: string): PostRaceDay[] {
  const out: PostRaceDay[] = []
  for (let day = 1; day <= 3; day++) {
    const date = addDay(raceDate, day)
    if (date > today) break
    const c = checkins.find((x) => x.date === date) ?? null
    const pains = c ? c.pain.filter((p) => p.score > 0) : []
    out.push({ day, date, checkin: c, pain: c ? Math.max(0, ...pains.map((p) => p.score)) : null, painAreas: pains.map((p) => `${painLabel(p)} ${p.score}/10`) })
  }
  return out
}

export type CheckStatus = 'ok' | 'no' | 'unknown'

export interface ReturnCheck {
  id: 'window' | 'pain' | 'fatigue' | 'easy'
  label: string
  status: CheckStatus
  detail: string
}

export interface Readiness {
  checks: ReturnCheck[]
  /** true = semua syarat terpenuhi; false = ada yang belum; null = belum bisa dinilai (data kurang) */
  ready: boolean | null
  text: string
}

/** Syarat kembali ke sesi berat — semua harus terpenuhi; tanpa check-in tidak pernah dinyatakan "aman". */
export function returnReadiness(r: Recovery, checkins: readonly Checkin[], activities: readonly Activity[], today: string): Readiness {
  const checks: ReturnCheck[] = []
  checks.push({
    id: 'window',
    label: `Masa pemulihan ±${r.windowDays} hari lewat`,
    status: r.day > r.windowDays ? 'ok' : 'no',
    detail: r.day > r.windowDays ? `Sejak H+${r.windowDays + 1}.` : `Sekarang H+${r.day}; sesi berat mulai ${fmtDate(r.hardFrom)}.`,
  })
  const recent = checkins.filter((c) => c.date > r.race.date && c.date <= today && c.date >= addDay(today, -2))
  const painNow = recent.flatMap((c) => c.pain.filter((p) => p.score > 0))
  checks.push({
    id: 'pain',
    label: 'Tanpa nyeri 3 hari terakhir',
    status: !recent.length ? 'unknown' : painNow.length ? 'no' : 'ok',
    detail: !recent.length ? 'Belum ada check-in 3 hari terakhir.' : painNow.length ? `Nyeri tercatat (maks ${Math.max(...painNow.map((p) => p.score))}/10).` : `${recent.length} check-in tanpa nyeri.`,
  })
  const last2 = checkins.filter((c) => c.date > r.race.date && c.date <= today && c.fatigue !== null && c.soreness !== null).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 2)
  const fine = last2.every((c) => c.fatigue! <= 3 && c.soreness! <= 3)
  checks.push({
    id: 'fatigue',
    label: 'Lelah & pegal ≤ 3/5 (2 check-in terakhir)',
    status: last2.length < 2 ? 'unknown' : fine ? 'ok' : 'no',
    detail: last2.length < 2 ? `Baru ${last2.length} check-in setelah lomba.` : last2.map((c) => `lelah ${c.fatigue}, pegal ${c.soreness}`).join(' · '),
  })
  const easy = activities.filter((a) => a.date > r.race.date && a.date <= today && (a.distanceKm ?? 0) >= 2)
  checks.push({
    id: 'easy',
    label: 'Minimal 1 lari santai setelah lomba',
    status: easy.length ? 'ok' : 'no',
    detail: easy.length ? `${easy.length} lari tercatat sejak lomba.` : 'Belum ada lari tercatat setelah lomba.',
  })
  const ready = checks.some((c) => c.status === 'no') ? false : checks.some((c) => c.status === 'unknown') ? null : true
  const text =
    ready === true
      ? 'Syarat terpenuhi — boleh kembali ke sesi kunci. Dengarkan badan; bila terasa berat, mundurkan sehari.'
      : ready === null
        ? 'Belum bisa dinilai — isi check-in pemulihan (lelah, pegal, nyeri) beberapa hari ini.'
        : 'Belum — tunggu syarat yang belum terpenuhi.'
  return { checks, ready, text }
}

/** Tampil di Beranda selama masa pemulihan, lalu sampai syarat terpenuhi (maks 7 hari setelah masa pemulihan / 28 hari). */
export function showRecovery(r: Recovery, ready: boolean | null): boolean {
  if (r.day <= r.windowDays) return true
  return ready !== true && r.day <= Math.min(RECOVERY_MAX_DAYS, r.windowDays + 7)
}

const HARD = new Set<PlanWorkout['kind']>(['quality', 'long'])

/** Sesi berat terjadwal di dalam masa pemulihan (mis. setelah susun ulang atau tanggal lomba berubah). */
export function hardInWindow(r: Recovery, workouts: readonly PlanWorkout[], today: string): PlanWorkout[] {
  return workouts.filter((w) => HARD.has(w.kind) && w.date >= today && w.date > r.race.date && w.date < r.hardFrom && w.status === 'planned' && !w.adjustment && !w.edit)
}

const fmtDate = (iso: string) => {
  const [, m, d] = iso.split('-').map(Number) as [number, number, number]
  return `${d} ${['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][m - 1]}`
}

/** Insight Beranda: nyeri H+1..H+3, dan sesi berat yang masih di dalam masa pemulihan. */
export function recoveryInsights(r: Recovery, days: readonly PostRaceDay[], hard: readonly PlanWorkout[]): Insight[] {
  const out: Insight[] = []
  const pain = days.filter((d) => (d.pain ?? 0) > 0)
  if (pain.length)
    out.push({
      id: 'recovery-pain',
      tone: 'warn',
      title: `Nyeri setelah ${r.race.name}: ${pain.flatMap((d) => d.painAreas).join(', ')}`,
      text: 'Jalan kaki atau istirahat dulu. Bila nyeri tajam, bertambah saat bergerak, atau mengubah cara melangkah, periksakan ke dokter/fisioterapis. Aplikasi tidak mendiagnosis cedera.',
      confidence: 'high',
      advice: null,
      to: ['training', 'plan', 'race', r.race.id],
    })
  if (hard.length && !r.fun)
    out.push({
      id: 'recovery-hard',
      tone: 'warn',
      title: `${hard.length} sesi berat masih di masa pemulihan ${r.race.name}`,
      text: `${hard.map((w) => `${w.title} (${fmtDate(w.date)})`).join(', ')} — sebelum ${fmtDate(r.hardFrom)}. Patokan umum: ±${r.windowDays} hari tanpa sesi berat setelah lomba ${r.race.distanceKm.toLocaleString('id-ID')} km.`,
      confidence: 'medium',
      advice: 'Ganti jadi easy run. Di hari itu, kartu Latihan hari ini menawarkan "Pakai saran".',
      to: ['training', 'plan'],
    })
  return out
}
