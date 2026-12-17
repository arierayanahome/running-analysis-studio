import { newId, type StudioDB } from '../storage/db'
import type { Activity, ActivityStream, RunType } from '../storage/types'
import { ActivityFormatError, parseGpx, parseStravaCsv, type ActivityInput, type ParseIssue, type ParseResult } from './parse'
import { listZip, readZipText, ZipError } from './zip'
import { saveCrossInputs, type CrossInput } from '../cross/cross'

export interface ImportReport {
  files: number
  added: number
  /** Sudah ada (kunci sama atau lari yang sama dari sumber lain). */
  duplicates: number
  nonRun: number
  issues: ParseIssue[]
  distanceUnitAssumed: boolean
  /** Rekaman detail (GPX) yang baru ditautkan ke lari */
  streamsAdded: number
  /** Olahraga lain (badminton) yang baru disimpan untuk kalender */
  crossAdded: number
}

/** Lari yang sama dari sumber berbeda (mis. GPX Zepp & Strava): mulai ≤ 2 menit & jarak selisih ≤ 5 %. */
export function sameRun(a: Pick<Activity, 'startTime' | 'distanceKm'>, b: Pick<Activity, 'startTime' | 'distanceKm'>): boolean {
  if (Math.abs(a.startTime - b.startTime) > 120_000) return false
  if (a.distanceKm === null || b.distanceKm === null) return a.distanceKm === b.distanceKm
  return Math.abs(a.distanceKm - b.distanceKm) <= 0.05 * Math.max(a.distanceKm, b.distanceKm)
}

/**
 * Simpan hasil parse; duplikat dilewati, tidak menimpa. Satu transaksi.
 * Rekaman detail (GPX) ditautkan ke lari baru ATAU ke lari yang sama yang sudah ada (mis. dari arsip Strava),
 * kecuali lari itu sudah punya rekaman.
 */
export async function saveActivities(
  db: StudioDB,
  inputs: readonly ActivityInput[],
  now = Date.now(),
  streams: readonly { dedupeKey: string; stream: ActivityStream }[] = [],
): Promise<{ added: number; duplicates: number; streamsAdded: number }> {
  return db.transaction('rw', [db.activities, db.activityStreams], async () => {
    const existing = await db.activities.toArray()
    const keys = new Map(existing.map((a) => [a.dedupeKey, a.id]))
    const pool: Pick<Activity, 'id' | 'startTime' | 'distanceKm'>[] = [...existing]
    const rows: Activity[] = []
    const idOf = new Map<string, string>()
    let duplicates = 0
    for (const a of inputs) {
      const match = keys.get(a.dedupeKey) ?? pool.find((b) => sameRun(a, b))?.id
      if (match) {
        duplicates++
        idOf.set(a.dedupeKey, match)
        continue
      }
      const id = newId()
      keys.set(a.dedupeKey, id)
      idOf.set(a.dedupeKey, id)
      pool.push({ id, startTime: a.startTime, distanceKm: a.distanceKm })
      rows.push({ ...a, id, importedAt: now })
    }
    if (rows.length) await db.activities.bulkAdd(rows)
    let streamsAdded = 0
    for (const { dedupeKey, stream } of streams) {
      const activityId = idOf.get(dedupeKey)
      if (!activityId || (await db.activityStreams.get(activityId))) continue
      await db.activityStreams.add({ ...stream, activityId, importedAt: now })
      streamsAdded++
    }
    return { added: rows.length, duplicates, streamsAdded }
  })
}

const MAX_CSV_BYTES = 64 * 1024 * 1024
const MAX_GPX_BYTES = 30 * 1024 * 1024

/** Baca satu file pilihan pengguna: ZIP arsip Strava, activities.csv, atau .gpx. */
export async function parseActivityFile(file: File): Promise<ParseResult> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.zip')) {
    const entries = await listZip(file)
    const csv = entries.find((e) => /(^|\/)activities\.csv$/i.test(e.name))
    if (!csv) throw new ActivityFormatError('activities.csv tidak ditemukan di ZIP. Pastikan ini arsip "Download your data" dari Strava.')
    return parseStravaCsv(await readZipText(file, csv, MAX_CSV_BYTES))
  }
  if (name.endsWith('.csv')) {
    if (file.size > MAX_CSV_BYTES) throw new ActivityFormatError('File CSV terlalu besar.')
    return parseStravaCsv(await file.text())
  }
  if (name.endsWith('.gpx')) {
    if (file.size > MAX_GPX_BYTES) throw new ActivityFormatError(`${file.name} terlalu besar.`)
    return parseGpx(await file.text(), file.name)
  }
  if (name.endsWith('.fit') || name.endsWith('.fit.gz') || name.endsWith('.tcx')) throw new ActivityFormatError(`${file.name}: format FIT/TCX belum didukung — pakai GPX atau arsip Strava.`)
  throw new ActivityFormatError(`${file.name}: pilih file .zip (arsip Strava), activities.csv, atau .gpx.`)
}

export async function importActivityFiles(db: StudioDB, files: readonly File[]): Promise<ImportReport> {
  const report: ImportReport = { files: files.length, added: 0, duplicates: 0, nonRun: 0, issues: [], distanceUnitAssumed: false, streamsAdded: 0, crossAdded: 0 }
  const all: ActivityInput[] = []
  const cross: CrossInput[] = []
  const streams: { dedupeKey: string; stream: ActivityStream }[] = []
  for (const f of files) {
    try {
      const r = await parseActivityFile(f)
      all.push(...r.activities)
      streams.push(...(r.streams ?? []))
      cross.push(...(r.cross ?? []))
      report.nonRun += r.nonRun
      report.issues.push(...r.issues)
      report.distanceUnitAssumed ||= r.distanceUnitAssumed
    } catch (e) {
      if (e instanceof ActivityFormatError || e instanceof ZipError) report.issues.push({ where: f.name, reason: e.message })
      else report.issues.push({ where: f.name, reason: `gagal dibaca: ${e instanceof Error ? e.message : String(e)}` })
    }
  }
  const saved = await saveActivities(db, all, Date.now(), streams)
  report.added = saved.added
  report.duplicates = saved.duplicates
  report.streamsAdded = saved.streamsAdded
  if (cross.length) report.crossAdded = (await saveCrossInputs(db, cross)).added
  return report
}

/** Simpan jenis lari yang dikonfirmasi pengguna; null = hapus konfirmasi (kembali ke saran). */
export async function setRunType(db: StudioDB, id: string, type: RunType | null, now: number): Promise<void> {
  const a = await db.activities.get(id)
  if (!a) return
  const next: Activity = { ...a }
  if (type) next.runType = { type, confirmedAt: now }
  else delete next.runType
  await db.activities.put(next)
}

export function listActivities(db: StudioDB): Promise<Activity[]> {
  return db.activities.orderBy('startTime').reverse().toArray()
}
export async function deleteActivity(db: StudioDB, id: string): Promise<void> {
  await db.transaction('rw', [db.activities, db.activityStreams], async () => {
    await db.activities.delete(id)
    await db.activityStreams.delete(id)
  })
}
export async function clearActivities(db: StudioDB): Promise<void> {
  await db.transaction('rw', [db.activities, db.activityStreams], async () => {
    await db.activities.clear()
    await db.activityStreams.clear()
  })
}

/** Pace rata-rata (detik/km) dari waktu bergerak (atau total bila tak ada). */
export function activityPace(a: Pick<Activity, 'distanceKm' | 'movingSec' | 'elapsedSec'>): number | null {
  const t = a.movingSec ?? a.elapsedSec
  return a.distanceKm && t ? t / a.distanceKm : null
}
