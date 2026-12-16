/**
 * Export / Import JSON (spesifikasi §10 & Phase 5).
 *
 * - Video TIDAK PERNAH ikut: hanya sesi, metrik, jurnal, riwayat lari hasil import, dan (opsional) landmark.
 * - Setelan perangkat (tampilan overlay, model AI) tidak diekspor.
 * - Import menggabungkan berdasarkan UUID: baris yang sudah ada dilewati (tidak ditimpa).
 * - Seluruh import dalam satu transaksi: gagal = tidak ada yang berubah.
 */
import type { StudioDB } from '../storage/db'
import type { Activity, AnalysisResult, LandmarkFrame, PerformanceJournalEntry, Session, StrengthSession } from '../storage/types'

export const BACKUP_APP = 'running-analysis-studio'
export const BACKUP_FORMAT = 1

/** Landmark di JSON: array angka (NaN → null, dibulatkan 5 desimal). */
export type LandmarkJson = Omit<LandmarkFrame, 'landmarkData'> & { landmarkData: (number | null)[] }

export interface BackupFile {
  app: typeof BACKUP_APP
  format: number
  /** Versi skema IndexedDB saat ekspor. */
  dbVersion: number
  exportedAt: string
  includesLandmarks: boolean
  counts: Record<BackupTable, number>
  data: {
    sessions: Session[]
    analysisResults: AnalysisResult[]
    performanceJournal: PerformanceJournalEntry[]
    /** Phase 7 (opsional: cadangan lama tidak punya). */
    activities?: Activity[]
    strengthSessions?: StrengthSession[]
    landmarks?: LandmarkJson[]
  }
}

export type BackupTable = 'sessions' | 'analysisResults' | 'performanceJournal' | 'activities' | 'strengthSessions' | 'landmarks'
export const TABLES: BackupTable[] = ['sessions', 'analysisResults', 'performanceJournal', 'activities', 'strengthSessions', 'landmarks']
export const TABLE_LABEL: Record<BackupTable, string> = {
  sessions: 'Sesi',
  analysisResults: 'Metrik',
  performanceJournal: 'Jurnal',
  activities: 'Riwayat lari',
  strengthSessions: 'Sesi strength',
  landmarks: 'Frame landmark',
}

const round = (v: number) => (Number.isFinite(v) ? Math.round(v * 1e5) / 1e5 : null)

export async function buildBackup(db: StudioDB, opts: { landmarks: boolean }): Promise<BackupFile> {
  return db.transaction('r', [db.sessions, db.analysisResults, db.performanceJournal, db.activities, db.strengthSessions, db.landmarks], async () => {
    const [sessions, analysisResults, performanceJournal, activities, strengthSessions] = await Promise.all([
      db.sessions.toArray(),
      db.analysisResults.toArray(),
      db.performanceJournal.toArray(),
      db.activities.toArray(),
      db.strengthSessions.toArray(),
    ])
    const landmarks = opts.landmarks
      ? (await db.landmarks.toArray()).map((l) => ({ ...l, landmarkData: Array.from(l.landmarkData, round) }))
      : undefined
    return {
      app: BACKUP_APP,
      format: BACKUP_FORMAT,
      dbVersion: db.verno,
      exportedAt: new Date().toISOString(),
      includesLandmarks: opts.landmarks,
      counts: { sessions: sessions.length, analysisResults: analysisResults.length, performanceJournal: performanceJournal.length, activities: activities.length, strengthSessions: strengthSessions.length, landmarks: landmarks?.length ?? 0 },
      data: { sessions, analysisResults, performanceJournal, activities, strengthSessions, ...(landmarks ? { landmarks } : {}) },
    }
  })
}

export function backupFileName(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `road-to-40-backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`
}

// ---------- Validasi ----------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown) => typeof v === 'string' && v.length > 0 && v.length <= 2000
const numOrNull = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v))
const UUIDISH = /^[0-9a-zA-Z-]{8,64}$/
const id = (v: unknown) => typeof v === 'string' && UUIDISH.test(v)
const date = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const oneOf = <T extends string>(v: unknown, xs: readonly T[]): v is T => typeof v === 'string' && (xs as readonly string[]).includes(v)
const ANGLES = ['side-left', 'side-right', 'front', 'rear', 'unknown'] as const
const STATUSES = ['draft', 'processing', 'pose-ready', 'completed', 'cancelled', 'failed'] as const
const LEVELS = ['high', 'medium', 'low', 'insufficient'] as const
const CATEGORIES = ['posture', 'lower-body', 'upper-body', 'gait', 'running-metrics', 'symmetry'] as const
const KINDS = ['pose', 'no-pose', 'duplicate', 'unread'] as const

export function validSession(v: unknown): v is Session {
  return (
    isObj(v) &&
    id(v.id) &&
    date(v.date) &&
    typeof v.videoName === 'string' &&
    numOrNull(v.videoDuration) &&
    numOrNull(v.videoWidth) &&
    numOrNull(v.videoHeight) &&
    numOrNull(v.sourceFps) &&
    oneOf(v.cameraAngle, ANGLES) &&
    oneOf(v.analysisStatus, STATUSES) &&
    typeof v.createdAt === 'number' &&
    // video tidak boleh ada di backup
    !('video' in v) &&
    !('blob' in v)
  )
}
export function validResult(v: unknown): v is AnalysisResult {
  return isObj(v) && id(v.id) && id(v.sessionId) && oneOf(v.category, CATEGORIES) && str(v.metricName) && numOrNull(v.value) && typeof v.unit === 'string' && oneOf(v.confidence, LEVELS)
}
export function validJournal(v: unknown): v is PerformanceJournalEntry {
  return (
    isObj(v) &&
    id(v.id) &&
    (v.sessionId === null || id(v.sessionId)) &&
    date(v.date) &&
    ['distance', 'averagePace', 'averageHeartRate', 'maxHeartRate', 'cadence', 'rpe'].every((k) => numOrNull(v[k])) &&
    typeof v.bodyCondition === 'string' &&
    typeof v.notes === 'string'
  )
}
const SPORTS = ['run', 'trail-run', 'virtual-run'] as const
const SOURCES = ['strava', 'gpx'] as const
export function validActivity(v: unknown): v is Activity {
  return (
    isObj(v) &&
    id(v.id) &&
    oneOf(v.source, SOURCES) &&
    str(v.dedupeKey) &&
    typeof v.name === 'string' &&
    oneOf(v.sport, SPORTS) &&
    typeof v.sportRaw === 'string' &&
    typeof v.startTime === 'number' &&
    date(v.date) &&
    ['distanceKm', 'movingSec', 'elapsedSec', 'elevationGainM', 'avgHr', 'maxHr'].every((k) => numOrNull(v[k])) &&
    typeof v.importedAt === 'number'
  )
}
const validSet = (x: unknown) =>
  isObj(x) && (x.side === null || x.side === 'L' || x.side === 'R') && ['reps', 'seconds', 'weightKg'].every((k) => numOrNull(x[k])) && typeof x.done === 'boolean'
export function validStrength(v: unknown): v is StrengthSession {
  return (
    isObj(v) &&
    id(v.id) &&
    date(v.date) &&
    typeof v.startedAt === 'number' &&
    numOrNull(v.finishedAt) &&
    (v.templateId === null || typeof v.templateId === 'string') &&
    typeof v.name === 'string' &&
    numOrNull(v.rpe) &&
    typeof v.notes === 'string' &&
    Array.isArray(v.entries) &&
    v.entries.length <= 50 &&
    v.entries.every(
      (e) =>
        isObj(e) &&
        typeof e.exerciseId === 'string' &&
        isObj(e.target) &&
        Array.isArray(e.sets) &&
        e.sets.length <= 60 &&
        e.sets.every(validSet),
    )
  )
}
export function validLandmark(v: unknown): v is LandmarkJson {
  return (
    isObj(v) &&
    id(v.id) &&
    id(v.sessionId) &&
    typeof v.timestamp === 'number' &&
    typeof v.frameIndex === 'number' &&
    Array.isArray(v.landmarkData) &&
    v.landmarkData.length <= 33 * 5 &&
    v.landmarkData.every(numOrNull) &&
    oneOf(v.kind, KINDS) &&
    oneOf(v.confidence, LEVELS)
  )
}

export class BackupError extends Error {}

const zero = (): Record<BackupTable, number> => ({ sessions: 0, analysisResults: 0, performanceJournal: 0, activities: 0, strengthSessions: 0, landmarks: 0 })

/** Periksa struktur file. Baris yang tidak valid dihitung & dilewati, bukan menggagalkan seluruh file. */
export function parseBackup(text: string): { file: BackupFile; invalid: Record<BackupTable, number> } {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new BackupError('File bukan JSON yang valid.')
  }
  if (!isObj(raw) || raw.app !== BACKUP_APP) throw new BackupError('Bukan file cadangan Running Analysis Studio.')
  if (typeof raw.format !== 'number' || raw.format > BACKUP_FORMAT) throw new BackupError('Format cadangan lebih baru dari aplikasi ini. Perbarui aplikasi dulu.')
  if (!isObj(raw.data)) throw new BackupError('Isi cadangan tidak lengkap.')
  const d = raw.data
  const invalid: Record<BackupTable, number> = zero()
  const take = <T>(table: BackupTable, arr: unknown, ok: (v: unknown) => v is T): T[] => {
    if (arr === undefined) return []
    if (!Array.isArray(arr)) throw new BackupError(`Bagian ${TABLE_LABEL[table]} rusak.`)
    const out: T[] = []
    for (const v of arr) {
      if (ok(v)) out.push(v)
      else invalid[table]++
    }
    return out
  }
  const sessions = take('sessions', d.sessions, validSession)
  const file: BackupFile = {
    app: BACKUP_APP,
    format: raw.format,
    dbVersion: typeof raw.dbVersion === 'number' ? raw.dbVersion : 0,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
    includesLandmarks: Array.isArray(d.landmarks),
    counts: zero(),
    data: {
      sessions,
      analysisResults: take('analysisResults', d.analysisResults, validResult),
      performanceJournal: take('performanceJournal', d.performanceJournal, validJournal),
      activities: take('activities', d.activities, validActivity),
      strengthSessions: take('strengthSessions', d.strengthSessions, validStrength),
      landmarks: take('landmarks', d.landmarks, validLandmark),
    },
  }
  file.counts = {
    sessions: file.data.sessions.length,
    analysisResults: file.data.analysisResults.length,
    performanceJournal: file.data.performanceJournal.length,
    activities: file.data.activities?.length ?? 0,
    strengthSessions: file.data.strengthSessions?.length ?? 0,
    landmarks: file.data.landmarks?.length ?? 0,
  }
  return { file, invalid }
}

export interface ImportReport {
  added: Record<BackupTable, number>
  skipped: Record<BackupTable, number>
  invalid: Record<BackupTable, number>
}


/** Gabungkan berdasarkan UUID; yang sudah ada dilewati. Satu transaksi. */
export async function importBackup(db: StudioDB, text: string): Promise<ImportReport> {
  const { file, invalid } = parseBackup(text)
  const added = zero()
  const skipped = zero()
  await db.transaction('rw', [db.sessions, db.analysisResults, db.performanceJournal, db.activities, db.strengthSessions, db.landmarks], async () => {
    const newRows = async <T extends { id: string }>(table: BackupTable, rows: T[], store: { bulkGet(keys: string[]): Promise<(unknown | undefined)[]> }) => {
      const existing = await store.bulkGet(rows.map((r) => r.id))
      const fresh = rows.filter((_, i) => existing[i] === undefined)
      skipped[table] += rows.length - fresh.length
      return fresh
    }
    const sessions = await newRows('sessions', file.data.sessions, db.sessions)
    await db.sessions.bulkAdd(sessions.map((s) => ({ ...s, dataVersion: s.dataVersion ?? 1 })))
    added.sessions = sessions.length

    // Metrik & landmark harus punya sesi (di perangkat setelah langkah di atas).
    const known = async (sid: string[]) => {
      const uniq = [...new Set(sid)]
      const got = await db.sessions.bulkGet(uniq)
      return new Set(uniq.filter((_, i) => got[i] !== undefined))
    }
    const results = await newRows('analysisResults', file.data.analysisResults, db.analysisResults)
    const okR = await known(results.map((r) => r.sessionId))
    const resultsOk = results.filter((r) => okR.has(r.sessionId))
    invalid.analysisResults += results.length - resultsOk.length
    await db.analysisResults.bulkAdd(resultsOk)
    added.analysisResults = resultsOk.length

    const journal = await newRows('performanceJournal', file.data.performanceJournal, db.performanceJournal)
    const okJ = await known(journal.flatMap((j) => (j.sessionId ? [j.sessionId] : [])))
    await db.performanceJournal.bulkAdd(journal.map((j) => (j.sessionId && !okJ.has(j.sessionId) ? { ...j, sessionId: null } : j)))
    added.performanceJournal = journal.length

    // Riwayat lari: UUID baru tapi lari yang sama (dedupeKey) sudah ada → dilewati, bukan error.
    const acts = await newRows('activities', file.data.activities ?? [], db.activities)
    const keys = new Set((await db.activities.toArray()).map((a) => a.dedupeKey))
    const actsOk = acts.filter((a) => !keys.has(a.dedupeKey) && keys.add(a.dedupeKey))
    skipped.activities += acts.length - actsOk.length
    await db.activities.bulkAdd(actsOk)
    added.activities = actsOk.length

    const strength = await newRows('strengthSessions', file.data.strengthSessions ?? [], db.strengthSessions)
    await db.strengthSessions.bulkAdd(strength)
    added.strengthSessions = strength.length

    const lms = await newRows('landmarks', file.data.landmarks ?? [], db.landmarks)
    const okL = await known(lms.map((l) => l.sessionId))
    const lmsOk = lms.filter((l) => okL.has(l.sessionId))
    invalid.landmarks += lms.length - lmsOk.length
    for (let i = 0; i < lmsOk.length; i += 500)
      await db.landmarks.bulkAdd(
        lmsOk.slice(i, i + 500).map((l) => ({ ...l, landmarkData: Float32Array.from(l.landmarkData, (v) => (v === null ? NaN : v)) })),
      )
    added.landmarks = lmsOk.length
  })
  return { added, skipped, invalid }
}

/** Hapus seluruh data analisis & jurnal di perangkat. Model AI dihapus terpisah (opsional). */
export async function clearAllData(db: StudioDB): Promise<void> {
  await db.transaction('rw', [db.sessions, db.analysisResults, db.performanceJournal, db.landmarks, db.activities, db.strengthSessions, db.settings], async () => {
    await Promise.all([
      db.sessions.clear(),
      db.analysisResults.clear(),
      db.performanceJournal.clear(),
      db.landmarks.clear(),
      db.activities.clear(),
      db.strengthSessions.clear(),
      db.settings.clear(),
    ])
  })
}

