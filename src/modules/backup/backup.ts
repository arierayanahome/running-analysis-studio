/**
 * Export / Import JSON (spesifikasi §10 & Phase 5).
 *
 * - Video TIDAK PERNAH ikut: hanya sesi, metrik, jurnal, riwayat lari hasil import, strength, program latihan, rekaman detail lari (tanpa koordinat), check-in pemulihan, sepatu, olahraga lain (badminton), nama sapaan, dan (opsional) landmark.
 * - Setelan perangkat (tampilan overlay, model AI) tidak diekspor; kecuali profil HR/VO2max (7E) yang merupakan data pribadi pengguna.
 * - Import menggabungkan berdasarkan UUID: baris yang sudah ada dilewati (tidak ditimpa).
 * - Seluruh import dalam satu transaksi: gagal = tidak ada yang berubah.
 */
import { clearDerived } from '../streams/derivedStore'
import { clearPack } from '../streams/pack'
import { appDate } from '../../lib/tz'
import type { StudioDB } from '../storage/db'
import { RUN_TYPES } from '../streams/classify'
import { validCheckinRow } from '../checkin/checkin'
import { validShoeRow } from '../shoes/shoes'
import { validCrossRow, validExtras } from '../cross/cross'
import { BADMINTON_PLAN_KEY, validBadmintonPlan, type BadmintonPlan } from '../cross/badmintonPlan'
import { validCheckupRow } from '../health/checkup'
import { validInjuryRow } from '../health/injury'
import { validParqRow } from '../health/parq'
import { MEMORY_MAX, validChatRow, validMemoryRow } from '../coach/memory'
import { PROFILE_NAME_KEY, validProfileName } from '../profile/profile'
import { PROFILE_PHOTO_KEY, validPhoto } from '../profile/photo'
import { FAMILY_KEY, mergeFamily, validFamily, type FamilyState } from '../family/family'
import { BODY_KEY, validBody, type BodyProfile } from '../profile/body'
import { PHYSIO_KEY, validPhysio, type PhysioSettings } from '../physio/physio'
import { HEAT_PERSONAL_KEY, validHeatPersonal, validRunHeat, type HeatPersonal } from '../heat/heat'
import { betterHeatAuto, validHeatAuto } from '../heat/auto'
import { sameRun } from '../activities/repo'
import { HOME_LAYOUT_KEY, validHomeLayout, type HomeLayout } from '../layout/homeLayout'
import { HOME_VIEW_KEY, PLAN_VIEW_KEY, validView, type ViewMode } from '../ringkas/ringkas'
import { CHALLENGES_KEY, mergeStores, validStore, type ChallengeStore } from '../tantangan/tantangan'

const validViews = (v: unknown): v is { home?: ViewMode; plan?: ViewMode } =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && Object.entries(v).every(([k, x]) => (k === 'home' || k === 'plan') && validView(x))
import { RACE_PLANS_KEY, validRacePlans, type RacePlans } from '../race/race'
import { CALENDAR_MAX, RACE_CALENDAR_KEY, validCalendar, type CalendarRace } from '../race/calendar'
import { EMPTY_LIBRARY, mergeLibraryPrefs, STRENGTH_LIBRARY_KEY, validLibraryPrefs, type LibraryPrefs } from '../strength/library'
import type { Activity, ActivityStream, AiChatPair, AiMemory, AnalysisResult, Checkin, Checkup, CrossSession, Injury, ParqRecord, Shoe, LandmarkFrame, PerformanceJournalEntry, PlanWorkout, Session, StrengthSession, TrainingPlan } from '../storage/types'

export const BACKUP_APP = 'running-analysis-studio'
export const BACKUP_FORMAT = 1
/** Setelan: waktu (epoch ms) export cadangan terakhir — untuk pengingat cadangan. */
export { LAST_BACKUP_KEY } from './keys'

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
    trainingPlans?: TrainingPlan[]
    planWorkouts?: PlanWorkout[]
    activityStreams?: ActivityStream[]
    /** Phase 9 tahap 7B */
    checkins?: Checkin[]
    /** Phase 9 tahap 7C */
    shoes?: Shoe[]
    /** Phase 9 tahap 7E: HR maks/istirahat, LTHR, VO2max jam */
    physio?: PhysioSettings
    /** Phase 10F: urutan & kartu tersembunyi di Beranda */
    homeLayout?: HomeLayout
    /** 0.11.7: kelonggaran panas pribadi yang dipakai */
    heatPersonal?: HeatPersonal
    /** Paket M: favorit & filter alat Library strength */
    strengthLibrary?: LibraryPrefs
    /** Paket A: pilihan tampilan Ringkas/Lengkap (Beranda & Jadwal) */
    views?: { home?: ViewMode; plan?: ViewMode }
    challenges?: ChallengeStore
    /** 0.11.54: hari rutin & tanggal rencana badminton */
    badmintonPlan?: BadmintonPlan
    /** Phase 9 tahap 8B: strategi pacing, checklist, lari hasil lomba per lomba */
    racePlans?: RacePlans
    /** Jadwal lomba (terpisah dari program) */
    raceCalendar?: CalendarRace[]
    /** Paket I: Keluarga — identitas saya & kartu anggota (hanya angka ringkas yang memang dibagikan lewat tautan) */
    family?: FamilyState
    /** Phase 9A: badminton untuk kalender */
    crossSessions?: CrossSession[]
    /** Phase 9A: nama sapaan Beranda */
    profileName?: string
    /** 0.11.45: foto profil (JPEG kecil, data URL) */
    profilePhoto?: string
    /** Phase 10U: tanggal lahir & jenis kelamin (untuk kategori VO2max & age-grade) */
    profileBody?: BodyProfile
    /** Phase 10A: medical checkup (data kesehatan, diketik manual) */
    checkups?: Checkup[]
    /** Phase 10B: PAR-Q+ & riwayat cedera (data kesehatan) */
    parq?: ParqRecord[]
    injuries?: Injury[]
    /** 0.11.34: memori AI & arsip tanya-jawab (tanpa kunci API & setelan Tanya AI) */
    aiMemories?: AiMemory[]
    aiChats?: AiChatPair[]
    landmarks?: LandmarkJson[]
  }
}

export type BackupTable = 'sessions' | 'analysisResults' | 'performanceJournal' | 'activities' | 'strengthSessions' | 'trainingPlans' | 'planWorkouts' | 'activityStreams' | 'checkins' | 'shoes' | 'crossSessions' | 'checkups' | 'parq' | 'injuries' | 'aiMemories' | 'aiChats' | 'landmarks'
export const TABLES: BackupTable[] = ['sessions', 'analysisResults', 'performanceJournal', 'activities', 'strengthSessions', 'trainingPlans', 'planWorkouts', 'activityStreams', 'checkins', 'shoes', 'crossSessions', 'checkups', 'parq', 'injuries', 'aiMemories', 'aiChats', 'landmarks']
export const TABLE_LABEL: Record<BackupTable, string> = {
  sessions: 'Sesi',
  analysisResults: 'Metrik',
  performanceJournal: 'Jurnal',
  activities: 'Riwayat lari',
  strengthSessions: 'Sesi strength',
  trainingPlans: 'Program',
  planWorkouts: 'Jadwal latihan',
  activityStreams: 'Rekaman detail lari',
  checkins: 'Check-in pemulihan',
  shoes: 'Sepatu',
  crossSessions: 'Olahraga lain',
  checkups: 'Medical checkup',
  parq: 'PAR-Q+',
  injuries: 'Riwayat cedera',
  aiMemories: 'Memori AI',
  aiChats: 'Arsip Tanya AI',
  landmarks: 'Frame landmark',
}

const round = (v: number) => (Number.isFinite(v) ? Math.round(v * 1e5) / 1e5 : null)

export async function buildBackup(db: StudioDB, opts: { landmarks: boolean }): Promise<BackupFile> {
  return db.transaction('r', [db.sessions, db.analysisResults, db.performanceJournal, db.activities, db.strengthSessions, db.trainingPlans, db.planWorkouts, db.activityStreams, db.checkins, db.shoes, db.crossSessions, db.checkups, db.parq, db.injuries, db.aiMemories, db.aiChats, db.landmarks, db.settings], async () => {
    const [sessions, analysisResults, performanceJournal, activities, strengthSessions, trainingPlans, planWorkouts, activityStreams, checkins, shoes, crossSessions, checkups, parq, injuries, aiMemories, aiChats, physioRow, raceRow, nameRow, layoutRow, bodyRow, calRow, homeViewRow, planViewRow] = await Promise.all([
      db.sessions.toArray(),
      db.analysisResults.toArray(),
      db.performanceJournal.toArray(),
      db.activities.toArray(),
      db.strengthSessions.toArray(),
      db.trainingPlans.toArray(),
      db.planWorkouts.toArray(),
      db.activityStreams.toArray(),
      db.checkins.toArray(),
      db.shoes.toArray(),
      db.crossSessions.toArray(),
      db.checkups.toArray(),
      db.parq.toArray(),
      db.injuries.toArray(),
      db.aiMemories.toArray(),
      db.aiChats.toArray(),
      db.settings.get(PHYSIO_KEY),
      db.settings.get(RACE_PLANS_KEY),
      db.settings.get(PROFILE_NAME_KEY),
      db.settings.get(HOME_LAYOUT_KEY),
      db.settings.get(BODY_KEY),
      db.settings.get(RACE_CALENDAR_KEY),
      db.settings.get(HOME_VIEW_KEY),
      db.settings.get(PLAN_VIEW_KEY),
    ])
    const profileName = nameRow && validProfileName(nameRow.value) ? nameRow.value : undefined
    const profileBody = bodyRow && validBody(bodyRow.value) ? bodyRow.value : undefined
    const raceCalendar = calRow && validCalendar(calRow.value) && calRow.value.length ? calRow.value : undefined
    const racePlans = raceRow && validRacePlans(raceRow.value) && Object.keys(raceRow.value).length ? raceRow.value : undefined
    const physio = physioRow && validPhysio(physioRow.value) ? physioRow.value : undefined
    const homeLayout = layoutRow && validHomeLayout(layoutRow.value) ? layoutRow.value : undefined
    const views = { ...(homeViewRow && validView(homeViewRow.value) ? { home: homeViewRow.value } : {}), ...(planViewRow && validView(planViewRow.value) ? { plan: planViewRow.value } : {}) }
    const photoRow = await db.settings.get(PROFILE_PHOTO_KEY)
    const profilePhoto = photoRow && validPhoto(photoRow.value) ? photoRow.value : undefined
    const chRow = await db.settings.get(CHALLENGES_KEY)
    const challenges = chRow && validStore(chRow.value) && Object.keys(chRow.value).length ? chRow.value : undefined
    const bpRow = await db.settings.get(BADMINTON_PLAN_KEY)
    const badmintonPlan = bpRow && validBadmintonPlan(bpRow.value) ? bpRow.value : undefined
    const libRow = await db.settings.get(STRENGTH_LIBRARY_KEY)
    const strengthLibrary = libRow && validLibraryPrefs(libRow.value) && libRow.value.favorites.length ? libRow.value : undefined
    const heatRow = await db.settings.get(HEAT_PERSONAL_KEY)
    const heatPersonal = heatRow && validHeatPersonal(heatRow.value) && Object.keys(heatRow.value).length ? heatRow.value : undefined
    const famRow = await db.settings.get(FAMILY_KEY)
    const famV = famRow ? validFamily(famRow.value) : null
    const family = famV && (famV.me || famV.members.length) ? famV : undefined
    const landmarks = opts.landmarks
      ? (await db.landmarks.toArray()).map((l) => ({ ...l, landmarkData: Array.from(l.landmarkData, round) }))
      : undefined
    return {
      app: BACKUP_APP,
      format: BACKUP_FORMAT,
      dbVersion: db.verno,
      exportedAt: new Date().toISOString(),
      includesLandmarks: opts.landmarks,
      counts: { sessions: sessions.length, analysisResults: analysisResults.length, performanceJournal: performanceJournal.length, activities: activities.length, strengthSessions: strengthSessions.length, trainingPlans: trainingPlans.length, planWorkouts: planWorkouts.length, activityStreams: activityStreams.length, checkins: checkins.length, shoes: shoes.length, crossSessions: crossSessions.length, checkups: checkups.length, parq: parq.length, injuries: injuries.length, aiMemories: aiMemories.length, aiChats: aiChats.length, landmarks: landmarks?.length ?? 0 },
      data: { sessions, analysisResults, performanceJournal, activities, strengthSessions, trainingPlans, planWorkouts, activityStreams, checkins, shoes, crossSessions, checkups, parq, injuries, aiMemories, aiChats, ...(profileName ? { profileName } : {}), ...(profilePhoto ? { profilePhoto } : {}), ...(profileBody ? { profileBody } : {}), ...(physio ? { physio } : {}), ...(homeLayout ? { homeLayout } : {}), ...(strengthLibrary ? { strengthLibrary } : {}), ...(heatPersonal ? { heatPersonal } : {}), ...(Object.keys(views).length ? { views } : {}), ...(challenges ? { challenges } : {}), ...(badmintonPlan ? { badmintonPlan } : {}), ...(racePlans ? { racePlans } : {}), ...(raceCalendar ? { raceCalendar } : {}), ...(family ? { family } : {}), ...(landmarks ? { landmarks } : {}) },
    }
  })
}

export function backupFileName(d = new Date()): string {
  return `road-to-40-backup-${appDate(d.getTime())}.json`
}

// ---------- Validasi ----------

/** Keluarga di file backup: dibersihkan lewat validFamily; kosong → tidak dipakai. */
const familyOf = (v: unknown): FamilyState | null => {
  if (v === undefined) return null
  const f = validFamily(v)
  return f.me || f.members.length ? f : null
}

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
    typeof v.importedAt === 'number' &&
    (v.shoeId === undefined || v.shoeId === null || id(v.shoeId)) &&
    (v.checkedAt === undefined || typeof v.checkedAt === 'number') &&
    (v.heat === undefined || validRunHeat(v.heat)) &&
    (v.heatAuto === undefined || validHeatAuto(v.heatAuto)) &&
    (v.runType === undefined || (isObj(v.runType) && oneOf(v.runType.type, RUN_TYPES) && typeof v.runType.confirmedAt === 'number')) &&
    (v.merged === undefined || validMerge(v.merged, v.id))
  )
}
/** Lari gabungan: bagian = aktivitas valid (tanpa gabungan bersarang), bagian pertama ber-id sama, jeda angka. */
function validMerge(m: unknown, ownId: unknown): boolean {
  if (!isObj(m) || !Array.isArray(m.parts) || m.parts.length < 2 || m.parts.length > 20 || !Array.isArray(m.gapsSec) || m.gapsSec.length !== m.parts.length - 1) return false
  if (!m.gapsSec.every((g) => typeof g === 'number' && Number.isFinite(g) && g >= 0) || typeof m.mergedAt !== 'number') return false
  return m.parts.every((p, i) => {
    if (!isObj(p) || !validActivity(p.activity) || (p.activity as Activity).merged !== undefined) return false
    if (i === 0 && (p.activity as Activity).id !== ownId) return false
    if (p.journalIds !== undefined && !(Array.isArray(p.journalIds) && p.journalIds.every(id))) return false
    const st = p.stream
    return st === null || (isObj(st) && Number.isInteger(st.from) && Number.isInteger(st.to) && (st.from as number) >= 0 && (st.to as number) > (st.from as number) && typeof st.fileName === 'string' && typeof st.startTime === 'number' && typeof st.importedAt === 'number' && isObj(st.quality) && ['ele', 'hr', 'cad'].every((k) => typeof st[k] === 'boolean'))
  })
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
    validExtras(v) &&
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
const PHASES = ['base', 'build', 'peak', 'taper', 'race', 'recovery'] as const
const WKINDS = ['easy', 'long', 'quality', 'strides', 'race', 'strength'] as const
const days = (v: unknown) => Array.isArray(v) && v.length <= 7 && v.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)
const pair = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number')
/** 15P tahap 2: isi sesi sebelum diubah keputusan mingguan */
function validPrev(p: unknown): boolean {
  return isObj(p) && oneOf(p.kind, ['easy', 'long', 'quality', 'strides', 'race'] as const) && typeof p.title === 'string' && typeof p.key === 'boolean' && (p.paceSec === null || pair(p.paceSec)) && typeof p.effort === 'string' && typeof p.description === 'string' && numOrNull(p.durationMin) && (p.hrBpm === undefined || pair(p.hrBpm))
}

export function validPlan(v: unknown): v is TrainingPlan {
  const st = isObj(v) ? v.settings : null
  const sp = isObj(v) ? v.start : null
  return (
    isObj(v) &&
    id(v.id) &&
    oneOf(v.status, ['active', 'archived'] as const) &&
    typeof v.createdAt === 'number' &&
    typeof v.updatedAt === 'number' &&
    date(v.startDate) &&
    Array.isArray(v.races) &&
    v.races.length <= 20 &&
    v.races.every((r) => isObj(r) && typeof r.id === 'string' && typeof r.name === 'string' && date(r.date) && typeof r.distanceKm === 'number' && r.distanceKm > 0 && numOrNull(r.targetSec) && (r.goal === undefined || r.goal === 'pb' || r.goal === 'fun') && (r.added === undefined || (isObj(r.added) && Array.isArray(r.added.removed) && r.added.removed.length <= 10))) &&
    isObj(st) &&
    days(st.runDays) &&
    Number.isInteger(st.longRunDay) &&
    [0, 1, 2].includes(st.strengthPerWeek as number) &&
    [3, 4].includes(st.recoveryEvery as number) &&
    Array.isArray(st.strengthTemplates) &&
    st.strengthTemplates.every((t) => typeof t === 'string') &&
    (st.preventTemplate === undefined || st.preventTemplate === null || typeof st.preventTemplate === 'string') &&
    isObj(sp) &&
    ['weeklyKm', 'longestKm', 'runsPerWeek'].every((k) => typeof sp[k] === 'number') &&
    (sp.ref === null || (isObj(sp.ref) && typeof sp.ref.distanceKm === 'number' && typeof sp.ref.timeSec === 'number' && date(sp.ref.date))) &&
    oneOf(sp.source, ['strava', 'manual'] as const) &&
    Array.isArray(v.evaluatedWeeks) &&
    v.evaluatedWeeks.every(date) &&
    Array.isArray(v.holds) &&
    v.holds.every(
      (h) =>
        isObj(h) &&
        date(h.week) &&
        typeof h.reason === 'string' &&
        typeof h.fromKm === 'number' &&
        typeof h.toKm === 'number' &&
        (h.orig === undefined || (Array.isArray(h.orig) && h.orig.length <= 30 && h.orig.every((o) => isObj(o) && typeof o.id === 'string' && numOrNull(o.km) && (o.prev === undefined || validPrev(o.prev))))) &&
        (h.undone === undefined || h.undone === true) &&
        (h.verdict === undefined || oneOf(h.verdict, ['go', 'hold', 'down', 'nodata', 'skip'] as const)) &&
        (h.heavy === undefined || Number.isInteger(h.heavy)) &&
        (h.withData === undefined || Number.isInteger(h.withData)) &&
        (h.confidence === undefined || oneOf(h.confidence, ['high', 'medium', 'low'] as const)) &&
        (h.status === undefined || oneOf(h.status, ['pending', 'applied', 'kept'] as const)) &&
        (h.signals === undefined ||
          (Array.isArray(h.signals) &&
            h.signals.length <= 5 &&
            h.signals.every((g) => isObj(g) && oneOf(g.key, ['load', 'rpe', 'hr', 'morning', 'easy'] as const) && (g.heavy === null || typeof g.heavy === 'boolean') && typeof g.value === 'string' && typeof g.detail === 'string' && typeof g.cov === 'string' && (g.partial === undefined || g.partial === true)))) &&
        (h.changes === undefined || (Array.isArray(h.changes) && h.changes.length <= 30 && h.changes.every((c) => isObj(c) && typeof c.id === 'string' && numOrNull(c.km) && (c.easy === undefined || c.easy === true)))),
    ) &&
    (v.paceMode === undefined || oneOf(v.paceMode, ['prediction', 'ref'] as const))
  )
}
export function validPlanWorkout(v: unknown): v is PlanWorkout {
  return (
    isObj(v) &&
    id(v.id) &&
    id(v.planId) &&
    date(v.date) &&
    date(v.week) &&
    oneOf(v.phase, PHASES) &&
    oneOf(v.kind, WKINDS) &&
    typeof v.title === 'string' &&
    numOrNull(v.distanceKm) &&
    numOrNull(v.durationMin) &&
    (v.paceSec === null || (Array.isArray(v.paceSec) && v.paceSec.length === 2 && v.paceSec.every((p) => typeof p === 'number'))) &&
    typeof v.effort === 'string' &&
    typeof v.description === 'string' &&
    typeof v.key === 'boolean' &&
    (v.strengthTemplateId === null || typeof v.strengthTemplateId === 'string') &&
    oneOf(v.status, ['planned', 'done', 'skipped'] as const) &&
    (v.adjustment === undefined ||
      (isObj(v.adjustment) &&
        oneOf(v.adjustment.decision, ['applied', 'kept'] as const) &&
        oneOf(v.adjustment.to, ['rest', 'easy', 'shorten'] as const) &&
        numOrNull(v.adjustment.km) &&
        typeof v.adjustment.reason === 'string' &&
        typeof v.adjustment.at === 'number')) &&
    (v.skip === undefined ||
      (isObj(v.skip) &&
        oneOf(v.skip.reason, ['sick', 'injury', 'family', 'work', 'travel', 'weather', 'tired', 'other'] as const) &&
        (v.skip.note === undefined || typeof v.skip.note === 'string') &&
        typeof v.skip.at === 'number')) &&
    (v.noAutoMatch === undefined || v.noAutoMatch === true)
  )
}
const nums = (v: unknown, n: number, nullable: boolean) =>
  Array.isArray(v) && v.length === n && v.every((x) => (nullable && x === null) || (typeof x === 'number' && Number.isFinite(x)))
export function validStream(v: unknown): v is ActivityStream {
  if (!isObj(v) || !Array.isArray(v.t)) return false
  const n = v.t.length
  const q = v.quality
  return (
    id(v.activityId) &&
    v.version === 1 &&
    v.source === 'gpx' &&
    typeof v.fileName === 'string' &&
    typeof v.startTime === 'number' &&
    n >= 2 &&
    n <= 200_000 &&
    nums(v.t, n, false) &&
    nums(v.d, n, false) &&
    Array.isArray(v.moving) &&
    v.moving.length === n &&
    v.moving.every((x) => typeof x === 'boolean') &&
    (v.ele === null || nums(v.ele, n, true)) &&
    (v.hr === null || nums(v.hr, n, true)) &&
    (v.cad === null || nums(v.cad, n, true)) &&
    isObj(q) &&
    ['points', 'medianSampleSec', 'gaps', 'jumps'].every((k) => typeof q[k] === 'number') &&
    typeof q.cadDoubled === 'boolean' &&
    typeof v.importedAt === 'number' &&
    (v.breaks === undefined || (Array.isArray(v.breaks) && v.breaks.length <= 20 && v.breaks.every((x) => typeof x === 'number' && Number.isFinite(x))))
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

const zero = (): Record<BackupTable, number> => ({ sessions: 0, analysisResults: 0, performanceJournal: 0, activities: 0, strengthSessions: 0, trainingPlans: 0, planWorkouts: 0, activityStreams: 0, checkins: 0, shoes: 0, crossSessions: 0, checkups: 0, parq: 0, injuries: 0, aiMemories: 0, aiChats: 0, landmarks: 0 })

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
      trainingPlans: take('trainingPlans', d.trainingPlans, validPlan),
      planWorkouts: take('planWorkouts', d.planWorkouts, validPlanWorkout),
      activityStreams: take('activityStreams', d.activityStreams, validStream),
      checkins: take('checkins', d.checkins, validCheckinRow),
      shoes: take('shoes', d.shoes, validShoeRow),
      crossSessions: take('crossSessions', d.crossSessions, validCrossRow),
      checkups: take('checkups', d.checkups, validCheckupRow),
      parq: take('parq', d.parq, validParqRow),
      injuries: take('injuries', d.injuries, validInjuryRow),
      aiMemories: take('aiMemories', d.aiMemories, validMemoryRow),
      aiChats: take('aiChats', d.aiChats, validChatRow),
      ...(validProfileName(d.profileName) ? { profileName: d.profileName } : {}),
      ...(validPhoto(d.profilePhoto) ? { profilePhoto: d.profilePhoto } : {}),
      ...(validBody(d.profileBody) ? { profileBody: d.profileBody } : {}),
      ...(validPhysio(d.physio) ? { physio: d.physio } : {}),
      ...(validHomeLayout(d.homeLayout) ? { homeLayout: d.homeLayout } : {}),
      ...(validLibraryPrefs(d.strengthLibrary) ? { strengthLibrary: d.strengthLibrary } : {}),
      ...(validHeatPersonal(d.heatPersonal) ? { heatPersonal: d.heatPersonal } : {}),
      ...(validViews(d.views) ? { views: d.views } : {}),
      ...(validStore(d.challenges) ? { challenges: d.challenges } : {}),
      ...(validBadmintonPlan(d.badmintonPlan) ? { badmintonPlan: d.badmintonPlan } : {}),
      ...(validRacePlans(d.racePlans) ? { racePlans: d.racePlans } : {}),
      ...(validCalendar(d.raceCalendar) ? { raceCalendar: d.raceCalendar } : {}),
      ...(familyOf(d.family) ? { family: familyOf(d.family)! } : {}),
      landmarks: take('landmarks', d.landmarks, validLandmark),
    },
  }
  file.counts = {
    sessions: file.data.sessions.length,
    analysisResults: file.data.analysisResults.length,
    performanceJournal: file.data.performanceJournal.length,
    activities: file.data.activities?.length ?? 0,
    strengthSessions: file.data.strengthSessions?.length ?? 0,
    trainingPlans: file.data.trainingPlans?.length ?? 0,
    planWorkouts: file.data.planWorkouts?.length ?? 0,
    activityStreams: file.data.activityStreams?.length ?? 0,
    checkins: file.data.checkins?.length ?? 0,
    shoes: file.data.shoes?.length ?? 0,
    crossSessions: file.data.crossSessions?.length ?? 0,
    checkups: file.data.checkups?.length ?? 0,
    parq: file.data.parq?.length ?? 0,
    injuries: file.data.injuries?.length ?? 0,
    aiMemories: file.data.aiMemories?.length ?? 0,
    aiChats: file.data.aiChats?.length ?? 0,
    landmarks: file.data.landmarks?.length ?? 0,
  }
  return { file, invalid }
}

export interface ImportReport {
  added: Record<BackupTable, number>
  skipped: Record<BackupTable, number>
  invalid: Record<BackupTable, number>
  /** profil HR (7E): 'added' bila dipulihkan, 'kept' bila perangkat sudah punya (tidak ditimpa) */
  physio?: 'added' | 'kept'
}


/** Gabungkan berdasarkan UUID; yang sudah ada dilewati. Satu transaksi. */
export async function importBackup(db: StudioDB, text: string): Promise<ImportReport> {
  const { file, invalid } = parseBackup(text)
  const added = zero()
  const skipped = zero()
  let physio: ImportReport['physio']
  await db.transaction('rw', [db.sessions, db.analysisResults, db.performanceJournal, db.activities, db.strengthSessions, db.trainingPlans, db.planWorkouts, db.activityStreams, db.checkins, db.shoes, db.crossSessions, db.checkups, db.parq, db.injuries, db.aiMemories, db.aiChats, db.landmarks, db.settings], async () => {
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

    // Riwayat lari: UUID baru tapi lari yang sama (dedupeKey, atau waktu & jarak seperti impor biasa) sudah ada
    // → dilewati, bukan error. 0.11.27: ID lari di cadangan dipetakan ke lari yang sudah ada (jurnal, rekaman,
    // rencana lomba, sesi video ikut), dan isian pengguna yang masih kosong di lari itu diisi dari cadangan.
    const acts = await newRows('activities', file.data.activities ?? [], db.activities)
    const idMap = new Map<string, string>()
    // lari gabungan membawa kunci & waktu lari aslinya juga
    const keysOf = (a: Activity) => [a.dedupeKey, ...(a.merged?.parts.map((p) => p.activity.dedupeKey) ?? [])]
    const timesOf = (a: Activity) => [a, ...(a.merged?.parts.map((p) => p.activity) ?? [])]
    const onDevice = await db.activities.toArray()
    const keyId = new Map(onDevice.flatMap((a) => keysOf(a).map((k) => [k, a.id] as const)))
    const pool = onDevice.flatMap((a) => timesOf(a).map((t) => ({ id: a.id, startTime: t.startTime, distanceKm: t.distanceKm })))
    const rowOf = new Map(onDevice.map((a) => [a.id, a]))
    const actsOk: Activity[] = []
    const fills = new Map<string, Partial<Activity>>()
    for (const a of acts) {
      const match = keysOf(a).map((k) => keyId.get(k)).find(Boolean) ?? timesOf(a).flatMap((t) => pool.filter((b) => sameRun(t, b)).map((b) => b.id))[0]
      if (!match) {
        actsOk.push(a)
        for (const k of keysOf(a)) keyId.set(k, a.id)
        for (const t of timesOf(a)) pool.push({ id: a.id, startTime: t.startTime, distanceKm: t.distanceKm })
        rowOf.set(a.id, a)
        continue
      }
      idMap.set(a.id, match)
      const m = { ...rowOf.get(match)!, ...fills.get(match) }
      if (m.merged || a.merged) continue // lari gabungan: isian per lari asli tidak dipindahkan
      const f: Partial<Activity> = { ...fills.get(match) }
      if (m.shoeId === undefined && a.shoeId !== undefined) f.shoeId = a.shoeId
      if (!m.runType && a.runType) f.runType = a.runType
      if (m.heat === undefined && a.heat !== undefined) f.heat = a.heat
      if (m.checkedAt === undefined && a.checkedAt !== undefined) f.checkedAt = a.checkedAt
      if (betterHeatAuto(m.heatAuto, a.heatAuto)) f.heatAuto = a.heatAuto
      if (Object.keys(f).length) fills.set(match, f)
    }
    skipped.activities += acts.length - actsOk.length
    // lari baru dari cadangan yang ditimpa isian lari lain di cadangan yang sama (duplikat di dalam cadangan)
    await db.activities.bulkAdd(actsOk.map((a) => ({ ...a, ...fills.get(a.id) })))
    for (const [id, f] of fills) if (!actsOk.some((a) => a.id === id)) await db.activities.update(id, f)
    added.activities = actsOk.length
    const mapRun = (id: string | null | undefined) => (id ? (idMap.get(id) ?? id) : id)

    const journal = await newRows('performanceJournal', file.data.performanceJournal, db.performanceJournal)
    const okJ = await known(journal.flatMap((j) => (j.sessionId ? [j.sessionId] : [])))
    await db.performanceJournal.bulkAdd(
      journal.map((j) => {
        const k = j.sessionId && !okJ.has(j.sessionId) ? { ...j, sessionId: null } : j
        return k.activityId ? { ...k, activityId: mapRun(k.activityId) } : k
      }),
    )
    added.performanceJournal = journal.length
    // sesi video yang baru masuk dari cadangan: tautan lari ikut dipetakan
    for (const s of sessions) if (s.run && idMap.has(s.run.activityId)) await db.sessions.update(s.id, { run: { ...s.run, activityId: idMap.get(s.run.activityId)! } })

    const strength = await newRows('strengthSessions', file.data.strengthSessions ?? [], db.strengthSessions)
    await db.strengthSessions.bulkAdd(strength)
    added.strengthSessions = strength.length

    // Program: hanya satu program aktif. Bila perangkat sudah punya program aktif, program dari cadangan
    // disimpan sebagai arsip agar tidak ada dua jadwal yang bertabrakan.
    const plans = await newRows('trainingPlans', file.data.trainingPlans ?? [], db.trainingPlans)
    const hasActive = (await db.trainingPlans.where('status').equals('active').count()) > 0
    await db.trainingPlans.bulkAdd(plans.map((p) => (hasActive ? { ...p, status: 'archived' as const } : p)))
    added.trainingPlans = plans.length
    // 0.11.27: sesi hanya untuk program yang BARU ditambahkan impor ini. Program yang sudah ada mungkin sudah
    // disusun ulang (sesi ber-ID baru), jadi sesi lama dari cadangan akan menggandakan jadwal.
    const newPlanIds = new Set(plans.map((p) => p.id))
    const planIds = new Set((await db.trainingPlans.toCollection().primaryKeys()) as string[])
    const pws = await newRows('planWorkouts', file.data.planWorkouts ?? [], db.planWorkouts)
    const pwsOk = pws.filter((w) => newPlanIds.has(w.planId))
    const pwsKept = pws.filter((w) => !newPlanIds.has(w.planId) && planIds.has(w.planId)).length
    skipped.planWorkouts += pwsKept
    invalid.planWorkouts += pws.length - pwsOk.length - pwsKept
    await db.planWorkouts.bulkAdd(pwsOk)
    added.planWorkouts = pwsOk.length

    // Rekaman detail: kunci = activityId. Bila lari di cadangan dilewati karena sudah ada dengan UUID lain
    // (dedupeKey sama), rekaman ditautkan ke lari yang sudah ada. Lari yang sudah punya rekaman dilewati.
    const streams = file.data.activityStreams ?? []
    if (streams.length) {
      const keyOfBackup = new Map((file.data.activities ?? []).map((a) => [a.id, a.dedupeKey]))
      const idOfKey = new Map((await db.activities.toArray()).map((a) => [a.dedupeKey, a.id]))
      const known = new Set(idOfKey.values())
      const ok: ActivityStream[] = []
      for (const x of streams) {
        const target = idMap.get(x.activityId) ?? (known.has(x.activityId) ? x.activityId : idOfKey.get(keyOfBackup.get(x.activityId) ?? ''))
        if (!target) {
          invalid.activityStreams++
          continue
        }
        if ((await db.activityStreams.get(target)) || ok.some((o) => o.activityId === target)) {
          skipped.activityStreams++
          continue
        }
        ok.push({ ...x, activityId: target })
      }
      await db.activityStreams.bulkAdd(ok)
      added.activityStreams = ok.length
    }

    // Check-in: satu per tanggal (id dari tanggal) → yang sudah ada dilewati.
    const cis = await newRows('checkins', file.data.checkins ?? [], db.checkins)
    await db.checkins.bulkAdd(cis)
    added.checkins = cis.length

    // Sepatu: bila perangkat sudah punya sepatu default, sepatu dari cadangan tidak ikut jadi default.
    const shoes = await newRows('shoes', file.data.shoes ?? [], db.shoes)
    const hasDefault = (await db.shoes.filter((x) => x.isDefault).count()) > 0
    let defaultTaken = hasDefault
    await db.shoes.bulkAdd(
      shoes.map((x) => {
        if (!x.isDefault) return x
        if (defaultTaken) return { ...x, isDefault: false }
        defaultTaken = true
        return x
      }),
    )
    added.shoes = shoes.length

    // Olahraga lain: UUID baru tapi dedupeKey sama → dilewati.
    const cross = await newRows('crossSessions', file.data.crossSessions ?? [], db.crossSessions)
    const crossKeys = new Set((await db.crossSessions.toArray()).map((c) => c.dedupeKey))
    const crossOk = cross.filter((c) => !crossKeys.has(c.dedupeKey) && crossKeys.add(c.dedupeKey))
    skipped.crossSessions += cross.length - crossOk.length
    await db.crossSessions.bulkAdd(crossOk)
    added.crossSessions = crossOk.length

    // Medical checkup: UUID yang sudah ada dilewati.
    const cks = await newRows('checkups', file.data.checkups ?? [], db.checkups)
    await db.checkups.bulkAdd(cks)
    added.checkups = cks.length

    // PAR-Q+ & riwayat cedera (10B): UUID yang sudah ada dilewati.
    const pq = await newRows('parq', file.data.parq ?? [], db.parq)
    await db.parq.bulkAdd(pq)
    added.parq = pq.length
    const inj = await newRows('injuries', file.data.injuries ?? [], db.injuries)
    await db.injuries.bulkAdd(inj)
    added.injuries = inj.length

    // Memori AI & arsip tanya-jawab (0.11.34): yang sudah ada dilewati; memori berisi sama tidak digandakan, batas jumlah tetap.
    const mems = await newRows('aiMemories', file.data.aiMemories ?? [], db.aiMemories)
    const haveMem = await db.aiMemories.toArray()
    const memTexts = new Set(haveMem.map((m) => m.text.toLowerCase()))
    const memsOk = mems.filter((m) => !memTexts.has(m.text.toLowerCase()) && memTexts.add(m.text.toLowerCase())).slice(0, Math.max(0, MEMORY_MAX - haveMem.length))
    skipped.aiMemories += mems.length - memsOk.length
    await db.aiMemories.bulkAdd(memsOk)
    added.aiMemories = memsOk.length
    const chats = await newRows('aiChats', file.data.aiChats ?? [], db.aiChats)
    await db.aiChats.bulkAdd(chats)
    added.aiChats = chats.length

    // nama sapaan: hanya dipulihkan bila perangkat belum punya
    if (file.data.profileName && !(await db.settings.get(PROFILE_NAME_KEY))) await db.settings.put({ id: PROFILE_NAME_KEY, key: PROFILE_NAME_KEY, value: file.data.profileName })
    if (file.data.profilePhoto && !(await db.settings.get(PROFILE_PHOTO_KEY))) await db.settings.put({ id: PROFILE_PHOTO_KEY, key: PROFILE_PHOTO_KEY, value: file.data.profilePhoto })
    if (file.data.profileBody && !(await db.settings.get(BODY_KEY))) await db.settings.put({ id: BODY_KEY, key: BODY_KEY, value: file.data.profileBody })

    const lms = await newRows('landmarks', file.data.landmarks ?? [], db.landmarks)
    const okL = await known(lms.map((l) => l.sessionId))
    const lmsOk = lms.filter((l) => okL.has(l.sessionId))
    invalid.landmarks += lms.length - lmsOk.length
    for (let i = 0; i < lmsOk.length; i += 500)
      await db.landmarks.bulkAdd(
        lmsOk.slice(i, i + 500).map((l) => ({ ...l, landmarkData: Float32Array.from(l.landmarkData, (v) => (v === null ? NaN : v)) })),
      )
    added.landmarks = lmsOk.length

    // rencana lomba: gabung per lomba, yang sudah ada di perangkat tidak ditimpa
    if (file.data.racePlans) {
      const cur = (await db.settings.get(RACE_PLANS_KEY))?.value
      const have: RacePlans = validRacePlans(cur) ? cur : {}
      const fromFile = Object.fromEntries(Object.entries(file.data.racePlans).map(([k, v]) => [k, v.activityId ? { ...v, activityId: mapRun(v.activityId)! } : v]))
      await db.settings.put({ id: RACE_PLANS_KEY, key: RACE_PLANS_KEY, value: { ...fromFile, ...have } })
    }

    // jadwal lomba: gabung per id, yang sudah ada di perangkat tidak ditimpa
    if (file.data.raceCalendar) {
      const cur = (await db.settings.get(RACE_CALENDAR_KEY))?.value
      const have: CalendarRace[] = validCalendar(cur) ? cur : []
      const ids = new Set(have.map((r) => r.id))
      await db.settings.put({ id: RACE_CALENDAR_KEY, key: RACE_CALENDAR_KEY, value: [...have, ...file.data.raceCalendar.filter((r) => !ids.has(r.id))].slice(0, CALENDAR_MAX) })
    }

    // Keluarga: gabung (identitas saya di perangkat dipertahankan, kartu anggota yang lebih baru menang)
    if (file.data.family) {
      const cur = (await db.settings.get(FAMILY_KEY))?.value
      await db.settings.put({ id: FAMILY_KEY, key: FAMILY_KEY, value: mergeFamily(validFamily(cur), file.data.family) })
    }

    // tata letak Beranda: hanya dipulihkan bila perangkat belum mengaturnya
    if (file.data.homeLayout && !(await db.settings.get(HOME_LAYOUT_KEY))) await db.settings.put({ id: HOME_LAYOUT_KEY, key: HOME_LAYOUT_KEY, value: file.data.homeLayout })
    // favorit Library strength: digabung, filter alat perangkat dipertahankan
    if (file.data.strengthLibrary) {
      const cur = (await db.settings.get(STRENGTH_LIBRARY_KEY))?.value
      await db.settings.put({ id: STRENGTH_LIBRARY_KEY, key: STRENGTH_LIBRARY_KEY, value: mergeLibraryPrefs(validLibraryPrefs(cur) ? cur : EMPTY_LIBRARY, file.data.strengthLibrary) })
    }
    // kelonggaran panas pribadi: hanya dipulihkan bila perangkat belum memakai angka pribadi
    if (file.data.heatPersonal && !(await db.settings.get(HEAT_PERSONAL_KEY))) await db.settings.put({ id: HEAT_PERSONAL_KEY, key: HEAT_PERSONAL_KEY, value: file.data.heatPersonal })
    // pilihan tampilan: hanya dipulihkan bila perangkat belum memilih
    for (const [k, v] of [[HOME_VIEW_KEY, file.data.views?.home], [PLAN_VIEW_KEY, file.data.views?.plan]] as const)
      if (v && !(await db.settings.get(k))) await db.settings.put({ id: k, key: k, value: v })

    // rencana badminton: hanya dipulihkan bila perangkat belum mengaturnya
    if (file.data.badmintonPlan && !(await db.settings.get(BADMINTON_PLAN_KEY))) await db.settings.put({ id: BADMINTON_PLAN_KEY, key: BADMINTON_PLAN_KEY, value: file.data.badmintonPlan })

    // tantangan bulanan: gabung per bulan, bulan yang sudah ada di perangkat tidak ditimpa
    if (file.data.challenges) {
      const cur = (await db.settings.get(CHALLENGES_KEY))?.value
      await db.settings.put({ id: CHALLENGES_KEY, key: CHALLENGES_KEY, value: mergeStores(validStore(cur) ? cur : {}, file.data.challenges) })
    }

    if (file.data.physio) {
      if (await db.settings.get(PHYSIO_KEY)) physio = 'kept'
      else {
        await db.settings.put({ id: PHYSIO_KEY, key: PHYSIO_KEY, value: file.data.physio })
        physio = 'added'
      }
    }
  })
  return { added, skipped, invalid, ...(physio ? { physio } : {}) }
}

/** Hapus seluruh data analisa & jurnal di perangkat. Model AI dihapus terpisah (opsional). */
export async function clearAllData(db: StudioDB): Promise<void> {
  // 0.11.16: cache hasil olahan GPX ikut dihapus
  await clearDerived()
  await db.transaction('rw', [db.sessions, db.analysisResults, db.performanceJournal, db.landmarks, db.activities, db.strengthSessions, db.trainingPlans, db.planWorkouts, db.activityStreams, db.checkins, db.shoes, db.crossSessions, db.battleProfiles, db.checkups, db.parq, db.injuries, db.aiMemories, db.aiChats, db.settings], async () => {
    await Promise.all([
      db.sessions.clear(),
      db.analysisResults.clear(),
      db.performanceJournal.clear(),
      db.landmarks.clear(),
      db.activities.clear(),
      db.strengthSessions.clear(),
      db.trainingPlans.clear(),
      db.planWorkouts.clear(),
      db.activityStreams.clear(),
      db.checkins.clear(),
      db.shoes.clear(),
      db.crossSessions.clear(),
      db.battleProfiles.clear(),
      db.checkups.clear(),
      db.parq.clear(),
      db.injuries.clear(),
      db.aiMemories.clear(),
      db.aiChats.clear(),
      db.settings.clear(),
    ])
  })
  // 0.11.60: salinan ringkas rekaman dihapus sesudah tabelnya kosong (tidak bisa dibuat lagi dari data lama)
  await clearPack()
}

