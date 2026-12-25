/**
 * Paket L: rekor pribadi 1K/2K/5K/7K/10K sepanjang waktu, dari latihan & lomba.
 * Sumber (urutan kejujuran): waktu resmi lomba (isian) → waktu satu lari penuh yang jaraknya pas (D…D+4%)
 * → segmen tercepat di dalam lari yang lebih panjang (rekaman GPX, waktu bergerak). Trail run tidak dihitung.
 * Jarak tanpa data → null (UI menulis "—"), tidak ada angka karangan.
 */
import type { BestEffort } from '../streams/analyze'
import type { Activity } from '../storage/types'

export const PR_DISTANCES = [1, 2, 5, 7, 10] as const
export type PrDistance = (typeof PR_DISTANCES)[number]
/** Rekor bertanda "baru" bila memecahkan rekor sebelumnya ≤ sekian hari lalu (rekor pertama tidak ditandai). */
export const PR_NEW_DAYS = 14
/** Lari penuh dihitung untuk jarak D bila jaraknya D … D × (1 + ini). */
export const PR_FULL_TOL = 0.04

export type PrKind = 'official' | 'full' | 'segment'
export interface PrEntry {
  km: PrDistance
  timeSec: number
  paceSec: number
  date: string
  activityId: string
  name: string
  kind: PrKind
  /** dari lomba (jenis lari "lomba" atau lari lomba di Jadwal) */
  race: boolean
}
export interface PersonalRecord extends PrEntry {
  /** rekor sebelumnya (tanggal lebih awal) — untuk "lebih cepat X" */
  prev: PrEntry | null
  isNew: boolean
}

export interface RecordsInput {
  activities: readonly Activity[]
  /** segmen tercepat per lari (dari analyzeStream) */
  bests: ReadonlyMap<string, readonly BestEffort[]>
  /** waktu resmi per lari lomba (detik) + jarak lombanya (km) */
  official: ReadonlyMap<string, { sec: number; km: number }>
  /** id lari yang merupakan lari lomba Jadwal (selain yang bertanda runType 'race') */
  raceIds: ReadonlySet<string>
  today: string
}

const MIN_PACE = 150

/** Semua kandidat per jarak (satu kandidat terbaik per lari). */
export function prCandidates(input: RecordsInput, km: PrDistance): PrEntry[] {
  const out: PrEntry[] = []
  for (const a of input.activities) {
    if (a.sport === 'trail-run' || a.date > input.today) continue
    const race = a.runType?.type === 'race' || input.raceIds.has(a.id)
    const base = { km, date: a.date, activityId: a.id, name: a.name, race }
    const cands: { timeSec: number; kind: PrKind }[] = []
    const off = input.official.get(a.id)
    if (off && Math.abs(off.km - km) <= km * 0.05) cands.push({ timeSec: off.sec, kind: 'official' })
    else {
      const t = race ? (a.elapsedSec ?? a.movingSec) : a.movingSec
      if (a.distanceKm && t && a.distanceKm >= km - 0.005 && a.distanceKm <= km * (1 + PR_FULL_TOL)) cands.push({ timeSec: t, kind: 'full' })
      const seg = input.bests.get(a.id)?.find((b) => b.distM === km * 1000)
      if (seg) cands.push({ timeSec: seg.timeSec, kind: 'segment' })
    }
    const best = cands.filter((c) => c.timeSec / km >= MIN_PACE).sort((x, y) => x.timeSec - y.timeSec)[0]
    if (best) out.push({ ...base, timeSec: Math.round(best.timeSec), paceSec: Math.round(best.timeSec / km), kind: best.kind })
  }
  return out
}

export function personalRecords(input: RecordsInput): Record<PrDistance, PersonalRecord | null> {
  const from = new Date(Date.parse(`${input.today}T00:00:00Z`) - PR_NEW_DAYS * 86_400_000).toISOString().slice(0, 10)
  const out = {} as Record<PrDistance, PersonalRecord | null>
  for (const km of PR_DISTANCES) {
    const c = prCandidates(input, km).sort((a, b) => a.timeSec - b.timeSec || a.date.localeCompare(b.date))
    const top = c[0]
    if (!top) {
      out[km] = null
      continue
    }
    const prev = c.filter((x) => x.date < top.date)[0] ?? null
    out[km] = { ...top, prev, isNew: !!prev && top.date >= from }
  }
  return out
}

/** Rekor yang dipecahkan oleh satu lari (untuk evaluasi lomba / lari terbaru). */
export function recordsBy(records: Record<PrDistance, PersonalRecord | null>, activityId: string): PersonalRecord[] {
  return PR_DISTANCES.map((k) => records[k]).filter((r): r is PersonalRecord => !!r && r.activityId === activityId)
}
