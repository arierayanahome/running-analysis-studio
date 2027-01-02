import Dexie, { type EntityTable } from 'dexie'
import { bumpStreamGen } from './streamGen'
import type { Activity, AiChatPair, AiMemory, ActivityStream, AnalysisResult, BattleProfile, Checkin, Checkup, CrossSession, Injury, ParqRecord, Shoe, LandmarkFrame, PerformanceJournalEntry, Session, PlanWorkout, SettingEntry, StrengthSession, TrainingPlan } from './types'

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
  trainingPlans!: EntityTable<TrainingPlan, 'id'>
  planWorkouts!: EntityTable<PlanWorkout, 'id'>
  activityStreams!: EntityTable<ActivityStream, 'activityId'>
  checkins!: EntityTable<Checkin, 'id'>
  shoes!: EntityTable<Shoe, 'id'>
  crossSessions!: EntityTable<CrossSession, 'id'>
  battleProfiles!: EntityTable<BattleProfile, 'id'>
  checkups!: EntityTable<Checkup, 'id'>
  parq!: EntityTable<ParqRecord, 'id'>
  injuries!: EntityTable<Injury, 'id'>
  aiMemories!: EntityTable<AiMemory, 'id'>
  aiChats!: EntityTable<AiChatPair, 'id'>

  constructor(name: string = DB_NAME) {
    super(name)
    // 0.11.60: setiap perubahan rekaman lari membatalkan salinan ringkasnya (streams/pack.ts) SEBELUM ditulis
    if (name === DB_NAME)
      this.use({
        stack: 'dbcore',
        name: 'streamGen',
        create: (core) => ({
          ...core,
          table: (t) => {
            const table = core.table(t)
            if (t !== 'activityStreams') return table
            return {
              ...table,
              mutate: (req) => {
                bumpStreamGen()
                return table.mutate(req)
              },
            }
          },
        }),
      })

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

    // v5 (Phase 7 tahap 3): program latihan & jadwal hariannya.
    this.version(5).stores({
      trainingPlans: 'id, status, createdAt',
      planWorkouts: 'id, planId, date, [planId+date]',
    })

    // v6 (Phase 7 tahap 4): rekaman detail per lari dari GPX (tanpa koordinat).
    this.version(6).stores({
      activityStreams: 'activityId, startTime',
    })

    // v7 (Phase 9 tahap 7B): check-in pemulihan harian (tidur, lelah, pegal, nyeri).
    this.version(7).stores({
      checkins: 'id, &date',
    })

    // v8 (Phase 9 tahap 7C): sepatu & km pemakaian. Pilihan per lari disimpan di activities.shoeId (tanpa index).
    this.version(8).stores({
      shoes: 'id, createdAt',
    })

    // v9 (Phase 9A): olahraga lain (badminton) untuk kalender. Kolom Zepp di check-in tanpa index (tidak perlu versi).
    this.version(9).stores({
      crossSessions: 'id, &dedupeKey, date',
    })

    // v10 (Phase 9F): profil pembanding battle mode (data lari orang lain, terpisah; tidak ikut cadangan).
    this.version(10).stores({
      battleProfiles: 'id, createdAt',
    })

    // v11 (Phase 10A): hasil medical checkup tahunan (diketik manual; ikut file cadangan).
    this.version(11).stores({
      checkups: 'id, date',
    })

    // v12 (Phase 10B): PAR-Q+ & riwayat cedera (ikut file cadangan).
    this.version(12).stores({
      parq: 'id, date',
      injuries: 'id, startDate',
    })

    // v13 (0.11.34): memori AI & arsip tanya-jawab Tanya AI (ikut file cadangan; kunci API tetap di localStorage).
    this.version(13).stores({
      aiMemories: 'id',
      aiChats: 'id, at',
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
