import { newId, type StudioDB } from '../storage/db'
import type { Activity, RunType } from '../storage/types'
import { ActivityFormatError, localDate, parseGpx, parseStravaCsv, parseTrackFile, trackFromFile, type ActivityInput, type ParseIssue, type ParseResult, type TrackStream } from './parse'
import { betterHeatAuto } from '../heat/auto'
import { gunzip, listZip, readZipBytes, readZipText, ZipError, type ZipEntry } from './zip'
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
  /** 0.11.21: lari (baru atau lama) yang suhunya terisi otomatis dari file */
  heatFilled: number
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
 * 0.11.21: suhu otomatis (`heatAuto`) juga diisikan ke lari yang SUDAH ada bila belum punya suhu otomatis atau
 * sumbernya lebih baik (cuaca Strava > sensor jam). Pilihan manual (`heat`) tidak pernah disentuh.
 */
export async function saveActivities(
  db: StudioDB,
  inputs: readonly ActivityInput[],
  now = Date.now(),
  streams: readonly TrackStream[] = [],
): Promise<{ added: number; duplicates: number; streamsAdded: number; heatFilled: number }> {
  return db.transaction('rw', [db.activities, db.activityStreams, db.performanceJournal], async () => {
    const existing = await db.activities.toArray()
    const keys = new Map(existing.map((a) => [a.dedupeKey, a.id]))
    const pool: Pick<Activity, 'id' | 'startTime' | 'distanceKm'>[] = [...existing]
    // lari gabungan: lari aslinya tetap dikenali (import ulang tidak memunculkannya lagi)
    for (const a of existing)
      for (const p of a.merged?.parts ?? []) {
        if (!keys.has(p.activity.dedupeKey)) keys.set(p.activity.dedupeKey, a.id)
        pool.push({ id: a.id, startTime: p.activity.startTime, distanceKm: p.activity.distanceKm })
      }
    const mergedIds = new Set(existing.filter((a) => a.merged).map((a) => a.id))
    const rows: Activity[] = []
    const idOf = new Map<string, string>()
    const byId = new Map(existing.map((a) => [a.id, a]))
    /** suhu otomatis baru per id lari yang sudah ada */
    const heatFor = new Map<string, NonNullable<Activity['heatAuto']>>()
    const offerHeat = (id: string, h: Activity['heatAuto'] | null | undefined) => {
      const cur = heatFor.get(id) ?? byId.get(id)?.heatAuto
      if (!mergedIds.has(id) && byId.has(id) && betterHeatAuto(cur, h)) heatFor.set(id, h)
    }
    let duplicates = 0
    for (const a of inputs) {
      const match = keys.get(a.dedupeKey) ?? pool.find((b) => sameRun(a, b))?.id
      if (match) {
        duplicates++
        idOf.set(a.dedupeKey, match)
        offerHeat(match, a.heatAuto)
        continue
      }
      const id = newId()
      keys.set(a.dedupeKey, id)
      idOf.set(a.dedupeKey, id)
      pool.push({ id, startTime: a.startTime, distanceKm: a.distanceKm })
      rows.push({ ...a, id, importedAt: now })
    }
    // suhu sensor dari rekaman: untuk lari baru yang belum punya suhu Strava, dan lari lama (lihat offerHeat)
    const rowById = new Map(rows.map((r) => [r.id, r]))
    let heatFilled = rows.filter((r) => r.heatAuto).length
    for (const { dedupeKey, heat } of streams) {
      const activityId = idOf.get(dedupeKey)
      if (!activityId || !heat) continue
      const row = rowById.get(activityId)
      if (row) {
        if (betterHeatAuto(row.heatAuto, heat)) {
          if (!row.heatAuto) heatFilled++
          row.heatAuto = heat
        }
      } else offerHeat(activityId, heat)
    }
    if (rows.length) {
      await db.activities.bulkAdd(rows)
      await relinkOrphanJournal(db, [...existing, ...rows])
    }
    for (const [id, heatAuto] of heatFor) await db.activities.update(id, { heatAuto })
    heatFilled += heatFor.size
    let streamsAdded = 0
    for (const { dedupeKey, stream } of streams) {
      const activityId = idOf.get(dedupeKey)
      if (!activityId || mergedIds.has(activityId) || (await db.activityStreams.get(activityId))) continue
      await db.activityStreams.add({ ...stream, activityId, importedAt: now })
      streamsAdded++
    }
    return { added: rows.length, duplicates, streamsAdded, heatFilled }
  })
}

/**
 * 0.11.27: jurnal yang menunjuk lari yang sudah tidak ada (riwayat lari dihapus lalu di-import ulang → ID baru)
 * disambungkan lagi ke lari di tanggal yang sama, HANYA bila tepat satu lari cocok (jarak juga dicek bila jurnal
 * menyimpannya; jurnal yang tertaut lari biasanya tidak). Jurnal yatim di satu tanggal yang dulu menunjuk lari
 * berbeda-beda dibiarkan: tidak bisa dipastikan mana yang mana.
 */
async function relinkOrphanJournal(db: StudioDB, runs: readonly Activity[]): Promise<void> {
  const ids = new Set(runs.map((a) => a.id))
  const orphans = (await db.performanceJournal.toArray()).filter((j) => j.activityId && !ids.has(j.activityId))
  if (!orphans.length) return
  const oldIdsOn = new Map<string, Set<string>>()
  for (const j of orphans) oldIdsOn.set(j.date, (oldIdsOn.get(j.date) ?? new Set()).add(j.activityId!))
  for (const j of orphans) {
    if (oldIdsOn.get(j.date)!.size > 1) continue
    const cands = runs.filter((a) => a.date === j.date && (j.distance === null || (a.distanceKm !== null && Math.abs(a.distanceKm - j.distance) <= 0.05 * Math.max(a.distanceKm, j.distance))))
    if (cands.length === 1) await db.performanceJournal.update(j.id, { activityId: cands[0]!.id })
  }
}

const MAX_CSV_BYTES = 64 * 1024 * 1024
const MAX_GPX_BYTES = 30 * 1024 * 1024

export interface ImportOptions {
  /** dedupeKey lari yang sudah punya rekaman — file rekamannya di ZIP tidak dibaca ulang */
  haveStream?: ReadonlySet<string>
  /** kemajuan membaca file rekaman di ZIP (done dari total) */
  onProgress?: (done: number, total: number) => void
}

const TRACK_RE = /\.(fit|tcx|gpx)(\.gz)?$/i

/** Baca satu file pilihan pengguna: ZIP arsip Strava, activities.csv, .gpx, atau (10K) .fit/.tcx (boleh .gz). */
export async function parseActivityFile(file: File, opts: ImportOptions = {}): Promise<ParseResult> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.zip')) {
    const entries = await listZip(file)
    const csv = entries.find((e) => /(^|\/)activities\.csv$/i.test(e.name))
    if (!csv) throw new ActivityFormatError('activities.csv tidak ditemukan di ZIP. Pastikan ini arsip "Download your data" dari Strava.')
    const r = parseStravaCsv(await readZipText(file, csv, MAX_CSV_BYTES))
    await readZipTracks(file, entries, csv.name, r, opts)
    return r
  }
  if (name.endsWith('.csv')) {
    if (file.size > MAX_CSV_BYTES) throw new ActivityFormatError('File CSV terlalu besar.')
    return parseStravaCsv(await file.text())
  }
  if (name.endsWith('.gpx')) {
    if (file.size > MAX_GPX_BYTES) throw new ActivityFormatError(`${file.name} terlalu besar.`)
    return parseGpx(await file.text(), file.name)
  }
  if (TRACK_RE.test(name)) {
    if (file.size > MAX_GPX_BYTES) throw new ActivityFormatError(`${file.name} terlalu besar.`)
    let bytes: Uint8Array = new Uint8Array(await file.arrayBuffer())
    if (name.endsWith('.gz')) bytes = await gunzip(bytes)
    return parseTrackFile(file.name, bytes)
  }
  throw new ActivityFormatError(`${file.name}: pilih file .zip (arsip Strava), activities.csv, .gpx, .fit, atau .tcx.`)
}

/**
 * 10K: rekaman per lari di folder activities/ arsip Strava (kolom Filename di activities.csv). Dibaca satu per satu
 * (hemat memori HP), koordinat GPS tidak disimpan. File yang gagal dicatat sebagai masalah, impor tetap jalan.
 */
async function readZipTracks(file: File, entries: readonly ZipEntry[], csvName: string, r: ParseResult, opts: ImportOptions) {
  const files = (r.files ?? []).filter((f) => TRACK_RE.test(f.path) && !opts.haveStream?.has(f.dedupeKey))
  if (!files.length) return
  // nama di CSV relatif terhadap folder activities.csv (arsip bisa berada di dalam subfolder)
  const root = csvName.replace(/activities\.csv$/i, '')
  const byName = new Map(entries.map((e) => [e.name.toLowerCase(), e]))
  r.streams ??= []
  let done = 0
  for (const f of files) {
    const entry = byName.get((root + f.path).toLowerCase()) ?? byName.get(f.path.toLowerCase())
    // file yang tidak ada di arsip (Strava kadang tidak menyertakannya) dilewati diam-diam — lari tetap punya ringkasan CSV
    if (!entry) {
      opts.onProgress?.(++done, files.length)
      continue
    }
    try {
      let bytes = await readZipBytes(file, entry, MAX_GPX_BYTES)
      if (/\.gz$/i.test(entry.name)) bytes = await gunzip(bytes)
      const track = trackFromFile(entry.name, bytes)
      if (track) r.streams.push({ dedupeKey: f.dedupeKey, stream: track.stream, heat: track.heat })
      else r.issues.push({ where: f.path, reason: 'rekaman tanpa titik berwaktu' })
    } catch (e) {
      r.issues.push({ where: f.path, reason: e instanceof Error ? e.message : String(e) })
    }
    opts.onProgress?.(++done, files.length)
  }
}

export async function importActivityFiles(db: StudioDB, files: readonly File[], onProgress?: ImportOptions['onProgress']): Promise<ImportReport> {
  const report: ImportReport = { files: files.length, added: 0, duplicates: 0, nonRun: 0, issues: [], distanceUnitAssumed: false, streamsAdded: 0, crossAdded: 0, heatFilled: 0 }
  const all: ActivityInput[] = []
  const cross: CrossInput[] = []
  const streams: TrackStream[] = []
  // lari yang sudah punya rekaman: file rekamannya di arsip tidak perlu dibaca ulang (impor ulang ZIP yang sama cepat)
  const withStream = new Set((await db.activityStreams.toCollection().primaryKeys()) as string[])
  const haveStream = new Set((await db.activities.toArray()).filter((a) => withStream.has(a.id)).map((a) => a.dedupeKey))
  for (const f of files) {
    try {
      const r = await parseActivityFile(f, { haveStream, onProgress })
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
  report.heatFilled = saved.heatFilled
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
/**
 * 11J: hitung ulang tanggal lari dari jam mulainya di zona aplikasi. Lari yang dulu tersimpan dengan zona
 * HP yang salah (mis. lari 06:03 WIB tercatat tanggal kemarin) pindah ke tanggal yang benar.
 * Hanya mengubah `date`; mengembalikan jumlah lari yang dipindah.
 */
export async function realignActivityDates(db: StudioDB): Promise<number> {
  // 15D: cek dulu tanpa mengunci tabel (satu baca sekaligus, bukan modify per baris yang menahan semua kartu saat aplikasi dibuka);
  // tulis hanya lari yang tanggalnya memang salah.
  const wrong = (await db.activities.toArray()).filter((a) => Number.isFinite(a.startTime) && localDate(a.startTime) !== a.date)
  if (!wrong.length) return 0
  let moved = 0
  await db.transaction('rw', db.activities, async () => {
    for (const w of wrong) {
      const a = await db.activities.get(w.id)
      if (!a || !Number.isFinite(a.startTime)) continue
      const d = localDate(a.startTime)
      if (d === a.date) continue
      await db.activities.put({ ...a, date: d })
      moved++
    }
  })
  return moved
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
