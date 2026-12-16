import Dexie, { type EntityTable } from 'dexie'
import type { Activity, AnalysisResult, LandmarkFrame, PerformanceJournalEntry, Session, SettingEntry, StrengthSession } from './types'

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
  activities!: EntityTable<Activity, 'id'>
  strengthSessions!: EntityTable<StrengthSession, 'id'>

  constructor(name: string = DB_NAME) {
    super(name)

    this.version(1).stores({
      sessions: 'id, date, createdAt, cameraAngle, analysisStatus',
      analysisResults: 'id, sessionId, [sessionId+category], metricName',
      landmarks: 'id, sessionId, [sessionId+timestamp]',
      performanceJournal: 'id, sessionId, date',
      settings: 'id, &key',
    })

    // v2 (Phase 5): ringkasan kualitas/pose/biomekanika per sesi. Index tidak berubah;
    // sesi lama ditandai dataVersion 1 agar laporan tahu ringkasannya tidak tersedia.
    this.version(2)
      .stores({})
      .upgrade((tx) =>
        tx
          .table('sessions')
          .toCollection()
          .modify((s: Session) => {
            s.dataVersion ??= 1
          }),
      )

    // v3 (Phase 7): riwayat lari hasil import Strava/GPX. Tabel baru saja; data lama tidak disentuh.
    this.version(3).stores({
      activities: 'id, &dedupeKey, startTime, date',
    })

    // v4 (Phase 7 tahap 2): sesi latihan kekuatan (set tersimpan di dalam sesi).
    this.version(4).stores({
      strengthSessions: 'id, date, startedAt',
    })
  }
}

let instance: StudioDB | null = null

/** Instance tunggal, dibuat saat pertama kali dibutuhkan (lazy). */
export function getDb(): StudioDB {
  instance ??= new StudioDB()
  return instance
}

/** Versi data untuk sesi baru. */
export const SESSION_DATA_VERSION = 2

export function newId(): string {
  return crypto.randomUUID()
}
