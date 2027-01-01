import { activityPace } from '../activities/repo'
import type { Activity, PerformanceJournalEntry } from '../storage/types'

/** 0.11.38: angka lari untuk satu catatan — dari lari yang ditautkan (isian manualnya memang dikosongkan), selain itu dari isian manual. */
export function journalNumbers(e: PerformanceJournalEntry, run: Activity | null): { pace: number | null; hr: number | null; distance: number | null } {
  if (run) return { pace: activityPace(run), hr: run.avgHr, distance: run.distanceKm }
  return { pace: e.averagePace, hr: e.averageHeartRate, distance: e.distance }
}
