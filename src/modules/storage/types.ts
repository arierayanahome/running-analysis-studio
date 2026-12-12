/**
 * Tipe data tersimpan (IndexedDB). Mengikuti spesifikasi §14.
 *
 * Catatan desain:
 * - Primary key berupa UUID string (bukan auto-increment) agar Export/Import JSON
 *   (Phase 5) dapat menggabungkan data tanpa bentrok ID.
 * - Nilai yang tidak diketahui disimpan sebagai `null`, BUKAN ditebak.
 * - Video asli TIDAK PERNAH disimpan. Hanya metadata, hasil, dan landmark.
 */

export type CameraAngle = 'side-left' | 'side-right' | 'front' | 'rear' | 'unknown'

export type AnalysisStatus = 'draft' | 'processing' | 'completed' | 'cancelled' | 'failed'

/** Confidence per metrik (§6). Harus berasal dari kualitas deteksi, bukan skor acak. */
export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'insufficient'

export type MetricCategory = 'posture' | 'lower-body' | 'upper-body' | 'gait' | 'running-metrics' | 'symmetry'

export interface Session {
  id: string
  /** Tanggal sesi lari (ISO yyyy-mm-dd). */
  date: string
  videoName: string
  /** detik */
  videoDuration: number
  videoWidth: number
  videoHeight: number
  /** null = tidak diketahui. Jangan mengarang nilai FPS. */
  sourceFps: number | null
  cameraAngle: CameraAngle
  analysisStatus: AnalysisStatus
  /** epoch ms */
  createdAt: number
}

export interface AnalysisResult {
  id: string
  sessionId: string
  category: MetricCategory
  metricName: string
  /** null = tidak dihitung karena data tidak memadai. */
  value: number | null
  unit: string
  confidence: ConfidenceLevel
  /** detik pada video sumber, null untuk metrik agregat */
  timestamp: number | null
  notes: string
}

export interface LandmarkFrame {
  id: string
  sessionId: string
  /** detik pada video sumber (timestamp asli frame). */
  timestamp: number
  frameIndex: number
  /** 33 landmark × [x, y, z, visibility], dipadatkan sebagai Float32Array. */
  landmarkData: Float32Array
  detectionConfidence: number
}

export interface PerformanceJournalEntry {
  id: string
  sessionId: string | null
  date: string
  /** km */
  distance: number | null
  /** detik per km */
  averagePace: number | null
  averageHeartRate: number | null
  maxHeartRate: number | null
  /** langkah per menit */
  cadence: number | null
  /** 1–10 */
  rpe: number | null
  bodyCondition: string
  notes: string
}

export interface SettingEntry {
  id: string
  key: string
  value: unknown
}
