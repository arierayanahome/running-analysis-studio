/**
 * State sesi Video Studio (di luar React agar tetap ada saat berpindah tab).
 *
 * Video tetap SEMENTARA: hanya object URL di memori. clear() mencabut URL dan
 * menghentikan sampling. Tidak ada yang ditulis ke IndexedDB pada Phase 2.
 */
import { useSyncExternalStore } from 'react'
import type { CameraAngle } from '../../modules/storage/types'
import { checkDecodeSupport, type DecodeSupport } from '../../modules/video/capabilities'
import { describeMediaError, loadVideoFile, VideoLoadError, type LoadedVideo } from '../../modules/video/loader'
import type { FrameSamples } from '../../modules/video/quality/evaluate'
import { sampleFrames } from '../../modules/video/quality/sampler'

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
  segment: Segment | null
  cameraAngle: CameraAngle | null
  sessionDate: string
  dateSource: DateSource
  quality: QualityRun
}

const idleQuality: QualityRun = { status: 'idle', progress: 0, samples: null, sampledSegment: null, error: null }

export function localIsoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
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
  segment: null,
  cameraAngle: null,
  sessionDate: localIsoDate(new Date()),
  dateSource: 'today',
  quality: idleQuality,
})

let state: StudioState = initial()
const listeners = new Set<() => void>()
let qualityAbort: AbortController | null = null
let loadToken = 0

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
      const decode = await checkDecodeSupport(video.info, file.type.includes('quicktime') ? 'video/quicktime' : 'video/mp4')
      if (token === loadToken) set({ decode })
    } catch (e) {
      if (token !== loadToken) return
      set({ phase: 'error', error: e instanceof VideoLoadError ? e.message : 'Video tidak dapat dibuka.' })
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
    const errorDetail = `MediaError ${code ?? '?'} · ${detail}`
    // Satu kali pemulihan otomatis (kegagalan di Android sering terkait cara file dibaca).
    if (state.attempt === 0 && code !== 1) {
      set({ phase: 'loading', errorDetail })
      void studio.reloadPlayer()
      return
    }
    set({ phase: 'error', error: describeMediaError(code, state.video?.info ?? null), errorDetail })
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
    set({ video: next, attempt: state.attempt + 1, quality: idleQuality, reloading: false })
  },

  /** Tombol "Coba putar lagi". */
  retryPlayback() {
    void studio.reloadPlayer()
  },

  setSegment(segment: Segment) {
    set({ segment })
  },
  setCameraAngle(cameraAngle: CameraAngle) {
    set({ cameraAngle })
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
      if (qualityAbort === ctrl) set({ quality: { status: 'done', progress: 1, samples, sampledSegment: segment, error: null } })
    } catch (e) {
      if (ctrl.signal.aborted) return
      set({ quality: { ...idleQuality, status: 'error', error: e instanceof Error ? e.message : 'Pemeriksaan gagal.' } })
    } finally {
      if (qualityAbort === ctrl) qualityAbort = null
    }
  },

  cancelQuality() {
    qualityAbort?.abort()
    qualityAbort = null
    if (state.quality.status === 'running') set({ quality: idleQuality })
  },

  /** Clear Current Session: lepaskan video & semua data sementara. */
  clear() {
    loadToken++
    studio.cancelQuality()
    state.video?.dispose()
    set(initial())
  },
}

export function useStudio(): StudioState {
  return useSyncExternalStore(studio.subscribe, studio.get, studio.get)
}
