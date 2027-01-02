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

/**
 * 'pose-ready' = landmark tersimpan (Phase 3); metrik biomekanika belum dihitung (Phase 4).
 * 'completed' = seluruh analisa selesai.
 */
export type AnalysisStatus = 'draft' | 'processing' | 'pose-ready' | 'completed' | 'cancelled' | 'failed'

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
  /** Segmen yang dianalisa (detik). Opsional: sesi lama/draf belum punya. */
  segmentStart?: number
  segmentEnd?: number
  /**
   * Versi data sesi (DB v2 / Phase 5). Sesi lama (dibuat sebelum Phase 5) bernilai 1
   * dan tidak punya ringkasan kualitas/pose/biomekanika — laporan menampilkan "Tidak tersedia".
   */
  dataVersion?: number
  qualitySummary?: SessionQualitySummary | null
  poseSummary?: SessionPoseSummary | null
  bioSummary?: SessionBioSummary | null
  /** Catatan pribadi pengguna untuk sesi ini. */
  notes?: string
  /** v0.10.97: jam mulai segmen menurut jam video (epoch ms, dari metadata MP4). null/tidak ada = tidak diketahui. */
  recordedAt?: number | null
  /** v0.10.97: lari tercatat saat video direkam (dipilih pengguna). Angka disalin saat disambung. */
  run?: SessionRun | null
}

export interface SessionRun {
  activityId: string
  /** 'minute' = dari rekaman per detik di sekitar menit video; 'average' = rata-rata seluruh lari. */
  basis: 'minute' | 'average'
  /** detik sejak awal lari (menit rekaman), null bila basis 'average'. */
  atSec: number | null
  /** detik/km */
  paceSec: number | null
  hr: number | null
  /** langkah/menit dari jam */
  cad: number | null
  linkedAt: number
}

export type QualityCheckStatus = 'ok' | 'warn' | 'bad' | 'pending'

/** Salinan hasil Quality Check pada saat analisa (tanpa frame/video). */
export interface SessionQualitySummary {
  overall: 'ready' | 'warning' | 'insufficient'
  items: {
    key: string
    label: string
    status: QualityCheckStatus
    value: string
    detail: string
  }[]
  analysisFps: number | null
  advice: string[]
}

export interface SessionPoseSummary {
  analyzed: number
  duplicates: number
  unread: number
  poseDetectedPct: number | null
  bodyCompletePct: number | null
  readablePct: number | null
  levels: Record<ConfidenceLevel, number>
  delegate: 'GPU' | 'CPU' | null
  elapsedMs: number | null
  stride: number
}

export interface SessionBioSummary {
  view: 'side' | 'frontal' | 'unknown'
  direction: 'left' | 'right' | null
  effectiveFps: number | null
  uniqueFrames: number
  reliableFrames: number
  steps: number
  strides: number
  viewConsistent: boolean | null
  shoulderRatio: number | null
  cameraMoving: boolean | null
  notes: string[]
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
  /** Kunci metrik stabil (Phase 4), mis. 'cadence', 'knee-flexion-ic-left'. */
  key?: string
  /** Variasi antar-sampel (SD) dalam satuan yang sama. */
  variation?: number | null
  side?: 'left' | 'right' | null
  samples?: number
  /** Alasan nilai ditahan / confidence diturunkan. */
  reason?: string | null
}

/**
 * pose = landmark terdeteksi; no-pose = frame diproses tetapi tidak ada pose;
 * duplicate = isi frame identik dengan frame sebelumnya (hasil konversi FPS), tidak diproses ulang;
 * unread = frame tidak dapat dibaca/diproses.
 */
export type LandmarkFrameKind = 'pose' | 'no-pose' | 'duplicate' | 'unread'

export interface LandmarkFrame {
  id: string
  sessionId: string
  /** detik pada video sumber (timestamp asli frame). */
  timestamp: number
  frameIndex: number
  /**
   * 33 landmark × [x, y, z, visibility, presence] (Float32Array, NaN = tidak tersedia).
   * Kosong (panjang 0) bila tidak ada pose. Untuk duplikat: kosong, lihat duplicateOf.
   */
  landmarkData: Float32Array
  /** Rata-rata visibility titik kunci sisi tubuh terbaik (0–1). */
  detectionConfidence: number
  kind: LandmarkFrameKind
  confidence: ConfidenceLevel
  bodyComplete: boolean
  duplicateOf: number | null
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
  /**
   * 11C: lari hasil import yang dicatat rasa badannya. Bila ada, jarak/pace/HR diambil dari lari itu
   * (kolom angka di sini kosong). Tidak ada = catatan manual (lari tanpa file / catatan lama).
   */
  activityId?: string | null
}

export type ActivitySport = 'run' | 'trail-run' | 'virtual-run'
export type ActivitySource = 'strava' | 'gpx'

/**
 * Aktivitas lari hasil import file (Phase 7). Hanya ringkasan — tanpa rute GPS, foto, atau media.
 * Nilai yang tidak ada di file disimpan `null` (tidak ditebak).
 */
export interface Activity {
  id: string
  source: ActivitySource
  /** Kunci unik anti-duplikat, mis. 'strava:123456' atau 'gpx:<start>:<meter>'. */
  dedupeKey: string
  name: string
  sport: ActivitySport
  /** Jenis asli dari file, mis. 'Trail Run'. */
  sportRaw: string
  /** Waktu mulai, epoch ms (UTC). */
  startTime: number
  /** Tanggal lokal perangkat saat import (yyyy-mm-dd). */
  date: string
  distanceKm: number | null
  movingSec: number | null
  elapsedSec: number | null
  elevationGainM: number | null
  avgHr: number | null
  maxHr: number | null
  importedAt: number
  /** Jenis lari yang DIKONFIRMASI pengguna (saran otomatis tidak disimpan). Tidak ada = belum dikonfirmasi. */
  runType?: { type: RunType; confirmedAt: number }
  /** Sepatu (tahap 7C): id = dipilih manual, null = tanpa sepatu tercatat, tidak ada = otomatis (sepatu default). */
  shoeId?: string | null
  /** "Cek lari baru": waktu dijawab atau dilewati. Tidak ada = belum ditanyakan. */
  checkedAt?: number
  /** 0.11.7: suhu saat lari (0 ≤ 22°C · 1 23–26 · 2 27–29 · 3 ≥ 30, atau 'rain'). Tidak ada = tidak dicatat. */
  heat?: 0 | 1 | 2 | 3 | 'rain'
  /**
   * 0.11.21: suhu otomatis dari file impor (kolom cuaca activities.csv Strava, atau sensor suhu jam di GPX/FIT).
   * Pilihan manual (`heat`) selalu diutamakan. Lihat modules/heat (`runHeatOf`).
   */
  heatAuto?: HeatAuto
  /** Lari gabungan (v0.10.48): beberapa lari di hari yang sama digabung manual jadi satu sesi. Lari asli tersimpan di sini untuk "Pisahkan lagi". */
  merged?: ActivityMerge
}

/** 0.11.21: suhu dari file impor. `tempC` dibulatkan 0,1; null bila hanya kondisi (mis. hujan) yang diketahui. */
export interface HeatAuto {
  level: 0 | 1 | 2 | 3 | 'rain'
  tempC: number | null
  /** strava = cuaca di activities.csv; watch = sensor suhu jam (bisa lebih tinggi dari suhu udara) */
  source: 'strava' | 'watch'
}

/** Rekaman satu bagian di dalam rekaman gabungan: indeks titik [from, to) + metadata aslinya. */
export interface MergedPartStream {
  from: number
  to: number
  /** nilai `moving` asli titik pertama (di rekaman gabungan diganti false untuk jeda) */
  firstMoving?: boolean
  fileName: string
  startTime: number
  importedAt: number
  quality: ActivityStream['quality']
  ele: boolean
  hr: boolean
  cad: boolean
}

export interface MergedPart {
  /** aktivitas asli (tanpa `merged`) */
  activity: Activity
  stream: MergedPartStream | null
  /** id catatan rasa (jurnal) yang dipindah ke lari gabungan; dikembalikan saat dipisah */
  journalIds?: string[]
}

export interface ActivityMerge {
  /** urut jam mulai; bagian pertama memakai id yang sama dengan lari gabungan */
  parts: MergedPart[]
  /** jeda antar bagian (detik), panjang = parts.length - 1 */
  gapsSec: number[]
  mergedAt: number
}

/** Jenis lari (Phase 7 tahap 5). */
export type RunType = 'recovery' | 'easy' | 'moderate' | 'long' | 'progression' | 'tempo' | 'fartlek' | 'interval' | 'run-walk' | 'race' | 'other'

/** Satu set latihan kekuatan (Phase 7 tahap 2). Nilai kosong = null. */
export interface StrengthSet {
  /** 'L'/'R' untuk latihan satu sisi */
  side: 'L' | 'R' | null
  reps: number | null
  seconds: number | null
  weightKg: number | null
  done: boolean
}

export interface StrengthEntry {
  exerciseId: string
  /** Target saat sesi dibuat (salinan; library bisa berubah). */
  target: { sets: number; range: [number, number]; restSec: number }
  sets: StrengthSet[]
}

/** 0.11.54: angka dari jam untuk sesi strength & badminton (opsional; tidak dipakai di beban lari). */
export interface SessionExtras {
  /** kkal */
  calories?: number | null
  /** training load dari jam, skala jam itu sendiri */
  trainingLoad?: number | null
  avgHr?: number | null
}

export interface StrengthSession extends SessionExtras {
  id: string
  /** Tanggal lokal (yyyy-mm-dd) */
  date: string
  startedAt: number
  /** null = sesi masih berjalan (draf tersimpan otomatis) */
  finishedAt: number | null
  templateId: string | null
  name: string
  entries: StrengthEntry[]
  /** 1–10 */
  rpe: number | null
  notes: string
}

export interface SettingEntry {
  id: string
  key: string
  value: unknown
}

// ---------- Program & jadwal (Phase 7 tahap 3) ----------

export interface PlanRace {
  id: string
  name: string
  /** yyyy-mm-dd */
  date: string
  distanceKm: number
  /** Target waktu (detik); null = tanpa target */
  targetSec: number | null
  /** Tahap 8C: 'pb' (default bila kosong) = siklus latihan + taper; 'fun' = lomba santai, tanpa taper/pemulihan */
  goal?: RaceGoal
  /** v0.10.56: ditambahkan lewat "Tambah lomba" (tanpa susun ulang). Sesi yang digantikan, untuk dikembalikan bila lomba dihapus. Dibuang saat program disusun ulang. */
  added?: { at: number; removed: PlanWorkout[] }
}
export type RaceGoal = 'pb' | 'fun'

export interface PlanSettings {
  /** Hari lari, 0 = Senin … 6 = Minggu */
  runDays: number[]
  longRunDay: number
  strengthPerWeek: 0 | 1 | 2
  /** Minggu ringan tiap N minggu */
  recoveryEvery: 3 | 4
  /** Template strength yang dirotasi (id dari modul strength) */
  strengthTemplates: string[]
  /** v0.10.53: program pencegahan 1×/minggu (id `prevent-*`); kosong/null = tidak ada */
  preventTemplate?: string | null
}

/** Titik awal: dari riwayat Strava (bisa diedit) atau isian manual. */
export interface PlanStart {
  weeklyKm: number
  longestKm: number
  runsPerWeek: number
  /** Lari acuan (tercepat 12 minggu) untuk perkiraan pace; null = tidak ada */
  ref: { distanceKm: number; timeSec: number; date: string } | null
  source: 'strava' | 'manual'
}

export interface PlanHold {
  /** Senin minggu yang ditahan */
  week: string
  reason: string
  fromKm: number
  toKm: number
  /** 15P: jarak asli sesi yang dikecilkan — untuk "Kembalikan volume rencana". `prev` = isi sesi sebelum diubah jadi easy (tahap 2). */
  orig?: { id: string; km: number | null; prev?: WorkoutPrev }[]
  /** 15P: pengguna mengembalikan volume rencana */
  undone?: true
  /** 15P tahap 2: keputusan mingguan dari sinyal effort. Tanpa ini = penahanan lama (langsung diterapkan). */
  verdict?: VerdictKind
  heavy?: number
  withData?: number
  confidence?: 'high' | 'medium' | 'low'
  signals?: VerdictSignal[]
  /** usulan perubahan — belum diterapkan sampai dipilih "Pakai" */
  changes?: { id: string; km: number | null; easy?: true }[]
  status?: 'pending' | 'applied' | 'kept'
}

export type VerdictKind = 'go' | 'hold' | 'down' | 'nodata' | 'skip'
export type VerdictSignalKey = 'load' | 'rpe' | 'hr' | 'morning' | 'easy'
export interface VerdictSignal {
  key: VerdictSignalKey
  /** null = sinyal tanpa data (tidak dihitung) */
  heavy: boolean | null
  value: string
  detail: string
  /** cakupan data, mis. "RPE di 2 dari 3 sesi kunci" */
  cov: string
  partial?: true
}
/** isi sesi sebelum diubah jadi easy oleh keputusan mingguan — untuk "Kembali ke rencana" */
export type WorkoutPrev = Pick<PlanWorkout, 'kind' | 'title' | 'key' | 'paceSec' | 'effort' | 'description' | 'durationMin'> & { hrBpm?: [number, number] }

export interface TrainingPlan {
  id: string
  status: 'active' | 'archived'
  createdAt: number
  updatedAt: number
  /** Tanggal mulai (yyyy-mm-dd) */
  startDate: string
  races: PlanRace[]
  settings: PlanSettings
  start: PlanStart
  /** Minggu yang sudah dievaluasi untuk auto-hold */
  evaluatedWeeks: string[]
  holds: PlanHold[]
  /** 12B: tujuan & hasil asesmen coach. Kosong = program lama (berbasis lomba). */
  goal?: PlanGoal
  /** 12B: kapan diarsipkan (status 'archived') */
  archivedAt?: number
  /** Paket I: pembaruan pace otomatis terakhir (lari acuan baru) — untuk catatan di Jadwal */
  repaced?: { at: number; fromP10: number; toP10: number; refDate: string; count: number; source?: 'prediction' | 'ref' }
  /**
   * 0.11.5 dasar pace: 'prediction' = pace ikut prediksi 10K (sama dengan Beranda), diperbarui otomatis;
   * 'ref' = lari acuan tercepat 12 minggu (cara lama, dipilih pelari); kosong = belum memilih (usulan tampil di Jadwal).
   */
  paceMode?: 'prediction' | 'ref'
}

/** 12B: jenis tujuan utama (12C: vo2 = kejar VO2max, interval lebih sering, uji 5 km). race = menuju lomba; pace = target pace di jarak uji; hr = aerobik (pace santai di HR target); base = konsisten & volume. */
export type GoalKind = 'race' | 'pace' | 'hr' | 'base' | 'vo2'
export type HomeEquip = 'band' | 'dumbbell' | 'kettlebell'
export type GoalCompanion = { kind: 'pace'; distanceKm: number; paceSec: number } | { kind: 'hr'; hr: number }

export interface PlanGoal {
  kind: GoalKind
  /** pace: jarak uji (km) */
  distanceKm: number | null
  /** pace: target (detik/km) */
  targetPaceSec: number | null
  /** hr: HR maksimal saat lari santai (bpm) */
  targetHr: number | null
  /** Tujuan pendamping — hanya dipantau, tidak menyusun jadwal */
  companion: GoalCompanion | null
  /** Tanggal uji akhir untuk tujuan non-lomba (yyyy-mm-dd) */
  endDate: string | null
  /** Panduan intensitas: pace (default) atau HR (lebih cocok saat panas) */
  intensity: 'pace' | 'hr'
  /** Road to 40 / 40+: 2 naik 1 turun, strength 2×, jarak sesi berat lebih lebar */
  masters: boolean
  /** Mulai hati-hati (run-walk, tanpa sesi berat 3 minggu) karena cedera aktif / PAR-Q */
  conservative: boolean
  /** Checkpoint uji tiap 4 minggu */
  checkpoints: boolean
  /** Tes opsional minggu 1 */
  weekOneTest: 'none' | 'tt5k' | 'lthr30'
  /** Waktu luang per hari (menit); null / 0 = tidak dibatasi */
  minutes: { weekday: number; weekend: number } | null
  experience: 'new' | 'some' | 'regular'
  equipment: { home: HomeEquip[]; gym: boolean }
  /** Rentang HR per intensitas saat program dibuat (mode HR) */
  hr: { easy: [number, number]; tempo: [number, number]; interval: [number, number] } | null
}

export type PlanPhase = 'base' | 'build' | 'peak' | 'taper' | 'race' | 'recovery'
export type PlanWorkoutKind = 'easy' | 'long' | 'quality' | 'strides' | 'race' | 'strength'

export interface PlanWorkout {
  id: string
  planId: string
  /** yyyy-mm-dd */
  date: string
  /** Senin minggu ini */
  week: string
  phase: PlanPhase
  kind: PlanWorkoutKind
  title: string
  distanceKm: number | null
  durationMin: number | null
  /** Rentang pace perkiraan (detik/km), lambat → cepat tidak dijamin urut; null = pakai effort */
  paceSec: [number, number] | null
  effort: string
  description: string
  /** Sesi kunci (quality/long/race) */
  key: boolean
  strengthTemplateId: string | null
  /** Status manual; 'planned' bisa tetap terdeteksi selesai lewat pencocokan Strava/strength */
  status: 'planned' | 'done' | 'skipped'
  /** Keputusan atas saran penyesuaian dari check-in (tahap 7C). Rencana awal di kolom lain tidak diubah. */
  adjustment?: WorkoutAdjustment
  /** 12B: target HR (bpm) bila program memakai panduan HR */
  hrBpm?: [number, number]
  /** 12B: tempat sesi strength; template ikut ditukar ke versi setara */
  strengthPlace?: 'home' | 'gym'
  /** 12A: diubah manual / pindah / mode minggu sibuk-sakit-liburan; rencana awal tersimpan untuk "Kembalikan" */
  edit?: WorkoutEdit
  /** 0.11.36: ditambahkan pelari di hari kosong; rencana awalnya istirahat, jadi bisa dihapus lagi */
  added?: true
  /** Alasan saat sesi ditandai "Lewati" (wajib di UI sejak v0.10.43; data lama tanpa alasan tetap valid) */
  skip?: WorkoutSkip
  /** 15G: pengguna membatalkan pencocokan lintas hari — sesi ini tidak lagi dicocokkan otomatis ke lari di hari lain */
  noAutoMatch?: true
}

export type SkipReason = 'sick' | 'injury' | 'family' | 'work' | 'travel' | 'weather' | 'tired' | 'other'
export interface WorkoutSkip {
  reason: SkipReason
  /** catatan bebas; wajib untuk 'other' */
  note?: string
  at: number
}

export type EditReason = 'manual' | 'moved' | 'busy' | 'sick' | 'holiday'
export type WorkoutSnapshot = Pick<PlanWorkout, 'date' | 'kind' | 'title' | 'distanceKm' | 'durationMin' | 'paceSec' | 'effort' | 'description' | 'key' | 'strengthTemplateId' | 'hrBpm' | 'strengthPlace'>
export interface WorkoutEdit {
  original: WorkoutSnapshot
  reason: EditReason
  /** Sesi jadi istirahat (tidak dihitung terlewat, tidak menambah km) */
  rest: boolean
  at: number
  /** 12C+: keadaan sesi sebelum mode minggu (sibuk/sakit/liburan) — bila sesi sudah diubah/dipindah sebelumnya */
  prev?: PlanWorkout
  /** 0.11.37: mode minggu yang mengubah isi sesi ini sebelum sesinya digeser (reason sudah jadi manual/moved) */
  mode?: 'busy' | 'sick' | 'holiday'
}

export interface WorkoutAdjustment {
  /** applied = saran dipakai; kept = tetap sesuai rencana */
  decision: 'applied' | 'kept'
  /** rest = istirahat/latihan tanpa benturan; easy = jadi easy pendek; shorten = jarak dipotong */
  to: 'rest' | 'easy' | 'shorten'
  /** jarak setelah penyesuaian (null untuk rest) */
  km: number | null
  /** alasan, mis. "Lelah 4/5 · tidur 5,5 jam" */
  reason: string
  at: number
}

// ---------- Rekaman detail per lari (Phase 7 tahap 4) ----------

/**
 * Deret per titik dari file GPX. Koordinat/rute TIDAK disimpan (privasi) — hanya turunan:
 * waktu, jarak kumulatif, elevasi, HR, cadence. Nilai tak ada = null; seluruh kanal tak ada = null.
 */
export interface ActivityStream {
  /** = Activity.id (satu rekaman per lari) */
  activityId: string
  version: 1
  source: 'gpx'
  fileName: string
  /** epoch ms titik pertama */
  startTime: number
  /** detik sejak titik pertama */
  t: number[]
  /** jarak kumulatif (m), lompatan GPS tidak dihitung */
  d: number[]
  /** true = titik bergerak (interval ≤ 30 dtk & ≥ 0,5 m/dtk) */
  moving: boolean[]
  ele: (number | null)[] | null
  hr: (number | null)[] | null
  /** langkah/menit (sudah dinormalisasi) */
  cad: (number | null)[] | null
  quality: {
    points: number
    medianSampleSec: number
    /** jeda > 30 dtk tanpa titik */
    gaps: number
    /** lompatan GPS (> 8 m/dtk) yang dibuang */
    jumps: number
    /** cadence file per kaki → dikali 2 */
    cadDoubled: boolean
  }
  importedAt: number
  /** Lari gabungan: jarak (m) awal tiap bagian setelah yang pertama. Segmen tercepat tidak dihitung melewati titik ini. */
  breaks?: number[]
}

// ---------- Check-in pemulihan (Phase 9 tahap 7B) ----------

export type PainArea = 'foot' | 'achilles' | 'calf' | 'shin' | 'knee' | 'hamstring' | 'quad' | 'hip' | 'lower-back' | 'other'
export type Side = 'L' | 'R'

export interface PainEntry {
  area: PainArea
  /** null untuk area tengah (punggung bawah) / tidak ditentukan */
  side: Side | null
  /** 0–10, dari pengguna */
  score: number
}

/** Satu check-in per hari (id = `checkin-yyyy-mm-dd`). Semua nilai dari pengguna; null = tidak diisi. */
export interface Checkin {
  id: string
  /** yyyy-mm-dd (tanggal lokal) */
  date: string
  sleepHours: number | null
  /** 1 = sangat buruk … 5 = sangat baik */
  sleepQuality: number | null
  /** 1 = segar … 5 = sangat lelah */
  fatigue: number | null
  /** 1 = tidak pegal … 5 = sangat pegal */
  soreness: number | null
  pain: PainEntry[]
  notes: string
  /** Phase 9A — disalin dari layar pagi Zepp (opsional; cadangan lama tidak punya). RHR, bpm. */
  rhr?: number | null
  /** HRV pagi, ms */
  hrv?: number | null
  /** "Fatigue level" Zepp — angka apa adanya, tidak ditafsirkan */
  zeppFatigue?: number | null
  /** "Fitness level" Zepp — angka apa adanya, tidak ditafsirkan */
  zeppFitness?: number | null
  /** 0.11.48 — sedang haid (opsional, hanya ditanyakan bila profil perempuan). Tidak dikirim ke Tanya AI. */
  haid?: boolean | null
  createdAt: number
  updatedAt: number
}

// ---------- Olahraga lain (Phase 9A) ----------

/** Olahraga selain lari yang hanya ditampilkan di kalender (tidak dihitung ke km/beban lari). */
export type CrossSport = 'badminton'
export interface CrossSession extends SessionExtras {
  id: string
  /** `strava:<id>` atau `manual:<uuid>` — mencegah import ganda */
  dedupeKey: string
  source: 'strava' | 'manual'
  sport: CrossSport
  /** yyyy-mm-dd (tanggal lokal) */
  date: string
  name: string
  /** durasi (detik); null bila tidak diketahui */
  durationSec: number | null
  /** 1–10 (0.11.54) */
  rpe?: number | null
  notes?: string
  createdAt: number
}

// ---------- Sepatu (Phase 9 tahap 7C) ----------

export interface Shoe {
  id: string
  name: string
  /** mulai dipakai (yyyy-mm-dd); lari otomatis dihitung sejak tanggal ini */
  startDate: string
  /** km sebelum dicatat di aplikasi */
  startKm: number
  /** batas km pengingat */
  limitKm: number
  /** sepatu default untuk lari tanpa pilihan manual (maks. satu) */
  isDefault: boolean
  retired: boolean
  createdAt: number
}

// ---------- Battle mode (Phase 9F) ----------

/** Satu lari profil pembanding: hanya angka yang perlu untuk perbandingan (tanpa nama aktivitas, rute, HR). */
export interface BattleRun {
  /** yyyy-mm-dd (tanggal lokal) */
  date: string
  distanceKm: number
  movingSec: number | null
  elapsedSec: number | null
}
/** Profil pembanding dari ZIP Strava orang lain — terpisah dari data sendiri, tidak ikut cadangan. */
export interface BattleProfile {
  id: string
  name: string
  createdAt: number
  /** urut tanggal */
  runs: BattleRun[]
  /** jumlah aktivitas non-lari yang diabaikan saat import */
  skipped: number
}

// ---------- Kesehatan: medical checkup tahunan (Phase 10A) ----------

/**
 * Satu item hasil checkup, diketik manual dari laporan. Hasil angka ATAU teks (mis. "Normal", "Negatif", "6/6").
 * Rujukan diambil dari laporan itu sendiri (tiap laboratorium bisa berbeda); null = tidak diisi.
 */
export interface CheckupItem {
  /** kunci katalog (mis. 'hb') atau 'custom-<slug>' untuk item tambahan */
  key: string
  label: string
  /** kelompok katalog (mis. 'lipid'); item tambahan = 'other' */
  group: string
  value: number | null
  text: string | null
  unit: string | null
  refLow: number | null
  refHigh: number | null
  /** rujukan berupa teks (mis. "Negatif", "< 200 diinginkan") */
  refText: string | null
}

export interface Checkup {
  id: string
  /** yyyy-mm-dd */
  date: string
  /** tempat / paket, opsional */
  place: string
  items: CheckupItem[]
  /** diagnosis & saran dokter, disalin dari laporan (opsional) */
  doctorNotes: string
  createdAt: number
  updatedAt: number
}

// ---------- Kesehatan: PAR-Q+ & riwayat cedera (Phase 10B) ----------

/** Satu pengisian PAR-Q+ (7 pertanyaan umum). answers[i] = jawaban pertanyaan ke-i (true = Ya). */
export interface ParqRecord {
  id: string
  /** yyyy-mm-dd (tanggal lokal) */
  date: string
  answers: boolean[]
  createdAt: number
}

/** Riwayat cedera — diisi pengguna; aplikasi tidak mendiagnosis. */
export interface Injury {
  id: string
  area: PainArea
  side: Side | null
  /** keterangan singkat dari pengguna/dokter, mis. "Nyeri lutut pelari" */
  label: string
  startDate: string
  /** null = masih aktif */
  recoveredDate: string | null
  notes: string
  createdAt: number
  updatedAt: number
}

// ---------- Tanya AI: memori & arsip tanya-jawab (0.11.34) ----------

export type AiMemoryKind = 'kondisi' | 'jadwal' | 'preferensi' | 'tujuan' | 'kesimpulan' | 'lainnya'

/** Satu poin yang diingat AI lintas obrolan. Dicatat AI sendiri ('ai') atau ditulis pengguna ('user'). */
export interface AiMemory {
  id: string
  kind: AiMemoryKind
  text: string
  by: 'ai' | 'user'
  createdAt: number
  updatedAt: number
}

/** Satu tanya-jawab yang berhasil. id = `chat-<waktu pertanyaan>` agar pengarsipan ulang tidak menggandakan. */
export interface AiChatPair {
  id: string
  /** waktu pertanyaan (epoch ms) */
  at: number
  question: string
  answer: string
}
