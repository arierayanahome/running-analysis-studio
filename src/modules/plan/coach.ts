/**
 * 12B — coach virtual: asesmen awal sebelum program dibuat.
 *
 * Semua aturan sederhana & bisa dijelaskan. Perkiraan kenaikan VDOT memakai patokan kasar
 * (pemula ±1,5 / 4 minggu, cukup terlatih ±1, rutin ±0,6; 40+ ×0,8) — ini perkiraan, bukan janji hasil.
 */
import { timeAtVdot, vdotOf } from '../physio/physio'
import type { GoalKind, PlanGoal, PlanSettings, PlanStart } from '../storage/types'
import { formatDuration } from './defaults'
import { weekStart } from '../training/fitness'
import { addDays, daysBetween } from './generate'
import { clock } from '../../lib/format'

/** Data yang dibaca otomatis dari riwayat (null = belum ada). */
export interface CoachFacts {
  start: PlanStart
  /** VDOT saat ini & keyakinannya */
  vdot: { value: number; confidence: 'high' | 'medium' | 'low' } | null
  /** Batas bawah Z2..Z5 (bpm) */
  zoneBounds: [number, number, number, number] | null
  maxHr: number | null
  /** Rata-rata kadens lari 4 minggu (spm) */
  cadence: number | null
  injuries: string[]
  /** null = PAR-Q belum pernah diisi */
  parqYes: boolean | null
  age: number | null
}

export type NoteTone = 'ok' | 'info' | 'warn'
export interface CoachNote {
  id: string
  tone: NoteTone
  text: string
  /** Tombol "pakai saran" (opsional) */
  fix?: { label: string; goal?: Partial<PlanGoal>; runDays?: number }
}

export const GOAL_LABEL: Record<GoalKind, string> = {
  race: 'Lomba',
  pace: 'Target pace',
  hr: 'Aerobik (HR)',
  base: 'Konsisten & volume',
  vo2: 'VO2max',
}

export const MIN_WEEKS = 4
export const MAX_WEEKS = 24
const GAIN_PER_4WK: Record<PlanGoal['experience'], number> = { new: 1.5, some: 1, regular: 0.6 }

/** Perkiraan kenaikan VDOT dalam N minggu (dibatasi 6). */
export function expectedGain(weeks: number, experience: PlanGoal['experience'], masters: boolean): number {
  return Math.min(6, (weeks / 4) * GAIN_PER_4WK[experience] * (masters ? 0.8 : 1))
}

/** VDOT yang dibutuhkan untuk pace target (detik/km) di jarak km. */
export const vdotForPace = (paceSec: number, km: number) => vdotOf(km * 1000, paceSec * km)
/** Pace (detik/km) yang setara VDOT di jarak km. */
export const paceForVdot = (vdot: number, km: number) => Math.round(timeAtVdot(km * 1000, vdot) / km)

/** Rentang HR per intensitas dari batas zona: easy = Z2, tempo = Z3–awal Z4, interval = Z4–Z5. */
export function hrBands(b: [number, number, number, number]): NonNullable<PlanGoal['hr']> {
  return { easy: [b[0], b[1] - 1], tempo: [b[1], b[2]], interval: [b[2], b[3]] }
}

/** Saran jumlah hari lari dari riwayat: pemula 3, selain itu riwayat (+1 bila < 4), 2–6. */
export function suggestRunDays(runsPerWeek: number): number {
  const h = Math.round(runsPerWeek)
  if (h <= 1) return 3
  return Math.max(2, Math.min(6, h < 4 ? h + 1 : h))
}

/** Pilih N hari lari (Senin=0) yang tersebar, selalu termasuk hari long run. */
export function spreadRunDays(n: number, longRunDay: number): number[] {
  const want = Math.max(2, Math.min(7, n))
  const out = new Set<number>([longRunDay])
  const pref = [1, 3, 4, 0, 2, 5, 6]
  const near = (d: number) => [...out].some((o) => Math.min(Math.abs(o - d), 7 - Math.abs(o - d)) < 2)
  for (const d of pref) if (out.size < want && !out.has(d) && !near(d)) out.add(d)
  for (const d of pref) if (out.size < want) out.add(d)
  return [...out].sort((a, b) => a - b)
}

export interface ReviewInput {
  today: string
  goal: PlanGoal
  settings: PlanSettings
  /** Tanggal lomba utama (tujuan lomba) atau tanggal akhir */
  endDate: string | null
  facts: CoachFacts
}

export interface CoachReview {
  weeks: number
  notes: CoachNote[]
  suggestedRunDays: number
  /** Tujuan pace: VDOT saat ini → dibutuhkan → perkiraan bisa dicapai */
  pace: { need: number; now: number | null; reach: number | null; suggestedPaceSec: number | null; verdict: 'ok' | 'ambitious' | 'far' | 'unknown' } | null
}

/** Asesmen coach: realistis, risiko, 40+, hari lari, waktu luang. Tidak mengubah apa pun — saran punya tombol "pakai". */
export function coachReview({ today, goal, settings, endDate, facts }: ReviewInput): CoachReview {
  const notes: CoachNote[] = []
  const weeks = endDate ? Math.max(1, Math.floor(daysBetween(weekStart(today), endDate) / 7) + 1) : 0
  const { start } = facts

  // risiko: cedera aktif / PAR-Q
  const risky = facts.injuries.length > 0 || facts.parqYes === true
  if (facts.injuries.length)
    notes.push({ id: 'injury', tone: 'warn', text: `Cedera aktif tercatat: ${facts.injuries.join(', ')}. Program dimulai hati-hati: 3 minggu pertama run-walk tanpa sesi berat, volume naik murni ±10%.`, fix: goal.conservative ? undefined : { label: 'Pakai mode hati-hati', goal: { conservative: true } } })
  if (facts.parqYes === true)
    notes.push({ id: 'parq', tone: 'warn', text: 'PAR-Q terakhir ada jawaban "Ya". Sebaiknya konsultasi dokter / tenaga profesional sebelum menambah intensitas. Mode hati-hati disarankan.', fix: goal.conservative ? undefined : { label: 'Pakai mode hati-hati', goal: { conservative: true } } })
  if (facts.parqYes === null) notes.push({ id: 'parq-none', tone: 'info', text: 'PAR-Q belum diisi (menu Kesehatan). Tujuh pertanyaan singkat untuk cek kesiapan menambah aktivitas.' })
  if (!risky && goal.conservative) notes.push({ id: 'cautious', tone: 'info', text: 'Mode hati-hati aktif: 3 minggu pertama run-walk tanpa sesi berat.' })

  // 40+
  if (facts.age !== null && facts.age >= 40 && !goal.masters)
    notes.push({ id: 'masters', tone: 'info', text: `Umur ${facts.age}: disarankan pola 40+ — 2 minggu naik 1 minggu ringan, strength 2×/minggu, minimal 2 hari santai di antara sesi berat.`, fix: { label: 'Pakai pola 40+', goal: { masters: true } } })
  else if (goal.masters) notes.push({ id: 'masters-on', tone: 'ok', text: 'Pola 40+ aktif: 2 naik 1 turun, strength 2×, sesi berat diberi jarak ≥ 2 hari santai.' })
  if (goal.masters && settings.strengthPerWeek < 2) notes.push({ id: 'masters-strength', tone: 'info', text: 'Untuk 40+ strength 2×/minggu membantu menjaga otot & tulang — bisa dinaikkan di langkah Strength.' })

  // hari lari
  const suggested = suggestRunDays(start.runsPerWeek)
  const chosen = settings.runDays.length
  const hist = Math.round(start.runsPerWeek)
  if (hist > 0 && chosen >= hist + 2)
    notes.push({ id: 'days-jump', tone: 'warn', text: `Riwayat ±${hist}× lari/minggu; ${chosen} hari langsung = loncatan besar. Coba ${hist + 1} hari dulu, tambah setelah 3–4 minggu.`, fix: { label: `Pakai ${hist + 1} hari`, runDays: hist + 1 } })
  else if (chosen !== suggested && hist <= 1 && chosen > 3)
    notes.push({ id: 'days-new', tone: 'info', text: `Riwayat lari masih sedikit — 3 hari/minggu cukup untuk mulai.`, fix: { label: 'Pakai 3 hari', runDays: 3 } })
  else notes.push({ id: 'days-ok', tone: 'ok', text: `${chosen} hari lari/minggu (riwayat ±${hist}×) — wajar.` })

  // tes minggu 1 untuk yang dasarnya belum cukup
  const ready = readyForTest(start)
  if (!ready && goal.weekOneTest !== 'none')
    notes.push({ id: 'test-early', tone: 'warn', text: `Tes usaha penuh di minggu 1 terlalu berat untuk dasar sekarang (±${Math.round(start.weeklyKm)} km/minggu). Mulai dulu dengan lari santai sampai ±${TEST_MIN_WEEKLY_KM} km/minggu.`, fix: { label: 'Hapus tes minggu 1', goal: { weekOneTest: 'none' } } })

  // lama program
  if (goal.kind !== 'race' && weeks > 0 && weeks < MIN_WEEKS) notes.push({ id: 'short', tone: 'warn', text: `Program hanya ${weeks} minggu — minimal ${MIN_WEEKS} minggu agar ada perubahan berarti.` })

  // realistis: target pace
  let pace: CoachReview['pace'] = null
  if (goal.kind === 'pace' && goal.targetPaceSec && goal.distanceKm) {
    const need = vdotForPace(goal.targetPaceSec, goal.distanceKm)
    const now = facts.vdot && facts.vdot.confidence !== 'low' ? facts.vdot.value : null
    if (now === null) {
      pace = { need, now: null, reach: null, suggestedPaceSec: null, verdict: 'unknown' }
      notes.push({ id: 'pace-unknown', tone: 'info', text: `Target ${fmtPace(goal.targetPaceSec)}/km butuh VDOT ±${need.toFixed(1)}. VDOT sekarang belum bisa dihitung (belum ada lari usaha penuh) — ${ready ? 'disarankan uji 5 km di minggu 1' : 'target ini patokan awal, sesuaikan setelah uji 5 km di checkpoint nanti'}.`, fix: !ready || goal.weekOneTest === 'tt5k' ? undefined : { label: 'Tambah uji 5 km minggu 1', goal: { weekOneTest: 'tt5k' } } })
    } else {
      const reach = now + expectedGain(weeks, goal.experience, goal.masters)
      const verdict = need <= reach ? 'ok' : need <= now + (reach - now) * 1.5 ? 'ambitious' : 'far'
      const sp = paceForVdot(reach, goal.distanceKm)
      pace = { need, now, reach, suggestedPaceSec: verdict === 'ok' ? null : sp, verdict }
      const head = `Target ${fmtPace(goal.targetPaceSec)}/km di ${goal.distanceKm} km butuh VDOT ±${need.toFixed(1)}; sekarang ±${now.toFixed(1)}, perkiraan ${weeks} minggu ±${reach.toFixed(1)}.`
      if (verdict === 'ok') notes.push({ id: 'pace', tone: 'ok', text: `${head} Realistis.` })
      else
        notes.push({
          id: 'pace',
          tone: verdict === 'far' ? 'warn' : 'info',
          text: `${head} ${verdict === 'far' ? 'Terlalu jauh untuk waktu ini' : 'Ambisius'} — saran ${fmtPace(sp)}/km (${formatDuration(sp * goal.distanceKm)}).`,
          fix: { label: `Pakai ${fmtPace(sp)}/km`, goal: { targetPaceSec: sp } },
        })
    }
  }

  // tujuan HR
  if (goal.kind === 'hr' || goal.intensity === 'hr' || goal.companion?.kind === 'hr') {
    if (!facts.zoneBounds)
      notes.push({ id: 'zones-none', tone: 'warn', text: `Zona HR belum bisa dihitung (HR maks/LTHR belum ada). Isi di Profil fisiologis${ready ? ', atau tambah tes LTHR 30 menit di minggu 1' : ''}.`, fix: !ready || goal.weekOneTest === 'lthr30' ? undefined : { label: 'Tambah tes LTHR minggu 1', goal: { weekOneTest: 'lthr30' } } })
    else if (goal.kind === 'hr' && goal.targetHr) {
      const [z2, z3] = facts.zoneBounds
      if (goal.targetHr < z2) notes.push({ id: 'hr-low', tone: 'warn', text: `HR ${goal.targetHr} di bawah Z2 (${z2}–${z3 - 1}). Terlalu rendah — kebanyakan orang harus jalan kaki. Saran: ${z3 - 1} bpm (batas atas Z2).`, fix: { label: `Pakai ${z3 - 1} bpm`, goal: { targetHr: z3 - 1 } } })
      else if (goal.targetHr >= z3) notes.push({ id: 'hr-high', tone: 'info', text: `HR ${goal.targetHr} sudah di Z3 (mulai ${z3}). Untuk membangun aerobik, lari santai sebaiknya ≤ ${z3 - 1} bpm.`, fix: { label: `Pakai ${z3 - 1} bpm`, goal: { targetHr: z3 - 1 } } })
      else notes.push({ id: 'hr-ok', tone: 'ok', text: `HR ${goal.targetHr} ada di Z2 (${z2}–${z3 - 1}) — pas untuk lari santai.` })
    }
  }
  if (goal.intensity === 'hr') notes.push({ id: 'hr-mode', tone: 'info', text: 'Panduan HR: sesi ditulis dalam rentang HR (pace tetap tampil sebagai perkiraan). Cocok saat panas & lembap — pace boleh melambat, HR yang dijaga.' })

  // 12C: VO2max — interval butuh dasar aerobik
  if (goal.kind === 'vo2') {
    if (start.weeklyKm < 15) notes.push({ id: 'vo2-base', tone: 'warn', text: `Volume 4 minggu terakhir ±${Math.round(start.weeklyKm)} km/minggu. Interval VO2max lebih aman setelah dasar ≥ 15 km/minggu — minggu awal tetap santai + strides.` })
    else notes.push({ id: 'vo2', tone: 'ok', text: 'Kejar VO2max: 1–2 sesi interval/minggu di fase bangun, diakhiri uji 5 km untuk melihat kenaikan VDOT.' })
  }

  // waktu luang
  if (goal.minutes && goal.minutes.weekend > 0 && goal.minutes.weekend < 60) notes.push({ id: 'minutes', tone: 'info', text: `Waktu akhir pekan ±${goal.minutes.weekend} menit — long run dibatasi waktu ini (dipotong otomatis bila melebihi).` })

  // titik awal
  if (start.weeklyKm <= 0) notes.push({ id: 'start-zero', tone: 'info', text: 'Belum ada volume lari 4 minggu terakhir — program mulai dari volume kecil.' })
  if (facts.cadence !== null && facts.cadence < 160) notes.push({ id: 'cadence', tone: 'info', text: `Kadens rata-rata ±${facts.cadence} spm. Strides di program membantu langkah lebih ringan — tidak perlu dipaksa ke angka tertentu.` })
  if (goal.checkpoints) notes.push({ id: 'checkpoint', tone: 'ok', text: 'Checkpoint tiap 4 minggu: uji singkat untuk mengecek progres (bukan di minggu lomba).' })

  return { weeks, notes, suggestedRunDays: suggested, pace }
}

const fmtPace = clock // m:ss — total detik dibulatkan dulu (tidak lagi "5:60")


/** 0.11.47: dasar minimum sebelum tes usaha penuh (uji 5 km ±8,5 km total, atau tes LTHR 30 menit). */
export const TEST_MIN_WEEKLY_KM = 15
export const TEST_MIN_LONG_KM = 5
export const readyForTest = (s: Pick<PlanStart, 'weeklyKm' | 'longestKm'>) => s.weeklyKm >= TEST_MIN_WEEKLY_KM && s.longestKm >= TEST_MIN_LONG_KM

/** Default tujuan baru. */
export function defaultGoal(today: string, facts: Pick<CoachFacts, 'age' | 'injuries' | 'parqYes' | 'zoneBounds'>, longRunDay: number): PlanGoal {
  const masters = facts.age !== null && facts.age >= 40
  return {
    kind: 'race',
    distanceKm: 5,
    targetPaceSec: null,
    targetHr: facts.zoneBounds ? facts.zoneBounds[1] - 1 : null,
    companion: null,
    endDate: addDays(weekStart(today), 11 * 7 + longRunDay),
    intensity: 'pace',
    masters,
    conservative: facts.injuries.length > 0 || facts.parqYes === true,
    checkpoints: true,
    weekOneTest: 'none',
    minutes: null,
    experience: 'some',
    equipment: { home: [], gym: false },
    hr: facts.zoneBounds ? hrBands(facts.zoneBounds) : null,
  }
}
