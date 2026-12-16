/**
 * Analisis pose untuk satu segmen video (spesifikasi §4.4).
 *
 * Pengambilan frame (elemen <video> tersendiri, tidak terlihat):
 * 1. Mode 'playback' (utama, Phase 4): video diputar pelan; setiap frame yang
 *    dipresentasikan (requestVideoFrameCallback, mediaTime asli) langsung disalin ke
 *    kanvas berukuran inferensi. Kecepatan putar menyesuaikan kecepatan AI. Bila AI
 *    tertinggal, video dijeda (tidak ada backlog) lalu dilanjutkan dari frame berikutnya.
 * 2. Frame yang terlewat saat diputar diambil dengan seek ("pengisi celah"), diproses
 *    mode IMAGE (tidak berurutan). Mode 'seek' = seluruh frame lewat seek (cara Phase 3).
 *
 * Duplikat isi (konversi FPS) dilewati; antrean ke worker maks. MAX_IN_FLIGHT.
 * Hanya frame yang benar-benar ada di video yang diproses (tanpa interpolasi).
 */
import { median } from '../video/quality/metrics'
import { seekFrame, waitEvent } from '../video/frameSeek'
import { frameDuration } from '../video/frameClock'
import type { ConfidenceLevel } from '../storage/types'
import { assessFrame } from './confidence'
import type { Delegate } from './protocol'
import type { PoseClient, PoseEngineInfo } from './poseClient'

export const INFERENCE_LONG_SIDE = 960
export const MAX_IN_FLIGHT = 2
export const MAX_SEGMENT_SEC = 60

export type FrameKind = 'pose' | 'no-pose' | 'duplicate' | 'unread'

export interface PoseFrame {
  frameIndex: number
  /** detik, timestamp asli frame pada video sumber */
  timestamp: number
  kind: FrameKind
  landmarks: Float32Array | null
  level: ConfidenceLevel
  score: number
  bodyComplete: boolean
  /** Untuk kind 'duplicate': frame asal yang isinya sama. */
  duplicateOf: number | null
}

export interface AnalysisStats {
  totalFrames: number
  processed: number
  inferred: number
  duplicates: number
  unread: number
  elapsedMs: number
  /** frame per detik yang diselesaikan (termasuk duplikat yang dilewati) */
  processingFps: number
  avgInferenceMs: number | null
  /** persentil 95 latensi inferensi (ms) — "frame lambat" */
  p95InferenceMs: number | null
  maxInFlight: number
  delegate: Delegate | null
  initMs: number | null
  gpuError: string | null
  inferenceWidth: number
  inferenceHeight: number
  stride: number
  captureMode: CaptureMode
  /** frame yang diambil lewat seek karena terlewat saat diputar */
  gapFilled: number
  /** kecepatan putar terakhir (mode playback) */
  playbackRate: number | null
  /** berapa kali video dijeda karena AI tertinggal */
  pauses: number
}

export type CaptureMode = 'playback' | 'seek'

export interface AnalyzeOptions {
  url: string
  start: number
  end: number
  fps: number
  /** 1 = setiap frame, 2 = setiap 2 frame (mode hemat untuk FPS tinggi). */
  stride: number
  /** Jumlah frame di file (dari metadata), agar tidak meminta frame di luar video. */
  frameCount?: number | null
  /** Default 'playback' bila requestVideoFrameCallback tersedia. */
  captureMode?: CaptureMode
  client: PoseClient
  signal: AbortSignal
  onProgress?: (stats: AnalysisStats, latest: PoseFrame | null) => void
}

export interface AnalyzeOutput {
  frames: PoseFrame[]
  stats: AnalysisStats
}

/** Frame yang akan dianalisis: indeks frame unik di dalam segmen, dengan langkah stride. */
export function planFrames(start: number, end: number, fps: number, stride: number, frameCount?: number | null): number[] {
  const first = Math.max(0, Math.ceil(start * fps - 1e-6))
  let last = Math.floor(end * fps - 1e-6)
  if (frameCount && frameCount > 0) last = Math.min(last, frameCount - 1)
  const out: number[] = []
  for (let i = first; i <= last; i += Math.max(1, stride)) out.push(i)
  return out
}

/** Ukuran input inferensi: sisi panjang = INFERENCE_LONG_SIDE (tidak memperbesar), genap. */
export function inferenceSize(w: number, h: number, longSide = INFERENCE_LONG_SIDE): { width: number; height: number } {
  const scale = Math.min(1, longSide / Math.max(w, h))
  return { width: Math.max(2, Math.round((w * scale) / 2) * 2), height: Math.max(2, Math.round((h * scale) / 2) * 2) }
}

const THUMB_W = 48
/** Kanvas salinan frame: 2 di worker + 2 menunggu. Habis = AI tertinggal → video dijeda. */
const POOL_SIZE = MAX_IN_FLIGHT + 2
const START_RATE = 0.25
const MIN_RATE = 0.0625
/** Tanpa frame baru selama ini saat diputar = macet → lanjutkan dengan seek. */
const STALL_MS = 4000

/** Kecepatan putar agar frame datang sedikit lebih lambat dari kemampuan AI. */
/** Persentil sederhana (nearest-rank); null bila kosong. */
export function percentile(values: readonly number[], q: number): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((x, y) => x - y)
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * q) - 1))]!
}

export function adaptiveRate(avgInferenceMs: number, fps: number, stride: number, uniqueRatio = 1): number {
  const aiFps = 1000 / Math.max(1, avgInferenceMs)
  const arrivalPerSecAt1x = (fps / Math.max(1, stride)) * Math.max(0.1, uniqueRatio)
  return Math.min(1, Math.max(MIN_RATE, (0.85 * aiFps) / arrivalPerSecAt1x))
}

/** Selisih rata-rata dua thumbnail abu-abu. */
function grayDiff(a: Uint8Array, b: Uint8Array): number {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i]! - b[i]!)
  return sum / a.length
}

const hasRvfc = () => typeof HTMLVideoElement !== 'undefined' && 'requestVideoFrameCallback' in HTMLVideoElement.prototype

export async function analyzeSegment(opts: AnalyzeOptions): Promise<AnalyzeOutput> {
  const { url, start, end, fps, stride, client, signal, onProgress, frameCount } = opts
  const captureMode: CaptureMode = opts.captureMode ?? (hasRvfc() ? 'playback' : 'seek')
  const plan = planFrames(start, Math.min(end, start + MAX_SEGMENT_SEC), fps, stride, frameCount)
  const planSet = new Set(plan)
  const t0 = performance.now()
  const fd = frameDuration(fps)

  // Elemen video tersendiri. Untuk mode playback ditempel ke DOM (tak terlihat) agar
  // browser tetap mempresentasikan frame & menjalankan requestVideoFrameCallback.
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.setAttribute('aria-hidden', 'true')
  Object.assign(video.style, { position: 'fixed', left: '0', top: '0', width: '2px', height: '2px', opacity: '0.01', pointerEvents: 'none', zIndex: '-1' })
  video.src = url
  if (captureMode === 'playback') document.body.appendChild(video)

  const thumbCanvas = document.createElement('canvas')
  const tctx = thumbCanvas.getContext('2d', { willReadFrequently: true })
  if (!tctx) throw new Error('Canvas 2D tidak tersedia.')

  const byIndex = new Map<number, PoseFrame>()
  const thumbs = new Map<number, Uint8Array>()
  const inflight = new Set<Promise<void>>()
  const recentDiffs: number[] = []
  const inferMs: number[] = []
  let engine: PoseEngineInfo | null = null
  let maxInFlight = 0
  let size = { width: 0, height: 0 }
  let done = 0
  let gapFilled = 0
  let pauses = 0
  let rate: number | null = captureMode === 'playback' ? START_RATE : null

  const stats = (): AnalysisStats => {
    const elapsedMs = performance.now() - t0
    const all = [...byIndex.values()]
    return {
      totalFrames: plan.length,
      processed: done,
      inferred: inferMs.length,
      duplicates: all.filter((f) => f.kind === 'duplicate').length,
      unread: all.filter((f) => f.kind === 'unread').length,
      elapsedMs,
      processingFps: elapsedMs > 0 ? (done / elapsedMs) * 1000 : 0,
      avgInferenceMs: inferMs.length ? inferMs.reduce((x, y) => x + y, 0) / inferMs.length : null,
      p95InferenceMs: percentile(inferMs, 0.95),
      maxInFlight,
      delegate: engine?.delegate ?? null,
      initMs: engine?.initMs ?? null,
      gpuError: engine?.gpuError ?? null,
      inferenceWidth: size.width,
      inferenceHeight: size.height,
      stride,
      captureMode,
      gapFilled,
      playbackRate: rate,
      pauses,
    }
  }

  const blank = (frameIndex: number, timestamp: number): PoseFrame => ({
    frameIndex,
    timestamp,
    kind: 'unread',
    landmarks: null,
    level: 'insufficient',
    score: 0,
    bodyComplete: false,
    duplicateOf: null,
  })

  /** Thumbnail abu-abu dari sumber frame (untuk deteksi duplikat). */
  const grayThumb = (src: CanvasImageSource): Uint8Array => {
    tctx.drawImage(src, 0, 0, thumbCanvas.width, thumbCanvas.height)
    const px = tctx.getImageData(0, 0, thumbCanvas.width, thumbCanvas.height).data
    const g = new Uint8Array(px.length / 4)
    for (let i = 0, j = 0; i < px.length; i += 4, j++) g[j] = (px[i]! * 77 + px[i + 1]! * 150 + px[i + 2]! * 29) >> 8
    return g
  }

  /** true bila frame ini duplikat dari frame terencana sebelumnya (yang thumbnail-nya sudah ada). */
  const isDuplicate = (frameIndex: number, g: Uint8Array): number | null => {
    const prevIndex = frameIndex - stride
    const prev = thumbs.get(prevIndex)
    if (!prev) return null
    const diff = grayDiff(prev, g)
    const ref = recentDiffs.length >= 5 ? median(recentDiffs) : null
    const dup = ref !== null ? ref >= 0.25 && diff <= ref * 0.15 : diff < 0.02
    if (!dup) {
      recentDiffs.push(diff)
      if (recentDiffs.length > 15) recentDiffs.shift()
      return null
    }
    const src = byIndex.get(prevIndex)
    return src?.kind === 'duplicate' && src.duplicateOf !== null ? src.duplicateOf : prevIndex
  }

  /** Kirim frame ke worker (menunggu slot antrean). `source` dilepas setelah bitmap dibuat. */
  const infer = async (frameIndex: number, timestamp: number, source: CanvasImageSource, independent: boolean, release?: () => void) => {
    while (inflight.size >= MAX_IN_FLIGHT) await Promise.race(inflight)
    signal.throwIfAborted()
    let bitmap: ImageBitmap
    try {
      bitmap =
        source instanceof HTMLVideoElement
          ? await createImageBitmap(source, { resizeWidth: size.width, resizeHeight: size.height, resizeQuality: 'medium' })
          : await createImageBitmap(source as HTMLCanvasElement)
    } finally {
      release?.()
    }
    const slot: PoseFrame = { ...blank(frameIndex, timestamp), kind: 'no-pose' }
    byIndex.set(frameIndex, slot)
    const job = client
      .detect(bitmap, timestamp * 1000, independent)
      .then((r) => {
        inferMs.push(r.inferenceMs)
        const c = assessFrame(r.landmarks)
        Object.assign(slot, {
          kind: r.landmarks ? 'pose' : 'no-pose',
          landmarks: r.landmarks,
          level: c.level,
          score: c.score,
          bodyComplete: c.bodyComplete,
        } satisfies Partial<PoseFrame>)
        done++
        onProgress?.(stats(), slot)
      })
      .catch(() => {
        slot.kind = 'unread'
        done++
      })
      .finally(() => inflight.delete(job))
    inflight.add(job)
    maxInFlight = Math.max(maxInFlight, inflight.size)
  }

  /** Proses satu frame yang sudah tersalin (thumbnail dihitung dari `source`). */
  const handle = async (frameIndex: number, timestamp: number, source: CanvasImageSource, independent: boolean, release?: () => void) => {
    const g = grayThumb(source)
    thumbs.set(frameIndex, g)
    const dupOf = isDuplicate(frameIndex, g)
    if (dupOf !== null) {
      release?.()
      byIndex.set(frameIndex, { ...blank(frameIndex, timestamp), kind: 'duplicate', duplicateOf: dupOf })
      done++
      onProgress?.(stats(), null)
      return
    }
    await infer(frameIndex, timestamp, source, independent, release)
  }

  /** Cara Phase 3: seek ke setiap frame dalam daftar. */
  const seekPass = async (indices: number[], independent: boolean) => {
    let prevMediaTime: number | null = null
    const sameMedia = (a: number | null, b: number | null) => a !== null && b !== null && Math.abs(a - b) < 0.25 * fd
    for (const frameIndex of indices) {
      signal.throwIfAborted()
      const target = (frameIndex + 0.5) * fd
      let mediaTime = await seekFrame(video, target, signal)
      if (sameMedia(prevMediaTime, mediaTime)) mediaTime = await seekFrame(video, target + 0.2 * fd, signal)
      const timestamp = mediaTime ?? frameIndex * fd
      if (sameMedia(prevMediaTime, mediaTime)) {
        byIndex.set(frameIndex, blank(frameIndex, timestamp))
        done++
        onProgress?.(stats(), null)
        continue
      }
      prevMediaTime = mediaTime
      if (independent) gapFilled++
      await handle(frameIndex, timestamp, video, independent)
    }
  }

  /**
   * Mode playback. Kanvas pool menyalin frame tepat saat dipresentasikan.
   * Pool habis → jeda video, tunggu AI, lanjut dari frame berikutnya (seek sekali).
   */
  const playbackPass = async () => {
    const pool = Array.from({ length: POOL_SIZE }, () => {
      const c = document.createElement('canvas')
      c.width = size.width
      c.height = size.height
      return c
    })
    const free = [...pool]
    const queue: { frameIndex: number; timestamp: number; canvas: HTMLCanvasElement }[] = []
    const lastPlanned = plan[plan.length - 1]!
    let finished = false
    let pausedForAi = false
    let lastFrameAt = performance.now()
    let wake: (() => void) | null = null
    const notify = () => {
      wake?.()
      wake = null
    }

    const onFrame = (_now: number, meta: VideoFrameCallbackMetadata) => {
      if (finished) return
      lastFrameAt = performance.now()
      const frameIndex = Math.round(meta.mediaTime / fd)
      if (frameIndex > lastPlanned) {
        finished = true
        video.pause()
        notify()
        return
      }
      if (planSet.has(frameIndex) && !byIndex.has(frameIndex) && !queue.some((q) => q.frameIndex === frameIndex)) {
        const canvas = free.pop()
        if (canvas) {
          canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height)
          queue.push({ frameIndex, timestamp: meta.mediaTime, canvas })
          notify()
        } else if (!pausedForAi) {
          // AI tertinggal: jeda (frame ini diambil lagi saat dilanjutkan).
          pausedForAi = true
          pauses++
          video.pause()
          notify()
        }
      }
      video.requestVideoFrameCallback(onFrame)
    }

    const resumeFrom = async (frameIndex: number) => {
      await seekFrame(video, (frameIndex + 0.5) * fd, signal)
      pausedForAi = false
      lastFrameAt = performance.now()
      video.playbackRate = rate ?? START_RATE
      await video.play()
    }

    video.requestVideoFrameCallback(onFrame)
    await resumeFrom(plan[0]!)
    const onEnded = () => {
      finished = true
      notify()
    }
    video.addEventListener('ended', onEnded)

    try {
      for (;;) {
        signal.throwIfAborted()
        const item = queue.shift()
        if (item) {
          await handle(item.frameIndex, item.timestamp, item.canvas, false, () => free.push(item.canvas))
          // Sesuaikan kecepatan dengan kemampuan AI (setelah beberapa sampel).
          if (inferMs.length >= 6) {
            const recent = inferMs.slice(-10)
            const avg = recent.reduce((a, b) => a + b, 0) / recent.length
            const all = [...byIndex.values()]
            const unique = all.length ? all.filter((f) => f.kind !== 'duplicate').length / all.length : 1
            rate = adaptiveRate(avg, fps, stride, unique)
            if (!video.paused && Math.abs(video.playbackRate - rate) > 0.02) video.playbackRate = rate
          }
          continue
        }
        if (finished) break
        if (pausedForAi && free.length >= 2) {
          const next = plan.find((i) => !byIndex.has(i) && !queue.some((q) => q.frameIndex === i))
          if (next === undefined) break
          await resumeFrom(next)
          continue
        }
        if (!video.paused && performance.now() - lastFrameAt > STALL_MS) break // macet → seek untuk sisanya
        await new Promise<void>((r) => {
          wake = r
          setTimeout(notify, 120)
        })
      }
    } finally {
      finished = true
      video.removeEventListener('ended', onEnded)
      video.pause()
    }
  }

  try {
    const [info] = await Promise.all([client.whenReady(), waitEvent(video, 'loadeddata', 20_000, signal)])
    engine = info
    client.reset()
    size = inferenceSize(video.videoWidth, video.videoHeight)
    thumbCanvas.width = THUMB_W
    thumbCanvas.height = Math.max(2, Math.round((video.videoHeight / video.videoWidth) * THUMB_W))

    if (captureMode === 'playback' && plan.length > 0) {
      await playbackPass()
      await Promise.all(inflight)
      // Isi celah: frame terencana yang terlewat saat diputar (atau sisa bila macet).
      const missing = plan.filter((i) => !byIndex.has(i))
      if (missing.length) await seekPass(missing, true)
    } else {
      await seekPass(plan, false)
    }
    await Promise.all(inflight)
    signal.throwIfAborted()

    // Duplikat yang baru terlihat setelah celah terisi: frame identik dengan frame sebelumnya.
    for (const i of plan) {
      const f = byIndex.get(i)
      const prev = thumbs.get(i - stride)
      const cur = thumbs.get(i)
      if (!f || f.kind === 'duplicate' || !prev || !cur || recentDiffs.length < 5) continue
      const ref = median(recentDiffs)
      if (ref >= 0.25 && grayDiff(prev, cur) <= ref * 0.15) {
        const src = byIndex.get(i - stride)
        f.kind = 'duplicate'
        f.duplicateOf = src?.kind === 'duplicate' && src.duplicateOf !== null ? src.duplicateOf : i - stride
      }
    }
    const frames = plan.map((i) => byIndex.get(i) ?? blank(i, i * fd))
    // Duplikat mewarisi hasil frame asalnya (data yang sama), ditandai tetap sebagai duplikat.
    for (const f of frames) {
      if (f.kind !== 'duplicate' || f.duplicateOf === null) continue
      const src = byIndex.get(f.duplicateOf)
      if (src) Object.assign(f, { landmarks: src.landmarks, level: src.level, score: src.score, bodyComplete: src.bodyComplete })
    }
    const final = stats()
    onProgress?.(final, null)
    return { frames, stats: final }
  } finally {
    video.pause()
    video.removeAttribute('src')
    video.load()
    video.remove()
    thumbCanvas.width = thumbCanvas.height = 0
  }
}
