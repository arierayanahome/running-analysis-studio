import type { Activity } from '../storage/types'

/**
 * 15E: lari yang kemungkinan dobel — dua lari yang jam mulai–selesainya tumpang tindih.
 * Import sudah menolak lari yang sama dari sumber berbeda (mulai ≤ 2 mnt & jarak ≤ 5 %, `sameRun`), tapi lari
 * yang jam mulainya bergeser lebih jauh bisa lolos. Dua lari di hari yang sama yang TIDAK tumpang tindih
 * (pagi & sore, pemanasan & lomba) bukan dobel.
 */
export type RunWindowFields = Pick<Activity, 'id' | 'startTime' | 'elapsedSec' | 'movingSec'>

/** [mulai, selesai] dalam ms; durasi dari waktu total, lalu waktu bergerak; tanpa durasi = satu titik. */
export function runWindow(a: Pick<Activity, 'startTime' | 'elapsedSec' | 'movingSec'>): [number, number] {
  const sec = a.elapsedSec ?? a.movingSec ?? 0
  return [a.startTime, a.startTime + Math.max(0, sec) * 1000]
}

/** Tumpang tindih minimal 60 detik (sentuhan di ujung — lari lanjutan setelah jeda — tidak dihitung). */
const MIN_OVERLAP_MS = 60_000

export function overlaps(a: RunWindowFields, b: RunWindowFields): boolean {
  const [s1, e1] = runWindow(a)
  const [s2, e2] = runWindow(b)
  if (e1 === s1 || e2 === s2) return Math.abs(s1 - s2) <= 120_000
  return Math.min(e1, e2) - Math.max(s1, s2) >= MIN_OVERLAP_MS
}

/** id lari yang tumpang tindih dengan lari lain di daftar (biasanya lari satu hari). */
export function overlappingIds(runs: readonly RunWindowFields[]): Set<string> {
  const out = new Set<string>()
  for (let i = 0; i < runs.length; i++)
    for (let j = i + 1; j < runs.length; j++)
      if (overlaps(runs[i]!, runs[j]!)) {
        out.add(runs[i]!.id)
        out.add(runs[j]!.id)
      }
  return out
}

/**
 * Audit 15L: tanggal (terbaru dulu) yang punya lari kemungkinan dobel, di rentang [from, to].
 * Km lari dobel ikut terhitung 2× di semua kartu volume, jadi kartu Volume menyebut tanggalnya.
 */
export function dupeDates(acts: readonly (RunWindowFields & Pick<Activity, 'date'>)[], from: string, to: string): string[] {
  const byDay = new Map<string, RunWindowFields[]>()
  for (const a of acts) if (a.date >= from && a.date <= to) byDay.set(a.date, [...(byDay.get(a.date) ?? []), a])
  return [...byDay].filter(([, rs]) => rs.length > 1 && overlappingIds(rs).size > 0).map(([d]) => d).sort().reverse()
}
