/**
 * 15P tahap 1 — sesi efektif: rencana setelah keputusan "Pakai saran" (check-in / pemulihan / nanti penilaian mingguan).
 *
 * Satu tempat untuk semua yang menilai sesi terhadap rencana (penahanan volume, skor disiplin, target vs real),
 * supaya pelari yang mengikuti saran tidak dinilai terhadap rencana awal yang sudah ia ganti.
 * - applied rest    → istirahat: tanpa jarak, bukan sesi kunci
 * - applied easy    → easy run sejauh km saran; pace/HR easy diambil dari sesi easy di minggu yang sama (bila ada)
 * - applied shorten → jarak = km saran (jenis tetap)
 * Keputusan "Tetap sesuai rencana" (kept) dan sesi tanpa penyesuaian dikembalikan apa adanya.
 */
import type { PlanWorkout } from '../storage/types'

export const isAdjustedRest = (w: Pick<PlanWorkout, 'adjustment'>) => w.adjustment?.decision === 'applied' && w.adjustment.to === 'rest'
/** Istirahat karena diubah manual/mode minggu (12A) atau karena saran yang dipakai. */
export const isRestLike = (w: Pick<PlanWorkout, 'adjustment' | 'edit'>) => !!w.edit?.rest || isAdjustedRest(w)

export function effectiveWorkout(w: PlanWorkout, week: readonly PlanWorkout[] = []): PlanWorkout {
  const a = w.adjustment
  if (!a || a.decision !== 'applied') return w
  if (a.to === 'rest') return { ...w, title: 'Istirahat', distanceKm: null, durationMin: null, paceSec: null, key: false }
  if (a.to === 'shorten') return { ...w, distanceKm: a.km ?? w.distanceKm }
  const easy = week.find((x) => x.id !== w.id && x.week === w.week && x.kind === 'easy' && !x.adjustment && !x.edit && x.paceSec)
  const { hrBpm: _h, ...rest } = w
  void _h
  return { ...rest, kind: 'easy', title: 'Easy run', key: false, distanceKm: a.km ?? w.distanceKm, durationMin: null, paceSec: easy?.paceSec ?? null, ...(easy?.hrBpm ? { hrBpm: easy.hrBpm } : {}) }
}

/** Semua sesi dalam bentuk efektif (pace easy dicari di minggu yang sama). */
export const effectiveAll = (ws: readonly PlanWorkout[]): PlanWorkout[] => ws.map((w) => effectiveWorkout(w, ws))
