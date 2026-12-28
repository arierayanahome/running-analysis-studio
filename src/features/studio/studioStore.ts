/**
 * State sesi Video Studio (di luar React agar tetap ada saat berpindah tab).
 *
 * Video tetap SEMENTARA: hanya object URL di memori. clear() mencabut URL dan
 * menghentikan sampling. Tidak ada yang ditulis ke IndexedDB pada Phase 2.
 */
import { appDate } from '../../lib/tz'
import { useSyncExternalStore } from 'react'
import type { CameraAngle } from '../../modules/storage/types'
import { capsText, checkDecodeSupport, probeCodecCaps, type CodecCaps, type DecodeSupport } from '../../modules/video/capabilities'
import { describeMediaError, loadVideoFile, VideoLoadError, type LoadedVideo } from '../../modules/video/loader'
import { evaluateQuality, isCameraMoving, type FrameSamples, type QualityReport } from '../../modules/video/quality/evaluate'
import { analyzeBiomechanics, type BiomechanicsResult } from '../../modules/biomechanics'
import { sampleFrames } from '../../modules/video/quality/sampler'
import { analyzeSegment, MAX_SEGMENT_SEC, type AnalysisStats, type PoseFrame } from '../../modules/pose/analyzer'
import { runQuickCheck, type QuickResult } from '../../modules/pose/quickCheck'
import { PoseClient } from '../../modules/pose/poseClient'
import { smoothSequence } from '../../modules/pose/smoothing'
import { summarizePose, type PoseSummary } from '../../modules/pose/summary'
import { addDiag, deviceInfo, FORCE_CPU_KEY, startProbe, type DiagEntry } from '../../modules/diagnostics'
import { createSession, deleteSession, getDb, getSetting, saveAnalysisResults, savePoseFrames, setSetting, updateSessionSummary } from '../../modules/storage'
import type { SessionBioSummary, SessionPoseSummary, SessionQualitySummary } from '../../modules/storage/types'

export interface Segment {
  start: number
  end: number
}

export interface ElementMeta {
  width: number
  height: number
  duration: number
}

export interface QualityRun {
  status: 'idle' | 'running' | 'done' | 'error'
  progress: number
  samples: FrameSamples | null
  /** Segmen yang dipakai saat sampel diambil; laporan usang bila segmen berubah. */
  sampledSegment: Segment | null
  error: string | null
}

export type DateSource = 'metadata' | 'file' | 'today'

export interface PoseRun {
  status: 'idle' | 'running' | 'saving' | 'done' | 'error'
  stats: AnalysisStats | null
  frames: PoseFrame[] | null
  /** Landmark yang dihaluskan untuk TAMPILAN (data mentah tetap di `frames`). */
  smoothed: (Float32Array | null)[] | null
  summary: PoseSummary | null
  /** Segmen yang dianalisa; hasil usang bila segmen berubah. */
  segment: Segment | null
  sessionId: string | null
  error: string | null
  /** 1 = setiap frame, 2 = hemat (FPS tinggi) */
  stride: number
  /** Hasil biomekanika (dihitung ulang bila sudut kamera / info kamera berubah). */
  bio: BiomechanicsResult | null
  /** Kamera bergerak (dari Quality Check segmen yang sama); null = belum diukur. */
  cameraMoving: boolean | null
}

export interface PoseView {
  show: boolean
  smooth: boolean
  /** label sudut sendi di skeleton */
  angles: boolean
  /** 0.11.15: garis plumb dari pinggul & jejak pinggul 1 dtk (tampak samping) */
  plumb: boolean
  trail: boolean
}

export type StudioTab = 'hasil' | 'kualitas' | 'sesi'

/** Cek cepat sebelum analisa penuh (±12 frame). 'done' + overall 'bad' = analisa ditahan sampai pengguna memilih. */
export interface QuickRun {
  status: 'idle' | 'running' | 'done'
  result: QuickResult | null
}
const idleQuick: QuickRun = { status: 'idle', result: null }

export interface StudioState {
  phase: 'empty' | 'loading' | 'ready' | 'error'
  video: LoadedVideo | null
  error: string | null
  /** Detail teknis error pemutar (kode + pesan asli browser) untuk diagnosis. */
  errorDetail: string | null
  /** Naik setiap kali elemen <video> dimuat ulang (dipakai sebagai key React). */
  attempt: number
  /** Sedang memuat ulang pemutar (mis. menyalin video ke memori). */
  reloading: boolean
  element: ElementMeta | null
  decode: DecodeSupport | null
  /** 10N: kemampuan HP mendekode H.264 / HEVC 8-bit / HEVC 10-bit (null = belum ditanyakan) */
  caps: CodecCaps | null
  segment: Segment | null
  cameraAngle: CameraAngle | null
  sessionDate: string
  dateSource: DateSource
  quality: QualityRun
  pose: PoseRun
  quick: QuickRun
  poseView: PoseView
  /** Tab Studio yang aktif. */
  tab: StudioTab
  /** Permintaan lompat ke waktu tertentu (mis. dari kartu hasil); n naik tiap permintaan. */
  seekRequest: { t: number; n: number } | null
}

const idleQuality: QualityRun = {
  status: 'idle',
  progress: 0,
  samples: null,
  sampledSegment: null,
  error: null,
}
const idlePose: PoseRun = {
  status: 'idle',
  stats: null,
  frames: null,
  smoothed: null,
  summary: null,
  segment: null,
  sessionId: null,
  error: null,
  stride: 1,
  bio: null,
  cameraMoving: null,
}
const POSE_VIEW_KEY = 'pose.view'
let poseView: PoseView = { show: true, smooth: true, angles: true, plumb: true, trail: true }
void getSetting<PoseView>(getDb(), POSE_VIEW_KEY, poseView)
  .then((v) => {
    poseView = { ...poseView, ...v }
    set({ poseView })
  })
  .catch(() => {})

export function localIsoDate(d: Date): string {
  return appDate(d.getTime())
}

const initial = (): StudioState => ({
  phase: 'empty',
  video: null,
  error: null,
  errorDetail: null,
  attempt: 0,
  reloading: false,
  element: null,
  decode: null,
  caps: null,
  segment: null,
  cameraAngle: null,
  sessionDate: localIsoDate(new Date()),
  dateSource: 'today',
  quality: idleQuality,
  pose: idlePose,
  quick: idleQuick,
  poseView,
  tab: 'hasil',
  seekRequest: null,
})

let state: StudioState = initial()
const listeners = new Set<() => void>()
let qualityAbort: AbortController | null = null
let poseAbort: AbortController | null = null
let poseClient: PoseClient | null = null
let poseBeforeRun: PoseRun | null = null
let loadToken = 0

/** Quality Check berlaku untuk segmen pose bila keduanya beririsan. */
function cameraMovingFor(seg: Segment | null): boolean | null {
  const q = state.quality
  if (q.status !== 'done' || !q.sampledSegment || !seg) return null
  const overlap = Math.min(seg.end, q.sampledSegment.end) - Math.max(seg.start, q.sampledSegment.start)
  return overlap > 0 ? isCameraMoving(q.samples) : null
}

/** Ringkasan pose hanya dipakai Quality Check bila segmennya sama dengan segmen sekarang. */
export function poseSummaryForQuality(s: StudioState): PoseSummary | null {
  const p = s.pose
  if (p.status !== 'done' || !p.summary || !p.segment || !s.segment) return null
  const sameSeg =
    Math.abs(p.segment.start - s.segment.start) < 0.01 && Math.abs(p.segment.end - Math.min(s.segment.end, s.segment.start + MAX_SEGMENT_SEC)) < 0.01
  return sameSeg ? p.summary : null
}

/** Laporan Quality Check untuk state sekarang (null bila pemeriksaan belum selesai). */
export function qualityReportOf(s: StudioState): QualityReport | null {
  if (!s.element || !s.segment || s.quality.status !== 'done') return null
  const pose = poseSummaryForQuality(s)
  return evaluateQuality({
    info: s.video?.info ?? null,
    displayWidth: s.element.width,
    displayHeight: s.element.height,
    segmentDuration: s.segment.end - s.segment.start,
    cameraAngleChosen: s.cameraAngle !== null,
    samples: s.quality.samples,
    pose,
    viewConsistent: pose ? (s.pose.bio?.viewConsistent ?? null) : null,
  })
}

function qualitySnapshot(): SessionQualitySummary | null {
  const r = qualityReportOf(state)
  if (!r) return null
  return {
    overall: r.overall,
    items: r.items.map(({ key, label, status, value, detail }) => ({
      key,
      label,
      status,
      value,
      detail,
    })),
    analysisFps: r.analysisFps,
    advice: r.advice,
  }
}

function poseSnapshot(): SessionPoseSummary | null {
  const p = state.pose
  if (!p.summary) return null
  const m = p.summary
  return {
    analyzed: m.analyzed,
    duplicates: m.duplicates,
    unread: m.unread,
    poseDetectedPct: m.poseDetectedPct,
    bodyCompletePct: m.bodyCompletePct,
    readablePct: m.readablePct,
    levels: { ...m.levels },
    delegate: p.stats?.delegate ?? null,
    elapsedMs: p.stats?.elapsedMs ?? null,
    stride: p.stats?.stride ?? p.stride,
  }
}

function bioSnapshot(): SessionBioSummary | null {
  const b = state.pose.bio
  if (!b) return null
  return {
    view: b.view,
    direction: b.direction === 1 ? 'right' : b.direction === -1 ? 'left' : null,
    effectiveFps: b.effectiveFps,
    uniqueFrames: b.uniqueFrames,
    reliableFrames: b.reliableFrames,
    steps: b.steps,
    strides: b.strides,
    viewConsistent: b.viewConsistent,
    shoulderRatio: b.shoulderRatio,
    cameraMoving: state.pose.cameraMoving,
    notes: [...b.notes],
  }
}

/** Simpan ringkasan Quality Check/pose/biomekanika ke sesi (untuk Laporan & Riwayat). */
async function persistSummaries() {
  const id = state.pose.status === 'done' ? state.pose.sessionId : null
  if (!id) return
  try {
    await updateSessionSummary(getDb(), id, {
      qualitySummary: qualitySnapshot(),
      poseSummary: poseSnapshot(),
      bioSummary: bioSnapshot(),
    })
  } catch {
    // Laporan tetap bisa dibuka; ringkasan dicoba lagi pada perhitungan berikutnya.
  }
}

let bioToken = 0

/**
 * Hitung biomekanika dari landmark (fungsi murni, cepat) lalu simpan ke analysisResults.
 * Dipanggil setelah pose selesai, dan ulang bila sudut kamera atau info kamera berubah.
 */
async function computeBio() {
  const p = state.pose
  if (p.status !== 'done' || !p.frames || !state.element || !state.cameraAngle) return
  const cameraMoving = cameraMovingFor(p.segment)
  let bio: BiomechanicsResult
  try {
    bio = analyzeBiomechanics({
      frames: p.frames,
      cameraAngle: state.cameraAngle,
      frameWidth: state.element.width,
      frameHeight: state.element.height,
      cameraMoving: cameraMoving === true,
    })
  } catch (e) {
    console.error('Biomekanika gagal', e)
    return
  }
  set({ pose: { ...state.pose, bio, cameraMoving } })
  const sessionId = p.sessionId
  if (!sessionId) return
  const token = ++bioToken
  try {
    const db = getDb()
    await db.sessions.update(sessionId, { cameraAngle: state.cameraAngle })
    if (token !== bioToken) return
    await saveAnalysisResults(
      db,
      sessionId,
      bio.metrics.map((m) => ({
        category: m.category,
        metricName: m.label,
        value: m.value,
        unit: m.unit,
        confidence: m.confidence,
        timestamp: m.timestamp,
        notes: m.explanation,
        key: m.key,
        variation: m.variation,
        side: m.side,
        samples: m.samples,
        reason: m.reason,
      })),
    )
    if (token === bioToken) await persistSummaries()
  } catch {
    // Hasil tetap tampil; penyimpanan dicoba lagi saat perhitungan berikutnya.
  }
}

function set(patch: Partial<StudioState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

export const studio = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },

  async openFile(file: File) {
    studio.clear()
    const token = ++loadToken
    set({ phase: 'loading' })
    try {
      const video = await loadVideoFile(file)
      if (token !== loadToken) return video.dispose()
      const created = video.info?.creationTime
      set({
        video,
        sessionDate: localIsoDate(created ?? new Date(file.lastModified || Date.now())),
        dateSource: created ? 'metadata' : file.lastModified ? 'file' : 'today',
      })
      const [decode, caps] = await Promise.all([checkDecodeSupport(video.info, file.type.includes('quicktime') ? 'video/quicktime' : 'video/mp4'), probeCodecCaps()])
      if (token === loadToken) set({ decode, caps })
    } catch (e) {
      if (token !== loadToken) return
      set({
        phase: 'error',
        error: e instanceof VideoLoadError ? e.message : 'Video tidak dapat dibuka.',
      })
    }
  },

  /** Dipanggil player saat metadata elemen <video> siap. */
  setElementMeta(meta: ElementMeta) {
    const segment = state.segment ?? { start: 0, end: meta.duration }
    set({ element: meta, segment, phase: 'ready' })
  },

  /**
   * Dipanggil saat frame pertama sudah terdekode (loadeddata). Quality Check
   * memakai elemen <video> kedua; baru dimulai setelah pemutar utama memegang
   * decoder-nya, agar tidak berebut decoder hardware di HP Android.
   * Setelah pemuatan ulang, pemeriksaan tidak otomatis (pengguna menekan tombol).
   */
  setElementReady() {
    if (state.attempt === 0 && state.quality.status === 'idle') void studio.runQuality()
  },

  setPlaybackError(code: number | undefined, detail: string) {
    if (state.reloading) return
    studio.cancelQuality()
    const copyErr = state.video?.memoryCopyError
    const v = state.video?.info?.video
    const fileCodec = v ? `${v.codecString ?? v.codecTag}${v.bitDepth ? ` ${v.bitDepth}-bit` : ''}` : null
    const errorDetail = `MediaError ${code ?? '?'} · ${detail}${copyErr ? ` · salin: ${copyErr}` : ''}${fileCodec ? ` · file: ${fileCodec}` : ''}${state.caps ? ` · HP: ${capsText(state.caps)}` : ''}`
    // Satu kali pemulihan otomatis (kegagalan di Android sering terkait cara file dibaca).
    if (state.attempt === 0 && code !== 1) {
      set({ phase: 'loading', errorDetail })
      void studio.reloadPlayer()
      return
    }
    set({
      phase: 'error',
      error: describeMediaError(code, state.video?.info ?? null, { copyError: copyErr, caps: state.caps }),
      errorDetail,
    })
  },

  /** Muat ulang elemen <video>; bila memungkinkan putar dari salinan di memori. */
  async reloadPlayer() {
    const video = state.video
    if (!video || state.reloading) return
    studio.cancelQuality()
    const token = loadToken
    set({ phase: 'loading', error: null, reloading: true })
    let next = video
    if (!video.inMemory && video.canCopyToMemory) {
      try {
        next = await video.copyToMemory()
      } catch {
        next = video
      }
    }
    if (token !== loadToken) return
    set({
      video: next,
      attempt: state.attempt + 1,
      quality: idleQuality,
      reloading: false,
    })
  },

  /** Tombol "Coba putar lagi". */
  retryPlayback() {
    void studio.reloadPlayer()
  },

  setTab(tab: StudioTab) {
    set({ tab })
  },

  /** Lompat ke waktu video (dipakai kartu hasil & penanda event). */
  requestSeek(t: number) {
    set({ seekRequest: { t, n: (state.seekRequest?.n ?? 0) + 1 } })
  },

  setSegment(segment: Segment) {
    set({ segment, quick: idleQuick })
  },
  setCameraAngle(cameraAngle: CameraAngle) {
    set({ cameraAngle, quick: idleQuick })
    void computeBio()
  },
  setSessionDate(sessionDate: string) {
    set({ sessionDate })
  },

  async runQuality() {
    const { video, segment } = state
    if (!video || !segment) return
    studio.cancelQuality()
    const ctrl = new AbortController()
    qualityAbort = ctrl
    set({ quality: { ...idleQuality, status: 'running' } })
    try {
      const samples = await sampleFrames(video.url, {
        start: segment.start,
        end: segment.end,
        fps: video.info?.video?.timing?.nominalFps ?? null,
        signal: ctrl.signal,
        onProgress: (progress) => {
          if (qualityAbort === ctrl) set({ quality: { ...state.quality, progress } })
        },
      })
      if (qualityAbort === ctrl) {
        set({
          quality: {
            status: 'done',
            progress: 1,
            samples,
            sampledSegment: segment,
            error: null,
          },
        })
        if (state.pose.status === 'done' && state.pose.cameraMoving !== cameraMovingFor(state.pose.segment)) void computeBio()
        else void persistSummaries()
      }
    } catch (e) {
      if (ctrl.signal.aborted) return
      set({
        quality: {
          ...idleQuality,
          status: 'error',
          error: e instanceof Error ? e.message : 'Pemeriksaan gagal.',
        },
      })
    } finally {
      if (qualityAbort === ctrl) qualityAbort = null
    }
  },

  cancelQuality() {
    qualityAbort?.abort()
    qualityAbort = null
    if (state.quality.status === 'running') set({ quality: idleQuality })
  },

  setPoseStride(stride: number) {
    set({ pose: { ...state.pose, stride } })
  },

  setPoseView(patch: Partial<PoseView>) {
    poseView = { ...state.poseView, ...patch }
    set({ poseView })
    void setSetting(getDb(), POSE_VIEW_KEY, poseView).catch(() => {})
  },

  /**
   * Jalankan deteksi pose pada segmen terpilih. Hasil disimpan ke IndexedDB (sesi +
   * landmark). Analisa ulang menggantikan hasil sebelumnya dari sesi studio ini.
   */
  async startPose(opts: { skipQuick?: boolean } = {}) {
    const { video, segment, element, cameraAngle } = state
    const fps = video?.info?.video?.timing?.nominalFps ?? null
    if (!video || !segment || !element || !cameraAngle || !fps || state.pose.status === 'running') return
    studio.cancelQuality()
    const stride = state.pose.stride
    // Hasil sebelumnya tetap ada sampai hasil baru tersimpan (batal = kembali ke hasil lama).
    const previous = state.pose.status === 'done' ? state.pose : null
    poseBeforeRun = previous
    const ctrl = new AbortController()
    poseAbort = ctrl
    const seg = {
      start: segment.start,
      end: Math.min(segment.end, segment.start + MAX_SEGMENT_SEC),
    }
    set({
      pose: { ...idlePose, stride, status: 'running', segment: seg },
      tab: 'hasil',
    })

    const db = getDb()
    let sessionId: string | null = null
    const forceCpu = await getSetting(db, FORCE_CPU_KEY, false).catch(() => false)

    // Cek cepat (±12 frame): masalah berat → analisa ditahan, pengguna memilih lanjut atau ganti video.
    if (!opts.skipQuick) {
      set({ quick: { status: 'running', result: null } })
      try {
        poseClient ??= new PoseClient(document.baseURI, !forceCpu)
        const result = await runQuickCheck({ url: video.url, start: seg.start, end: seg.end, width: element.width, height: element.height, angle: cameraAngle, client: poseClient, signal: ctrl.signal })
        if (poseAbort !== ctrl) return
        set({ quick: { status: 'done', result } })
        if (result.overall === 'bad') {
          poseAbort = null
          poseClient?.dispose()
          poseClient = null
          set({ pose: previous ? { ...previous } : { ...idlePose, stride } })
          poseBeforeRun = null
          return
        }
      } catch {
        if (ctrl.signal.aborted || poseAbort !== ctrl) return
        // Cek cepat gagal (mis. seek tidak didukung) → lanjut analisa penuh seperti biasa.
        set({ quick: idleQuick })
      }
    } else if (state.quick.result) set({ quick: { ...state.quick, status: 'done' } })
    const probe = startProbe()
    let lastStats: AnalysisStats | null = null
    let outcome: DiagEntry['outcome'] = 'cancelled'
    let errorText: string | null = null
    try {
      const session = await createSession(db, {
        date: state.sessionDate,
        videoName: video.file.name,
        videoDuration: element.duration,
        videoWidth: element.width,
        videoHeight: element.height,
        sourceFps: fps,
        cameraAngle,
        analysisStatus: 'processing',
        segmentStart: seg.start,
        segmentEnd: seg.end,
        recordedAt: video.info?.creationTime ? video.info.creationTime.getTime() + seg.start * 1000 : null,
      })
      sessionId = session.id
      // Dibatalkan saat sesi dibuat: jangan pakai/buat worker untuk run yang sudah batal.
      ctrl.signal.throwIfAborted()
      poseClient ??= new PoseClient(document.baseURI, !forceCpu)

      let lastEmit = 0
      const out = await analyzeSegment({
        url: video.url,
        start: seg.start,
        end: seg.end,
        fps,
        stride,
        frameCount: video.info?.video?.timing?.sampleCount ?? null,
        client: poseClient,
        signal: ctrl.signal,
        onProgress: (stats) => {
          const now = performance.now()
          lastStats = stats
          if (poseAbort !== ctrl || now - lastEmit < 150) return
          lastEmit = now
          set({ pose: { ...state.pose, stats } })
        },
      })
      lastStats = out.stats
      if (poseAbort !== ctrl) {
        // Dibatalkan tepat saat selesai: jangan tinggalkan sesi 'processing'.
        await deleteSession(db, sessionId).catch(() => {})
        return
      }
      set({ pose: { ...state.pose, status: 'saving', stats: out.stats } })
      await savePoseFrames(
        db,
        sessionId,
        out.frames.map((f) => ({
          timestamp: f.timestamp,
          frameIndex: f.frameIndex,
          landmarkData: f.kind === 'pose' && f.landmarks ? f.landmarks : new Float32Array(0),
          detectionConfidence: f.score,
          kind: f.kind,
          confidence: f.level,
          bodyComplete: f.bodyComplete,
          duplicateOf: f.duplicateOf,
        })),
      )
      if (previous?.sessionId) await deleteSession(db, previous.sessionId).catch(() => {})
      const smoothed = smoothSequence(out.frames.map((f) => ({ timestamp: f.timestamp, data: f.landmarks })))
      set({
        pose: {
          ...state.pose,
          status: 'done',
          stats: out.stats,
          frames: out.frames,
          smoothed,
          summary: summarizePose(out.frames),
          sessionId,
        },
      })
      outcome = 'done'
      await computeBio().catch(() => {})
      // Tanpa sudut kamera/biomekanika, ringkasan pose tetap disimpan.
      if (!state.pose.bio) await persistSummaries()
    } catch (e) {
      if (sessionId) await deleteSession(db, sessionId).catch(() => {})
      if (ctrl.signal.aborted) return
      outcome = 'error'
      errorText = e instanceof Error ? e.message : String(e)
      // Worker bermasalah: buang agar percobaan berikutnya membuat yang baru.
      poseClient?.dispose()
      poseClient = null
      set({
        pose: {
          ...(previous ?? idlePose),
          stride,
          status: 'error',
          error: e instanceof Error ? e.message : 'Analisa gagal.',
        },
      })
    } finally {
      const { memory, longTasks } = probe.stop()
      const sum = outcome === 'done' ? state.pose.summary : null
      void addDiag(db, {
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        appVersion: __APP_VERSION__,
        outcome,
        error: errorText,
        forceCpu,
        device: deviceInfo(),
        video: {
          width: element.width,
          height: element.height,
          fps,
          codec: video.info?.video?.codecString ?? null,
          segmentSec: Math.round((seg.end - seg.start) * 100) / 100,
          sizeMb: Math.round((video.file.sizeBytes / 1048576) * 10) / 10,
        },
        stats: lastStats,
        valid: sum ? { analyzed: sum.analyzed, poseDetectedPct: sum.poseDetectedPct, readablePct: sum.readablePct } : null,
        memory,
        longTasks,
      }).catch(() => {})
      // Lepaskan worker & memori model setelah selesai; dibuat lagi saat dibutuhkan.
      if (poseAbort === ctrl) {
        poseAbort = null
        poseClient?.dispose()
        poseClient = null
      }
    }
  },

  cancelPose() {
    if (!poseAbort) return
    poseAbort.abort()
    poseAbort = null
    poseClient?.dispose()
    poseClient = null
    set({
      pose: poseBeforeRun ? { ...poseBeforeRun } : { ...idlePose, stride: state.pose.stride },
      quick: state.quick.status === 'running' ? idleQuick : state.quick,
    })
    poseBeforeRun = null
  },

  /** Clear Current Session: lepaskan video & semua data sementara. */
  clear() {
    loadToken++
    studio.cancelPose()
    studio.cancelQuality()
    state.video?.dispose()
    set({ ...initial(), poseView: state.poseView })
  },
}

export function useStudio(): StudioState {
  return useSyncExternalStore(studio.subscribe, studio.get, studio.get)
}
