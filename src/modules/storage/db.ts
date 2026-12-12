import Dexie, { type EntityTable } from 'dexie'
import type {
  AnalysisResult,
  LandmarkFrame,
  PerformanceJournalEntry,
  Session,
  SettingEntry,
} from './types'

export const DB_NAME = 'running-analysis-studio'

/**
 * Database lokal aplikasi.
 *
 * SCHEMA VERSIONING:
 * - Jangan pernah mengubah definisi versi yang sudah dirilis.
 * - Perubahan struktur = tambahkan `this.version(N + 1).stores({...}).upgrade(...)`.
 * - Dexie menjalankan migrasi berurutan sehingga data pengguna tidak hilang.
 * - Hanya kolom yang perlu di-query yang dideklarasikan sebagai index.
 */
export class StudioDB extends Dexie {
  sessions!: EntityTable<Session, 'id'>
  analysisResults!: EntityTable<AnalysisResult, 'id'>
  landmarks!: EntityTable<LandmarkFrame, 'id'>
  performanceJournal!: EntityTable<PerformanceJournalEntry, 'id'>
  settings!: EntityTable<SettingEntry, 'id'>

  constructor(name: string = DB_NAME) {
    super(name)

    this.version(1).stores({
      sessions: 'id, date, createdAt, cameraAngle, analysisStatus',
      analysisResults: 'id, sessionId, [sessionId+category], metricName',
      landmarks: 'id, sessionId, [sessionId+timestamp]',
      performanceJournal: 'id, sessionId, date',
      settings: 'id, &key',
    })
  }
}

let instance: StudioDB | null = null

/** Instance tunggal, dibuat saat pertama kali dibutuhkan (lazy). */
export function getDb(): StudioDB {
  instance ??= new StudioDB()
  return instance
}

export function newId(): string {
  return crypto.randomUUID()
}
