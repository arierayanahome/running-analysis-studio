/**
 * 15P tahap 2 — keputusan mingguan dari effort. Menggantikan penahanan volume otomatis.
 *
 * Tiap minggu (saat aplikasi pertama dibuka di minggu itu) minggu lalu dinilai dari 5 sinyal:
 * beban 7 hari vs 4 minggu, RPE sesi kunci vs target, HR sesi kunci vs pita, HRV/RHR pagi (rata-rata 7 hari vs
 * kisaran 60 hari — aturan kartu Tren check-in) dan easy yang terlalu cepat. Sinyal tanpa data tidak dihitung.
 * 0–1 berat → Lanjut · 2–3 → Tahan · ≥ 4 → Turunkan · < 3 sinyal berdata → Data kurang.
 * Kepatuhan minggu lalu < 60% atau ≥ 2 sesi kunci terlewat (bukan karena saran) → minimal Tahan (aturan penahanan lama).
 *
 * Usulan perubahan TIDAK diterapkan sampai dipilih "Pakai" (applyVerdict); "Kembali ke rencana" memulihkan (undoVerdict).
 * Tanpa skor gabungan: yang disimpan hanya hitungan sinyal + angkanya + cakupan datanya.
 */
import { checkinTrend } from '../checkin/trend'
import { acwr, type RunLoad } from '../load/load'
import type { Activity, Checkin, PlanHold, PlanWorkout, StrengthSession, TrainingPlan, VerdictKind, VerdictSignal, WorkoutPrev } from '../storage/types'
import { weekStart } from '../training/fitness'
import { DAY_SHORT } from './defaults'
import { effectiveAll, isRestLike } from './effective'
import { addDays, dayOfWeek, EFFORT, round05, shortenKm, runKm } from './generate'
import { firstWeek, lowReason, markWeek, matchWorkouts, scaleTo, weekBasis, type HoldResult } from './track'

/** Ambang sinyal (berat bila …) */
export const VERDICT_RULES = { loadHigh: 1.3, rpeOver: 2, hrOver: 5, easyFastPct: 0.5, easyFastSec: 5, downFactor: 0.82, easyFactor: 0.75 }

/** Target RPE (1–10) per jenis sesi — dipakai sinyal RPE sesi kunci. */
export function rpeTarget(w: Pick<PlanWorkout, 'kind' | 'effort'>): [number, number] {
  if (w.kind === 'easy' || w.kind === 'long' || w.kind === 'strides') return [3, 4]
  if (w.effort.endsWith(EFFORT.interval)) return [7, 8] // effort bisa diawali "HR x–y bpm · "
  return [6, 7]
}

export interface WeekVerdictInput {
  plan: TrainingPlan
  workouts: readonly PlanWorkout[]
  activities: readonly Activity[]
  strength: readonly StrengthSession[]
  /** check-in ≥ 70 hari ke belakang (kisaran 60 hari + 7 hari) */
  checkins: readonly Checkin[]
  /** rpeByDate(jurnal, lari): id lari → RPE, atau tanggal → RPE bila hari itu satu lari */
  rpe: ReadonlyMap<string, number>
  loads: readonly RunLoad[]
  firstRun: string | null
  today: string
}

const fmt = (v: number, d = 1) => v.toLocaleString('id-ID', { maximumFractionDigits: d })
const day = (date: string) => DAY_SHORT[dayOfWeek(date)]
const pace = (a: Activity) => (a.distanceKm && a.movingSec ? a.movingSec / a.distanceKm : null)

/** Lima sinyal minggu lalu (Senin `prevWeek`). */
export function weekSignals(x: WeekVerdictInput, prevWeek: string): VerdictSignal[] {
  const prevEnd = addDays(prevWeek, 6)
  const prev = effectiveAll(x.workouts.filter((w) => w.week === prevWeek))
  const matches = matchWorkouts(prev, x.activities, x.strength, firstWeek(x.workouts))
  const byId = new Map(x.activities.map((a) => [a.id, a]))
  // lari pasangan sesi: lintas hari (activityId) atau lari terpanjang di hari yang sama
  const actOf = (w: PlanWorkout) => {
    const m = matches.get(w.id)
    if (!m || m.by !== 'activity') return undefined
    if (m.activityId) return byId.get(m.activityId)
    return x.activities.filter((a) => a.date === w.date).sort((p, q) => (q.distanceKm ?? 0) - (p.distanceKm ?? 0))[0]
  }
  const keyDone = prev.filter((w) => w.key && (w.kind === 'quality' || w.kind === 'long') && !isRestLike(w)).flatMap((w) => {
    const a = actOf(w)
    return a ? [{ w, a }] : []
  })
  const out: VerdictSignal[] = []

  // 1) beban 7 hari vs 4 minggu (akhir minggu lalu)
  const L = acwr(x.loads, x.firstRun, prevEnd)
  out.push(
    L.ratio !== null && L.confidence !== 'low'
      ? { key: 'load', heavy: L.ratio > VERDICT_RULES.loadHigh, value: fmt(L.ratio, 2), detail: `berat bila > ${fmt(VERDICT_RULES.loadHigh)}`, cov: `beban terukur ${L.measuredPct}%` }
      : { key: 'load', heavy: null, value: '—', detail: `berat bila > ${fmt(VERDICT_RULES.loadHigh)}`, cov: L.missing ?? `beban terukur baru ${L.measuredPct}%` },
  )

  // 2) RPE sesi kunci vs target
  const rpes = keyDone.flatMap(({ w, a }) => {
    const r = x.rpe.get(a.id) ?? x.rpe.get(a.date)
    return r ? [{ w, r, t: rpeTarget(w), over: r - rpeTarget(w)[1] }] : []
  })
  if (rpes.length) {
    const worst = rpes.reduce((m, v) => (v.over > m.over ? v : m))
    out.push({
      key: 'rpe',
      heavy: worst.over >= VERDICT_RULES.rpeOver,
      value: worst.over > 0 ? `+${worst.over}` : '✓',
      detail: `${worst.w.title} ${day(worst.w.date)} RPE ${worst.r} (target ${worst.t[0]}–${worst.t[1]})`,
      cov: `RPE di ${rpes.length} dari ${keyDone.length} sesi kunci`,
      ...(rpes.length < keyDone.length ? { partial: true as const } : {}),
    })
  } else out.push({ key: 'rpe', heavy: null, value: '—', detail: 'target easy/long 3–4 · tempo 6–7 · interval 7–8', cov: keyDone.length ? `RPE di 0 dari ${keyDone.length} sesi kunci` : 'belum ada sesi kunci selesai' })

  // 3) HR sesi kunci vs pita
  const hrs = keyDone.flatMap(({ w, a }) => (a.avgHr && w.hrBpm ? [{ w, hr: a.avgHr, band: w.hrBpm, over: Math.round(a.avgHr - Math.max(...w.hrBpm)) }] : []))
  const hrBase = keyDone.filter(({ w }) => w.hrBpm).length
  if (hrs.length) {
    const worst = hrs.reduce((m, v) => (v.over > m.over ? v : m))
    out.push({
      key: 'hr',
      heavy: worst.over > VERDICT_RULES.hrOver,
      value: worst.over > 0 ? `+${worst.over} bpm` : '✓',
      detail: `${worst.w.title} ${day(worst.w.date)} rata-rata ${Math.round(worst.hr)} (pita ${Math.min(...worst.band)}–${Math.max(...worst.band)})`,
      cov: `HR di ${hrs.length} dari ${hrBase} sesi kunci`,
      ...(hrs.length < hrBase ? { partial: true as const } : {}),
    })
  } else out.push({ key: 'hr', heavy: null, value: '—', detail: `berat bila rata-rata > pita +${VERDICT_RULES.hrOver} bpm`, cov: hrBase ? `HR di 0 dari ${hrBase} sesi kunci` : 'belum ada sesi kunci ber-target HR selesai' })

  // 4) HRV/RHR pagi — rata-rata 7 hari vs kisaran 60 hari (kartu Tren check-in)
  const last7 = new Set(Array.from({ length: 7 }, (_, i) => addDays(prevEnd, -i)))
  const filled = x.checkins.filter((c) => last7.has(c.date) && (c.hrv != null || c.rhr != null)).length
  const hrv = checkinTrend(x.checkins, 'hrv', prevEnd, 30)
  const rhr = checkinTrend(x.checkins, 'rhr', prevEnd, 30)
  const hv = hrv.now7 !== null && hrv.band ? { low: hrv.now7 < hrv.band.lo, t: `HRV ${Math.round(hrv.now7)} ms vs kisaran ${Math.round(hrv.band.lo)}–${Math.round(hrv.band.hi)}` } : null
  const rv = rhr.now7 !== null && rhr.band ? { low: rhr.now7 > rhr.band.hi, t: `RHR ${Math.round(rhr.now7)} bpm vs kisaran ${Math.round(rhr.band.lo)}–${Math.round(rhr.band.hi)}` } : null
  if (hv || rv) {
    const heavy = !!hv?.low || !!rv?.low
    const lead = hv?.low || !rv?.low ? (hv ?? rv)! : rv!
    out.push({
      key: 'morning',
      heavy,
      value: lead === hv ? `${Math.round(hrv.now7!)} ms` : `${Math.round(rhr.now7!)} bpm`,
      detail: [hv?.t, rv?.t].filter(Boolean).join(' · '),
      cov: `${filled} dari 7 pagi terisi`,
      ...(filled < 6 ? { partial: true as const } : {}),
    })
  } else out.push({ key: 'morning', heavy: null, value: '—', detail: 'rata-rata 7 hari vs kisaran 60 hari', cov: `${filled} dari 7 pagi terisi (butuh ≥ 4 + kisaran 60 hari)` })

  // 5) easy terlalu cepat
  const easies = prev.filter((w) => w.kind === 'easy' && !isRestLike(w) && w.paceSec).flatMap((w) => {
    const a = actOf(w)
    const p = a ? pace(a) : null
    return p ? [{ fast: p < Math.min(...w.paceSec!) - VERDICT_RULES.easyFastSec }] : []
  })
  if (easies.length >= 2) {
    const k = easies.filter((e) => e.fast).length
    out.push({ key: 'easy', heavy: k / easies.length >= VERDICT_RULES.easyFastPct, value: `${Math.round((k / easies.length) * 100)}%`, detail: `${k} dari ${easies.length} easy lebih cepat dari pita pace · berat bila ≥ 50%`, cov: `${easies.length} easy ber-pace` })
  } else out.push({ key: 'easy', heavy: null, value: '—', detail: 'berat bila ≥ 50% easy lebih cepat dari pita', cov: `${easies.length} easy ber-pace (butuh ≥ 2)` })
  return out
}

const KIND_TEXT: Record<VerdictKind, string> = { go: 'Lanjut', hold: 'Tahan', down: 'Turunkan', nodata: 'Data kurang', skip: 'Tidak dinilai' }
export const verdictLabel = (k: VerdictKind) => KIND_TEXT[k]

/** Sesi quality minggu ini yang bisa diubah (hari ini atau sesudahnya, belum diubah) — urut tanggal. */
const qualities = (adjustable: readonly PlanWorkout[]) => adjustable.filter((w) => w.kind === 'quality').sort((a, b) => a.date.localeCompare(b.date))

/**
 * Penilaian minggu ini (sekali per minggu). Menyimpan catatan keputusan di `plan.holds` dan menandai minggu di
 * `evaluatedWeeks`. Jadwal TIDAK diubah di sini (changed selalu kosong). null = minggu ini sudah dinilai.
 */
export function evaluateWeek(x: WeekVerdictInput): HoldResult | null {
  const week = weekStart(x.today)
  if (x.plan.evaluatedWeeks.includes(week)) return null
  const keep = (h: PlanHold): HoldResult => ({ plan: markWeek(x.plan, week, { holds: [...x.plan.holds, h].slice(-60) }), changed: [] })
  const b = weekBasis(x.plan, x.workouts, x.activities, x.strength, x.today)
  if ('skip' in b) {
    // minggu tanpa jadwal sama sekali → cukup ditandai
    if (!x.workouts.some((w) => w.week === week)) return { plan: markWeek(x.plan, week), changed: [] }
    return keep({ week, reason: b.skip, fromKm: 0, toKm: 0, verdict: 'skip' })
  }
  const signals = weekSignals(x, b.prevWeek)
  const withData = signals.filter((s) => s.heavy !== null).length
  const heavy = signals.filter((s) => s.heavy).length
  const effortKind: VerdictKind = withData < 3 ? 'nodata' : heavy >= 4 ? 'down' : heavy >= 2 ? 'hold' : 'go'
  const kind: VerdictKind = b.low && (effortKind === 'go' || effortKind === 'nodata') ? 'hold' : effortKind
  const confidence = b.low && withData < 3 ? 'high' : withData >= 4 && !signals.some((s) => s.partial) ? 'high' : withData >= 3 ? 'medium' : 'low'

  // usulan perubahan
  const { planned, base, adjustable } = b
  const toEasy: PlanWorkout[] = kind === 'down' ? qualities(adjustable) : kind === 'hold' && effortKind === 'hold' ? qualities(adjustable).slice(0, 1) : []
  const target = kind === 'down' ? round05(planned * VERDICT_RULES.downFactor) : kind === 'hold' ? Math.min(planned, base) : kind === 'go' ? Math.max(base * 1.1, base + 3) : planned
  const easyIds = new Set(toEasy.map((w) => w.id))
  const eased = toEasy.map((w) => ({ ...w, distanceKm: w.distanceKm === null ? null : shortenKm(w.distanceKm, VERDICT_RULES.easyFactor) }))
  const afterEase = planned - runKm(toEasy) + runKm(eased)
  const rest = adjustable.filter((w) => !easyIds.has(w.id))
  const scaled = afterEase > target + 0.5 ? scaleTo(rest, afterEase, target) : []
  const changes = [
    ...eased.map((w) => ({ id: w.id, km: w.distanceKm, easy: true as const })),
    ...scaled.filter((w, i) => w.distanceKm !== rest[i]!.distanceKm).map((w) => ({ id: w.id, km: w.distanceKm })),
  ]
  const toKm = Math.round((afterEase - runKm(rest) + runKm(scaled.length ? scaled : rest)) * 10) / 10

  const sig = `${heavy} dari ${withData} sinyal berat`
  const reason =
    kind === 'nodata'
      ? `Baru ${withData} dari 5 sinyal yang punya data. Jadwal tidak diubah — isi RPE di "Cek lari baru" & check-in pagi supaya minggu depan bisa dinilai.`
      : kind === 'go'
        ? `Sinyal effort minggu lalu wajar (${sig}).${changes.length ? ' Kenaikan volume dibatasi ±10% dari level minggu sebelumnya.' : ''}`
        : kind === 'down'
          ? `Minggu lalu jauh lebih berat dari rencana (${sig}). Volume dikurangi ±${Math.round((1 - VERDICT_RULES.downFactor) * 100)}% dan sesi quality minggu ini jadi easy.`
          : effortKind === 'hold'
            ? `Minggu lalu lebih berat dari rencana (${sig}). Volume ditahan di level sebelumnya${toEasy.length ? ' dan 1 sesi quality jadi easy' : ''}.${b.low ? ` ${lowReason(b.compliance, b.missedKey)}` : ''}`
            : lowReason(b.compliance, b.missedKey)
  return keep({
    week,
    reason,
    fromKm: planned,
    toKm: changes.length ? toKm : planned,
    verdict: kind,
    heavy,
    withData,
    confidence,
    signals,
    ...(changes.length ? { changes, status: 'pending' as const } : {}),
  })
}

const PREV_KEYS = ['kind', 'title', 'key', 'paceSec', 'effort', 'description', 'durationMin'] as const

/** Terapkan usulan minggu `week` ("Pakai"). Hanya sesi yang masih direncanakan & belum diubah. */
export function applyVerdict(plan: TrainingPlan, workouts: readonly PlanWorkout[], week: string, today: string): HoldResult | null {
  const h = plan.holds.find((x) => x.week === week && x.verdict && x.changes?.length && x.status !== 'applied')
  if (!h) return null
  const byId = new Map(workouts.map((w) => [w.id, w]))
  const easyRef = workouts.find((w) => w.week === week && w.kind === 'easy' && w.paceSec && !w.adjustment && !w.edit)
  const orig: NonNullable<PlanHold['orig']> = []
  const changed = h.changes!.flatMap((c) => {
    const w = byId.get(c.id)
    if (!w || w.status !== 'planned' || w.adjustment || w.edit || w.date < today) return []
    if (!c.easy) {
      orig.push({ id: w.id, km: w.distanceKm })
      return [{ ...w, distanceKm: c.km }]
    }
    const prev = Object.fromEntries(PREV_KEYS.map((k) => [k, w[k]])) as WorkoutPrev
    if (w.hrBpm) prev.hrBpm = w.hrBpm
    orig.push({ id: w.id, km: w.distanceKm, prev })
    const { hrBpm: _h, ...base } = w
    void _h
    return [{ ...base, kind: 'easy' as const, title: 'Easy run', key: false, distanceKm: c.km, durationMin: null, paceSec: easyRef?.paceSec ?? null, effort: EFFORT.easy, description: `Lari santai pengganti ${w.title.toLowerCase()} — penilaian minggu.`, ...(easyRef?.hrBpm ? { hrBpm: easyRef.hrBpm } : {}) }]
  })
  if (!changed.length) return null
  return { plan: { ...plan, holds: plan.holds.map((x) => (x === h ? { ...x, status: 'applied' as const, orig } : x)) }, changed }
}

/** "Tetap sesuai rencana" — usulan disimpan, jadwal tidak diubah. */
export function keepVerdict(plan: TrainingPlan, week: string): TrainingPlan | null {
  const h = plan.holds.find((x) => x.week === week && x.verdict && x.status === 'pending')
  return h ? { ...plan, holds: plan.holds.map((x) => (x === h ? { ...x, status: 'kept' as const } : x)) } : null
}

/** "Kembali ke rencana" setelah Pakai — isi sesi dipulihkan (yang masih direncanakan & belum diubah lagi). */
export function undoVerdict(plan: TrainingPlan, workouts: readonly PlanWorkout[], week: string): HoldResult | null {
  const h = plan.holds.find((x) => x.week === week && x.verdict && x.status === 'applied')
  if (!h) return null
  const byId = new Map(workouts.map((w) => [w.id, w]))
  const changed = (h.orig ?? []).flatMap((o) => {
    const w = byId.get(o.id)
    if (!w || w.status !== 'planned' || w.adjustment || w.edit) return []
    if (!o.prev) return [{ ...w, distanceKm: o.km }]
    const { hrBpm: _h, ...base } = w
    void _h
    return [{ ...base, ...o.prev, distanceKm: o.km }]
  })
  return { plan: { ...plan, holds: plan.holds.map((x) => (x === h ? { ...x, status: 'kept' as const } : x)) }, changed }
}

/** Catatan minggu yang sedang mengurangi volume (penahanan lama yang belum dikembalikan, atau keputusan yang dipakai). */
export const holdInEffect = (h: PlanHold) => (h.verdict ? h.status === 'applied' && h.toKm < h.fromKm : !h.undone)
