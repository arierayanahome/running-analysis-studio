/**
 * "Cek lari baru": GPX/CSV tidak memuat RPE, sepatu, atau rasa badan. Setelah lari baru di-import, aplikasi
 * menanyakannya sekali (bisa dilewati). Jawaban disimpan ke tempat yang sudah ada: jenis lari & sepatu di
 * aktivitas, RPE/kondisi/catatan di Jurnal (terhubung lewat activityId). `checkedAt` menandai sudah dijawab/dilewati.
 */
import type { RunHeat } from '../heat/heat'
import { PAIN_LABEL } from '../checkin/checkin'
import { newId, type StudioDB } from '../storage/db'
import type { Activity, PainArea, PerformanceJournalEntry, RunType } from '../storage/types'

/** Hanya lari yang di-import ≤ 3 hari lalu dan bertanggal ≤ 3 hari lalu — riwayat lama tidak ditanyakan. */
export const RUN_CHECK_DAYS = 3

/** Pilihan jenis lari di popup (urutan dari yang paling sering). */
export const CHECK_TYPES: readonly RunType[] = ['recovery', 'easy', 'moderate', 'long', 'progression', 'tempo', 'fartlek', 'interval', 'run-walk', 'other']

export const RPE_HINT: Record<number, string> = {
  1: 'Sangat ringan — seperti jalan santai',
  2: 'Ringan sekali',
  3: 'Santai — bisa ngobrol lancar',
  4: 'Ringan — napas mulai terasa',
  5: 'Sedang — masih bisa kalimat pendek',
  6: 'Agak berat',
  7: 'Berat — napas berat, fokus',
  8: 'Sangat berat — cuma bisa beberapa kata',
  9: 'Hampir maksimal',
  10: 'Maksimal — tidak bisa lebih lagi',
}

export type Feel = 'fresh' | 'normal' | 'tired' | 'pain'
export const FEELS: readonly Feel[] = ['fresh', 'normal', 'tired', 'pain']
export const FEEL_LABEL: Record<Feel, string> = { fresh: 'Segar', normal: 'Biasa', tired: 'Capek', pain: 'Ada nyeri' }
/** Area nyeri yang ditawarkan (singkat, mengikuti label check-in). */
export const CHECK_PAIN_AREAS: readonly PainArea[] = ['calf', 'knee', 'shin', 'foot', 'achilles', 'hamstring', 'quad', 'hip', 'lower-back', 'other']

export interface RunCheckAnswers {
  type: RunType | null
  rpe: number | null
  /** undefined = otomatis (sepatu default), null = tanpa sepatu tercatat */
  shoeId: string | null | undefined
  feel: Feel | null
  pain: PainArea[]
  notes: string
  /** 0.11.7: suhu saat lari — undefined = tidak diubah, null = dikosongkan */
  heat?: RunHeat | null
}

/** Teks kondisi tubuh untuk Jurnal, mis. "Ada nyeri: Betis, Lutut". */
export function conditionText(feel: Feel | null, pain: readonly PainArea[]): string {
  if (!feel) return ''
  if (feel !== 'pain' || !pain.length) return FEEL_LABEL[feel]
  return `${FEEL_LABEL.pain}: ${pain.map((p) => PAIN_LABEL[p]).join(', ')}`
}

/** Kebalikan conditionText untuk mengisi ulang popup (teks bebas lain → tanpa pilihan). */
export function parseCondition(text: string): { feel: Feel | null; pain: PainArea[] } {
  const t = text.trim()
  const feel = FEELS.find((f) => t === FEEL_LABEL[f] || (f === 'pain' && t.startsWith(FEEL_LABEL.pain)))
  if (!feel) return { feel: null, pain: [] }
  if (feel !== 'pain') return { feel, pain: [] }
  const names = t.slice(FEEL_LABEL.pain.length).replace(/^:\s*/, '').split(',').map((s) => s.trim())
  return { feel, pain: CHECK_PAIN_AREAS.filter((a) => names.includes(PAIN_LABEL[a])) }
}

export const validRpe = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 10

const dayMs = 86_400_000
const minusDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) - n * dayMs).toISOString().slice(0, 10)

/**
 * Lari yang perlu ditanyakan, terlama dulu: dari file GPX (riwayat CSV Strava tidak ditanyakan), belum dicek, baru di-import, bertanggal baru, belum punya catatan Jurnal,
 * dan bukan lari lomba yang ditangani popup lomba.
 */
export function pendingRunChecks(activities: readonly Activity[], o: { journalIds: ReadonlySet<string>; raceIds: ReadonlySet<string>; now: number; today: string }): Activity[] {
  const from = minusDays(o.today, RUN_CHECK_DAYS)
  return activities
    .filter((a) => a.source === 'gpx' && a.checkedAt === undefined && a.importedAt >= o.now - RUN_CHECK_DAYS * dayMs && a.date >= from && a.date <= o.today && !o.journalIds.has(a.id) && !o.raceIds.has(a.id))
    .sort((a, b) => a.startTime - b.startTime)
}

/** Simpan jawaban: jenis lari & sepatu ke aktivitas, RPE/kondisi/catatan ke Jurnal (diperbarui bila sudah ada). */
export async function saveRunCheck(db: StudioDB, activityId: string, ans: RunCheckAnswers, now = Date.now()): Promise<void> {
  await db.transaction('rw', db.activities, db.performanceJournal, async () => {
    const a = await db.activities.get(activityId)
    if (!a) return
    const next: Activity = { ...a, checkedAt: now }
    if (ans.type) next.runType = { type: ans.type, confirmedAt: now }
    if (ans.shoeId === undefined) delete next.shoeId
    else next.shoeId = ans.shoeId
    // 0.11.7: suhu saat lari (undefined di jawaban = tidak diubah, null = dikosongkan)
    if (ans.heat === null) delete next.heat
    else if (ans.heat !== undefined) next.heat = ans.heat
    await db.activities.put(next)
    const condition = conditionText(ans.feel, ans.pain)
    const notes = ans.notes.trim().slice(0, 1000)
    const rpe = validRpe(ans.rpe) ? ans.rpe : null
    const cur = await db.performanceJournal.filter((e) => e.activityId === activityId).first()
    if (rpe === null && !condition && !notes) {
      if (cur) await db.performanceJournal.put({ ...cur, rpe: null, bodyCondition: '', notes: '' })
      return
    }
    const row: PerformanceJournalEntry = cur
      ? { ...cur, rpe, bodyCondition: condition, notes }
      : { id: newId(), sessionId: null, date: a.date, distance: null, averagePace: null, averageHeartRate: null, maxHeartRate: null, cadence: null, rpe, bodyCondition: condition, notes, activityId }
    await db.performanceJournal.put(row)
  })
}

/** "Lewati, isi nanti": tidak ditanyakan lagi lewat popup (tetap bisa diisi di detail lari). */
export async function skipRunCheck(db: StudioDB, activityId: string, now = Date.now()): Promise<void> {
  await db.activities.update(activityId, { checkedAt: now })
}
