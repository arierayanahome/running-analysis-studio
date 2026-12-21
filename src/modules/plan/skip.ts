/**
 * Alasan melewati sesi: wajib dipilih sebelum sesi ditandai "Lewati".
 * Sakit/cedera = alasan kesehatan → tidak dinilai di skor disiplin (sama seperti mode minggu "sakit" di 12A).
 */
import type { PlanWorkout, SkipReason, WorkoutSkip } from '../storage/types'

export const SKIP_REASONS: readonly { id: SkipReason; label: string }[] = [
  { id: 'sick', label: 'Sakit' },
  { id: 'injury', label: 'Cedera / nyeri' },
  { id: 'family', label: 'Acara keluarga' },
  { id: 'work', label: 'Kerja / sibuk' },
  { id: 'travel', label: 'Perjalanan' },
  { id: 'weather', label: 'Cuaca' },
  { id: 'tired', label: 'Capek / kurang tidur' },
  { id: 'other', label: 'Lainnya' },
]

export const SKIP_LABEL = Object.fromEntries(SKIP_REASONS.map((r) => [r.id, r.label])) as Record<SkipReason, string>

/** Alasan kesehatan: sesi tidak dinilai di skor disiplin. */
export const healthSkip = (w: Pick<PlanWorkout, 'status' | 'skip'>) => w.status === 'skipped' && (w.skip?.reason === 'sick' || w.skip?.reason === 'injury')

export const SKIP_NOTE_MAX = 120

/** Boleh disimpan? Alasan wajib; "Lainnya" wajib diisi keterangan (≥ 3 huruf). */
export function canSubmitSkip(reason: SkipReason | null, note: string): boolean {
  if (!reason) return false
  return reason !== 'other' || note.trim().length >= 3
}

export function buildSkip(reason: SkipReason, note: string, now: number): WorkoutSkip {
  const n = note.trim().slice(0, SKIP_NOTE_MAX)
  return n ? { reason, note: n, at: now } : { reason, at: now }
}

/** "Dilewati · Acara keluarga" / "Dilewati · Lainnya: hujan deras" / "Dilewati" (data lama). */
export function skipText(w: Pick<PlanWorkout, 'skip'>): string {
  if (!w.skip) return 'Dilewati'
  const l = SKIP_LABEL[w.skip.reason]
  return w.skip.note ? `Dilewati · ${l}: ${w.skip.note}` : `Dilewati · ${l}`
}
