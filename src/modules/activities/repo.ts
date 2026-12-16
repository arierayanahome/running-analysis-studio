import { newId, type StudioDB } from '../storage/db'
import type { Activity } from '../storage/types'
import { ActivityFormatError, parseGpx, parseStravaCsv, type ActivityInput, type ParseIssue, type ParseResult } from './parse'
import { listZip, readZipText, ZipError } from './zip'

export interface ImportReport {
  files: number
  added: number
  /** Sudah ada (kunci sama atau lari yang sama dari sumber lain). */
  duplicates: number
  nonRun: number
  issues: ParseIssue[]
  distanceUnitAssumed: boolean
}

/** Lari yang sama dari sumber berbeda (mis. GPX Zepp & Strava): mulai ≤ 2 menit & jarak selisih ≤ 5 %. */
export function sameRun(a: Pick<Activity, 'startTime' | 'distanceKm'>, b: Pick<Activity, 'startTime' | 'distanceKm'>): boolean {
  if (Math.abs(a.startTime - b.startTime) > 120_000) return false
  if (a.distanceKm === null || b.distanceKm === null) return a.distanceKm === b.distanceKm
  return Math.abs(a.distanceKm - b.distanceKm) <= 0.05 * Math.max(a.distanceKm, b.distanceKm)
}

/** Simpan hasil parse; duplikat dilewati, tidak menimpa. Satu transaksi. */
export async function saveActivities(db: StudioDB, inputs: readonly ActivityInput[], now = Date.now()): Promise<{ added: number; duplicates: number }> {
  return db.transaction('rw', db.activities, async () => {
    const existing = await db.activities.toArray()
    const keys = new Set(existing.map((a) => a.dedupeKey))
    const pool: Pick<Activity, 'startTime' | 'distanceKm'>[] = [...existing]
    const rows: Activity[] = []
    let duplicates = 0
    for (const a of inputs) {
      if (keys.has(a.dedupeKey) || pool.some((b) => sameRun(a, b))) {
        duplicates++
        continue
      }
      keys.add(a.dedupeKey)
      pool.push(a)
      rows.push({ ...a, id: newId(), importedAt: now })
    }
    if (rows.length) await db.activities.bulkAdd(rows)
    return { added: rows.length, duplicates }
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
  const report: ImportReport = { files: files.length, added: 0, duplicates: 0, nonRun: 0, issues: [], distanceUnitAssumed: false }
  const all: ActivityInput[] = []
  for (const f of files) {
    try {
      const r = await parseActivityFile(f)
      all.push(...r.activities)
      report.nonRun += r.nonRun
      report.issues.push(...r.issues)
      report.distanceUnitAssumed ||= r.distanceUnitAssumed
    } catch (e) {
      if (e instanceof ActivityFormatError || e instanceof ZipError) report.issues.push({ where: f.name, reason: e.message })
      else report.issues.push({ where: f.name, reason: `gagal dibaca: ${e instanceof Error ? e.message : String(e)}` })
    }
  }
  const saved = await saveActivities(db, all)
  report.added = saved.added
  report.duplicates = saved.duplicates
  return report
}

export function listActivities(db: StudioDB): Promise<Activity[]> {
  return db.activities.orderBy('startTime').reverse().toArray()
}
export async function deleteActivity(db: StudioDB, id: string): Promise<void> {
  await db.activities.delete(id)
}
export async function clearActivities(db: StudioDB): Promise<void> {
  await db.activities.clear()
}

/** Pace rata-rata (detik/km) dari waktu bergerak (atau total bila tak ada). */
export function activityPace(a: Pick<Activity, 'distanceKm' | 'movingSec' | 'elapsedSec'>): number | null {
  const t = a.movingSec ?? a.elapsedSec
  return a.distanceKm && t ? t / a.distanceKm : null
}
